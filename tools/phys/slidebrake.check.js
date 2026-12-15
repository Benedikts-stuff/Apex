/**
 * @fileoverview Braking in a slide, by the slide angle (SLIDE_LOSS).
 *
 * Upright and straight the brakes bite 10 % harder than the old baseline
 * (STRAIGHT below). With the rear stepping out the bike slows less than it
 * would straight: 5 % at a slide angle of about 5 deg, growing to 15 % from
 * 20 deg on (a slightly smearing rear still helps; one standing right across
 * only scrubs). What slows it along its path counts: the brakes along the
 * bike and the sliding tyre's sideways force together (bike.brkAlong),
 * against what braking straight would give at this lean (bike.brkRef).
 * Not the sideways force on top of full braking: that braked 5 - 17 % HARDER
 * than straight. Not a flat 46 % less braking: that felt like ice.
 *
 * The runs are the catalogue's keysBrake (tools/phys/manoeuvres.js): keys, no
 * aids, full brake from 30 m/s; 'held' steers into it and holds it, 'taps'
 * taps the steering.
 *     node tools/phys/slidebrake.check.js
 */
'use strict';
const assert = require('assert');
const L = require('./lib.js');
const DEG = L.DEG;
const {M} = require('./manoeuvres.js');
const BIKES = [
  'corsa',
  'strada',
  'saetta',
  'fumo',
  'duetto',
  'supermoto',
  'rally',
  'terra',
];
// Straight braking from 30 m/s [m/s^2] before the 10 % increase. The TERRA
// came later: its value is its straight braking / 1.1.
const STRAIGHT = {
  corsa: 14.2,
  strada: 14.6,
  saetta: 14.6,
  fumo: 13.7,
  duetto: 14.5,
  supermoto: 15.8,
  rally: 14.5,
  terra: 14.0,
};
const KEYS = {
  analog: false,
  steerAnalog: false,
  leanAssist: true,
  autoHang: true,
};
// The expected loss against straight braking (0..0.15) by slide angle [deg]:
// smoothsteps 0.5 - 5 deg (5 %) and 5 - 20 deg (another 10 %).
const loss = (deg) => {
  const s = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return 0.05 * s(0.5, 5, deg) + 0.10 * s(5, 20, deg);
};

const res = {};
for (const b of BIKES) {
  const k = M.keysBrake('alt', b);
  const r = res[b] = {
    straight: k.straight30.decel,
    held: k.held30.decel,
    taps: k.taps30.decel,
    crash: k.straight30.crash || k.held30.crash || k.taps30.crash,
    bins: {},
  };
  // Step by step in both slides: the braking along the path against
  // straight braking, binned by slide angle.
  for (const c of ['held', 'taps']) {
    L.run('alt', b, {
      assist: 'pro',
      v0: 30,
      T: 4,
      script: (t, bk) => {
        const sa = Math.abs(bk.slipAngle) * DEG;
        if (bk.brkRef > 3 && bk.speed > 6 && sa > 2) {
          const bin = sa < 7 ? '2-7' :
              sa < 15        ? '7-15' :
              sa < 20        ? '15-20' :
                               '20+';
          const e = r.bins[bin] || (r.bins[bin] = {n: 0, got: 0, want: 0});
          e.n++;
          e.got += bk.brkAlong / bk.brkRef;
          e.want += 1 - loss(sa);
        }
        return Object.assign(
            {
              throttle: t < 1 ? 1 : 0,
              brake: t >= 1 ? 1 : 0,
              bodyY: t < 1 ? 1 : -1,
              steer: c === 'held' ? (t > 1.4 ? 1 : 0) :
                                    (t > 1.2 && (t - 1.2) % 0.4 < 0.15 ? 1 : 0),
            },
            KEYS);
      },
    });
  }
  for (const [bin, e] of Object.entries(r.bins)) {
    r.bins[bin] = {
      n: e.n,
      got: +(e.got / e.n).toFixed(3),
      want: +(e.want / e.n).toFixed(3),
    };
  }
}
console.log(JSON.stringify(res));
for (const b of BIKES) {
  const r = res[b];
  assert(
      Math.abs(r.straight - STRAIGHT[b] * 1.1) <= 0.25,
      b + ': straight braking 10 % harder than before (' + r.straight +
          ', want ' + (STRAIGHT[b] * 1.1).toFixed(1) + ')');
  assert(!r.crash, b + ': nothing falls (' + JSON.stringify(r.crash) + ')');
  assert(
      r.bins['20+'] && r.bins['20+'].n >= 10 && r.bins['7-15'] &&
          r.bins['7-15'].n >= 10,
      b + ': both a big and a small slide were ridden (' +
          JSON.stringify(r.bins) + ')');
  for (const [bin, e] of Object.entries(r.bins)) {
    if (e.n >= 10) {
      assert(
          Math.abs(e.got - e.want) <= 0.02,
          b + ' slide ' + bin + ' deg: the braking along the path is ' +
              (100 * (1 - e.got)).toFixed(1) + ' % under straight, want ' +
              (100 * (1 - e.want)).toFixed(1) + ' % (' + e.n + ' steps)');
    }
  }
  assert(
      r.straight >= 1.05 * r.held,
      b + ': over the whole stop straight still brakes harder than the held slide (' +
          r.straight + ' vs ' + r.held + ')');
}
console.log('slide braking checks passed');
