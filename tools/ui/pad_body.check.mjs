/**
 * @fileoverview Checks the rider's body with a pad.
 *
 * With LENKHILFE on, a pad rider hangs off into the corner by himself as the
 * bike leans (as with the keys); the steering stick's forward/back shifts the
 * weight (a wide dead zone, so steering hard does not), and with the right
 * stick's forward/back the two add up; the right stick's sideways still takes
 * the body over by hand. With LENKHILFE off: no automatic hang-off, the left
 * stick's forward/back does nothing, the right stick sets the body.
 *
 *     node tools/ui/pad_body.check.mjs
 */
import {startServer, openGame} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {
      track: 'waldring',
      bike: 'corsa',
      mode: 'tt',
      kbAssist: 'on',
      assist: 'easy',
    },
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      180000);
  await page.ev('APEX._ui.setTab("fahren"); APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor('APEX.state === "race"', 180000);
  const btn = (thr, b1) => {
    const b = new Array(17).fill(0);
    b[7] = thr;
    b[1] = b1 || 0;
    return b;
  };
  const PAD = (axes, thr, b1) => page.pad({
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    axes,
    buttons: btn(thr == null ? 0.45 : thr, b1),
  });
  // ride(sec): headless Chrome takes seconds per drawn frame, so the check
  // drives the frames itself, 60 to the second, undrawn (G._manual,
  // G._noRender: the same frame(), with the pad read as each frame begins, and
  // the same physics steps), as tools/ui/pause_aids.check.mjs does.
  await page.ev('APEX._manual = true; APEX._noRender = true');
  await new Promise((r) => setTimeout(r, 300));
  await page.ev('APEX._r.resetClock(); window.__t = performance.now()');
  const ride = (sec) => page.ev(
      '(() => { for (let i = 0; i < ' + Math.round(sec * 60) +
      '; i++) { window.__t += 1000 / 60; APEX._r.frame(window.__t); } })()');
  const st = () =>
      page.ev('JSON.stringify({ lean: APEX.player.lean, hang: APEX.player.hang, fb: APEX.player.fb, crashed: APEX.player.crashed, state: APEX.state, v: APEX.player.speed })')
          .then(JSON.parse);
  // Back on the road, upright (button B: the rider's own respawn, once the
  // bike is up again if it fell).
  const fresh = async () => {
    await PAD([0, 0, 0, 0]);
    for (let k = 0; k < 20 && await page.ev('APEX.player.crashed'); k++) {
      await ride(0.5);
    }
    await PAD([0, 0, 0, 0], 0.45, 1);
    await ride(1 / 60);
    await PAD([0, 0, 0, 0]);
    await ride(0.5);
  };

  // The steering stick forward: weight forward; a little forward while
  // steering (inside the dead zone): none.
  await PAD([0, -0.25, 0, 0]);
  await ride(0.8);
  let s = await st();
  ok(Math.abs(s.fb) < 0.02,
     'assist on: the stick a quarter forward (steering slightly off the line) does not shift the weight (fb ' +
         s.fb.toFixed(2) + ')');
  await PAD([0, -0.95, 0, 0]);
  await ride(0.8);
  s = await st();
  ok(s.fb > 0.8,
     'assist on: the steering stick pushed forward - weight forward (fb ' +
         s.fb.toFixed(2) + ')');
  await PAD([0, 0.95, 0, 0]);
  await ride(0.8);
  s = await st();
  ok(s.fb < -0.8,
     'assist on: pulled back - weight back (fb ' + s.fb.toFixed(2) +
         (s.crashed ? ', CRASHED' : '') + ')');
  // Assist on: lean into a bend with the left stick, nothing on the right
  // stick: the rider hangs off by himself, to the inside.
  await PAD([0.5, 0, 0, 0]);
  await ride(1.5);
  s = await st();
  ok(!s.crashed && Math.abs(s.lean) > 0.15 &&
         Math.sign(s.hang) === Math.sign(s.lean) && Math.abs(s.hang) > 0.05,
     'assist on: leaned, the rider hangs off to the inside by himself (lean ' +
         s.lean.toFixed(2) + ', hang ' + s.hang.toFixed(2) +
         (s.crashed ? ', CRASHED' : '') + ')');
  // Both sticks together: forward/back adds up (the right stick forward does
  // not switch the left one off), and the right stick's forward/back leaves
  // the automatic hang-off alone (only its sideways takes the body over).
  await fresh();
  await PAD([0, 0, 0, -0.55]);
  await ride(0.8);
  s = await st();
  const half = s.fb;
  ok(half > 0.3 && half < 0.6,
     'assist on: the right stick half forward - half the weight forward (fb ' +
         half.toFixed(2) + ')');
  await PAD([0, -0.6, 0, -0.55]);
  await ride(0.8);
  s = await st();
  ok(s.fb > half + 0.3,
     'assist on: the left stick forward as well - further forward, the two add up (fb ' +
         s.fb.toFixed(2) + ')');
  await PAD([0, -0.95, 0, 0.95]);
  await ride(0.8);
  s = await st();
  ok(Math.abs(s.fb) < 0.15,
     'assist on: left forward, right back - they cancel (fb ' +
         s.fb.toFixed(2) + (s.crashed ? ', CRASHED' : '') + ')');
  await fresh();
  await PAD([0.5, 0, 0, -0.9]);
  await ride(1.5);
  s = await st();
  ok(!s.crashed && Math.abs(s.lean) > 0.15 &&
         Math.sign(s.hang) === Math.sign(s.lean) && Math.abs(s.hang) > 0.05 &&
         s.fb > 0.7,
     'assist on: leaned with the right stick forward - still hangs off by himself, weight forward (lean ' +
         s.lean.toFixed(2) + ', hang ' + s.hang.toFixed(2) + ', fb ' +
         s.fb.toFixed(2) + (s.crashed ? ', CRASHED' : '') + ')');
  await fresh();
  await PAD([0.3, 0, -0.95, 0]);
  await ride(0.8);
  s = await st();
  ok(Math.sign(s.lean) > 0 && s.hang < -0.8,
     'assist on: the right stick sets the body by hand, against the lean too (lean ' +
         s.lean.toFixed(2) + ', hang ' + s.hang.toFixed(2) +
         (s.crashed ? ', CRASHED' : '') + ')');

  // Assist off: no hang-off by himself, the left stick's forward/back does
  // nothing.
  await page.ev('APEX._settings.kbAssist = "off"');
  await fresh();
  await PAD([0.5, -0.95, 0, 0]);
  await ride(1.5);
  s = await st();
  ok(Math.abs(s.lean) > 0.15 && Math.abs(s.hang) < 0.05,
     'assist off: leaned, the rider stays in the middle (lean ' +
         s.lean.toFixed(2) + ', hang ' + s.hang.toFixed(2) +
         (s.crashed ? ', CRASHED' : '') + ')');
  ok(Math.abs(s.fb) < 0.05,
     'assist off: the steering stick forward does not shift the weight (fb ' +
         s.fb.toFixed(2) + ')');
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e));
  bad++;
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? bad + ' failed' : 'pad_body: ok');
process.exit(bad ? 1 : 0);
