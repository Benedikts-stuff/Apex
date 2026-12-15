/**
 * @fileoverview The gamepad in a ride and in its replay.
 *
 * A ride on the pad: RT gives throttle and the bike gets going (the pad's
 * throttle, brake and right stick are read on the same line as the steering
 * curve: one stray comment there once switched them off). Then the replay of
 * that ride: Y changes the camera as the C key does, again and again, and B
 * still leaves the replay.
 *
 * Needs python3 and Chrome (tools/ui/lib.mjs; CHROME=<path>). Headless
 * Chrome draws only a few frames a second, so the tool drives the frames
 * itself, 60 to the second.
 *     node tools/ui/replay_pad.check.mjs
 */
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  process.stderr.write((c ? 'ok   ' : 'FAIL ') + msg + '\n');
  if (!c) bad++;
};
// A standard-mapping Xbox pad with the given buttons held.
const XB = (b) => {
  const a = new Array(17).fill(0);
  for (const i of b) {
    a[i] = 1;
  }
  return {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    buttons: a,
  };
};

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {
      track: 'waldring',
      bike: 'corsa',
      pick: 'tt',
      mode: 'tt',
      lang: 'de',
      cam: 'chase',
    },
  });
  // Steps n frames of 1/60 s without drawing them.
  const frames = (n) => page.ev(
      `(() => { const G = APEX; G._r.resetClock(); let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._noRender = true; G._r.frame(t); } G._noRender = false; })()`);
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await page.ev(
      'APEX._ms.tab = "fahren"; APEX._ui.renderMain(); APEX._ui.startFromMenu()');
  await page.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 180000);
  await page.ev('APEX._manual = true; APEX._noRender = true');
  await sleep(300);
  // Through the countdown.
  for (let k = 0; k < 40 && await page.ev('APEX.state') !== 'race'; k++) {
    await frames(30);
  }
  ok(await page.ev('APEX.state') === 'race', 'the ride is on');

  // The pad: RT (button 7) held for 3 s.
  await page.pad(XB([7]));
  await frames(180);
  const ride = await page.ev(
      '({ thr: APEX.player.throttle, kmh: APEX.player.speed * 3.6, device: APEX.device })');
  ok(ride.device === 'pad' && ride.kmh > 30,
     'RT on the pad gets the bike going: ' + ride.kmh.toFixed(0) +
         ' km/h after 3 s (throttle now ' + ride.thr.toFixed(2) +
         ': a shift or the limiter can cut it for a moment)');
  await page.pad(XB([]));
  await frames(6);

  // Its replay: Y is button 3, B button 1.
  await page.ev('APEX._ui.restart()');
  await frames(10);
  await page.ev('APEX._ui.startReplay()');
  await frames(10);
  ok(await page.ev('APEX.state') === 'replay',
     'the replay runs (' + await page.ev('APEX.state') + ')');
  const cams = [await page.ev('APEX._settings.cam')];
  for (let k = 0; k < 3; k++) {
    await page.pad(XB([3]));
    await frames(3);
    await page.pad(XB([]));
    await frames(3);
    cams.push(await page.ev('APEX._settings.cam'));
  }
  ok(cams.every((c, i) => i === 0 || c !== cams[i - 1]),
     'Y in the replay changes the camera each time (' + cams.join(' -> ') +
         ')');
  await page.pad(XB([1]));
  await frames(3);
  await page.pad(XB([]));
  await frames(6);
  ok(await page.ev('APEX.state') !== 'replay',
     'B leaves the replay (' + await page.ev('APEX.state') + ')');
  await page.pad(null);
  const errs = await page.ev('(window.__errors || []).length').catch(() => 0);
  ok(!errs, 'no errors in the page');
} catch (e) {
  ok(false, 'threw: ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? 'replay_pad: ' + bad + ' FAILED' : 'replay_pad: ok');
process.exit(bad ? 1 : 0);
