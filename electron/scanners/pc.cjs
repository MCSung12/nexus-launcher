'use strict';
// Jeux PC hors Steam/Epic : ajoutés à la main (exe ou raccourci) + détection de quelques jeux connus.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOCAL = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');

// Jeux connus détectés automatiquement (emplacements d'installation par défaut).
const KNOWN = [
  {
    key: 'osu-stable',
    title: 'osu!',
    exe: () => path.join(LOCAL, 'osu!', 'osu!.exe'),
    description: 'Le jeu de rythme gratuit culte : cliquez les cercles, suivez les sliders et faites tourner les spinners au rythme de la musique.',
    developer: 'ppy',
    year: '2007',
    brand: { colors: ['#ff79b9', '#e2337f'], text: 'osu!' },
  },
  {
    key: 'osu-lazer',
    title: 'osu!lazer',
    exe: () => path.join(LOCAL, 'osulazer', 'osu!.exe'),
    description: 'La nouvelle version open source d’osu!, réécrite de zéro.',
    developer: 'ppy',
    year: '2024',
    brand: { colors: ['#ff79b9', '#a8216a'], text: 'lazer' },
  },
];

function pcId(exe) {
  return `pc-${crypto.createHash('sha1').update(String(exe).toLowerCase()).digest('hex').slice(0, 12)}`;
}

function titleFromExe(exe) {
  const base = path.basename(exe).replace(/\.(exe|lnk|bat|cmd)$/i, '');
  const t = base.replace(/[_]+/g, ' ').replace(/[-.]?(win(32|64)?|x86_64|x64|shipping)\b.*$/i, '').trim() || base;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function detectKnown() {
  const out = [];
  for (const k of KNOWN) {
    const exe = k.exe();
    if (fs.existsSync(exe)) {
      out.push({ id: pcId(exe), title: k.title, exe, args: '', auto: true, description: k.description, developer: k.developer, year: k.year, brand: k.brand });
    }
  }
  return out;
}

function scanPc(entries = []) {
  const map = new Map();
  for (const e of [...entries, ...detectKnown()]) {
    if (!e || !e.exe || map.has(e.id)) continue;
    // si l'utilisateur a déjà ajouté le même exe, sa fiche prime sur la détection auto
    if ([...map.values()].some((g) => g.exe.toLowerCase() === e.exe.toLowerCase())) continue;
    map.set(e.id, {
      id: e.id,
      source: 'pc',
      platform: 'pc',
      title: e.title || titleFromExe(e.exe),
      exe: e.exe,
      args: e.args || '',
      cwd: e.cwd || path.dirname(e.exe),
      installDir: path.dirname(e.exe),
      mediaTitle: e.mediaTitle || '',
      ostTitle: e.ostTitle || '',
      description: e.description || '',
      developer: e.developer || '',
      year: e.year || '',
      auto: !!e.auto,
      brand: e.brand || (KNOWN.find((k) => k.exe().toLowerCase() === e.exe.toLowerCase()) || {}).brand || null,
      missing: !fs.existsSync(e.exe),
    });
  }
  return [...map.values()];
}

module.exports = { scanPc, detectKnown, pcId, titleFromExe, KNOWN };
