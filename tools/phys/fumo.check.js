/**
 * @fileoverview FUMO 500 physics checks
 * (docs/superpowers/specs/2026-11-29-fumo-500-design.md).
 *
 * Proves: the two-stroke's narrow power band; the strongest bike in the game
 * (against the Saetta); weak engine braking; a steering damper that calms the
 * tank-slapper after a fast landing; an AI lap in the wet.
 *     node tools/phys/fumo.check.js
 */
'use strict';
const assert = require('assert');
const L = require('./lib.js');
const {M} = require('./manoeuvres.js');
const {AX, run} = L;
const F = AX.BIKES.fumo;
assert(F, 'AX.BIKES.fumo is missing');

// The same bike without its steering damper, to compare against.
AX.BIKES.fumo_nd = Object.assign({}, F, {id: 'fumo_nd', steerDamp: 0});

// 1 Power band: next to nothing low down, all of it from ~9000 rpm (n 0.72).
assert(AX.torqueAt(F, 0.5) <= 0.4, 'pull at half revs ' + AX.torqueAt(F, 0.5));
assert(
    AX.torqueAt(F, 0.78) >= 0.95, 'pull in the band ' + AX.torqueAt(F, 0.78));

// 2 The strongest bike: quicker to 200 km/h than the Saetta, a higher top
// speed.
const a = M.accel('alt', 'fumo');
const s = M.accel('alt', 'saetta');
assert(
    !a.crash && a.t200 != null && a.t200 < s.t200,
    'to 200 km/h: fumo ' + a.t200 + ' s, saetta ' + s.t200 + ' s');
assert(F.gearbox.top > AX.BIKES.saetta.gearbox.top, 'top speed');
assert(
    F.gears[5] >= 78 && F.gears[5] <= 95 && F.gears[0] >= 25 &&
        F.gears[0] <= 40,
    'a plausible gearbox: top gear ' + F.gears[5] + ' m/s, first ' +
        F.gears[0] + ' m/s');

// 3 Engine braking: throttle shut at 40 m/s. Of the speed lost over the next
// second, the share the engine takes (all of it, less what the same bike
// loses with no engine braking at all, i.e. to the air) is at most half the
// Corsa's.
// Speed lost [m/s] from 1.2 s to 2.2 s, the throttle shut at 1 s.
const coastDecel = (id) => {
  const o = run(
      'alt', id, {v0: 40, T: 3, script: (t) => ({throttle: t < 1 ? 0.6 : 0})});
  const at = (t) => o.tr.find((e) => e.t >= t).v;
  return at(1.2) - at(2.2);
};
const engShare = (id) => {
  AX.BIKES[id + '_eb0'] =
      Object.assign({}, AX.BIKES[id], {id: id + '_eb0', engBrake: 0});
  return coastDecel(id) - coastDecel(id + '_eb0');
};
const cf = engShare('fumo');
const cc = engShare('corsa');
assert(
    cc > 0.5 && cf <= 0.5 * cc,
    'engine braking: fumo ' + cf.toFixed(2) + ' m/s, corsa ' + cc.toFixed(2));

// 4 Steering damper: the same landing (front 0.35 rad up at 35 m/s, throttle
// shut), with and without the damper.
// The peak head shake and how long after the landing [s] it falls under
// 0.05.
const landing = (id) => {
  let set = false;
  let tLand = null;
  let peak = 0;
  let tGone = null;
  run('alt', id, {
    v0: 35,
    T: 4,
    script: (t, b) => {
      if (t >= 1 && !set) {
        set = true;
        b.pitch = 0.35;
        b.pitchVel = 0;
      }
      const hs = b.headShake || 0;
      if (hs > 0 && tLand == null) tLand = t;
      if (hs > peak) peak = hs;
      if (tLand != null && tGone == null && hs < 0.05) tGone = t - tLand;
      return {throttle: 0};
    },
  });
  return {peak, tGone};
};
const d = landing('fumo');
const u = landing('fumo_nd');
assert(
    u.peak > 0.1,
    'the undamped landing has to shake (peak ' + u.peak.toFixed(3) + ')');
assert(
    d.peak <= 0.55 * u.peak,
    'peak: damped ' + d.peak.toFixed(3) + ', undamped ' + u.peak.toFixed(3));
assert(
    d.tGone != null && u.tGone != null && d.tGone <= 0.55 * u.tGone,
    'calm after: damped ' + d.tGone + ' s, undamped ' + u.tGone + ' s');

// 5 In the wet: the AI rides a lap with no more falls than on the Saetta.
const wf = M.aiLap('alt', 'fumo', 'kiefern', {weather: 'wet'});
const ws = M.aiLap('alt', 'saetta', 'kiefern', {weather: 'wet'});
assert(
    wf.time != null && wf.crashes <= ws.crashes,
    'wet lap: fumo ' + JSON.stringify(wf) + ', saetta ' + JSON.stringify(ws));

console.log('fumo checks passed', JSON.stringify({
  t200: [a.t200, s.t200],
  coast: [+cf.toFixed(2), +cc.toFixed(2)],
  shake: [+d.peak.toFixed(3), +u.peak.toFixed(3), d.tGone, u.tGone],
  wet: [wf, ws],
}));
