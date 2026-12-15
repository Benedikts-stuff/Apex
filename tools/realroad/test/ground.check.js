/**
 * @fileoverview Whole-route scan of the drawn ground along a real road.
 *
 * A browser check (tools/realroad/README.md, "Browser checks"): serve the game
 * (python3 serve.py 8651), set vol 0 in localStorage.apex3_settings, start a
 * race on a real track, then fetch and eval this file in the page (or paste
 * it into the console) and run
 *
 *     APEXGROUND.run()
 *
 * -> {pass, checks: {holes, phys, step, rail, post, parking, lotLevel,
 * lotFall, lotEdge, lotKerb, ...}} (plus the R.walls classes below). It reads
 * the game state only (window.APEX) and draws nothing.
 *
 * Points: every road sample and the midpoint after it, both sides, laterals
 * from the asphalt's edge out to 30 m (every 25 cm over the first 4 m, then
 * every 50 cm). The "drawn ground" at a point is the topmost ground triangle
 * over it, found in the meshes' own triangles (a 2 m bucket index, no
 * raycaster: ~1.2 M queries).
 *
 *   holes    A point where no ground is drawn at all (no corridor tile, verge
 *            drape, road, parking bay, wall-top or lake over it): the sky,
 *            the haze or the far terrain shows through.
 *   phys     On the rideable band (past the asphalt, inside bar; past the
 *            ground strip's edge too, where a verge reaches it and the
 *            physics holds the strip's last value level) the drawn ground is
 *            the physics ground (track.roadY) within 5 cm. Points another leg
 *            of the road owns are skipped.
 *   step     At the outer edge of the verge drape (the last point out from
 *            the road where the drape is hit, found to 0.4 mm), at every
 *            sample and every quarter between, the drape and the corridor
 *            grid under it are within 5 cm: no floating verge, no ledge, no
 *            grid poking through. Every drape mesh counts (rwVerge*). Each
 *            sample's own drape only: the scan stops at its first gap, and an
 *            edge whose nearest sample is another leg's is that leg's (two
 *            legs within W + 5 m of each other, as at the Oberjoch's
 *            hairpins: the other leg's drape ends at its asphalt, no verge
 *            edge). Not the last cross-section (the drape's end across the
 *            road, as for phys).
 *   rail     Every cross-section of the rail mesh (psRail) has its top 0.6 to
 *            0.9 m above the road at its sample, and stands at bar.
 *   post     Every rail post (psRailPost) reaches down to the drawn ground at
 *            its foot.
 *   parking  Over every parking bay triangle (rwParking: its centroid and the
 *            middles of its edges) the bay is on the ground under it: 0 to
 *            5 cm above it (not below it, where the ground pokes through; not
 *            floating more than 5 cm).
 *
 * And every parking lot as a graded parking area (not a plinth on the slope,
 * not a second lane with its own edge), over a 0.5 m grid inside each drawn
 * outline (byLot: [lot, bad, points] per lot). Only on the corridor tiles,
 * which the bake grades: a lot or part of one beyond them lies on the 20 m far
 * ring (lotLevel.offTiles counts it).
 *
 *   lotLevel The bay lies within 30 cm of the world file's ground (the bake
 *            grades each lot into it, tools/realroad/grade.py): not on a
 *            shelf or plinth the fine ground made of its own.
 *   lotFall  The bay falls at most 4.5 % across the road over 2 m (a lot more
 *            than 40 m off: at most 4.5 % in any direction).
 *   lotEdge  Out from the outline (not where it runs under the road's edge)
 *            the drawn ground leaves the bay's edge no steeper than 15 cm +
 *            0.6 m per metre, 0.5 to 3 m out: no cliff, no ledge, no rim
 *            standing up.
 *   lotKerb  No kerb (rwKerb) faces the road: its outward direction not more
 *            than 60 degrees toward the road.
 *
 * Each check gives its count of bad points, the total and the first few
 * (sample, lateral, value) to look at.
 */
(function() {
'use strict';
const R = window.APEXGROUND = {};
const CELL = 2;
// The triangles of some meshes (world positions), bucketed by the 2 m cells
// they overlap. Returns top(x, z): the highest of them over the point (NaN:
// none). keep (a Set of cell keys) limits the index to the cells that will
// be asked.
function index(meshes, keep) {
  const P = [];
  const cells = new Map();
  const v = new (window.THREE.Vector3)();
  for (const m of meshes) {
    m.updateMatrixWorld();
    const pos = m.geometry.attributes.position;
    const ix = m.geometry.index;
    const n = ix ? ix.count : pos.count;
    const W = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld);
      W[k * 3] = v.x;
      W[k * 3 + 1] = v.y;
      W[k * 3 + 2] = v.z;
    }
    for (let q = 0; q < n; q += 3) {
      const a = ix ? ix.getX(q) : q;
      const b = ix ? ix.getX(q + 1) : q + 1;
      const c = ix ? ix.getX(q + 2) : q + 2;
      const ax = W[a * 3];
      const az = W[a * 3 + 2];
      const bx = W[b * 3];
      const bz = W[b * 3 + 2];
      const cx = W[c * 3];
      const cz = W[c * 3 + 2];
      // No area seen from above (on edge: a skirt).
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-9) continue;
      const t = P.length / 11;
      P.push(
          ax, W[a * 3 + 1], az, bx, W[b * 3 + 1], bz, cx, W[c * 3 + 1], cz, den,
          0);
      const i0 = Math.floor(Math.min(ax, bx, cx) / CELL);
      const i1 = Math.floor(Math.max(ax, bx, cx) / CELL);
      const j0 = Math.floor(Math.min(az, bz, cz) / CELL);
      const j1 = Math.floor(Math.max(az, bz, cz) / CELL);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const k = i + ',' + j;
          if (keep && !keep.has(k)) continue;
          (cells.get(k) || cells.set(k, []).get(k)).push(t);
        }
      }
    }
  }
  const T = Float64Array.from(P);
  return (x, z) => {
    const L = cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    if (!L) return NaN;
    let best = NaN;
    for (const t of L) {
      const o = t * 11;
      const ax = T[o];
      const az = T[o + 2];
      const bx = T[o + 3];
      const bz = T[o + 5];
      const cx = T[o + 6];
      const cz = T[o + 8];
      const den = T[o + 9];
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
      const w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
      const s = 1 - u - w;
      if (u < -1e-6 || w < -1e-6 || s < -1e-6) continue;
      const y = u * T[o + 1] + w * T[o + 4] + s * T[o + 7];
      if (!(y <= best)) best = y;
    }
    return best;
  };
}
/**
 * Runs the ground checks over the whole route, and R.walls on a real track.
 * @param {?Object=} opts Optional options: all (true: list every bad point,
 *     not just the first few), maxD (how far out from the asphalt's edge to
 *     scan [m], default 30), walls (false: skip R.walls), notch (passed on
 *     to R.walls).
 * @return {{pass: boolean, checks: !Object}} Whether every check passed,
 *     and each check's result ({pass, bad, n, first, ...}) plus ms, the
 *     run time.
 */
R.run = function(opts) {
  opts = opts || {};
  const G = window.APEX;
  const t = G.track;
  const sc = G.world.scene;
  const THREE = window.THREE;
  const out = {};
  const N = t.n;
  const hw = t.hw;
  const W = t.strip ? t.strip.w : 16;
  const T0 = performance.now();
  const MAXD = opts.maxD || 30;
  const byName = {};
  sc.traverse((o) => {
    if (o.isMesh && !o.isInstancedMesh && o.name) {
      (byName[o.name] || (byName[o.name] = [])).push(o);
    }
  });
  const get = (...names) => names.flatMap((n) => byName[n] || []);
  // The points: cross-sections at every sample and halfway to the next, both
  // sides.
  const LAT = [];
  for (let d = 0; d < 4 - 1e-6; d += 0.25) {
    LAT.push(hw + d);
  }
  for (let d = hw + 4; d <= MAXD + 1e-6; d += 0.5) {
    LAT.push(d);
  }
  const sec = (f) => {
    const i = Math.floor(f);
    const j = Math.min(N - 1, i + 1);
    const u = f - i;
    const nx = t.nx[i] + (t.nx[j] - t.nx[i]) * u;
    const nz = t.nz[i] + (t.nz[j] - t.nz[i]) * u;
    const l = Math.hypot(nx, nz);
    return [
      t.px[i] + (t.px[j] - t.px[i]) * u,
      t.pz[i] + (t.pz[j] - t.pz[i]) * u,
      nx / l,
      nz / l,
    ];
  };
  const keep = new Set();
  for (let f = 0; f <= N - 1; f += 0.5) {
    const [x, z, nx, nz] = sec(f);
    for (const sg of [-1, 1]) {
      for (let d = 0; d <= MAXD + 2; d += 1) {
        const px = x + nx * sg * d;
        const pz = z + nz * sg * d;
        for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          keep.add(
              Math.floor((px + ox) / CELL) + ',' +
              Math.floor((pz + oz) / CELL));
        }
      }
    }
  }
  // And every parking lot's cells with 4 m round them, wherever it lies (a
  // lot far off or past the road's ends too: the lot* checks).
  if (t.def.real) {
    for (const {O} of AX.RealWorld.of(t).parkingOutlines(t)) {
      let x0 = 1e9;
      let x1 = -1e9;
      let z0 = 1e9;
      let z1 = -1e9;
      for (const [x, z] of O) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      for (let i = Math.floor((x0 - 4) / CELL);
           i <= Math.floor((x1 + 4) / CELL); i++) {
        for (let j = Math.floor((z0 - 4) / CELL);
             j <= Math.floor((z1 + 4) / CELL); j++) {
          keep.add(i + ',' + j);
        }
      }
    }
  }
  // The road ribbon: psRoad, or where no mesh has that name the one unnamed
  // mesh with the road material's aRd attribute along the whole road.
  const road = get('psRoad');
  if (!road.length) {
    sc.traverse((o) => {
      if (o.isMesh && !o.name && o.geometry.attributes.aRd &&
          o.geometry.attributes.position.count % N === 0) {
        road.push(o);
      }
    });
  }
  const gTile = index(get('rwTile'), keep);
  const gVerge = index(get('rwVerge', 'rwVergeFar'), keep);
  const gRoad = index(road, keep);
  const gPark = index(get('rwParking'), keep);
  const gOther = index(get('rwWater', 'psWallTop'), keep);
  const top = (...fs) => (x, z) => {
    let y = NaN;
    for (const f of fs) {
      const v = f(x, z);
      if (v > y || (y !== y && v === v)) y = v;
    }
    return y;
  };
  const ground = top(gTile, gVerge, gRoad);
  const any = top(gTile, gVerge, gRoad, gPark, gOther);
  const R3 = (v) => +v.toFixed(3);
  const R2 = (v) => +v.toFixed(2);
  // Checks holes and phys.
  {
    const holes = [];
    const phys = [];
    let n = 0;
    let np = 0;
    let worst = 0;
    for (let f = 0; f <= N - 1; f += 0.5) {
      // The last cross-section is the meshes' own edge: holes only there.
      const [x0, z0, nx, nz] = sec(f);
      const i = Math.round(f);
      const last = f === N - 1;
      for (const sg of [-1, 1]) {
        const s = sg > 0 ? 1 : 0;
        for (const d of LAT) {
          const x = x0 + nx * sg * d;
          const z = z0 + nz * sg * d;
          n++;
          const y = any(x, z);
          if (!isFinite(y)) {
            holes.push([f, sg * d]);
            continue;
          }
          // The rideable band of this sample, out to the verge's end (bar),
          // past W too. A point the road's other leg owns, or past the road's
          // ends, is not on it.
          if (last || d < hw + 0.05 || d > t.bar[s][i] - 0.05) continue;
          const j = t.nearest(x, z, i);
          if (Math.abs(j - i) > 2 || Math.abs(t.along(j, x, z)) > 1.2) continue;
          np++;
          const g = ground(x, z);
          const e = g - t.roadY(x, z, i);
          const a = Math.abs(e);
          if (isFinite(a)) worst = Math.max(worst, a);
          if (!(a <= 0.05)) phys.push([f, R2(sg * d), R3(e)]);
        }
      }
    }
    out.holes =
        {pass: !holes.length, bad: holes.length, n, first: holes.slice(0, 12)};
    out.phys = {
      pass: !phys.length,
      bad: phys.length,
      n: np,
      worst: R3(worst),
      first: phys.slice(0, 12),
    };
    if (opts.all) {
      out.holes.all = holes;
      out.phys.all = phys;
    }
  }
  // Checks step at the drape's outer edge.
  {
    const bad = [];
    let n = 0;
    let worst = 0;
    // Not the last cross-section: the drape's own end there, across the road,
    // as for phys.
    for (let f = 0; f < N - 1; f += 0.25) {
      for (const sg of [-1, 1]) {
        const i = Math.round(f);
        const [x0, z0, nx, nz] = sec(f);
        let last = -1;
        // This sample's own drape: out from the asphalt until it ends. Past a
        // gap of half a metre the drape hit is another leg's, where two legs of
        // the road run within W + 5 m of each other: its far edge is the
        // asphalt of that leg, no verge edge.
        for (let d = hw; d <= W + 5; d += 0.1) {
          if (isFinite(gVerge(x0 + nx * sg * d, z0 + nz * sg * d))) {
            last = d;
          } else if (last >= 0 && d - last > 0.5) {
            break;
          }
        }
        if (last < 0) continue;
        // The edge itself to half a millimetre (halving the 10 cm step eight
        // times).
        let hi = last + 0.1;
        for (let q = 0; q < 8; q++) {
          const m = (last + hi) / 2;
          if (isFinite(gVerge(x0 + nx * sg * m, z0 + nz * sg * m))) {
            last = m;
          } else {
            hi = m;
          }
        }
        // An edge another leg owns is left to that leg's own scan.
        const d = last;
        const x = x0 + nx * sg * d;
        const z = z0 + nz * sg * d;
        const j = t.nearest(x, z, -1);
        if (Math.abs(j - i) > 2) continue;
        const v = gVerge(x, z);
        const g = gTile(x, z);
        if (!isFinite(g)) continue;
        n++;
        const e = v - g;
        worst = Math.max(worst, Math.abs(e));
        if (!(Math.abs(e) <= 0.05)) bad.push([f, R2(sg * d), R3(e)]);
      }
    }
    out.step = {
      pass: !bad.length,
      bad: bad.length,
      n,
      worst: R3(worst),
      first: bad.slice(0, 12),
    };
    if (opts.all) out.step.all = bad;
  }
  // Checks rail and post.
  {
    const bad = [];
    const pos = [];
    let n = 0;
    for (const m of get('psRail')) {
      const p = m.geometry.attributes.position;
      for (let k = 6; k < p.count; k += 7) {
        pos.push([p.getX(k), p.getY(k), p.getZ(k)]);
      }
    }
    for (const [x, y, z] of pos) {
      const i = t.nearest(x, z, -1);
      const l = t.lateral(i, x, z);
      const s = l < 0 ? 0 : 1;
      n++;
      const h = y - t.py[i];
      const off = Math.abs(l) - t.bar[s][i];
      if (!(h >= 0.6 && h <= 0.9 + 1e-3) || Math.abs(off) > 0.6) {
        bad.push([i, R2(l), R2(h), R2(off)]);
      }
    }
    out.rail = {
      pass: n > 0 && !bad.length,
      bad: bad.length,
      n,
      first: bad.slice(0, 12),
    };
    const pb = [];
    let np = 0;
    const m4 = new THREE.Matrix4();
    const pv = new THREE.Vector3();
    sc.traverse((o) => {
      if (!o.isInstancedMesh || o.name !== 'psRailPost') return;
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, m4);
        pv.setFromMatrixPosition(m4);
        const g = ground(pv.x, pv.z);
        const foot = pv.y + (o.userData.foot || 0);
        np++;
        if (!(foot <= g + 0.02)) {
          pb.push([t.nearest(pv.x, pv.z, -1), R2(foot - g)]);
        }
      }
    });
    out.post = {
      pass: np > 0 && !pb.length,
      bad: pb.length,
      n: np,
      first: pb.slice(0, 12),
    };
  }
  // Checks parking: the bay on the ground under it.
  {
    const bad = [];
    let n = 0;
    for (const m of get('rwParking')) {
      const p = m.geometry.attributes.position;
      const ix = m.geometry.index;
      for (let q = 0; q < ix.count; q += 3) {
        const A = ix.getX(q);
        const B = ix.getX(q + 1);
        const C = ix.getX(q + 2);
        const pts = [
          [1 / 3, 1 / 3, 1 / 3],
          [0.5, 0.5, 0],
          [0, 0.5, 0.5],
          [0.5, 0, 0.5],
        ];
        for (const [a, b, c] of pts) {
          const x = p.getX(A) * a + p.getX(B) * b + p.getX(C) * c;
          const z = p.getZ(A) * a + p.getZ(B) * b + p.getZ(C) * c;
          // Points tucked under the road's edge are left out.
          const j = t.nearest(x, z, -1);
          if (Math.abs(t.lateral(j, x, z)) < hw + 0.45 &&
              Math.abs(t.along(j, x, z)) < 1.5) {
            continue;
          }
          const y = gPark(x, z);
          const g = ground(x, z);
          if (!isFinite(y) || !isFinite(g)) continue;
          n++;
          const e = y - g;
          if (!(e >= -0.005 && e <= 0.05)) bad.push([j, R2(x), R2(z), R3(e)]);
        }
      }
    }
    out.parking = {
      pass: n > 0 && !bad.length,
      bad: bad.length,
      n,
      first: bad.slice(0, 12),
    };
    if (opts.all) out.parking.all = bad;
  }
  // Checks lot*: every lot as a graded parking area, over a 0.5 m grid inside
  // its drawn outline (RW.parkingOutlines), the points tucked under the
  // road's edge left out. Per class the bad points, and per lot [index, bad,
  // points].
  {
    const RW = AX.RealWorld.of(t);
    const bays = RW.parkingOutlines(t);
    const inO = (O, x, z) => {
      let o = false;
      for (let p = 0, q = O.length - 1; p < O.length; q = p++) {
        if ((O[p][1] > z) !== (O[q][1] > z) &&
            x < O[p][0] +
                    (O[q][0] - O[p][0]) * (z - O[p][1]) / (O[q][1] - O[p][1])) {
          o = !o;
        }
      }
      return o;
    };
    const offTiles = [];
    const C = {lotLevel: [], lotFall: [], lotEdge: [], lotKerb: []};
    const per = {lotLevel: [], lotFall: [], lotEdge: [], lotKerb: []};
    const cnt = {lotLevel: 0, lotFall: 0, lotEdge: 0, lotKerb: 0};
    const road = (x, z) => {
      const j = t.nearest(x, z, -1);
      const l = t.lateral(j, x, z);
      return {
        j,
        l,
        near: Math.abs(l) < hw + 1 && Math.abs(t.along(j, x, z)) < 1.5,
        sg: l < 0 ? -1 : 1,
      };
    };
    bays.forEach((b, k) => {
      const O = b.O;
      let x0 = 1e9;
      let x1 = -1e9;
      let z0 = 1e9;
      let z1 = -1e9;
      for (const [x, z] of O) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const bad = {lotLevel: 0, lotFall: 0, lotEdge: 0};
      const nn = {lotLevel: 0, lotFall: 0, lotEdge: 0};
      let off = 0;
      for (let x = Math.ceil(x0 * 2) / 2; x < x1; x += 0.5) {
        for (let z = Math.ceil(z0 * 2) / 2; z < z1; z += 0.5) {
          if (!inO(O, x, z)) continue;
          // Off the corridor tiles the lot lies on the 20 m far ring, which the
          // bake does not grade: counted apart.
          if (!RW.tileAt(x, z)) {
            off++;
            continue;
          }
          const r = road(x, z);
          if (Math.abs(r.l) < hw + 0.45 && Math.abs(t.along(r.j, x, z)) < 1.5) {
            continue;
          }
          const y = gPark(x, z);
          if (!isFinite(y)) continue;
          // Level: the bay lies on the world file's ground (the bake grades the
          // lot into it), not on a shelf or a plinth of its own.
          nn.lotLevel++;
          const e = y - RW.natAt(x, z);
          if (!(Math.abs(e) <= 0.3)) {
            bad.lotLevel++;
            C.lotLevel.push([k, r.j, R2(x), R2(z), R2(e)]);
          }
          // Cross-fall over 2 m across the road (a lot far from any road: its
          // steepest fall), at most 4 % (+0.5 % for the drawn ground).
          const far = Math.abs(r.l) > 40;
          const nx = far ? 1 : t.nx[r.j];
          const nz = far ? 0 : t.nz[r.j];
          const ya = gPark(x + nx, z + nz);
          const yb = gPark(x - nx, z - nz);
          let f = isFinite(ya) && isFinite(yb) ? Math.abs(ya - yb) / 2 : NaN;
          if (far) {
            const yc = gPark(x, z + 1);
            const yd = gPark(x, z - 1);
            if (isFinite(yc) && isFinite(yd) && isFinite(f)) {
              f = Math.hypot(f, (yc - yd) / 2);
            } else {
              f = NaN;
            }
          }
          if (isFinite(f)) {
            nn.lotFall++;
            if (!(f <= 0.045)) {
              bad.lotFall++;
              C.lotFall.push([k, r.j, R2(x), R2(z), R3(f)]);
            }
          }
        }
      }
      // Edge: out from the outline (not where it runs under the road's edge)
      // the ground leaves the bay's edge no steeper than a 1:1.7 batter
      // (15 cm + 0.6 m per metre): no cliff, no ledge, no rim standing up.
      const n = O.length;
      for (let q = 0; q < n; q++) {
        const p = O[q];
        const a = O[(q + n - 1) % n];
        const c = O[(q + 1) % n];
        const dx = c[0] - a[0];
        const dz = c[1] - a[1];
        const L = Math.hypot(dx, dz) || 1;
        const ox = dz / L;
        const oz = -dx / L;
        if (road(p[0], p[1]).near || !RW.tileAt(p[0], p[1])) continue;
        const yb = gPark(p[0] - ox * 0.3, p[1] - oz * 0.3);
        if (!isFinite(yb)) continue;
        nn.lotEdge++;
        let worst = 0;
        for (const d of [0.5, 1, 2, 3]) {
          const g = ground(p[0] + ox * d, p[1] + oz * d);
          if (isFinite(g)) {
            worst = Math.max(worst, Math.abs(g - yb) - (0.15 + 0.6 * d));
          }
        }
        if (worst > 0) {
          bad.lotEdge++;
          C.lotEdge.push([k, R2(p[0]), R2(p[1]), R2(worst)]);
        }
      }
      for (const c of ['lotLevel', 'lotFall', 'lotEdge']) {
        cnt[c] += nn[c];
        per[c].push([k, bad[c], nn[c]]);
      }
      offTiles.push([k, off]);
    });
    // Kerb: none on a side that faces the road. The kerb mesh (rwKerb) is 18
    // vertices per outline segment, its top face from vertex 6 (inner top, on
    // the outline) to vertex 11 (outer top): that is its outward direction.
    for (const m of get('rwKerb')) {
      const p = m.geometry.attributes.position;
      for (let v = 0; v + 17 < p.count; v += 18) {
        const x = p.getX(v + 6);
        const z = p.getZ(v + 6);
        const ox = p.getX(v + 11) - x;
        const oz = p.getZ(v + 11) - z;
        const L = Math.hypot(ox, oz) || 1;
        const r = road(x, z);
        // A lot far off, or past the road's ends: no side faces the road.
        if (Math.abs(r.l) > 40 || Math.abs(t.along(r.j, x, z)) > 1.5) continue;
        cnt.lotKerb++;
        const toward = -((ox / L) * t.nx[r.j] + (oz / L) * t.nz[r.j]) * r.sg;
        if (toward > 0.5) C.lotKerb.push([r.j, R2(x), R2(z), R2(toward)]);
      }
    }
    for (const c of Object.keys(C)) {
      out[c] = {
        pass: cnt[c] > 0 && !C[c].length,
        bad: C[c].length,
        n: cnt[c],
        first: C[c].slice(0, 12),
      };
      // byLot: [lot, bad, points] for every lot.
      if (c !== 'lotKerb') out[c].byLot = per[c];
      // offTiles: [lot, grid points off the corridor tiles].
      if (c === 'lotLevel') out[c].offTiles = offTiles.filter((r) => r[1]);
      if (opts.all) out[c].all = C[c];
    }
  }
  // The walls and rock faces as a rider sees them, and the trees on the
  // ground (R.walls below).
  if (opts.walls !== false && t.def.real) {
    Object.assign(out, R.walls(opts).checks);
  }
  out.ms = Math.round(performance.now() - T0);
  return {
    pass: Object.values(out).every((c) => typeof c !== 'object' || c.pass),
    checks: out,
  };
};

/**
 * Checks walls (type 2: valley parapets, uphill retaining walls) and rock
 * faces (type 3) as a rider sees them, from where a rider can be: cameras on
 * the road (both edges of the asphalt) at 1.2 m and 2.5 m, 6 to 40 m before
 * and after each point. Targets lie inside each run's solid: in the hillside
 * behind a rock face's front where it shows (its own rows: psRockFace
 * userData.feet and userData.show; where it is laid into the ground on
 * purpose the ground is the edge), behind or under a retaining wall, inside
 * a parapet's body, under the foot and under the hillside over the top;
 * every 3 m along a run and at every sample of its first and last four. A
 * ray from a camera to a target is followed through the meshes' own
 * triangles (rwTile, rwVerge, psRoad, rwParking, psWallTop the ground;
 * psWall, psWallCap, psRockFace the dressing; a 2 m cell walk, no
 * raycaster). Each ray is bad when:
 *
 *   through  Nothing drawn stops it before the target: the sky or the far
 *            terrain shows where wall, rock or hill should be.
 *   inside   The first thing it meets is the back of a wall, a cap, the
 *            ground over a wall top or a rock face: looking into a shell.
 *   behind   The first thing it meets lies inside a run's solid (the hill
 *            behind a face or a wall, seen past an open end).
 *   under    On its last 6 m before that it passes more than 10 cm under
 *            the topmost drawn ground: looking under a wall, a bank, a wall
 *            top or the edge of the ground.
 *   fight    It meets a wall or rock face more than 15 cm over the ground
 *            there, and the ground behind it within 3 cm + 0.3 % of the
 *            distance: the ground shows through (slivers of grass through
 *            the rock). Not on a rock triangle that runs into the ground on
 *            purpose (one of its corners laid into it): there the two meet
 *            along a line.
 *
 * And over the meshes themselves:
 *
 *   poke     A rock face's surface where it shows (userData.show: 6 points
 *            per triangle, the tuck over its top and its lowest 30 cm left
 *            out) more than 2 cm under the topmost drawn ground: the
 *            hillside pokes through the face. A face rising out of a buried
 *            toe meets the ground at its first vertex that shows: its 30 cm
 *            count from there.
 *   seam     Thin lines where a run meets the hillside, seen from the road:
 *            rock laid into the ground standing out of it between its
 *            corners, and the wall top drawn through the hill by its
 *            polygon offset (below).
 *   ends     Every run's end close up: cameras on the asphalt's edge and the
 *            verge at 0.6-1.5 m, 2-8 m before and after it, at its foot;
 *            inside, behind, under and through as above, and notch: a slot
 *            between a face's end and a bank past it, the hill behind the
 *            face seen at its foot (below).
 *   trees    Every tree trunk of the corridor stands on the drawn ground:
 *            the drawn ground round its foot (8 points on the trunk's
 *            radius) is nowhere below the trunk's bottom (it does not
 *            float), and no trunk stands on a rock face or a wall (inside a
 *            run, from its barrier line to 1 m past a face's top, over a
 *            retaining wall's top ground, on a parapet; past a retaining
 *            wall's end over its pier and end bank, 1.4 x its height + 1.8 m
 *            along, 6.5 m behind its line).
 *
 * Each class: bad, n and the first few [sample, side, kind, ...];
 * through.byRun lists [side, type, i0, i1, bad] per run.
 *
 * @param {?Object=} opts Optional options: all (true: list every bad ray or
 *     point), notch (the notch check's rise threshold [m], default 0.3).
 * @return {{pass: boolean, checks: !Object}} Whether every class passed,
 *     and each class's result plus wallMs, the run time.
 */
R.walls = function(opts) {
  opts = opts || {};
  const G = window.APEX;
  const t = G.track;
  const sc = G.world.scene;
  const THREE = window.THREE;
  const out = {};
  const N = t.n;
  const hw = t.hw;
  const T0 = performance.now();
  const R2 = (v) => +v.toFixed(2);
  const sgn = (s) => (s ? 1 : -1);
  const CELL = 2;
  const byName = {};
  sc.traverse((o) => {
    if (o.isMesh && !o.isInstancedMesh && o.name && o.visible !== false) {
      (byName[o.name] || (byName[o.name] = [])).push(o);
    }
  });
  const get = (...names) => names.flatMap((n) => byName[n] || []);
  // The runs: a parapet and a retaining wall are runs of their own (as
  // js/passstyle.js draws them).
  const runs = [];
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < N;) {
      const ty = t.barType[s][i];
      if (ty !== 2 && ty !== 3) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < N && t.barType[s][j + 1] === ty &&
             (ty !== 2 || t.wallHold[s][j + 1] === t.wallHold[s][i])) {
        j++;
      }
      if (j - i >= 2) {
        runs.push({
          s,
          ty,
          i0: i,
          i1: j,
          hold: ty === 2 ? t.wallHold[s][i] : 0,
          bad: 0,
        });
      }
      i = j + 1;
    }
  }
  const runAt = new Map();
  runs.forEach((r) => {
    for (let i = r.i0; i <= r.i1; i++) {
      runAt.set(r.s * N + i, r);
    }
  });
  // A rock face's rows: [L (metres from the centre line), y, shows] per
  // vertex, foot first, the tuck over the top last. shows: not laid into the
  // ground on purpose (userData.show; where a mesh does not say, every vertex
  // but the tuck).
  const face = new Map();
  for (const m of get('psRockFace')) {
    const p = m.geometry.attributes.position;
    const F = m.userData.feet || [];
    const M = F.length ? p.count / F.length : 0;
    const SH = m.userData.show;
    F.forEach(([i, s], r) => {
      const row = [];
      for (let k = 0; k < M; k++) {
        const v = r * M + k;
        row.push([
          Math.abs(t.lateral(i, p.getX(v), p.getZ(v))),
          p.getY(v),
          SH ? SH[v] : k < M - 1,
        ]);
      }
      face.set(s * N + i, row);
    });
  }
  // How far out a row's front stands at height y, over the parts of it that
  // show (the tuck left out); null where none shows there.
  const frontL = (row, y) => {
    const K = row.length - 1;
    let L = -1e9;
    if (row[1][2] && y <= row[0][1]) return row[0][0];
    for (let k = 0; k + 1 < K; k++) {
      const [La, ya, a] = row[k];
      const [Lb, yb, b] = row[k + 1];
      if (!a || !b || y < Math.min(ya, yb) || y > Math.max(ya, yb)) continue;
      L = Math.max(
          L,
          Math.abs(yb - ya) < 1e-6 ? Math.max(La, Lb) :
                                     La + (Lb - La) * (y - ya) / (yb - ya));
    }
    return L > -1e9 ? L : null;
  };
  // Whether a point is inside a run's solid, and which run: behind a rock
  // face's front, behind or under a retaining wall, inside a parapet.
  const solid = (x, y, z) => {
    const j = t.nearest(x, z, -1);
    if (Math.abs(t.along(j, x, z)) > 0.75) return null;
    const l = t.lateral(j, x, z);
    const s = l < 0 ? 0 : 1;
    const L = Math.abs(l);
    const r = runAt.get(s * N + j);
    if (!r) return null;
    const bar = t.bar[s][j];
    const py = t.py[j];
    // A rock face: its front between the two rows either side of the point,
    // where both show at that height. Where one of them is laid into the
    // ground there the face dives into the hillside between them, and the
    // hillside is the edge.
    if (r.ty === 3) {
      const u = t.along(j, x, z) / t.ds;
      const ja = u < 0 ? j - 1 : j;
      const jb = ja + 1;
      const w = u < 0 ? 1 + u : u;
      const A = face.get(s * N + ja);
      const B = face.get(s * N + jb);
      if (!A || !B) return null;
      const fa = frontL(A, y);
      const fb = frontL(B, y);
      if (fa === null || fb === null) return null;
      // And the quads of the face between the two rows round that height show
      // at all four corners: where one corner lies in the ground the quad
      // runs into it.
      for (let k = 0; k + 1 < A.length - 1; k++) {
        const lo = Math.min(A[k][1], B[k][1]);
        const hi = Math.max(A[k + 1][1], B[k + 1][1]);
        if (y >= lo && y <= hi &&
            !(A[k][2] && A[k + 1][2] && B[k][2] && B[k + 1][2])) {
          return null;
        }
      }
      // Nor in its top 15 cm, where it turns back into the hillside: the
      // ground over that is the hillside's own top.
      const top = (R) => {
        let h = -1e9;
        for (let k = 1; k < R.length - 1; k++) {
          if (R[k][2]) h = Math.max(h, R[k][1]);
        }
        return h;
      };
      if (y > Math.min(top(A), top(B)) - 0.15) return null;
      // Within 15 cm of its foot the face and the ground meet: there only
      // 30 cm behind it counts.
      const f = fa + (fb - fa) * w;
      const foot = A[0][1] + (B[0][1] - A[0][1]) * w;
      return L > f + (y < foot + 0.15 ? 0.3 : 0.05) && L < f + 4 ? r : null;
    }
    // Past its end: the pier, the bank.
    const al = t.along(j, x, z);
    if ((j === r.i1 && al > 0) || (j === r.i0 && al < 0)) return null;
    // The wall's top between its samples, interpolated as the face and the
    // ground over it are drawn. Not the next sample's top: where the top
    // falls toward a retaining wall's end, from one sample to the next, that
    // lies lower than the point between them.
    const jn = Math.max(r.i0, Math.min(r.i1, j + (al < 0 ? -1 : 1)));
    const f = Math.min(1, Math.abs(al) / t.ds);
    const wh = t.wallH[s][j] + (t.wallH[s][jn] - t.wallH[s][j]) * f;
    const top = py + (t.py[jn] - py) * f + wh;
    if (r.hold) {
      return L > bar + 0.06 * wh + 0.1 && L < bar + 4 && y > py - 0.4 &&
              y < top - 0.08 ?
          r :
          null;
    }
    return L > bar + 0.08 && L < bar + 0.32 && y > py - 0.3 && y < top - 0.08 ?
        r :
        null;
  };
  // The cells the rays can cross: 25 m either side of the road, 45 samples
  // round every run.
  const keep = new Set();
  const ck = (cx, cz) => (cx + 50000) * 100000 + cz + 50000;
  for (const r of runs) {
    for (let i = Math.max(0, r.i0 - 45); i <= Math.min(N - 1, r.i1 + 45); i++) {
      for (let d = -25; d <= 25; d += 1) {
        const x = t.px[i] + t.nx[i] * d;
        const z = t.pz[i] + t.nz[i] * d;
        for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          keep.add(
              ck(Math.floor((x + ox) / CELL), Math.floor((z + oz) / CELL)));
        }
      }
    }
  }
  // The triangles (TR): a, e1 = b - a, e2 = c - a and the kind (TK: 0 ground,
  // front side only; 1 ground drawn both sides; 2 wall; 3 cap; 4 rock). OF:
  // its mesh's polygon offset factor; MIX: a rock triangle with a corner laid
  // into the ground.
  const KIND = {
    rwTile: 0,
    rwVerge: 0,
    psRoad: 0,
    rwParking: 0,
    psWallTop: 1,
    psWall: 2,
    psWallCap: 3,
    psRockFace: 4,
  };
  const KN = ['ground', 'wallTop', 'wall', 'cap', 'rock'];
  const TR = [];
  const TK = [];
  const MIX = [];
  const OF = [];
  const cells = new Map();
  const v = new THREE.Vector3();
  for (const [name, kind] of Object.entries(KIND)) {
    for (const m of get(name)) {
      m.updateMatrixWorld();
      const pos = m.geometry.attributes.position;
      const ix = m.geometry.index;
      const n = ix ? ix.count : pos.count;
      const SH = kind === 4 && m.userData.show;
      const W = new Float64Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld);
        W[k * 3] = v.x;
        W[k * 3 + 1] = v.y;
        W[k * 3 + 2] = v.z;
      }
      for (let q = 0; q < n; q += 3) {
        const a = (ix ? ix.getX(q) : q) * 3;
        const b = (ix ? ix.getX(q + 1) : q + 1) * 3;
        const c = (ix ? ix.getX(q + 2) : q + 2) * 3;
        const i0 = Math.floor(Math.min(W[a], W[b], W[c]) / CELL);
        const i1 = Math.floor(Math.max(W[a], W[b], W[c]) / CELL);
        const j0 = Math.floor(Math.min(W[a + 2], W[b + 2], W[c + 2]) / CELL);
        const j1 = Math.floor(Math.max(W[a + 2], W[b + 2], W[c + 2]) / CELL);
        let any = false;
        for (let p = i0; p <= i1 && !any; p++) {
          for (let r = j0; r <= j1; r++) {
            if (keep.has(ck(p, r))) {
              any = true;
              break;
            }
          }
        }
        if (!any) continue;
        const k = TK.length;
        TK.push(kind);
        OF.push(m.material.polygonOffset ? m.material.polygonOffsetFactor : 0);
        MIX.push(SH && !(SH[a / 3] && SH[b / 3] && SH[c / 3]) ? 1 : 0);
        TR.push(
            W[a], W[a + 1], W[a + 2], W[b] - W[a], W[b + 1] - W[a + 1],
            W[b + 2] - W[a + 2], W[c] - W[a], W[c + 1] - W[a + 1],
            W[c + 2] - W[a + 2]);
        for (let p = i0; p <= i1; p++) {
          for (let r = j0; r <= j1; r++) {
            const key = ck(p, r);
            if (keep.has(key)) {
              (cells.get(key) || cells.set(key, []).get(key)).push(k);
            }
          }
        }
      }
    }
  }
  const T9 = Float64Array.from(TR);
  const seen = new Int32Array(TK.length);
  let stamp = 0;
  // Every triangle a ray from o along unit d meets up to tmax: [t, triangle,
  // front], nearest first. The cell walk stops once a hit that is seen (a
  // front face, or any face of a mesh drawn from both sides) lies inside the
  // cells walked so far.
  const cast = (o, d, tmax) => {
    const hits = [];
    stamp++;
    let cx = Math.floor(o[0] / CELL);
    let cz = Math.floor(o[2] / CELL);
    const sx = d[0] > 0 ? 1 : -1;
    const sz = d[2] > 0 ? 1 : -1;
    const tdx = d[0] ? Math.abs(CELL / d[0]) : Infinity;
    const tdz = d[2] ? Math.abs(CELL / d[2]) : Infinity;
    let tmx = d[0] ? ((d[0] > 0 ? (cx + 1) * CELL - o[0] : o[0] - cx * CELL) /
                      Math.abs(d[0])) :
                     Infinity;
    let tmz = d[2] ? ((d[2] > 0 ? (cz + 1) * CELL - o[2] : o[2] - cz * CELL) /
                      Math.abs(d[2])) :
                     Infinity;
    let tc = 0;
    let best = Infinity;
    for (let guard = 0; tc <= tmax && guard < 400; guard++) {
      const L = cells.get(ck(cx, cz));
      if (L) {
        for (const k of L) {
          if (seen[k] === stamp) continue;
          seen[k] = stamp;
          const q = k * 9;
          const e1x = T9[q + 3];
          const e1y = T9[q + 4];
          const e1z = T9[q + 5];
          const e2x = T9[q + 6];
          const e2y = T9[q + 7];
          const e2z = T9[q + 8];
          const px = d[1] * e2z - d[2] * e2y;
          const py = d[2] * e2x - d[0] * e2z;
          const pz = d[0] * e2y - d[1] * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det;
          const tx = o[0] - T9[q];
          const ty = o[1] - T9[q + 1];
          const tz = o[2] - T9[q + 2];
          const u = (tx * px + ty * py + tz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y;
          const qy = tz * e1x - tx * e1z;
          const qz = tx * e1y - ty * e1x;
          const w = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
          if (w < 0 || u + w > 1) continue;
          const th = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (th < 1e-4 || th > tmax) continue;
          const front = det > 0;
          hits.push([th, k, front]);
          if ((front || TK[k] > 0) && th < best) best = th;
        }
      }
      const tExit = Math.min(tmx, tmz);
      if (best <= tExit) break;
      if (tmx < tmz) {
        cx += sx;
        tc = tmx;
        tmx += tdx;
      } else {
        cz += sz;
        tc = tmz;
        tmz += tdz;
      }
    }
    // Nearest first; where two triangles meet the ray at the same point (an
    // edge), the one facing it first.
    return hits.sort(
        (p, q) => (Math.abs(p[0] - q[0]) < 1e-3 ? q[2] - p[2] : p[0] - q[0]));
  };
  // The topmost drawn ground over a point: gIdx with the wall tops (for
  // "under"), gIdx0 the ground alone (meant for "seam"; unused now).
  const mkIdx = (maxKind) => {
    const P = [];
    const C = new Map();
    for (let k = 0; k < TK.length; k++) {
      if (TK[k] > maxKind) continue;
      const q = k * 9;
      const ax = T9[q];
      const az = T9[q + 2];
      const bx = ax + T9[q + 3];
      const bz = az + T9[q + 5];
      const cx = ax + T9[q + 6];
      const cz = az + T9[q + 8];
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-9) continue;
      const id = P.length / 11;
      P.push(
          ax, T9[q + 1], az, bx, T9[q + 1] + T9[q + 4], bz, cx,
          T9[q + 1] + T9[q + 7], cz, den, 0);
      for (let p = Math.floor(Math.min(ax, bx, cx) / CELL);
           p <= Math.floor(Math.max(ax, bx, cx) / CELL); p++) {
        for (let r = Math.floor(Math.min(az, bz, cz) / CELL);
             r <= Math.floor(Math.max(az, bz, cz) / CELL); r++) {
          (C.get(ck(p, r)) || C.set(ck(p, r), []).get(ck(p, r))).push(id);
        }
      }
    }
    const T = Float64Array.from(P);
    return (x, z) => {
      const L = C.get(ck(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!L) return NaN;
      let best = NaN;
      for (const id of L) {
        const o = id * 11;
        const ax = T[o];
        const az = T[o + 2];
        const bx = T[o + 3];
        const bz = T[o + 5];
        const cx = T[o + 6];
        const cz = T[o + 8];
        const den = T[o + 9];
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
        const w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
        const s = 1 - u - w;
        if (u < -1e-6 || w < -1e-6 || s < -1e-6) continue;
        const y = u * T[o + 1] + w * T[o + 4] + s * T[o + 7];
        if (!(y <= best)) best = y;
      }
      return best;
    };
  };
  const gIdx = mkIdx(1);
  const gIdx0 = mkIdx(0);
  const P3 = (i, s, L, y) =>
      [t.px[i] + t.nx[i] * sgn(s) * L, y, t.pz[i] + t.nz[i] * sgn(s) * L];
  // The targets of a run at sample i: [kind, point] inside its solid.
  const targets = (r, i) => {
    const s = r.s;
    const bar = t.bar[s][i];
    const py = t.py[i];
    const T = [];
    if (r.ty === 3) {
      const row = face.get(s * N + i);
      if (!row) return T;
      const K = row.length - 1;
      let top = -1e9;
      for (let k = 0; k < K; k++) {
        if (row[k][2]) top = Math.max(top, row[k][1]);
      }
      const y0 = row[0][1];
      // Behind the face, in the hillside: from 30 cm behind its front on
      // until 20 cm under the drawn ground.
      for (const f of [0.08, 0.3, 0.55, 0.8, 0.97]) {
        const y = y0 + (top - y0) * f;
        const L = frontL(row, y);
        if (L === null) continue;
        for (let d = L + 0.3; d < L + 6; d += 0.1) {
          const q = P3(i, s, d, y);
          const g = gIdx(q[0], q[2]);
          if (g > y + 0.2) {
            T.push(['face', q]);
            break;
          }
        }
      }
      // Under the foot, where the face's lowest layer shows: under the ground
      // there.
      if (row[1][2]) {
        const q = P3(i, s, row[0][0] + 0.25, 0);
        const g = gIdx(q[0], q[2]);
        q[1] = Math.min(y0, isFinite(g) ? g : y0) - 0.15;
        T.push(['foot', q]);
      }
      const q = P3(i, s, row[K][0] + 0.4, 0);
      const g = gIdx(q[0], q[2]);
      if (isFinite(g)) {
        q[1] = g - 0.3;
        T.push(['top', q]);
      }
    } else if (r.hold) {
      const wh = t.wallH[s][i];
      for (const f of [0.15, 0.5, 0.85]) {
        T.push(['face', P3(i, s, bar + 0.06 * wh + 0.4, py + wh * f)]);
      }
      T.push(['foot', P3(i, s, bar + 0.3, py - 0.25)]);
      const q = P3(i, s, bar + 1.6, 0);
      const g = gIdx(q[0], q[2]);
      if (isFinite(g)) {
        q[1] = Math.min(g - 0.3, py + wh - 0.15);
        T.push(['top', q]);
      }
    } else {
      const wh = t.wallH[s][i];
      for (const f of [0.25, 0.75]) {
        T.push(['face', P3(i, s, bar + 0.2, py + wh * f)]);
      }
      T.push(['foot', P3(i, s, bar + 0.2, py - 0.2)]);
    }
    return T;
  };
  // Internals, to follow a single ray by hand.
  R._dbg = {cast, solid, targets, gIdx, runs, TK, MIX, T9, face};
  const C = {through: [], inside: [], behind: [], under: [], fight: []};
  let nRays = 0;
  const CAMS = [-40, -22, -10, -5, 5, 10, 22, 40];
  for (const r of runs) {
    const list = [];
    for (let i = r.i0; i <= r.i1; i++) {
      if (i - r.i0 < 4 || r.i1 - i < 4 || (i - r.i0) % 3 === 0) list.push(i);
    }
    for (const i of list) {
      for (const [kind, P] of targets(r, i)) {
        for (const dc of CAMS) {
          const c = i + dc;
          if (c < 0 || c > N - 1) continue;
          for (const lat of [-(hw - 0.4), hw - 0.4]) {
            for (const h of [1.2, 2.5]) {
              const cx = t.px[c] + t.nx[c] * lat;
              const cz = t.pz[c] + t.nz[c] * lat;
              const o = [cx, t.roadY(cx, cz, c) + h, cz];
              const dx = P[0] - o[0];
              const dy = P[1] - o[1];
              const dz = P[2] - o[2];
              const len = Math.hypot(dx, dy, dz);
              if (len > 60) continue;
              const d = [dx / len, dy / len, dz / len];
              nRays++;
              const hits = cast(o, d, len + 0.5);
              const first = hits.find(([, k, f]) => f || TK[k] > 0);
              const rec = (cl, ...x) => {
                C[cl].push([i, r.s, r.ty, kind, dc, R2(lat), h, ...x]);
                r.bad++;
              };
              // The first thing seen may lie past the target only if the target
              // was not inside anything: it always is.
              if (!first || first[0] > len + 0.02) {
                rec('through', first ? KN[TK[first[1]]] : 'none');
                continue;
              }
              const [th, k, front] = first;
              const kd = TK[k];
              if (!front) {
                rec('inside', KN[kd]);
                continue;
              }
              // Ground just in front of rock that runs into it on purpose (a
              // triangle with a corner laid into the ground, within a metre
              // behind) is that ground, not the hillside behind the face.
              if (kd < 2) {
                const q = [
                  o[0] + d[0] * th,
                  o[1] + d[1] * th,
                  o[2] + d[2] * th,
                ];
                const sr = solid(q[0], q[1], q[2]);
                if (sr &&
                    !hits.some(([u, k2]) => u > th && u < th + 1 && MIX[k2])) {
                  rec('behind', KN[kd], sr.ty, sr.i0);
                  continue;
                }
              }
              let under = false;
              for (let u = Math.max(0, th - 6); u < th - 0.05; u += 0.2) {
                const x = o[0] + d[0] * u;
                const y = o[1] + d[1] * u;
                const z = o[2] + d[2] * u;
                const g = gIdx(x, z);
                if (g - y > 0.1) {
                  under = true;
                  break;
                }
              }
              if (under) {
                rec('under', KN[kd]);
                continue;
              }
              // fight: not where the face meets the ground (its lowest 15 cm
              // over the ground under it).
              if (kd >= 2 && !MIX[k]) {
                const x = o[0] + d[0] * th;
                const z = o[2] + d[2] * th;
                if (o[1] + d[1] * th - gIdx(x, z) > 0.15) {
                  const g =
                      hits.find(([u, q, f]) => u > th && TK[q] === 0 && f);
                  if (g && g[0] - th < 0.03 + 0.003 * th) {
                    rec('fight', KN[kd], R2(g[0] - th));
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  for (const c of Object.keys(C)) {
    out[c] = {
      pass: !C[c].length,
      bad: C[c].length,
      n: nRays,
      first: C[c].slice(0, 10),
    };
  }
  if (opts.all) {
    for (const c of Object.keys(C)) {
      out[c].all = C[c];
    }
  }
  out.through.byRun =
      runs.filter((r) => r.bad).map((r) => [r.s, r.ty, r.i0, r.i1, r.bad]);
  // Checks poke: the rock face's own surface over the topmost drawn ground.
  {
    const bad = [];
    let n = 0;
    for (const m of get('psRockFace')) {
      const p = m.geometry.attributes.position;
      const ix = m.geometry.index;
      const F = m.userData.feet || [];
      const M = F.length ? p.count / F.length : 0;
      const SH = m.userData.show;
      if (!M) continue;
      for (let q = 0; q < ix.count; q += 3) {
        const A = ix.getX(q);
        const B = ix.getX(q + 1);
        const Cc = ix.getX(q + 2);
        if (A % M === M - 1 || B % M === M - 1 || Cc % M === M - 1) continue;
        // Where the face is laid into the ground on purpose: not shown.
        if (SH && !(SH[A] && SH[B] && SH[Cc])) continue;
        // Where a row's foot lies buried and its face rises out of the toe,
        // it meets the ground at its first vertex that shows. Each corner's
        // own row's foot, taken at the point as the generator takes it, not
        // corner A's alone.
        const footOf = (v) => {
          const r0 = Math.floor(v / M) * M;
          if (SH && !SH[r0]) {
            for (let k = 1; k < M - 1; k++) {
              if (SH[r0 + k]) return p.getY(r0 + k);
            }
          }
          return p.getY(r0);
        };
        const [i, s] = F[Math.floor(A / M)];
        const fA = footOf(A);
        const fB = footOf(B);
        const fC = footOf(Cc);
        for (const [a, b, c] of [
                 [1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2],
                 [0.2, 0.2, 0.6], [0.5, 0.5, 0], [0, 0.5, 0.5]]) {
          const x = p.getX(A) * a + p.getX(B) * b + p.getX(Cc) * c;
          const y = p.getY(A) * a + p.getY(B) * b + p.getY(Cc) * c;
          const z = p.getZ(A) * a + p.getZ(B) * b + p.getZ(Cc) * c;
          if (y - (fA * a + fB * b + fC * c) < 0.3) continue;
          const g = gIdx(x, z);
          if (!isFinite(g)) continue;
          n++;
          if (g > y + 0.02) bad.push([i, s, A % M, R2(g - y)]);
        }
      }
    }
    out.poke = {pass: !bad.length, bad: bad.length, n, first: bad.slice(0, 10)};
  }
  // Checks trees: on the drawn ground, off the faces and walls.
  {
    const m4 = new THREE.Matrix4();
    const pv = new THREE.Vector3();
    const sv = new THREE.Vector3();
    const qv = new THREE.Quaternion();
    const RW = AX.RealWorld.of(t);
    const bad = [];
    const on = [];
    let n = 0;
    const drawn = (x, z) => {
      const g = gIdx(x, z);
      return isFinite(g) ? g : RW.drawnAt(x, z);
    };
    sc.traverse((o) => {
      if (!o.isInstancedMesh ||
          !/^(ps(Pine|Leaf)|fl(Fir|Beech|Sycamore))$/.test(o.name)) {
        return;
      }
      // The trunk: the geometry's vertices near its bottom (within 0.3 in the
      // geometry's own units, before the instance's scale) give its radius.
      const p = o.geometry.attributes.position;
      let y0 = Infinity;
      for (let k = 0; k < p.count; k++) {
        y0 = Math.min(y0, p.getY(k));
      }
      let rad = 0;
      for (let k = 0; k < p.count; k++) {
        if (p.getY(k) < y0 + 0.3) {
          rad = Math.max(rad, Math.hypot(p.getX(k), p.getZ(k)));
        }
      }
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, m4);
        m4.decompose(pv, qv, sv);
        if (!RW.inCorridor(pv.x, pv.z)) continue;
        const j = t.nearest(pv.x, pv.z, -1);
        const l = t.lateral(j, pv.x, pv.z);
        if (Math.abs(l) > 40) continue;
        n++;
        const bottom = pv.y + y0 * sv.y;
        const r = rad * sv.x;
        let low = Infinity;
        for (let a = 0; a < 8; a++) {
          low = Math.min(
              low,
              drawn(
                  pv.x + Math.cos(a * 0.785) * r,
                  pv.z + Math.sin(a * 0.785) * r));
        }
        if (bottom > low + 0.02) bad.push([j, R2(l), o.name, R2(bottom - low)]);
        const s = l < 0 ? 0 : 1;
        const rr = runAt.get(s * N + j);
        // On a run: a rock face out to a metre past its top; a retaining wall
        // the ground over its top (to 6.5 m behind bar); a parapet its own
        // body.
        if (rr && Math.abs(t.along(j, pv.x, pv.z)) < 1.5) {
          const row = rr.ty === 3 ? face.get(s * N + j) : null;
          const topL = row ? row[row.length - 1][0] + 1 :
                             t.bar[s][j] + (rr.hold ? 6.5 : 0.9);
          if (Math.abs(l) > t.bar[s][j] - 0.3 && Math.abs(l) < topL) {
            on.push([j, s, rr.ty, R2(l), o.name]);
          }
        }
        // Nor past a retaining wall's end, over its pier and end bank (1.4 x
        // its height + 0.3 m along the road) and a metre and a half more,
        // from its barrier line to 6.5 m behind it, from the end itself
        // whichever leg is nearer: a trunk right behind the pier. 1.4 and 0.3
        // are js/passstyle.js END_A and its + 0.3 m: change them together.
        else {
          for (const r of runs) {
            if (r.ty !== 2 || !r.hold) continue;
            for (const [e, dir] of [[r.i0, -1], [r.i1, 1]]) {
              const a = t.along(e, pv.x, pv.z) * dir;
              const L = t.lateral(e, pv.x, pv.z) * sgn(r.s);
              if (a > 0 && a < 1.4 * t.wallH[r.s][e] + 0.3 + 1.5 &&
                  L > t.bar[r.s][e] - 0.3 && L < t.bar[r.s][e] + 6.5) {
                on.push([e, r.s, 'end', R2(a), R2(L), o.name]);
              }
            }
          }
        }
      }
    });
    out.trees = {
      pass: n > 0 && !bad.length && !on.length,
      bad: bad.length,
      n,
      onRun: on.length,
      first: bad.slice(0, 10),
      firstOn: on.slice(0, 5),
    };
    if (opts.all) out.trees.all = bad;
  }
  // Checks seam: thin lines where rock laid into the ground or a wall's end
  // meets the hillside, seen from the road. Two kinds:
  //   rock     A rock face triangle laid into the ground on purpose (none of
  //            its corners above the foot shows: a row sunk at the end of a
  //            run or under a grassy slope) standing more than 2 cm out of
  //            the drawn ground between its corners: its straight edges over
  //            a hillside that bends between them (the foot climbing the
  //            slope past a run's end: a dark sliver down it).
  //   wallTop  The ground over a retaining wall round its ends (the strip
  //            over its last metres, the end bank past them) hidden behind
  //            the hillside, but by less than the reach of its own polygon
  //            offset: the depth test draws it through the hill anyway, a
  //            dashed dark hairline along the bank's top beside the pier. The
  //            reach along the ray is the offset factor times the depth the
  //            surface spans over one pixel there (60 degrees over 720 px),
  //            less the ground's own:
  //            |F| * distance * pixel * tan(angle between ray and normal).
  // The wallTop half is only a regression guard for the wall-top
  // polygonOffset factor (with factor 0 it passes vacuously); the rock half
  // is the geometric check. Each point counts once a camera on the road (as
  // above, at the nearest sample) sees it: nothing else first on its ray.
  {
    const bad = {rock: [], wallTop: []};
    const PIX = (60 * Math.PI / 180) / 720;
    let nR = 0;
    let nB = 0;
    const seenFrom = (P, i, test) => {
      for (const dc of CAMS) {
        const c = i + dc;
        if (c < 0 || c > N - 1) continue;
        for (const lat of [-(hw - 0.4), hw - 0.4]) {
          for (const h of [1.2, 2.5]) {
            const cx = t.px[c] + t.nx[c] * lat;
            const cz = t.pz[c] + t.nz[c] * lat;
            const o = [cx, t.roadY(cx, cz, c) + h, cz];
            const dx = P[0] - o[0];
            const dy = P[1] - o[1];
            const dz = P[2] - o[2];
            const len = Math.hypot(dx, dy, dz);
            if (len > 60) continue;
            const d = [dx / len, dy / len, dz / len];
            const first =
                cast(o, d, len + 0.5).find(([, k, f]) => f || TK[k] > 0);
            if (test(first, len, d)) return [dc, R2(lat), h];
          }
        }
      }
      return null;
    };
    // The angle term of a triangle's polygon offset along a ray: tan of the
    // angle between the ray and its normal.
    const tanAt = (k, d) => {
      const q = k * 9;
      const nx = T9[q + 4] * T9[q + 8] - T9[q + 5] * T9[q + 7];
      const ny = T9[q + 5] * T9[q + 6] - T9[q + 3] * T9[q + 8];
      const nz = T9[q + 3] * T9[q + 7] - T9[q + 4] * T9[q + 6];
      const c = Math.max(
          0.02,
          Math.abs(nx * d[0] + ny * d[1] + nz * d[2]) / Math.hypot(nx, ny, nz));
      return Math.sqrt(1 - c * c) / c;
    };
    // Points no more than 0.3 m apart over each triangle.
    const grid = (n) => {
      const G = [];
      for (let a = 0; a <= n; a++) {
        for (let b = 0; b <= n - a; b++) {
          G.push([a / n, b / n, (n - a - b) / n]);
        }
      }
      return G;
    };
    const GR = [];
    for (const m of get('psRockFace')) {
      const p = m.geometry.attributes.position;
      const ix = m.geometry.index;
      const F = m.userData.feet || [];
      const M = F.length ? p.count / F.length : 0;
      const SH = m.userData.show;
      if (!M || !SH) continue;
      for (let q = 0; q < ix.count; q += 3) {
        // Something above its foot shows: it is the face.
        const V = [ix.getX(q), ix.getX(q + 1), ix.getX(q + 2)];
        if (V.some((u) => u % M > 0 && SH[u])) continue;
        const [i, s] = F[Math.floor(V[0] / M)];
        let worst = 0;
        let at = null;
        let e = 0;
        for (let n = 0; n < 3; n++) {
          const u = V[n];
          const w = V[(n + 1) % 3];
          e = Math.max(
              e,
              Math.hypot(
                  p.getX(u) - p.getX(w), p.getY(u) - p.getY(w),
                  p.getZ(u) - p.getZ(w)));
        }
        const n = Math.min(40, Math.max(4, Math.ceil(e / 0.3)));
        for (const [a, b, c] of GR[n] || (GR[n] = grid(n))) {
          const x = p.getX(V[0]) * a + p.getX(V[1]) * b + p.getX(V[2]) * c;
          const y = p.getY(V[0]) * a + p.getY(V[1]) * b + p.getY(V[2]) * c;
          const z = p.getZ(V[0]) * a + p.getZ(V[1]) * b + p.getZ(V[2]) * c;
          const g = gIdx(x, z);
          nR++;
          if (isFinite(g) && y - g > Math.max(0.02, worst)) {
            worst = y - g;
            at = [x, y, z];
          }
        }
        if (!at) continue;
        const cam =
            seenFrom(at, i, (first, len) => !first || first[0] > len - 0.03);
        if (cam) {
          bad.rock.push(
              [i, s, V.map((u) => u % M).join('/'), R2(worst), ...cam]);
        }
      }
    }
    // The wall top round a retaining wall's ends (its strip over the wall's
    // last metres, the end bank past them): wall-top triangles within 9 m of
    // a run's first or last sample along the road, out to 8 m behind the
    // barrier line.
    const ends = [];
    for (const r of runs) {
      if (r.ty === 2 && r.hold) ends.push([r.s, r.i0, -1], [r.s, r.i1, 1]);
    }
    for (let k = 0; k < TK.length; k++) {
      if (TK[k] !== 1) continue;
      const q = k * 9;
      const cx = T9[q] + (T9[q + 3] + T9[q + 6]) / 3;
      const cz = T9[q + 2] + (T9[q + 5] + T9[q + 8]) / 3;
      const e = ends.find(([s, i, dir]) => {
        const al = t.along(i, cx, cz) * dir;
        const L = t.lateral(i, cx, cz) * sgn(s);
        return al > -9 && al < 9 && L > t.bar[s][i] - 0.2 &&
            L < t.bar[s][i] + 8;
      });
      if (!e) continue;
      for (const [a, b] of [
               [1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) {
        const P = [
          T9[q] + T9[q + 3] * a + T9[q + 6] * b,
          T9[q + 1] + T9[q + 4] * a + T9[q + 7] * b,
          T9[q + 2] + T9[q + 5] * a + T9[q + 8] * b,
        ];
        nB++;
        const cam = seenFrom(
            P, e[1],
            (first, len, d) => first && TK[first[1]] === 0 &&
                len - first[0] > 0.002 &&
                len - first[0] < Math.abs(OF[k]) * len * PIX * tanAt(k, d) -
                        Math.abs(OF[first[1]]) * first[0] * PIX *
                            tanAt(first[1], d));
        if (cam) {
          bad.wallTop.push([
            e[1],
            e[0],
            R2(t.along(e[1], P[0], P[2]) * e[2]),
            R2(t.lateral(e[1], P[0], P[2]) * sgn(e[0])),
            ...cam,
          ]);
        }
      }
    }
    out.seam = {
      pass: !bad.rock.length && !bad.wallTop.length,
      bad: bad.rock.length + bad.wallTop.length,
      rock: bad.rock.length,
      wallTop: bad.wallTop.length,
      n: nR + nB,
      first: [...bad.rock.slice(0, 6), ...bad.wallTop.slice(0, 6)],
    };
    if (opts.all) out.seam.all = bad;
  }
  // Checks ends: every run's end close up, as a rider passing it sees it.
  // Cameras on the asphalt's edge (30 cm in) and on the verge (40 cm out,
  // where there is one in front of the barrier) at 0.6, 1 and 1.5 m, 2 to 8 m
  // before and after the end, look at its foot: points just past the end
  // (0.5 to 2.5 m along, 0.3 and 0.8 m behind the face's line, 0.3 to 1.6 m
  // over its foot). A rock run's end is its last row where any of the face
  // shows (past it the rows lie in the ground on purpose). The first thing a
  // ray meets is judged as above (inside, behind, under; through where it
  // misses everything though its target lies under the drawn ground), and
  //   notch  Ground within 1.5 m past the end set back more than 25 cm behind
  //          the line of the face (or a retaining wall) there, at a height
  //          where the face shows, with the ground on that line one or two
  //          samples further on standing 30 cm or more over it (each against
  //          the road's own height at its sample, not the road's climb): a
  //          recess between the face's end and a bank or hillside coming out
  //          past it, the hill behind the face seen in a slot at its foot
  //          (the dark notch beside rock run 201-234's end, s 232, side 1).
  //          A face that ends where the hillside turns gentle, open ground
  //          past it, is not one.
  {
    const C2 = {inside: [], behind: [], through: [], under: [], notch: []};
    const NOTCH = opts.notch ?? 0.3;
    let n = 0;
    const shows = (s, i) => {
      const row = face.get(s * N + i);
      return !!row && row.slice(1, -1).some((q) => q[2]);
    };
    const clamp0 = (i) => Math.max(0, Math.min(N - 1, i));
    // The point [x, z] at fractional sample u on side s, L out from the
    // centre line.
    const atU = (u, s, L) => {
      const a = clamp0(Math.floor(u));
      const b = clamp0(a + 1);
      const f = u - Math.floor(u);
      const A = P3(a, s, L, 0);
      const B = P3(b, s, L, 0);
      return [A[0] + (B[0] - A[0]) * f, A[2] + (B[2] - A[2]) * f];
    };
    for (const r of runs) {
      for (const dir of [-1, 1]) {
        const s = r.s;
        const sg = sgn(s);
        const far = dir > 0 ? r.i0 : r.i1;
        let ie = dir > 0 ? r.i1 : r.i0;
        let frontAt;
        let yF;
        let yTop;
        if (r.ty === 3) {
          while (ie !== far && !shows(s, ie)) {
            ie -= dir;
          }
          if (!shows(s, ie)) continue;
          const row = face.get(s * N + ie);
          frontAt = (y) => frontL(row, y);
          yF = row[0][1];
          yTop = -1e9;
          for (let k = 1; k < row.length - 1; k++) {
            if (row[k][2]) yTop = Math.max(yTop, row[k][1]);
          }
        } else {
          const wh = t.wallH[s][ie];
          const bar = t.bar[s][ie];
          yF = t.py[ie];
          yTop = yF + wh;
          // A parapet stands on the valley side: no hillside past its end.
          frontAt = r.hold ? (y) => bar + 0.06 * wh : null;
        }
        // The targets: just past the end, behind the face's line.
        const T = [];
        for (const du of [0.5, 1, 1.5, 2.5]) {
          for (const dl of [0.3, 0.8]) {
            for (const dy of [0.3, 0.9, 1.6]) {
              const y = yF + dy;
              if (y > yTop - 0.1) continue;
              const L = (frontAt ? frontAt(y) : null) ?? t.bar[s][ie] + 0.2;
              const [x, z] = atU(ie + du * dir, s, L + dl);
              T.push([x, y, z]);
            }
          }
        }
        for (const P of T) {
          for (const side of [-1, 1]) {
            for (const dc of [2, 3, 4, 6, 8]) {
              const c = ie + side * dc;
              if (c < 0 || c > N - 1) continue;
              const lats = [t.hw - 0.3];
              if (t.bar[s][c] > t.hw + 0.9) lats.push(t.hw + 0.4);
              for (const lat of lats) {
                for (const h of [0.6, 1, 1.5]) {
                  const cx = t.px[c] + t.nx[c] * sg * lat;
                  const cz = t.pz[c] + t.nz[c] * sg * lat;
                  const o = [
                    cx,
                    (lat < t.hw ? t.roadY(cx, cz, c) :
                                  t.groundAt(c, sg * lat)) +
                        h,
                    cz,
                  ];
                  const dx = P[0] - o[0];
                  const dy = P[1] - o[1];
                  const dz = P[2] - o[2];
                  const len = Math.hypot(dx, dy, dz);
                  const d = [dx / len, dy / len, dz / len];
                  n++;
                  const hits = cast(o, d, len + 6);
                  const first = hits.find(([, k, f]) => f || TK[k] > 0);
                  const rec = (cl, ...x) => {
                    C2[cl].push([ie, s, r.ty, side * dc, R2(lat), h, ...x]);
                    r.bad++;
                  };
                  if (!first) {
                    if (gIdx(P[0], P[2]) > P[1] + 0.05) rec('through', 'none');
                    continue;
                  }
                  const [th, k, front] = first;
                  const kd = TK[k];
                  const q = [
                    o[0] + d[0] * th,
                    o[1] + d[1] * th,
                    o[2] + d[2] * th,
                  ];
                  if (!front) {
                    rec('inside', KN[kd]);
                    continue;
                  }
                  if (kd < 2) {
                    const sr = solid(q[0], q[1], q[2]);
                    if (sr &&
                        !hits.some(
                            ([u, k2]) => u > th && u < th + 1 && MIX[k2])) {
                      rec('behind', KN[kd], sr.ty, sr.i0);
                      continue;
                    }
                  }
                  let under = false;
                  for (let u = Math.max(0, th - 6); u < th - 0.05; u += 0.2) {
                    const g = gIdx(o[0] + d[0] * u, o[2] + d[2] * u);
                    if (g - (o[1] + d[1] * u) > 0.1) {
                      under = true;
                      break;
                    }
                  }
                  if (under) {
                    rec('under', KN[kd]);
                    continue;
                  }
                  // notch: ground behind the end's face line, with the ground
                  // past it coming out over that line again.
                  if (kd < 2 && frontAt) {
                    const j = t.nearest(q[0], q[2], ie);
                    const l = t.lateral(j, q[0], q[2]);
                    if ((l < 0 ? 0 : 1) !== s) continue;
                    const u = (j - ie + t.along(j, q[0], q[2]) / t.ds) * dir;
                    if (u < -0.25 || u > 1.5) continue;
                    const fE = frontAt(q[1]);
                    if (fE === null || q[1] < yF + 0.1 || q[1] > yTop - 0.2 ||
                        Math.abs(l) < fE + 0.25) {
                      continue;
                    }
                    let rise = -1e9;
                    for (let j2 = 1; j2 <= 2; j2++) {
                      const jj = clamp0(j + j2 * dir);
                      const Q = P3(jj, s, fE, 0);
                      const g = gIdx(Q[0], Q[2]);
                      if (g === g) {
                        rise =
                            Math.max(rise, (g - t.py[jj]) - (q[1] - t.py[j]));
                      }
                    }
                    if (rise > NOTCH) {
                      rec('notch', KN[kd], R2(u), R2(Math.abs(l) - fE),
                          R2(q[1] - yF), R2(rise));
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const nb = Object.values(C2).reduce((a, b) => a + b.length, 0);
    const ends = [
      ...new Set(Object.values(C2).flat().map((b) => b[1] + '/' + b[0])),
    ];
    out.ends = {
      pass: !nb,
      bad: nb,
      n,
      ...Object.fromEntries(Object.entries(C2).map(([c, l]) => [c, l.length])),
      atEnds: ends.slice(0, 20),
      first: Object.values(C2).flatMap((l) => l.slice(0, 4)),
    };
    if (opts.all) out.ends.all = C2;
  }
  out.wallMs = Math.round(performance.now() - T0);
  return {
    pass: Object.values(out).every((c) => typeof c !== 'object' || c.pass),
    checks: out,
  };
};
})();
