'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_MANIFESTS = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';

function parseItem(file) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!j || !j.AppName) return null;
  if (j.bIsIncompleteInstall) return null;
  const cats = (j.AppCategories || []).map((c) => String(c).toLowerCase());
  // On ignore les DLC/plugins (pas d'exécutable lançable).
  if (cats.length && !cats.includes('games') && !cats.includes('applications')) return null;
  if (j.MainGameAppName && j.MainGameAppName !== j.AppName) return null;
  const ns = j.CatalogNamespace || '';
  const item = j.CatalogItemId || '';
  return {
    id: `epic-${j.AppName}`,
    source: 'epic',
    platform: 'epic',
    title: j.DisplayName || j.AppName,
    appName: j.AppName,
    namespace: ns,
    catalogItemId: item,
    installDir: j.InstallLocation || null,
    launchExe: j.LaunchExecutable ? path.join(j.InstallLocation || '', j.LaunchExecutable) : null,
    sizeOnDisk: Number(j.InstallSize || 0),
  };
}

function scanEpic(dir = DEFAULT_MANIFESTS) {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(dir); } catch { return out; }
  for (const f of files) {
    if (!f.toLowerCase().endsWith('.item')) continue;
    try {
      const g = parseItem(path.join(dir, f));
      if (g) out.push(g);
    } catch { /* .item corrompu */ }
  }
  return out;
}

function epicLaunchUri(g) {
  const id = [g.namespace, g.catalogItemId, g.appName].map(encodeURIComponent).join('%3A');
  return `com.epicgames.launcher://apps/${id}?action=launch&silent=true`;
}

module.exports = { scanEpic, parseItem, epicLaunchUri, DEFAULT_MANIFESTS };
