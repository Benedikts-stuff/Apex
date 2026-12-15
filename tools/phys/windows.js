/**
 * @fileoverview APEX physics tests: the recorded runs, replayed in short
 * windows.
 *
 *     node tools/phys/windows.js [--w=2.5] [--list]
 *
 * Wherever a recording (aufnahmen/, also one folder deep) is upright and
 * rolling, a bike is put down in the recorded place at the recorded speed and
 * gets the player's own key presses for the next w seconds. Where is it then,
 * compared with the recording? Part of the difference is the restart itself
 * (the bike is put down upright, with the recorded speed).
 *
 * brake / steer / drive: what the player mostly does in the window. All
 * numbers are medians, bike minus recording: ahead [m], inside (towards the
 * corner) [m], speed [km/h], turned further [deg], largest slide [deg],
 * largest lean [deg]. --list prints every window that ends in a crash.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('./lib.js');
const {AX, H} = L;
const args = process.argv.slice(2);
const opt = (k) => {
  const a = args.find((x) => x.startsWith('--' + k));
  return a ? (a.split('=')[1] || true) : null;
};
const W = +(opt('w') || 2.5);
const list = !!opt('list');
const dir = path.resolve(__dirname, '../../aufnahmen');
// The recordings, also one folder deep (aufnahmen/Neu/...).
const files = [];
const res = {};
for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
  if (e.isFile() && e.name.endsWith('.json')) {
    files.push(e.name);
  } else if (e.isDirectory()) {
    for (const x of fs.readdirSync(path.join(dir, e.name))) {
      if (x.endsWith('.json')) files.push(path.join(e.name, x));
    }
  }
}
for (const f of files) {
  // Runs from the removed new core (phys: 'neu') do not count.
  const j = JSON.parse(fs.readFileSync(path.join(dir, f)));
  if ((j.phys && j.phys !== 'alt') || !AX.BIKES[j.bike]) continue;
  const trk = L.track(j.track);
  const n = j.stFields.length;
  const st = j.st;
  const F = {};
  j.stFields.forEach((k, i) => (F[k] = i));
  const NS = st.length / n;
  const per = j.stEvery;
  const ni = j.inpFields.length;
  for (let s = 8; s < NS - W * 120 / per - 1; s += 8) {
    // Only windows that start upright and rolling (above 14 m/s).
    const r = s * n;
    if (Math.abs(st[r + F.lean]) > 0.07 ||
        Math.abs(st[r + F.slipAngle]) > 0.03 || st[r + F.speed] < 14 ||
        Math.abs(st[r + F.pitch]) > 0.05) {
      continue;
    }
    // Input index: 120 a second; a state is recorded every `per` inputs.
    const i0 = s * per;
    const i1 = i0 + Math.round(W * 120);
    let brk = 0;
    let str = 0;
    for (let i = i0; i < i1; i++) {
      brk += j.inp[i * ni + 2];
      str += Math.abs(j.inp[i * ni]);
    }
    const kind = brk > 0.25 * (i1 - i0) ? 'brake' :
        str > 0.3 * (i1 - i0)           ? 'steer' :
                                          'drive';
    for (const eng of ['alt']) {
      const b = L.ENGINES[eng].make(j.bike, trk, j.assist);
      const v = st[r + F.speed];
      // A wet run is ridden wet (files without a weather are dry).
      b.setWeather(j.weather || 'dry');
      b.reset(
          st[r + F.x], st[r + F.z], st[r + F.yaw],
          trk.nearest(st[r + F.x], st[r + F.z]));
      // The gear that fits the speed: the recording's gear number need not
      // exist any more, or sit elsewhere, once the gearbox changes.
      const gs = b.spec.gears;
      let g = 0;
      while (g < gs.length - 1 && v > gs[g] * 0.9) {
        g++;
      }
      b.vx = Math.cos(b.yaw) * v;
      b.vz = Math.sin(b.yaw) * v;
      b.speed = v;
      b.vf = v;
      b.gear = g;
      b.fb = st[r + F.fb];
      b.hang = st[r + F.hang];
      b.steer = st[r + F.steerOut];
      b.throttle = st[r + F.throttleOut];
      b.brake = st[r + F.brakeOut];
      let crash = null;
      let saMax = 0;
      let leanMax = 0;
      for (let i = i0; i < i1; i++) {
        const o = i * ni;
        b.step(H, {
          steer: j.inp[o],
          throttle: j.inp[o + 1],
          brake: j.inp[o + 2],
          rearBrake: j.inp[o + 3],
          bodyX: j.inp[o + 4],
          bodyY: j.inp[o + 5],
          analog: false,
          steerAnalog: false,
          leanAssist: j.steerAssist === 'on',
          autoHang: true,
        });
        saMax = Math.max(saMax, Math.abs(b.slipAngle));
        leanMax = Math.max(leanMax, Math.abs(b.lean));
        if (b.crashed) {
          crash = b.crashType;
          break;
        }
      }
      const re = Math.round(i1 / per) * n;
      const yr = st[re + F.yaw];
      const dx = b.x - st[re + F.x];
      const dz = b.z - st[re + F.z];
      const sg = Math.sign(AX.wrapAngle(yr - st[r + F.yaw])) || 1;
      let recLean = 0;
      let recSa = 0;
      for (let q = s; q < Math.round(i1 / per); q++) {
        recLean = Math.max(recLean, Math.abs(st[q * n + F.lean]));
        recSa = Math.max(recSa, Math.abs(st[q * n + F.slipAngle]));
      }
      const key = kind;
      const R = res[key] = res[key] || {
        n: 0,
        crash: {},
        ahead: [],
        inside: [],
        dv: [],
        turn: [],
        slide: [],
        lean: [],
      };
      R.n++;
      if (crash) {
        R.crash[crash] = (R.crash[crash] || 0) + 1;
        if (list) console.log(f, 't', (s * per / 120).toFixed(1), kind, crash);
        continue;
      }
      R.ahead.push(dx * Math.cos(yr) + dz * Math.sin(yr));
      R.inside.push(sg * (-dx * Math.sin(yr) + dz * Math.cos(yr)));
      R.dv.push((b.speed - st[re + F.speed]) * 3.6);
      R.turn.push(sg * AX.wrapAngle(b.yaw - yr) * 180 / Math.PI);
      R.slide.push((saMax - recSa) * 180 / Math.PI);
      R.lean.push((leanMax - recLean) * 180 / Math.PI);
    }
  }
}
// The median, one decimal, padded to its column.
const med = (a) => {
  a = [...a].sort((x, y) => x - y);
  return (a.length ? a[Math.floor(a.length / 2)].toFixed(1) : '-').padStart(7);
};
console.log(
    '          windows  off the bike / into a wall        ahead  inside   speed    turn   slide    lean');
for (const k of Object.keys(res).sort()) {
  const R = res[k];
  console.log(
      k.padEnd(9), String(R.n).padStart(7), ' ',
      JSON.stringify(R.crash).padEnd(30), med(R.ahead), med(R.inside),
      med(R.dv), med(R.turn), med(R.slide), med(R.lean));
}
