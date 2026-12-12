'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PLATFORMS = require('../../shared/platforms.json');

const MAX_DEPTH = 5;

function cleanTitle(raw) {
  let t = raw.replace(/\.[^.]+$/, '');
  t = t.replace(/[_]+/g, ' ');
  // noms « tout-en-tirets » (Super-Mario-Galaxy-2-Europe-En,Fr,De) → espaces + région/langues retirées
  if (!/\s/.test(t) && t.includes('-')) {
    t = t.replace(/-/g, ' ').replace(/\s+(USA|Europe|Japan|World|PAL|NTSC|EUR|JPN|Fr|En)\b.*$/i, '');
  }
  t = t.replace(/\s*[[(][^\])]*[\])]/g, ''); // (USA) [!] (Rev 1) [CUSA12345]...
  t = t.replace(/\b[A-Z]{4}\d{5}\b/g, '');    // codes produits (CUSA00001, BLES01234)
  t = t.replace(/\s{2,}/g, ' ').trim();
  return t || raw;
}

// Lecture du titre dans un PARAM.SFO (PS3/PS4/PS5).
function readSfoTitle(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.readUInt32BE(0) !== 0x00505346) return null; // "\0PSF"
    const keyTable = b.readUInt32LE(8);
    const dataTable = b.readUInt32LE(12);
    const count = b.readUInt32LE(16);
    for (let i = 0; i < count; i++) {
      const e = 20 + i * 16;
      const kOff = b.readUInt16LE(e);
      const len = b.readUInt32LE(e + 4);
      const dOff = b.readUInt32LE(e + 12);
      let k = '';
      for (let j = keyTable + kOff; b[j] !== 0 && j < b.length; j++) k += String.fromCharCode(b[j]);
      if (k === 'TITLE') return b.slice(dataTable + dOff, dataTable + dOff + len).toString('utf8').replace(/\0+$/, '').trim();
    }
  } catch { /* pas de SFO */ }
  return null;
}

function folderGameTitle(dir) {
  for (const rel of ['sce_sys/param.sfo', 'PS3_GAME/PARAM.SFO', 'PARAM.SFO']) {
    const t = readSfoTitle(path.join(dir, rel));
    if (t) return t;
  }
  return cleanTitle(path.basename(dir));
}

function hasMarker(dir, markers, entries) {
  const lower = new Set(entries.map((e) => e.name.toLowerCase()));
  return markers.some((m) => lower.has(m.toLowerCase()));
}

function gameId(platform, p) {
  return `rom-${platform}-${crypto.createHash('sha1').update(p.toLowerCase()).digest('hex').slice(0, 12)}`;
}

function scanFolder(cfg) {
  const plat = PLATFORMS[cfg.platform];
  if (!plat || !cfg.path || !fs.existsSync(cfg.path)) return [];
  const exts = new Set((cfg.extensions && cfg.extensions.length ? cfg.extensions : plat.ext || []).map((e) => e.toLowerCase().replace(/^\./, '')));
  const markers = plat.folderMarkers || [];
  const found = [];

  function walk(dir, depth) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (depth > 0 && markers.length && hasMarker(dir, markers, entries)) {
      found.push({ kind: 'folder', p: dir, title: folderGameTitle(dir) });
      return;
    }
    const files = entries.filter((e) => e.isFile());
    const names = new Set(files.map((f) => f.name.toLowerCase()));
    // Les .bin/.iso référencés par un .cue/.m3u du même nom sont ignorés.
    const covered = new Set();
    for (const f of files) {
      const ext = path.extname(f.name).slice(1).toLowerCase();
      if (ext === 'cue' || ext === 'm3u') {
        try {
          const txt = fs.readFileSync(path.join(dir, f.name), 'utf8');
          for (const m of txt.matchAll(/FILE\s+"([^"]+)"/gi)) covered.add(m[1].toLowerCase());
          if (ext === 'm3u') for (const line of txt.split(/\r?\n/)) if (line.trim()) covered.add(path.basename(line.trim()).toLowerCase());
        } catch { /* ignore */ }
      }
    }
    for (const f of files) {
      const lower = f.name.toLowerCase();
      const ext = path.extname(lower).slice(1);
      if (!exts.has(ext) || covered.has(lower)) continue;
      if (ext === 'bin' && names.has(lower.replace(/\.bin$/, '.cue'))) continue;
      found.push({ kind: 'file', p: path.join(dir, f.name), title: cleanTitle(f.name) });
    }
    if (depth < MAX_DEPTH) {
      for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.')) walk(path.join(dir, e.name), depth + 1);
    }
  }
  walk(cfg.path, 0);

  return found.map((f) => ({
    id: gameId(cfg.platform, f.p),
    source: 'rom',
    platform: cfg.platform,
    title: f.title,
    romPath: f.p,
    romKind: f.kind,
    folderId: cfg.id,
  }));
}

function scanRoms(folders = []) {
  const map = new Map();
  for (const cfg of folders) for (const g of scanFolder(cfg)) if (!map.has(g.id)) map.set(g.id, g);
  return [...map.values()];
}

// Arguments conseillés selon l'émulateur choisi (détecté par le nom de l'exe).
const EMULATOR_PRESETS = [
  { re: /dolphin/i, args: '-b -e "{rom}"', name: 'Dolphin' },
  { re: /cemu/i, args: '-f -g "{rom}"', name: 'Cemu' },
  { re: /pcsx2/i, args: '-fullscreen -- "{rom}"', name: 'PCSX2' },
  { re: /rpcs3/i, args: '--no-gui "{rom}"', name: 'RPCS3' },
  { re: /shadps4/i, args: '-g "{rom}"', name: 'shadPS4' },
  { re: /(ryujinx|yuzu|suyu|sudachi|citron|eden)/i, args: '"{rom}"', name: 'Switch' },
  { re: /duckstation/i, args: '-batch -fullscreen -- "{rom}"', name: 'DuckStation' },
  { re: /ppsspp/i, args: '"{rom}"', name: 'PPSSPP' },
  { re: /retroarch/i, args: '-f "{rom}"', name: 'RetroArch (ajoutez -L <core>)' },
  { re: /(citra|lime3ds|azahar)/i, args: '"{rom}"', name: '3DS' },
  { re: /melonds/i, args: '"{rom}"', name: 'melonDS' },
  { re: /xemu/i, args: '-dvd_path "{rom}"', name: 'xemu' },
  { re: /xenia/i, args: '"{rom}"', name: 'Xenia' },
  { re: /(project64|simple64|mupen)/i, args: '"{rom}"', name: 'N64' },
];

function presetArgs(exePath) {
  const base = path.basename(exePath || '');
  const p = EMULATOR_PRESETS.find((x) => x.re.test(base));
  return p ? p.args : '"{rom}"';
}

// Découpe un modèle d'arguments en tableau en respectant les guillemets.
function buildArgs(template, romPath) {
  const tpl = template && template.trim() ? template : '"{rom}"';
  const out = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(tpl))) out.push((m[1] !== undefined ? m[1] : m[2]).split('{rom}').join(romPath));
  return out;
}

module.exports = { scanRoms, scanFolder, cleanTitle, presetArgs, buildArgs, readSfoTitle };
