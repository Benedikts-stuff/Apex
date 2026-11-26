/* APEX circuit check: the AI rides a clean lap of a circuit on every bike (M.aiLap, tools/phys/manoeuvres.js: pace 0.97, from the grid).
     node tools/circuit/ai.check.js <id> [--wet]      --wet: a wet road (AX.gripOf('wet'), set as the game sets it, before the AI plans)
   Per bike: the lap time, the crashes, how long the front wheel is off the road (b.airF) over each crest (def.rough.swells, from 50 m
   before its top to 80 m after it) and the longest stretch with both wheels off anywhere on the lap. Then PAR suggestions: the AI's lap
   rounded up to 0.5 s. Exit 1 when a bike crashes or does not finish the lap. */
'use strict';
const L = require('../phys/lib.js');
const { M } = require('../phys/manoeuvres.js');
const { AX, H } = L;

const id = process.argv[2], wet = process.argv.includes('--wet');
if (!id || !AX.TRACKS[id]) { console.log('usage: node tools/circuit/ai.check.js <id> [--wet]' + (id ? ' (no such track: ' + id + ')' : '')); process.exit(2); }
const t = L.track(id), def = t.def, sc = def.elev ? t.length / (def.elevLen || 2983) : 1;
const crests = ((def.rough && def.rough.swells) || []).map((e) => e[0] * sc);
const inWin = (s, c) => { let d = s - c; if (d > t.length / 2) d -= t.length; if (d < -t.length / 2) d += t.length; return d >= -50 && d <= 80; };

let bad = 0; const par = {};
console.log('circuit ' + id + ', ' + (wet ? 'wet' : 'dry') + ', AI pace 0.97');
for (const bike of AX.BIKE_ORDER) {
  const front = crests.map(() => 0); let both = 0, bothMax = 0;
  const r = M.aiLap('alt', bike, id, { weather: wet ? 'wet' : undefined, onStep: (b) => {
    const s = b.idx * t.ds;
    crests.forEach((c, k) => { if (b.airF && inWin(s, c)) front[k] += H; });
    both = b.airF && b.airR ? both + H : 0; bothMax = Math.max(bothMax, both);
  } });
  const fail = r.crashes > 0 || r.time == null;
  if (fail) bad++; else par[bike] = Math.ceil(r.time * 2) / 2;
  console.log((fail ? 'FAIL ' : 'ok   ') + bike.padEnd(10) + ' lap ' + (r.time == null ? 'none' : r.time.toFixed(2) + ' s') + '  crashes ' + r.crashes + '  vmax ' + r.vmax + ' m/s' +
    crests.map((c, k) => '  front off at ' + Math.round(c) + ' m ' + front[k].toFixed(3) + ' s').join('') + '  both off max ' + bothMax.toFixed(3) + ' s');
}
console.log('PAR suggestion (' + (wet ? 'wet' : 'dry') + '): ' + JSON.stringify(par).replace(/"/g, '').replace(/:/g, ': ').replace(/,/g, ', '));
console.log(bad ? 'ai ' + id + ': ' + bad + ' bike(s) FAILED' : 'ai ' + id + ': all bikes clean');
process.exit(bad ? 1 : 0);
