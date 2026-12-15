/**
 * @fileoverview Checks the GEIST AN/AUS row on the settings page, so your own
 * ghost need not ride around you all the time.
 *
 * Runs the real game in headless Chrome (via ./lib.mjs). Proves:
 * - the row is there with AN/AUS and answers keys, mouse and pad;
 * - with AUS your own best on the pass (a stored best with ghost data and its
 *   tape) is not built and not drawn; with AN it rides and shows;
 * - AUS from the pause hides it at once;
 * - a leaderboard ghost (picked on purpose, G.boardGhost) still shows with AUS.
 * The tape for both is ridden here first (full throttle from the grid).
 *
 * Usage:
 *     node tools/ui/ghost_setting.check.mjs
 * With SHOTS=dir it writes dir/ghost-setting.png.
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
const TRACK = 'pass';
const BIKE = 'corsa';

const srv = await startServer();
let page;
let stage = 'boot';
try {
  page = await openGame(srv.port, {
    settings: {
      track: TRACK,
      bike: BIKE,
      pick: 'tt',
      mode: 'tt',
      lang: 'de',
      sky: 'violet',
    },
    size: [1280, 720],
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  // Headless Chrome draws only a few frames a second, so the check drives the
  // frames itself (as nav.check.mjs does). Each call starts its clock where the
  // game's is (resetClock): n frames are n/60 s of riding, however long the
  // page took between calls. Not performance.now(): after a call that ran ahead
  // of it the next frames got a negative dt, G.acc went below zero and steps
  // were lost depending on load.
  const manual = async (on) => {
    await page.ev(
        on ?
            'APEX._manual = true; APEX._noRender = true' :
            'APEX._manual = false; APEX._noRender = false; APEX._r.frame(performance.now())');
    if (on) {
      await sleep(300);
      await page.ev('APEX._r.resetClock()');
    }
  };
  const frames = (n) => page.ev(
      `(() => { const G = APEX; G._r.resetClock(); let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._r.frame(t); } })()`);
  const val = () => page.ev(
      `(() => { const r = [...document.querySelectorAll('#mList .m-item')].find((e) => e.querySelector('.lab') && e.querySelector('.lab').textContent === 'GEIST'); return r ? r.querySelector('.val span').textContent : null; })()`);

  // The row.
  await page.ev('APEX._ui.goScr("settings")');
  await sleep(200);
  ok(await page.ev('APEX._settings.ghost') === 'on', 'GEIST is AN by default');
  ok(await val() === 'AN', 'the settings page has the row GEIST, showing AN');
  const i =
      await page.ev(`APEX._ui.menuItems().findIndex((it) => it.k === 'ghost')`);
  // Keys: down to the row, Right.
  for (let k = 0; k < i; k++) {
    await page.key('ArrowDown');
    await sleep(80);
  }
  await page.key('ArrowRight');
  await sleep(100);
  ok(await page.ev('APEX._settings.ghost') === 'off' && await val() === 'AUS',
     'keys: Right on the row sets AUS');
  ok(await page.ev(
         'JSON.parse(localStorage.getItem("apex3_settings")).ghost') === 'off',
     'and it is saved');
  // Mouse: a click on the row's ›.
  await page.ev(
      `[...document.querySelectorAll('#mList .m-item')].find((e) => e.querySelector('.lab').textContent === 'GEIST').querySelector('[data-d="1"]').click()`);
  await sleep(100);
  ok(await page.ev('APEX._settings.ghost') === 'on' && await val() === 'AN',
     'mouse: a click sets AN');
  // Pad: d-pad right on the focused row.
  await manual(true);
  const btn = (b) => {
    const a = new Array(17).fill(0);
    if (b != null) a[b] = 1;
    return {buttons: a};
  };
  await page.pad(btn(null));
  await frames(3);
  await page.pad(btn(15));
  await frames(3);
  await page.pad(btn(null));
  await frames(3);
  ok(await page.ev('APEX._settings.ghost') === 'off' && await val() === 'AUS',
     'pad: d-pad right sets AUS');
  await page.pad(null);
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await manual(false);
    await sleep(400);
    await page.shot(path.join(shots, 'ghost-setting.png'));
    await manual(true);
  }

  stage = 'tape';
  // A tape: full throttle from the grid for 6 s, packed as a best run would be.
  const start = async () => {
    await manual(false);
    await page.ev('APEX._ui.goScr("main"); APEX._ui.startFromMenu()');
    await page.waitFor(
        'APEX.state === "countdown" || APEX.state === "race"', 120000);
    await manual(true);
  };
  // Up to the lights out (the countdown is some 5 s of frames).
  const toRace = async () => {
    for (let k = 0; k < 40 && await page.ev('APEX.state') !== 'race'; k++) {
      await frames(30);
    }
    const st = await page.ev('APEX.state');
    if (st !== 'race') {
      throw new Error(
          'no race after the countdown: state ' + st + ', time ' +
          await page.ev('APEX.time'));
    }
  };
  // The ghost's state, for the failure messages: why it is (not) drawn.
  const why = () => page.ev(
      `(() => { const G = APEX, R = G.ghostRep, v = G.ghostVis, p = G.player, b = R && R.b; const r = (x) => Math.round(x * 10) / 10;
    return JSON.stringify({ state: G.state, set: G._settings.ghost, board: G.ghostBoard, vis: v ? [v.root.visible, v.rider.group.visible] : null, rep: R ? { i: R.i, n: R.t ? R.t.n : (R.tape ? R.tape.n : '?'), done: R.done, crashed: b.crashed, x: r(b.x), z: r(b.z) } : null,
      p: [r(p.x), r(p.z)], dist: b ? r(Math.hypot(b.x - p.x, b.z - p.z)) : null, time: r(G.time) }); })()`);
  await start();
  await toRace();
  const grid = await page.ev(
      '[APEX.player.x, APEX.player.z, APEX.tape ? APEX.tape.n : -1]');
  await page.ev(
      `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }))`);
  await frames(360);
  await page.ev(
      `window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }))`);
  const rid = await page.ev(
      `(() => { const G = APEX, t = G.tape; const tape = AX.packTape(t); const key = AX.recKey('${
          TRACK}', '${BIKE}', G.player.weather, () => AX.trackPrint(G.track));
    localStorage.setItem(key, JSON.stringify({ t: 999, v: 6, g: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sp: [], tape })); window._tape = tape; return { key, n: tape.n, x: G.player.x, z: G.player.z }; })()`);
  const went = Math.hypot(rid.x - grid[0], rid.z - grid[1]);
  ok(rid.n >= 700 && went > 30,
     'a tape of ' + rid.n + ' steps (' + grid[2] + ' before the throttle), ' +
         Math.round(went) + ' m from the grid, stored as the best on the pass');

  stage = 'AUS';
  // AUS: nothing built, nothing drawn.
  await page.ev('APEX._settings.ghost = "off"; APEX._ui.toMenu()');
  await start();
  await toRace();
  await frames(240);
  ok(await page.ev('!!APEX.best && !!APEX.best.tape'),
     'AUS: the best is still loaded (the best time counts)');
  ok(await page.ev('!APEX.ghostVis && !APEX.ghostRep'),
     'AUS: your own ghost is not built');

  stage = 'AN';
  // AN: it rides and shows; AUS from the pause hides it at once.
  await page.ev('APEX._settings.ghost = "on"; APEX._ui.toMenu()');
  await start();
  await toRace();
  await frames(240);
  ok(await page.ev('!!APEX.ghostVis && !!APEX.ghostRep && !APEX.ghostBoard'),
     'AN: your own ghost is built (its tape on a bike)');
  ok(await page.ev(
         'APEX.ghostVis.root.visible && APEX.ghostVis.rider.group.visible'),
     'AN: and drawn with its rider, riding away from you ' + await why());
  await page.ev('APEX._ui.togglePause()');
  await frames(2);
  await page.ev('APEX._settings.ghost = "off"; APEX._ui.togglePause()');
  await frames(4);
  ok(await page.ev(
         'APEX.state === "race" && !APEX.ghostVis.root.visible && !APEX.ghostVis.rider.group.visible'),
     'AUS from the pause: hidden at once ' + await why());
  await page.ev('APEX._settings.ghost = "on"');
  await frames(4);
  ok(await page.ev('APEX.ghostVis.root.visible'),
     'AN again in the same run: back (it rode on unseen) ' + await why());

  stage = 'board';
  // A leaderboard ghost with AUS: still there.
  await page.ev(
      `APEX._settings.ghost = "off"; APEX._ui.toMenu(); APEX.boardGhost = { run: { track: '${
          TRACK}', bike: '${
          BIKE}', name: 'Test', time: 999, runId: 'x' }, tape: window._tape }`);
  await start();
  await toRace();
  await frames(240);
  ok(await page.ev('APEX.ghostBoard && !!APEX.ghostVis && !!APEX.ghostRep'),
     'AUS + a leaderboard ghost: it is built');
  ok(await page.ev('APEX.ghostVis.root.visible'),
     'AUS + a leaderboard ghost: and drawn ' + await why());
  const errs = page.errors().filter(
      (e) => !/favicon|net::ERR|supabase|Failed to load resource/i.test(e));
  ok(errs.length === 0,
     'no errors in the page' +
         (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) {
  ok(false, 'threw at ' + stage + ': ' + e.message.slice(0, 200));
}
if (page) await page.close();
srv.stop();
process.exit(bad ? 1 : 0);
