/**
 * @fileoverview APEX: every menu screen by keys and pad.
 *
 * From the main screen each screen is opened with keys only, and Escape (or
 * the pad's B) goes back exactly one step: tt, friends, settings, controls,
 * the name box (RENNEN has no page: its settings are FAHREN's panel). On the
 * main screen Escape does nothing. The leaderboard's bike tab turns with
 * Right and with RB (pad button 5); the pause opens and closes with Escape
 * and with pad 9; Escape in the pause's aids goes back to the pause list.
 * The controls page has a pad column: RT with a generic pad, R2 with a
 * DualSense, and it follows a pad plugged in while it is open. The footers
 * (main screen and pages too) follow the device. In a lobby the corner has
 * EINSTELLUNGEN and STEUERUNG (no NAME): opened by the pad, B comes back to
 * the lobby's corner. A real road's credits line never overlaps the main
 * footer, at 1280x720 and 640x360.
 *
 * Needs Chrome (via ./lib.mjs). With SHOTS=dir it also writes
 * task-8-controls.png and task-8-credits-{1280,640}.png there.
 *
 *     node tools/ui/nav.check.mjs
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  process.stderr.write((c ? 'ok   ' : 'FAIL ') + msg + '\n');
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const DS = {
  id: '054c-0ce6-DualSense Wireless Controller',
  mapping: 'standard',
  buttons: [],
};
const GEN = {
  id: 'Standard Gamepad',
  mapping: 'standard',
  buttons: [],
};
// A copy of the pad state `base` with the buttons at `idx` held down.
const held = (base, ...idx) => Object.assign({}, base, {
  buttons: Array.from(
      {length: Math.max(...idx) + 1}, (_, i) => (idx.includes(i) ? 1 : 0)),
});

// True when the credits line shows and its rectangle does not intersect the
// footer's (also true when a small window hides the footer; false when no
// credits line shows).
const creditsClear = (pg) => pg.ev(
    `(() => { const a = document.getElementById('mFoot'), b = document.getElementById('mCredits'); if (b.classList.contains('hidden') || !b.textContent) return false; if (getComputedStyle(a).display === 'none') return true;      // (no footer in a small window)
  const r = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return r.right <= q.left || q.right <= r.left || r.bottom <= q.top || q.bottom <= r.top; })()`);

const srv = await startServer({lobby: true});
let page;
try {
  page = await openGame(srv.port, {
    settings: {track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de'},
    storage:
        {apex_online_v1: {id: 'test-nav', secret: 'secret-nav', name: 'Nav'}},
    size: [1280, 720],
  });
  const scr = () => page.ev('APEX._ms.scr');
  const text = (id) =>
      page.ev('document.getElementById("' + id + '").textContent');
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  // Headless Chrome draws a few frames a second, so the tool drives the
  // frames itself (G._manual, G._noRender), as pad_hints.check.mjs does.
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
      `(() => { const G = APEX; let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._r.frame(t); } })()`);
  // A pad state, seen by 3 frames.
  const press = async (st) => {
    await page.pad(st);
    await frames(3);
  };
  const idle = (st) => press(st);
  await manual(true);
  const downs = async (n) => {
    for (let i = 0; i < n; i++) {
      await page.key('ArrowDown');
    }
  };
  const ups = async (n) => {
    for (let i = 0; i < n; i++) {
      await page.key('ArrowUp');
    }
  };

  ok(await scr() === 'main', 'the menu starts on the main screen');
  await page.key('Escape');
  await sleep(200);
  ok(await scr() === 'main' && await page.ev('APEX.state') === 'menu',
     'Escape on the main screen does nothing');

  // A real-road track shows the credits line: the footer and the credits
  // never overlap (at 1280x720 and in a small window, see below).
  await page.ev(
      'APEX._settings.track = "oberjoch"; APEX._ui.goScr("tt"); APEX._ui.goScr("main")');
  ok(await creditsClear(page),
     'Oberjoch: the credits line and the main footer do not overlap (1280x720)');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await manual(false);
    await sleep(2500);
    await page.shot(path.join(shots, 'task-8-credits-1280.png'));
    await manual(true);
  }
  await page.ev(
      'APEX._settings.track = "waldring"; APEX._ui.goScr("tt"); APEX._ui.goScr("main")');

  // The mode pages: the mode row (FAHREN: track, weather, mode); Enter opens
  // the page of the chosen mode.
  await ups(9);
  await downs(2);
  ok(await page.ev('APEX._ms.row') === 'mode', 'the mode row by keys');
  await page.key('Enter');
  ok(await scr() === 'tt', 'Enter on the time trial mode opens its page');
  ok((await text('mKeys') + await text('mFoot')).includes('Esc'),
     'the page has a footer with Esc');
  await page.key('Escape');
  ok(await scr() === 'main', 'Escape: time trial page back to main');
  await page.key('ArrowRight');
  ok(await scr() === 'main' && await page.ev('APEX._settings.pick') === 'week',
     'ArrowRight: WOCHE chosen, still the main screen (its card and list: week_menu.check.mjs)');
  await page.key('ArrowRight');
  ok(await scr() === 'main' && await page.ev('APEX._settings.pick') === 'race',
     'ArrowRight again: RENNEN chosen, its settings right under the bar (no page of its own)');
  await page.key('Enter');
  ok(await scr() === 'main' && await page.ev('APEX._ms.row') === 'laps',
     'Enter on RENNEN: the focus on its first setting, no page');
  await page.key('Escape');
  ok(await scr() === 'main', 'Escape on the main screen does nothing');
  await page.key('ArrowUp');
  await page.key('ArrowRight');
  await page.key('Enter');
  ok(await scr() === 'friends', 'ArrowRight, Enter: the multiplayer page');
  await page.key('Escape');
  ok(await scr() === 'main', 'Escape: multiplayer page back to main');
  // Back on time trial, past RENNEN and WOCHE.
  await page.key('ArrowLeft');
  await page.key('ArrowLeft');
  await page.key('ArrowLeft');

  // The corner: settings, controls, name.
  await downs(2);
  ok(await page.ev('APEX._ms.row') === 'corner', 'the corner row by keys');
  await page.key('Enter');
  ok(await scr() === 'settings', 'Enter in the corner: settings');
  await page.key('Escape');
  ok(await scr() === 'main' && await page.ev('APEX._ms.row') === 'corner',
     'Escape: settings back to the corner');
  await page.key('ArrowRight');
  await page.key('Enter');
  ok(await scr() === 'controls', 'the corner, right, Enter: controls');
  await page.key('Escape');
  ok(await scr() === 'main', 'Escape: controls back to main');
  await page.key('ArrowRight');
  await page.key('Enter');
  ok(await page.ev('APEX.nameOpen'),
     'the corner, right again, Enter: the name box');
  await page.ev(
      'document.getElementById("nameIn").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }))');
  ok(!await page.ev('APEX.nameOpen') && await scr() === 'main',
     'Escape closes the name box and stays on main');
  await page.key('ArrowLeft');
  await page.key('ArrowLeft');
  await ups(2);

  // The leaderboard's bike tab: Right and RB.
  await page.key('Enter');
  ok(await scr() === 'tt', 'the time trial page once more');
  const tab = () => page.ev('APEX._settings.bbike || "all"');
  const t0 = await tab();
  await page.key('ArrowRight');
  await sleep(200);
  const t1 = await tab();
  ok(t1 !== t0, 'ArrowRight turns the board tab (' + t0 + ' > ' + t1 + ')');
  await press(held(GEN, 5));
  const t2 = await tab();
  ok(t2 !== t1, 'pad RB (5) turns the board tab (' + t1 + ' > ' + t2 + ')');
  await idle(GEN);
  await press(held(GEN, 4));
  ok(await tab() === t1, 'pad LB (4) turns it back (' + await tab() + ')');
  await idle(GEN);
  // Pad B: back.
  await press(held(GEN, 1));
  ok(await scr() === 'main', 'pad B: the page back to main');
  await idle(GEN);

  // The controls page: a pad column.
  await downs(2);
  await page.key('ArrowRight');
  await page.key('Enter');
  ok(await scr() === 'controls', 'the controls page again');
  await press(null);
  let c = await text('mControls');
  ok(c.includes('RT') && c.includes('Gas'),
     'no pad: the pad column shows the generic symbols (RT)');
  await press(GEN);
  c = await text('mControls');
  ok(c.includes('RT') && !c.includes('R2'), 'a generic pad: RT');
  await press(DS);
  c = await text('mControls');
  ok(c.includes('R2') && c.includes('L-Stick') && !c.includes('RT') &&
         c.includes('PLAYSTATION'),
     'a DualSense plugged in while the page is open: R2, no RT, PLAYSTATION');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await manual(false);
    await sleep(2500);
    await page.shot(path.join(shots, 'task-8-controls.png'));
    await manual(true);
  }
  await press(held(DS, 1));
  ok(await scr() === 'main', 'pad B: controls back to main');
  await idle(DS);

  // The main screen's footer follows the pad.
  await press(held(DS, 7));
  await idle(DS);
  const foot = await text('mFoot');
  ok(foot.includes('D-Pad') && foot.includes('✕'),
     'the main footer on a DualSense (' + foot + ')');
  await page.key('KeyW');
  ok((await text('mFoot')).includes('Enter'),
     'a key turns the main footer back to the keys');
  await press(null);

  // The lobby's corner (a lobby of one put into the page, no channel):
  // EINSTELLUNGEN and STEUERUNG by the pad's D-Pad and A; B goes back to the
  // lobby's corner on that item, still in the lobby.
  await page.ev(
      `(() => { const L = AX.Online.Lobby, me = { id: 'test-nav', name: 'Nav', bike: APEX._settings.bike, joined: 1, st: 'lobby', ready: false, race: 0, dev: 'keys', track: APEX._settings.track, laps: 3, sky: 'violet' };
    L.status = 'in'; L.code = 'NAVTS'; L.meta = Object.assign({}, me); L.peers = { [me.id]: me }; APEX._ms.endedRace = 0; APEX._ui.goScr('lobby'); })()`);
  const litC = () => page.ev(
      '(document.querySelector("#mMain .mm-corner span.on") || {}).textContent');
  // D-Pad down from START: the corner, VERLASSEN.
  await press(held(GEN, 13));
  await idle(GEN);
  ok(await page.ev('APEX._ms.row') === 'corner' && await litC() === 'VERLASSEN',
     'lobby, pad: D-Pad down from START: VERLASSEN (' + await litC() + ')');
  await press(held(GEN, 14));
  await idle(GEN);
  await press(held(GEN, 14));
  await idle(GEN);
  ok(await litC() === 'EINSTELLUNGEN',
     'lobby, pad: D-Pad left twice: EINSTELLUNGEN');
  await press(held(GEN, 0));
  await idle(GEN);
  ok(await scr() === 'settings', 'lobby, pad A: the settings');
  await press(held(GEN, 1));
  await idle(GEN);
  ok(await scr() === 'lobby' && await litC() === 'EINSTELLUNGEN' &&
         await page.ev('AX.Online.Lobby.status') === 'in',
     'lobby, pad B: back in the lobby\'s corner on EINSTELLUNGEN');
  await press(held(GEN, 15));
  await idle(GEN);
  await press(held(GEN, 0));
  await idle(GEN);
  ok(await scr() === 'controls', 'lobby, pad: D-Pad right, A: the controls');
  await page.key('Escape');
  ok(await scr() === 'lobby' && await litC() === 'STEUERUNG',
     'lobby, Escape: back in the lobby\'s corner on STEUERUNG');
  ok(!(await page.ev(
         '[...document.querySelectorAll("#mMain .mm-corner [data-corner]")].some((e) => /NAME/.test(e.textContent))')),
     'the lobby\'s corner has no NAME item (a rename would put the presence out of step)');
  await press(null);
  await page.ev(
      '(() => { const L = AX.Online.Lobby; L.status = "off"; L.code = null; L.meta = null; L.peers = {}; APEX._ui.goScr("main"); })()');

  // In a ride: Escape and pad 9 open and close the pause; Escape in the aids
  // goes back one step.
  await manual(false);
  await page.ev('APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor('APEX.state === "race"', 180000);
  await manual(true);
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'paused', 'Escape opens the pause');
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'race', 'Escape closes it');
  await press(held(GEN, 9));
  ok(await page.ev('APEX.state') === 'paused', 'pad 9 opens the pause');
  await idle(GEN);
  await page.ev('APEX._ui.pauseItems().find((i) => i.id === "aids").run()');
  ok(await text('pauseH') === 'FAHRHILFEN', 'the aids list is open');
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'paused' &&
         await text('pauseH') !== 'FAHRHILFEN',
     'Escape in the aids: back to the pause list, still paused');
  await press(held(GEN, 9));
  ok(await page.ev('APEX.state') === 'race', 'pad 9 closes the pause');
  await press(null);
  // The credits check again in a small window.
  const small = await openGame(srv.port, {
    settings: {track: 'oberjoch', bike: 'corsa', pick: 'tt', lang: 'de'},
    storage:
        {apex_online_v1: {id: 'test-nav', secret: 'secret-nav', name: 'Nav'}},
    size: [640, 360],
  });
  try {
    await small.waitFor(
        'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
        120000);
    await small.waitFor(
        '!document.getElementById("mFoot").classList.contains("hidden") && document.getElementById("mFoot").innerHTML',
        20000);
    ok(await creditsClear(small),
       'Oberjoch: the credits line and the main footer do not overlap (640x360)');
    if (shots) {
      await sleep(2500);
      await small.shot(path.join(shots, 'task-8-credits-640.png'));
    }
  } finally {
    await small.close();
  }
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
