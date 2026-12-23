/**
 * @fileoverview Checks that the tyre marks lie on the asphalt you see, never
 * in it (on Il Tuffo they were once drawn as dashes).
 *
 * A tyre mark (js/fx.js SkidMarks, fed from js/game.js) is laid at
 * roadY + 0.031 at each of its points, a quad every 0.22-6 m; the road ribbon
 * (js/passstyle.js, psRoad) is drawn at the cross-sections' py + 0.02.
 * Between two cross-sections roadY interpolates the way the physics rides;
 * the ribbon's triangles are flat. Where they part by more than the 1.1 cm
 * the mark has, the asphalt covers the mark.
 *
 * This builds each world headless (tools/circuit/world.js) and walks the
 * asphalt every 0.1 m along and every 0.5 m across: at each point a mark's
 * vertex (roadY + 0.031) and the middle of a 0.5 m mark segment along the
 * road (its two ends' mean) against the ribbon's triangle under it.
 * Fails if a vertex lies less than MIN over the drawn asphalt on a circuit
 * (the ribbon is cut in strips there, so it keeps nearly all of its 1.1 cm),
 * or if a vertex or a segment lies under it anywhere (MIN_ALL). The pass's
 * ribbon is one quad from barrier to barrier: its lowest vertex keeps 0.9 mm,
 * in its hairpins. A 0.5 m segment over the Motard's jump lip, a kink from
 * 12.8 % to 1 % in one metre, sags to the asphalt there: 0.0 cm.
 *
 *     node tools/circuit/marks.check.js [id ...]
 *
 * Default ids: capovento mesaroja downs waldring waldmoto pass. One world per
 * process (world.js keeps one THREE per root), so it runs itself once per
 * track (--one id).
 */
'use strict';
const path = require('path');
const {execFileSync} = require('child_process');
// [m] On a circuit a mark's vertex at least 6 mm over the asphalt you see
// (its design height: 1.1 cm).
const MIN = 0.006;
// [m] And nowhere under it (half a millimetre: rounding).
const MIN_ALL = -0.0005;
const MARK = 0.031;  // js/game.js mY: roadY + 0.031
// [m] A mark segment's length (the quads are 0.22 m and longer; at 30 m/s
// and 120 Hz about 0.25 m).
const SEG = 0.5;

// Measures one track's lowest mark vertex and segment over the ribbon.
function one(id) {
  const W = require('./world.js')(path.join(__dirname, '../..'));
  const w = W.build(id, 'violet', 'high');
  const t = w.track;
  const road = w.scene.getObjectByName('psRoad');
  if (!road) return {id, err: 'no psRoad'};
  const g = road.geometry;
  const P = g.attributes.position.array;
  const I = g.index.array;
  // Vertices per cross-section, triangles per quad.
  const cols = g.userData.cols || (t.real ? 4 : 2);
  const TQ = 2 * (cols - 1);
  const quads = I.length / 3 / TQ;
  // The drawn ribbon's height under (x, z): the triangle of the quads round
  // sample i that holds it (null: off the ribbon).
  const ribbonY = (x, z, i) => {
    for (let q = i - 2; q <= i + 2; q++) {
      const qq = t.open ? q : ((q % quads) + quads) % quads;
      if (qq < 0 || qq >= quads) continue;
      for (let k = 0; k < TQ; k++) {
        const o = (qq * TQ + k) * 3;
        const a = I[o] * 3;
        const b = I[o + 1] * 3;
        const c = I[o + 2] * 3;
        const d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) +
            (P[c] - P[b]) * (P[a + 2] - P[c + 2]);
        if (Math.abs(d) < 1e-12) continue;
        const l1 = ((P[b + 2] - P[c + 2]) * (x - P[c]) +
                    (P[c] - P[b]) * (z - P[c + 2])) /
            d;
        const l2 = ((P[c + 2] - P[a + 2]) * (x - P[c]) +
                    (P[a] - P[c]) * (z - P[c + 2])) /
            d;
        const l3 = 1 - l1 - l2;
        if (l1 >= -1e-7 && l2 >= -1e-7 && l3 >= -1e-7) {
          return l1 * P[a + 1] + l2 * P[b + 1] + l3 * P[c + 1];
        }
      }
    }
    return null;
  };
  const L = (t.open ? t.n - 1 : t.n) * t.ds;
  const at = (s, lat) => {
    const i = Math.floor(s / t.ds);
    const f = s / t.ds - i;
    const j = t.open ? Math.min(i + 1, t.n - 1) : (i + 1) % t.n;
    return {
      i,
      x: t.px[i] + (t.px[j] - t.px[i]) * f + t.nx[i] * lat,
      z: t.pz[i] + (t.pz[j] - t.pz[i]) * f + t.nz[i] * lat,
    };
  };
  const loop = !t.open && !t.real;
  const lim = {vertex: loop ? MIN : MIN_ALL, segment: MIN_ALL};
  const R = {vertex: {min: 1e9, at: null}, segment: {min: 1e9, at: null}};
  let n = 0;
  let under = 0;
  const take = (gap, s, lat, kind) => {
    n++;
    if (gap < lim[kind]) under++;
    const r = R[kind];
    if (gap < r.min) {
      r.min = gap;
      r.at = '@' + s.toFixed(1) + '/' + lat.toFixed(1);
    }
  };
  for (let s = 1; s < L - 1 - SEG; s += 0.1) {
    for (let lat = -(t.hw - 0.5); lat <= t.hw - 0.5 + 1e-9; lat += 0.5) {
      const A = at(s, lat);
      const B = at(s + SEG, lat);
      const M = at(s + SEG / 2, lat);
      const ya = t.roadY(A.x, A.z, A.i) + MARK;
      const yb = t.roadY(B.x, B.z, B.i) + MARK;
      const ra = ribbonY(A.x, A.z, A.i);
      const rm = ribbonY((A.x + B.x) / 2, (A.z + B.z) / 2, M.i);
      if (ra != null) take(ya - ra, s, lat, 'vertex');
      if (rm != null) take((ya + yb) / 2 - rm, s + SEG / 2, lat, 'segment');
    }
  }
  return {
    id,
    cols,
    n,
    under,
    lim,
    vertex: (R.vertex.min * 100).toFixed(2) + ' cm ' + R.vertex.at,
    segment: (R.segment.min * 100).toFixed(2) + ' cm ' + R.segment.at,
  };
}

if (process.argv[2] === '--one') {
  console.log(JSON.stringify(one(process.argv[3])));
  process.exit(0);
}
const ids = process.argv.slice(2).length ?
    process.argv.slice(2) :
    ['capovento', 'mesaroja', 'downs', 'waldring', 'waldmoto', 'pass'];
let bad = 0;
for (const id of ids) {
  const r = JSON.parse(execFileSync(
                           process.execPath, [__filename, '--one', id],
                           {encoding: 'utf8', maxBuffer: 1 << 24})
                           .trim()
                           .split('\n')
                           .pop());
  const ok = !r.err && r.under === 0;
  if (!ok) bad++;
  console.log(
      (ok ? 'ok   ' : 'FAIL ') + id +
      (r.err ? ' ' + r.err :
               ': lowest mark over the drawn asphalt (s/lateral) - vertex ' +
               r.vertex + ' (min ' + (r.lim.vertex * 100).toFixed(2) +
               '), 0.5 m segment ' + r.segment + ' (min ' +
               (r.lim.segment * 100).toFixed(2) + '); ' + r.under + ' of ' +
               r.n + ' below; ribbon ' + r.cols + ' vertices across'));
}
console.log(bad ? bad + ' track(s) with tyre marks in the asphalt' : 'all ok');
process.exit(bad ? 1 : 0);
