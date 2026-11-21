/* APEX physics tests: the manoeuvre catalogue. Every manoeuvre has fixed inputs and returns plain numbers.
   Speeds in m/s, angles in degrees, times in seconds. */
'use strict';
const L = require('./lib.js');
const { AX, H, DEG, run, r, firstT, max, min, signChanges } = L;
const BIKES = AX.BIKE_ORDER;
const G = 9.81;

const M = {};

/* full throttle from a standstill, weight forward, with the tidy assists */
M.accel = (eng, bike) => {
  const o = run(eng, bike, { assist: 'easy', v0: 0, T: 14, script: () => ({ throttle: 1, bodyY: 1 }) });
  return { t100: r(firstT(o.tr, (e) => e.v >= 27.78)), t200: r(firstT(o.tr, (e) => e.v >= 55.56)), v10: r(o.tr[Math.min(o.tr.length - 1, 1200)].v, 1), crash: o.crash };
};

/* full front brake from speed: with assists (ABS) and raw */
M.brake = (eng, bike) => {
  const v0 = Math.min(60, AX.BIKES[bike].dragTop * 0.85), out = { v0: r(v0, 1) };
  for (const as of ['easy', 'sport']) {
    const o = run(eng, bike, { assist: as, v0, T: 7, script: (t) => ({ brake: t > 0.3 ? 1 : 0 }) });
    const a = o.tr.find((e) => e.t >= 0.6), b = o.tr.find((e) => e.t >= 0.6 && e.v < 15);
    out[as] = { decel: a && b ? r((a.v - b.v) / (b.t - a.t)) : null, stop: r(firstT(o.tr, (e) => e.v < 0.5)), pitchMin: r(min(o.tr, (e) => e.pitch) * DEG, 1), crash: o.crash };
  }
  return out;
};

/* steering command 0 -> 0.7 at 30 m/s */
M.leanStep = (eng, bike) => {
  const o = run(eng, bike, { v0: 30, T: 4, script: (t) => ({ throttle: 0.15, steer: t > 0.5 ? 0.7 : 0 }) });
  const fin = o.tr[o.tr.length - 1].lean * DEG, pk = max(o.tr, (e) => e.lean) * DEG;
  return { lean: r(fin, 1), t90: r(firstT(o.tr, (e) => e.lean * DEG >= 0.9 * fin) - 0.5), overshoot: r(pk - fin, 1), crash: o.crash };
};

/* side to side: -0.6 -> +0.6, how long from -80 % to +80 % of the lean, at three speeds */
M.flick = (eng, bike) => {
  const out = {};
  for (const v of [17, 39, 58]) {
    if (v > AX.BIKES[bike].dragTop * 0.95) continue;
    const o = run(eng, bike, { v0: v, T: 6, script: (t, b) => ({ throttle: b.speed < v ? 0.7 : 0.1, steer: t < 3 ? -0.6 : 0.6 }) });
    const l0 = o.tr.find((e) => e.t >= 2.95), fin = o.tr[o.tr.length - 1].lean;
    if (!l0 || o.crash) { out['v' + v] = { crash: o.crash }; continue; }
    const tA = firstT(o.tr, (e) => e.t > 3 && e.lean > 0.8 * l0.lean), tB = firstT(o.tr, (e) => e.t > 3 && e.lean > 0.8 * fin);
    out['v' + v] = { from: r(l0.lean * DEG, 1), to: r(fin * DEG, 1), t: r(tB - tA) };
  }
  return out;
};

/* steady corner at 25 m/s, half steering command */
M.circle = (eng, bike) => {
  const o = run(eng, bike, { v0: 25, T: 8, script: (t, b) => ({ throttle: b.speed < 25 ? 0.5 : 0.1, steer: 0.5 }) });
  const last = o.tr.filter((e) => e.t >= 6), avg = (f) => last.reduce((s, e) => s + f(e), 0) / Math.max(1, last.length);     // mean of the last two seconds
  return { lean: r(avg((e) => e.lean) * DEG, 1), latG: r(avg((e) => e.v * e.om) / G), slip: r(avg((e) => e.sa) * DEG, 1), v: r(avg((e) => e.v), 1), crash: o.crash };
};

/* corner exit in first gear: leaned, then the throttle is whacked open and held */
M.exit = (eng, bike) => {
  const out = {};
  for (const as of ['sport', 'pro']) {
    const o = run(eng, bike, { assist: as, v0: 17, T: 6, script: (t) => ({ throttle: t < 2 ? 0.12 : 1, steer: 0.75 }) });
    const pk = max(o.tr, (e) => Math.abs(e.sa)) * DEG;
    out[as] = { slipPk: r(pk, 1), tPk: r(firstT(o.tr, (e) => Math.abs(e.sa) * DEG >= pk - 1e-9) - 2), pitchPk: r(max(o.tr, (e) => e.pitch) * DEG, 1), crash: o.crash };
  }
  return out;
};

/* the same slide, throttle snapped shut after 0.6 s: does the slide swing back the other way? */
M.exitShut = (eng, bike) => {
  const o = run(eng, bike, { v0: 17, T: 6, script: (t) => ({ throttle: t < 2 ? 0.12 : t < 2.6 ? 1 : 0, steer: 0.75 }) });
  return { slipAtShut: r((o.tr.find((e) => e.t >= 2.6) || {}).sa * DEG, 1), swings: signChanges(o.tr, (e) => e.sa, 0.004, 2.6), leanSwings: signChanges(o.tr, (e) => e.lean, 0.02, 2.6), crash: o.crash };
};

/* backing in: hard on both brakes with a little lean */
M.backIn = (eng, bike) => {
  const v0 = Math.min(45, AX.BIKES[bike].dragTop * 0.85);
  const o = run(eng, bike, { v0, T: 4, script: (t) => ({ brake: t > 0.5 ? 0.8 : 0, rearBrake: t > 0.5 ? 1 : 0, steer: t > 0.5 ? 0.3 : 0 }) });
  return { slipPk: r(max(o.tr, (e) => Math.abs(e.sa)) * DEG, 1), leanPk: r(max(o.tr, (e) => Math.abs(e.lean)) * DEG, 1), crash: o.crash };
};

/* a shove from the side at 45 m/s (or near top speed): how long until it is gone, does anything swing? */
M.kick = (eng, bike) => {
  const v0 = Math.min(45, AX.BIKES[bike].dragTop * 0.85); let done = false;
  const o = run(eng, bike, { v0, T: 5, script: (t, b, E) => { if (t >= 1 && !done) { done = true; E.kick(b, 4); } return { throttle: b.speed < v0 ? 0.6 : 0.15 }; } });
  const after = o.tr.filter((e) => e.t >= 1);
  const tGone = (() => { for (let i = after.length - 1; i >= 0; i--) if (Math.abs(after[i].sa) * DEG > 0.2 || Math.abs(after[i].lean) * DEG > 0.5) return after[i].t - 1; return 0; })();
  return { slipPk: r(max(after, (e) => Math.abs(e.sa)) * DEG, 2), leanPk: r(max(after, (e) => Math.abs(e.lean)) * DEG, 2), tGone: r(tGone), swings: signChanges(after, (e) => e.sa, 0.001), crash: o.crash };
};

/* when does the front come up? Throttle rolled on slowly in a low gear, raw assists */
M.wheelie = (eng, bike) => {
  const o = run(eng, bike, { v0: 14, T: 5, script: (t) => ({ throttle: Math.min(1, t / 3) }) });
  const e = o.tr.find((x) => x.pitch * DEG > 2);
  return { lifts: !!e, atG: e ? r(e.aL / G) : null, atThrottle: e ? r(e.t / 3) : null, crash: o.crash };
};

/* a whole lap (or the whole climb) with the AI on the bike */
M.aiLap = (eng, bike, trackId) => {
  const E = L.ENGINES[eng], trk = L.track(trackId || 'kiefern'), b = E.make(bike, trk, 'ai'); b.placeOnGrid(0);
  const ai = new AX.AIRider(b, trk, 0.97, 5); ai.react = 0;
  let lapT = null, crashes = 0, vmax = 0, was = false; b.onLap = (bb, lap, time) => { if (lap >= 1 && lapT == null) lapT = time; };
  for (let i = 0; i < 120 * 300 && lapT == null; i++) {
    b.step(H, ai.update(H, [b], i * H)); vmax = Math.max(vmax, b.speed);
    if (b.crashed && !was) crashes++; was = b.crashed;
    if (trk.open && b.sPrev >= trk.finishS) lapT = b.time;
  }
  return { time: r(lapT, 3), vmax: r(vmax, 1), crashes };
};

/* the same ride on the keyboard: the AI decides, but its hands are keys - steering left / right, throttle and brake on / off -
   with the steering assist on and no riding aids ('pro'), the way the game is played on a keyboard */
M.keysLap = (eng, bike, trackId) => {
  const E = L.ENGINES[eng], trk = L.track(trackId || 'pass'), b = E.make(bike, trk, 'pro'); b.placeOnGrid(0);
  const ai = new AX.AIRider(b, trk, 0.9, 5); ai.react = 0;
  const keys = { steer: 0, throttle: 0, brake: 0, rearBrake: 0, bodyX: 0, bodyY: 0, analog: false, steerAnalog: false, leanAssist: true, autoHang: true };
  let tEnd = null, crashes = 0, vmax = 0, was = false; const types = {}; b.onLap = (bb, lap, time) => { if (lap >= 1 && tEnd == null) tEnd = time; };
  for (let i = 0; i < 120 * 300 && tEnd == null; i++) {
    const a = ai.update(H, [b], i * H);
    keys.steer = Math.abs(a.steer) > 0.12 ? Math.sign(a.steer) : 0; keys.throttle = a.throttle > 0.35 ? 1 : 0; keys.brake = a.brake > 0.25 ? 1 : 0;
    b.step(H, keys); vmax = Math.max(vmax, b.speed);
    if (b.crashed && !was) { crashes++; types[b.crashType] = (types[b.crashType] || 0) + 1; } was = b.crashed;
    if (trk.open && b.sPrev >= trk.finishS) tEnd = b.time;
  }
  return { time: r(tEnd, 1), vmax: r(vmax, 1), crashes, types: Object.keys(types).map((k) => k + ' ' + types[k]).join(', ') };
};

module.exports = { M, BIKES };
