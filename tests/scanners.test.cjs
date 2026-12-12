'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseVdf } = require('../electron/scanners/vdf.cjs');
const { scanSteam } = require('../electron/scanners/steam.cjs');
const { scanEpic, epicLaunchUri } = require('../electron/scanners/epic.cjs');
const { scanFolder, cleanTitle, buildArgs, presetArgs } = require('../electron/scanners/roms.cjs');

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'nexus-test-'));
const w = (p, c = '') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };

test('parseVdf : imbrication, échappements, commentaires', () => {
  const d = parseVdf('// c\n"a"\n{\n\t"path"\t\t"D:\\\\Games"\n\t"apps" { "10" "20" }\n}');
  assert.strictEqual(d.a.path, 'D:\\Games');
  assert.strictEqual(d.a.apps['10'], '20');
});

test('scanSteam : bibliothèques multiples + filtre des non-jeux', () => {
  const root = path.join(tmp, 'Steam');
  const lib2 = path.join(tmp, 'Lib2');
  w(path.join(root, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"{"0"{"path" "${root.replace(/\\/g, '\\\\')}"}"1"{"path" "${lib2.replace(/\\/g, '\\\\')}"}}`);
  w(path.join(root, 'steamapps', 'appmanifest_10.acf'), '"AppState"{"appid" "10" "name" "Counter-Strike" "StateFlags" "4" "installdir" "CS"}');
  w(path.join(root, 'steamapps', 'appmanifest_228980.acf'), '"AppState"{"appid" "228980" "name" "Steamworks Common Redistributables" "StateFlags" "4"}');
  w(path.join(lib2, 'steamapps', 'appmanifest_70.acf'), '"AppState"{"appid" "70" "name" "Half-Life" "StateFlags" "4" "installdir" "Half-Life"}');
  w(path.join(lib2, 'steamapps', 'appmanifest_80.acf'), '"AppState"{"appid" "80" "name" "Pas fini" "StateFlags" "1026"}');
  const games = scanSteam([root]).filter((g) => ['10', '70', '80', '228980'].includes(g.appid));
  assert.deepStrictEqual(games.map((g) => g.title).sort(), ['Counter-Strike', 'Half-Life']);
  assert.strictEqual(games.find((g) => g.appid === '70').installDir, path.join(lib2, 'steamapps', 'common', 'Half-Life'));
});

test('scanEpic : .item, DLC ignorés, URI de lancement', () => {
  const dir = path.join(tmp, 'Manifests');
  w(path.join(dir, 'A.item'), JSON.stringify({ AppName: 'Fortnite', DisplayName: 'Fortnite', InstallLocation: 'C:\\Epic\\Fortnite', LaunchExecutable: 'FortniteLauncher.exe', CatalogNamespace: 'fn', CatalogItemId: 'abc', AppCategories: ['public', 'games', 'applications'] }));
  w(path.join(dir, 'B.item'), JSON.stringify({ AppName: 'DLC1', DisplayName: 'DLC', MainGameAppName: 'Fortnite', AppCategories: ['addons'] }));
  w(path.join(dir, 'C.item'), '\uFEFF' + JSON.stringify({ AppName: 'Celeste', DisplayName: 'Celeste', AppCategories: ['games'], CatalogNamespace: 'n', CatalogItemId: 'i' }));
  const g = scanEpic(dir);
  assert.deepStrictEqual(g.map((x) => x.title).sort(), ['Celeste', 'Fortnite']);
  assert.strictEqual(epicLaunchUri(g.find((x) => x.appName === 'Fortnite')), 'com.epicgames.launcher://apps/fn%3Aabc%3AFortnite?action=launch&silent=true');
});

test('scanFolder : extensions, cue/bin, dossiers eboot', () => {
  const ps1 = path.join(tmp, 'ps1');
  w(path.join(ps1, 'Crash Bandicoot (USA).cue'), 'FILE "Crash Bandicoot (USA).bin" BINARY');
  w(path.join(ps1, 'Crash Bandicoot (USA).bin'), 'x');
  w(path.join(ps1, 'notes.txt'), 'x');
  const r1 = scanFolder({ id: 'f1', platform: 'ps1', path: ps1 });
  assert.strictEqual(r1.length, 1);
  assert.strictEqual(r1[0].title, 'Crash Bandicoot');

  const ps4 = path.join(tmp, 'ps4');
  w(path.join(ps4, 'CUSA00001 Bloodborne', 'eboot.bin'), 'x');
  w(path.join(ps4, 'Game.pkg'), 'x');
  const r2 = scanFolder({ id: 'f2', platform: 'ps4', path: ps4 });
  assert.deepStrictEqual(r2.map((g) => g.title).sort(), ['Bloodborne', 'Game']);
  assert.ok(r2.some((g) => g.romKind === 'folder'));
});

test('cleanTitle / buildArgs / presetArgs', () => {
  assert.strictEqual(cleanTitle('Super_Mario_Galaxy (USA) [!].wbfs'), 'Super Mario Galaxy');
  assert.strictEqual(cleanTitle('Super-Mario-Galaxy-2-Europe-En,Fr,De,Es,It.wbfs'), 'Super Mario Galaxy 2');
  assert.strictEqual(cleanTitle('Spider-Man (USA).iso'), 'Spider-Man');
  assert.deepStrictEqual(buildArgs('-b -e "{rom}"', 'D:\\Roms\\a b.iso'), ['-b', '-e', 'D:\\Roms\\a b.iso']);
  assert.strictEqual(presetArgs('C:\\Emu\\Dolphin.exe'), '-b -e "{rom}"');
  assert.strictEqual(presetArgs('C:\\Emu\\unknown.exe'), '"{rom}"');
});

test('scanPc : fiches manuelles, titre déduit, doublon avec la détection auto', () => {
  const { scanPc, titleFromExe, pcId } = require('../electron/scanners/pc.cjs');
  const exe = path.join(tmp, 'Dusklight-v2.0.3-win32-x86_64', 'dusklight.exe');
  w(exe, 'MZ');
  assert.strictEqual(titleFromExe(exe), 'Dusklight');
  assert.strictEqual(titleFromExe('C:\\G\\My_Game-Win64-Shipping.exe'), 'My Game');
  const games = scanPc([{ id: pcId(exe), exe }, { id: 'pc-missing', exe: path.join(tmp, 'nope.exe'), title: 'Absent' }]);
  const d = games.find((g) => g.exe === exe);
  assert.strictEqual(d.title, 'Dusklight');
  assert.strictEqual(d.platform, 'pc');
  assert.strictEqual(d.installDir, path.dirname(exe));
  assert.strictEqual(games.find((g) => g.id === 'pc-missing').missing, true);
  // même exe ajouté deux fois → une seule fiche
  assert.strictEqual(scanPc([{ id: 'a', exe }, { id: 'b', exe: exe.toUpperCase() }]).filter((g) => g.exe.toLowerCase() === exe.toLowerCase()).length, 1);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
