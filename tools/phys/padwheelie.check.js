/* Wheelies take skill (Benedikt, 2026-11-29): on the pad, from a standstill, the front must climb slowly enough to ride it on the
   trigger, a little past the tipping point a rider can still save it (throttle shut, rear brake), and overdoing it still loops the bike.
   Before: past 20 degrees the front reached each bike's tipping point (pBal = atan2(cgB, cgH)) in about 0.2 s and looped 0.1 s later -
   too fast for anyone. A wheelie catch that never let it go over (3888a9d) was the wrong answer: no skill.
     node tools/phys/padwheelie.check.js */
'use strict';
const assert = require('assert');
const L = require('./lib.js'), DEG = L.DEG, AX = L.AX;
const BIKES = ['corsa', 'strada', 'saetta', 'duetto', 'supermoto', 'rally', 'fumo'];
const REACT = 0.3;      // a rider's reaction time [s]
const pBalOf = (b) => Math.atan2(AX.BIKES[b].cgB, AX.BIKES[b].cgH) * DEG;
const tAt = (o, deg) => { const e = o.tr.find((x) => x.pitch * DEG > deg); return e ? e.t : null; };
const peak = (o) => Math.max(...o.tr.map((e) => e.pitch * DEG));

/* a skilled rider on the pad: what he sees is REACT old; full trigger until the front is up, then he rides it on the trigger (by the
   angle and how fast it moves) a few degrees under the tipping point, and touches the rear brake if he sees it past the tipping point */
function skilled(bal) {
  const hist = []; let up = false;
  return (t, b) => {
    hist.push([t, b.pitch * DEG, b.pitchVel * DEG]); const s = hist.find((h) => h[0] >= t - REACT) || hist[0];
    if (s[1] > 5) up = true;
    const thr = up ? 0.45 + 0.03 * (bal - 8 - s[1]) - 0.006 * s[2] : 1;
    return { throttle: Math.max(0, Math.min(1, thr)), rearBrake: s[1] > bal - 2 ? 1 : 0 };
  };
}
/* overdone: full trigger until the front is pBal + 4 degrees up, then, REACT later, throttle shut and the rear brake on */
function rescue(bal) {
  let seen = null;
  return (t, b) => { if (seen == null && b.pitch * DEG > bal + 4) seen = t; const act = seen != null && t >= seen + REACT; return { throttle: act ? 0 : 1, rearBrake: act ? 1 : 0 }; };
}
const KEYS = { analog: false, steerAnalog: false, leanAssist: true, autoHang: true };

const res = {};
for (const b of BIKES) {
  const bal = pBalOf(b), r = res[b] = { pBal: +bal.toFixed(1) };
  const full = L.run('alt', b, { T: 6, assist: 'sport', script: () => ({ throttle: 1 }) });
  r.fullCrash = full.crash ? full.crash.type : null;
  r.rise = tAt(full, bal) != null && tAt(full, 20) != null ? +(tAt(full, bal) - tAt(full, 20)).toFixed(2) : null;
  const sk = L.run('alt', b, { T: 8, assist: 'sport', script: skilled(bal) });
  r.skilled = { crash: sk.crash ? sk.crash.type : null, wheelieS: +(sk.tr.filter((e) => e.pitch * DEG > 10).length * L.H).toFixed(1), peak: +peak(sk).toFixed(0) };
  const rs = L.run('alt', b, { T: 6, assist: 'sport', script: rescue(bal) });
  r.rescue = { crash: rs.crash ? rs.crash.type : null, peak: +peak(rs).toFixed(0), down: rs.tr[rs.tr.length - 1].pitch * DEG < 2 };
  r.keys = [0, -1].map((by) => { const o = L.run('alt', b, { T: 6, assist: 'sport', script: () => Object.assign({ throttle: 1, bodyY: by }, KEYS) }); return o.crash ? o.crash.type : null; });
}
console.log(JSON.stringify(res));
for (const b of BIKES) {
  const r = res[b];
  assert.strictEqual(r.fullCrash, 'loop', b + ': the trigger held wide open still loops it');
  assert(r.rise >= 0.6, b + ': from 20 degrees to the tipping point on the full trigger takes at least 0.6 s (' + r.rise + ')');
  assert(!r.skilled.crash && r.skilled.wheelieS >= 4, b + ': a skilled rider, ' + REACT + ' s late, rides a wheelie for 4 s without going over (' + JSON.stringify(r.skilled) + ')');
  assert(!r.rescue.crash && r.rescue.down, b + ': past the tipping point, throttle shut and rear brake ' + REACT + ' s later bring it back (' + JSON.stringify(r.rescue) + ')');
  assert.deepStrictEqual(r.keys, [null, null], b + ': on the keys W held does not loop it (the instinct), neutral and sitting back');
}
console.log('pad wheelie checks passed');
