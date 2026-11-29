/* Wheelies from a standstill on the pad (analog trigger), no wheelie control (Sport): Benedikt flew off the back far too early.
   The front climbs past 20 degrees at about two radians a second; a rider who sees it and eases the trigger a quarter of a second
   later is already past the tipping point. The keys have the rider's instinct (physics.js, kbInstinct); the pad must get a catch too,
   near each bike's own tipping point - below it the trigger still sets the height.
     node tools/phys/padwheelie.check.js */
'use strict';
const assert = require('assert');
const L = require('./lib.js'), DEG = L.DEG;
const BIKES = ['corsa', 'strada', 'saetta', 'duetto', 'supermoto', 'rally', 'fumo'];

/* a rider on the pad: trigger in, stick back or not; he eases the trigger by what he saw 0.25 s ago, aiming at `aim` degrees */
function rider(aim, back) {
  const hist = [];
  return (t, b) => {
    hist.push([t, b.pitch]); const seen = hist.find((h) => h[0] >= t - 0.25) || hist[0];
    return { throttle: Math.max(0, Math.min(1, 0.55 + (aim - seen[1] * DEG) * 0.03)), bodyY: back ? -1 : 0 };
  };
}
const res = {};
for (const b of BIKES) {
  const r = res[b] = {};
  for (const back of [0, 1]) {
    const k = back ? 'back' : 'neutral';
    const full = L.run('alt', b, { T: 6, assist: 'sport', script: () => ({ throttle: 1, bodyY: back ? -1 : 0 }) });
    const aim = L.run('alt', b, { T: 6, assist: 'sport', script: rider(30, back) });
    const pk = (o) => +Math.max(...o.tr.map((e) => e.pitch * DEG)).toFixed(1);
    r[k] = { full: full.crash ? full.crash.type : pk(full), aim30: aim.crash ? aim.crash.type : pk(aim) };
  }
}
console.log(JSON.stringify(res));
for (const b of BIKES) for (const k of ['neutral', 'back']) {
  const r = res[b][k];
  assert(typeof r.full === 'number', b + ' ' + k + ': the trigger held in from a standstill does not loop the bike (' + r.full + ')');
  assert(typeof r.aim30 === 'number', b + ' ' + k + ': a rider aiming at 30 degrees, a quarter second late, keeps it (' + r.aim30 + ')');
  assert(r.aim30 < 45, b + ' ' + k + ': ... and holds it below 45 degrees (' + r.aim30 + ')');
}
// the pad still does real wheelies: sitting back on the full trigger the front comes up high
for (const b of BIKES) assert(res[b].back.full > 30, b + ': full trigger, sitting back, still lifts the front past 30 degrees (' + res[b].back.full + ')');
console.log('pad wheelie checks passed');
