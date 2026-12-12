'use strict';
// Auto-test visuel : captures d'écran + survol/clic simulés. Activé seulement avec NEXUS_SELFTEST=<dossier>.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(win, outDir, ctx) {
  fs.mkdirSync(outDir, { recursive: true });
  const report = { console: [], steps: [] };
  win.webContents.on('console-message', (e) => {
    const { level, message } = e;
    report.console.push(`${level}: ${message}`);
  });
  win.webContents.on('render-process-gone', (_e, d) => report.steps.push({ crash: d.reason }));
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, `${name}.png`), img.toPNG());
    report.steps.push({ shot: name });
  };
  const move = async (x, y) => {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
  };
  const rectOf = (sel, i = 0) => js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);

  try {
    const wait = Number(process.env.NEXUS_SELFTEST_WAIT || 15000);
    const lvl = () => js('window.__nexusSound ? { state: window.__nexusSound.state(), db: Math.round(window.__nexusSound.level()), playing: window.__nexusSound.playing() } : null');
    if (process.env.NEXUS_SELFTEST_INTRO) {
      report.audio = [];
      for (const [t, name] of [[500, 'i1'], [1250, 'i2'], [2100, 'i3']]) {
        await sleep(t - (report.audio.length ? [500, 1250, 2100][report.audio.length - 1] : 0));
        await shot(`00-intro-${name}`);
        report.audio.push({ t, intro: await js('!!document.querySelector(".intro")'), ...(await lvl()) });
      }
    }
    await sleep(wait);
    report.audioLater = await lvl();
    report.musicTrack = await js('(() => { const s = window.__nexusSound; const a = s.audioEl; return { track: s.currentTrack() && s.currentTrack().name, n: s.tracks.length, el: a ? { paused: a.paused, t: Math.round(a.currentTime), err: a.error && a.error.code } : null }; })()');
    await js('document.querySelector(".tab") && document.querySelector(".tab").click()');
    await sleep(1500);
    report.games = await js('document.querySelectorAll(".card").length');
    report.tabs = await js('[...document.querySelectorAll(".tab")].map(t => t.textContent)');
    await shot('01-all');

    const target = Number(process.env.NEXUS_SELFTEST_CARD || 0);
    const r = await rectOf('.card', target);
    if (r) {
      for (let k = 0; k <= 10; k++) { await move(r.x + r.w * (0.3 + k * 0.04), r.y + r.h * 0.4); await sleep(40); }
      await sleep(2500);
      report.preview = await js('document.querySelector(".hero h1") && document.querySelector(".hero h1").textContent');
      report.video = await js('(() => { const v = document.querySelector(".backdrop video"); return v ? { src: v.src, ready: v.readyState, paused: v.paused, t: v.currentTime } : null; })()');
      report.backdropOpacity = await js('(() => { const l = document.querySelector(".backdrop-layer.in"); return l ? getComputedStyle(l).opacity : null; })()');
      report.ost = await js('(() => { const s = window.__nexusSound; const a = s.ostEl; return { holds: [...s.holds], wanted: s.ostWanted, playing: s.ostPlaying(), id: s.ostId, t: a ? Math.round(a.currentTime * 10) / 10 : null, gain: s.ostBus ? Math.round(s.ostBus.gain.value * 100) / 100 : null, musicGain: s.musicBus ? Math.round(s.musicBus.gain.value * 100) / 100 : null, db: Math.round(s.level()), label: (document.querySelector(".ost-now") || {}).textContent || null }; })()');
      await shot('02-hover');
      // glisser pour tourner la boîte
      win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(r.x + r.w * 0.5), y: Math.round(r.y + r.h * 0.4), button: 'left', clickCount: 1 });
      for (let k = 1; k <= 12; k++) { await move(r.x + r.w * 0.5 + k * 14, r.y + r.h * 0.4); await sleep(30); }
      await sleep(400);
      await shot('03-drag');
      win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(r.x + r.w * 0.5 + 168), y: Math.round(r.y + r.h * 0.4), button: 'left', clickCount: 1 });
      await move(5, 300);
      await sleep(2200);
      report.ostAfterLeave = await js('(() => { const s = window.__nexusSound; return { playing: s.ostPlaying(), paused: s.ostEl ? s.ostEl.paused : null, gain: s.ostBus ? Math.round(s.ostBus.gain.value * 100) / 100 : null, musicGain: Math.round(s.musicBus.gain.value * 100) / 100 }; })()');
    }
    const tabs = await js('document.querySelectorAll(".tab").length');
    for (let i = 1; i < tabs && i < 6; i++) {
      await js(`document.querySelectorAll(".tab")[${i}].click()`);
      await sleep(2500);
      await shot(`04-tab-${i}`);
    }
    if (process.env.NEXUS_SELFTEST_LAUNCH) {
      await js('document.querySelector(".tab").click()');
      await sleep(1500);
      const c = await rectOf('.card', 0);
      const x = Math.round(c.x + c.w / 2), y = Math.round(c.y + c.h * 0.4);
      await move(x, y);
      win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await sleep(80);
      win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
      await sleep(1500);
      report.duringLaunch = await js('[...document.querySelectorAll(".card")].filter(c => c.classList.contains("running")).map(c => c.querySelector(".card-title").textContent)');
      await shot('06-running');
      await sleep(8000);
      report.playtime = ctx.store.data.playtime;
      report.afterLaunch = await js('document.querySelector(".card .card-meta").textContent');
      await shot('07-after');
    }
    if (process.env.NEXUS_SELFTEST_OSTSWITCH) {
      const urls = Object.entries(ctx.store.data.media).filter(([, v]) => v.ost).slice(0, 2).map(([k, v]) => [k, `nexus://media/${k}/${v.ost}?v=${v.fetchedAt || 0}`]);
      const st = 'JSON.stringify((() => { const s = window.__nexusSound; return { id: s.ostId, playing: s.ostPlaying(), t: Math.round(s.ostEl.currentTime * 10) / 10 }; })())';
      const set = (u) => js(u ? `window.__nexusSound.setOst(${JSON.stringify(u[0])}, ${JSON.stringify(u[1])})` : 'window.__nexusSound.setOst(null, null)');
      const seq = [];
      await set(urls[0]); await sleep(3000); seq.push(JSON.parse(await js(st)));
      await set(urls[1]); await sleep(150); await set(urls[0]); await sleep(100); await set(urls[1]); await sleep(2000); seq.push(JSON.parse(await js(st)));
      await set(urls[0]); await sleep(1500); seq.push(JSON.parse(await js(st)));
      await set(null); await sleep(1500); seq.push(JSON.parse(await js(st)));
      report.ostSwitch = { ids: urls.map((u) => u[0]), seq };
    }
    if (process.env.NEXUS_SELFTEST_INSPECT) {
      await js('document.querySelector(".tab").click()');
      await sleep(1500);
      const idx = Number(process.env.NEXUS_SELFTEST_INSPECT) || 0;
      const c = await rectOf('.card', idx);
      const x = Math.round(c.x + c.w / 2), y = Math.round(c.y + c.h * 0.4);
      await move(x, y);
      win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'right', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'right', clickCount: 1 });
      await sleep(600);
      report.menu = await js('[...document.querySelectorAll(".ctx button")].map(b => b.textContent)');
      await shot('08-menu');
      await js('[...document.querySelectorAll(".ctx button")].find(b => b.textContent.includes("jaquette en 3D")).click()');
      const t0 = Date.now();
      report.inspectorOpenMs = null;
      while (Date.now() - t0 < 6000) {
        if (await js('!!document.querySelector(".inspector-stage canvas")')) { report.inspectorOpenMs = Date.now() - t0; break; }
        await sleep(50);
      }
      await sleep(2000);
      await shot('09-inspect');
      const cv = await rectOf('.inspector-stage canvas');
      if (cv) {
        const cx = Math.round(cv.x + cv.w / 2), cy = Math.round(cv.y + cv.h / 2);
        win.webContents.sendInputEvent({ type: 'mouseDown', x: cx, y: cy, button: 'left', clickCount: 1 });
        for (let k = 1; k <= 15; k++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: cx - k * 16, y: cy - k * 3, button: 'left' }); await sleep(25); }
        win.webContents.sendInputEvent({ type: 'mouseUp', x: cx - 240, y: cy - 45, button: 'left', clickCount: 1 });
        await sleep(900);
        await shot('10-inspect-drag');
        win.webContents.sendInputEvent({ type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: 400, canScroll: true });
        await sleep(800);
        await shot('10b-inspect-zoom');
      }
      for (const [label, name] of [['Dos', '11-back'], ['Tranche', '12-spine'], ['À plat', '13-flat']]) {
        await js(`[...document.querySelectorAll(".seg button")].find(b => b.textContent === ${JSON.stringify(label)}).click()`);
        await sleep(1600);
        await shot(name);
      }
      await js('document.querySelector(".inspector-close").click()');
      await sleep(800);
      report.inspectorClosed = await js('!document.querySelector(".inspector")');
      const pcTab = await js('[...document.querySelectorAll(".tab")].findIndex(t => t.textContent.startsWith("PC"))');
      if (pcTab >= 0) {
        await js(`document.querySelectorAll(".tab")[${pcTab}].click()`);
        await sleep(2500);
        report.pcGames = await js('[...document.querySelectorAll(".card-title")].map(e => e.textContent)');
        await shot('14-pc');
      }
    }
    if (process.env.NEXUS_SELFTEST_ADDLNK) {
      const lnk = process.env.NEXUS_SELFTEST_ADDLNK;
      const r1 = await js(`window.nexus.addPcGame(${JSON.stringify(lnk)}).then(r => ({ ok: r.ok, error: r.error, id: r.id, pc: r.library ? r.library.pcGames.map(g => g.title + '|' + g.exe + '|' + g.auto) : null }))`);
      const r2 = await js(`window.nexus.addPcGame(${JSON.stringify(lnk)}).then(r => ({ ok: r.ok, error: r.error }))`);
      const r3 = r1.id ? await js(`window.nexus.removePcGame(${JSON.stringify(r1.id)}).then(r => r.library.pcGames.map(g => g.title + '|' + g.auto))`) : null;
      report.addLnk = { r1, r2, r3, stored: ctx.store.data.pcGames.map((g) => g.title), hidden: ctx.store.data.hidden };
    }
    if (process.env.NEXUS_SELFTEST_SETTINGS) {
      await js('document.querySelector(".settings-btn").click()');
      await sleep(800);
      await shot('05-settings');
      await js('(() => { const d = document.querySelector(".drawer"); const h = [...d.querySelectorAll("h3")].find(x => x.textContent === "Ambiance"); d.scrollTop = h.offsetTop - 60; })()');
      await sleep(500);
      await shot('05b-settings-ambiance');
    }
  } catch (e) {
    report.error = e.stack;
  }
  report.media = ctx.store.data.media;
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  if (!process.env.NEXUS_SELFTEST_KEEP) app.quit();
}

module.exports = { run };
