'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseVdf, getCI } = require('./vdf.cjs');

const NON_GAMES = new Set(['228980', '1070560', '1391110', '1628350', '1493710', '2180100', '250820', '1826330']);
const NON_GAME_RE = /(redistributable|proton\b|steam linux runtime|steamvr|steamworks|dedicated server|soundtrack)/i;

function steamRootCandidates() {
  const out = [];
  try {
    const q = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', windowsHide: true });
    const m = q.match(/SteamPath\s+REG_SZ\s+(.+)/);
    if (m) out.push(path.normalize(m[1].trim()));
  } catch { /* clé absente */ }
  for (const k of ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'HKLM\\SOFTWARE\\Valve\\Steam']) {
    try {
      const q = execFileSync('reg', ['query', k, '/v', 'InstallPath'], { encoding: 'utf8', windowsHide: true });
      const m = q.match(/InstallPath\s+REG_SZ\s+(.+)/);
      if (m) out.push(path.normalize(m[1].trim()));
    } catch { /* clé absente */ }
  }
  out.push('C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam');
  return [...new Set(out.map((p) => p.toLowerCase()))].map((lp) => out.find((p) => p.toLowerCase() === lp));
}

function libraryFolders(steamRoot) {
  const libs = [steamRoot];
  const vdfPath = path.join(steamRoot, 'steamapps', 'libraryfolders.vdf');
  if (fs.existsSync(vdfPath)) {
    const data = parseVdf(fs.readFileSync(vdfPath, 'utf8'));
    const lf = getCI(data, 'libraryfolders') || {};
    for (const key of Object.keys(lf)) {
      const entry = lf[key];
      if (typeof entry === 'string') libs.push(entry); // ancien format : "1" "D:\\Games"
      else if (entry && getCI(entry, 'path')) libs.push(getCI(entry, 'path'));
    }
  }
  return [...new Set(libs.map((p) => path.normalize(p)))];
}

function parseManifest(file, libPath) {
  const data = parseVdf(fs.readFileSync(file, 'utf8'));
  const st = getCI(data, 'AppState');
  if (!st) return null;
  const appid = String(getCI(st, 'appid') || '');
  const name = getCI(st, 'name') || '';
  const flags = parseInt(getCI(st, 'StateFlags') || '0', 10);
  if (!appid || NON_GAMES.has(appid) || NON_GAME_RE.test(name)) return null;
  if (!(flags & 4)) return null; // pas entièrement installé
  const installdir = getCI(st, 'installdir') || '';
  return {
    id: `steam-${appid}`,
    source: 'steam',
    platform: 'steam',
    title: name,
    appid,
    installDir: installdir ? path.join(libPath, 'steamapps', 'common', installdir) : null,
    sizeOnDisk: Number(getCI(st, 'SizeOnDisk') || 0),
    lastPlayedSteam: Number(getCI(st, 'LastPlayed') || 0) * 1000,
  };
}

function scanSteam(extraRoots = []) {
  const games = new Map();
  const roots = [...extraRoots, ...steamRootCandidates()].filter((r) => r && fs.existsSync(path.join(r, 'steamapps')));
  for (const root of roots) {
    for (const lib of libraryFolders(root)) {
      const sa = path.join(lib, 'steamapps');
      let files = [];
      try { files = fs.readdirSync(sa); } catch { continue; }
      for (const f of files) {
        if (!/^appmanifest_\d+\.acf$/i.test(f)) continue;
        try {
          const g = parseManifest(path.join(sa, f), lib);
          if (g && !games.has(g.id)) games.set(g.id, g);
        } catch { /* manifeste illisible */ }
      }
    }
  }
  return [...games.values()];
}

module.exports = { scanSteam, parseManifest, libraryFolders, steamRootCandidates };
