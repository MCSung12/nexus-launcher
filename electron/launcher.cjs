'use strict';
// Lancement des jeux + suivi du temps de jeu.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { epicLaunchUri } = require('./scanners/epic.cjs');
const { buildArgs } = require('./scanners/roms.cjs');

const POLL_MS = 5000;
const DETECT_TIMEOUT_MS = 4 * 60 * 1000;

// Renvoie true si un processus tourne depuis le dossier d'installation.
function processRunningUnder(dir) {
  return new Promise((resolve) => {
    const safe = dir.replace(/'/g, "''").replace(/[\\/]+$/, '') + '\\';
    const ps = `$d='${safe}'; @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($d, [System.StringComparison]::OrdinalIgnoreCase) }).Count`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 }, (err, out) => {
      if (err) return resolve(false);
      resolve(parseInt(String(out).trim(), 10) > 0);
    });
  });
}

class Launcher {
  constructor({ store, openExternal, onSession, log }) {
    this.store = store;
    this.openExternal = openExternal;
    this.onSession = onSession;
    this.log = log || (() => {});
    this.sessions = new Map(); // id -> { start, timer }
  }

  running() { return [...this.sessions.keys()]; }

  _begin(id) {
    if (this.sessions.has(id)) return this.sessions.get(id);
    const s = { start: Date.now(), timer: null };
    this.sessions.set(id, s);
    const pt = this.store.data.playtime[id] || (this.store.data.playtime[id] = { seconds: 0, sessions: 0, lastPlayed: 0 });
    pt.lastPlayed = Date.now();
    pt.sessions += 1;
    this.store.save();
    this.onSession({ id, state: 'running' });
    return s;
  }

  _end(id) {
    const s = this.sessions.get(id);
    if (!s) return;
    clearInterval(s.timer);
    this.sessions.delete(id);
    const secs = Math.max(0, Math.round((Date.now() - s.start) / 1000));
    const pt = this.store.data.playtime[id] || (this.store.data.playtime[id] = { seconds: 0, sessions: 0, lastPlayed: 0 });
    pt.seconds += secs;
    pt.lastPlayed = Date.now();
    this.store.save();
    this.onSession({ id, state: 'stopped', added: secs, playtime: pt });
  }

  // Suivi par processus pour les jeux lancés via Steam/Epic (lancement indirect).
  _watchDir(id, dir) {
    if (!dir || !fs.existsSync(dir)) {
      this.log(`pas de dossier à surveiller pour ${id}`);
      return;
    }
    const pending = { start: null, misses: 0, t0: Date.now() };
    this.onSession({ id, state: 'launching' });
    const tick = async () => {
      const up = await processRunningUnder(dir);
      if (up) {
        pending.misses = 0;
        if (!this.sessions.has(id)) {
          const s = this._begin(id);
          s.timer = pending.timer;
        }
      } else if (this.sessions.has(id)) {
        if (++pending.misses >= 2) this._end(id);
      } else if (Date.now() - pending.t0 > DETECT_TIMEOUT_MS) {
        clearInterval(pending.timer);
        this.onSession({ id, state: 'idle' });
      }
    };
    pending.timer = setInterval(tick, POLL_MS);
    setTimeout(tick, 2500);
  }

  async launch(game) {
    if (this.sessions.has(game.id)) return { ok: true, already: true };
    if (game.source === 'steam') {
      await this.openExternal(`steam://rungameid/${game.appid}`);
      this._watchDir(game.id, game.installDir);
      return { ok: true };
    }
    if (game.source === 'epic') {
      await this.openExternal(epicLaunchUri(game));
      this._watchDir(game.id, game.installDir);
      return { ok: true };
    }
    if (game.source === 'pc') {
      if (!fs.existsSync(game.exe)) return { ok: false, error: `Exécutable introuvable : ${game.exe}` };
      try {
        // lancement détaché ; le suivi se fait par les processus du dossier du jeu
        // (couvre les lanceurs qui relancent le vrai exe, comme osu!lazer)
        const child = spawn(game.exe, buildArgs(game.args || '', '').filter(Boolean), { cwd: game.cwd || path.dirname(game.exe), detached: true, stdio: 'ignore', windowsHide: false });
        child.on('error', (e) => this.log(`spawn ${game.id}: ${e.message}`));
        child.unref();
        this._watchDir(game.id, game.installDir || path.dirname(game.exe));
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    }
    if (game.source === 'rom') {
      const folder = (this.store.data.romFolders || []).find((f) => f.id === game.folderId);
      if (!folder || !folder.emulator) return { ok: false, error: "Aucun émulateur configuré pour ce dossier." };
      if (!fs.existsSync(folder.emulator)) return { ok: false, error: `Émulateur introuvable : ${folder.emulator}` };
      let target = game.romPath;
      if (game.romKind === 'folder') {
        const eboot = ['eboot.bin', 'EBOOT.BIN', 'PS3_GAME/USRDIR/EBOOT.BIN'].map((r) => path.join(game.romPath, r)).find((p) => fs.existsSync(p));
        if (eboot) target = eboot;
      }
      const args = buildArgs(folder.args, target);
      try {
        const child = spawn(folder.emulator, args, { cwd: path.dirname(folder.emulator), detached: false, windowsHide: false, stdio: 'ignore' });
        child.on('error', (e) => { this.log(`spawn ${game.id}: ${e.message}`); this._end(game.id); });
        child.on('exit', () => this._end(game.id));
        this._begin(game.id);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    }
    return { ok: false, error: 'Source inconnue' };
  }

  stopAll() { for (const id of [...this.sessions.keys()]) this._end(id); }
}

module.exports = { Launcher, processRunningUnder };
