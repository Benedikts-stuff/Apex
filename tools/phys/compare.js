/* APEX physics tests: the new physics next to the old reference, value by value.   node tools/phys/compare.js [--bikes=corsa] [--only=...] */
'use strict';
const { M, BIKES } = require('./manoeuvres.js'); const L = require('./lib.js');
const args = process.argv.slice(2), opt = (k) => { const a = args.find((x) => x.startsWith('--' + k)); return a ? a.split('=')[1] : null; };
const ref = require('./ref_alt.json'), bikes = (opt('bikes') ? opt('bikes').split(',') : BIKES).filter((b) => L.AX.PHYS.BIKES[b]);
const only = opt('only') ? opt('only').split(',') : Object.keys(M);
const flat = (o, pre, out) => { for (const k in o) { const v = o[k]; if (v && typeof v === 'object' && !('type' in v)) flat(v, pre + k + '.', out); else out[pre + k] = v && v.type ? v.type + '@' + v.t : v; } return out; };
for (const id of only) for (const b of bikes) {
  const now = flat(id === 'aiLap' ? { kiefern: M.aiLap('neu', b, 'kiefern') } : id === 'keysLap' ? { pass: M.keysLap('neu', b, 'pass'), kiefern: M.keysLap('neu', b, 'kiefern') } : M[id]('neu', b), '', {}), old = flat(ref[id][b], '', {});
  console.log((id + ' ' + b).padEnd(20), Object.keys(now).map((k) => k + ' ' + old[k] + ' -> ' + now[k]).join('   '));
}
