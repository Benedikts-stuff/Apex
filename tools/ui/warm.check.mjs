/**
 * @fileoverview APEX: the warm-up behind the loading screen (js/warm.js).
 *
 * The boot's garage warms up before the menu shows. After START the loading
 * screen stays up (WIRD VORBEREITET / GETTING READY, the stripe moving) until
 * APEX._warm is set (at least 1.5 s, at most 15 s); nothing ticks meanwhile
 * (no race clock, no physics step), and the world is still built once. With
 * frames that never settle (a 150 ms hitch every other frame, APEX._jank) it
 * goes at the cap, 15 s. Keys and pad on the boot's loading screen do nothing
 * until the menu is ready. Needs Chrome and python3 (tools/ui/lib.mjs).
 *
 *     node tools/ui/warm.check.mjs [solo|cap|boot|bootstart]
 *
 * With SHOTS=<dir> it writes the settle screen as task-11-settle-1280.png.
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
// Waits a few of the page's own frames (a pad is read once a frame: a press
// must last over some).
const frames = (p, n = 3) =>
    p.ev(`new Promise((r) => { let k = 0; const f = () => (++k >= ${
        n} ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
const MENU =
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
// Records from now on, every frame while the loading screen is up: the state,
// the race clock, the sim's time, the bike's place, the loading text and its
// stripe. And at the moment the screen goes: the state then, and whether
// APEX._warm was new by then.
const watch = (p) => p.ev(
    `(() => { window.__w0 = APEX._warm; window.__hid = null; window.__fr = []; const el = document.getElementById('loading');
  const rec = () => { if (window.__hid) return; const q = APEX.player, b = document.getElementById('loadBar');
    window.__fr.push({ st: APEX.state, t: APEX.time, rt: APEX.raceTime, x: q ? q.x : null, z: q ? q.z : null, txt: document.getElementById('loadText').textContent, bar: !b.classList.contains('hidden') && b.classList.contains('building') });
    requestAnimationFrame(rec); };
  requestAnimationFrame(rec);
  new MutationObserver(() => { if (!window.__hid && el.classList.contains('hidden')) window.__hid = { state: APEX.state, warm: APEX._warm !== window.__w0 }; }).observe(el, { attributes: true }); })()`);
// Within the cap: 15 s, plus the one frame it was looked at after (a frame
// that compiles cannot be cut short: APEX._warm.step), plus 300 ms slack.
const inCap = (w) => w.ms <= 15000 + w.step + 300;
// What ticks: the race clock, the sim's time, the player's place.
const ticks = (p) => p.ev(
    'JSON.stringify({ t: APEX.time, rt: APEX.raceTime, x: APEX.player && APEX.player.x, z: APEX.player && APEX.player.z })');

// START on Capo Vento: the boot warm-up, then the warm-up after START (nothing
// ticks, the world built once), then a restart that needs none.
async function solo() {
  const srv = await startServer();
  let page;
  try {
    page = await openGame(srv.port, {
      settings: {track: 'capovento', mode: 'tt', lang: 'de'},
      size: [1280, 720],
    });
    await page.waitFor(MENU, 120000);
    const boot = await page.ev('APEX._warm');
    ok(!!boot && (boot.reason === 'stable' || boot.reason === 'cap') &&
           boot.ms >= 500 && inCap(boot),
       'the boot: the garage warmed up before the menu (' +
           JSON.stringify(boot) + ')');
    const b0 = await page.ev('APEX._builds');
    await watch(page);
    await page.ev('APEX._ui.startFromMenu()');
    if (shots) {
      try {
        await page.waitFor('APEX.state === "warm"', 120000);
        fs.mkdirSync(shots, {recursive: true});
        await page.shot(path.join(shots, 'task-11-settle-1280.png'));
      } catch (e) {
        console.log('(no settle screenshot: ' + e.message + ')');
      }
    }
    await page.waitFor('window.__hid', 180000);
    const fr = await page.ev('window.__fr');
    const hid = await page.ev('window.__hid');
    const w = await page.ev('APEX._warm');
    const warm = fr.filter((f) => f.st === 'warm');
    const same = (a, b) =>
        a.t === b.t && a.rt === b.rt && a.x === b.x && a.z === b.z;
    ok(warm.length >= 1 &&
           warm.every((f) => same(f, warm[0]) && f.t === 0 && f.rt === 0),
       'settling (' + warm.length + ' frames in the state warm, ' + w.ms +
           ' ms): nothing ticks - race clock and sim time at 0, the bike standing (' +
           JSON.stringify(warm[0]) + ' .. ' +
           JSON.stringify(warm[warm.length - 1]) + ')');
    ok(warm.length > 0 &&
           warm.every((f) => f.txt === 'WIRD VORBEREITET …' && f.bar),
       'settling: the loading screen reads WIRD VORBEREITET …, its stripe moving (' +
           (warm[0] || {}).txt + ')');
    ok(!!hid && hid.warm && hid.state !== 'warm',
       'the loading screen went once APEX._warm was set, with the run (' +
           JSON.stringify(hid) + ')');
    ok(!!w && w.ms >= 1500 && inCap(w) &&
           (w.reason === 'stable' || w.reason === 'cap') && w.frames > 0,
       'START: warmed at least 1.5 s, at most the cap (' + JSON.stringify(w) +
           ')');
    ok(await page.ev('APEX._builds') === b0 + 1,
       'START built once (' + (await page.ev('APEX._builds') - b0) + ')');
    const r1 = await ticks(page);
    await page
        .waitFor(
            'APEX.time > ' + JSON.parse(r1).t + ' && APEX.raceTime > 0.5',
            60000)
        .catch(() => {});
    ok(await ticks(page) !== r1,
       'then the run goes on as before: the clock ticks (' + r1 + ' -> ' +
           await ticks(page) + ')');
    // A restart on the same world builds nothing and needs no warm-up.
    const w1 = await page.ev('APEX._warm');
    await page.ev('APEX._ui.restart()');
    ok(await page.ev('APEX.state') !== 'warm' &&
           JSON.stringify(await page.ev('APEX._warm')) === JSON.stringify(w1) &&
           await page.ev(
               'document.getElementById("loading").classList.contains("hidden")'),
       'a restart: no warm-up, no loading screen');
    const errs = page.errors().filter((e) => !/\/api\//.test(e));
    ok(errs.length === 0,
       'no console error (' + errs.slice(0, 3).join(' | ') + ')');
  } catch (e) {
    bad++;
    console.log('FAIL ' + e.message);
  } finally {
    if (page) await page.close();
    srv.stop();
  }
}

// Frames that never settle: the warm-up goes at the 15 s cap.
async function cap() {
  const srv = await startServer();
  let page;
  try {
    page = await openGame(
        srv.port, {settings: {track: 'capovento', mode: 'tt', lang: 'en'}});
    await page.waitFor(MENU, 120000);
    await watch(page);
    // Every other frame 150 ms longer: never steady.
    await page.ev('APEX._jank = 150; APEX._ui.startFromMenu()');
    await page.waitFor('window.__hid', 180000);
    const w = await page.ev('APEX._warm');
    const hid = await page.ev('window.__hid');
    const fr = await page.ev('window.__fr');
    await page.ev('APEX._jank = 0');
    ok(fr.some((f) => f.st === 'warm' && f.txt === 'GETTING READY …'),
       'settling: GETTING READY …');
    ok(!!w && w.reason === 'cap' && w.ms >= 15000 && inCap(w),
       'frames that never settle: it goes at the cap, 15 s (' +
           JSON.stringify(w) + ')');
    ok(!!hid && hid.warm,
       'the loading screen stayed up until then (' + JSON.stringify(hid) + ')');
  } catch (e) {
    bad++;
    console.log('FAIL ' + e.message);
  } finally {
    if (page) await page.close();
    srv.stop();
  }
}

// Enter and pad A on START while the boot's garage warms up: ignored. The
// loading screen stays, nothing starts, nothing of the menu runs before
// APEX._ready; once ready the menu works as ever (Enter on START starts).
async function bootKeys() {
  const srv = await startServer();
  let page;
  try {
    page = await openGame(
        srv.port, {settings: {track: 'capovento', mode: 'tt', lang: 'de'}});
    await page.waitFor(
        'window.APEX && APEX.state === "menu" && !APEX._ready && document.getElementById("loadText").textContent === "WIRD VORBEREITET …"',
        120000);
    await page.ev(
        `(() => { window.__bk = []; const el = document.getElementById('loading');
      new MutationObserver(() => window.__bk.push({ hid: el.classList.contains('hidden'), ready: APEX._ready, st: APEX.state, b: APEX._builds })).observe(el, { attributes: true }); })()`);
    const row0 = await page.ev('APEX._ms.row');
    await page.key('Enter');
    await page.key('ArrowUp');
    await page.pad({buttons: [1]});
    await frames(page);
    await page.pad({buttons: [0]});
    await frames(page);
    await page.pad(null);
    const mid = await page.ev(
        '({ ready: APEX._ready, hid: document.getElementById("loading").classList.contains("hidden"), st: APEX.state, b: APEX._builds, row: APEX._ms.row })');
    ok(!mid.ready && !mid.hid && mid.st === 'menu' && mid.b === 0 &&
           mid.row === row0,
       'Enter, ArrowUp and pad A during the boot\'s warm-up: ignored, the loading screen stays (' +
           JSON.stringify(mid) + ')');
    await page.waitFor(MENU, 120000);
    await sleep(300);
    const bk = await page.ev('window.__bk');
    const after = await page.ev(
        '({ st: APEX.state, b: APEX._builds, row: APEX._ms.row })');
    ok(bk.every((q) => !q.hid || (q.ready && q.st === 'menu' && q.b === 0)) &&
           after.st === 'menu' && after.b === 0,
       'the loading screen went only with the menu ready, nothing started (' +
           JSON.stringify(bk) + ', ' + JSON.stringify(after) + ')');
    ok(after.row === 'start', 'on START');
    await page.key('Enter');
    await page
        .waitFor(
            'APEX._builds === 1 && (APEX.state === "warm" || APEX.state === "race" || APEX.state === "countdown")',
            180000)
        .catch(() => {});
    ok(await page.ev('APEX._builds') === 1,
       'once ready, Enter on START starts (' + await page.ev('APEX.state') +
           ')');
  } catch (e) {
    bad++;
    console.log('FAIL ' + e.message);
  } finally {
    if (page) await page.close();
    srv.stop();
  }
}

// The pad's Start (button 9) during the boot's warm-up, FRIENDS picked (Start
// would open a lobby): nothing. And the first key there still unlocks the
// sound (an AudioContext made: counted by a wrapper put in before the page).
async function bootStart() {
  // Online up: FREUNDE can open a lobby.
  const srv = await startServer({lobby: true});
  let page;
  try {
    page = await openGame(srv.port, {
      settings: {track: 'capovento', pick: 'friends', lang: 'de'},
      storage:
          {apex_online_v1: {id: 'test-Pia', secret: 'secret-Pia', name: 'Pia'}},
    });
    await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
      source:
          `window.__ac = 0; for (const k of ['AudioContext', 'webkitAudioContext']) { const A = window[k]; if (A) window[k] = class extends A { constructor(o) { super(o); window.__ac++; } }; }`,
    });
    await page.reload();
    await page.waitFor(
        'window.APEX && APEX.state === "menu" && !APEX._ready && document.getElementById("loadText").textContent === "WIRD VORBEREITET …"',
        120000);
    await page.key('KeyX');
    const ac = await page.ev('window.__ac');
    await page.pad({buttons: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]});
    await frames(page);
    await page.pad({buttons: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]});
    await frames(page);
    await page.pad(null);
    await sleep(500);
    const mid = await page.ev(
        '({ ready: APEX._ready, hid: document.getElementById("loading").classList.contains("hidden"), scr: APEX._ms.scr, name: !!APEX.nameOpen, lobby: AX.Online.Lobby.status, b: APEX._builds })');
    ok(ac >= 1,
       'a key during the boot\'s warm-up unlocks the sound (' + ac +
           ' AudioContext)');
    ok(!mid.ready && !mid.hid && mid.scr !== 'lobby' && !mid.name &&
           mid.lobby === 'off' && mid.b === 0,
       'pad Start during the boot\'s warm-up, FREUNDE picked: no lobby, no name box, nothing started (' +
           JSON.stringify(mid) + ')');
    await page.waitFor(MENU, 120000);
    await sleep(300);
    ok(await page.ev(
           'APEX._ms.scr !== "lobby" && AX.Online.Lobby.status === "off" && APEX._builds === 0'),
       'the menu came up without a lobby');
  } catch (e) {
    bad++;
    console.log('FAIL ' + e.message);
  } finally {
    if (page) await page.close();
    srv.stop();
  }
}

const only = process.argv[2];
if (!only || only === 'solo') await solo();
if (!only || only === 'cap') await cap();
if (!only || only === 'boot') await bootKeys();
if (!only || only === 'boot' || only === 'bootstart') await bootStart();
process.exit(bad ? 1 : 0);
