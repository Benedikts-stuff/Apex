/**
 * @fileoverview No gap under the road's edge on a circuit.
 *
 * Builds the styled world (js/passstyle.js) headless (tools/circuit/world.js)
 * and, for every row of the drawn road ribbon and halfway to the next, on both
 * sides, tests the ribbon against what is drawn beside and under it. The
 * ribbons: the ridden circuit's (psRoad, every sample) and the partner
 * circuit's where it is drawn (psRoadPartner: the Waldring's Motard loop where
 * it leaves the Waldring, and the other way round).
 *
 *     node tools/circuit/edge.check.js [id ...] [--root DIR]
 *
 * Default ids: every circuit (capovento, mesaroja, downs, waldring, waldmoto).
 * --root: another checkout's world, as in tools/circuit/world.js.
 *
 * For each track and ribbon:
 *
 * edge: from the ribbon's outer edge outwards (every 2 cm out to 1 m) the top
 * of what is drawn there never drops by more than DROP (3 cm) from one probe
 * to the next; the first probe is measured from the edge itself. "Drawn
 * there" is the fine ground (world.surf, which interpolates exactly like its
 * triangles), any other mesh on the ground's material (the edge skirt) or the
 * other circuit's road (for the partner's edges the ridden ribbon too). A
 * larger drop between two probes is looked at again every 2 mm: a steep face,
 * such as the skirt ducking under the partner's asphalt at a junction, is no
 * step; a drop of more than DROP within 2 mm is. A ribbon edge standing over
 * lower ground is such a drop: the slot under the asphalt you can look into
 * from a low eye (Il Tuffo). The ground may fall away (a slope), it may not
 * step. A drop onto the partner's asphalt may be DROP_X (6 cm): where the
 * partner leaves the ridden road it lies a centimetre under the ridden plane
 * and eases back to its own height over 8 m (js/passstyle.js xY), the ridden
 * ribbon 2 cm over that plane: a lip of asphalt over asphalt (3.2 cm, up to
 * 4.9 cm on the Motard at s 1034-1038), no slot into the ground. 6 cm is that
 * lip with a centimetre to spare; a drop onto the ground (the slot this check
 * is for) is held to DROP wherever it is.
 *
 * under: under the ribbon (from 5 cm in from either edge, every 50 cm in
 * between) the fine ground stays below it, never poking through the asphalt.
 * Within the outer UNDER_RIM (30 cm, the edge's shoulder) it may stand
 * UNDER_TOL (2 cm) over it: where a bank rises right at the edge (the
 * Motard's left side at s 310-313, the barrier 8.2 m out) the 2 m ground
 * triangles bring its grass a centimetre over the shoulder; nothing to see
 * under there. For the partner the ridden ribbon over it counts, and its
 * result is printed only ('info'): seen from the Waldring the same bank on
 * the Motard's left at its s 309-313 stands up to 4.4 cm over that ribbon's
 * shoulder, 100 m away behind the Waldring's barriers (in the Motard's own
 * world it is 1.8 cm, within the tolerance).
 *
 * shoulder: from SH_IN to SH_OUT (0.5-1 m) out from the ribbon's edge, every
 * 10 cm, the drawn surface lies at most SHOULDER (26 cm) under the edge. The
 * edge test holds the surface to no step, but a face that falls in 2 cm probes
 * of a cm or so each passes it: the earth skirt runs 0.5 m out and down to
 * 6 cm under the ground there, so wherever the ground beside sags, the skirt
 * turns into a face as high as the sag. Beside the Motard's tabletop
 * (s 396-406) the blend made the ground a mound smeared along the road,
 * 30-31 cm under the top's edge: the dirt stood as a lip over a third of a
 * metre of earth (the verge's earth band below lay on that face). Everywhere
 * else the road bed and skirt leave 19-23 cm (Capo Vento's 17 % drop 22.9,
 * Mesa Roja 21.9, the Waldring 19.9); 26 cm is above all of them and below
 * the tabletop's.
 *
 * verge: beside the dirt (def.dirt: the Motard's, in its own world and in the
 * Waldring's, where it is the partner), wherever the road is all dirt, the
 * ground and the edge skirt from 5 cm to 3 m out from the ribbon's edge
 * (every 25 cm, both sides, the topmost ground triangle) carry
 * aRoad >= VERGE (0.5): none of the earth tint the ground shader lays by a
 * road's edge. The verge is counted from where a kerb would end, and the dirt
 * has none: the failure is a band of earth 2.1 m wide right under the dirt's
 * edge, the skirt in full (aRoad -1.6), darker than dirt and grass; from
 * beside the road it reads as a shade under its edge.
 *
 * Prints the worst drop and the s ranges where it fails (per side; 0 = left,
 * 1 = right), and exits 1 on a failure.
 */
'use strict';
const argv = process.argv.slice(2);
const ri = argv.indexOf('--root');
const root = ri >= 0 ? argv.splice(ri, 2)[1] : undefined;
const W = require('./world.js')(root);
const ids = argv.length ?
    argv :
    ['capovento', 'mesaroja', 'downs', 'waldring', 'waldmoto'];
const DROP = 0.03;
const DROP_X = 0.06;
const STEP = 0.02;
const FINE = 0.002;
const OUT = 1.0;
const CELL = 1;
const UNDER_RIM = 0.3;
const UNDER_TOL = 0.02;
const SH_IN = 0.5;
const SH_OUT = 1.0;
const SHOULDER = 0.26;
const VERGE = 0.5;
let bad = 0;
const ok = (c, name, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + name + ' ' + msg);
  if (!c) bad++;
};
for (const id of ids) {
  if (new W.AX.Track(id).open) {
    console.log('skip ' + id + ' (not a circuit)');
    continue;
  }
  const T0 = Date.now();
  const w = W.build(id, 'violet', 'high');
  const t = w.track;
  // Every other mesh lying on the ground beside the road: the ground's
  // material (not its fine grid, world.surf, nor the outer ground under it)
  // and the partner circuit's road. Their triangles go in 1 m cells for the
  // top-of-the-drawn-surface lookups.
  const extra = [];
  w.scene.traverse((o) => {
    if (o.isMesh && !o.isInstancedMesh &&
        ((o.material === w.terrainMat && o.name !== 'psFine' &&
          o.name !== 'psCoarse') ||
         o.name === 'psRoadPartner' || o.name === 'psRoad')) {
      extra.push(o);
    }
  });
  const cells = new Map();
  const tri = [];
  for (const m of extra) {
    m.updateMatrixWorld(true);
    const p = m.geometry.attributes.position;
    const ix = m.geometry.index;
    const v = new W.THREE.Vector3();
    const nT = ix ? ix.count / 3 : p.count / 3;
    const X = m.name === 'psRoadPartner' ? 'X' :
        m.name === 'psRoad'              ? 'R' :
                                           'G';
    const at = (k) => {
      v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld);
      return [v.x, v.y, v.z];
    };
    for (let f = 0; f < nT; f++) {
      const a = at(ix ? ix.getX(f * 3) : f * 3);
      const b = at(ix ? ix.getX(f * 3 + 1) : f * 3 + 1);
      const c = at(ix ? ix.getX(f * 3 + 2) : f * 3 + 2);
      const k = tri.length;
      tri.push([a, b, c, X]);
      for (let cx = Math.floor(Math.min(a[0], b[0], c[0]) / CELL);
           cx <= Math.floor(Math.max(a[0], b[0], c[0]) / CELL); cx++) {
        for (let cz = Math.floor(Math.min(a[2], b[2], c[2]) / CELL);
             cz <= Math.floor(Math.max(a[2], b[2], c[2]) / CELL); cz++) {
          const key = cx + ',' + cz;
          let L = cells.get(key);
          if (!L) cells.set(key, L = []);
          L.push(k);
        }
      }
    }
  }
  // The top of what is drawn at (x, z); TOP.x: it is the partner's road.
  // withR: the ridden ribbon counts too (for the partner's edges).
  const TOP = {y: 0, x: false};
  // The ridden ribbon's height at (x, z), -1e9 where it is not drawn.
  const topR = (x, z) => {
    let y = -1e9;
    const L = cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    if (!L) return y;
    for (const k of L) {
      const [a, b, c, X] = tri[k];
      if (X !== 'R') continue;
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      const q = 1 - u - v;
      if (u >= -1e-4 && v >= -1e-4 && q >= -1e-4) {
        y = Math.max(y, u * a[1] + v * b[1] + q * c[1]);
      }
    }
    return y;
  };
  const top = (x, z, withR) => {
    TOP.y = w.surf(x, z).y;
    TOP.x = false;
    const L = cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    if (!L) return TOP;
    for (const k of L) {
      const [a, b, c, X] = tri[k];
      if (X === 'R' && !withR) continue;
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      const q = 1 - u - v;
      if (u >= -1e-4 && v >= -1e-4 && q >= -1e-4) {
        const y = u * a[1] + v * b[1] + q * c[1];
        if (y > TOP.y) {
          TOP.y = y;
          TOP.x = X === 'X';
        }
      }
    }
    return TOP;
  };
  // A ribbon: rows of C vertices, left edge ... right edge (C =
  // g.userData.cols where the circuit's ribbon is cut in strips, else 2).
  // Row k joins row k + 1 where the index has the first triangle of the
  // row's first quad.
  const ribbon = (name) => {
    const m = w.scene.getObjectByName(name);
    if (!m) return null;
    const g = m.geometry;
    const C = g.userData.cols || 2;
    const P = g.attributes.position;
    const I = g.index.array;
    const rows = P.count / C;
    const link = new Uint8Array(rows);
    for (let f = 0; f < I.length; f += 6) {
      if (I[f + 1] === I[f] + 1 && I[f + 2] === I[f] + C && I[f] % C === 0) {
        link[I[f] / C] = 1;
      }
    }
    const at = (k, sd) => k * C + (sd ? C - 1 : 0);
    return {
      rows,
      link,
      v: (k, sd) => [P.getX(at(k, sd)), P.getY(at(k, sd)), P.getZ(at(k, sd))],
    };
  };
  for (const [name, label, sOf, withR] of [
           ['psRoad', '', (k) => k * t.ds, false],
           ['psRoadPartner', ' partner', null, true]]) {
    const R = ribbon(name);
    if (!R) continue;
    // worst: per row and side, how far the largest drop goes past its limit
    // (> 0: a failure); wMax: the largest drop itself; shW: the same for the
    // shoulder.
    const worst =
        [new Float32Array(R.rows).fill(-1), new Float32Array(R.rows).fill(-1)];
    let wMax = -1;
    let wAt = null;
    let xMax = -1;
    let under = -1e9;
    let uAt = null;
    let n = 0;
    const shW =
        [new Float32Array(R.rows).fill(-1), new Float32Array(R.rows).fill(-1)];
    let shMax = -1e9;
    let shAt = null;
    for (let k = 0; k < R.rows; k++) {
      for (const h of (R.link[k] ? [0, 0.5] : [0])) {
        const A = [R.v(k, 0), R.v(k, 1)];
        const B = R.link[k] ? [R.v(k + 1, 0), R.v(k + 1, 1)] : A;
        const mix = (p, q) =>
            [p[0] + (q[0] - p[0]) * h, p[1] + (q[1] - p[1]) * h,
             p[2] + (q[2] - p[2]) * h];
        const l = mix(A[0], B[0]);
        const r = mix(A[1], B[1]);
        const wd = Math.hypot(r[0] - l[0], r[2] - l[2]);
        const ax = (r[0] - l[0]) / wd;
        const az = (r[2] - l[2]) / wd;
        for (const sd of [0, 1]) {
          // edge: the drawn surface outwards from the edge, every 2 cm.
          const e = sd ? r : l;
          const sg = sd ? 1 : -1;
          let prev = e[1];
          let m = -1;
          let x = -1;
          const probe = (d) =>
              top(e[0] + ax * sg * d, e[2] + az * sg * d, withR);
          for (let d = STEP; d <= OUT + 1e-9; d += STEP) {
            const q = probe(d);
            const y = q.y;
            const dx = q.x;
            let o = prev - y - (dx ? DROP_X : DROP);
            // Past the limit: between the two probes again, every 2 mm; the
            // largest drop over any 2 mm counts.
            if (o > 0) {
              let p2 = prev;
              o = -1;
              for (let f = d - STEP + FINE; f <= d + 1e-9; f += FINE) {
                const r = probe(f);
                o = Math.max(o, p2 - r.y - (r.x ? DROP_X : DROP));
                p2 = r.y;
              }
            }
            m = Math.max(m, prev - y);
            x = Math.max(x, o);
            prev = y;
          }
          // One entry per row holds the row and the half row after it.
          worst[sd][k] = Math.max(worst[sd][k], x);
          // shoulder: how far the drawn surface lies under the ribbon's edge
          // from SH_IN to SH_OUT out, every 10 cm.
          let sh = -1e9;
          for (let d = SH_IN; d <= SH_OUT + 1e-9; d += 0.1) {
            sh = Math.max(sh, e[1] - probe(d).y);
          }
          shW[sd][k] = Math.max(shW[sd][k], sh - SHOULDER);
          if (sh > shMax) {
            shMax = sh;
            shAt = [k, sd];
          }
          if (m > wMax) {
            wMax = m;
            wAt = [k, sd];
          }
          xMax = Math.max(xMax, x);
          n++;
        }
        // under: the fine ground below the ribbon (straight across a row;
        // halfway, the two rows' mean), against the rim's tolerance.
        const ds = [0.05, 0.15, UNDER_RIM];
        for (let d = 0.8; d < wd - UNDER_RIM; d += 0.5) {
          ds.push(d);
        }
        ds.push(wd - UNDER_RIM, wd - 0.15, wd - 0.05);
        for (const d of ds) {
          const x = l[0] + ax * d;
          const z = l[2] + az * d;
          const ry = Math.max(
              l[1] + (r[1] - l[1]) * d / wd, withR ? topR(x, z) : -1e9);
          const g = w.surf(x, z).y - ry -
              (Math.min(d, wd - d) < UNDER_RIM - 1e-9 ? UNDER_TOL : 0);
          if (g > under) {
            under = g;
            uAt = k;
          }
        }
      }
    }
    const at = (k) => sOf ? 's ' + sOf(k).toFixed(0) : 'row ' + k;
    // Where the edge or the shoulder fails (gaps of up to 3 rows merged),
    // with the worst in each.
    for (const [W, what] of [[worst, ''], [shW, ' shoulder']]) {
      for (const sd of [0, 1]) {
        const runs = [];
        let r = null;
        for (let k = 0; k < R.rows; k++) {
          if (W[sd][k] > 0) {
            if (r && k - r.b <= 3) {
              r.b = k;
              r.m = Math.max(r.m, W[sd][k]);
            } else {
              if (r) runs.push(r);
              r = {a: k, b: k, m: W[sd][k]};
            }
          }
        }
        if (r) runs.push(r);
        const c = W[sd].filter((x) => x > 0).length;
        if (c) {
          console.log(
              '     ' + id + label + what + ' side ' + sd + ': ' + c +
              ' rows, ' +
              runs.slice(0, 40)
                  .map(
                      (q) => at(q.a) + '-' + (sOf ? sOf(q.b).toFixed(0) : q.b) +
                          ' (+' + q.m.toFixed(2) + ')')
                  .join(' ') +
              (runs.length > 40 ? ' ... ' + runs.length + ' ranges' : '') +
              '   (+: past the limit)');
        }
      }
    }
    ok(shMax <= SHOULDER, id + label + ' shoulder',
       'the drawn surface ' + SH_IN + '-' + SH_OUT +
           ' m out from the ribbon\'s edge lies at most ' + shMax.toFixed(3) +
           ' m under it (' + at(shAt[0]) + ', side ' + shAt[1] +
           '; limit SHOULDER ' + SHOULDER + ')');
    ok(xMax <= 0, id + label + ' edge',
       'largest drop between 2 cm probes ' + wMax.toFixed(3) + ' m (' +
           at(wAt[0]) + ', side ' + wAt[1] + '), closest to its limit ' +
           xMax.toFixed(3) + ' m (<= 0: within DROP ' + DROP + ' / DROP_X ' +
           DROP_X + ', drops past it looked at every 2 mm); ' + n +
           ' edge profiles');
    (withR ?
         (c, n, msg) => console.log((c ? 'ok   ' : 'info ') + n + ' ' + msg) :
         ok)(
        under <= 0, id + label + ' under',
        'ground under the ribbon highest ' + under.toFixed(3) +
            ' m against it, less ' + UNDER_TOL + ' m in the outer ' +
            UNDER_RIM + ' m (' + at(uAt) + ')');
  }
  // verge (see the overview): the ridden circuit's dirt, or the partner's
  // where it is drawn; the topmost ground-material triangle, every 25 cm from
  // 5 cm to 3 m out, both sides, wherever the road is all dirt.
  for (const T of [t, t.def.pair ? W.AX.trackOf(t.def.pair) : null]) {
    if (!T || !T.def.dirt) continue;
    const D = T.def.dirt;
    const rows = [];
    for (let i = 0; i < T.n; i++) {
      const s = i * T.ds;
      if (s >= D[0] + 1.5 && s <= D[1] - 1.5) rows.push(i);
    }
    const near = new Set();
    for (const i of rows) {
      for (let dx = -10; dx <= 10; dx++) {
        for (let dz = -10; dz <= 10; dz++) {
          near.add(
              Math.floor(T.px[i] / CELL + dx) + ',' +
              Math.floor(T.pz[i] / CELL + dz));
        }
      }
    }
    const vc = new Map();
    const vt = [];
    w.scene.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || m.material !== w.terrainMat ||
          m.name === 'psCoarse' || !m.geometry.attributes.aRoad) {
        return;
      }
      m.updateMatrixWorld(true);
      const p = m.geometry.attributes.position;
      const ar = m.geometry.attributes.aRoad;
      const ix = m.geometry.index;
      const v = new W.THREE.Vector3();
      const nT = ix ? ix.count / 3 : p.count / 3;
      const at = (k) => {
        v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld);
        return [v.x, v.y, v.z, ar.getX(k)];
      };
      for (let f = 0; f < nT; f++) {
        const a = at(ix ? ix.getX(f * 3) : f * 3);
        const b = at(ix ? ix.getX(f * 3 + 1) : f * 3 + 1);
        const c = at(ix ? ix.getX(f * 3 + 2) : f * 3 + 2);
        const x0 = Math.floor(Math.min(a[0], b[0], c[0]) / CELL);
        const x1 = Math.floor(Math.max(a[0], b[0], c[0]) / CELL);
        const z0 = Math.floor(Math.min(a[2], b[2], c[2]) / CELL);
        const z1 = Math.floor(Math.max(a[2], b[2], c[2]) / CELL);
        if (!near.has(x0 + ',' + z0) && !near.has(x1 + ',' + z1)) continue;
        const k = vt.length;
        vt.push([a, b, c]);
        for (let cx = x0; cx <= x1; cx++) {
          for (let cz = z0; cz <= z1; cz++) {
            const key = cx + ',' + cz;
            let L = vc.get(key);
            if (!L) vc.set(key, L = []);
            L.push(k);
          }
        }
      }
    });
    // The aRoad of the topmost ground triangle at (x, z).
    const aRoadAt = (x, z) => {
      let y = -1e9;
      let r = null;
      const L = vc.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
      if (!L) return r;
      for (const k of L) {
        const [a, b, c] = vt[k];
        const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        if (Math.abs(d) < 1e-12) continue;
        const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
        const q = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
        const o = 1 - u - q;
        if (u >= -1e-4 && q >= -1e-4 && o >= -1e-4) {
          const yy = u * a[1] + q * b[1] + o * c[1];
          if (yy > y) {
            y = yy;
            r = u * a[3] + q * b[3] + o * c[3];
          }
        }
      }
      return r;
    };
    let lo = 1e9;
    let loAt = null;
    let nv = 0;
    const badS = [];
    for (const i of rows) {
      for (const sd of [0, 1]) {
        // No kerbs on the dirt: the ribbon reaches hw + 0.35.
        const sg = sd ? 1 : -1;
        const L0 = T.hw + 0.35;
        let rowLo = 1e9;
        for (let d = 0.05; d <= 3 + 1e-9; d += 0.25) {
          const r = aRoadAt(
              T.px[i] + T.nx[i] * sg * (L0 + d),
              T.pz[i] + T.nz[i] * sg * (L0 + d));
          if (r === null) continue;
          nv++;
          rowLo = Math.min(rowLo, r);
        }
        if (rowLo < lo) {
          lo = rowLo;
          loAt = [i, sd];
        }
        if (rowLo < VERGE) badS.push(Math.round(i * T.ds));
      }
    }
    if (badS.length) {
      console.log(
          '     ' + id + ' verge (' + T.id + '): ' + badS.length +
          ' row sides with earth by the dirt, s ' + badS[0] + '-' +
          badS[badS.length - 1]);
    }
    ok(lo >= VERGE, id + ' verge',
       T.id + '\'s dirt s ' + D[0] + '-' + D[1] + ': the ground beside it ' +
           nv + ' probes, lowest aRoad ' + lo.toFixed(2) + ' (s ' +
           Math.round(loAt[0] * T.ds) + ', side ' + loAt[1] + '; >= VERGE ' +
           VERGE + ': no earth tint)');
  }
  console.log(
      '     ' + id + ' ' + (Date.now() - T0) + ' ms; ' + extra.length +
      ' meshes beside the road');
}
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
