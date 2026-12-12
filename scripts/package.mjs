// Empaquette l'application en dossier Windows (Nexus Launcher.exe) + zip sur le Bureau.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const electronVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/electron/package.json'), 'utf8')).version;

if (!fs.existsSync(path.join(root, 'dist/index.html'))) throw new Error('dist/ absent : lancez « npm run build » avant.');

const [appDir] = await packager({
  dir: root,
  name: 'Nexus Launcher',
  executableName: 'Nexus Launcher',
  platform: 'win32',
  arch: 'x64',
  electronVersion,
  appVersion: pkg.version,
  buildVersion: pkg.version,
  icon: path.join(root, 'build/icon.ico'),
  out: path.join(root, 'release'),
  overwrite: true,
  asar: true,
  prune: true,
  appCopyright: 'MCSung12',
  win32metadata: { CompanyName: 'MCSung12', ProductName: 'Nexus Launcher', FileDescription: 'Nexus Launcher — lanceur de jeux universel' },
  ignore: [/^\/src($|\/)/, /^\/tests($|\/)/, /^\/scripts($|\/)/, /^\/release($|\/)/, /^\/index\.html$/, /^\/vite\.config\.js$/, /^\/build\/icon\.png$/, /^\/\.git/],
});

fs.writeFileSync(path.join(appDir, 'LISEZ-MOI.txt'), [
  'Nexus Launcher ' + pkg.version,
  '',
  'Lancez « Nexus Launcher.exe ».',
  '- Steam et Epic Games sont détectés automatiquement.',
  '- Roue dentée (en haut à droite) : ajoutez vos dossiers de jeux par console + l’émulateur (.exe).',
  '- Survol d’une boîte : trailer en arrière-plan. Clic : jouer. Glisser : tourner la boîte. Clic droit : options.',
  '- Clés SteamGridDB / RAWG facultatives (réglages) : stockées dans %APPDATA%\\Nexus Launcher\\secrets.json.',
  '- Données et cache : %APPDATA%\\Nexus Launcher',
  '',
].join('\r\n'));

const desktop = path.join(os.homedir(), 'Desktop');
const zip = path.join(desktop, `Nexus-Launcher-${pkg.version}.zip`);
if (fs.existsSync(zip)) fs.rmSync(zip);
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${appDir.replace(/'/g, "''")}' -DestinationPath '${zip.replace(/'/g, "''")}' -CompressionLevel Optimal`], { stdio: 'inherit' });
console.log('APP=' + appDir);
console.log('ZIP=' + zip);
