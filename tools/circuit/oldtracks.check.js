/* APEX: proof that the old tracks did not change. Records, per track, the track print and a hash of the arrays that the circuits
   work touches (heights, kerbs, barriers, grip, barrier types; the apron where a def has one) and, for the three built tracks, of the
   ground beside the road. (Task 8b gave the Waldring its apron: its bar, g0, g1, barType and terrain were written anew then, with apronW;
   print, py, kerb and kerbWd stayed as they were.)
     node tools/circuit/oldtracks.check.js --write    store them as the reference (tools/circuit/ref/old_tracks.json), on untouched code
     node tools/circuit/oldtracks.check.js            compare against it; exit 1 and list every track and array that differs */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JS = path.resolve(__dirname, '../../js');
require(path.join(JS, 'core.js')); require(path.join(JS, 'track.js'));
require(path.resolve(__dirname, '../../tracks/roads.js'));      // the real roads add themselves to AX.TRACKS
require(path.join(JS, 'replay.js'));
const AX = globalThis.AX;
const REF = path.join(__dirname, 'ref', 'old_tracks.json');
const IDS = ['pass', 'waldring', 'waldmoto', 'kesselberg', 'oberjoch'];
const BUILT = ['pass', 'waldring', 'waldmoto'];

const hashArr = (a) => crypto.createHash('sha1').update(Buffer.from(Float64Array.from(a).buffer)).digest('hex').slice(0, 16);

function record(id) {
  const t = new AX.Track(id), o = { print: AX.trackPrint(t) };
  o.py = hashArr(t.py);
  for (const k of ['kerb', 'kerbWd', 'bar', 'g0', 'g1', 'barType']) for (let s = 0; s < 2; s++) o[k + s] = hashArr(t[k][s]);
  if (t.def.apron) for (let s = 0; s < 2; s++) o['apronW' + s] = hashArr(t.apronW[s]);      // (the Waldring's apron, Task 8b)
  if (BUILT.includes(id)) {      // the ground beside the road: every 8th point, at 3, 20 and 80 m beyond the road edge, both sides
    const v = [];
    for (let i = 0; i < t.n; i += 8) for (const e of [3, 20, 80]) for (const sg of [1, -1]) { const d = sg * (t.hw + e); v.push(t.terrainH(t.px[i] + t.nx[i] * d, t.pz[i] + t.nz[i] * d)); }
    o.terrain = hashArr(v);
  }
  return o;
}
const recordAll = () => { const r = {}; for (const id of IDS) r[id] = record(id); return r; };
// the lines for every track and array that differs (empty: identical)
function compare(ref, now) {
  const out = [];
  for (const id of IDS) {
    if (!ref[id] || !now[id]) { out.push(id + ': missing'); continue; }
    for (const k of new Set([...Object.keys(ref[id]), ...Object.keys(now[id])])) if (ref[id][k] !== now[id][k]) out.push(id + '.' + k + ': ' + ref[id][k] + ' -> ' + now[id][k]);
  }
  return out;
}
module.exports = { recordAll, compare, IDS };

if (require.main === module) {
  const now = recordAll();
  if (process.argv.includes('--write')) { fs.writeFileSync(REF, JSON.stringify(now, null, 1) + '\n'); console.log('written ' + path.relative(process.cwd(), REF)); }
  else {
    const diff = compare(JSON.parse(fs.readFileSync(REF, 'utf8')), now);
    if (diff.length) { console.log('old tracks DIFFER:\n  ' + diff.join('\n  ')); process.exit(1); }
    console.log('old tracks identical');
  }
}
