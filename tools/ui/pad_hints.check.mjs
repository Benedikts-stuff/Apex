/**
 * @fileoverview Checks the active controller and its symbols in the ride's
 * hint row and the menu footer.
 *
 * A ride shows the keys in the hint row; a pad with input turns it to that
 * pad's symbols within 200 ms (the family from its id: DualSense R2, Xbox RT
 * ...), a real key turns it back, a pad that is not the standard mapping gives
 * one toast (T.padOdd) and generic symbols, and a pad at index 1 with input
 * drives the bike while index 0 is idle. The design is section D of
 * docs/superpowers/specs/2026-11-30-phase1-haerten-design.md.
 *
 * Headless Chrome draws a few frames a second, so the tool drives the frames
 * itself, 60 to the second (G._manual, G._noRender): 200 ms is 12 of them.
 * Needs Chrome and python3 (tools/ui/lib.mjs).
 *
 *     node tools/ui/pad_hints.check.mjs
 *
 * SHOTS=dir writes dir/task-7-hint-{keys,xbox,ps}.png.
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
  buttons: [0, 0, 0, 0, 0, 0, 0, 1],
};
const XB = {
  id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
  mapping: 'standard',
  buttons: [0, 0, 0, 0, 0, 0, 0, 1],
};
const IDLE = {
  id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
  mapping: 'standard',
  buttons: [],
};
const ODD = {
  id: 'USB Gamepad (Vendor: 0079 Product: 0006)',
  mapping: '',
  buttons: [0, 0, 0, 0, 0, 0, 0, 1],
};

const srv = await startServer();
let page;
try {
  page = await openGame(
      srv.port,
      {settings: {track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de'}});
  const hint = () => page.ev('document.getElementById("hint").textContent');
  // n frames at 60 a second, undrawn (with draw: the last one drawn).
  const frames = (n, draw) => page.ev(
      `(() => { const G = APEX; let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._noRender = ${
          draw ? 'i < ' + (n - 1) : 'true'}; G._r.frame(t); } })()`);
  // A picture: the browser's own frames run for a moment (a screenshot waits
  // for one), then the tool's again.
  const shot = async (name) => {
    process.stderr.write('shot ' + name + '\n');
    if (!shots) return;
    fs.mkdirSync(shots, {recursive: true});
    await page.ev(
        '(() => { APEX._manual = false; APEX._noRender = false; APEX._r.frame(performance.now()); })()');
    await sleep(2500);
    await page.shot(path.join(shots, name));
    await page.ev('APEX._manual = true; APEX._noRender = true');
    await sleep(300);
    await page.ev('APEX._r.resetClock()');
  };
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await page.ev('APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 180000);
  // The browser's own frames stop.
  await page.ev('APEX._manual = true; APEX._noRender = true');
  await sleep(300);
  await page.ev('APEX._r.resetClock(); APEX.hintT = 1e9');
  await frames(10);
  let h = await hint();
  ok(h.includes('W') && !h.includes('R2') &&
         await page.ev('APEX.device') === 'keys',
     'the ride starts with the keys in the hint (' + h + ')');
  await shot('task-7-hint-keys.png');

  // A DualSense with input: within 200 ms (12 frames) the PlayStation symbols.
  await page.pad(DS);
  await frames(12);
  h = await hint();
  ok(h.includes('R2') && h.includes('L2') && h.includes('L1') &&
         !h.includes('W'),
     'DualSense: R2 / L2 / L1 in the hint, no W within 200 ms (' + h + ')');
  ok(await page.ev('APEX.device') === 'pad' &&
         await page.ev('APEX.pad.family') === 'ps' &&
         await page.ev('APEX.pad.index') === 0 && await page.ev('APEX.pad.std'),
     'G.device pad, G.pad ps / index 0 / standard');
  ok(await page.ev('document.getElementById("toast").className') === '',
     'a standard pad: no toast');
  await shot('task-7-hint-ps.png');

  // A real key: back to the keys, and the pad still held does not turn it
  // again.
  await page.key('KeyW');
  await frames(12);
  h = await hint();
  ok(h.includes('W') && !h.includes('R2') &&
         await page.ev('APEX.device') === 'keys',
     'a real key turns the hint back to the keys (' + h + ')');

  // A second pad, not the standard mapping (index 1, input): generic symbols,
  // one toast; the same pad again later: no second toast.
  await page.pad([DS, ODD]);
  await frames(12);
  const odd = await page.ev('document.getElementById("toast").textContent');
  ok(/^Controller nicht erkannt/.test(odd),
     'a pad with mapping "": the toast "' + odd + '"');
  h = await hint();
  ok(await page.ev('APEX.pad.index') === 1 &&
         await page.ev('APEX.pad.family') === 'generic' &&
         !await page.ev('APEX.pad.std') && h.includes('RT'),
     'its hint shows the generic (Xbox) symbols (' + h + ')');
  await page.ev(
      '(() => { const t = document.getElementById("toast"); t.className = ""; t.textContent = ""; })()');
  await page.pad(null);
  await page.ev(
      'window.dispatchEvent(Object.assign(new Event("gamepaddisconnected"), { gamepad: { index: 1, mapping: "", id: "x" } }))');
  await frames(6);
  ok(await page.ev('APEX.device') === 'keys' && (await hint()).includes('W') &&
         await page.ev('APEX.pad') === null,
     'the pad pulled: the keys again');
  await page.pad([DS, ODD]);
  await page.ev(
      'window.dispatchEvent(Object.assign(new Event("gamepadconnected"), { gamepad: { index: 1, mapping: "", id: "x" } }))');
  await frames(12);
  ok(await page.ev('document.getElementById("toast").textContent') === '',
     'plugged in again: no second toast');

  // A pad at index 1 with input while index 0 is idle drives the bike (the
  // state is the race: the countdown has to be over).
  await page.pad([IDLE, XB]);
  for (let k = 0; k < 40 && await page.ev('APEX.state') !== 'race'; k++) {
    await frames(60);
  }
  await frames(30);
  ok(await page.ev('APEX.state') === 'race' &&
         await page.ev('APEX.player.throttle') > 0.9,
     'index 0 idle, index 1 with input: the throttle (' +
         await page.ev('APEX.player.throttle') + ')');
  h = await hint();
  ok(await page.ev('APEX.pad.index') === 1 &&
         await page.ev('APEX.pad.family') === 'xbox' && h.includes('RT') &&
         !h.includes('W'),
     'the hint is the Xbox pad\'s (' + h + ')');
  await shot('task-7-hint-xbox.png');

  // The menu footer follows the pad too (D-pad down is held; D-pad, confirm
  // and back as printed on a PlayStation pad).
  await page.pad([
    IDLE,
    Object.assign(
        {}, DS, {buttons: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]}),
  ]);
  await frames(2);
  await page.ev('APEX._ui.toMenu()');
  await frames(12);
  // The main screen has no footer; the other screens do.
  await page.ev('APEX._ui.goScr("settings")');
  await frames(12);
  const nav = await page.ev('document.getElementById("mKeys").textContent');
  ok(nav.includes('D-Pad') && nav.includes('✕') && nav.includes('○'),
     'the menu footer on a DualSense: D-Pad, cross, circle (' + nav + ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
