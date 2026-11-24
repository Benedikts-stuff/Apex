/* Whole-route scan of the drawn ground along a real road (Task 11b): load the game, start a race on a real track (vol 0), then
   fetch and eval this file in the page and run  APEXGROUND.run()  -> { pass, checks: {holes, phys, step, rail, post, parking, lotLevel, lotFall, lotEdge, lotKerb} }.
   It reads the game state only (window.APEX) and draws nothing. Every road sample and the midpoint after it, both sides, laterals
   from the asphalt's edge out to 30 m (every 25 cm over the first 4 m, then every 50 cm); the "drawn ground" at a point is the
   topmost ground triangle over it, found in the meshes' own triangles (a 2 m bucket index, no raycaster: ~1.2 M queries).
     holes    a point where no ground is drawn at all (no corridor tile, verge drape, road, parking bay, wall-top or lake over it):
              the sky, the haze or the far terrain shows through
     phys     on the rideable band (past the asphalt, inside bar, within the ground strip) the drawn ground is the physics ground
              (track.roadY) within 5 cm - points another leg of the road owns are skipped
     step     at the outer edge of the verge drape (the last point out from the road where the drape is hit, found to 0.4 mm), at
              every sample and every quarter between, the drape and the corridor grid under it are within 5 cm: no floating
              verge, no ledge, no grid poking through. Every drape mesh counts (rwVerge*)
     rail     every cross-section of the rail mesh (psRail) has its top 0.6-0.9 m above the road at its sample, and stands at bar
     post     every rail post (psRailPost) reaches down to the drawn ground at its foot
     parking  over every parking bay triangle (rwParking: its centroid and the middles of its edges) the bay is on the ground under
              it: 0 to 5 cm above it (not below it: there the ground pokes through, not floating more than 5 cm)
   and every parking lot as a graded parking area (Task 11d: a lot stood as a plinth on the slope, another rode as a second lane
   with its own edge), over a 0.5 m grid inside each drawn outline (byLot: [lot, bad, points] per lot). Only on the corridor
   tiles, which the bake grades: a lot or part of one beyond them lies on the 20 m far ring (lotLevel.offTiles counts it):
     lotLevel the bay lies within 30 cm of the world file's ground (the bake grades each lot into it, tools/realroad/grade.py): not
              on a shelf or plinth the fine ground made of its own
     lotFall  the bay falls at most 4.5 % across the road over 2 m (a lot more than 40 m off: at most 4.5 % in any direction)
     lotEdge  out from the outline (not where it runs under the road's edge) the drawn ground leaves the bay's edge no steeper than
              15 cm + 0.6 m per metre, 0.5 to 3 m out: no cliff, no ledge, no rim standing up
     lotKerb  no kerb (rwKerb) faces the road: its outward direction not more than 60 degrees toward the road
   Each check gives its count of bad points, the total and the first few (sample, lateral, value) to look at. */
(function () {
  'use strict';
  const R = window.APEXGROUND = {};
  const CELL = 2;
  /* the triangles of some meshes (world positions), bucketed by the 2 m cells they overlap; top(x, z) the highest of them over
     the point (NaN: none). keep(cellKey) limits the index to the cells that will be asked */
  function index(meshes, keep) {
    const P = [], cells = new Map(), v = new (window.THREE.Vector3)();
    for (const m of meshes) {
      m.updateMatrixWorld(); const pos = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : pos.count;
      const W = new Float32Array(pos.count * 3); for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld); W[k * 3] = v.x; W[k * 3 + 1] = v.y; W[k * 3 + 2] = v.z; }
      for (let q = 0; q < n; q += 3) {
        const a = ix ? ix.getX(q) : q, b = ix ? ix.getX(q + 1) : q + 1, c = ix ? ix.getX(q + 2) : q + 2;
        const ax = W[a * 3], az = W[a * 3 + 2], bx = W[b * 3], bz = W[b * 3 + 2], cx = W[c * 3], cz = W[c * 3 + 2];
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-9) continue;      // (on edge: a skirt)
        const t = P.length / 11; P.push(ax, W[a * 3 + 1], az, bx, W[b * 3 + 1], bz, cx, W[c * 3 + 1], cz, den, 0);
        const i0 = Math.floor(Math.min(ax, bx, cx) / CELL), i1 = Math.floor(Math.max(ax, bx, cx) / CELL), j0 = Math.floor(Math.min(az, bz, cz) / CELL), j1 = Math.floor(Math.max(az, bz, cz) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + ',' + j; if (keep && !keep.has(k)) continue; (cells.get(k) || cells.set(k, []).get(k)).push(t); }
      }
    }
    const T = Float64Array.from(P);
    return (x, z) => {
      const L = cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (!L) return NaN;
      let best = NaN;
      for (const t of L) {
        const o = t * 11, ax = T[o], az = T[o + 2], bx = T[o + 3], bz = T[o + 5], cx = T[o + 6], cz = T[o + 8], den = T[o + 9];
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, s = 1 - u - w;
        if (u < -1e-6 || w < -1e-6 || s < -1e-6) continue;
        const y = u * T[o + 1] + w * T[o + 4] + s * T[o + 7]; if (!(y <= best)) best = y;
      }
      return best;
    };
  }
  R.run = function (opts) {
    opts = opts || {};
    const G = window.APEX, t = G.track, sc = G.world.scene, THREE = window.THREE, out = {}, N = t.n, hw = t.hw, W = t.strip ? t.strip.w : 16;
    const T0 = performance.now(), MAXD = opts.maxD || 30;
    const byName = {}; sc.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.name) (byName[o.name] || (byName[o.name] = [])).push(o); });
    const get = (...names) => names.flatMap((n) => byName[n] || []);
    // the points: cross-sections at every sample and halfway to the next, both sides
    const LAT = []; for (let d = 0; d < 4 - 1e-6; d += 0.25) LAT.push(hw + d); for (let d = hw + 4; d <= MAXD + 1e-6; d += 0.5) LAT.push(d);
    const sec = (f) => { const i = Math.floor(f), j = Math.min(N - 1, i + 1), u = f - i, nx = t.nx[i] + (t.nx[j] - t.nx[i]) * u, nz = t.nz[i] + (t.nz[j] - t.nz[i]) * u, l = Math.hypot(nx, nz); return [t.px[i] + (t.px[j] - t.px[i]) * u, t.pz[i] + (t.pz[j] - t.pz[i]) * u, nx / l, nz / l]; };
    const keep = new Set();
    for (let f = 0; f <= N - 1; f += 0.5) { const [x, z, nx, nz] = sec(f); for (const sg of [-1, 1]) for (let d = 0; d <= MAXD + 2; d += 1) { const px = x + nx * sg * d, pz = z + nz * sg * d; for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) keep.add(Math.floor((px + ox) / CELL) + ',' + Math.floor((pz + oz) / CELL)); } }
    // and every parking lot's cells with 4 m round them, wherever it lies (a lot far off or past the road's ends too: the lot* checks)
    if (t.def.real) for (const { O } of AX.RealWorld.of(t).parkingOutlines(t)) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of O) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } for (let i = Math.floor((x0 - 4) / CELL); i <= Math.floor((x1 + 4) / CELL); i++) for (let j = Math.floor((z0 - 4) / CELL); j <= Math.floor((z1 + 4) / CELL); j++) keep.add(i + ',' + j); }
    // the road ribbon is the one unnamed-before-11b mesh with the road material's aRd attribute along the whole road
    const road = get('psRoad'); if (!road.length) sc.traverse((o) => { if (o.isMesh && !o.name && o.geometry.attributes.aRd && o.geometry.attributes.position.count % N === 0) road.push(o); });
    const gTile = index(get('rwTile'), keep), gVerge = index(get('rwVerge', 'rwVergeFar'), keep), gRoad = index(road, keep), gPark = index(get('rwParking'), keep), gOther = index(get('rwWater', 'psWallTop'), keep);
    const top = (...fs) => (x, z) => { let y = NaN; for (const f of fs) { const v = f(x, z); if (v > y || (y !== y && v === v)) y = v; } return y; };
    const ground = top(gTile, gVerge, gRoad), any = top(gTile, gVerge, gRoad, gPark, gOther);
    const R3 = (v) => +v.toFixed(3), R2 = (v) => +v.toFixed(2);
    // (holes) and (phys)
    {
      const holes = [], phys = []; let n = 0, np = 0, worst = 0;
      for (let f = 0; f <= N - 1; f += 0.5) {
        const [x0, z0, nx, nz] = sec(f), i = Math.round(f), last = f === N - 1;      // (the last cross-section is the meshes' own edge: holes only)
        for (const sg of [-1, 1]) {
          const s = sg > 0 ? 1 : 0;
          for (const d of LAT) {
            const x = x0 + nx * sg * d, z = z0 + nz * sg * d; n++;
            const y = any(x, z); if (!isFinite(y)) { holes.push([f, sg * d]); continue; }
            // the rideable band of this sample (a point the road's other leg owns, or past the road's ends, is not)
            if (last || d < hw + 0.05 || d > Math.min(t.bar[s][i], W) - 0.05) continue;
            const j = t.nearest(x, z, i); if (Math.abs(j - i) > 2 || Math.abs(t.along(j, x, z)) > 1.2) continue;
            np++; const g = ground(x, z), e = g - t.roadY(x, z, i), a = Math.abs(e); if (isFinite(a)) worst = Math.max(worst, a);
            if (!(a <= 0.05)) phys.push([f, R2(sg * d), R3(e)]);
          }
        }
      }
      out.holes = { pass: !holes.length, bad: holes.length, n, first: holes.slice(0, 12) };
      out.phys = { pass: !phys.length, bad: phys.length, n: np, worst: R3(worst), first: phys.slice(0, 12) };
      if (opts.all) { out.holes.all = holes; out.phys.all = phys; }
    }
    // (step) at the drape's outer edge
    {
      const bad = []; let n = 0, worst = 0;
      for (let f = 0; f <= N - 1; f += 0.25) for (const sg of [-1, 1]) {
        const i = Math.round(f), [x0, z0, nx, nz] = sec(f); let last = -1;
        for (let d = hw; d <= W + 5; d += 0.1) if (isFinite(gVerge(x0 + nx * sg * d, z0 + nz * sg * d))) last = d;
        if (last < 0) continue;
        // the edge itself to half a millimetre (halving the 10 cm step eight times)
        let hi = last + 0.1; for (let q = 0; q < 8; q++) { const m = (last + hi) / 2; if (isFinite(gVerge(x0 + nx * sg * m, z0 + nz * sg * m))) last = m; else hi = m; }
        const d = last, x = x0 + nx * sg * d, z = z0 + nz * sg * d, j = t.nearest(x, z, i); if (Math.abs(j - i) > 2) continue;
        const v = gVerge(x, z), g = gTile(x, z); if (!isFinite(g)) continue;
        n++; const e = v - g; worst = Math.max(worst, Math.abs(e)); if (!(Math.abs(e) <= 0.05)) bad.push([f, R2(sg * d), R3(e)]);
      }
      out.step = { pass: !bad.length, bad: bad.length, n, worst: R3(worst), first: bad.slice(0, 12) };
      if (opts.all) out.step.all = bad;
    }
    // (rail) and (post)
    {
      const bad = [], pos = []; let n = 0;
      for (const m of get('psRail')) { const p = m.geometry.attributes.position; for (let k = 6; k < p.count; k += 7) pos.push([p.getX(k), p.getY(k), p.getZ(k)]); }
      for (const [x, y, z] of pos) {
        const i = t.nearest(x, z, -1), l = t.lateral(i, x, z), s = l < 0 ? 0 : 1; n++;
        const h = y - t.py[i], off = Math.abs(l) - t.bar[s][i];
        if (!(h >= 0.6 && h <= 0.9 + 1e-3) || Math.abs(off) > 0.6) bad.push([i, R2(l), R2(h), R2(off)]);
      }
      out.rail = { pass: n > 0 && !bad.length, bad: bad.length, n, first: bad.slice(0, 12) };
      const pb = []; let np = 0; const m4 = new THREE.Matrix4(), pv = new THREE.Vector3();
      sc.traverse((o) => {
        if (!o.isInstancedMesh || o.name !== 'psRailPost') return;
        for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); pv.setFromMatrixPosition(m4); const g = ground(pv.x, pv.z), foot = pv.y + (o.userData.foot || 0); np++; if (!(foot <= g + 0.02)) pb.push([t.nearest(pv.x, pv.z, -1), R2(foot - g)]); }
      });
      out.post = { pass: np > 0 && !pb.length, bad: pb.length, n: np, first: pb.slice(0, 12) };
    }
    // (parking) the bay on the ground under it
    {
      const bad = []; let n = 0;
      for (const m of get('rwParking')) {
        const p = m.geometry.attributes.position, ix = m.geometry.index;
        for (let q = 0; q < ix.count; q += 3) {
          const A = ix.getX(q), B = ix.getX(q + 1), C = ix.getX(q + 2);
          const pts = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];
          for (const [a, b, c] of pts) {
            const x = p.getX(A) * a + p.getX(B) * b + p.getX(C) * c, z = p.getZ(A) * a + p.getZ(B) * b + p.getZ(C) * c;
            const j = t.nearest(x, z, -1); if (Math.abs(t.lateral(j, x, z)) < hw + 0.45 && Math.abs(t.along(j, x, z)) < 1.5) continue;      // (tucked under the road's edge)
            const y = gPark(x, z), g = ground(x, z); if (!isFinite(y) || !isFinite(g)) continue;
            n++; const e = y - g; if (!(e >= -0.005 && e <= 0.05)) bad.push([j, R2(x), R2(z), R3(e)]);
          }
        }
      }
      out.parking = { pass: n > 0 && !bad.length, bad: bad.length, n, first: bad.slice(0, 12) };
      if (opts.all) out.parking.all = bad;
    }
    // (lot*) every lot as a graded parking area (Task 11d), over a 0.5 m grid inside its drawn outline (RW.parkingOutlines), the
    // points tucked under the road's edge left out. Per class the bad points, and per lot [index, bad, points]
    {
      const RW = AX.RealWorld.of(t), bays = RW.parkingOutlines(t), inO = (O, x, z) => { let o = false; for (let p = 0, q = O.length - 1; p < O.length; q = p++) if ((O[p][1] > z) !== (O[q][1] > z) && x < O[p][0] + (O[q][0] - O[p][0]) * (z - O[p][1]) / (O[q][1] - O[p][1])) o = !o; return o; };
      const offTiles = [], C = { lotLevel: [], lotFall: [], lotEdge: [], lotKerb: [] }, per = { lotLevel: [], lotFall: [], lotEdge: [], lotKerb: [] }, cnt = { lotLevel: 0, lotFall: 0, lotEdge: 0, lotKerb: 0 };
      const road = (x, z) => { const j = t.nearest(x, z, -1), l = t.lateral(j, x, z); return { j, l, near: Math.abs(l) < hw + 1 && Math.abs(t.along(j, x, z)) < 1.5, sg: l < 0 ? -1 : 1 }; };
      bays.forEach((b, k) => {
        const O = b.O; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of O) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        const bad = { lotLevel: 0, lotFall: 0, lotEdge: 0 }, nn = { lotLevel: 0, lotFall: 0, lotEdge: 0 }; let off = 0;
        for (let x = Math.ceil(x0 * 2) / 2; x < x1; x += 0.5) for (let z = Math.ceil(z0 * 2) / 2; z < z1; z += 0.5) {
          if (!inO(O, x, z)) continue;
          // (off the corridor tiles the lot lies on the 20 m far ring, which the bake does not grade: counted apart)
          if (!RW.tileAt(x, z)) { off++; continue; }
          const r = road(x, z); if (Math.abs(r.l) < hw + 0.45 && Math.abs(t.along(r.j, x, z)) < 1.5) continue;
          const y = gPark(x, z); if (!isFinite(y)) continue;
          // level: the bay lies on the world file's ground (the bake grades the lot into it): not on a shelf or a plinth of its own
          nn.lotLevel++; const e = y - RW.natAt(x, z); if (!(Math.abs(e) <= 0.3)) { bad.lotLevel++; C.lotLevel.push([k, r.j, R2(x), R2(z), R2(e)]); }
          // cross-fall over 2 m across the road (a lot far from any road: its steepest fall), at most 4 % (+0.5 % for the drawn ground)
          const far = Math.abs(r.l) > 40, nx = far ? 1 : t.nx[r.j], nz = far ? 0 : t.nz[r.j];
          const ya = gPark(x + nx, z + nz), yb = gPark(x - nx, z - nz);
          let f = isFinite(ya) && isFinite(yb) ? Math.abs(ya - yb) / 2 : NaN;
          if (far) { const yc = gPark(x, z + 1), yd = gPark(x, z - 1); if (isFinite(yc) && isFinite(yd) && isFinite(f)) f = Math.hypot(f, (yc - yd) / 2); else f = NaN; }
          if (isFinite(f)) { nn.lotFall++; if (!(f <= 0.045)) { bad.lotFall++; C.lotFall.push([k, r.j, R2(x), R2(z), R3(f)]); } }
        }
        // edge: out from the outline (not where it runs under the road's edge) the ground leaves the bay's edge no steeper than a
        // 1:1.7 batter (15 cm + 0.6 m per metre): no cliff, no ledge, no rim standing up
        const n = O.length;
        for (let q = 0; q < n; q++) {
          const p = O[q], a = O[(q + n - 1) % n], c = O[(q + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz) || 1, ox = dz / L, oz = -dx / L;
          if (road(p[0], p[1]).near || !RW.tileAt(p[0], p[1])) continue;
          const yb = gPark(p[0] - ox * 0.3, p[1] - oz * 0.3); if (!isFinite(yb)) continue;
          nn.lotEdge++; let worst = 0;
          for (const d of [0.5, 1, 2, 3]) { const g = ground(p[0] + ox * d, p[1] + oz * d); if (isFinite(g)) worst = Math.max(worst, Math.abs(g - yb) - (0.15 + 0.6 * d)); }
          if (worst > 0) { bad.lotEdge++; C.lotEdge.push([k, R2(p[0]), R2(p[1]), R2(worst)]); }
        }
        for (const c of ['lotLevel', 'lotFall', 'lotEdge']) { cnt[c] += nn[c]; per[c].push([k, bad[c], nn[c]]); }
        offTiles.push([k, off]);
      });
      // kerb: none on a side that faces the road. The kerb mesh (rwKerb) is 18 vertices per outline segment, its top face from
      // vertex 6 (inner top, on the outline) to vertex 11 (outer top): that is its outward direction
      for (const m of get('rwKerb')) {
        const p = m.geometry.attributes.position;
        for (let v = 0; v + 17 < p.count; v += 18) {
          const x = p.getX(v + 6), z = p.getZ(v + 6), ox = p.getX(v + 11) - x, oz = p.getZ(v + 11) - z, L = Math.hypot(ox, oz) || 1, r = road(x, z);
          if (Math.abs(r.l) > 40 || Math.abs(t.along(r.j, x, z)) > 1.5) continue;      // (a lot far off, or past the road's ends: no side faces it)
          cnt.lotKerb++; const toward = -((ox / L) * t.nx[r.j] + (oz / L) * t.nz[r.j]) * r.sg;
          if (toward > 0.5) C.lotKerb.push([r.j, R2(x), R2(z), R2(toward)]);
        }
      }
      for (const c of Object.keys(C)) {
        out[c] = { pass: cnt[c] > 0 && !C[c].length, bad: C[c].length, n: cnt[c], first: C[c].slice(0, 12) };
        if (c !== 'lotKerb') out[c].byLot = per[c];      // ([lot, bad, points] for every lot)
        if (c === 'lotLevel') out[c].offTiles = offTiles.filter((r) => r[1]);      // ([lot, grid points off the corridor tiles])
        if (opts.all) out[c].all = C[c];
      }
    }
    out.ms = Math.round(performance.now() - T0);
    return { pass: Object.values(out).every((c) => typeof c !== 'object' || c.pass), checks: out };
  };
})();
