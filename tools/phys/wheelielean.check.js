/* Leaned over in a wheelie (Benedikt 2026-12-05: "Aktuell kann man im Wheelie sehr viel Schräglage haben ... auch bei hohen
   Geschwindigkeiten ... Wir müssen einstellen, dass man, wenn man so was macht, auch stürzt ... abhängig von der Geschwindigkeit").
   With the front up the rear alone has to carry the lean (WL_*, js/physics.js): a little lean is fine, a lot goes down - and the faster,
   the less it takes. Before: at 25 deg of wheelie a bike leaned to its full lean at 50, 100 and 150 km/h and rode on.
   A rider holds a wheelie on the throttle (as tools/phys/padwheelie.check.js), then leans by the stick; judged over the 2 s after he leans
   in (WIN - held on, a wheelie keeps accelerating, 50 km/h becomes well over 100 in a few seconds, and the lean it takes shrinks with it):
     a small lean (10 deg from 50 km/h, 6 from 100) rides on;  leaned to 35 deg it slips and goes down (a lowside), sooner from 100 than from 50;
     the same lean, but on the slip he shuts the throttle and the front comes down: saved.
   And on two wheels nothing changes: the same leans with the front down ride on. Every bike, Sport and Pro.
     node tools/phys/wheelielean.check.js */
'use strict';
const assert = require('assert');
const L = require('./lib.js'), DEG = L.DEG, AX = L.AX;
const BIKES = ['corsa', 'strada', 'saetta', 'duetto', 'supermoto', 'rally', 'fumo', 'terra', 'tempesta'];
const WIN = 2;      // [s] after leaning in
const pBalOf = (b) => Math.atan2(AX.BIKES[b].cgB, AX.BIKES[b].cgH) * DEG;

/* the rider: full throttle until the front is up, then he holds it at `hold` deg on the throttle (and the rear brake past it); once it is
   up (t0) he leans to `lean` deg by the stick. save: on the slip (the rear lets go) he shuts the throttle. wheelie false: he only leans */
function rider(b, lean, o) {
  const hold = Math.min(o.hold, pBalOf(b) - 12); let up = !o.wheelie, t0 = o.wheelie ? null : 0.3, shut = false;
  return (t, bk) => {
    const p = bk.pitch * DEG, pv = bk.pitchVel * DEG;
    if (o.wheelie && !up && p > hold - 5) { up = true; t0 = t; }
    if (o.save && bk.rutT > 0) shut = true;
    const thr = shut ? 0 : !o.wheelie ? 0.45 : up ? 0.45 + 0.03 * (hold - p) - 0.012 * pv : 1;
    const steer = t0 != null && t > t0 + 0.2 ? lean / AX.BIKES[b].maxLean : 0;
    return { throttle: Math.max(0, Math.min(1, thr)), rearBrake: o.wheelie && !shut ? Math.max(0, Math.min(1, (p - hold - 6) / 10)) : 0, steer };
  };
}
function ride(b, as, v0, lean, o) {
  const r = L.run('alt', b, { v0, T: 6, assist: as, script: rider(b, lean, o) });
  const up = r.tr.filter((e) => e.pitch * DEG > 12), cr = r.crash, s0 = r.tr.find((e) => Math.abs(e.steer) > 0.02);
  const end = s0 ? r.tr.find((e) => e.t >= s0.t + WIN) || r.tr[r.tr.length - 1] : null, after = cr && s0 ? +(cr.t - s0.t).toFixed(2) : null;
  return { crash: cr && (after == null || after <= WIN) ? cr.type : null, after, kmh: s0 ? [Math.round(s0.v * 3.6), Math.round(end.v * 3.6)] : null, upS: +(up.length * L.H).toFixed(2), lean: +(Math.max(...r.tr.map((e) => Math.abs(e.lean))) * DEG).toFixed(0) };
}
const res = {}; let n = 0;
for (const b of BIKES) for (const as of ['sport', 'pro']) for (const [kmh, small] of [[50, 10], [100, 6]]) {
  const v0 = kmh / 3.6, k = b + ' ' + as + ' ' + kmh, o = { wheelie: true, hold: 25 };
  const r = res[k] = { small: ride(b, as, v0, small, o), big: ride(b, as, v0, 35, o), saved: ride(b, as, v0, 35, Object.assign({ save: true }, o)), flat: ride(b, as, v0, 35, { wheelie: false }) };
  if (r.big.upS < 1) { delete res[k]; continue; }      // (this bike does not get its front up at this speed on the throttle: nothing to lean in)
  n++;
  assert(!r.small.crash, k + ': a small lean in the wheelie rides on ' + JSON.stringify(r.small));
  assert(r.big.crash === 'lowside', k + ': leaned to 35 deg in the wheelie it goes down ' + JSON.stringify(r.big));
  assert(!r.saved.crash, k + ': ... unless the throttle is shut on the slip and the front comes down ' + JSON.stringify(r.saved));
  assert(!r.flat.crash, k + ': the same lean with the front down rides on ' + JSON.stringify(r.flat));
}
// faster, sooner: leaned to 35 deg, the time from leaning in (the stick) to the fall is shorter at 100 km/h than at 50
for (const b of BIKES) for (const as of ['sport', 'pro']) {
  const a = res[b + ' ' + as + ' 50'], c = res[b + ' ' + as + ' 100'];
  if (a && c) assert(c.big.after < a.big.after, b + ' ' + as + ': at 100 km/h it goes down sooner than at 50 (' + c.big.after + ' / ' + a.big.after + ' s after leaning in)');
}
assert(n >= 20, 'too few cases with the front up: ' + n);
console.log(JSON.stringify(res));
console.log('wheelie lean checks passed (' + n + ' cases)');
