/* APEX physics tests: the manoeuvre catalogue. Every manoeuvre has fixed inputs and returns plain numbers.
   Speeds in m/s, angles in degrees, times in seconds. */
'use strict';
const L = require('./lib.js');
const { AX, H, DEG, run, r, firstT, max, min, signChanges } = L;
const BIKES = AX.BIKE_ORDER;
const G = 9.81;

const M = {};
/* a steady hand on the throttle that holds the speed v (an on/off throttle would rock the bike on its suspension) */
const cruise = (b, v) => Math.max(0, Math.min(1, 0.25 + 0.4 * (v - b.speed)));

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
    const o = run(eng, bike, { v0: v, T: 6, script: (t, b) => ({ throttle: cruise(b, v), steer: t < 3 ? -0.6 : 0.6 }) });
    const l0 = o.tr.find((e) => e.t >= 2.95), fin = o.tr[o.tr.length - 1].lean;
    if (!l0 || o.crash) { out['v' + v] = { crash: o.crash }; continue; }
    const tA = firstT(o.tr, (e) => e.t > 3 && e.lean > 0.8 * l0.lean), tB = firstT(o.tr, (e) => e.t > 3 && e.lean > 0.8 * fin);
    out['v' + v] = { from: r(l0.lean * DEG, 1), to: r(fin * DEG, 1), t: r(tB - tA) };
  }
  return out;
};

/* steady corner at 25 m/s, half steering command */
M.circle = (eng, bike) => {
  const o = run(eng, bike, { v0: 25, T: 8, script: (t, b) => ({ throttle: cruise(b, 25), steer: 0.5 }) });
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
  const o = run(eng, bike, { v0, T: 5, script: (t, b, E) => { if (t >= 1 && !done) { done = true; E.kick(b, 4); } return { throttle: cruise(b, v0) }; } });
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
/* o (optional, tools/circuit/ai.check.js): o.weather 'wet' rides it on a wet road (set before the AI plans its speeds, as the game
   does), o.onStep(b) is called after every step. Without o the ride is exactly as before */
M.aiLap = (eng, bike, trackId, o) => {
  const E = L.ENGINES[eng], trk = L.track(trackId || 'kiefern'), b = E.make(bike, trk, 'ai'); b.placeOnGrid(0);
  if (o && o.weather) b.setWeather(o.weather);
  const ai = new AX.AIRider(b, trk, 0.97, 5); ai.react = 0;
  let lapT = null, crashes = 0, vmax = 0, was = false; b.onLap = (bb, lap, time) => { if (lap >= 1 && lapT == null) lapT = time; };
  for (let i = 0; i < 120 * 300 && lapT == null; i++) {
    b.step(H, ai.update(H, [b], i * H)); vmax = Math.max(vmax, b.speed);
    if (o && o.onStep) o.onStep(b);
    if (b.crashed && !was) crashes++; was = b.crashed;
    if (trk.open && b.sPrev >= trk.finishS) lapT = b.time;
  }
  return { time: r(lapT, 3), vmax: r(vmax, 1), crashes };
};

/* Steering on the keyboard, as the game is played (steering assist on, no aids, throttle held, weight forward, flat road):
   a tap (0.15 s), a short hold (0.35 s) and a long hold (1 s) of the steering key at three speeds.
   How far does the bike lean (lean), how soon (tLean), how far has it turned once it is upright again (turn),
   how long after letting go until it is upright (tUp), and does it ever point the wrong way first (wrong)? */
M.keys = (eng, bike) => {
  const out = {};
  for (const v of [15, 30, 45]) for (const hold of [0.15, 0.35, 1.0]) {
    if (v > AX.BIKES[bike].dragTop * 0.9) continue;
    const o = run(eng, bike, { assist: 'pro', v0: v, T: 5, through: true,
      script: (t) => ({ analog: false, steerAnalog: false, leanAssist: true, autoHang: true, throttle: 1, bodyY: 1, steer: t >= 1 && t < 1 + hold ? 1 : 0 }) });
    const after = o.tr.filter((e) => e.t >= 1), pk = max(after, (e) => e.lean) * DEG, y0 = after[0].yaw, rel = after.filter((e) => e.t >= 1 + hold);
    const up = rel.find((e, n) => Math.abs(e.lean) * DEG < 3 && rel.slice(n, n + 30).every((x) => Math.abs(x.lean) * DEG < 3));
    out['v' + v + '_' + Math.round(hold * 100)] = { lean: r(pk, 1), tLean: r(firstT(after, (e) => e.lean * DEG >= pk - 1e-9) - 1), turn: r(AX.wrapAngle(after[after.length - 1].yaw - y0) * DEG, 1),
      tUp: up ? r(up.t - 1 - hold) : null, wrong: r(-min(after, (e) => AX.wrapAngle(e.yaw - y0)) * DEG, 1), other: r(-min(rel, (e) => e.lean) * DEG, 1), crash: o.crash };
  }
  return out;
};

/* Braking on the keyboard, as the recorded runs do it: full throttle with the weight forward, then the brake key with the weight back
   (steering assist on, no aids). Straight, with a steering key held from 0.4 s into the braking, and with taps on the steering key.
   decel: mean deceleration down to 4 m/s, slide: largest slide angle, lean: largest lean, lift: how far the rear wheel comes up. */
M.keysBrake = (eng, bike) => {
  const out = {}, cases = { straight: () => 0, held: (t) => (t > 1.4 ? 1 : 0), taps: (t) => (t > 1.2 && (t - 1.2) % 0.4 < 0.15 ? 1 : 0) };
  for (const v of [30, 50]) for (const c in cases) {
    if (v > AX.BIKES[bike].dragTop * 0.9) continue;
    const o = run(eng, bike, { assist: 'pro', v0: v, T: 5,
      script: (t) => ({ analog: false, steerAnalog: false, leanAssist: true, autoHang: true, throttle: t < 1 ? 1 : 0, brake: t >= 1 ? 1 : 0, bodyY: t < 1 ? 1 : -1, steer: cases[c](t) }) });
    const af = o.tr.filter((e) => e.t >= 1 && e.v > 4), a = af[0], b = af[af.length - 1];
    out[c + v] = { decel: a && b && b.t > a.t ? r((a.v - b.v) / (b.t - a.t), 1) : null, slide: r(max(af, (e) => Math.abs(e.sa)) * DEG, 0), lean: r(max(af, (e) => Math.abs(e.lean)) * DEG, 0),
      lift: r(-min(af, (e) => e.pitch) * DEG, 0), crash: o.crash };
  }
  return out;
};

/* the same ride on the keyboard: the AI decides, but its hands are keys - steering left / right, throttle and brake on / off -
   with the steering assist on and no riding aids ('pro'), the way the game is played on a keyboard */
M.keysLap = (eng, bike, trackId) => {
  const E = L.ENGINES[eng], trk = L.track(trackId || 'pass'), b = E.make(bike, trk, 'pro'); b.placeOnGrid(0);
  const ai = new AX.AIRider(b, trk, 0.9, 5); ai.react = 0;
  const keys = { steer: 0, throttle: 0, brake: 0, rearBrake: 0, bodyX: 0, bodyY: 0, analog: false, steerAnalog: false, leanAssist: true, autoHang: true };
  let tEnd = null, crashes = 0, vmax = 0, was = false, duty = 0, dir = 0; const types = {}; b.onLap = (bb, lap, time) => { if (lap >= 1 && tEnd == null) tEnd = time; };
  for (let i = 0; i < 120 * 300 && tEnd == null; i++) {
    const a = ai.update(H, [b], i * H);
    // steering by tapping, as a player does: every 0.3 s a tap whose length goes with how much steering is wanted; a held key for a lot
    const ph = (i * H) % 0.3; if (ph < H) duty = Math.abs(a.steer) < 0.08 ? 0 : Math.min(1, 0.25 + Math.abs(a.steer) * 1.3), dir = Math.sign(a.steer);
    keys.steer = ph < duty * 0.3 ? dir : 0;
    // in a real corner the key is simply held towards it - the steering assist finds the lean
    const ahead = trk.lk[trk.wr(b.idx + Math.round(b.speed * 0.5 / trk.ds))], here = trk.lk[b.idx], kk = Math.abs(ahead) > Math.abs(here) ? ahead : here;
    if (Math.abs(kk) * b.speed * b.speed / 9.81 > 0.15 && !(Math.abs(a.steer) > 0.3 && Math.sign(a.steer) !== Math.sign(kk))) keys.steer = Math.sign(kk);
    keys.throttle = a.throttle > 0.35 ? 1 : 0; keys.brake = a.brake > 0.25 ? 1 : 0;
    keys.bodyY = keys.brake ? 0 : 1;                                // weight forward on the throttle, like the recorded runs
    b.step(H, keys); vmax = Math.max(vmax, b.speed);
    if (b.crashed && !was) { crashes++; types[b.crashType] = (types[b.crashType] || 0) + 1; } was = b.crashed;
    if (trk.open && b.sPrev >= trk.finishS) tEnd = b.time;
  }
  return { time: r(tEnd, 1), vmax: r(vmax, 1), crashes, types: Object.keys(types).map((k) => k + ' ' + types[k]).join(', ') };
};

module.exports = { M, BIKES };
