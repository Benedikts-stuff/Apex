/* APEX: no gap under the road's edge on a circuit (Task 11b). The styled world (js/passstyle.js) built headless (tools/circuit/world.js),
   then for every row of the drawn road ribbon and halfway to the next, both sides, the ribbon against what is drawn beside and under it.
   The ribbons: the ridden circuit's (psRoad, every sample) and the partner circuit's where it is drawn (psRoadPartner: the Waldring's
   Motard loop where it leaves the Waldring, and the other way round).
     node tools/circuit/edge.check.js [id ...] [--root DIR]      (default: every circuit - capovento, mesaroja, waldring, waldmoto;
       --root: another checkout's world, as tools/circuit/world.js)
   For each track and ribbon:
     edge   from the ribbon's outer edge outwards (across the ribbon, every 2 cm out to 1 m) the top of what is drawn there - the fine
            ground (world.surf, which interpolates exactly like its triangles), any other mesh on the ground's material (the edge skirt)
            or the other circuit's road (for the partner's edges the ridden ribbon too) - never drops by more than DROP (3 cm) from one
            probe to the next, the first probe measured from the edge itself (a larger drop between two probes is looked at again every
            2 mm: a steep face, such as the skirt where it ducks under the partner's asphalt at a junction, is no step; a drop of more
            than DROP within 2 mm is). A ribbon edge standing over lower ground is such a drop:
            the slot under the asphalt you can look into from a low eye (Il Tuffo, the owner's final test). The ground may fall away
            (a slope), it may not step. A drop onto the partner's asphalt may be DROP_X (6 cm): where the partner leaves the ridden
            road it lies a centimetre under the ridden plane and eases back to its own height over 8 m (js/passstyle.js xY), the
            ridden ribbon 2 cm over that plane - a lip of asphalt over asphalt (3.2 cm, up to 4.9 cm on the Motard at s 1034-1038),
            no slot into the ground. 6 cm: that lip with a centimetre to spare; a drop onto the ground (the slot this check is for) is
            held to DROP wherever it is.
     under  under the ribbon (from 5 cm in from either edge, every 50 cm in between) the fine ground stays below it: it never pokes
            through the asphalt. Within the outer UNDER_RIM (30 cm: the edge's shoulder) it may stand UNDER_TOL (2 cm) over it - where
            a bank rises right at the edge (the Motard's left side at s 310-313, the barrier 8.2 m out) the 2 m ground triangles bring
            its grass a centimetre over the shoulder; nothing to see under there. For the partner the ridden ribbon over it counts, and
            its result is printed only ('info'): seen from the Waldring the same bank on the Motard's left at its s 309-313 stands up
            to 4.4 cm over that ribbon's shoulder, 100 m away behind the Waldring's barriers (it was so before Task 11b; ridden, the
            Motard's own world has it at 1.8 cm, within the tolerance).
   Prints the worst drop, the s ranges where it fails (per side; 0 = left, 1 = right) and exits 1 on a failure */
'use strict';
const argv = process.argv.slice(2), ri = argv.indexOf('--root'), root = ri >= 0 ? argv.splice(ri, 2)[1] : undefined;
const W = require('./world.js')(root);
const ids = argv.length ? argv : ['capovento', 'mesaroja', 'waldring', 'waldmoto'];
const DROP = 0.03, DROP_X = 0.06, STEP = 0.02, FINE = 0.002, OUT = 1.0, CELL = 1, UNDER_RIM = 0.3, UNDER_TOL = 0.02;
let bad = 0;
const ok = (c, name, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + name + ' ' + msg); if (!c) bad++; };
for (const id of ids) {
  if (new W.AX.Track(id).open) { console.log('skip ' + id + ' (not a circuit)'); continue; }
  const T0 = Date.now(), w = W.build(id, 'violet', 'high'), t = w.track;
  // every other mesh lying on the ground beside the road: the ground's material (not its fine grid - world.surf - nor the outer
  // ground under it) and the partner circuit's road. Their triangles in 1 m cells for the top-of-the-drawn-surface lookups
  const extra = [];
  w.scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && ((o.material === w.terrainMat && o.name !== 'psFine' && o.name !== 'psCoarse') || o.name === 'psRoadPartner' || o.name === 'psRoad')) extra.push(o); });
  const cells = new Map(), tri = [];
  for (const m of extra) {
    m.updateMatrixWorld(true); const p = m.geometry.attributes.position, ix = m.geometry.index, v = new W.THREE.Vector3(), nT = ix ? ix.count / 3 : p.count / 3, X = m.name === 'psRoadPartner' ? 'X' : m.name === 'psRoad' ? 'R' : 'G';
    const at = (k) => { v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld); return [v.x, v.y, v.z]; };
    for (let f = 0; f < nT; f++) {
      const a = at(ix ? ix.getX(f * 3) : f * 3), b = at(ix ? ix.getX(f * 3 + 1) : f * 3 + 1), c = at(ix ? ix.getX(f * 3 + 2) : f * 3 + 2), k = tri.length;
      tri.push([a, b, c, X]);
      for (let cx = Math.floor(Math.min(a[0], b[0], c[0]) / CELL); cx <= Math.floor(Math.max(a[0], b[0], c[0]) / CELL); cx++)
        for (let cz = Math.floor(Math.min(a[2], b[2], c[2]) / CELL); cz <= Math.floor(Math.max(a[2], b[2], c[2]) / CELL); cz++) {
          const key = cx + ',' + cz; let L = cells.get(key); if (!L) cells.set(key, L = []); L.push(k);
        }
    }
  }
  // the top of what is drawn at (x, z); x: it is the partner's road. withR: the ridden ribbon counts too (for the partner's edges)
  const TOP = { y: 0, x: false };
  const topR = (x, z) => {      // the ridden ribbon's height at (x, z), -1e9 where it is not drawn
    let y = -1e9; const L = cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (!L) return y;
    for (const k of L) {
      const [a, b, c, X] = tri[k]; if (X !== 'R') continue; const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, q = 1 - u - v;
      if (u >= -1e-4 && v >= -1e-4 && q >= -1e-4) y = Math.max(y, u * a[1] + v * b[1] + q * c[1]);
    }
    return y;
  };
  const top = (x, z, withR) => {
    TOP.y = w.surf(x, z).y; TOP.x = false; const L = cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (!L) return TOP;
    for (const k of L) {
      const [a, b, c, X] = tri[k]; if (X === 'R' && !withR) continue; const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, q = 1 - u - v;
      if (u >= -1e-4 && v >= -1e-4 && q >= -1e-4) { const y = u * a[1] + v * b[1] + q * c[1]; if (y > TOP.y) { TOP.y = y; TOP.x = X === 'X'; } }
    }
    return TOP;
  };
  // a ribbon: rows of C vertices (left edge ... right edge; C = g.userData.cols, the circuit's ribbon is cut in strips - Task 12 -, else 2);
  // row k joins row k + 1 where the index has the first triangle of the row's first quad
  const ribbon = (name) => {
    const m = w.scene.getObjectByName(name); if (!m) return null;
    const g = m.geometry, C = g.userData.cols || 2, P = g.attributes.position, I = g.index.array, rows = P.count / C, link = new Uint8Array(rows);
    for (let f = 0; f < I.length; f += 6) if (I[f + 1] === I[f] + 1 && I[f + 2] === I[f] + C && I[f] % C === 0) link[I[f] / C] = 1;
    const at = (k, sd) => k * C + (sd ? C - 1 : 0);
    return { rows, link, v: (k, sd) => [P.getX(at(k, sd)), P.getY(at(k, sd)), P.getZ(at(k, sd))] };
  };
  for (const [name, label, sOf, withR] of [['psRoad', '', (k) => k * t.ds, false], ['psRoadPartner', ' partner', null, true]]) {
    const R = ribbon(name); if (!R) continue;
    // worst: per row and side how far the largest drop goes past its limit (> 0: a failure); wMax the largest drop itself
    const worst = [new Float32Array(R.rows).fill(-1), new Float32Array(R.rows).fill(-1)]; let wMax = -1, wAt = null, xMax = -1, under = -1e9, uAt = null, n = 0;
    for (let k = 0; k < R.rows; k++) for (const h of (R.link[k] ? [0, 0.5] : [0])) {
      const A = [R.v(k, 0), R.v(k, 1)], B = R.link[k] ? [R.v(k + 1, 0), R.v(k + 1, 1)] : A, mix = (p, q) => [p[0] + (q[0] - p[0]) * h, p[1] + (q[1] - p[1]) * h, p[2] + (q[2] - p[2]) * h];
      const l = mix(A[0], B[0]), r = mix(A[1], B[1]), wd = Math.hypot(r[0] - l[0], r[2] - l[2]), ax = (r[0] - l[0]) / wd, az = (r[2] - l[2]) / wd;
      for (const sd of [0, 1]) {
        // edge: the drawn surface outwards from the edge, every 2 cm
        const e = sd ? r : l, sg = sd ? 1 : -1; let prev = e[1], m = -1, x = -1;
        const probe = (d) => top(e[0] + ax * sg * d, e[2] + az * sg * d, withR);
        for (let d = STEP; d <= OUT + 1e-9; d += STEP) {
          let q = probe(d), y = q.y, dx = q.x, o = prev - y - (dx ? DROP_X : DROP);
          if (o > 0) {      // between the two probes again, every 2 mm: the largest drop over any 2 mm
            let p2 = prev; o = -1;
            for (let f = d - STEP + FINE; f <= d + 1e-9; f += FINE) { const r = probe(f); o = Math.max(o, p2 - r.y - (r.x ? DROP_X : DROP)); p2 = r.y; }
          }
          m = Math.max(m, prev - y); x = Math.max(x, o); prev = y;
        }
        worst[sd][k] = Math.max(worst[sd][k], x);      // (the row and the half row after it)
        if (m > wMax) { wMax = m; wAt = [k, sd]; }
        xMax = Math.max(xMax, x);
        n++;
      }
      // under: the fine ground below the ribbon (straight across a row; halfway, the two rows' mean), against the rim's tolerance
      const ds = [0.05, 0.15, UNDER_RIM]; for (let d = 0.8; d < wd - UNDER_RIM; d += 0.5) ds.push(d); ds.push(wd - UNDER_RIM, wd - 0.15, wd - 0.05);
      for (const d of ds) {
        const x = l[0] + ax * d, z = l[2] + az * d, ry = Math.max(l[1] + (r[1] - l[1]) * d / wd, withR ? topR(x, z) : -1e9);
        const g = w.surf(x, z).y - ry - (Math.min(d, wd - d) < UNDER_RIM - 1e-9 ? UNDER_TOL : 0); if (g > under) { under = g; uAt = k; }
      }
    }
    const at = (k) => sOf ? 's ' + sOf(k).toFixed(0) : 'row ' + k;
    // where the edge fails (gaps of up to 3 rows merged), with the worst drop in each
    for (const sd of [0, 1]) {
      const runs = []; let r = null;
      for (let k = 0; k < R.rows; k++) if (worst[sd][k] > 0) { if (r && k - r.b <= 3) { r.b = k; r.m = Math.max(r.m, worst[sd][k]); } else { if (r) runs.push(r); r = { a: k, b: k, m: worst[sd][k] }; } }
      if (r) runs.push(r);
      const c = worst[sd].filter((x) => x > 0).length;
      if (c) console.log('     ' + id + label + ' side ' + sd + ': ' + c + ' rows, ' + runs.slice(0, 40).map((q) => at(q.a) + '-' + (sOf ? sOf(q.b).toFixed(0) : q.b) + ' (+' + q.m.toFixed(2) + ')').join(' ') + (runs.length > 40 ? ' ... ' + runs.length + ' ranges' : '') + '   (+: past the limit)');
    }
    ok(xMax <= 0, id + label + ' edge', 'largest drop between 2 cm probes ' + wMax.toFixed(3) + ' m (' + at(wAt[0]) + ', side ' + wAt[1] + '), closest to its limit ' + xMax.toFixed(3) + ' m (<= 0: within DROP ' + DROP + ' / DROP_X ' + DROP_X + ', drops past it looked at every 2 mm); ' + n + ' edge profiles');
    (withR ? (c, n, msg) => console.log((c ? 'ok   ' : 'info ') + n + ' ' + msg) : ok)(under <= 0, id + label + ' under', 'ground under the ribbon highest ' + under.toFixed(3) + ' m against it, less ' + UNDER_TOL + ' m in the outer ' + UNDER_RIM + ' m (' + at(uAt) + ')');
  }
  console.log('     ' + id + ' ' + (Date.now() - T0) + ' ms; ' + extra.length + ' meshes beside the road');
}
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
