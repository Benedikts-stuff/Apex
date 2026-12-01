/* APEX: the main menu's two tabs GARAGE and FAHREN (menu redesign, Task 2). The menu opens on FAHREN with START focused; Q / E,
   PageUp / PageDown and the pad's LB / RB switch the tab; each tab's rows, in DOM order, are AX.MenuNav.rows of that tab, and
   Up / Down walks them; Left / Right only changes the focused row's value; START is the same box on both tabs; the footer shows the
   tab keys (Q E, LB RB on a pad); Enter on START starts; Escape on the solo main screen does nothing. 1280x720.
   Writes shots/task-2-garage.png and task-2-fahren.png when run with SHOTS=dir.   node tools/ui/menu_tabs.check.mjs */
import fs from 'fs';
import path from 'path';
import { startServer, openGame, sleep } from './lib.mjs';

let bad = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
const shots = process.env.SHOTS;
const GEN = { id: 'Standard Gamepad', mapping: 'standard', buttons: [] };
const held = (base, ...idx) => Object.assign({}, base, { buttons: Array.from({ length: Math.max(...idx) + 1 }, (_, i) => (idx.includes(i) ? 1 : 0)) });

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, { settings: { track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de' }, size: [1280, 720] });
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await page.waitFor('window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")', 120000);
  // headless Chrome draws a few frames a second: the tool drives the frames itself (as nav.check.mjs does) so the pad is read
  const manual = async (on) => { await page.ev(on ? 'APEX._manual = true; APEX._noRender = true' : 'APEX._manual = false; APEX._noRender = false; APEX._r.frame(performance.now())'); if (on) { await sleep(300); await page.ev('APEX._r.resetClock()'); } };
  const frames = (n) => page.ev(`(() => { const G = APEX; let t = performance.now(); for (let i = 0; i < ${n}; i++) { t += 1000 / 60; G._r.frame(t); } })()`);
  const press = async (st) => { await page.pad(st); await frames(3); };
  const tab = () => page.ev('APEX._ms.tab'), row = () => page.ev('APEX._ms.row');
  const domRows = () => page.ev('[...document.querySelectorAll("#mMain [data-row]")].map((e) => e.dataset.row).join()');
  const navRows = (t) => page.ev('AX.MenuNav.rows(' + JSON.stringify(t) + ', {}).join()');
  const focused = () => page.ev('[...document.querySelectorAll("#mMain [data-row].focus")].map((e) => e.dataset.row).join()');
  const tabOn = () => page.ev('[...document.querySelectorAll("#mTabs [data-tab].on")].map((e) => e.dataset.tab).join()');
  const startBox = () => page.ev('(() => { const r = document.querySelector("#mMain .act-start").getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v)).join(); })()');
  const kbds = () => page.ev('[...document.querySelectorAll("#mFoot kbd")].map((k) => k.textContent).join(" ")');
  const shot = async (name) => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await manual(false); await sleep(2500); await page.shot(path.join(shots, name)); await manual(true); };
  await manual(true);

  // it opens on FAHREN, START focused
  ok(await tab() === 'fahren' && await row() === 'start', 'the menu opens on FAHREN with START (' + await tab() + ' / ' + await row() + ')');
  ok(await tabOn() === 'fahren', '#mTabs: FAHREN is lit (' + await tabOn() + ')');
  ok(await domRows() === await navRows('fahren'), 'FAHREN: its rows in DOM order are MenuNav.rows (' + await domRows() + ')');
  ok(await focused() === 'start', 'one row focused, START (' + await focused() + ')');
  const tabTexts = await page.ev('[...document.querySelectorAll("#mTabs [data-tab]")].map((e) => e.textContent).join("|")');
  ok(tabTexts === 'GARAGE|FAHREN', 'the tabs read GARAGE | FAHREN (' + tabTexts + ')');
  const cols = await page.ev('["mLeft", "mRight"].map((id) => { const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().width) : -1; })');
  ok(cols.every((w) => w > 0 && w <= 0.26 * 1280 + 1), '#mLeft and #mRight at most 26vw wide (' + cols + ')');
  const kb0 = await kbds();
  ok(/\bQ\b/.test(kb0) && /\bE\b/.test(kb0), 'the footer shows the tab keys Q E (' + kb0 + ')');
  const box0 = await startBox();
  // the mode and weather labels whole, inside their column, at every usual window (online: three modes)
  const up0 = await page.ev('AX.Online.up');
  await page.ev('AX.Online.up = true; APEX._ui.renderMain()');
  ok(await page.ev('document.querySelectorAll("#mMain [data-row=mode] span").length') === 3, 'online: three modes');
  await shot('task-2-fahren.png');
  for (const [w, h] of [[1280, 720], [1280, 800], [1280, 1024], [1440, 900], [1512, 982], [1920, 1080], [2560, 1440]]) {
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(200);
    const cut = await page.ev(`(() => { APEX._ui.renderMain(); return [...document.querySelectorAll('#mMain .mm-col .mm-modes span, #mMain .mm-col .mm-weather span')].filter((s) => {
      const c = s.closest('.mm-col').getBoundingClientRect(), r = s.getBoundingClientRect();
      return s.scrollWidth > s.clientWidth || r.left < c.left - 0.5 || r.right > c.right + 0.5; }).map((s) => s.textContent + ' ' + s.clientWidth + '/' + s.scrollWidth); })()`);
    ok(cut.length === 0, w + 'x' + h + ': every mode and weather label whole and inside its column' + (cut.length ? ' (' + cut.join(', ') + ')' : ''));
  }
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }); await sleep(200);
  await page.ev('AX.Online.up = ' + JSON.stringify(up0) + '; APEX._ui.renderMain()');

  // Escape on the solo main screen does nothing
  await page.key('Escape'); await sleep(100);
  ok(await page.ev('APEX._ms.scr') === 'main' && await tab() === 'fahren' && await row() === 'start' && await page.ev('APEX.state') === 'menu', 'Escape on the solo main screen does nothing');

  // Up from START: mode, weather, track; Left on the track changes the track, the row stays
  await page.key('ArrowUp'); ok(await row() === 'mode' && await focused() === 'mode', 'ArrowUp from START: mode');
  await page.key('ArrowUp'); ok(await row() === 'weather', 'ArrowUp: weather');
  await page.key('ArrowUp'); ok(await row() === 'track', 'ArrowUp: track');
  await page.key('ArrowUp'); ok(await row() === 'track', 'ArrowUp on the first row stays there');
  const tr0 = await page.ev('APEX._settings.track');
  await page.key('ArrowLeft');
  const tr1 = await page.ev('APEX._settings.track');
  ok(tr1 !== tr0 && await row() === 'track', 'ArrowLeft on the track: another track (' + tr0 + ' > ' + tr1 + '), the row stays track');
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.track') === tr0, 'ArrowRight: back to ' + tr0);
  for (let i = 0; i < 3; i++) await page.key('ArrowDown');
  ok(await row() === 'start', 'three times ArrowDown: START again');

  // the tabs by keys: Q, E, PageUp, PageDown
  await page.key('KeyQ');
  ok(await tab() === 'garage' && await tabOn() === 'garage', 'Q: GARAGE');
  ok(await domRows() === await navRows('garage'), 'GARAGE: its rows in DOM order are MenuNav.rows (' + await domRows() + ')');
  ok(await row() === 'start' && await focused() === 'start', 'the tab changed, START stays focused');
  ok(await startBox() === box0, 'START is the same box on both tabs (' + box0 + ' / ' + await startBox() + ')');
  await page.key('KeyQ'); ok(await tab() === 'garage', 'Q on the first tab stays');
  await page.key('KeyE'); ok(await tab() === 'fahren', 'E: FAHREN');
  await page.key('PageUp'); ok(await tab() === 'garage', 'PageUp: GARAGE');
  await page.key('PageDown'); ok(await tab() === 'fahren', 'PageDown: FAHREN');
  // a click on a tab
  await page.ev('document.querySelector("#mTabs [data-tab=garage]").click()'); ok(await tab() === 'garage', 'a click on GARAGE');
  await page.ev('document.querySelector("#mTabs [data-tab=fahren]").click()'); ok(await tab() === 'fahren', 'a click on FAHREN');

  // the pad: LB / RB, and the footer turns to the pad's keys
  await press(GEN);
  await press(held(GEN, 4)); ok(await tab() === 'garage', 'pad LB (4): GARAGE'); await press(GEN);
  await press(held(GEN, 5)); ok(await tab() === 'fahren', 'pad RB (5): FAHREN'); await press(GEN);
  await press(held(GEN, 4)); await press(GEN);
  const kb1 = await kbds();
  ok(kb1.includes('LB') && kb1.includes('RB'), 'after a pad press the footer shows LB RB (' + kb1 + ')');
  await press(null); await page.key('KeyW');

  // GARAGE: Down walks bike, the aids, the camera, START
  ok(await tab() === 'garage', 'on GARAGE');
  for (let i = 0; i < 9; i++) await page.key('ArrowUp');
  ok(await row() === 'bike', 'ArrowUp to the top: bike');
  const walk = ['bike'];
  for (let i = 0; i < 7; i++) { await page.key('ArrowDown'); walk.push(await row()); }
  ok(walk.join() === 'bike,assist,tc,abs,wc,eb,cam,start', 'ArrowDown walks ' + walk.join(' > '));
  ok(await focused() === 'start', '... and START is the focused element');
  // Left / Right on an aid row changes its value
  await page.key('ArrowUp');
  const c0 = await page.ev('APEX._settings.cam'); await page.key('ArrowRight');
  const c1 = await page.ev('APEX._settings.cam');
  ok(c1 !== c0 && await row() === 'cam', 'ArrowRight on the camera: ' + c0 + ' > ' + c1 + ', the row stays');
  await page.key('ArrowLeft'); ok(await page.ev('APEX._settings.cam') === c0, 'ArrowLeft: back to ' + c0);
  const b0 = await page.ev('APEX._settings.bike');
  for (let i = 0; i < 6; i++) await page.key('ArrowUp');
  await page.key('ArrowRight'); ok(await page.ev('APEX._settings.bike') !== b0 && await row() === 'bike', 'ArrowRight on the bike: another bike');
  await page.key('ArrowLeft'); ok(await page.ev('APEX._settings.bike') === b0, 'ArrowLeft: back to ' + b0);
  // a click on an aid card focuses its row
  await page.ev('document.querySelector("#mMain [data-row=abs] [data-ov=\\"1\\"]").click()');
  ok(await row() === 'abs' && await page.ev('APEX._settings.abs') === 1, 'a click on ABS NUR VORNE: the abs row, abs 1');
  for (let i = 0; i < 4; i++) await page.key('ArrowDown');
  ok(await row() === 'start', 'down to START');
  // a lobby opened from GARAGE (its START with MULTIPLAYER chosen) shows FAHREN: the code and the players
  await page.ev('APEX._ui.goScr("lobby")');
  ok(await page.ev('APEX._ms.scr') === 'lobby' && await tab() === 'fahren' && await row() === 'start' && !!(await page.ev('document.querySelector("#mMain .lobby-panel")')), 'a lobby entered from GARAGE: on FAHREN, START, the lobby panel');
  await page.ev('APEX._ui.goScr("main")'); await page.key('KeyQ');
  ok(await page.ev('APEX._ms.scr') === 'main' && await tab() === 'garage' && await row() === 'start', 'back on the main screen, GARAGE, START');
  await shot('task-2-garage.png');

  // START on GARAGE starts the mode chosen on FAHREN
  await manual(false);
  await page.key('Enter');
  await page.waitFor('APEX.state !== "menu"', 120000);
  ok(await page.ev('APEX.state') !== 'menu', 'Enter on START: the menu is left (' + await page.ev('APEX.state') + ')');
} catch (e) { bad++; console.log('FAIL ' + e.message); }
finally { if (page) await page.close(); srv.stop(); }
process.exit(bad ? 1 : 0);
