/**
 * @fileoverview Check: the pad's rumble in the real game (js/rumble.js).
 *
 * A fake pad whose vibrationActuator writes down every playEffect / reset.
 * Checked: the settings row VIBRATION (AN / AUS, by click) and
 * VIBRATIONSSTÄRKE; nothing in the menu; a kerb, a slide (a small one, then
 * one about to go down), a wheel landing and a crash send effects with
 * magnitudes in 0..1; nothing with VIBRATION AUS or in the pause; then a pad
 * without an actuator and no pad at all ride on with no console errors.
 *
 * The kerb, the slide, the landing and the crash are put on the player's step
 * afterwards (its fx, read only by the rumble), not ridden: the check is about
 * what the rumble does with them. The tool drives the frames, 60 a second
 * (G._manual, G._noRender), as pad_hints.check does.
 *
 * Needs python3 and Chrome (see tools/ui/lib.mjs). Writes rumble-settings.png
 * when run with SHOTS=dir.
 *
 *     node tools/ui/rumble.check.mjs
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
const XB = {
  id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
  mapping: 'standard',
  buttons: [0, 0, 0, 0, 0, 0, 0, 1],
};
const IDLE = Object.assign({}, XB, {buttons: []});

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de'},
    size: [1280, 720],
  });
  const frames = (n) => page.ev(
      `(() => { const G = APEX; let t = G._t || performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._noRender = true; G._r.frame(t); } G._t = t; })()`);
  // The pad (pad(state) of lib.mjs) with a motor that writes down what it is
  // sent.
  const padWithMotor = async (state) => {
    await page.pad(state);
    await page.ev(
        `(() => { window.RUM = window.RUM || { calls: [], resets: 0 }; const p = navigator.getGamepads()[0]; p.vibrationActuator = { effects: ['dual-rumble', 'trigger-rumble'], playEffect(t, o) { RUM.calls.push(Object.assign({ t }, o)); return Promise.resolve('complete'); }, reset() { RUM.resets++; return Promise.resolve('complete'); } }; })()`);
  };
  const calls = () => page.ev('RUM.calls');
  const clear = () => page.ev('RUM.calls = []; RUM.resets = 0');
  // What the player's step leaves in fx, from now on (null: the bike's own
  // again).
  const force = (js) => page.ev(
      `(() => { const p = APEX.player; if (!p._step0) p._step0 = p.step; ${
          js ?
              `p.step = function (dt, i) { const r = p._step0.call(this, dt, i); ${
                  js}; return r; }` :
              'p.step = p._step0'}; })()`);
  const inRange = (c) => c.length > 0 &&
      c.every(
          (o) => o.t === 'dual-rumble' && o.strongMagnitude >= 0 &&
              o.strongMagnitude <= 1 && o.weakMagnitude >= 0 &&
              o.weakMagnitude <= 1 && o.duration > 0);

  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  ok(await page.ev('typeof AX.Rumble.Rumble') === 'function' &&
         await page.ev('APEX._settings.rumble') === 'on',
     'js/rumble.js is loaded, VIBRATION is AN by default');

  // The menu: a pad in the hand, no rumble.
  await page.ev('APEX._manual = true; APEX._noRender = true');
  await sleep(300);
  await page.ev('APEX._r.resetClock()');
  await padWithMotor(XB);
  await frames(4);
  await padWithMotor(IDLE);
  await frames(60);
  ok(await page.ev('APEX.device') === 'pad' && (await calls()).length === 0,
     'the menu with a pad: nothing sent');

  // The settings row: VIBRATION with AN, a click on › makes it AUS, again AN.
  await page.ev('APEX._ui.goScr("settings")');
  await frames(2);
  const rowOf = (lab) =>
      `[...document.querySelectorAll("#mList .m-item")].find((e) => { const l = e.querySelector(".lab"); return l && l.textContent === "${
          lab}"; })`;
  const row = () => page.ev(
      '(() => { const r = ' + rowOf('VIBRATION') +
      '; return r ? r.querySelector(".val > span").textContent : null; })()');
  ok(await row() === 'AN',
     'settings: the row VIBRATION shows AN (' + await row() + ')');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await page.ev(
        '(() => { APEX._manual = false; APEX._noRender = false; })()');
    await sleep(2500);
    await page.shot(path.join(shots, 'rumble-settings.png'));
    await page.ev('APEX._manual = true; APEX._noRender = true');
    await sleep(300);
    await page.ev('APEX._t = 0; APEX._r.resetClock()');
  }
  const click = (lab = 'VIBRATION') =>
      page.ev(rowOf(lab) + '.querySelector("[data-d=\\"1\\"]").click()');
  const strength = () => page.ev(
      '(() => { const r = ' + rowOf('VIBRATIONSSTÄRKE') +
      '; return r ? r.querySelector(".val > span").textContent : null; })()');
  await click();
  await frames(2);
  ok(await row() === 'AUS' &&
         await page.ev('APEX._settings.rumble') === 'off' &&
         await page.ev(
             'JSON.parse(localStorage.getItem("apex3_settings")).rumble') ===
             'off',
     'a click: AUS, saved');
  await click();
  await frames(2);
  ok(await row() === 'AN' && await page.ev('APEX._settings.rumble') === 'on',
     'a click again: AN');
  // The strength row (VIBRATIONSSTÄRKE): 75 % by default, › steps 5 % and
  // saves, wraps from 100 % to 25 %.
  ok(await strength() === '75 %' &&
         await page.ev('APEX._settings.rumbleK') === 0.75,
     'settings: VIBRATIONSSTÄRKE shows 75 % (' + await strength() + ')');
  await click('VIBRATIONSSTÄRKE');
  await frames(2);
  ok(await strength() === '80 %' &&
         await page.ev(
             'JSON.parse(localStorage.getItem("apex3_settings")).rumbleK') ===
             0.8,
     'a click: 80 %, saved');
  for (let k = 0; k < 4; k++) {
    await click('VIBRATIONSSTÄRKE');
    await frames(1);
  }
  ok(await strength() === '100 %',
     '100 % at the top (' + await strength() + ')');
  await click('VIBRATIONSSTÄRKE');
  await frames(1);
  ok(await strength() === '25 %',
     'then round to 25 % (' + await strength() + ')');
  await page.ev('APEX._settings.rumbleK = 0.75');
  await page.ev('APEX._ui.goScr("settings")');
  await frames(2);
  await page.ev('APEX._ui.goScr("main")');
  await frames(2);

  // The race.
  await page.ev('APEX._ms.row = "start"');
  await page.key('Enter');
  for (let k = 0; k < 40 && await page.ev('APEX.state') !== 'race'; k++) {
    await frames(60);
    await sleep(50);
  }
  // Throttle, then off it: the bike rolls to a stop and does not crash at the
  // first bend, the pad stays in the hand.
  await padWithMotor(XB);
  await frames(30);
  await padWithMotor(IDLE);
  await frames(5);
  ok(await page.ev('APEX.state') === 'race' &&
         await page.ev('APEX.device') === 'pad' &&
         !await page.ev('APEX.player.crashed'),
     'riding with the pad (' + await page.ev('APEX.state') + ')');

  // A kerb under the wheels: the strong motor pulses, about every 100 ms.
  await clear();
  await force('this.surf = AX.SURF.KERB; this.fx.kerb = 0.9');
  await frames(60);
  let c = await calls();
  ok(inRange(c) && c.length >= 7 && c.length <= 11,
     'a kerb: ' + c.length + ' effects in 1 s, magnitudes in 0 .. 1');
  // The last 6 only: the first may still carry the front coming down from the
  // launch's wheelie.
  const strongs = c.slice(-6).map((o) => o.strongMagnitude);
  ok(Math.max(...strongs) > Math.min(...strongs.slice(3)) &&
         Math.max(...strongs) >= 0.45 && Math.min(...strongs) >= 0.2,
     'a kerb: strong and soft in turn, all clear of the dead zone (' +
         strongs.join(' ') + ')');
  // A small slide well inside the grip: felt, light, just over the motors'
  // dead zone.
  await clear();
  await force('this.fx.rearSkid = 0.5; this.tyreG = 0.5');
  await frames(60);
  c = await calls();
  const small = c.slice(-3);
  ok(inRange(c) &&
         small.every(
             (o) => o.weakMagnitude >= 0.22 && o.weakMagnitude < 0.4 &&
                 o.strongMagnitude >= 0.2 && o.strongMagnitude < 0.35),
     'a small slide: felt, light (' +
         c.map((o) => o.weakMagnitude + '/' + o.strongMagnitude).join(' ') +
         ')');
  // The same slide about to put it down (the tyre gauge past its line): both
  // motors, much stronger.
  await clear();
  await force('this.fx.rearSkid = 0.9; this.tyreG = 1.6');
  await frames(60);
  c = await calls();
  const big = c.slice(-3);
  ok(inRange(c) &&
         big.every((o) => o.weakMagnitude >= 0.65 && o.strongMagnitude >= 0.5),
     'a slide close to the crash: both motors, hard - the top is 0.8 since GAIN 0.75 (' +
         big.map((o) => o.weakMagnitude + '/' + o.strongMagnitude).join(' ') +
         ')');
  // The same slide at 100 % and at 25 % strength: the setting reaches the
  // motors at once.
  await page.ev('APEX._settings.rumbleK = 1');
  await clear();
  await frames(30);
  const full = (await calls()).slice(-3);
  await page.ev('APEX._settings.rumbleK = 0.25');
  await clear();
  await frames(30);
  const soft = (await calls()).slice(-3);
  await page.ev('APEX._settings.rumbleK = 0.75');
  ok(full.every(
         (o, i) => o.weakMagnitude > big[i].weakMagnitude &&
             o.strongMagnitude > big[i].strongMagnitude) &&
         soft.every(
             (o, i) =>
                 Math.abs(o.weakMagnitude - big[i].weakMagnitude / 3) <= 0.02 &&
                 Math.abs(o.strongMagnitude - big[i].strongMagnitude / 3) <=
                     0.02),
     'the strength setting multiplies what the motors get: 100 % harder, 25 % a third of 75 % (' +
         [full, big, soft]
             .map(
                 (x) => x.map((o) => o.weakMagnitude + '/' + o.strongMagnitude)
                            .join(' '))
             .join(' | ') +
         ')');
  await force('this.fx.rearSkid = 0.9; this.tyreG = 1.6');
  await clear();
  // The front coming down after a wheelie: one thump, sent within a frame.
  await force(null);
  await frames(60);
  await clear();
  // The step in one frame, the effect as the next begins: 17 ms.
  await force(
      'if (!window.LANDED) { window.LANDED = 1; this.fx.landing = 0.6; }');
  await frames(2);
  c = await calls();
  ok(c.length === 1 && c[0].strongMagnitude >= 0.4,
     'a wheel landing: a thump within a frame (' +
         c.map((o) => o.strongMagnitude).join(' ') + ')');
  await frames(30);
  await force('this.fx.rearSkid = 0.8');
  await frames(10);

  // VIBRATION AUS: nothing sent, the motors reset.
  await page.ev('APEX._settings.rumble = "off"');
  await clear();
  await frames(60);
  ok((await calls()).length === 0 && await page.ev('RUM.resets') >= 1,
     'AUS while sliding: nothing sent, the motors stopped');
  await page.ev('APEX._settings.rumble = "on"');
  await frames(20);
  // The pause: nothing.
  await page.ev('APEX._ui.togglePause()');
  await clear();
  await frames(60);
  ok(await page.ev('APEX.state') === 'paused' && (await calls()).length === 0 &&
         await page.ev('RUM.resets') >= 1,
     'the pause: nothing sent, the motors stopped');
  // Leaving the pause sets the clock to now: the tool's frames start from now
  // as well.
  await page.ev('APEX._ui.togglePause(); APEX._t = 0');
  await frames(10);

  // A crash: one strong, short hit.
  await force(null);
  await frames(30);
  await clear();
  await force(
      'if (!window.CRASHED) { window.CRASHED = 1; this.fx.crashStart = true; }');
  await frames(30);
  await force(null);
  c = await calls();
  ok(inRange(c) && c.some((o) => o.strongMagnitude >= 0.7) &&
         c.filter((o) => o.strongMagnitude >= 0.7).length <= 3,
     'a crash: a strong hit for 0.25 s (' +
         c.map((o) => o.strongMagnitude).join(' ') + ')');

  // A pad that cannot vibrate, then no pad: the ride goes on, no errors.
  await force('this.surf = AX.SURF.KERB; this.fx.kerb = 0.9');
  await page.pad(IDLE);
  await frames(60);
  ok(await page.ev('APEX.state') === 'race' &&
         await page.ev('APEX.device') === 'pad',
     'a pad without vibrationActuator: rides on');
  await page.pad(null);
  await page.ev(
      'window.dispatchEvent(Object.assign(new Event("gamepaddisconnected"), { gamepad: { index: 0, mapping: "standard", id: "x" } }))');
  await frames(60);
  ok(await page.ev('APEX.state') === 'race' &&
         await page.ev('APEX.pad') === null,
     'no pad: rides on');
  await page.ev('navigator.getGamepads = undefined');
  await frames(30);
  ok(await page.ev('APEX.state') === 'race', 'no Gamepad API at all: rides on');
  await force(null);

  // Back to the menu with the pad: nothing.
  await padWithMotor(IDLE);
  await frames(10);
  await page.ev('APEX._ui.toMenu()');
  await clear();
  await frames(60);
  ok((await calls()).length === 0, 'the menu after the ride: nothing sent');

  // serve.py has no /api: the game's online parts fail to load, as they
  // should.
  const errs = page.errors().filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0,
     'no console errors' +
         (errs.length ? ': ' + errs.join(' | ').slice(0, 600) : ''));
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
