/**
 * @fileoverview Checks that a START left before it began does not begin.
 *
 * START's files and build come behind the loading screen, a frame and more
 * after the press (startFromMenu); leaving meanwhile drops it (dropStart): the
 * menu stays, the loading screen goes, no session starts on top of the menu,
 * nothing is built.
 *   - Solo: START, then back to the menu (toMenu) at once. START, back, START
 *     again: the second one begins, with one build.
 *   - In a lobby (lobbyserve): the host's start comes (startNet), and the rider
 *     leaves the lobby (VERLASSEN; a kick takes the same way, leaveLobby)
 *     before it began. The host's prep comes (lobbyPrep), and the rider
 *     leaves: its loading screen goes at once, not 30 s on.
 *     lobby_rules.check.mjs hit the first case: a rider whose thread was held
 *     up by the bikes loading behind the menu went back to the lobby while
 *     race 2's watch start was on its way; that start then began a time trial
 *     under the lobby, and the rider was never in the lobby.
 *   - Solo: START, and back to the menu while the new world warms up behind
 *     the loading screen (js/warm.js): the warm-up goes too.
 * Needs Chrome and python3 (tools/ui/lib.mjs, tools/lobbyserve.py).
 *
 *     node tools/ui/start_left.check.mjs
 */
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const READY =
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const where = (p) => p.ev(
    'JSON.stringify({ state: APEX.state, scr: APEX._ms.scr, loading: !document.getElementById("loading").classList.contains("hidden"), builds: APEX._builds })');
// Waits out a START's frame and more: a start would be under way by now.
const settle = async (p) => {
  await sleep(4000);
  await p.ev(
      'new Promise((r) => requestAnimationFrame(() => setTimeout(r, 200)))');
};

const srv = await startServer({lobby: true});
let page;
try {
  page = await openGame(srv.port, {
    settings: {track: 'waldring', bike: 'strada', quality: 'trash', lang: 'de'},
    storage: {
      apex_online_v1: {id: 'test-Solo', secret: 'secret-Solo', name: 'Solo'},
    },
  });
  await page.waitFor(READY, 300000);

  // START, and back to the menu in the same breath (before its loading
  // screen's first frame): it never begins.
  const b0 = await page.ev('APEX._builds');
  await page.ev('APEX._ui.startFromMenu(); APEX._ui.toMenu("main")');
  await settle(page);
  let w = JSON.parse(await where(page));
  ok(w.state === 'menu' && w.scr === 'main' && !w.loading && w.builds === b0,
     'START left at once: the menu stays, no loading screen, nothing built (' +
         JSON.stringify(w) + ')');

  // START, back, START: the second begins, with one build (the first's
  // callbacks are no longer live).
  await page.ev(
      'APEX._ui.startFromMenu(); APEX._ui.toMenu("main"); APEX._ui.startFromMenu()');
  try {
    await page.waitFor(
        'APEX.state === "countdown" || APEX.state === "race"', 300000);
  } catch (e) { /* below */
  }
  await settle(page);
  w = JSON.parse(await where(page));
  ok(['countdown', 'race'].includes(w.state) && !w.loading &&
         w.builds === b0 + 1,
     'START, back, START: the second begins, one build (' + JSON.stringify(w) +
         ')');

  // START on a new track, and back to the menu while its world warms up
  // behind the loading screen (the state 'warm', js/warm.js): the warm-up goes
  // with it (dropStart), the loading screen at once - not when the warm-up
  // would have settled - and no run begins under the menu.
  await page.ev(
      'APEX._ui.toMenu("main"); APEX._settings.track = "mesaroja"; APEX._ui.startFromMenu()');
  let warmSeen = true;
  try {
    await page.waitFor('APEX.state === "warm"', 300000);
  } catch (e) {
    warmSeen = false;
  }
  await page.ev('APEX._ui.toMenu("main")');
  await sleep(500);
  const wq = JSON.parse(await where(page));
  const heldUp = await page.ev(
      'new Promise((r) => setTimeout(() => r(APEX._warm && APEX._warm.reason), 0))');
  await settle(page);
  w = JSON.parse(await where(page));
  ok(warmSeen && !wq.loading && wq.state === 'menu' && w.state === 'menu' &&
         w.scr === 'main' && !w.loading,
     'START, left during its warm-up: the menu at once, the loading screen gone within 0.5 s and still gone, no run (' +
         JSON.stringify({warmSeen, at05: wq, later: w, lastWarm: heldUp}) +
         ')');
  await page.ev('APEX._settings.track = "waldring"');

  // Into a lobby of the rider's own (the address with the code: the page joins
  // at boot).
  await page.ev('APEX._ui.toMenu("main")');
  await page.ev('void (location.href = "/index.html?lobby=TESTL")');
  await sleep(1000);
  await page.waitFor(READY + ' && AX.Online.Lobby.status === "in"', 300000);
  const me = await page.ev('AX.Online.Lobby.meta.id');
  const b1 = await page.ev('APEX._builds');

  // The host's start (a race on Capo Vento: a world not built yet), and the
  // rider leaves the lobby before it began.
  await page.ev(
      `APEX._lobbyMsg({ k: 'start', race: 1, at: AX.Online.now() + 8000, track: 'capovento', laps: 1, sky: 'violet', riders: [${
          JSON.stringify(me)}] }); APEX._ui.menuItem('leave')`);
  await settle(page);
  w = JSON.parse(await where(page));
  ok(w.state === 'menu' && w.scr === 'main' && !w.loading && w.builds === b1 &&
         await page.ev('AX.Online.Lobby.status') === 'off',
     'a lobby START, the lobby left before it began: the main menu, no session, no loading screen, nothing built (' +
         JSON.stringify(w) + ')');

  // The host's prep, and the rider leaves: its loading screen goes with the
  // lobby at once (not after the prep's 30 s), nothing built.
  await page.ev('void (location.href = "/index.html?lobby=TESTM")');
  await sleep(1000);
  await page.waitFor(READY + ' && AX.Online.Lobby.status === "in"', 300000);
  const b2 = await page.ev('APEX._builds');
  const up = await page.ev(
      `(() => { APEX._lobbyMsg({ k: 'prep', race: 1, track: 'capovento', laps: 1, sky: 'violet', riders: [AX.Online.Lobby.meta.id] });
    const shown = !document.getElementById('loading').classList.contains('hidden'); APEX._ui.menuItem('leave'); return shown; })()`);
  await settle(page);
  w = JSON.parse(await where(page));
  ok(up && w.state === 'menu' && w.scr === 'main' && !w.loading &&
         w.builds === b2,
     'the host\'s prep, the lobby left: its loading screen gone within seconds, nothing built (shown first: ' +
         up + ', ' + JSON.stringify(w) + ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
