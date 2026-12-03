/* APEX — input shaping: what the keys, the mouse or the pad ask for becomes the rider's wish (steer, throttle, brakes).
   Moved out of physics.js unchanged, so the physics itself no longer knows about input devices.
   shape() writes steer, throttle, brake and rearBrake on the bike it is given. */
(function (root) {
  'use strict';
  const AX = root.AX;
  const { clamp, lerp, damp, smoothstep, approach, G } = AX;
  const DEG = Math.PI / 180;

  // the lean the road ahead needs, as a steer fraction (signed: + = the way steer +1 leans); the steer assist's measure
  function roadNeed(bk, v) {
    const t = bk.track, ds = t.ds;
    // pure pursuit: the curvature that carries the bike from where it is, the way it points, onto the road ahead
    // (keeping roughly its line across the road) - this also corrects when the bike is running wide
    const L = clamp(v * 0.75, 9, 42), it = t.wr(bk.idx + Math.round(L / ds));
    const dT = bk.d * 0.6, tx = t.px[it] + t.nx[it] * dT, tz = t.pz[it] + t.nz[it] * dT;
    const dx = tx - bk.x, dz = tz - bk.z, dist = Math.max(4, Math.hypot(dx, dz));
    const al = AX.wrapAngle(Math.atan2(dz, dx) - bk.yaw);
    let k = 2 * Math.sin(al) / dist;
    // and the tightest bit of road coming up, so the lean is there in time for the bend: 60 % of the way toward it, once,
    // whichever way the bike points. (It was applied at every step of the scan - ~100 % - and only while the line's correction
    // turned the same way: leaned a little past the bend the bike points inside, the correction crosses zero and the need fell
    // from the whole bend to nothing in one step, the bike stood up, ran wide and was laid down again - a lean swing of 20 - 30 deg
    // every second in a fast bend with the stick held, Benedikt 2026-12-03: "richtet sich die ganze Zeit auf und legt sich dann
    // wieder hin". Now the need moves smoothly and the correction can ease the bike back onto its line.)
    const a = Math.round(Math.max(2, v * 0.15) / ds), b = Math.round(clamp(v * 0.5, 6, 30) / ds);
    let kT = 0;
    for (let j = a; j < b; j += 2) {
      const i0 = t.wr(bk.idx + j), i1 = t.wr(bk.idx + j + 4);
      const kr = AX.wrapAngle(t.yaw[i1] - t.yaw[i0]) / (4 * ds);
      if (Math.abs(kr) > Math.abs(kT)) kT = kr;
    }
    const sT = Math.sign(kT);
    if (sT * kT > sT * k) k = lerp(k, kT, 0.6);
    const lm = (bk.spec.maxLean + (bk.assist.leanX || 0)) * DEG;
    return Math.atan(v * v * k / G) / lm;                    // steer fraction that makes that turn
  }

  // keyboard lean assist: holding a key asks for "turn this way"; the bike leans as far as the road ahead needs
  // (plus a little), and holding on longer adds more on top. Against the bend, or on a straight, it eases in.
  function leanAssist(bk, tgt, v, holdT) {
    const need = roadNeed(bk, v);
    const extra = 0.75 * Math.max(0, holdT - 0.45);
    const slideCut = bk.slideHold ? 1 - 0.2 * smoothstep(0.1, 0.35, Math.abs(bk.slipAngle)) : 1;
    if (Math.sign(need) === Math.sign(tgt) && Math.abs(need) > 0.06) return slideCut * Math.sign(tgt) * Math.min(1, Math.abs(need) * 1.1 + 0.06 + extra);
    return slideCut * Math.sign(tgt) * Math.min(1, 0.35 + 0.9 * holdT);
  }

  // the steering stick's curve (game.js: steer = travel ^ PAD_EXPO, the travel past its dead zone): the first half of the travel
  // holds a light or medium lean finely; full stick is still full lean (it was ^1.5: small thumb moves were big lean changes)
  const PAD_EXPO = 1.8;
  // pad steer assist (Benedikt 2026-12-02): the stick still sets the lean, but pushed into a bend the bike leans at least as far as
  // the road ahead needs (plus a little) - that floor grows in step with the stick's travel (u) up to PAD_FLOOR_AT of it, so the
  // lean follows the thumb evenly; past that, more stick leans further, up to full lean. Against the bend, on a straight or
  // released: the stick alone. (It was eased in over the first quarter: from 25 to 35 % of the stick the lean jumped by 20 deg in
  // a fast bend - Benedikt 2026-12-03: "sehr schwer mit dem Stick den Winkel nicht immer 0 oder max zu haben")
  const PAD_FLOOR_AT = 0.6;
  function padAssist(bk, st, v) {
    const a = Math.abs(st); if (a < 0.02) return st;
    const need = roadNeed(bk, v);
    if (Math.sign(need) !== Math.sign(st) || Math.abs(need) <= 0.06) return st;
    const u = Math.pow(a, 1 / PAD_EXPO), fmax = Math.min(1, Math.abs(need) * 1.1 + 0.06), floor = fmax * Math.min(1, u / PAD_FLOOR_AT);
    return Math.sign(st) * Math.max(a, floor + (1 - fmax) * smoothstep(PAD_FLOOR_AT, 1, u));
  }

  function shape(bk, inp, dt) {
    const as = bk.assist;
    const stA = inp.steerAnalog || inp.analog;
    if (stA) bk.steer = damp(bk.steer, inp.leanAssist ? padAssist(bk, inp.steer, Math.max(0, bk.vx * Math.cos(bk.yaw) + bk.vz * Math.sin(bk.yaw))) : inp.steer, 18, dt);
    if (inp.analog) {
      bk.throttle = damp(bk.throttle, inp.throttle, 22, dt);
      bk.brake = damp(bk.brake, inp.brake, 26, dt);
    } else {
      if (!stA) {
        // keys: the bars come in at a steady rate; let go and they ease back - slower at speed, so tapping the key
        // holds a medium lean instead of flicking between full lean and upright. The other key pulls back quickly.
        const sv = bk.speed, tgt = inp.steer;
        const up = lerp(3.6, 2.4, smoothstep(20, 65, sv));
        const rel = lerp(5.0, 2.2, smoothstep(12, 45, sv));
        // how long the key has been held in this direction
        bk.kbHoldT = tgt !== 0 && Math.sign(tgt) === Math.sign(bk.kbDir || 0) ? (bk.kbHoldT || 0) + dt : 0; bk.kbDir = tgt;
        let aim = tgt;
        if (inp.leanAssist && tgt !== 0) aim = leanAssist(bk, tgt, Math.max(0, bk.vx * Math.cos(bk.yaw) + bk.vz * Math.sin(bk.yaw)), bk.kbHoldT);
        const rate = bk.steer !== 0 && tgt !== 0 && Math.sign(tgt) !== Math.sign(bk.steer) ? 6.0 : tgt === 0 ? rel : up;
        bk.steer = approach(bk.steer, aim, rate, rate, dt);
      }
      // keys are on/off: roll the throttle on and off at a rate that suits the assist level
      bk.throttle = approach(bk.throttle, inp.throttle, as.thrUp || 5.5, as.thrDn || 11, dt);
      bk.brake = approach(bk.brake, inp.brake, as.stop < 0 ? 4.5 : 7.5, 13, dt);
    }
    bk.rearBrake = approach(bk.rearBrake, clamp(inp.rearBrake || 0, 0, 1), 6, 12, dt);
  }

  AX.Input = { shape, leanAssist, padAssist, roadNeed, PAD_EXPO };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
