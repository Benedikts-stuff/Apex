/* Balancing a wheelie past the tipping point on the rear brake (Benedikt, 2026-12-02: "zur maximalen Neigung beim Wheelie bevor man
   stürzt noch 10 % mehr hinzu, so dass man auch hinter dem Kipppunkt mit Bremse balancieren kann"). LOOP_PITCH (js/physics.js) went
   from 1.37 (78.5 deg) to 1.507 (86.3 deg): a wheelie held far past the balance point (pBal = atan2(cgB, cgH), 41 - 49 deg) at a
   height between the two, still creeping up, throttle shut and the rear brake on, comes back down without a crash; the same with
   no brake still goes over, and at LOOP_PITCH at the latest. Every bike, raw (sport) and off.
   At 1.37 the first part fails by construction: the bike starts above the old limit.
     node tools/phys/wheeliebrake.check.js */
'use strict';
const assert = require('assert');
const L = require('./lib.js'), DEG = L.DEG, AX = L.AX;
const BIKES = ['corsa', 'strada', 'saetta', 'duetto', 'supermoto', 'rally', 'fumo', 'terra', 'tempesta'];
const OLD = 1.37, NEW = 1.507;
const START = [1.39, 1.43, 1.47];      // rad (79.6, 81.9, 84.2 deg): between the old limit and the new
const CREEP = 8 / DEG;                  // still going up at 8 deg/s as the brake comes in
const pBalOf = (b) => Math.atan2(AX.BIKES[b].cgB, AX.BIKES[b].cgH);

const at = (p0, inp) => (t, b) => { if (t === 0) { b.pitch = p0; b.pitchVel = CREEP; } return Object.assign({ throttle: 0 }, inp); };
const res = {}; let bad = 0;
for (const b of BIKES) for (const as of ['sport', 'off']) for (const p0 of START) {
  const k = b + ' ' + as + ' ' + (p0 * DEG).toFixed(1) + ' deg';
  const br = L.run('alt', b, { v0: 15, T: 4, assist: as, script: at(p0, { rearBrake: 1 }) });
  const nb = L.run('alt', b, { v0: 15, T: 4, assist: as, script: at(p0, {}) });
  const before = (o) => Math.max(...o.tr.slice(0, o.crash ? -1 : undefined).map((e) => e.pitch));      // (the highest it was while still riding)
  const land = br.tr.find((e) => e.t > 0 && e.pitch <= 0);
  const r = res[k] = {
    pBal: +(pBalOf(b) * DEG).toFixed(1),
    brake: { crash: br.crash ? br.crash.type : null, peak: +(before(br) * DEG).toFixed(1), land: land ? +land.t.toFixed(2) : null },
    none: { crash: nb.crash ? nb.crash.type + '@' + nb.crash.t : null, peak: +(before(nb) * DEG).toFixed(1) },
  };
  const okB = !r.brake.crash && r.brake.land != null && r.brake.peak < NEW * DEG;
  const okN = !!nb.crash && nb.crash.type === 'loop' && before(nb) <= NEW + 1e-9;
  if (!okB || !okN) { bad++; console.log('FAIL ' + k + ' ' + JSON.stringify(r)); }
}
console.log(JSON.stringify(res));
for (const [k, r] of Object.entries(res)) {
  assert(!r.brake.crash && r.brake.land != null && r.brake.peak < NEW * DEG, k + ': past the tipping point (' + r.pBal + ' deg), throttle shut and the rear brake on, it comes back down without a crash (' + JSON.stringify(r.brake) + ')');
  assert(r.none.crash && r.none.crash.startsWith('loop') && r.none.peak <= NEW * DEG + 1e-6, k + ': ... with no brake it still loops, at ' + (NEW * DEG).toFixed(1) + ' deg at the latest (' + JSON.stringify(r.none) + ')');
}
assert(Math.abs(OLD * 1.1 - NEW) < 0.001, 'the new limit is the old one +10 %');
console.log('wheelie brake checks passed (' + Object.keys(res).length + ' cases)');
