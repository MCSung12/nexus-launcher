'use strict';
// Récupération des médias (jaquettes, images de fond, trailers) et cache local.
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const PLATFORMS = require('../shared/platforms.json');

const UA = 'NexusLauncher/0.4 (+https://github.com/MCSung12/nexus-launcher)';
const STEAM_CDN = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';

function which(cmd) {
  try {
    const out = execFileSync('where', [cmd], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || null;
  } catch { return null; }
}

class MediaFetcher {
  constructor({ cacheDir, binDir, store, getSecrets, onUpdate, onTools, log }) {
    this.cacheDir = cacheDir;
    // yt-dlp.exe téléchargé automatiquement ici quand il n'est pas installé sur le PC
    this.binDir = binDir || path.join(cacheDir, '..', 'bin');
    this.onTools = onTools || (() => {});
    this._ytdlpReady = null;
    this._ytdlpFailedAt = 0;
    this.store = store;
    this.getSecrets = getSecrets;
    this.onUpdate = onUpdate;
    this.log = log || (() => {});
    this.queue = [];
    this.active = 0;
    this.videoQueue = [];
    this.videoActive = 0;
    this.ostQueue = [];
    this.ostActive = 0;
    this.inFlight = new Set();
    this._tools = null;
  }

  tools() {
    if (this._tools) return this._tools;
    const s = this.store.data.settings || {};
    const candidates = [
      s.ytdlpPath,
      which('yt-dlp'),
      this.bundledYtdlp(),
    ].filter((p) => p && fs.existsSync(p));
    this._tools = {
      ytdlp: candidates[0] || null,
      ytdlpBundled: !!candidates[0] && candidates[0] === this.bundledYtdlp(),
      ytdlpDownloading: !!this._ytdlpDownloading,
      ffmpeg: s.ffmpegPath && fs.existsSync(s.ffmpegPath) ? s.ffmpegPath : which('ffmpeg'),
    };
    return this._tools;
  }

  resetTools() { this._tools = null; }

  bundledYtdlp() { return path.join(this.binDir, 'yt-dlp.exe'); }

  // Télécharge yt-dlp.exe (version officielle autonome, ~18 Mo) au premier besoin,
  // puis le met à jour une fois par semaine (YouTube change souvent).
  ensureYtdlp() {
    if (this.tools().ytdlp) {
      this._maybeUpdateYtdlp();
      return Promise.resolve(this.tools().ytdlp);
    }
    if (this.store.data.settings.autoDownloadTools === false) return Promise.resolve(null);
    if (Date.now() - this._ytdlpFailedAt < 3600000) return Promise.resolve(null);
    if (this._ytdlpReady) return this._ytdlpReady;
    this._ytdlpReady = (async () => {
      const dest = this.bundledYtdlp();
      fs.mkdirSync(this.binDir, { recursive: true });
      this._ytdlpDownloading = true;
      this.resetTools();
      this.onTools(this.tools());
      this.log('yt-dlp absent : téléchargement de la version officielle…');
      try {
        const r = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', {
          headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15 * 60000),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 5e6 || buf[0] !== 0x4d || buf[1] !== 0x5a) throw new Error(`fichier inattendu (${buf.length} o)`);
        fs.writeFileSync(dest + '.part', buf);
        fs.renameSync(dest + '.part', dest);
        this.store.data.ytdlpCheckedAt = Date.now();
        this.store.save();
        this.log(`yt-dlp installé (${Math.round(buf.length / 1e6)} Mo) : ${dest}`);
        return dest;
      } catch (e) {
        this._ytdlpFailedAt = Date.now();
        this.log(`yt-dlp : téléchargement impossible (${e.message})`);
        try { fs.rmSync(dest + '.part', { force: true }); } catch { /* rien */ }
        return null;
      } finally {
        this._ytdlpDownloading = false;
        this._ytdlpReady = null;
        this.resetTools();
        this.onTools(this.tools());
      }
    })();
    return this._ytdlpReady;
  }

  _maybeUpdateYtdlp() {
    const t = this.tools();
    if (!t.ytdlpBundled || this._updating) return;
    if (Date.now() - (this.store.data.ytdlpCheckedAt || 0) < 7 * 86400000) return;
    this._updating = true;
    this.store.data.ytdlpCheckedAt = Date.now();
    this.store.save();
    const p = spawn(t.ytdlp, ['-U'], { windowsHide: true });
    p.on('error', () => { this._updating = false; });
    p.on('close', (code) => { this._updating = false; this.log(`yt-dlp -U : code ${code}`); });
  }

  dir(id) {
    const d = path.join(this.cacheDir, id.replace(/[^a-z0-9_-]/gi, '_'));
    fs.mkdirSync(d, { recursive: true });
    return d;
  }

  meta(id) {
    const m = this.store.data.media;
    if (!m[id]) m[id] = {};
    return m[id];
  }

  // Demande de récupération (images d'abord, vidéo dans une file séparée plus lente).
  enqueue(game, { force = false } = {}) {
    const m = this.meta(game.id);
    // jaquette introuvable la dernière fois : nouvel essai au bout de 24 h (sources/noms améliorés entre-temps)
    if (!force && m.done && !m.cover && Date.now() - (m.fetchedAt || 0) > 86400000) m.done = false;
    if (!force && m.done) {
      if (!m.video && !m.videoTried && this.store.data.settings.autoVideos !== false) this.enqueueVideo(game);
      if (this.store.data.settings.ostOnHover !== false) this.enqueueOst(game);
      return;
    }
    if (this.inFlight.has(game.id)) return;
    this.inFlight.add(game.id);
    this.queue.push({ game, force });
    this._pump();
  }

  enqueueVideo(game, force = false) {
    const m = this.meta(game.id);
    if (!force && (m.video || m.videoTried)) return;
    if (this.videoQueue.some((q) => q.game.id === game.id)) return;
    this.videoQueue.push({ game, force });
    this._pumpVideo();
  }

  _pump() {
    while (this.active < 3 && this.queue.length) {
      const { game, force } = this.queue.shift();
      this.active++;
      this._fetchImages(game, force)
        .catch((e) => this.log(`images ${game.id}: ${e.message}`))
        .finally(() => {
          this.active--;
          this.inFlight.delete(game.id);
          this.store.save();
          this.onUpdate(game.id, this.meta(game.id));
          if (this.store.data.settings.autoVideos !== false) this.enqueueVideo(game);
          if (this.store.data.settings.ostOnHover !== false) this.enqueueOst(game);
          this._pump();
        });
    }
  }

  _pumpVideo() {
    while (this.videoActive < 2 && this.videoQueue.length) {
      const { game, force } = this.videoQueue.shift();
      this.videoActive++;
      this._fetchVideo(game, force)
        .catch((e) => this.log(`video ${game.id}: ${e.message}`))
        .finally(() => {
          this.videoActive--;
          const m = this.meta(game.id);
          m.videoTried = true;
          this.store.save();
          this.onUpdate(game.id, m);
          this._pumpVideo();
        });
    }
  }

  // ---- OST : thème musical du jeu (audio seul, recherche YouTube via yt-dlp) ----
  enqueueOst(game, { force = false, priority = false } = {}) {
    const m = this.meta(game.id);
    // échec (souvent un 403 YouTube passager) : nouvel essai au bout de 6 h
    if (!force && !m.ost && m.ostTried && Date.now() - (m.ostTriedAt || 0) > 6 * 3600000) m.ostTried = false;
    if (!force && (m.ost || m.ostTried)) return;
    const i = this.ostQueue.findIndex((q) => q.game.id === game.id);
    if (i >= 0) {
      if (priority) this.ostQueue.unshift(this.ostQueue.splice(i, 1)[0]);
      return;
    }
    if (this.ostInFlight === game.id) return;
    if (priority) this.ostQueue.unshift({ game, force }); else this.ostQueue.push({ game, force });
    this._pumpOst();
  }

  _pumpOst() {
    while (this.ostActive < 1 && this.ostQueue.length) {
      const { game, force } = this.ostQueue.shift();
      this.ostActive++;
      this.ostInFlight = game.id;
      this._fetchOst(game, force)
        .catch((e) => this.log(`ost ${game.id}: ${e.message}`))
        .finally(() => {
          this.ostActive--;
          this.ostInFlight = null;
          const m = this.meta(game.id);
          m.ostTried = true;
          m.ostTriedAt = Date.now();
          this.store.save();
          this.onUpdate(game.id, m);
          this._pumpOst();
        });
    }
  }

  _findOst(d) {
    return fs.readdirSync(d).find((x) => /^ost\.(m4a|webm|opus|mp3|ogg)$/i.test(x)) || null;
  }

  async _fetchOst(game, force) {
    const m = this.meta(game.id);
    const d = this.dir(game.id);
    if (m.ostSource === 'custom' && m.ost && fs.existsSync(path.join(d, m.ost))) return;
    if (!force && m.ost && fs.existsSync(path.join(d, m.ost))) return;
    for (const f of fs.readdirSync(d)) if (/^ost\./i.test(f)) fs.rmSync(path.join(d, f), { force: true });
    // titre nettoyé : sans « Demo », sous-titres entre tirets, ™/®
    const name = (game.ostTitle || game.mediaTitle || game.title)
      .replace(/[™®©]/g, '').replace(/\s-[^-]{3,}-(\s|$)/g, ' ').replace(/\b(demo|playtest|beta)\b/gi, '')
      .replace(/\s+/g, ' ').trim();
    const q = `${name} OST main theme`;
    let printed = '';
    // « Chercher une autre OST » : les vidéos déjà refusées sont exclues
    const skip = (m.ostSkip || []).filter((id) => /^[\w-]{6,20}$/.test(id)).map((id) => ` & id != '${id}'`).join('');
    // 2 essais (YouTube renvoie parfois un 403 passager) avec une requête plus large au second
    for (const query of [q, `${name} soundtrack`]) {
      await this._ytdlp(['-q', '--no-warnings', '--no-playlist', '-i', '--max-downloads', '1', '--max-filesize', '25M',
        '--match-filter', `duration > 45 & duration < 720 & !is_live${skip}`,
        '-f', 'ba[ext=m4a]/ba[ext=webm]/ba', '-o', path.join(d, 'ost.%(ext)s'),
        '--print', 'after_move:%(id)s|%(title)s', `ytsearch10:${query}`], 180000, (out) => { printed += out; });
      if (this._findOst(d)) break;
    }
    const f = this._findOst(d);
    if (f) {
      const line = printed.trim().split(/\r?\n/).pop() || '';
      const cut = line.indexOf('|');
      m.ost = f;
      m.ostSource = 'youtube';
      m.ostVideoId = cut > 0 ? line.slice(0, cut) : '';
      m.ostName = cut > 0 ? line.slice(cut + 1) : line;
    } else {
      m.ost = null;
    }
  }

  async _json(url, headers = {}) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${url.split('?')[0]}`);
    return r.json();
  }

  async _download(url, dest, { minBytes = 2000 } = {}) {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
    if (!r.ok) return false;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < minBytes) return false;
    fs.writeFileSync(dest + '.part', buf);
    fs.renameSync(dest + '.part', dest);
    return true;
  }

  async _sgdb(pathname) {
    const key = this.getSecrets().steamgriddb;
    if (!key) return null;
    try {
      const j = await this._json(`https://www.steamgriddb.com/api/v2${pathname}`, { Authorization: `Bearer ${key}` });
      return j && j.success ? j.data : null;
    } catch (e) {
      this.log(`sgdb ${pathname}: ${e.message}`);
      return null;
    }
  }

  async _sgdbGameId(game) {
    if (game.source === 'steam') {
      const d = await this._sgdb(`/games/steam/${game.appid}`);
      if (d && d.id) return d.id;
    }
    const d = await this._sgdb(`/search/autocomplete/${encodeURIComponent(game.mediaTitle || game.title)}`);
    return d && d[0] ? d[0].id : null;
  }

  async _rawgGame(game) {
    const key = this.getSecrets().rawg;
    if (!key) return null;
    try {
      const j = await this._json(`https://api.rawg.io/api/games?key=${encodeURIComponent(key)}&search=${encodeURIComponent(game.mediaTitle || game.title)}&page_size=1&search_precise=true`);
      return j.results && j.results[0] ? j.results[0] : null;
    } catch (e) {
      this.log(`rawg: ${e.message}`);
      return null;
    }
  }

  // Recherche Steam par nom exact (on évite les faux positifs : « osu! » ≠ « McOsu »).
  async _steamSearch(title) {
    const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    try {
      const j = await this._json(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=english&cc=FR`);
      const hit = (j.items || []).find((it) => it.type === 'app' && norm(it.name) === norm(title));
      return hit ? String(hit.id) : null;
    } catch { return null; }
  }

  async _fetchImages(game, force) {
    const m = this.meta(game.id);
    const d = this.dir(game.id);
    const coverPath = path.join(d, 'cover.jpg');
    const heroPath = path.join(d, 'hero.jpg');
    const customCover = m.coverSource === 'custom' && m.cover && fs.existsSync(path.join(d, m.cover));
    let gotCover = customCover || (!force && m.cover && fs.existsSync(path.join(d, m.cover)));
    let gotHero = !force && m.hero && fs.existsSync(path.join(d, m.hero));

    // Jeux PC hors Steam : si le titre existe à l'identique sur le store Steam, on récupère ses médias officiels.
    let appid = game.appid;
    if (game.source === 'pc' && !appid) {
      appid = m.steamAppid || await this._steamSearch(game.mediaTitle || game.title);
      if (appid) m.steamAppid = appid;
    }
    // 1) Steam : CDN public (aucune clé nécessaire) + description du store.
    if (appid) {
      game = { ...game, appid };
      if (!gotCover) {
        for (const f of ['library_600x900_2x.jpg', 'library_600x900.jpg']) {
          if (await this._download(`${STEAM_CDN}/${game.appid}/${f}`, coverPath)) { gotCover = true; m.coverSource = 'steam'; m.cover = 'cover.jpg'; break; }
        }
      }
      try {
        const j = await this._json(`https://store.steampowered.com/api/appdetails?appids=${game.appid}&l=french`);
        const data = j[game.appid] && j[game.appid].data;
        if (data) {
          m.description = (data.short_description || '').replace(/<[^>]+>/g, '').trim();
          m.developer = (data.developers || [])[0] || '';
          m.year = data.release_date && data.release_date.date ? (data.release_date.date.match(/\d{4}/) || [''])[0] : '';
          const mv = (data.movies || []).find((x) => x.highlight) || (data.movies || [])[0];
          if (mv) m.steamMovie = (mv.mp4 && (mv.mp4['480'] || mv.mp4.max)) || (mv.webm && (mv.webm['480'] || mv.webm.max)) || mv.hls_h264 || null;
          if (data.screenshots && data.screenshots[0]) m.screens = data.screenshots.slice(0, 3).map((s) => s.path_thumbnail);
        }
      } catch (e) { this.log(`steam appdetails ${game.appid}: ${e.message}`); }
      if (!gotHero) {
        if (await this._download(`${STEAM_CDN}/${game.appid}/library_hero.jpg`, heroPath)) gotHero = true;
        else if (m.screens && m.screens[0] && await this._download(m.screens[0].replace('600x338', '1920x1080'), heroPath)) gotHero = true;
        else if (await this._download(`${STEAM_CDN}/${game.appid}/header.jpg`, heroPath)) gotHero = true;
      }
    }

    // 2) SteamGridDB (clé API facultative).
    if ((!gotCover || !gotHero) && this.getSecrets().steamgriddb) {
      const sid = await this._sgdbGameId(game);
      if (sid) {
        if (!gotCover) {
          const grids = await this._sgdb(`/grids/game/${sid}?dimensions=600x900,342x482,660x930&types=static`);
          if (grids && grids[0] && await this._download(grids[0].url, coverPath)) { gotCover = true; m.coverSource = 'steamgriddb'; }
        }
        if (!gotHero) {
          const heroes = await this._sgdb(`/heroes/game/${sid}?types=static`);
          if (heroes && heroes[0] && await this._download(heroes[0].url, heroPath)) gotHero = true;
        }
      }
    }

    // 3) Miniatures libretro (ROMs nommées No-Intro/Redump, sans clé) via le dépôt GitHub libretro-thumbnails.
    if (!gotCover && game.source === 'rom') {
      const sys = PLATFORMS[game.platform] && PLATFORMS[game.platform].libretro;
      if (sys) {
        const raw = game.romKind === 'file' ? path.basename(game.romPath).replace(/\.[^.]+$/, '') : game.title;
        const base = raw.replace(/[&*/:`<>?\|"]/g, '_');
        const t = game.title;
        const names = /\(/.test(base) ? [base] : [base, `${base} (USA)`, `${base} (Europe)`, `${base} (World)`, `${base} (USA, Europe)`];
        for (const v of [`${t} (USA)`, `${t} (Europe) (En,Fr,De,Es,It)`, `${t} (Europe)`, `${t} (USA, Europe)`]) if (!names.includes(v)) names.push(v);
        const repo = sys.replace(/ /g, '_');
        for (const n of names) {
          const url = `https://raw.githubusercontent.com/libretro-thumbnails/${encodeURIComponent(repo)}/master/Named_Boxarts/${encodeURIComponent(n)}.png`;
          if (await this._download(url, coverPath, { minBytes: 5000 })) { gotCover = true; m.coverSource = 'libretro'; break; }
        }
      }
    }

    // 4) RAWG : image de fond + description (clé facultative).
    if (!gotHero || !m.description) {
      const rg = await this._rawgGame(game);
      if (rg) {
        m.rawgId = rg.id;
        if (!gotHero && rg.background_image && await this._download(rg.background_image, heroPath)) gotHero = true;
        if (!m.year && rg.released) m.year = rg.released.slice(0, 4);
      }
    }

    m.cover = customCover ? m.cover : gotCover ? 'cover.jpg' : null;
    if (!customCover && !gotCover) m.coverSource = null;
    m.hero = gotHero ? 'hero.jpg' : null;
    m.done = true;
    m.fetchedAt = Date.now();
  }

  async _ytdlp(args, timeoutMs = 240000, onOut = null) {
    await this.ensureYtdlp();
    while (this._updating) await new Promise((r) => setTimeout(r, 500));
    const { ytdlp, ffmpeg } = this.tools();
    if (!ytdlp) return false;
    const full = [...args];
    if (ffmpeg) full.unshift('--ffmpeg-location', path.dirname(ffmpeg));
    return new Promise((resolve) => {
      const p = spawn(ytdlp, full, { windowsHide: true });
      let err = '';
      p.stderr.on('data', (c) => { err += c; if (err.length > 4000) err = err.slice(-4000); });
      p.stdout.on('data', (c) => { if (onOut) onOut(c.toString('utf8')); });
      const t = setTimeout(() => p.kill(), timeoutMs);
      p.on('error', () => { clearTimeout(t); resolve(false); });
      p.on('close', (code) => {
        clearTimeout(t);
        if (code !== 0 && code !== 101) this.log(`yt-dlp exit ${code}: ${err.slice(-400)}`);
        resolve(code === 0 || code === 101);
      });
    });
  }

  _findVideo(d) {
    const f = fs.readdirSync(d).find((x) => /^trailer\.(mp4|webm|mkv)$/i.test(x));
    return f || null;
  }

  async _fetchVideo(game, force) {
    const m = this.meta(game.id);
    const d = this.dir(game.id);
    if (!force && m.video && fs.existsSync(path.join(d, m.video))) return;
    for (const f of fs.readdirSync(d)) if (/^trailer\./i.test(f)) fs.rmSync(path.join(d, f), { force: true });
    const out = path.join(d, 'trailer.%(ext)s');
    const fmt = 'bv*[height<=540][ext=mp4]/bv*[height<=540]/b[height<=540]/b';

    // 1) Trailer du store Steam (mp4 direct ou HLS via yt-dlp).
    if ((game.source === 'steam' || m.steamAppid) && m.steamMovie) {
      if (/\.(mp4|webm)(\?|$)/i.test(m.steamMovie)) {
        const ext = /webm/i.test(m.steamMovie) ? 'webm' : 'mp4';
        if (await this._download(m.steamMovie, path.join(d, `trailer.${ext}`), { minBytes: 50000 })) { m.video = `trailer.${ext}`; m.videoSource = 'steam'; return; }
      } else if (await this._ytdlp(['-q', '--no-warnings', '-f', fmt, '-o', out, m.steamMovie])) {
        const f = this._findVideo(d);
        if (f) { m.video = f; m.videoSource = 'steam'; return; }
      }
    }

    // 2) RAWG (clips mp4 directs).
    if (this.getSecrets().rawg) {
      const key = this.getSecrets().rawg;
      const id = m.rawgId || (await this._rawgGame(game) || {}).id;
      if (id) {
        try {
          const j = await this._json(`https://api.rawg.io/api/games/${id}/movies?key=${encodeURIComponent(key)}`);
          const mv = j.results && j.results[0];
          const url = mv && mv.data && (mv.data['480'] || mv.data.max);
          if (url && await this._download(url, path.join(d, 'trailer.mp4'), { minBytes: 50000 })) { m.video = 'trailer.mp4'; m.videoSource = 'rawg'; return; }
        } catch (e) { this.log(`rawg movies: ${e.message}`); }
      }
    }

    // 3) yt-dlp : recherche YouTube « titre + plateforme + trailer ».
    const label = PLATFORMS[game.platform] ? PLATFORMS[game.platform].label : '';
    const name = game.mediaTitle || game.title;
    const q = (['steam', 'epic'].includes(game.source) ? `${name} official trailer`
      : game.source === 'pc' ? `${name} gameplay trailer`
        : `${name} ${label} official trailer`).replace(/\s+/g, ' ');
    const wantThumb = !m.hero;
    const args = ['-q', '--no-warnings', '--no-playlist', '-i', '--max-downloads', '1', '--max-filesize', '80M',
      '--match-filter', 'duration < 600 & !is_live', '-f', fmt, '-o', out];
    if (wantThumb) args.push('--write-thumbnail', '--convert-thumbnails', 'jpg', '-o', `thumbnail:${path.join(d, 'hero.%(ext)s')}`);
    args.push(`ytsearch4:${q}`);
    await this._ytdlp(args);
    const f = this._findVideo(d);
    if (f) { m.video = f; m.videoSource = 'youtube'; }
    // sans ffmpeg, la miniature YouTube reste en .webp (Chromium l'affiche très bien)
    const thumb = wantThumb && fs.readdirSync(d).find((x) => /^hero\.(jpg|webp|png)$/i.test(x));
    if (thumb) { m.hero = thumb; m.fetchedAt = Date.now(); }
  }
}

module.exports = { MediaFetcher, which };
