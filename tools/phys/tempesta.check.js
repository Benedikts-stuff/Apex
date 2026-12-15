/**
 * @fileoverview TEMPESTA GP physics checks
 * (docs/superpowers/specs/2026-12-01-gp-bike-design.md).
 *
 * Proves: the fastest bike in the game; wings that hold the front down at
 * speed (spec.aero); a launch that the SPORT electronics keep from looping
 * and that lifts the front with them off; an AI lap in the wet.
 *     node tools/phys/tempesta.check.js
 */
'use strict';
const assert = require('assert');
const L = require('./lib.js');
const {M} = require('./manoeuvres.js');
const {AX, run} = L;
const T = AX.BIKES.tempesta;
assert(T, 'AX.BIKES.tempesta is missing');

// 1 The fastest: quicker to 200 km/h than the FUMO and the Saetta, and the
// highest top speed of all bikes.
const t = M.accel('alt', 'tempesta');
const f = M.accel('alt', 'fumo');
const s = M.accel('alt', 'saetta');
assert(
    !t.crash && t.t200 != null && t.t200 < f.t200 && t.t200 < s.t200,
    'to 200 km/h: tempesta ' + t.t200 + ' s, fumo ' + f.t200 + ' s, saetta ' +
        s.t200 + ' s');
const others = Object.values(AX.BIKES).filter((b) => b.id !== 'tempesta');
assert(
    T.gearbox.top >
        Math.max(...others.map(
            (b) => (b.gearbox ? b.gearbox.top : b.gears[b.gears.length - 1]))),
    'top speed (gearbox.top ' + T.gearbox.top + ')');
assert(
    T.dragTop > AX.BIKES.fumo.dragTop,
    'dragTop ' + T.dragTop + ' against the FUMO ' + AX.BIKES.fumo.dragTop);
assert(
    T.gears.length === 6 && T.gears[5] === T.gearbox.top,
    'six gears, the top one the gearbox top');

// 2 The wings: at 70 m/s the wheelie balance holds more than on the Strada
// (spec.aero > 0.0011).
assert(T.aero > 0.0011, 'aero ' + T.aero);

// 3 Launches. run() takes an assist level by name only, so the script puts
// the electronics on the bike before the first step.
// SPORT (tc 1, abs 1, wc 2, eb 2), full throttle: the front stays below
// 0.35 rad and it does not loop.
const withAssist = (a, script) => (tt, b) => {
  if (tt === 0) b.assist = a;
  return script(tt, b);
};
const sport = run('alt', 'tempesta', {
  v0: 0,
  T: 3,
  script: withAssist(AX.makeAssist('sport'), () => ({throttle: 1})),
});
const sportPitch = Math.max(...sport.tr.map((e) => e.pitch));
assert(
    !sport.crash && sportPitch < 0.35,
    'SPORT launch: max pitch ' + sportPitch.toFixed(3) + ' rad, crash ' +
        JSON.stringify(sport.crash));
// Everything OFF: full throttle until the front is up (0.15 rad), then the
// rider eases off to hold the wheelie (throttle by height and rate). The
// front comes up within 3 s and it does not crash in the first 0.8 s of the
// wheelie.
let tLift = null;
const off = run('alt', 'tempesta', {
  v0: 0,
  T: 3,
  script: withAssist(
      AX.makeAssist('pro', {tc: 0, abs: 0, wc: 0, eb: 1}),
      (tt, b) => {
        if (tLift == null && b.pitch > 0.15) tLift = tt;
        if (tLift == null) return {throttle: 1};
        return {
          throttle: Math.max(
              0, Math.min(1, 0.45 - 1.5 * (b.pitch - 0.3) - 0.4 * b.pitchVel)),
        };
      }),
});
const offPitch = Math.max(...off.tr.map((e) => e.pitch));
assert(
    tLift != null && offPitch > 0.15,
    'OFF launch: the front has to come up within 3 s (max pitch ' +
        offPitch.toFixed(3) + ' rad)');
assert(
    !off.crash || off.crash.t > tLift + 0.8,
    'OFF launch: lift at ' + tLift + ' s, crash ' + JSON.stringify(off.crash));

// 4 Wet: an AI lap on the Kiefernring with no more crashes than the Saetta.
const wt = M.aiLap('alt', 'tempesta', 'kiefern', {weather: 'wet'});
const ws = M.aiLap('alt', 'saetta', 'kiefern', {weather: 'wet'});
assert(
    wt.time != null && wt.crashes <= ws.crashes,
    'wet lap: tempesta ' + JSON.stringify(wt) + ', saetta ' +
        JSON.stringify(ws));

console.log('tempesta checks passed', JSON.stringify({
  t200: {tempesta: t.t200, fumo: f.t200, saetta: s.t200},
  t100: {tempesta: t.t100, fumo: f.t100, saetta: s.t100},
  v10: {tempesta: t.v10, fumo: f.v10, saetta: s.v10},
  sportPitch: +sportPitch.toFixed(3),
  off: {
    tLift: tLift == null ? null : +tLift.toFixed(3),
    maxPitch: +offPitch.toFixed(3),
    crash: off.crash,
  },
  wet: {tempesta: wt, saetta: ws},
}));
