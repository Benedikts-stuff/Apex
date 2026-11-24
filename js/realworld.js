/* APEX — the world round a real road (the Kesselberg and the roads after it). Everything here comes from the baked world file
   (tracks/<id>.world.js, made by tools/realroad): the ground along the road, the mountains out to the horizon, the lakes.
   Nothing is made up - no noise on the ground, no rise to mountain walls. js/passstyle.js builds the world in its golden-hour
   style and asks this file for the ground; the other tracks never come here.

   AX.RealWorld.of(track) -> RW (decoded once per track; the file is plain numbers and needs no THREE)
     RW.natAt(x, z)          the baked ground: the 2 m corridor tiles (bilinear) where there are some, else the far rings
     RW.inCorridor(x, z)     whether a corridor tile lies under the point
     RW.cover(x, z)          land cover class at 4 m (COVER below), 0 outside the corridor
     RW.farCover(x, z)       land cover class on the 20 m ring (its nodes, out to 3 km; the world file's far.rings[0].c), 0 past it
     RW.farGround(x, z)      the 20 m ring's ground exactly as drawn (its triangles, sunk under the corridor tiles as drawn), NaN
                             under a lake: where the far trees may stand (only off the tiles: inCorridor first)
     RW.tiles, RW.bounds     the corridor tiles {x0, z0, x1, z1, min, h, c} and the box round all of them
     RW.fineGround(t, scene, mat)  the fine ground on the corridor tiles with the road bed on top, and the verge drape: meshes
                             into the scene, and surf(x, z) -> {y, e, w} as passstyle.js uses it. Every ground mesh of a real
                             road carries aFor (0..1, forest by the land cover) for the terrain shader's forest tint
     RW.farMesh(mat, coarse) the far terrain (a group of culled chunks, named rwFar): the 20 m ring in the terrain material, the
                             coarser rings in `coarse` = { mat, colour(x, y, z, ny, out) } (a cheap material, per-vertex colour)
     RW.waterMeshes(mat)     the lakes, one still surface for all of them (named rwWater)
     RW.parkingMeshes(t, surf, {asphalt, gravel})  the parking bays on the drawn ground, one mesh per surface (named rwParking)
     RW.houses(surf)         the buildings as alpine houses in one mesh (rwHouses, userData.count) and their footprint boxes
                             { ox, oz, ux, uz, hu, hv } (centre, ridge direction, half sizes with the eaves), where nothing grows
     AX.RealWorld.release()  forget the decoded world (js/world.js calls it when a world is disposed) */
(function (root) {
  'use strict';
  const AX = root.AX;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // land cover classes, the same numbers as tools/realroad/cover.py
  const COVER = ['none', 'forest_mixed', 'forest_conifer', 'forest_broadleaf', 'meadow', 'scrub', 'heath', 'wetland', 'vineyard', 'rock', 'scree', 'water', 'residential', 'paved'];
  const bytes = (s) => typeof Buffer !== 'undefined' ? Uint8Array.from(Buffer.from(s, 'base64')) : Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const u16 = (s) => { const b = bytes(s), n = b.length >> 1, o = new Uint16Array(n); for (let k = 0; k < n; k++) o[k] = b[2 * k] | (b[2 * k + 1] << 8); return o; };      // little-endian, whatever the machine
  const BED = 1.5;      // how far the ground at a lake's wet nodes lies under its surface (the shore cells dip under the water)
  // where a polygon [[x, z], ...] crosses the line z: the sorted x of its edges there (inside between pairs, even-odd)
  const crossings = (P, z) => { const o = []; for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const za = P[a][1], zb = P[b][1]; if ((za > z) !== (zb > z)) o.push(P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za)); } return o.sort((p, q) => p - q); };

  /* How far from the road the fine ground goes: every corridor tile within this many metres of the line (so all ground within
     it is fine ground; the far rings take over beyond). The baked corridor is wider (300 m); the fine ground, its grass and its
     trees over all of it cost more frame time than the Waldring's whole valley, so the world uses the nearer part */
  const CORRIDOR = 100;
  function make(W, track) {
    const size = W.tiles.size, step = W.tiles.step, NN = Math.round(size / step) + 1, CS = 4, CN = Math.round(size / CS) + 1;
    const water = (W.water || []).map((w) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of w.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { y: w.y, poly: w.poly, x0, x1, z0, z1 }; });
    /* a grid (heights h[j * nx + i] at x0 + i * st, z0 + j * st): under every lake its nodes are marked wet (cells with four wet
       corners are not drawn at all - a flat ground under a flat lake would flicker at any distance) and sunk below the water,
       so the cells along the shore dip under it and the shore line is where the two cross */
    const sinkWater = (h, x0, z0, st, nx, nz, wet) => {
      for (const w of water) {
        const i0 = Math.max(0, Math.ceil((w.x0 - x0) / st)), i1 = Math.min(nx - 1, Math.floor((w.x1 - x0) / st)), j0 = Math.max(0, Math.ceil((w.z0 - z0) / st)), j1 = Math.min(nz - 1, Math.floor((w.z1 - z0) / st));
        for (let j = j0; j <= j1; j++) {      // row by row: where the shore crosses the row, then the spans inside
          const X = crossings(w.poly, z0 + j * st);
          for (let q = 0; q + 1 < X.length; q += 2) for (let i = Math.max(i0, Math.ceil((X[q] - x0) / st)); i <= Math.min(i1, Math.floor((X[q + 1] - x0) / st)); i++) { const k = j * nx + i; wet[k] = 1; if (h[k] > w.y - BED) h[k] = w.y - BED; }
        }
      }
    };
    const key = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768), map = new Map();
    const bounds = { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 };
    const near = (T) => { for (let i = 0; i < track.n; i += 2) { const dx = Math.max(T.x0 - track.px[i], 0, track.px[i] - T.x0 - size), dz = Math.max(T.z0 - track.pz[i], 0, track.pz[i] - T.z0 - size); if (dx * dx + dz * dz <= CORRIDOR * CORRIDOR) return true; } return false; };
    const tiles = W.tiles.list.filter(near).map((T) => {
      const q = u16(T.h), h = new Float32Array(NN * NN); for (let k = 0; k < h.length; k++) h[k] = T.min + q[k] / 100;
      const wet = new Uint8Array(NN * NN); sinkWater(h, T.x0, T.z0, step, NN, NN, wet);
      const o = { x0: T.x0, z0: T.z0, x1: T.x0 + size, z1: T.z0 + size, min: T.min, h, wet, c: bytes(T.c), ix: Math.round(T.x0 / size), iz: Math.round(T.z0 / size) };
      map.set(key(o.ix, o.iz), o);
      bounds.x0 = Math.min(bounds.x0, o.x0); bounds.z0 = Math.min(bounds.z0, o.z0); bounds.x1 = Math.max(bounds.x1, o.x1); bounds.z1 = Math.max(bounds.z1, o.z1);
      return o;
    });
    const rings = W.far.rings.map((R) => {
      const q = u16(R.h), h = new Float32Array(R.nx * R.nz); for (let k = 0; k < h.length; k++) h[k] = R.min + q[k] / 10;
      const raw = h.slice(), wet = new Uint8Array(h.length); sinkWater(h, R.x0, R.z0, R.step, R.nx, R.nz, wet);
      return { step: R.step, x0: R.x0, z0: R.z0, nx: R.nx, nz: R.nz, x1: R.x0 + (R.nx - 1) * R.step, z1: R.z0 + (R.nz - 1) * R.step, h, raw, wet, c: R.c ? bytes(R.c) : null };
    });
    // the tile under a point; a point on a tile's edge belongs to either neighbour (both hold the same heights there)
    const tileAt = (x, z) => {
      const ix = Math.floor(x / size), iz = Math.floor(z / size), T = map.get(key(ix, iz)); if (T) return T;
      const jx = Math.floor((x - 1e-6) / size), jz = Math.floor((z - 1e-6) / size);
      if (jx === ix && jz === iz) return null;
      return map.get(key(jx, jz)) || map.get(key(jx, iz)) || map.get(key(ix, jz)) || null;
    };
    const bil = (h, nx, nz, fx, fz) => {
      fx = clamp(fx, 0, nx - 1); fz = clamp(fz, 0, nz - 1);
      const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(nz - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * nx + i;
      return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + nx] * (1 - u) + h[k + nx + 1] * u) * v;
    };
    const ringAt = (x, z) => {
      for (const R of rings) if (x >= R.x0 && x <= R.x1 && z >= R.z0 && z <= R.z1) return bil(R.h, R.nx, R.nz, (x - R.x0) / R.step, (z - R.z0) / R.step);
      const R = rings[rings.length - 1]; return bil(R.h, R.nx, R.nz, (x - R.x0) / R.step, (z - R.z0) / R.step);      // past the last ring: its edge
    };
    const natAt = (x, z) => { const T = tileAt(x, z); return T ? bil(T.h, NN, NN, (x - T.x0) / step, (z - T.z0) / step) : ringAt(x, z); };
    const inCorridor = (x, z) => !!tileAt(x, z);
    const cover = (x, z) => { const T = tileAt(x, z); if (!T) return 0; const i = clamp(Math.round((x - T.x0) / CS), 0, CN - 1), j = clamp(Math.round((z - T.z0) / CS), 0, CN - 1); return T.c[j * CN + i]; };
    /* the 20 m ring as drawn: under the corridor tiles 1.5 m below the lowest ground within 10 m (the tiles lie over it; at
       their outer edges a skirt reaches down to it, sized from this) */
    {
      const R = rings[0], y = R.drawn = R.h.slice(), under = R.under = new Uint8Array(y.length);
      for (let j = 0; j < R.nz; j++) for (let i = 0; i < R.nx; i++) {
        const x = R.x0 + i * R.step, z = R.z0 + j * R.step, k = j * R.nx + i; if (!tileAt(x, z)) continue;
        let m = y[k]; for (const [ox, oz] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) m = Math.min(m, natAt(x + ox, z + oz));
        y[k] = m - 1.5; under[k] = 1;
      }
    }
    const ring0At = (x, z) => { const R = rings[0]; return bil(R.drawn, R.nx, R.nz, (x - R.x0) / R.step, (z - R.z0) / R.step); };
    const farCover = (x, z) => { const R = rings[0]; if (!R.c) return 0; const i = Math.round((x - R.x0) / R.step), j = Math.round((z - R.z0) / R.step); return i < 0 || j < 0 || i >= R.nx || j >= R.nz ? 0 : R.c[j * R.nx + i]; };
    // the 20 m ring's cell (i, j) is drawn as two triangles split from (i + 1, j) to (i, j + 1) (farMesh): the height on them
    const farGround = (x, z) => {
      const R = rings[0], fx = (x - R.x0) / R.step, fz = (z - R.z0) / R.step, i = Math.floor(fx), j = Math.floor(fz);
      if (i < 0 || j < 0 || i >= R.nx - 1 || j >= R.nz - 1) return NaN;
      const a = j * R.nx + i, b = a + 1, c = a + R.nx, d = c + 1;
      if (R.wet[a] || R.wet[b] || R.wet[c] || R.wet[d]) return NaN;
      const u = fx - i, v = fz - j, h = R.drawn;
      return u + v <= 1 ? h[a] + (h[b] - h[a]) * u + (h[c] - h[a]) * v : h[d] + (h[c] - h[d]) * (1 - u) + (h[b] - h[d]) * (1 - v);
    };
    const RW = { W, size, step, NN, tiles, rings, water, bounds, tileAt, natAt, ringAt, ring0At, inCorridor, cover, farCover, farGround, COVER, corridor: CORRIDOR };
    RW.farReach = Math.max(...rings.map((R) => Math.hypot(Math.max(-R.x0, R.x1), Math.max(-R.z0, R.z1)))) + 500;      // the camera's far plane must reach the last ring's corners
    RW.fineGround = (t, sc, mat) => fineGround(RW, t, sc, mat);
    RW.farMesh = (mat, coarse) => farMesh(RW, mat, coarse);
    RW.waterMeshes = (mat) => waterMeshes(RW, mat);
    RW.parkingMeshes = (t, surf, mats) => parkingMeshes(RW, t, surf, mats);
    RW.houses = (surf) => houseMesh(RW, surf);
    return RW;
  }

  /* ------------------------------------------------------------------ the fine ground along the road.
     Each corridor tile keeps its own 65 x 65 heights (edges shared with the neighbour, the same numbers on both sides), so the
     ground only exists where the data has it - a long road does not pay for its whole bounding box. On top of the baked ground
     the road bed: under the asphalt a little below the road, beside it the ground the bikes ride (track.roadY, which on a real
     road rides groundAt: the baked strip), then back into the tile's own ground over 10 m.
     The 2 m grid cannot follow the shoulder (the strip eases in over 1.5 m) or the strip's 1 m steps closely enough for a bike
     riding the verge, so the verge gets its own finer mesh (the drape, below) laid exactly on the physics' ground, and the
     grid lies a little under it there. */
  // the forest share at a tile's 2 m node (k, j): its 4 m cover nodes (one, two or four of them) that are forest
  const FOREST = (c) => c >= 1 && c <= 3;
  function forestAt(T, k, j) {
    const CN = (T.x1 - T.x0) / 4 + 1, k0 = k >> 1, k1 = (k + 1) >> 1, j0 = j >> 1, j1 = (j + 1) >> 1, c = T.c;
    return (FOREST(c[j0 * CN + k0]) + FOREST(c[j0 * CN + k1]) + FOREST(c[j1 * CN + k0]) + FOREST(c[j1 * CN + k1])) / 4;
  }
  function fineGround(RW, t, sc, mat) {
    const THREE = root.THREE, { NN, step, tiles } = RW, N = t.n, hw = t.hw, T0 = performance.now();
    const W = t.strip ? t.strip.w : 16, R = 22, RB = 34;      // R: as far as the road shapes what grows (GE, as on the pass); RB: as far as it shapes the ground
    const E = drapeReach(t, W);
    // per tile: ground height GH, metres past the barrier GE (99 far from the road), the terrain shader's distance from the
    // road RD, and the nearest road sample NI (-1 far from the road) for surf()'s exact answer next to the road
    let yLo = 1e9, yHi = -1e9, near = 0;
    for (const T of tiles) {
      const n2 = NN * NN, CV = T.CV = new Uint8Array(n2), GH = T.GH = T.h.slice(), GE = T.GE = new Float32Array(n2).fill(99), RD = T.RD = new Float32Array(n2).fill(99), NI = T.NI = new Int32Array(n2).fill(-1);
      const cand = []; for (let i = 0; i < N; i++) if (t.px[i] > T.x0 - RB && t.px[i] < T.x1 + RB && t.pz[i] > T.z0 - RB && t.pz[i] < T.z1 + RB) cand.push(i);
      if (cand.length) {
        for (let j = 0; j < NN; j++) for (let k = 0; k < NN; k++) {
          const x = T.x0 + k * step, z = T.z0 + j * step, v = j * NN + k;
          // nearest sample: every 4th first, then all of them round the best (and only for points that can be near the road)
          let b = -1, bd = 1e18;
          for (let q = 0; q < cand.length; q += 4) { const i = cand[q], dx = t.px[i] - x, dz = t.pz[i] - z, dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; b = q; } }
          if (bd > (RB + 3) * (RB + 3)) continue;
          let i = cand[b]; for (let q = Math.max(0, b - 6); q <= Math.min(cand.length - 1, b + 6); q++) { const c = cand[q], dx = t.px[c] - x, dz = t.pz[c] - z, dd = dx * dx + dz * dz; if (dd <= bd) { bd = dd; i = c; } }
          const d = Math.sqrt(bd); if (d > RB) continue;
          const lat = t.lateral(i, x, z), a = Math.abs(lat), s = lat >= 0 ? 1 : 0, sg = s ? 1 : -1, Es = E[s][i];
          // past either end of the road the ground stays as it is (the real road runs on in it), and nothing grows on its line
          if (Math.abs(t.along(i, x, z)) > 1.5) { if (d <= R) GE[v] = a - t.bar[s][i]; continue; }
          // the grid's triangles span 2 m: across the shoulder (where the ground can fall away a metre within it) or past a gully
          // beside the road a straight line between two nodes would stand above the drape. Each node takes the lowest ground
          // within 2.25 m across and two samples along, then 20 cm more
          const phys = t.roadY(x, z, i), g0 = t.groundAt(i, sg * a); let dip = 0;
          if (a <= Es + 10) for (let oi = -2; oi <= 2; oi += 2) for (let o = -2.25; o <= 2.25; o += 0.375) { const dd = a + o; if (dd >= 0) dip = Math.min(dip, t.groundAt(i + oi, sg * dd) - g0); }
          GH[v] = a <= hw + 0.35 ? phys + dip - 0.12 : a <= Es ? phys + dip - 0.2 : lerp(phys + dip - 0.2, GH[v], smoothstep(Es, Es + 10, a));
          if (d <= R) { GE[v] = a - t.bar[s][i]; RD[v] = a - (hw + 0.8); }
          if (a <= Es + 2) { NI[v] = i; near++; }
          // under the ribbon and the drape (theirs and the neighbours' reach): nothing of the grid shows here
          if (a <= Math.min(E[s][Math.max(0, i - 1)], E[s][i], E[s][Math.min(N - 1, i + 1)]) - 0.3) CV[v] = 1;
        }
      }
      for (let v = 0; v < n2; v++) { if (GH[v] < yLo) yLo = GH[v]; if (GH[v] > yHi) yHi = GH[v]; }
    }
    // the height at grid node (ix, iz) counted from the box's corner, across tile edges (for normals without seams)
    const gh = (x, z) => { const T = RW.tileAt(x, z); if (!T) return NaN; const k = clamp(Math.round((x - T.x0) / step), 0, NN - 1), j = clamp(Math.round((z - T.z0) / step), 0, NN - 1); return T.GH[j * NN + k]; };
    if (sc && mat) {
      // tiles drawn in blocks of 2 x 2 (fewer draw calls, still culled block by block)
      const keyOf = (ix, iz) => RW.tileAt(ix * RW.size + 1, iz * RW.size + 1), blocks = new Map();
      for (const T of tiles) { const k = Math.floor(T.ix / 2) + ',' + Math.floor(T.iz / 2); (blocks.get(k) || blocks.set(k, []).get(k)).push(T); }
      for (const [, list] of blocks) {
        const pos = [], nor = [], rd = [], fo = [], idx = [];
        for (const T of list) {
          const base0 = pos.length / 3;
          for (let j = 0; j < NN; j++) for (let k = 0; k < NN; k++) {
            const v = j * NN + k, x = T.x0 + k * step, z = T.z0 + j * step, y = T.GH[v];
            const G = T.GH, hx0 = k > 0 ? G[v - 1] : gh(x - step, z), hx1 = k < NN - 1 ? G[v + 1] : gh(x + step, z), hz0 = j > 0 ? G[v - NN] : gh(x, z - step), hz1 = j < NN - 1 ? G[v + NN] : gh(x, z + step);
            const sx = (isNaN(hx1) ? y : hx1) - (isNaN(hx0) ? y : hx0), sz = (isNaN(hz1) ? y : hz1) - (isNaN(hz0) ? y : hz0), wx = (isNaN(hx0) || isNaN(hx1) ? 1 : 2) * step, wz = (isNaN(hz0) || isNaN(hz1) ? 1 : 2) * step;
            const nx = -sx / wx, nz = -sz / wz, l = Math.hypot(nx, 1, nz);
            pos.push(x, y, z); nor.push(nx / l, 1 / l, nz / l); rd.push(T.RD[v]); fo.push(forestAt(T, k, j));
          }
          // left out: a triangle with all three corners under the ribbon and the drape, or under a lake (never seen, never shaded)
          const CV = T.CV, WT = T.wet, off = (a, b, c) => (CV[a] && CV[b] && CV[c]) || (WT[a] && WT[b] && WT[c]);
          for (let j = 0; j < NN - 1; j++) for (let k = 0; k < NN - 1; k++) { const a = j * NN + k, bb = a + NN, c = bb + 1, d = a + 1; if (!off(a, bb, d)) idx.push(base0 + a, base0 + bb, base0 + d); if (!off(bb, c, d)) idx.push(base0 + bb, base0 + c, base0 + d); }
          // a skirt down from every edge no other tile continues, to a metre below the 20 m ring there (which lies under the tiles)
          const edges = [[0, -1, (q) => q], [1, 0, (q) => q * NN + NN - 1], [0, 1, (q) => (NN - 1) * NN + q], [-1, 0, (q) => q * NN]];
          for (const [ex, ez, at] of edges) {
            if (keyOf(T.ix + ex, T.iz + ez)) continue;
            const base = pos.length / 3;
            for (let q = 0; q < NN; q++) {
              const v = base0 + at(q), x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
              pos.push(x, Math.min(y - 1, RW.ring0At(x, z) - 1), z); nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); rd.push(99); fo.push(fo[v]);
            }
            for (let q = 0; q < NN - 1; q++) { const a = base0 + at(q), c = base0 + at(q + 1), a2 = base + q, c2 = base + q + 1; idx.push(a, a2, c, c, a2, c2, a, c, a2, c, c2, a2); }      // both windings: it faces out whichever side it is on
          }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('aRoad', new THREE.Float32BufferAttribute(rd, 1)); g.setAttribute('aGrav', new THREE.Float32BufferAttribute(new Float32Array(rd.length).fill(-9), 1)); g.setAttribute('aFor', new THREE.Float32BufferAttribute(fo, 1)); g.setIndex(idx); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'rwTile'; sc.add(m);
      }
      drape(RW, t, E, W, sc, mat);
    }
    // what stands where: as passstyle.js's surf() for the other tracks - the grid's triangles exactly as drawn. Next to the road
    // (within the drape) the answer is the physics' own ground, which is what the drape shows there and what the bikes ride
    const surfE = { y: 0, e: 0, w: 0 };
    const surf = (x, z) => {
      const T = RW.tileAt(x, z); surfE.w = 0;
      if (!T) { surfE.y = RW.natAt(x, z); surfE.e = 99; return surfE; }
      const fx = clamp((x - T.x0) / step, 0, NN - 1), fz = clamp((z - T.z0) / step, 0, NN - 1), ix = Math.min(NN - 2, Math.floor(fx)), iz = Math.min(NN - 2, Math.floor(fz)), u = fx - ix, v = fz - iz;
      const a = iz * NN + ix, bb = a + NN, c = bb + 1, d = a + 1, GH = T.GH, GE = T.GE;
      if (u + v <= 1) { surfE.y = GH[a] + (GH[d] - GH[a]) * u + (GH[bb] - GH[a]) * v; surfE.e = GE[a] + (GE[d] - GE[a]) * u + (GE[bb] - GE[a]) * v; }
      else { surfE.y = GH[c] + (GH[bb] - GH[c]) * (1 - u) + (GH[d] - GH[c]) * (1 - v); surfE.e = GE[c] + (GE[bb] - GE[c]) * (1 - u) + (GE[d] - GE[c]) * (1 - v); }
      const h = T.NI[(v < 0.5 ? iz : iz + 1) * NN + (u < 0.5 ? ix : ix + 1)];
      if (h >= 0) {
        const i = t.nearest(x, z, h), lat = t.lateral(i, x, z), s = lat >= 0 ? 1 : 0, al = Math.abs(lat);
        if (al <= E[s][i] - 0.5 && Math.abs(t.along(i, x, z)) < 1.5) { surfE.y = t.roadY(x, z, i); surfE.e = al - t.bar[s][i]; }
      }
      return surfE;
    };
    return { surf, yLo, yHi, E, info: { tiles: tiles.length, near, ms: Math.round(performance.now() - T0) } };
  }

  /* how far out the drape goes, per side and sample: a metre past the barrier (the rideable verge ends at it), at most a metre and
     a half past the strip; pulled in where it would reach another leg of the road (hairpin insides) or fold over the next
     cross-section on the inside of a bend */
  function drapeReach(t, W) {
    const N = t.n, hw = t.hw, E = [new Float32Array(N), new Float32Array(N)], MIN = hw + 0.75;
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1;
      for (let i = 0; i < N; i++) {
        let e = clamp(t.bar[s][i] + 1, MIN, W + 1.5);
        const p = (k, d) => [t.px[k] + t.nx[k] * sg * d, t.pz[k] + t.nz[k] * sg * d];
        for (; e > MIN; e -= 0.5) {
          const [x, z] = p(i, e), j = t.nearest(x, z, -1); if (Math.abs(j - i) > 8) continue;
          if (i + 1 < N) { const [x1, z1] = p(i + 1, e); if (t.along(i, x1, z1) < 0.25 * t.ds) continue; }
          if (i > 0) { const [x0, z0] = p(i - 1, e); if (t.along(i, x0, z0) > -0.25 * t.ds) continue; }
          break;
        }
        E[s][i] = Math.max(e, MIN);
      }
      // no sudden steps from one sample to the next: it may only grow by a metre a sample
      for (let i = 1; i < N; i++) E[s][i] = Math.min(E[s][i], E[s][i - 1] + 1);
      for (let i = N - 2; i >= 0; i--) E[s][i] = Math.min(E[s][i], E[s][i + 1] + 1);
    }
    return E;
  }

  /* the drape: the verge's own ground, a row per road sample, from the asphalt's edge out to E. Its columns lie where the
     ground strip has its own values (every metre) and every 25 cm over the shoulder, so the drape and groundAt agree to the
     centimetre; the last column tucks 20 cm down into the grid below. Built per side as one piece (smooth normals), then cut
     into culled chunks */
  function drape(RW, t, E, W, sc, mat) {
    const THREE = root.THREE, N = t.n, hw = t.hw, COLS = [];
    for (let d = hw; d < hw + 1.5 - 1e-6; d += 0.25) COLS.push(d);
    COLS.push(hw + 1.5); for (let d = Math.floor(hw + 1.5) + 1; d <= W + 1; d++) COLS.push(d);
    const K = COLS.length + 1, CH = 1024;      // + the tuck column; rows per chunk (a kilometre of road a draw call)
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1, pos = new Float32Array(N * K * 3), rd = new Float32Array(N * K), idx = [];
      for (let i = 0; i < N; i++) {
        const e = E[s][i];
        for (let c = 0; c < K; c++) {
          const tuck = c === K - 1, d = tuck ? e : Math.min(COLS[c], e - 0.5), o = (i * K + c) * 3;
          pos[o] = t.px[i] + t.nx[i] * sg * d; pos[o + 1] = t.groundAt(i, sg * d) - (tuck ? 0.2 : 0); pos[o + 2] = t.pz[i] + t.nz[i] * sg * d;
          rd[i * K + c] = d - (hw + 0.8);
        }
        if (i) for (let c = 0; c < K - 1; c++) { const a = (i - 1) * K + c, bb = a + K; if (s) idx.push(a, a + 1, bb, a + 1, bb + 1, bb); else idx.push(a, bb, a + 1, a + 1, bb, bb + 1); }
      }
      const big = new THREE.BufferGeometry(); big.setAttribute('position', new THREE.BufferAttribute(pos, 3)); big.setIndex(idx); big.computeVertexNormals();
      const nor = big.attributes.normal.array; big.dispose();
      for (let r0 = 0; r0 < N - 1; r0 += CH) {
        const r1 = Math.min(N - 1, r0 + CH), nv = (r1 - r0 + 1) * K, v0 = r0 * K, ci = [];
        // the columns this chunk needs: those inside its widest reach (past it every row's columns lie on its tuck)
        let em = 0; for (let i = r0; i <= r1; i++) em = Math.max(em, E[s][i]); let Kc = 0; while (Kc < K - 1 && COLS[Kc] < em - 0.5) Kc++;
        for (let i = r0 + 1; i <= r1; i++) for (let c = 0; c < K - 1; c++) {
          if (c >= Kc && c < K - 2) continue;      // collapsed onto the last exact column of every row: no area
          const c2 = c >= Kc ? K - 1 : c + 1, a = (i - 1 - r0) * K + c, bb = a + K, a2 = (i - 1 - r0) * K + c2, bb2 = a2 + K;
          if (s) ci.push(a, a2, bb, a2, bb2, bb); else ci.push(a, bb, a2, a2, bb, bb2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos.slice(v0 * 3, (v0 + nv) * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(v0 * 3, (v0 + nv) * 3), 3));
        g.setAttribute('aRoad', new THREE.BufferAttribute(rd.slice(v0, v0 + nv), 1)); g.setAttribute('aGrav', new THREE.BufferAttribute(new Float32Array(nv).fill(-9), 1)); g.setAttribute('aFor', new THREE.BufferAttribute(new Float32Array(nv), 1));
        g.setIndex(ci); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'rwVerge'; sc.add(m);
      }
    }
  }

  /* ------------------------------------------------------------------ the far terrain: the rings of the world file. Each coarser
     ring has a hole of its whole cells inside the finer ring, and the finer ring is drawn only as far as that hole reaches (a
     strip of less than one fine cell overlaps); nothing is sunk under anything, which at kilometres would flicker. The 20 m ring
     has a hole under the corridor tiles (sunk below them where a cell is only partly covered, see make). Cells under a lake are
     left out. The 20 m ring takes the terrain material; the coarser ones, kilometres out in the haze, a cheap material with
     the colour worked out per vertex (coarse.colour) - the haze is the same (three.js fog, js/passstyle.js). Chunks the camera
     can cull; normals from the ring's own heights */
  function farMesh(RW, mat, coarse) {
    const THREE = root.THREE, grp = new THREE.Group(), rings = RW.rings; grp.name = 'rwFar';
    // the hole a coarser ring leaves for the finer one: its cells wholly inside the finer ring's rectangle (world coordinates)
    const holes = rings.map((R, r) => {
      if (!r) return null; const I = rings[r - 1], st = R.step;
      return { x0: R.x0 + Math.ceil((I.x0 - R.x0) / st) * st, x1: R.x0 + Math.floor((I.x1 - R.x0) / st) * st, z0: R.z0 + Math.ceil((I.z0 - R.z0) / st) * st, z1: R.z0 + Math.floor((I.z1 - R.z0) / st) * st };
    });
    const col = [0, 0, 0];
    rings.forEach((R, r) => {
      const st = R.step, nx = R.nx, nz = R.nz, y = r ? R.h : R.drawn, hole = holes[r], outer = holes[r + 1], cheap = r > 0 && coarse, CH = r ? 256 : 128;
      const keep = (i, j) => {      // cell (i, j): between this ring's hole and the next ring's, not under the tiles, not under a lake
        const x0 = R.x0 + i * st, z0 = R.z0 + j * st, x1 = x0 + st, z1 = z0 + st, a = j * nx + i;
        if (hole && x0 >= hole.x0 && x1 <= hole.x1 && z0 >= hole.z0 && z1 <= hole.z1) return false;
        if (outer && !(x1 > outer.x0 && x0 < outer.x1 && z1 > outer.z0 && z0 < outer.z1)) return false;
        if (!r && R.under[a] && R.under[a + 1] && R.under[a + nx] && R.under[a + nx + 1]) return false;
        return !(R.wet[a] && R.wet[a + 1] && R.wet[a + nx] && R.wet[a + nx + 1]);
      };
      const H = (i, j) => R.raw[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
      for (let cj = 0; cj < nz - 1; cj += CH) for (let ci = 0; ci < nx - 1; ci += CH) {
        const cw = Math.min(CH, nx - 1 - ci), chh = Math.min(CH, nz - 1 - cj), vx = cw + 1, idx = [];
        for (let j = 0; j < chh; j++) for (let i = 0; i < cw; i++) { if (!keep(ci + i, cj + j)) continue; const p = j * vx + i; idx.push(p, p + vx, p + 1, p + vx, p + vx + 1, p + 1); }
        if (!idx.length) continue;
        const nv = vx * (chh + 1), pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), cl = cheap ? new Float32Array(nv * 3) : null, fo = cheap ? null : new Float32Array(nv);
        for (let j = 0; j <= chh; j++) for (let i = 0; i <= cw; i++) {
          const gi = ci + i, gj = cj + j, o = (j * vx + i) * 3, sx = H(gi + 1, gj) - H(gi - 1, gj), sz = H(gi, gj + 1) - H(gi, gj - 1), ax = -sx / (2 * st), az = -sz / (2 * st), l = Math.hypot(ax, 1, az);
          pos[o] = R.x0 + gi * st; pos[o + 1] = y[gj * nx + gi]; pos[o + 2] = R.z0 + gj * st; nor[o] = ax / l; nor[o + 1] = 1 / l; nor[o + 2] = az / l;
          if (cl) { coarse.colour(pos[o], pos[o + 1], pos[o + 2], nor[o + 1], col); cl[o] = col[0]; cl[o + 1] = col[1]; cl[o + 2] = col[2]; }
          else if (R.c) fo[j * vx + i] = FOREST(R.c[gj * nx + gi]) ? 1 : 0;
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        if (cl) g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
        else { g.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(nv).fill(99), 1)); g.setAttribute('aGrav', new THREE.BufferAttribute(new Float32Array(nv).fill(-9), 1)); g.setAttribute('aFor', new THREE.BufferAttribute(fo, 1)); }
        g.setIndex(idx); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, cheap ? coarse.mat : mat); m.name = 'rwFarChunk'; m.receiveShadow = false; grp.add(m);
      }
    });
    return grp;
  }

  /* ------------------------------------------------------------------ lakes: a flat surface at the baked water level */
  function waterMeshes(RW, mat) {      // all lakes in one mesh: one draw call
    const THREE = root.THREE, pos = [], idx = [];
    for (const w of RW.water) {
      const P = w.poly.map(([x, z]) => new THREE.Vector2(x, z)), f = THREE.ShapeUtils.triangulateShape(P, []), b = pos.length / 3;
      for (const [x, z] of w.poly) pos.push(x, w.y, z);
      for (const [a, c1, c] of f) { const up = (P[c1].y - P[a].y) * (P[c].x - P[a].x) - (P[c1].x - P[a].x) * (P[c].y - P[a].y) > 0; if (up) idx.push(b + a, b + c1, b + c); else idx.push(b + a, b + c, b + c1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = 'rwWater'; m.receiveShadow = true; return [m];
  }

  /* ------------------------------------------------------------------ parking bays: the world file's polygons laid on the ground
     as drawn (surf), in their own surface: mats.asphalt (the road's material, plain asphalt: no lines) or mats.gravel (the
     terrain material's gravel). The polygon is cut into 1 m cells (each cell clipped to it and triangulated), so the patch
     follows the ground; next to the road it tucks under the asphalt's edge. One mesh per surface: two draw calls */
  const clipCell = (P, x0, z0, x1, z1) => {      // Sutherland-Hodgman: polygon P [[x, z], ...] against the cell's four sides
    let out = P;
    for (const [ax, lim, keep] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
      const inp = out; out = []; if (!inp.length) break;
      for (let k = 0; k < inp.length; k++) {
        const a = inp[k], b = inp[(k + 1) % inp.length], ia = (a[ax] - lim) * keep >= 0, ib = (b[ax] - lim) * keep >= 0;
        if (ia) out.push(a);
        if (ia !== ib) { const f = (lim - a[ax]) / (b[ax] - a[ax]); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
      }
    }
    return out;
  };
  function parkingMeshes(RW, t, surf, mats) {
    const THREE = root.THREE, by = { asphalt: [], gravel: [] }, CELL = 1, LIFT = 0.05;
    for (const pk of RW.W.parking || []) (by[pk.surf] || by.asphalt).push(pk.poly);
    const meshes = [];
    for (const kind of ['asphalt', 'gravel']) {
      if (!by[kind].length || !mats[kind]) continue;
      const pos = [], idx = [], vmap = new Map();
      const vert = (x, z) => {
        const key = Math.round(x * 100) + ',' + Math.round(z * 100); let v = vmap.get(key); if (v !== undefined) return v;
        let y = surf(x, z).y + LIFT; const j = t.nearest(x, z, -1);
        if (Math.abs(t.along(j, x, z)) < 2 && Math.abs(t.lateral(j, x, z)) < t.hw + 0.4) y = t.roadY(x, z, j) - 0.06;      // under the road's own edge
        v = pos.length / 3; pos.push(x, y, z); vmap.set(key, v); return v;
      };
      for (const P of by[kind]) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        for (let cz = Math.floor(z0 / CELL) * CELL; cz < z1; cz += CELL) for (let cx = Math.floor(x0 / CELL) * CELL; cx < x1; cx += CELL) {
          const piece = clipCell(P, cx, cz, cx + CELL, cz + CELL); if (piece.length < 3) continue;
          const tri = THREE.ShapeUtils.triangulateShape(piece.map(([x, z]) => new THREE.Vector2(x, z)), []), vi = piece.map(([x, z]) => vert(x, z));
          for (const [a, b, c] of tri) {
            const A = piece[a], B = piece[b], C = piece[c], up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) > 0;      // wound to face up
            if (up) idx.push(vi[a], vi[b], vi[c]); else idx.push(vi[a], vi[c], vi[b]);
          }
        }
      }
      const n = pos.length / 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      if (kind === 'asphalt') {      // the road shader: 1.6 m off a centre line (no lines, no wheel tracks), its noise running over the ground
        const rd = new Float32Array(n * 2); for (let v = 0; v < n; v++) { rd[v * 2] = 1.6; rd[v * 2 + 1] = pos[v * 3] * 0.8 + pos[v * 3 + 2] * 0.6; }
        g.setAttribute('aRd', new THREE.BufferAttribute(rd, 2)); g.setAttribute('aKb', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      } else {      // the terrain shader: gravel all over, no forest tint, no road earth
        g.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(n).fill(99), 1)); g.setAttribute('aGrav', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); g.setAttribute('aFor', new THREE.BufferAttribute(new Float32Array(n), 1));
      }
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[kind]); m.receiveShadow = true; m.name = 'rwParking'; m.userData.polys = by[kind].length; meshes.push(m);
    }
    return meshes;
  }

  /* ------------------------------------------------------------------ houses: the world file's buildings as alpine houses -
     footprint and eaves height from the data, a flat gabled roof (22 degrees) over its long axis with a wide overhang, a white
     rendered ground floor on a grey plinth, a dark wood upper floor and gables, a wooden balcony on the valley-side gable, small
     windows with green shutters. All of them in one mesh (vertex colours): one draw call */
  function houseMesh(RW, surf) {
    const THREE = root.THREE, pos = [], col = [], C = (h) => new THREE.Color(h).convertSRGBToLinear();
    const RENDER = C('#ebe4d6'), PLINTH = C('#958e84'), WOOD = C('#5e4029'), WOODD = C('#432d1d'), BAL = C('#6f4d31'), ROOF = C('#655852'), WIN = C('#262322'), SHUT = C('#3e5a3d');
    const tri = (a, b, c, cl) => { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let k = 0; k < 3; k++) col.push(cl.r, cl.g, cl.b); };
    const quad = (a, b, c, d, cl) => { tri(a, b, c, cl); tri(a, c, d, cl); };
    const PITCH = Math.tan(22 * Math.PI / 180);
    let count = 0; const foot = [];
    for (const bd of RW.W.buildings || []) {
      let P = bd.poly.slice(); if (P.length > 3 && P[0][0] === P[P.length - 1][0] && P[0][1] === P[P.length - 1][1]) P.pop();
      if (P.length < 3) continue;
      // the smallest box round the footprint, lined up with one of its edges; the ridge runs along its long side
      let best = null;
      for (let k = 0; k < P.length; k++) {
        const a = P[k], b = P[(k + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
        for (const [x, z] of P) { const u = x * ux + z * uz, v = -x * uz + z * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
        const area = (u1 - u0) * (v1 - v0); if (!best || area < best.area) best = { area, ux, uz, u0, u1, v0, v1 };
      }
      if (!best) continue;
      let { ux, uz, u0, u1, v0, v1 } = best; if (u1 - u0 < v1 - v0) { [ux, uz] = [-uz, ux]; [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; }      // u: the ridge
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2, ox = cu * ux - cv * uz, oz = cu * uz + cv * ux;
      const W = (u, v, y) => [ox + u * ux - v * uz, y, oz + u * uz + v * ux];      // house frame (u along the ridge, v across) to world
      let gmin = 1e9, gmax = -1e9; for (const [x, z] of P.concat([[ox, oz]])) { const y = surf(x, z).y; gmin = Math.min(gmin, y); gmax = Math.max(gmax, y); }
      const h = clamp(bd.h || 6, 3, 14), base = gmin - 0.6, floor = gmax + 0.35, eaves = gmax + h, wood = h >= 5 ? gmax + Math.max(2.8, h * 0.5) : eaves, ridge = eaves + hv * PITCH;
      // walls along the footprint: plinth, render, wood
      for (let k = 0; k < P.length; k++) {
        const a = P[k], b = P[(k + 1) % P.length], band = (y0, y1, cl) => { if (y1 > y0 + 1e-3) quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], cl); };
        band(base, floor, PLINTH); band(floor, wood, RENDER); band(wood, eaves, WOOD);
      }
      // the gables (wood) at both ends of the ridge
      for (const u of [-hu, hu]) tri(W(u, -hv, eaves), W(u, hv, eaves), W(u, 0, ridge), WOOD);
      // the roof: two planes with an overhang, a dark underside and edge boards
      const OE = 0.85, OG = 1.0, T = 0.2, ye = eaves - OE * PITCH;
      for (const s of [-1, 1]) {
        const e0 = W(-hu - OG, s * (hv + OE), ye), e1 = W(hu + OG, s * (hv + OE), ye), r0 = W(-hu - OG, 0, ridge), r1 = W(hu + OG, 0, ridge);
        quad(e0, e1, r1, r0, ROOF);
        const d = (p) => [p[0], p[1] - T, p[2]];
        quad(d(e0), d(e1), d(r1), d(r0), WOODD);
        quad(e0, e1, d(e1), d(e0), WOODD);                                    // the board along the eaves
        quad(r0, e0, d(e0), d(r0), WOODD); quad(e1, r1, d(r1), d(e1), WOODD);      // the boards along the gables
      }
      // a box in the house frame (centre u, v, y; half sizes)
      const box = (u, v, y, a, b, c, cl) => {
        const p = (i, j, k) => W(u + i * a, v + j * b, y + k * c);
        quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), cl); quad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), cl);
        quad(p(-1, -1, -1), p(-1, 1, -1), p(-1, 1, 1), p(-1, -1, 1), cl); quad(p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), p(1, -1, 1), cl);
        quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), cl); quad(p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), cl);
      };
      // windows with shutters on the box's four faces (only where the footprint is the box: elsewhere they would float)
      let pa = 0; for (let k = 0, q = P.length - 1; k < P.length; q = k++) pa += (P[q][0] - P[k][0]) * (P[q][1] + P[k][1]);
      if (Math.abs(pa) / 2 > 0.9 * best.area) {
        const floors = [[floor + 1.45, 0.55, 0.45]]; if (wood < eaves - 1.5) floors.push([wood + 1.25, 0.5, 0.42]);
        for (const [y, hh, hwd] of floors) {
          for (const s of [-1, 1]) for (let n = Math.max(1, Math.floor(hu * 2 / 3.4)), k = 0; k < n; k++) {      // the long sides
            const u = -hu + (k + 0.5) * hu * 2 / n, v = s * (hv + 0.03);
            box(u, v, y, hwd, 0.04, hh, WIN); for (const o of [-1, 1]) box(u + o * hwd * 1.55, s * (hv + 0.05), y, hwd * 0.5, 0.04, hh, SHUT);
          }
          for (const s of [-1, 1]) for (let n = Math.max(1, Math.floor(hv * 2 / 3.4)), k = 0; k < n; k++) {      // the gable ends
            const v = -hv + (k + 0.5) * hv * 2 / n, u = s * (hu + 0.03);
            box(u, v, y, 0.04, hwd, hh, WIN); for (const o of [-1, 1]) box(s * (hu + 0.05), v + o * hwd * 1.55, y, 0.04, hwd * 0.5, hh, SHUT);
          }
        }
      }
      // the balcony on the gable over the lower ground (the valley side), on the upper floor
      if (wood < eaves - 1.5) {
        const pa1 = W(hu, 0, 0), pa0 = W(-hu, 0, 0), y1 = surf(pa1[0], pa1[2]).y, y0 = surf(pa0[0], pa0[2]).y, lo = y1 < y0 ? 1 : -1, D = 1.1, bw = hv * 0.85;
        box(lo * (hu + D / 2), 0, wood + 0.05, D / 2, bw, 0.08, BAL);
        box(lo * (hu + D - 0.04), 0, wood + 0.55, 0.04, bw, 0.45, BAL);
        for (const s of [-1, 1]) box(lo * (hu + D / 2), s * (bw - 0.04), wood + 0.55, D / 2, 0.04, 0.45, BAL);
      }
      foot.push({ ox, oz, ux, uz, hu: hu + OG + 0.5, hv: hv + OE + 0.5 });      // (the box with its eaves and balcony: nothing grows in it)
      count++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }));
    m.name = 'rwHouses'; m.castShadow = true; m.receiveShadow = true; m.userData.count = count;
    return { mesh: m, foot };
  }

  // the decoded world of one track at a time (a few tens of MB with the fine ground's arrays); a world being disposed lets it go
  let cache = null;
  AX.RealWorld = {
    COVER,
    of(track) {
      const id = track.id, W = AX.TRACK_WORLD && AX.TRACK_WORLD[id];
      if (!W) throw new Error('realworld: no world data for ' + id + ' (AX.Assets.ensureTrackWorld first)');
      if (!cache || cache.id !== id || cache.W !== W) cache = { id, W, rw: make(W, track) };
      return cache.rw;
    },
    release() { cache = null; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
