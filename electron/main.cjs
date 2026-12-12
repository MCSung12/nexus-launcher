'use strict';
const { app, BrowserWindow, ipcMain, protocol, shell, dialog, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { JsonStore } = require('./store.cjs');
const { scanSteam } = require('./scanners/steam.cjs');
const { scanEpic, DEFAULT_MANIFESTS } = require('./scanners/epic.cjs');
const { scanRoms, presetArgs } = require('./scanners/roms.cjs');
const { scanPc, pcId, titleFromExe, detectKnown } = require('./scanners/pc.cjs');
const { MediaFetcher } = require('./media.cjs');
const { Launcher } = require('./launcher.cjs');
const PLATFORMS = require('../shared/platforms.json');

app.setName('Nexus Launcher');
if (process.env.NEXUS_USERDATA) app.setPath('userData', process.env.NEXUS_USERDATA);
if (process.env.NEXUS_SELFTEST) {
  // fenêtre de test hors écran : sans ça, Chromium la considère masquée et ralentit le rendu
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
}
protocol.registerSchemesAsPrivileged([
  { scheme: 'nexus', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: false } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

const USER = app.getPath('userData');
const CACHE = path.join(USER, 'cache');
const LOG = path.join(USER, 'nexus.log');
function log(msg) {
  try { fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${msg}\n`); } catch { /* ignore */ }
}

const DEFAULT_SETTINGS = {
  autoVideos: true, autoDownloadTools: true, ytdlpPath: '', ffmpegPath: '', epicManifestDir: DEFAULT_MANIFESTS, steamExtraRoots: [], videoOpacity: 0.25, hoverDelay: 300,
  music: true, musicVolume: 0.35, musicSource: 'ambient', musicFolder: '', musicPauseOnBlur: true, uiSounds: true, introAnimation: true,
  ostOnHover: true, ostVolume: 0.55,
};
const store = new JsonStore(path.join(USER, 'config.json'), {
  settings: DEFAULT_SETTINGS,
  romFolders: [],
  pcGames: [],
  playtime: {},
  media: {},
  hidden: [],
});
store.data.settings = { ...DEFAULT_SETTINGS, ...store.data.settings };
if (!Array.isArray(store.data.pcGames)) store.data.pcGames = [];
// Les clés API restent dans un fichier privé séparé, jamais renvoyé à l'interface.
const secrets = new JsonStore(path.join(USER, 'secrets.json'), { steamgriddb: '', rawg: '' });

let win = null;
let games = [];

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

const media = new MediaFetcher({
  cacheDir: CACHE,
  binDir: path.join(USER, 'bin'),
  store,
  onTools: (tools) => send('tools', tools),
  getSecrets: () => secrets.data,
  onUpdate: (id, m) => send('media:update', { id, media: publicMedia(id, m) }),
  log,
});

const launcher = new Launcher({
  store,
  openExternal: (u) => shell.openExternal(u),
  onSession: (ev) => send('session', ev),
  log,
});

function publicMedia(id, m = store.data.media[id] || {}) {
  const g = games.find((x) => x.id === id) || {};
  const dir = id.replace(/[^a-z0-9_-]/gi, '_');
  const v = m.fetchedAt || 0;
  const u = (f) => (f ? `nexus://media/${dir}/${f}?v=${v}` : null);
  return {
    cover: u(m.cover),
    hero: u(m.hero),
    video: u(m.video),
    ost: u(m.ost),
    ostName: m.ostSource === 'custom' ? (m.ostName || 'OST personnalisée') : (m.ostName || ''),
    ostCustom: m.ostSource === 'custom',
    ostPending: !m.ost && !m.ostTried,
    coverScan: m.coverSource === 'libretro',
    coverCustom: m.coverSource === 'custom',
    brand: g.brand || null,
    description: g.description || m.description || '',
    developer: g.developer || m.developer || '',
    year: g.year || m.year || '',
    pending: !m.done,
    videoPending: !m.video && !m.videoTried,
  };
}

function scanAll() {
  const s = store.data.settings;
  let list = [];
  try { list = list.concat(scanSteam(s.steamExtraRoots || [])); } catch (e) { log(`steam: ${e.stack}`); }
  try { list = list.concat(scanEpic(s.epicManifestDir || DEFAULT_MANIFESTS)); } catch (e) { log(`epic: ${e.stack}`); }
  try { list = list.concat(scanRoms(store.data.romFolders)); } catch (e) { log(`roms: ${e.stack}`); }
  try { list = list.concat(scanPc(store.data.pcGames)); } catch (e) { log(`pc: ${e.stack}`); }
  const hidden = new Set(store.data.hidden || []);
  games = list.filter((g) => !hidden.has(g.id)).sort((a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' }));
  for (const g of games) media.enqueue(g);
  log(`scan: ${games.length} jeux`);
  return games;
}

function libraryPayload() {
  const sec = secrets.data;
  return {
    games: games.map((g) => ({
      id: g.id,
      title: g.title,
      platform: g.platform,
      source: g.source,
      romPath: g.romPath || null,
      installDir: g.installDir || null,
      exe: g.exe || null,
      auto: !!g.auto,
      missing: !!g.missing,
      playtime: store.data.playtime[g.id] || { seconds: 0, sessions: 0, lastPlayed: 0 },
      media: publicMedia(g.id),
    })),
    platforms: PLATFORMS,
    running: launcher.running(),
    romFolders: store.data.romFolders,
    pcGames: games.filter((g) => g.source === 'pc').map((g) => ({ id: g.id, title: g.title, exe: g.exe, args: g.args, mediaTitle: g.mediaTitle, ostTitle: g.ostTitle, auto: g.auto, missing: g.missing })),
    settings: store.data.settings,
    keys: { steamgriddb: !!sec.steamgriddb, rawg: !!sec.rawg },
    tools: media.tools(),
  };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 940,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#07080c',
    title: 'Nexus Launcher',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#e8ecf4', height: 44 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: !process.env.NEXUS_SELFTEST,
    },
  });
  win.once('ready-to-show', () => {
    if (process.env.NEXUS_SELFTEST) { win.setPosition(-3200, 40); win.showInactive(); } // hors écran : n'interfère pas avec l'utilisateur
    else win.show();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:') && !url.startsWith('http://localhost:5173')) e.preventDefault();
  });
  if (process.env.NEXUS_DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  if (process.env.NEXUS_SELFTEST) require('./selftest.cjs').run(win, process.env.NEXUS_SELFTEST, { media, store, getGames: () => games });
}

const MIME = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.flac': 'audio/flac', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska' };

function serveMedia(request) {
  const url = new URL(request.url);
  const bases = { media: CACHE, music: store.data.settings.musicFolder };
  const base = bases[url.host];
  if (!base) return new Response('not found', { status: 404 });
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.resolve(base, rel);
  if (!file.startsWith(path.resolve(base) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('not found', { status: 404 });
  const size = fs.statSync(file).size;
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' };
  const range = request.headers.get('range');
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m) {
    let start = m[1] ? parseInt(m[1], 10) : size - parseInt(m[2], 10);
    let end = m[1] && m[2] ? parseInt(m[2], 10) : size - 1;
    if (start >= size || start < 0) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    end = Math.min(end, size - 1);
    const stream = Readable.toWeb(fs.createReadStream(file, { start, end }));
    return new Response(stream, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
}

function newId() { return Math.random().toString(36).slice(2, 10); }

function registerIpc() {
  ipcMain.handle('library:get', () => libraryPayload());
  ipcMain.handle('library:scan', () => { scanAll(); return libraryPayload(); });
  ipcMain.handle('game:launch', async (_e, id) => {
    const g = games.find((x) => x.id === id);
    if (!g) return { ok: false, error: 'Jeu introuvable' };
    log(`launch ${id}`);
    return launcher.launch(g);
  });
  ipcMain.handle('game:hide', (_e, id) => {
    store.data.hidden = [...new Set([...(store.data.hidden || []), id])];
    store.save();
    games = games.filter((g) => g.id !== id);
    return libraryPayload();
  });
  ipcMain.handle('game:showFolder', (_e, id) => {
    const g = games.find((x) => x.id === id);
    const p = g && (g.romPath || g.installDir);
    if (p) shell.showItemInFolder(p);
  });
  ipcMain.handle('media:refresh', (_e, id) => {
    const g = games.find((x) => x.id === id);
    if (!g) return false;
    const m = store.data.media[g.id] || {};
    m.done = false; m.videoTried = false;
    store.data.media[g.id] = m;
    media.enqueue(g, { force: true });
    return true;
  });
  ipcMain.handle('media:refetchMissing', () => {
    for (const g of games) {
      const m = store.data.media[g.id] || {};
      if (!m.cover || !m.hero) { m.done = false; store.data.media[g.id] = m; media.enqueue(g, { force: false }); }
      if (!m.video) { m.videoTried = false; media.enqueueVideo(g); }
    }
    return true;
  });
  ipcMain.handle('folders:add', (_e, f) => {
    if (!PLATFORMS[f.platform] || !f.path) return { ok: false, error: 'Plateforme ou dossier manquant' };
    const entry = { id: newId(), platform: f.platform, path: f.path, emulator: f.emulator || '', args: f.args || presetArgs(f.emulator) };
    store.data.romFolders.push(entry);
    store.saveNow();
    scanAll();
    return { ok: true, library: libraryPayload() };
  });
  ipcMain.handle('folders:update', (_e, f) => {
    const cur = store.data.romFolders.find((x) => x.id === f.id);
    if (!cur) return { ok: false };
    Object.assign(cur, { platform: f.platform || cur.platform, path: f.path || cur.path, emulator: f.emulator ?? cur.emulator, args: f.args ?? cur.args });
    store.saveNow();
    scanAll();
    return { ok: true, library: libraryPayload() };
  });
  ipcMain.handle('folders:remove', (_e, id) => {
    store.data.romFolders = store.data.romFolders.filter((x) => x.id !== id);
    store.saveNow();
    scanAll();
    return { ok: true, library: libraryPayload() };
  });
  // ---- jeux PC (hors Steam/Epic) ----
  ipcMain.handle('pc:add', (_e, file) => {
    if (!file) return { ok: false };
    let exe = file, args = '', cwd = '';
    if (/\.lnk$/i.test(file)) {
      try {
        const l = shell.readShortcutLink(file);
        exe = l.target; args = l.args || ''; cwd = l.cwd || '';
      } catch (e) { return { ok: false, error: 'Raccourci illisible' }; }
    }
    if (!exe || !fs.existsSync(exe)) return { ok: false, error: 'Exécutable introuvable' };
    if (!/\.(exe|bat|cmd)$/i.test(exe)) return { ok: false, error: 'Choisissez un fichier .exe (ou un raccourci vers un .exe)' };
    const id = pcId(exe);
    if (store.data.pcGames.some((g) => g.id === id)) return { ok: false, error: 'Ce jeu est déjà dans la bibliothèque' };
    const fromLnk = /\.lnk$/i.test(file) ? path.basename(file).replace(/\.lnk$/i, '') : '';
    store.data.pcGames.push({ id, title: fromLnk || titleFromExe(exe), exe, args, cwd });
    store.data.hidden = (store.data.hidden || []).filter((h) => h !== id);
    store.saveNow();
    scanAll();
    return { ok: true, id, library: libraryPayload() };
  });
  ipcMain.handle('pc:update', (_e, patch) => {
    let cur = store.data.pcGames.find((g) => g.id === patch.id);
    if (!cur) {
      // jeu détecté automatiquement : on crée une fiche utilisateur pour mémoriser les changements
      const g = games.find((x) => x.id === patch.id && x.source === 'pc');
      if (!g) return { ok: false };
      cur = { id: g.id, title: g.title, exe: g.exe, args: g.args, description: g.description, developer: g.developer, year: g.year, auto: true };
      store.data.pcGames.push(cur);
    }
    for (const k of ['title', 'args', 'mediaTitle', 'ostTitle']) if (typeof patch[k] === 'string') cur[k] = patch[k].trim();
    if (!cur.title) cur.title = titleFromExe(cur.exe);
    store.saveNow();
    scanAll();
    if (patch.ostTitle !== undefined) {
      const g = games.find((x) => x.id === cur.id);
      const m = store.data.media[cur.id] || {};
      if (m.ostSource !== 'custom') { m.ost = null; m.ostTried = false; store.data.media[cur.id] = m; if (g) media.enqueueOst(g, { force: true, priority: true }); }
    }
    if (patch.mediaTitle !== undefined) {
      const g = games.find((x) => x.id === cur.id);
      const m = store.data.media[cur.id] || {};
      m.done = false; m.videoTried = false; store.data.media[cur.id] = m;
      if (g) media.enqueue(g, { force: true });
    }
    return { ok: true, library: libraryPayload() };
  });
  ipcMain.handle('pc:remove', (_e, id) => {
    store.data.pcGames = store.data.pcGames.filter((g) => g.id !== id);
    // un jeu détecté automatiquement reviendrait au prochain scan : on le masque
    if (detectKnown().some((k) => k.id === id)) store.data.hidden = [...new Set([...(store.data.hidden || []), id])];
    store.saveNow();
    scanAll();
    return { ok: true, library: libraryPayload() };
  });
  ipcMain.handle('dialog:game', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choisir le jeu (.exe ou raccourci)', properties: ['openFile'], filters: [{ name: 'Jeux', extensions: ['exe', 'lnk', 'bat', 'cmd'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  // ---- jaquette personnalisée ----
  ipcMain.handle('media:setCover', async (_e, id) => {
    const g = games.find((x) => x.id === id);
    if (!g) return false;
    const r = await dialog.showOpenDialog(win, { title: 'Choisir une jaquette', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
    if (r.canceled) return false;
    const src = r.filePaths[0];
    const ext = path.extname(src).toLowerCase() === '.png' ? '.png' : path.extname(src).toLowerCase() === '.webp' ? '.webp' : '.jpg';
    const dir = media.dir(id);
    for (const f of fs.readdirSync(dir)) if (/^custom-cover\./.test(f)) fs.rmSync(path.join(dir, f), { force: true });
    fs.copyFileSync(src, path.join(dir, 'custom-cover' + ext));
    const m = media.meta(id);
    m.cover = 'custom-cover' + ext; m.coverSource = 'custom'; m.fetchedAt = Date.now();
    store.save();
    send('media:update', { id, media: publicMedia(id, m) });
    return true;
  });
  ipcMain.handle('media:clearCover', (_e, id) => {
    const g = games.find((x) => x.id === id);
    if (!g) return false;
    const m = media.meta(id);
    if (m.coverSource === 'custom') { m.coverSource = null; m.cover = null; }
    m.done = false;
    media.enqueue(g, { force: true });
    return true;
  });
  // ---- OST : priorité au survol, fichier personnalisé ----
  ipcMain.handle('ost:want', (_e, id) => {
    const g = games.find((x) => x.id === id);
    if (g && store.data.settings.ostOnHover !== false) media.enqueueOst(g, { priority: true });
    return true;
  });
  ipcMain.handle('ost:set', async (_e, id) => {
    const g = games.find((x) => x.id === id);
    if (!g) return false;
    const r = await dialog.showOpenDialog(win, { title: 'Choisir la musique du jeu', properties: ['openFile'], filters: [{ name: 'Audio', extensions: ['mp3', 'm4a', 'ogg', 'opus', 'webm', 'wav', 'flac'] }] });
    if (r.canceled) return false;
    const src = r.filePaths[0];
    const ext = path.extname(src).toLowerCase();
    const dir = media.dir(id);
    for (const f of fs.readdirSync(dir)) if (/^(ost|custom-ost)\./i.test(f)) fs.rmSync(path.join(dir, f), { force: true });
    fs.copyFileSync(src, path.join(dir, 'custom-ost' + ext));
    const m = media.meta(id);
    m.ost = 'custom-ost' + ext; m.ostSource = 'custom'; m.ostName = path.basename(src, ext); m.ostTried = true; m.fetchedAt = Date.now();
    store.save();
    send('media:update', { id, media: publicMedia(id, m) });
    return true;
  });
  ipcMain.handle('ost:refresh', (_e, id) => {
    const g = games.find((x) => x.id === id);
    if (!g) return false;
    const m = media.meta(id);
    const dir = media.dir(id);
    for (const f of fs.readdirSync(dir)) if (/^(ost|custom-ost)\./i.test(f)) fs.rmSync(path.join(dir, f), { force: true });
    if (m.ostSource === 'youtube' && m.ostVideoId) m.ostSkip = [...new Set([...(m.ostSkip || []), m.ostVideoId])].slice(-8);
    m.ost = null; m.ostSource = null; m.ostName = ''; m.ostTried = false;
    send('media:update', { id, media: publicMedia(id, m) });
    media.enqueueOst(g, { force: true, priority: true });
    return true;
  });
  // ---- musique : liste des fichiers du dossier choisi ----
  ipcMain.handle('music:list', () => {
    const dir = store.data.settings.musicFolder;
    if (!dir || !fs.existsSync(dir)) return [];
    const out = [];
    const walk = (d, depth) => {
      let ents = [];
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        const full = path.join(d, e.name);
        if (e.isDirectory() && depth < 2) walk(full, depth + 1);
        else if (/\.(mp3|ogg|opus|m4a|wav|flac)$/i.test(e.name)) out.push(path.relative(dir, full).split(path.sep).map(encodeURIComponent).join('/'));
      }
    };
    walk(dir, 0);
    return out.slice(0, 2000).map((rel) => ({ url: `nexus://music/${rel}`, name: decodeURIComponent(rel.split('/').pop()).replace(/\.[^.]+$/, '') }));
  });
  ipcMain.handle('emulator:preset', (_e, exe) => presetArgs(exe));
  ipcMain.handle('dialog:folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:exe', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Programmes', extensions: ['exe', 'bat', 'cmd', 'lnk'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('settings:set', (_e, patch) => {
    const allowed = ['autoVideos', 'autoDownloadTools', 'ytdlpPath', 'ffmpegPath', 'epicManifestDir', 'steamExtraRoots', 'videoOpacity', 'hoverDelay',
      'music', 'musicVolume', 'musicSource', 'musicFolder', 'musicPauseOnBlur', 'uiSounds', 'introAnimation', 'ostOnHover', 'ostVolume'];
    for (const k of allowed) if (k in patch) store.data.settings[k] = patch[k];
    store.saveNow();
    media.resetTools();
    return libraryPayload();
  });
  // Les clés sont écrites dans secrets.json ; seules leurs présences sont renvoyées.
  ipcMain.handle('secrets:set', (_e, patch) => {
    for (const k of ['steamgriddb', 'rawg']) {
      if (patch[k] === null) secrets.data[k] = '';
      else if (typeof patch[k] === 'string' && patch[k].trim()) secrets.data[k] = patch[k].trim();
    }
    secrets.saveNow();
    return { steamgriddb: !!secrets.data.steamgriddb, rawg: !!secrets.data.rawg };
  });
}

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => {
  fs.mkdirSync(CACHE, { recursive: true });
  protocol.handle('nexus', (req) => {
    try { return serveMedia(req); } catch (e) { log(`media: ${e.message}`); return new Response('error', { status: 500 }); }
  });
  Menu.setApplicationMenu(null);
  registerIpc();
  scanAll();
  createWindow();
});

app.on('before-quit', () => {
  launcher.stopAll();
  store.saveNow();
});
app.on('window-all-closed', () => app.quit());
