/**
 * @fileoverview Physics tests: hammering the keys.
 *
 * Random key presses for 6 s from 54 to 198 km/h on the flat road, steering
 * assist on, no aids: throttle, brake, steering and the rider's weight change
 * every 0.1 to 0.6 s. Counts how the runs end. A broken number (NaN) must
 * never happen.
 *
 *     node tools/phys/fuzz.js [runs]    (default 200 runs)
 */
'use strict';
const L = require('./lib.js');
const {H} = L;
const N = +(process.argv[2] || 200);
const rng = (s) => () => {
  s = (s * 1664525 + 1013904223) >>> 0;
  return s / 4294967296;
};
for (const eng of Object.keys(L.ENGINES)) {
  const types = {};
  let down = 0;
  let nan = 0;
  for (let r = 0; r < N; r++) {
    const R = rng(1000 + r);
    const b = L.ENGINES[eng].make('corsa', L.track('flat'), 'pro');
    L.ENGINES[eng].spawn(b, 15 + R() * 40);
    const inp = {
      ...L.BASE,
      analog: false,
      steerAnalog: false,
      leanAssist: true,
      autoHang: true,
    };
    let next = 0;
    for (let i = 0; i < 120 * 6; i++) {
      if (i >= next) {
        next = i + 12 + Math.floor(R() * 60);
        const q = R();
        const p = R();
        const y = R();
        inp.steer = q < 0.35 ? -1 : q < 0.7 ? 1 : 0;
        inp.throttle = p < 0.55 ? 1 : 0;
        inp.brake = p >= 0.55 && p < 0.85 ? 1 : 0;
        inp.rearBrake = R() < 0.1 ? 1 : 0;
        inp.bodyY = inp.brake ? (y < 0.8     ? -1 :
                                     y < 0.9 ? 0 :
                                               1) :
                                (y < 0.7      ? 1 :
                                     y < 0.85 ? 0 :
                                                -1);
      }
      b.step(H, inp);
      if (!(b.x === b.x)) {
        nan++;
        break;
      }
      if (b.crashed) {
        types[b.crashType] = (types[b.crashType] || 0) + 1;
        down++;
        break;
      }
    }
  }
  console.log(
      eng, 'runs', N, 'off the bike', down, JSON.stringify(types), 'nan', nan);
}
