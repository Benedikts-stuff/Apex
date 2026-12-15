/**
 * @fileoverview The world round a real road (the Kesselberg and the roads
 * after it), built from the baked world file.
 *
 * Everything comes from tracks/<id>.world.js (made by tools/realroad): the
 * ground along the road, the mountains out to the horizon, the lakes. Nothing
 * is made up: no noise on the ground, no rise to mountain walls.
 * js/passstyle.js builds the world in its golden-hour style and asks this file
 * for the ground; the other tracks never come here.
 *
 *    AX.RealWorld.of(track) -> RW
 *        Decoded once per track; the file is plain numbers, needs no THREE.
 *    RW.natAt(x, z)
 *        The baked ground: the 2 m corridor tiles (bilinear) where there are
 *        some, else the far rings.
 *    RW.inCorridor(x, z)
 *        Whether a corridor tile lies under the point.
 *    RW.cover(x, z)
 *        Land cover class at 4 m (COVER below), 0 outside the corridor.
 *    RW.farCover(x, z)
 *        Land cover class on the 20 m ring (its nodes, out to 3 km; the world
 *        file's far.rings[0].c), 0 past it.
 *    RW.farGround(x, z)
 *        The 20 m ring's ground exactly as drawn (its triangles, sunk under
 *        the corridor tiles as drawn), NaN under a lake: where the far trees
 *        may stand (only off the tiles: check inCorridor first).
 *    RW.tiles, RW.bounds
 *        The corridor tiles {x0, z0, x1, z1, min, h, c} and their bounding box.
 *    RW.fineGround(t, scene, mat)
 *        The fine ground on the corridor tiles with the road bed on top, and
 *        the verge drape: meshes into the scene, surf(x, z) -> {y, e, w, v} as
 *        passstyle.js uses it (v: room for grass on the verge). Every ground
 *        mesh of a real road carries aFor (0..1, forest by the land cover) for
 *        the terrain shader's forest tint, and aRock (0 here; js/passstyle.js
 *        marks the ground of the rock cuts in it). Afterwards: RW.E (the
 *        drape's reach per side and sample), RW.drapeAt(x, z, hint) and
 *        RW.drawnAt(x, z, hint) (the drape / the topmost ground as drawn).
 *    RW.alt
 *        [a, b]: the real altitude (m above sea, height scale taken out) of a
 *        world height y is a + b * y.
 *    RW.farMesh(mat, coarse)
 *        The far terrain (a group of culled chunks, named rwFar): the 20 m
 *        ring in the terrain material, the coarser rings in
 *        `coarse` = {mat, colour(x, y, z, ny, out)} (a cheap material,
 *        per-vertex colour; with coarse.keep also out[3] and out[4] per
 *        vertex, the attribute aKeep).
 *    RW.waterMeshes(mat)
 *        The lakes, one still surface for all of them (named rwWater).
 *    RW.parkingMeshes(t, surf, {asphalt, gravel})
 *        The parking bays on the drawn ground, one mesh per surface (named
 *        rwParking), their kerbs (rwKerb) and stall lines (rwLotLines).
 *        RW.parkingOutlines(t): their outlines as drawn (with the access
 *        aprons). RW.lotMarks(t): where the stall lines go.
 *    RW.houses(surf, t)
 *        The buildings as alpine houses: a mesh (rwHouses, userData.count,
 *        .parts) with its flat wall details as children (rwHouseDetail,
 *        rwHouseGlass: polygon offset), and their footprint boxes
 *        {ox, oz, ux, uz, hu, hv} (centre, ridge direction, half sizes with
 *        the eaves), where nothing grows.
 *    AX.RealWorld.release()
 *        Forget the decoded world (js/world.js calls it when a world is
 *        disposed).
 */
(function(root) {
'use strict';
const AX = root.AX;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Land cover classes, the same numbers as tools/realroad/cover.py.
const COVER = [
  'none',
  'forest_mixed',
  'forest_conifer',
  'forest_broadleaf',
  'meadow',
  'scrub',
  'heath',
  'wetland',
  'vineyard',
  'rock',
  'scree',
  'water',
  'residential',
  'paved',
];
// Base64 to bytes, in Node and in the browser.
const bytes = (s) => typeof Buffer !== 'undefined' ?
    Uint8Array.from(Buffer.from(s, 'base64')) :
    Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
// Little-endian, whatever the machine.
const u16 = (s) => {
  const b = bytes(s);
  const n = b.length >> 1;
  const o = new Uint16Array(n);
  for (let k = 0; k < n; k++) {
    o[k] = b[2 * k] | (b[2 * k + 1] << 8);
  }
  return o;
};
// How far [m] the ground at a lake's wet nodes lies under its surface (the
// shore cells dip under the water).
const BED = 1.5;
// Where a polygon [[x, z], ...] crosses the line z: the sorted x of its edges
// there (inside between pairs, even-odd).
const crossings = (P, z) => {
  const o = [];
  for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
    const za = P[a][1];
    const zb = P[b][1];
    if ((za > z) !== (zb > z)) {
      o.push(P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za));
    }
  }
  return o.sort((p, q) => p - q);
};

// How far [m] from the road the fine ground goes: every corridor tile within
// this distance of the line (so all ground within it is fine ground; the far
// rings take over beyond). The baked corridor is wider (300 m), but fine
// ground, grass and trees over all of it cost more frame time than the
// Waldring's whole valley, so the world uses the nearer part.
const CORRIDOR = 100;

/**
 * Decodes a track's baked world file into the RW object described in the
 * file overview.
 * @param {!Object} W The world file's data (AX.TRACK_WORLD[id]).
 * @param {!Object} track The track (its centre line px, pz, n).
 * @return {!Object} RW.
 */
function make(W, track) {
  const size = W.tiles.size;
  const step = W.tiles.step;
  const NN = Math.round(size / step) + 1;
  const CS = 4;
  const CN = Math.round(size / CS) + 1;
  const water = (W.water || []).map((w) => {
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const [x, z] of w.poly) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    return {y: w.y, poly: w.poly, x0, x1, z0, z1};
  });
  // A grid (heights h[j * nx + i] at x0 + i * st, z0 + j * st): under every
  // lake its nodes are marked wet and sunk below the water, so the cells
  // along the shore dip under it and the shore line is where the two cross.
  // Cells with four wet corners are not drawn at all: a flat ground under a
  // flat lake would flicker at any distance.
  const sinkWater = (h, x0, z0, st, nx, nz, wet) => {
    for (const w of water) {
      const i0 = Math.max(0, Math.ceil((w.x0 - x0) / st));
      const i1 = Math.min(nx - 1, Math.floor((w.x1 - x0) / st));
      const j0 = Math.max(0, Math.ceil((w.z0 - z0) / st));
      const j1 = Math.min(nz - 1, Math.floor((w.z1 - z0) / st));
      // Row by row: where the shore crosses the row, then the spans inside.
      for (let j = j0; j <= j1; j++) {
        const X = crossings(w.poly, z0 + j * st);
        for (let q = 0; q + 1 < X.length; q += 2) {
          for (let i = Math.max(i0, Math.ceil((X[q] - x0) / st));
               i <= Math.min(i1, Math.floor((X[q + 1] - x0) / st)); i++) {
            const k = j * nx + i;
            wet[k] = 1;
            if (h[k] > w.y - BED) h[k] = w.y - BED;
          }
        }
      }
    }
  };
  const key = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);
  const map = new Map();
  const bounds = {x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9};
  const near = (T) => {
    for (let i = 0; i < track.n; i += 2) {
      const dx = Math.max(T.x0 - track.px[i], 0, track.px[i] - T.x0 - size);
      const dz = Math.max(T.z0 - track.pz[i], 0, track.pz[i] - T.z0 - size);
      if (dx * dx + dz * dz <= CORRIDOR * CORRIDOR) return true;
    }
    return false;
  };
  // A parking lot partly on the fine ground takes in the baked tiles under
  // the rest of it too: the bake grades a lot into its tiles only, and the
  // far ring under its other part is the bare hillside, so a lot across the
  // fine ground's edge stood in a step of up to 2.5 m (e.g. the Oberjoch's
  // lots 185 m off at s 395 and past the start). Repeated: a lot partly on a
  // tile taken in for another lot takes its tiles in too.
  const box = (P) => {
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const [x, z] of P) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    return [x0, x1, z0, z1];
  };
  const lots =
      (W.parking || []).map((pk) => ({P: pk.poly, b: box(pk.poly), on: false}));
  const over = (T, [x0, x1, z0, z1]) =>
      T.x0 < x1 && T.x0 + size > x0 && T.z0 < z1 && T.z0 + size > z0;
  const take = new Set(W.tiles.list.filter(near));
  for (let more = true; more;) {
    more = false;
    for (const L of lots) {
      if (L.on ||
          !L.P.some(
              ([x, z]) => [...take].some(
                  (T) => x >= T.x0 && x <= T.x0 + size && z >= T.z0 &&
                      z <= T.z0 + size))) {
        continue;
      }
      L.on = more = true;
      for (const T of W.tiles.list) {
        if (over(T, L.b)) take.add(T);
      }
    }
  }
  const tiles = W.tiles.list.filter((T) => take.has(T)).map((T) => {
    const q = u16(T.h);
    const h = new Float32Array(NN * NN);
    for (let k = 0; k < h.length; k++) {
      h[k] = T.min + q[k] / 100;
    }
    const wet = new Uint8Array(NN * NN);
    sinkWater(h, T.x0, T.z0, step, NN, NN, wet);
    const o = {
      x0: T.x0,
      z0: T.z0,
      x1: T.x0 + size,
      z1: T.z0 + size,
      min: T.min,
      h,
      wet,
      c: bytes(T.c),
      ix: Math.round(T.x0 / size),
      iz: Math.round(T.z0 / size),
    };
    map.set(key(o.ix, o.iz), o);
    bounds.x0 = Math.min(bounds.x0, o.x0);
    bounds.z0 = Math.min(bounds.z0, o.z0);
    bounds.x1 = Math.max(bounds.x1, o.x1);
    bounds.z1 = Math.max(bounds.z1, o.z1);
    return o;
  });
  const rings = W.far.rings.map((R) => {
    const q = u16(R.h);
    const h = new Float32Array(R.nx * R.nz);
    for (let k = 0; k < h.length; k++) {
      h[k] = R.min + q[k] / 10;
    }
    const raw = h.slice();
    const wet = new Uint8Array(h.length);
    sinkWater(h, R.x0, R.z0, R.step, R.nx, R.nz, wet);
    return {
      step: R.step,
      x0: R.x0,
      z0: R.z0,
      nx: R.nx,
      nz: R.nz,
      x1: R.x0 + (R.nx - 1) * R.step,
      z1: R.z0 + (R.nz - 1) * R.step,
      h,
      raw,
      wet,
      c: R.c ? bytes(R.c) : null,
    };
  });
  // The tile under a point; a point on a tile's edge belongs to either
  // neighbour (both hold the same heights there).
  const tileAt = (x, z) => {
    const ix = Math.floor(x / size);
    const iz = Math.floor(z / size);
    const T = map.get(key(ix, iz));
    if (T) return T;
    const jx = Math.floor((x - 1e-6) / size);
    const jz = Math.floor((z - 1e-6) / size);
    if (jx === ix && jz === iz) return null;
    return map.get(key(jx, jz)) || map.get(key(jx, iz)) ||
        map.get(key(ix, jz)) || null;
  };
  const bil = (h, nx, nz, fx, fz) => {
    fx = clamp(fx, 0, nx - 1);
    fz = clamp(fz, 0, nz - 1);
    const i = Math.min(nx - 2, Math.floor(fx));
    const j = Math.min(nz - 2, Math.floor(fz));
    const u = fx - i;
    const v = fz - j;
    const k = j * nx + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) +
        (h[k + nx] * (1 - u) + h[k + nx + 1] * u) * v;
  };
  const ringAt = (x, z) => {
    for (const R of rings) {
      if (x >= R.x0 && x <= R.x1 && z >= R.z0 && z <= R.z1) {
        return bil(R.h, R.nx, R.nz, (x - R.x0) / R.step, (z - R.z0) / R.step);
      }
    }
    // Past the last ring: its edge.
    const R = rings[rings.length - 1];
    return bil(R.h, R.nx, R.nz, (x - R.x0) / R.step, (z - R.z0) / R.step);
  };
  const natAt = (x, z) => {
    const T = tileAt(x, z);
    return T ? bil(T.h, NN, NN, (x - T.x0) / step, (z - T.z0) / step) :
               ringAt(x, z);
  };
  const inCorridor = (x, z) => !!tileAt(x, z);
  const cover = (x, z) => {
    const T = tileAt(x, z);
    if (!T) return 0;
    const i = clamp(Math.round((x - T.x0) / CS), 0, CN - 1);
    const j = clamp(Math.round((z - T.z0) / CS), 0, CN - 1);
    return T.c[j * CN + i];
  };
  // The 20 m ring as drawn: under the corridor tiles 1.5 m below the lowest
  // ground within 10 m (the tiles lie over it; at their outer edges a skirt
  // reaches down to it, sized from this).
  {
    const R = rings[0];
    const y = R.drawn = R.h.slice();
    const under = R.under = new Uint8Array(y.length);
    for (let j = 0; j < R.nz; j++) {
      for (let i = 0; i < R.nx; i++) {
        const x = R.x0 + i * R.step;
        const z = R.z0 + j * R.step;
        const k = j * R.nx + i;
        if (!tileAt(x, z)) continue;
        let m = y[k];
        for (const [ox, oz] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) {
          m = Math.min(m, natAt(x + ox, z + oz));
        }
        y[k] = m - 1.5;
        under[k] = 1;
      }
    }
  }
  const ring0At = (x, z) => {
    const R = rings[0];
    return bil(R.drawn, R.nx, R.nz, (x - R.x0) / R.step, (z - R.z0) / R.step);
  };
  const farCover = (x, z) => {
    const R = rings[0];
    if (!R.c) return 0;
    const i = Math.round((x - R.x0) / R.step);
    const j = Math.round((z - R.z0) / R.step);
    return i < 0 || j < 0 || i >= R.nx || j >= R.nz ? 0 : R.c[j * R.nx + i];
  };
  // The height on the 20 m ring as drawn: cell (i, j) is two triangles split
  // from (i + 1, j) to (i, j + 1) (as farMesh builds it).
  const farGround = (x, z) => {
    const R = rings[0];
    const fx = (x - R.x0) / R.step;
    const fz = (z - R.z0) / R.step;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= R.nx - 1 || j >= R.nz - 1) return NaN;
    const a = j * R.nx + i;
    const b = a + 1;
    const c = a + R.nx;
    const d = c + 1;
    if (R.wet[a] || R.wet[b] || R.wet[c] || R.wet[d]) return NaN;
    const u = fx - i;
    const v = fz - j;
    const h = R.drawn;
    return u + v <= 1 ?
        h[a] + (h[b] - h[a]) * u + (h[c] - h[a]) * v :
        h[d] + (h[c] - h[d]) * (1 - u) + (h[b] - h[d]) * (1 - v);
  };
  const RW = {
    W,
    size,
    step,
    NN,
    tiles,
    rings,
    water,
    bounds,
    tileAt,
    natAt,
    ringAt,
    ring0At,
    inCorridor,
    cover,
    farCover,
    farGround,
    COVER,
    corridor: CORRIDOR,
  };
  // The real altitude (m above sea) of a world height y is
  // RW.alt[0] + RW.alt[1] * y. The world is steepened by its height scale
  // round ref (tools/realroad/vscale.py, the world file's vscale and ref;
  // none: 1), taken out again here: real = ref + (alt0 + y - ref) / vscale.
  // passstyle.js draws the tree line and the snow by it.
  {
    const k = W.vscale || 1;
    const ref = W.ref != null ? W.ref : W.alt0;
    RW.alt = [ref + (W.alt0 - ref) / k, 1 / k];
  }
  // The camera's far plane must reach the last ring's corners.
  RW.farReach =
      Math.max(...rings.map(
          (R) => Math.hypot(Math.max(-R.x0, R.x1), Math.max(-R.z0, R.z1)))) +
      500;
  RW.fineGround = (t, sc, mat) => fineGround(RW, t, sc, mat);
  RW.farMesh = (mat, coarse) => farMesh(RW, mat, coarse);
  RW.waterMeshes = (mat) => waterMeshes(RW, mat);
  RW.parkingMeshes = (t, surf, mats) => parkingMeshes(RW, t, surf, mats);
  RW.parkingOutlines = (t) => parkingOutlines(RW, t);
  RW.lotMarks = (t) => lotMarks(RW, t);
  RW.houses = (surf, t) => houseMesh(RW, surf, t);
  return RW;
}

// ---------------------------------------------------------------------------
// The fine ground along the road.
//
// Each corridor tile keeps its own 65 x 65 heights (edges shared with the
// neighbour, the same numbers on both sides), so the ground only exists where
// the data has it: a long road does not pay for its whole bounding box. On
// top of the baked ground the road bed: under the asphalt a little below the
// road, beside it the ground the bikes ride (track.roadY, which on a real
// road rides groundAt: the baked strip), then back into the tile's own ground
// over 8 m.
//
// The 2 m grid cannot follow the shoulder (the strip eases in over 1.5 m) or
// the strip's 1 m steps closely enough for a bike riding the verge, so the
// verge gets its own finer mesh (the drape, below) laid on the physics'
// ground. The grid lies under it where it would poke through, and the
// drape's outer edge lies on the grid: no floating verge, no gaps.

// The forest share at a tile's 2 m node (k, j): the share of its 4 m cover
// nodes (one, two or four of them) that are forest.
const FOREST = (c) => c >= 1 && c <= 3;
function forestAt(T, k, j) {
  const CN = (T.x1 - T.x0) / 4 + 1;
  const k0 = k >> 1;
  const k1 = (k + 1) >> 1;
  const j0 = j >> 1;
  const j1 = (j + 1) >> 1;
  const c = T.c;
  return (FOREST(c[j0 * CN + k0]) + FOREST(c[j0 * CN + k1]) +
          FOREST(c[j1 * CN + k0]) + FOREST(c[j1 * CN + k1])) /
      4;
}
/**
 * Builds the fine ground on the corridor tiles with the road bed on top, and
 * the verge drape, and returns the surface query passstyle.js grows things
 * by. Also sets RW.E, RW.drapeAt, RW.drawnAt, RW.drapeCols, RW.gridY.
 * @param {!Object} RW The decoded world (make).
 * @param {!Object} t The track.
 * @param {?Object} sc The scene to add the meshes to; none: no meshes.
 * @param {?Object} mat The terrain material (THREE.Material).
 * @return {{surf: function(number, number): !Object, yLo: number,
 *     yHi: number, E: !Array<!Float32Array>, info: !Object}} surf(x, z)
 *     gives {y, e, w, v} (one shared object); yLo, yHi the ground's height
 *     range; info the tile count, near nodes and build time [ms].
 */
function fineGround(RW, t, sc, mat) {
  const THREE = root.THREE;
  const {NN, step, tiles} = RW;
  const N = t.n;
  const hw = t.hw;
  const T0 = performance.now();
  // R: as far [m] as the road shapes what grows (GE, as on the pass); RB: as
  // far as it shapes the ground.
  const W = t.strip ? t.strip.w : 16;
  const R = 22;
  const RB = 34;
  // RW.E: for the checks.
  const E = RW.E = drapeReach(t, W);
  // XR: how far each row of the drape is the physics' own ground, out to its
  // first column at or past half a metre short of its reach. XN: its next
  // column, the first on the grid; XC: XN's column index.
  const COLS = drapeCols(hw, W);
  const XR = [new Float32Array(N), new Float32Array(N)];
  const XN = [new Float32Array(N), new Float32Array(N)];
  const XC = [new Int16Array(N), new Int16Array(N)];
  // A rideable verge's end, a row's own or its neighbours': between two rows
  // the drape is the physics' ground out to the wider one.
  const vergeEnd = (s, i) => Math.max(
      t.bar[s][Math.max(0, i - 1)], t.bar[s][i],
      t.bar[s][Math.min(N - 1, i + 1)]);
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < N; i++) {
      let c = 0;
      while (c < COLS.length - 2 && COLS[c] < E[s][i] - 0.5 - 1e-6) {
        c++;
      }
      XR[s][i] = Math.min(COLS[c], Math.max(W, vergeEnd(s, i)));
      XN[s][i] = COLS[c + 1];
      XC[s][i] = c + 1;
    }
  }
  // XR is exact no further than the ground strip's edge W or the rideable
  // verge's end, whichever is further: past both the physics holds the
  // strip's last value level, which is no ground and no bike reaches. A drape
  // reaching past them (a verge out to the strip's edge, a parking lot) runs
  // from the physics' ground there onto the grid at its reach over the
  // columns between (blend; elsewhere XR and XN are neighbouring columns and
  // nothing changes). On the verge itself, past W too, it is the physics'
  // ground: what the bikes ride.
  const blend = (sd, k, d) => {
    const a = XR[sd][k];
    const b = XN[sd][k];
    return d >= b - 1e-6 ? 1 : smoothstep(a, b, d);
  };
  // Between XR and XN the same ground the grid's nodes take there (below):
  // from the physics' level value into the baked ground over 8 m past the
  // strip's edge and the verge, then onto the grid as drawn at the reach. So
  // drape and grid have one shape and the grid need hardly be sunk under it.
  const blendY = (sd, k, d, g) => {
    const f = blend(sd, k, d);
    if (f === 1) return g;
    const sg = sd ? 1 : -1;
    const x = t.px[k] + t.nx[k] * sg * d;
    const z = t.pz[k] + t.nz[k] * sg * d;
    const P = Math.max(W, vergeEnd(sd, k));
    return lerp(
        lerp(t.groundAt(k, sg * d), RW.natAt(x, z), smoothstep(P, P + 8, d)), g,
        f);
  };
  // Per tile: ground height GH, metres past the barrier GE (99 far from the
  // road), the terrain shader's distance from the road RD, and the nearest
  // road sample NI (-1 far from the road) for surf()'s exact answer next to
  // the road.
  let yLo = 1e9;
  let yHi = -1e9;
  let near = 0;
  for (const T of tiles) {
    const n2 = NN * NN;
    const CV = T.CV = new Uint8Array(n2);
    const GH = T.GH = T.h.slice();
    const GE = T.GE = new Float32Array(n2).fill(99);
    const RD = T.RD = new Float32Array(n2).fill(99);
    const NI = T.NI = new Int32Array(n2).fill(-1);
    const cand = [];
    for (let i = 0; i < N; i++) {
      if (t.px[i] > T.x0 - RB && t.px[i] < T.x1 + RB && t.pz[i] > T.z0 - RB &&
          t.pz[i] < T.z1 + RB) {
        cand.push(i);
      }
    }
    if (cand.length) {
      for (let j = 0; j < NN; j++) {
        for (let k = 0; k < NN; k++) {
          const x = T.x0 + k * step;
          const z = T.z0 + j * step;
          const v = j * NN + k;
          // Nearest sample: every 4th first, then all of them round the best
          // (and only for points that can be near the road).
          let b = -1;
          let bd = 1e18;
          for (let q = 0; q < cand.length; q += 4) {
            const i = cand[q];
            const dx = t.px[i] - x;
            const dz = t.pz[i] - z;
            const dd = dx * dx + dz * dz;
            if (dd < bd) {
              bd = dd;
              b = q;
            }
          }
          if (bd > (RB + 3) * (RB + 3)) continue;
          let i = cand[b];
          for (let q = Math.max(0, b - 6);
               q <= Math.min(cand.length - 1, b + 6); q++) {
            const c = cand[q];
            const dx = t.px[c] - x;
            const dz = t.pz[c] - z;
            const dd = dx * dx + dz * dz;
            if (dd <= bd) {
              bd = dd;
              i = c;
            }
          }
          const d = Math.sqrt(bd);
          if (d > RB) continue;
          const lat = t.lateral(i, x, z);
          const a = Math.abs(lat);
          const s = lat >= 0 ? 1 : 0;
          const Es = E[s][i];
          const al = t.along(i, x, z);
          // Past either end of the road the ground stays as it is (the real
          // road runs on in it), and nothing grows on its line.
          if (Math.abs(al) > 1.5) {
            if (d <= R) GE[v] = a - t.bar[s][i];
            continue;
          }
          // The grid is the physics' own ground out to the drape's reach, or
          // to the end of the rideable verge where that lies further out (the
          // drape is pulled in on a hairpin's inside: there the grid is what
          // the bikes ride), and a grid cell beyond; it eases back into the
          // tile's own ground over the next 8 m. So where the drape ends, the
          // grid it is laid onto is the same ground: no step, no gap to look
          // through. Under the asphalt it lies a little below the road. Where
          // the grid's 2 m triangles would stand above the drape, they are
          // lowered just enough (sinkUnderDrape, after all nodes).
          //
          // Past the ground strip's edge W and the rideable verge: the baked
          // ground, eased in over 8 m. There the physics holds the strip's last
          // value level, which is no ground; drawn out to the drape's reach,
          // that level shelf stood a metre over a parking lot past the edge
          // (the Oberjoch's lot outside hairpin 3198). Easing from there keeps
          // the drape running onto the grid past them from bending. On a verge
          // reaching past W: the physics' level value, which the bikes ride.
          //
          // And out to where the uphill bank is laid back (track.js _layBack,
          // layEnd): eased into the DEM's own cut from the drape on, otherwise
          // the bank rose again over the 8 m past it.
          const P = Math.max(W, vergeEnd(s, i));
          const p0 = t.roadY(x, z, i);
          const phys = a > P ? lerp(p0, GH[v], smoothstep(P, P + 8, a)) : p0;
          const L0 = Math.max(
              Es, Math.min(t.bar[s][i], W), t.layEnd ? t.layEnd[s][i] : 0);
          GH[v] = a <= hw + 0.15 ? phys - 0.12 :
              a <= L0 + 2        ? phys :
                            lerp(phys, GH[v], smoothstep(L0 + 2, L0 + 10, a));
          if (d <= R) {
            GE[v] = a - t.bar[s][i];
            RD[v] = a - (hw + 0.8);
          }
          if (a <=
              Math.max(
                  E[s][Math.max(0, i - 1)], Es, E[s][Math.min(N - 1, i + 1)]) +
                  2) {
            NI[v] = i;
            near++;
          }
          // Under the ribbon and the drape (theirs and the neighbours' reach,
          // less the half metre where it runs onto the grid) nothing of the
          // grid shows (CV). Not past the road's first and last
          // cross-sections, where no drape covers it.
          if (a <= Math.min(
                       E[s][Math.max(0, i - 1)], E[s][i],
                       E[s][Math.min(N - 1, i + 1)]) -
                      0.6 &&
              (i > 0 || al >= 0) && (i < N - 1 || al <= 0)) {
            CV[v] = 1;
          }
        }
      }
    }
  }
  for (const T of tiles) {
    const FO = T.FO = new Float32Array(NN * NN);
    for (let j = 0; j < NN; j++) {
      for (let k = 0; k < NN; k++) {
        FO[j * NN + k] = forestAt(T, k, j);
      }
    }
  }
  // The grid's ground as drawn (two triangles per cell, split from (k + 1, j)
  // to (k, j + 1)), and its forest share.
  const cellAt = (x, z) => {
    const T = RW.tileAt(x, z);
    if (!T) return null;
    const fx = clamp((x - T.x0) / step, 0, NN - 1);
    const fz = clamp((z - T.z0) / step, 0, NN - 1);
    const ix = Math.min(NN - 2, Math.floor(fx));
    const iz = Math.min(NN - 2, Math.floor(fz));
    return [T, iz * NN + ix, fx - ix, fz - iz];
  };
  const tri = (A, a, u, v) => {
    const bb = a + NN;
    const c = bb + 1;
    const d = a + 1;
    return u + v <= 1 ?
        A[a] + (A[d] - A[a]) * u + (A[bb] - A[a]) * v :
        A[c] + (A[bb] - A[c]) * (1 - u) + (A[d] - A[c]) * (1 - v);
  };
  const gridY = (x, z) => {
    const q = cellAt(x, z);
    return q ? tri(q[0].GH, q[1], q[2], q[3]) : NaN;
  };
  const gridFo = (x, z) => {
    const q = cellAt(x, z);
    return q ? tri(q[0].FO, q[1], q[2], q[3]) : 0;
  };
  // A drape vertex's height (row k, side sd, column c), as drape() builds it:
  // the physics' ground out to the row's exact reach XR, on the grid from its
  // next column XN (0.2 m under the physics' ground where there is no grid).
  const vY = (k, sd, c) => {
    const sg = sd ? 1 : -1;
    const d = COLS[c];
    if (d <= XR[sd][k] + 1e-6) return t.groundAt(k, sg * d);
    const g = gridY(t.px[k] + t.nx[k] * sg * d, t.pz[k] + t.nz[k] * sg * d);
    if (g !== g) return t.groundAt(k, sg * d) - 0.2;
    return blendY(sd, k, d, g);
  };
  // The strip of quads between rows i - 1 and i reaches CM[s][i] columns: out
  // to the wider row's first column on the grid.
  const CM = [0, 1].map((sd) => {
    const a = new Int32Array(N);
    for (let i = 1; i < N; i++) {
      a[i] = Math.max(XC[sd][i - 1], XC[sd][i]);
    }
    return a;
  });
  // Where a straight piece of the drape's border (from p to q, {x, z})
  // crosses the grid's cell edges and diagonals (x, z and x + z on whole
  // cells): the fractions along it, so the border can bend with the grid.
  const crossings = (p, q) => {
    const f = [];
    for (const [a, b] of [
             [p.x / step, q.x / step], [p.z / step, q.z / step],
             [(p.x + p.z) / step, (q.x + q.z) / step]]) {
      if (Math.abs(b - a) < 1e-9) continue;
      for (let k = Math.ceil(Math.min(a, b) + 1e-6); k < Math.max(a, b) - 1e-6;
           k++) {
        f.push((k - a) / (b - a));
      }
    }
    return f.sort((u, v) => u - v)
        .filter(
            (u, k, A) =>
                u > 1e-4 && u < 1 - 1e-4 && (!k || u - A[k - 1] > 1e-4));
  };
  // A quad of the drape at its border (its outer side, or a side along a row
  // the next strip does not reach) follows the grid: every point where the
  // border crosses a cell edge or diagonal of the grid is a vertex on the
  // grid, so between them both are straight and the same. Such a quad is a
  // fan of triangles from one of its inner corners: ringOf gives its points
  // in order ({x, y, z, d, k, c} with k, c for a corner) and the fan's corner
  // o; null for a quad inside the drape.
  const ringOf = (sd, i, c) => {
    const cm = CM[sd];
    const outer = c + 1 === cm[i];
    const lo = i - 1 === 0 || c >= cm[i - 1];
    const hi = i === N - 1 || c >= cm[i + 1];
    if (!outer && !lo && !hi) return null;
    const sg = sd ? 1 : -1;
    const pt = (k, cc) => {
      const x = t.px[k] + t.nx[k] * sg * COLS[cc];
      const z = t.pz[k] + t.nz[k] * sg * COLS[cc];
      const y = vY(k, sd, cc);
      return {
        k,
        c: cc,
        x,
        z,
        y,
        d: COLS[cc],
        g: COLS[cc] > XR[sd][k] + 1e-6 && gridY(x, z) === y,
      };
    };
    const A = pt(i - 1, c);
    const A1 = pt(i - 1, c + 1);
    const B = pt(i, c);
    const B1 = pt(i, c + 1);
    const edge = (p, q) => {
      const L = [p];
      if (!p.g || !q.g) return L;
      for (const f of crossings(p, q)) {
        const x = p.x + (q.x - p.x) * f;
        const z = p.z + (q.z - p.z) * f;
        const g = gridY(x, z);
        L.push({
          x,
          z,
          y: g === g ? g : p.y + (q.y - p.y) * f,
          d: p.d + (q.d - p.d) * f,
        });
      }
      return L;
    };
    const ring = [].concat(
        lo ? edge(A, A1) : [A], outer ? edge(A1, B1) : [A1],
        hi ? edge(B1, B) : [B1], [B]);
    return {ring, o: lo && !hi ? ring.length - 1 : 0};
  };
  // Barycentric height over a triangle of {x, y, z}, NaN outside.
  const inTri = (x, z, p, q, r) => {
    const den = (q.z - r.z) * (p.x - r.x) + (r.x - q.x) * (p.z - r.z);
    if (Math.abs(den) < 1e-12) return NaN;
    const u = ((q.z - r.z) * (x - r.x) + (r.x - q.x) * (z - r.z)) / den;
    const w = ((r.z - p.z) * (x - r.x) + (p.x - r.x) * (z - r.z)) / den;
    const v = 1 - u - w;
    return u >= -1e-4 && w >= -1e-4 && v >= -1e-4 ?
        u * p.y + w * q.y + v * r.y :
        NaN;
  };
  // The drape's height at (x, z) exactly as drawn: its own two triangles
  // between rows i and i + 1, columns c and c + 1, split from (i, c + 1) to
  // (i + 1, c), or the border fans (ringOf). NaN where no drape is drawn.
  const drapeAt = (x, z, hint) => {
    let i = t.nearest(x, z, hint);
    if (t.along(i, x, z) < 0) i = i - 1;
    if (i < 0 || i >= N - 1) return NaN;
    const lat = t.lateral(i, x, z);
    const sd = lat < 0 ? 0 : 1;
    const sg = sd ? 1 : -1;
    const a = Math.abs(lat);
    const cm = Math.max(XC[sd][i], XC[sd][i + 1]);
    if (a < hw) return t.roadY(x, z, i);  // the asphalt
    let c0 = 0;
    while (c0 < cm - 1 && COLS[c0 + 1] <= a) {
      c0++;
    }
    for (const c of [c0, c0 - 1, c0 + 1]) {
      if (c < 0 || c >= cm) continue;
      const R = ringOf(sd, i + 1, c);
      if (R) {
        const {ring, o} = R;
        for (let k = 1; k < ring.length - 1; k++) {
          const y = inTri(
              x, z, ring[o], ring[(o + k) % ring.length],
              ring[(o + k + 1) % ring.length]);
          if (y === y) return y;
        }
        continue;
      }
      const P = (k, cc) => ({
        x: t.px[k] + t.nx[k] * sg * COLS[cc],
        z: t.pz[k] + t.nz[k] * sg * COLS[cc],
        y: vY(k, sd, cc),
      });
      const A = P(i, c);
      const B = P(i, c + 1);
      const C = P(i + 1, c);
      const D = P(i + 1, c + 1);
      let y = inTri(x, z, A, B, C);
      if (y === y) return y;
      y = inTri(x, z, B, D, C);
      if (y === y) return y;
    }
    // On a row's own line, a hair off both triangles.
    return a <= Math.min(XR[sd][i], XR[sd][i + 1]) + 1e-6 ? t.roadY(x, z, i) :
                                                            NaN;
  };
  // drapeAt, drapeCols and gridY: for the checks.
  RW.drapeAt = drapeAt;
  RW.drapeCols = {COLS, XR, XN, XC};
  RW.gridY = gridY;
  // The topmost ground drawn at (x, z): the drape where it is drawn, else the
  // grid (parkingMeshes lays the bays on it). A grid triangle wholly under
  // the drape is not drawn, so it does not count.
  RW.drawnAt = (x, z, hint) => {
    const q = cellAt(x, z);
    let g = NaN;
    if (q) {
      const [T, a, u, v] = q;
      const C = T.CV;
      const V = u + v <= 1 ? [a, a + NN, a + 1] : [a + NN, a + NN + 1, a + 1];
      if (!(C[V[0]] && C[V[1]] && C[V[2]])) g = tri(T.GH, a, u, v);
    }
    const i = t.nearest(x, z, hint == null ? -1 : hint);
    const y = Math.abs(t.lateral(i, x, z)) < hw + 22 ? drapeAt(x, z, i) : NaN;
    return y === y && !(g > y) ? y : g === g ? g : y === y ? y : RW.natAt(x, z);
  };
  sinkUnderDrape(RW, t, E, XR, COLS, drapeAt, XN);
  for (const T of tiles) {
    for (let v = 0; v < T.GH.length; v++) {
      if (T.GH[v] < yLo) yLo = T.GH[v];
      if (T.GH[v] > yHi) yHi = T.GH[v];
    }
  }
  // The height at the grid node nearest (x, z), across tile edges (for
  // normals without seams).
  const gh = (x, z) => {
    const T = RW.tileAt(x, z);
    if (!T) return NaN;
    const k = clamp(Math.round((x - T.x0) / step), 0, NN - 1);
    const j = clamp(Math.round((z - T.z0) / step), 0, NN - 1);
    return T.GH[j * NN + k];
  };
  if (sc && mat) {
    // Tiles drawn in blocks of 2 x 2 (fewer draw calls, still culled block by
    // block).
    const keyOf = (ix, iz) => RW.tileAt(ix * RW.size + 1, iz * RW.size + 1);
    const blocks = new Map();
    for (const T of tiles) {
      const k = Math.floor(T.ix / 2) + ',' + Math.floor(T.iz / 2);
      (blocks.get(k) || blocks.set(k, []).get(k)).push(T);
    }
    for (const [, list] of blocks) {
      const pos = [];
      const nor = [];
      const rd = [];
      const fo = [];
      const idx = [];
      for (const T of list) {
        const base0 = pos.length / 3;
        for (let j = 0; j < NN; j++) {
          for (let k = 0; k < NN; k++) {
            const v = j * NN + k;
            const x = T.x0 + k * step;
            const z = T.z0 + j * step;
            const y = T.GH[v];
            const G = T.GH;
            const hx0 = k > 0 ? G[v - 1] : gh(x - step, z);
            const hx1 = k < NN - 1 ? G[v + 1] : gh(x + step, z);
            const hz0 = j > 0 ? G[v - NN] : gh(x, z - step);
            const hz1 = j < NN - 1 ? G[v + NN] : gh(x, z + step);
            const sx = (isNaN(hx1) ? y : hx1) - (isNaN(hx0) ? y : hx0);
            const sz = (isNaN(hz1) ? y : hz1) - (isNaN(hz0) ? y : hz0);
            const wx = (isNaN(hx0) || isNaN(hx1) ? 1 : 2) * step;
            const wz = (isNaN(hz0) || isNaN(hz1) ? 1 : 2) * step;
            const nx = -sx / wx;
            const nz = -sz / wz;
            const l = Math.hypot(nx, 1, nz);
            pos.push(x, y, z);
            nor.push(nx / l, 1 / l, nz / l);
            rd.push(T.RD[v]);
            fo.push(T.FO[v]);
          }
        }
        // Left out: a triangle with all three corners under the ribbon and
        // the drape, or under a lake (never seen, never shaded).
        const CV = T.CV;
        const WT = T.wet;
        const off = (a, b, c) =>
            (CV[a] && CV[b] && CV[c]) || (WT[a] && WT[b] && WT[c]);
        for (let j = 0; j < NN - 1; j++) {
          for (let k = 0; k < NN - 1; k++) {
            const a = j * NN + k;
            const bb = a + NN;
            const c = bb + 1;
            const d = a + 1;
            if (!off(a, bb, d)) idx.push(base0 + a, base0 + bb, base0 + d);
            if (!off(bb, c, d)) idx.push(base0 + bb, base0 + c, base0 + d);
          }
        }
        // A skirt down from every edge no other tile continues, to a metre
        // below the 20 m ring there (which lies under the tiles).
        const edges = [
          [0, -1, (q) => q],
          [1, 0, (q) => q * NN + NN - 1],
          [0, 1, (q) => (NN - 1) * NN + q],
          [-1, 0, (q) => q * NN],
        ];
        for (const [ex, ez, at] of edges) {
          if (keyOf(T.ix + ex, T.iz + ez)) continue;
          const base = pos.length / 3;
          for (let q = 0; q < NN; q++) {
            const v = base0 + at(q);
            const x = pos[v * 3];
            const y = pos[v * 3 + 1];
            const z = pos[v * 3 + 2];
            pos.push(x, Math.min(y - 1, RW.ring0At(x, z) - 1), z);
            nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]);
            rd.push(99);
            fo.push(fo[v]);
          }
          // Both windings: it faces out whichever side it is on.
          for (let q = 0; q < NN - 1; q++) {
            const a = base0 + at(q);
            const c = base0 + at(q + 1);
            const a2 = base + q;
            const c2 = base + q + 1;
            idx.push(a, a2, c, c, a2, c2, a, c, a2, c, c2, a2);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('aRoad', new THREE.Float32BufferAttribute(rd, 1));
      g.setAttribute(
          'aGrav',
          new THREE.Float32BufferAttribute(
              new Float32Array(rd.length).fill(-9), 1));
      g.setAttribute('aFor', new THREE.Float32BufferAttribute(fo, 1));
      g.setAttribute(
          'aRock',
          new THREE.Float32BufferAttribute(new Float32Array(rd.length), 1));
      g.setIndex(idx);
      g.computeBoundingSphere();
      // Drawn after the rest of the solid picture (renderOrder 1; the far
      // rings 2): the ground's shader is the costliest there is, and drawn
      // first it was worked out under every tuft, tree, wall and house that
      // then covered it. Drawn last, the depth test skips those pixels. The
      // picture is the same (depth decides, not the order; the drape keeps
      // its offset). Measured on the Oberjoch (M1 Pro, Hoch): 0.8 ms on
      // average (0.1-2.1) of a 10.4 ms frame.
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.name = 'rwTile';
      m.renderOrder = 1;
      sc.add(m);
    }
    drape(RW, t, XR, COLS, CM, ringOf, sc, mat, gridY, gridFo, blend, blendY);
  }
  // What stands where, as passstyle.js's surf() for the other tracks: the
  // grid's triangles exactly as drawn. Next to the road (within the drape)
  // the answer is the physics' own ground, which is what the drape shows
  // there and what the bikes ride.
  //
  // surfE.v: room for grass on the rideable verge (passstyle.js grows it
  // where v >= 0.45, taller from there to a metre on): the metres past the
  // ribbon's edge on a grass verge, less the barrier's own depth in front of
  // a rail or bales (-1 on a verge that is not grass). NaN elsewhere, where
  // grass goes by e as on every track.
  const GRASS = AX.SURF.GRASS;
  const surfE = {y: 0, e: 0, w: 0, v: NaN};
  const surf = (x, z) => {
    const T = RW.tileAt(x, z);
    surfE.w = 0;
    surfE.v = NaN;
    if (!T) {
      surfE.y = RW.natAt(x, z);
      surfE.e = 99;
      return surfE;
    }
    const fx = clamp((x - T.x0) / step, 0, NN - 1);
    const fz = clamp((z - T.z0) / step, 0, NN - 1);
    const ix = Math.min(NN - 2, Math.floor(fx));
    const iz = Math.min(NN - 2, Math.floor(fz));
    const u = fx - ix;
    const v = fz - iz;
    const a = iz * NN + ix;
    const bb = a + NN;
    const c = bb + 1;
    const d = a + 1;
    const GH = T.GH;
    const GE = T.GE;
    if (u + v <= 1) {
      surfE.y = GH[a] + (GH[d] - GH[a]) * u + (GH[bb] - GH[a]) * v;
      surfE.e = GE[a] + (GE[d] - GE[a]) * u + (GE[bb] - GE[a]) * v;
    } else {
      surfE.y = GH[c] + (GH[bb] - GH[c]) * (1 - u) + (GH[d] - GH[c]) * (1 - v);
      surfE.e = GE[c] + (GE[bb] - GE[c]) * (1 - u) + (GE[d] - GE[c]) * (1 - v);
    }
    const h = T.NI[(v < 0.5 ? iz : iz + 1) * NN + (u < 0.5 ? ix : ix + 1)];
    if (h >= 0) {
      const i = t.nearest(x, z, h);
      const lat = t.lateral(i, x, z);
      const s = lat >= 0 ? 1 : 0;
      const al = Math.abs(lat);
      const along = t.along(i, x, z);
      if (Math.abs(along) < 1.5) {
        const b = t.bar[s][i];
        const bt = t.barType[s][i];
        const c = al - (hw + 0.15);
        // Where both rows are the physics' ground, the drape matches it to a
        // few centimetres: roadY is cheaper.
        if (al <= reach(t, XR[s], i, along)) {
          surfE.y = t.roadY(x, z, i);
          surfE.e = al - b;
        } else if (al <= reachOut(t, XN[s], i, along)) {
          const y = drapeAt(x, z, i);
          if (y === y) {
            surfE.y = y;
            surfE.e = al - b;
          }
        }
        if (al < b) {
          surfE.v = t.vergeSurf[s][i] !== GRASS ? -1 :
              bt <= 1                           ? Math.min(c, b - 0.3 - al) :
                                                  c;
        }
      }
    }
    return surfE;
  };
  return {
    surf,
    yLo,
    yHi,
    E,
    info: {tiles: tiles.length, near, ms: Math.round(performance.now() - T0)},
  };
}

/**
 * How far out the drape goes, per side and sample: a metre past the barrier
 * (the rideable verge ends at it). A verge that reaches the strip's edge (a
 * parking lot, a meadow verge 15 m wide) goes on 2.5 m or more past the
 * edge: the physics' ground to the edge and from there onto the grid (past
 * the edge the physics holds the strip's last value level, which is no
 * ground; the grid there is the baked ground, as graded round a parking
 * lot). Pulled in where it would reach another leg of the road (hairpin
 * insides) or fold over the next cross-section on the inside of a bend
 * (there the grid, laid on the physics' ground out to the barrier, is the
 * verge).
 * @param {!Object} t The track.
 * @param {number} W The ground strip's edge [m from the centre line].
 * @return {!Array<!Float32Array>} The reach [m] from the centre line, per
 *     side (0 left, 1 right) and sample.
 */
function drapeReach(t, W) {
  const N = t.n;
  const hw = t.hw;
  const E = [new Float32Array(N), new Float32Array(N)];
  const MIN = hw + 0.75;
  for (let s = 0; s < 2; s++) {
    const sg = s ? 1 : -1;
    // A row reaches as far as its neighbours' verges too: between two rows
    // the drape is the physics' ground out to the wider one's verge end on
    // both of them (where a rail ends and a wide verge begins, the verge's
    // half of the strip between).
    const want = (i) => {
      const b = t.bar[s][clamp(i, 0, N - 1)];
      return b < W - 1 ? Math.max(b + 1, MIN) : clamp(b + 2, W + 2.5, W + 4);
    };
    for (let i = 0; i < N; i++) {
      let e = Math.max(want(i - 1), want(i), want(i + 1));
      const p =
          (k, d) => [t.px[k] + t.nx[k] * sg * d, t.pz[k] + t.nz[k] * sg * d];
      for (; e > MIN; e -= 0.5) {
        const [x, z] = p(i, e);
        const j = t.nearest(x, z, -1);
        if (Math.abs(j - i) > 8) continue;
        if (i + 1 < N) {
          const [x1, z1] = p(i + 1, e);
          if (t.along(i, x1, z1) < 0.1 * t.ds) continue;
        }
        if (i > 0) {
          const [x0, z0] = p(i - 1, e);
          if (t.along(i, x0, z0) > -0.1 * t.ds) continue;
        }
        break;
      }
      E[s][i] = Math.max(e, MIN);
    }
    // The reach may jump from one sample to the next, where a rail ends and a
    // wide verge begins: the drape's edge lies on the grid whatever its
    // reach.
  }
  return E;
}

// The drape's reach at a point `along` metres from sample i, between two of
// its rows: as far as both are the physics' ground (reach), as far as it is
// drawn (reachOut).
const reach = (t, Es, i, along) => {
  const j = clamp(i + (along < 0 ? -1 : 1), 0, t.n - 1);
  return Math.min(Es[i], Es[j]);
};
const reachOut = (t, Es, i, along) => {
  const j = clamp(i + (along < 0 ? -1 : 1), 0, t.n - 1);
  return Math.max(Es[i], Es[j]);
};
/**
 * Lowers the grid where it would stand above the drape or the ribbon. The
 * grid's triangles span 2 m, while the drape and the ribbon follow the ground
 * every 25 cm to a metre: in a gully beside the road, at the foot of a bank
 * or over a shoulder a straight 2 m triangle would stand above them.
 * Wherever a drawn triangle (one not wholly under the drape) lies over the
 * drape or the ribbon, its corners are lowered until it is 2.5 cm under them
 * (half a centimetre in the drape's last exact metre; past that the drape
 * runs onto the grid). Each node by the most any of its triangles needs, a
 * node on a tile's edge in both tiles alike (no crack between them).
 * Lowering only ever lowers: it cannot push another triangle through
 * anything. Sets RW.sunk (the number of nodes lowered).
 * @param {!Object} RW The decoded world (its tiles' GH are changed).
 * @param {!Object} t The track.
 * @param {!Array<!Float32Array>} E The drape's reach per side and sample.
 * @param {!Array<!Float32Array>} XR How far each row is the physics' ground.
 * @param {!Array<number>} COLS The drape's columns [m from the centre line].
 * @param {function(number, number, number): number} drapeAt The drape's
 *     height as drawn at (x, z, hint).
 * @param {!Array<!Float32Array>} XN Each row's first column on the grid.
 */
function sinkUnderDrape(RW, t, E, XR, COLS, drapeAt, XN) {
  const {NN, step, tiles} = RW;
  const N = t.n;
  const low = new Map();
  const key = (x, z) =>
      (Math.round(x / step) + 5e5) * 1e6 + Math.round(z / step) + 5e5;
  // The drape's (or the ribbon's) height less the room the grid must keep
  // under it at (x, z), NaN where neither lies over it (the drape where it
  // is drawn; under the ribbon the drape's own ground, the ribbon lies 2 cm
  // over it).
  const under = (x, z, hint) => {
    const i = t.nearest(x, z, hint);
    const al = t.along(i, x, z);
    if ((i === 0 && al < 0) || (i === N - 1 && al > 0) || Math.abs(al) > 1.5) {
      return NaN;
    }
    const lat = t.lateral(i, x, z);
    const a = Math.abs(lat);
    const Es = E[lat >= 0 ? 1 : 0];
    if (a > reachOut(t, Es, i, al) - 0.5) return NaN;
    // 5 mm in the drape's last metre, and also past the exact physics'
    // ground, where the drape runs onto the grid past the strip's edge and
    // the verge: it bends between the test points there.
    const rE = reach(t, Es, i, al);
    const rX = reach(t, XR[lat >= 0 ? 1 : 0], i, al);
    return drapeAt(x, z, i) -
        (a > rE - 1 || (a > rX && rX < rE - 1) ? 0.005 : 0.025);
  };
  // 45 points over a triangle, 25 cm apart.
  const B = [];
  for (let p = 0; p <= 8; p++) {
    for (let q = 0; q <= 8 - p; q++) {
      B.push([p / 8, q / 8, 1 - (p + q) / 8]);
    }
  }
  for (const T of tiles) {
    const GH = T.GH;
    const CV = T.CV;
    const WT = T.wet;
    const NI = T.NI;
    const check = (A, Bc, C) => {
      // Not drawn.
      if ((CV[A] && CV[Bc] && CV[C]) || (WT[A] && WT[Bc] && WT[C])) return;
      const hint = NI[A] >= 0 ? NI[A] : NI[Bc] >= 0 ? NI[Bc] : NI[C];
      if (hint < 0) return;
      const P = [A, Bc, C].map(
          (v) =>
              [T.x0 + (v % NN) * step, T.z0 + Math.floor(v / NN) * step,
               GH[v]]);
      let ex = 0;
      for (const [u, w, r] of B) {
        const x = P[0][0] * u + P[1][0] * w + P[2][0] * r;
        const z = P[0][1] * u + P[1][1] * w + P[2][1] * r;
        const y = P[0][2] * u + P[1][2] * w + P[2][2] * r;
        const need = under(x, z, hint);
        if (y - need > ex) ex = y - need;
      }
      if (ex > 0) {
        for (const [x, z] of P) {
          const k = key(x, z);
          if (!(low.get(k) >= ex)) low.set(k, ex);
        }
      }
    };
    for (let j = 0; j < NN - 1; j++) {
      for (let k = 0; k < NN - 1; k++) {
        const a = j * NN + k;
        const bb = a + NN;
        const c = bb + 1;
        const d = a + 1;
        check(a, bb, d);
        check(bb, c, d);
      }
    }
  }
  // The drape is straight between its own vertices: how far a triangle
  // stands over it is largest at one of them (or at a corner of the
  // triangle, or where their edges cross: the points above). So every exact
  // drape vertex is tested too, and every vertex where it runs from the
  // physics' ground onto the grid past the strip's edge and the verge (XR to
  // XN; elsewhere none).
  for (let s = 0; s < 2; s++) {
    for (let i = 0, sg = s ? 1 : -1; i < N; i++) {
      const e = E[s][i];
      for (let c = 0; c < COLS.length &&
           (COLS[c] <= XR[s][i] + 1e-6 || COLS[c] < XN[s][i] - 1e-6);
           c++) {
        const d = COLS[c];
        const x = t.px[i] + t.nx[i] * sg * d;
        const z = t.pz[i] + t.nz[i] * sg * d;
        const T = RW.tileAt(x, z);
        if (!T) continue;
        const fx = clamp((x - T.x0) / step, 0, NN - 1);
        const fz = clamp((z - T.z0) / step, 0, NN - 1);
        const ix = Math.min(NN - 2, Math.floor(fx));
        const iz = Math.min(NN - 2, Math.floor(fz));
        const u = fx - ix;
        const v = fz - iz;
        const a = iz * NN + ix;
        const bb = a + NN;
        const cc = bb + 1;
        const dd = a + 1;
        const V = u + v <= 1 ? [a, bb, dd] : [bb, cc, dd];
        if ((T.CV[V[0]] && T.CV[V[1]] && T.CV[V[2]]) ||
            (T.wet[V[0]] && T.wet[V[1]] && T.wet[V[2]])) {
          continue;
        }
        const G = T.GH;
        const y = u + v <= 1 ?
            G[a] + (G[dd] - G[a]) * u + (G[bb] - G[a]) * v :
            G[cc] + (G[bb] - G[cc]) * (1 - u) + (G[dd] - G[cc]) * (1 - v);
        const top = d <= XR[s][i] + 1e-6 ?
            t.groundAt(i, sg * d) - (d > e - 1 ? 0.005 : 0.025) :
            drapeAt(x, z, i) - 0.005;
        if (!(top === top)) continue;
        const ex = y - top;
        if (ex <= 0) continue;
        for (const q of V) {
          const k =
              key(T.x0 + (q % NN) * step, T.z0 + Math.floor(q / NN) * step);
          if (!(low.get(k) >= ex)) low.set(k, ex);
        }
      }
    }
  }
  if (low.size) {
    for (const T of tiles) {
      for (let j = 0; j < NN; j++) {
        for (let k = 0; k < NN; k++) {
          const l = low.get(key(T.x0 + k * step, T.z0 + j * step));
          if (l) T.GH[j * NN + k] -= l;
        }
      }
    }
  }
  RW.sunk = low.size;
}

// ---------------------------------------------------------------------------
// The drape: the verge's own ground, a row per road sample, from the
// asphalt's edge out to E. Its columns lie where the ground strip has its own
// values (every metre), every 12.5 cm over the shoulder at the asphalt's edge
// and every 25 cm beyond (the strip's cells are 2 m along the road: a coarser
// drape would cut their corners by centimetres), so the drape and groundAt
// agree to a few centimetres. A row is exact out to its first column at or
// past half a metre short of its reach (XR); its columns beyond lie on the
// grid as drawn (gridY). Between two rows the drape reaches as far as the
// wider of the two (out to its first column on the grid): where a narrow row
// (a rail) meets a wide one (a meadow verge) the strip between them is still
// the physics' ground on the wide row's side, and everywhere the drape's
// outer edge lies on the grid: no step, no gap. Shaded as the grid beside
// it: its forest share (gridFo) and its distance from the road. Built per
// side as one piece (smooth normals), then cut into culled chunks; a hair in
// front of the grid where the two meet (polygon offset).

/**
 * The drape's columns: distances from the centre line, sorted, no repeats.
 * @param {number} hw The asphalt's half width [m].
 * @param {number} W The ground strip's edge [m from the centre line].
 * @return {!Array<number>} The columns [m].
 */
function drapeCols(hw, W) {
  const C = [];
  // The shoulder: the strip can rise metres over its 1.5 m.
  for (let d = hw; d < hw + 1.5 - 1e-6; d += 0.125) {
    C.push(d);
  }
  for (let d = hw + 1.5; d <= W + 4.5; d += 0.25) {
    C.push(d);
  }
  for (let d = Math.floor(hw) + 1; d <= W + 4.5; d++) {
    C.push(d);
  }
  C.push(W);
  C.sort((p, q) => p - q);
  return C.filter((d, k) => !k || d - C[k - 1] > 1e-3);
}
/**
 * Builds the drape's meshes (named rwVerge) into the scene; see above.
 * @param {!Object} RW The decoded world.
 * @param {!Object} t The track.
 * @param {!Array<!Float32Array>} XR How far each row is the physics' ground.
 * @param {!Array<number>} COLS The drape's columns (drapeCols).
 * @param {!Array<!Int32Array>} CM Columns each strip of quads reaches.
 * @param {function(number, number, number): ?Object} ringOf A border quad's
 *     points as a fan, or null inside the drape.
 * @param {!Object} sc The scene.
 * @param {!Object} mat0 The terrain material (cloned with polygon offset).
 * @param {function(number, number): number} gridY The grid as drawn.
 * @param {function(number, number): number} gridFo The grid's forest share.
 * @param {function(number, number, number): number} blend How far a drape
 *     point past XR is on the grid (0..1).
 * @param {function(number, number, number, number): number} blendY The
 *     height there.
 */
function drape(
    RW, t, XR, COLS, CM, ringOf, sc, mat0, gridY, gridFo, blend, blendY) {
  // CH: rows per chunk, a quarter kilometre of road.
  const THREE = root.THREE;
  const N = t.n;
  const hw = t.hw;
  const K = COLS.length;
  const CH = 256;
  const step = RW.step;
  const mat = mat0.clone();
  mat.onBeforeCompile = mat0.onBeforeCompile;
  mat.customProgramCacheKey = mat0.customProgramCacheKey;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  // The grid's slope at a point (as the grid's own nodes have it:
  // differences over a cell either way).
  const gridN = (x, z, out) => {
    const hx = gridY(x + step, z) - gridY(x - step, z);
    const hz = gridY(x, z + step) - gridY(x, z - step);
    const nx = hx === hx ? -hx / (2 * step) : 0;
    const nz = hz === hz ? -hz / (2 * step) : 0;
    const l = Math.hypot(nx, 1, nz);
    out[0] = nx / l;
    out[1] = 1 / l;
    out[2] = nz / l;
  };
  const nrm = [0, 0, 0];
  for (let s = 0; s < 2; s++) {
    const sg = s ? 1 : -1;
    const cm = CM[s];
    const pos = new Float32Array(N * K * 3);
    const rd = new Float32Array(N * K);
    const fo = new Float32Array(N * K);
    const idx = [];
    const onGrid = new Uint8Array(N * K);
    for (let i = 0; i < N; i++) {
      const reachC = Math.max(cm[i], i < N - 1 ? cm[i + 1] : 0);
      for (let c = 0; c <= Math.min(reachC, K - 1); c++) {
        const d = COLS[c];
        const o = (i * K + c) * 3;
        const x = t.px[i] + t.nx[i] * sg * d;
        const z = t.pz[i] + t.nz[i] * sg * d;
        let y = t.groundAt(i, sg * d);
        if (d > XR[s][i] + 1e-6) {
          const g = gridY(x, z);
          const f = blend(s, i, d);
          if (g === g) {
            y = blendY(s, i, d, g);
            onGrid[i * K + c] = f === 1 ? 1 : 0;
          } else {
            y -= 0.2;
          }
        }
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
        rd[i * K + c] = d - (hw + 0.8);
        fo[i * K + c] = gridFo(x, z);
      }
    }
    for (let i = 1; i < N; i++) {
      for (let c = 0; c < cm[i]; c++) {
        const a = (i - 1) * K + c;
        const bb = a + K;
        if (s) {
          idx.push(a, a + 1, bb, a + 1, bb + 1, bb);
        } else {
          idx.push(a, bb, a + 1, a + 1, bb, bb + 1);
        }
      }
    }
    const big = new THREE.BufferGeometry();
    big.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    big.setIndex(idx);
    big.computeVertexNormals();
    const nor = big.attributes.normal.array;
    big.dispose();
    idx.length = 0;
    // Where the drape lies on the grid it takes the grid's slope too: the two
    // shade alike where they meet.
    for (let v = 0; v < N * K; v++) {
      if (onGrid[v]) {
        gridN(pos[v * 3], pos[v * 3 + 2], nrm);
        nor[v * 3] = nrm[0];
        nor[v * 3 + 1] = nrm[1];
        nor[v * 3 + 2] = nrm[2];
      }
    }
    for (let r0 = 0; r0 < N - 1; r0 += CH) {
      // A chunk keeps only the columns its rows use (the full width is there
      // for the widest verge only).
      const r1 = Math.min(N - 1, r0 + CH);
      let S = 2;
      for (let i = r0 + 1; i <= r1; i++) {
        S = Math.max(S, cm[i] + 1);
      }
      const P = [];
      const Nn = [];
      const Rd = [];
      const Fo = [];
      for (let i = r0; i <= r1; i++) {
        for (let c = 0; c < S; c++) {
          const from = i * K + c;
          P.push(pos[from * 3], pos[from * 3 + 1], pos[from * 3 + 2]);
          Nn.push(nor[from * 3], nor[from * 3 + 1], nor[from * 3 + 2]);
          Rd.push(rd[from]);
          Fo.push(fo[from]);
        }
      }
      const V = (i, c) => (i - r0) * S + c;
      for (let i = r0 + 1; i <= r1; i++) {
        for (let c = 0; c < cm[i]; c++) {
          const R = ringOf(s, i, c);
          if (!R) {
            const a = V(i - 1, c);
            const a1 = a + 1;
            const b = V(i, c);
            const b1 = b + 1;
            if (s) {
              idx.push(a, a1, b, a1, b1, b);
            } else {
              idx.push(a, b, a1, a1, b, b1);
            }
            continue;
          }
          // A quad at the border: its corners and the points where its border
          // crosses the grid, as a fan (ringOf).
          const vi = R.ring.map((p) => {
            if (p.k !== undefined) return V(p.k, p.c);
            gridN(p.x, p.z, nrm);
            P.push(p.x, p.y, p.z);
            Nn.push(nrm[0], nrm[1], nrm[2]);
            Rd.push(p.d - (hw + 0.8));
            Fo.push(gridFo(p.x, p.z));
            return P.length / 3 - 1;
          });
          for (let k = 1; k < vi.length - 1; k++) {
            const p0 = vi[R.o];
            const p1 = vi[(R.o + k) % vi.length];
            const p2 = vi[(R.o + k + 1) % vi.length];
            if (s) {
              idx.push(p0, p1, p2);
            } else {
              idx.push(p0, p2, p1);
            }
          }
        }
      }
      const nv = P.length / 3;
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      gg.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
      gg.setAttribute('aRoad', new THREE.Float32BufferAttribute(Rd, 1));
      gg.setAttribute(
          'aGrav', new THREE.BufferAttribute(new Float32Array(nv).fill(-9), 1));
      gg.setAttribute('aFor', new THREE.Float32BufferAttribute(Fo, 1));
      gg.setAttribute(
          'aRock', new THREE.BufferAttribute(new Float32Array(nv), 1));
      gg.setIndex(idx.splice(0, idx.length));
      gg.computeBoundingSphere();
      const m = new THREE.Mesh(gg, mat);
      m.receiveShadow = true;
      m.name = 'rwVerge';
      sc.add(m);
    }
  }
}

// The far terrain.

/**
 * Builds the far terrain from the rings of the world file, in chunks the
 * camera can cull, with normals from each ring's own heights.
 *
 * Each coarser ring has a hole of its whole cells inside the finer ring, and
 * the finer ring is drawn only as far as that hole reaches (a strip of less
 * than one fine cell overlaps). Nothing is sunk under anything: at
 * kilometres that would flicker. The 20 m ring has a hole under the corridor
 * tiles (sunk below them where a cell is only partly covered, see make).
 * Cells under a lake are left out. The 20 m ring takes the terrain material;
 * the coarser ones, kilometres out in the haze, a cheap material with the
 * colour worked out per vertex (coarse.colour); the haze is the same
 * (three.js fog, js/passstyle.js).
 * @param {!Object} RW The decoded world (make).
 * @param {!Object} mat The terrain material (THREE.Material).
 * @param {?Object} coarse The coarser rings' {mat, colour(x, y, z, ny, out),
 *     keep}: with keep, out[3] and out[4] go to the attribute aKeep.
 * @return {!Object} A THREE.Group named rwFar.
 */
function farMesh(RW, mat, coarse) {
  const THREE = root.THREE;
  const grp = new THREE.Group();
  const rings = RW.rings;
  grp.name = 'rwFar';
  // The hole a coarser ring leaves for the finer one: its cells wholly inside
  // the finer ring's rectangle (world coordinates).
  const holes = rings.map((R, r) => {
    if (!r) return null;
    const I = rings[r - 1];
    const st = R.step;
    return {
      x0: R.x0 + Math.ceil((I.x0 - R.x0) / st) * st,
      x1: R.x0 + Math.floor((I.x1 - R.x0) / st) * st,
      z0: R.z0 + Math.ceil((I.z0 - R.z0) / st) * st,
      z1: R.z0 + Math.floor((I.z1 - R.z0) / st) * st,
    };
  });
  const col = [0, 0, 0, 0, 0];
  rings.forEach((R, r) => {
    const st = R.step;
    const nx = R.nx;
    const nz = R.nz;
    const y = r ? R.h : R.drawn;
    const hole = holes[r];
    const outer = holes[r + 1];
    const cheap = r > 0 && coarse;
    const CH = r ? 256 : 128;
    // Cell (i, j) is drawn: between this ring's hole and the next ring's, not
    // under the tiles, not under a lake.
    const keep = (i, j) => {
      const x0 = R.x0 + i * st;
      const z0 = R.z0 + j * st;
      const x1 = x0 + st;
      const z1 = z0 + st;
      const a = j * nx + i;
      if (hole && x0 >= hole.x0 && x1 <= hole.x1 && z0 >= hole.z0 &&
          z1 <= hole.z1) {
        return false;
      }
      if (outer &&
          !(x1 > outer.x0 && x0 < outer.x1 && z1 > outer.z0 && z0 < outer.z1)) {
        return false;
      }
      if (!r && R.under[a] && R.under[a + 1] && R.under[a + nx] &&
          R.under[a + nx + 1]) {
        return false;
      }
      return !(R.wet[a] && R.wet[a + 1] && R.wet[a + nx] && R.wet[a + nx + 1]);
    };
    const H = (i, j) => R.raw[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
    for (let cj = 0; cj < nz - 1; cj += CH) {
      for (let ci = 0; ci < nx - 1; ci += CH) {
        const cw = Math.min(CH, nx - 1 - ci);
        const chh = Math.min(CH, nz - 1 - cj);
        const vx = cw + 1;
        const idx = [];
        for (let j = 0; j < chh; j++) {
          for (let i = 0; i < cw; i++) {
            if (!keep(ci + i, cj + j)) continue;
            const p = j * vx + i;
            idx.push(p, p + vx, p + 1, p + vx, p + vx + 1, p + 1);
          }
        }
        if (!idx.length) continue;
        const nv = vx * (chh + 1);
        const pos = new Float32Array(nv * 3);
        const nor = new Float32Array(nv * 3);
        const cl = cheap ? new Float32Array(nv * 3) : null;
        const fo = cheap ? null : new Float32Array(nv);
        const kp = cheap && coarse.keep ? new Float32Array(nv * 2) : null;
        for (let j = 0; j <= chh; j++) {
          for (let i = 0; i <= cw; i++) {
            const gi = ci + i;
            const gj = cj + j;
            const o = (j * vx + i) * 3;
            const sx = H(gi + 1, gj) - H(gi - 1, gj);
            const sz = H(gi, gj + 1) - H(gi, gj - 1);
            const ax = -sx / (2 * st);
            const az = -sz / (2 * st);
            const l = Math.hypot(ax, 1, az);
            pos[o] = R.x0 + gi * st;
            pos[o + 1] = y[gj * nx + gi];
            pos[o + 2] = R.z0 + gj * st;
            nor[o] = ax / l;
            nor[o + 1] = 1 / l;
            nor[o + 2] = az / l;
            if (cl) {
              col[3] = col[4] = 0;
              coarse.colour(pos[o], pos[o + 1], pos[o + 2], nor[o + 1], col);
              cl[o] = col[0];
              cl[o + 1] = col[1];
              cl[o + 2] = col[2];
              if (kp) {
                kp[(j * vx + i) * 2] = col[3];
                kp[(j * vx + i) * 2 + 1] = col[4];
              }
            } else if (R.c) {
              fo[j * vx + i] = FOREST(R.c[gj * nx + gi]) ? 1 : 0;
            }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        if (cl) g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
        if (kp) {
          g.setAttribute('aKeep', new THREE.BufferAttribute(kp, 2));
        } else {
          g.setAttribute(
              'aRoad',
              new THREE.BufferAttribute(new Float32Array(nv).fill(99), 1));
          g.setAttribute(
              'aGrav',
              new THREE.BufferAttribute(new Float32Array(nv).fill(-9), 1));
          g.setAttribute('aFor', new THREE.BufferAttribute(fo, 1));
        }
        g.setIndex(idx);
        g.computeBoundingSphere();
        // renderOrder 2: drawn last of all, behind everything (see fineGround).
        const m = new THREE.Mesh(g, cheap ? coarse.mat : mat);
        m.name = 'rwFarChunk';
        m.receiveShadow = false;
        m.renderOrder = 2;
        grp.add(m);
      }
    }
  });
  return grp;
}

// Lakes.

/**
 * Builds the lakes: a flat surface at each lake's baked water level, all
 * lakes in one mesh (one draw call).
 * @param {!Object} RW The decoded world (make).
 * @param {!Object} mat The water material (THREE.Material).
 * @return {!Array<!Object>} One THREE.Mesh named rwWater.
 */
function waterMeshes(RW, mat) {
  const THREE = root.THREE;
  const pos = [];
  const idx = [];
  for (const w of RW.water) {
    const P = w.poly.map(([x, z]) => new THREE.Vector2(x, z));
    const f = THREE.ShapeUtils.triangulateShape(P, []);
    const b = pos.length / 3;
    for (const [x, z] of w.poly) {
      pos.push(x, w.y, z);
    }
    for (const [a, c1, c] of f) {
      const up = (P[c1].y - P[a].y) * (P[c].x - P[a].x) -
              (P[c1].x - P[a].x) * (P[c].y - P[a].y) >
          0;
      if (up) {
        idx.push(b + a, b + c1, b + c);
      } else {
        idx.push(b + a, b + c, b + c1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
          new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)),
          3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat);
  m.name = 'rwWater';
  m.receiveShadow = true;
  return [m];
}

// Parking bays.
//
// The world file's polygons laid on the ground as drawn (RW.drawnAt: the
// drape or the grid, whichever is on top; surf without the fine ground), in
// their own surface: mats.asphalt (vertex colours: a lighter, worn asphalt
// than the road's) or mats.gravel (the terrain material's gravel). The
// outline as mapped is a few corners and nicks: it is simplified, its corners
// rounded, and next to the road it runs on under the asphalt's edge, so the
// bay and the road meet without a gap (bayOutline). See parkingMeshes for
// how it is laid on the ground.

// Sutherland-Hodgman: polygon P [[x, z], ...] clipped to the cell's four
// sides.
const clipCell = (P, x0, z0, x1, z1) => {
  let out = P;
  for (const [ax, lim, keep] of [
           [0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
    const inp = out;
    out = [];
    if (!inp.length) break;
    for (let k = 0; k < inp.length; k++) {
      const a = inp[k];
      const b = inp[(k + 1) % inp.length];
      const ia = (a[ax] - lim) * keep >= 0;
      const ib = (b[ax] - lim) * keep >= 0;
      if (ia) out.push(a);
      if (ia !== ib) {
        const f = (lim - a[ax]) / (b[ax] - a[ax]);
        out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      }
    }
  }
  return out;
};
// Douglas-Peucker on a closed ring: the corners that stand out by more than
// tol metres.
const simplify = (P, tol) => {
  const keep = new Uint8Array(P.length);
  keep[0] = 1;
  let far = 0;
  let fd = -1;
  for (let k = 1; k < P.length; k++) {
    const d = Math.hypot(P[k][0] - P[0][0], P[k][1] - P[0][1]);
    if (d > fd) {
      fd = d;
      far = k;
    }
  }
  keep[far] = 1;
  // Between kept a and b (b may wrap past the end).
  const rec = (a, b) => {
    const n = P.length;
    const A = P[a % n];
    const B = P[b % n];
    const dx = B[0] - A[0];
    const dz = B[1] - A[1];
    const L = Math.hypot(dx, dz) || 1;
    let m = -1;
    let md = tol;
    for (let k = a + 1; k < b; k++) {
      const p = P[k % n];
      const d = Math.abs((p[0] - A[0]) * dz - (p[1] - A[1]) * dx) / L;
      if (d > md) {
        md = d;
        m = k;
      }
    }
    if (m >= 0) {
      keep[m % n] = 1;
      rec(a, m);
      rec(m, b);
    }
  };
  rec(0, far);
  rec(far, P.length);
  return P.filter((_, k) => keep[k]);
};
// Chaikin corner cutting on a closed ring (rounds the corners).
const chaikin = (P) => P.flatMap((p, k) => {
  const q = P[(k + 1) % P.length];
  return [
    [p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25],
    [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75],
  ];
});
// A closed ring with points at most `step` apart.
const densify = (P, step) => P.flatMap((p, k) => {
  const q = P[(k + 1) % P.length];
  const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
  const o = [];
  for (let j = 0; j < n; j++) {
    o.push([p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n]);
  }
  return o;
});
/**
 * A bay's outline as drawn: simplified, rounded, densified to 1 m, wound
 * counter-clockwise, and next to the road run on under the asphalt's edge.
 * @param {!Object} t The track.
 * @param {!Array<!Array<number>>} P0 The outline as mapped, [[x, z], ...].
 * @return {!Array<!Array<*>>} [[x, z, open], ...]. open: no kerb there; the
 *     point was pulled in under the road's edge, or it lies on the side that
 *     faces the road (a lot is open to the road it is reached from).
 */
function bayOutline(t, P0) {
  let P = P0.map(([x, z]) => [x, z]);
  if (P.length > 3 && P[0][0] === P[P.length - 1][0] &&
      P[0][1] === P[P.length - 1][1]) {
    P.pop();
  }
  P = densify(chaikin(chaikin(simplify(P, 0.4))), 1);
  let A = 0;
  for (let k = 0; k < P.length; k++) {
    const p = P[k];
    const q = P[(k + 1) % P.length];
    A += p[0] * q[1] - q[0] * p[1];
  }
  if (A < 0) P.reverse();
  // The side facing the road: the outline's points nearest the road along
  // their own cross-section (within 0.5 m of the nearest of the outline's
  // points within a metre along the road from them).
  // A lay-by mapped as its own area beside the road runs on to the road:
  // where its road side lies within 2 m of the asphalt's edge it is pulled to
  // just under it, easing out to its mapped line from 2 to 3.5 m off (a
  // flared mouth where it leaves the road): no grass strip between the road
  // and the lay-by.
  // A lot whose nearest point lies further off, up to PARK_REACH (8 m,
  // tools/realroad/edges.py: the verge runs over to it), gets an access apron
  // of its own surface instead: the 5 m of its road side round its nearest
  // point pulled to the asphalt the same way.
  // Not a sliver less than 2 m deep, which would fold up (it is drawn as
  // mapped).
  const hw = t.hw;
  const L = P.map(([x, z]) => {
    const j = t.nearest(x, z, -1);
    return [
      j,
      t.lateral(j, x, z),
      Math.abs(t.along(j, x, z)) <= 1.5,
      j * t.ds + t.along(j, x, z),
    ];
  });
  let m = 1e9;
  let M = -1e9;
  let S0 = 0;
  for (const [, l, ok, sa] of L) {
    if (ok) {
      if (Math.abs(l) < m) {
        m = Math.abs(l);
        S0 = sa;
      }
      M = Math.max(M, Math.abs(l));
    }
  }
  const front = L.map(([, l, ok, sa]) => {
    if (!ok) return false;
    const al = Math.abs(l);
    for (const [, l2, ok2, sa2] of L) {
      if (ok2 && Math.abs(sa2 - sa) <= 1 && Math.abs(l2) < al - 0.5) {
        return false;
      }
    }
    return true;
  });
  const apron = m >= hw + 3;
  const pull = M - m > 2 && m < hw + PARK_REACH;
  const Q = P.map(([x, z], k) => {
    const [j, l, ok, sa] = L[k];
    const al = Math.abs(l);
    let w = 0;
    if (pull && ok && front[k] && al >= hw - 0.3) {
      w = apron ? (Math.abs(sa - S0) <= 2.5 && al < m + 1.5 ? 1 : 0) :
                  1 - smoothstep(hw + 2, hw + 3.5, al);
    }
    if (w <= 0.01) return [x, z, al < hw + 1];
    const d = ((l < 0 ? -1 : 1) * (hw - 0.3) - l) * w;
    return [x + t.nx[j] * d, z + t.nz[j] * d, true];
  });
  // Open (no kerb) too wherever the outline as drawn faces the road (its
  // outward normal, the right of the counter-clockwise ring, more than 60
  // degrees toward the road): the road side, and the flanks of a mouth or an
  // apron.
  const n = Q.length;
  for (let k = 0; k < n; k++) {
    const [j, l, ok] = L[k];
    if (!ok || Q[k][2]) continue;
    const a = Q[(k + n - 1) % n];
    const c = Q[(k + 1) % n];
    const dx = c[0] - a[0];
    const dz = c[1] - a[1];
    const D = Math.hypot(dx, dz) || 1;
    if (-((dz / D) * t.nx[j] - (dx / D) * t.nz[j]) * (l < 0 ? -1 : 1) > 0.5) {
      Q[k][2] = true;
    }
  }
  return Q;
}
// How far [m] off the asphalt's edge a lot still gets an access apron
// (tools/realroad/edges.py runs the verge over to it).
const PARK_REACH = 8;
/**
 * The bays' outlines as drawn (bayOutline), worked out once per track.
 * @param {!Object} RW The decoded world (make).
 * @param {!Object} t The track.
 * @return {!Array<{surf: string, O: !Array<!Array<*>>}>} Per bay its
 *     surface and outline [[x, z, open], ...] (counter-clockwise).
 */
function parkingOutlines(RW, t) {
  if (!RW._bays) {
    RW._bays = (RW.W.parking ||
                []).map((pk) => ({surf: pk.surf, O: bayOutline(t, pk.poly)}));
  }
  return RW._bays;
}
// Stall lines [m]: STALL apart, LINE long; a lot at least DEEP across, its
// near edge more than LAYBY past the asphalt's edge; a lot within NEAR of the
// centre line counts as beside the road; no line within CLEAR of the
// asphalt's edge. See lotMarks.
const STALL = 2.5;
const LINE = 4.8;
const DEEP = 5.5;
const LAYBY = 1.5;
const NEAR = 30;
const CLEAR = 0.5;
// Even-odd test: (x, z) inside polygon P [[x, z], ...].
const inside = (P, x, z) => {
  let o = false;
  for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
    const za = P[a][1];
    const zb = P[b][1];
    if ((za > z) !== (zb > z) &&
        x < P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za)) {
      o = !o;
    }
  }
  return o;
};
/**
 * Where the white stall lines go: what makes a lot read as a car park and
 * not as a second lane beside the road. Worked out once per track.
 *
 * The stalls lie along the lot on the side away from the road, each line
 * across it: for a lot beside the road (its outline within NEAR of the
 * centre line) along the road, the lines on the road's normals; for a lot
 * away from the road along its long axis (the principal axis of its
 * outline), the lines across that. Only a car park is marked, with
 * perpendicular stalls STALL apart, lines LINE long: a lot at least DEEP
 * across (room for a stall) whose near edge lies more than LAYBY past the
 * asphalt's edge (along most of it). A lay-by (its near edge the asphalt's
 * edge itself) is left plain: short marks on it read as the dashes of a lane
 * from the saddle. A line is left out where any of it would lie outside the
 * outline or within CLEAR of the asphalt's edge. Gravel lots are not marked
 * (there is nothing to paint on).
 * @param {!Object} RW The decoded world (make).
 * @param {!Object} t The track.
 * @return {!Array<{lines: !Array<!Array<number>>}>} Per bay of
 *     parkingOutlines its lines [[fx, fz, nx, nz], ...], each from just
 *     inside the far outline in toward the road.
 */
function lotMarks(RW, t) {
  if (RW._marks) return RW._marks;
  const lateral = (x, z) => {
    const j = t.nearest(x, z, -1);
    return Math.abs(t.along(j, x, z)) < 2 ? Math.abs(t.lateral(j, x, z)) :
                                            Infinity;
  };
  RW._marks = parkingOutlines(RW, t).map(({surf, O}) => {
    const out = {lines: []};
    if (surf !== 'asphalt') return out;
    // Stations across the lot, a metre apart: an origin o and the unit
    // direction n away from the road.
    let cx = 0;
    let cz = 0;
    for (const [x, z] of O) {
      cx += x;
      cz += z;
    }
    cx /= O.length;
    cz /= O.length;
    const L = O.map(([x, z]) => {
      const j = t.nearest(x, z, -1);
      return [j, t.lateral(j, x, z), Math.abs(t.along(j, x, z)) < 2];
    });
    const near = L.some(([, l, on]) => on && Math.abs(l) < NEAR);
    const st = [];
    if (near) {
      const sg =
          Math.sign(L.reduce(
              (a, [, l, on]) => a + (on && Math.abs(l) < NEAR ? l : 0), 0)) ||
          1;
      let j0 = Infinity;
      let j1 = -1;
      for (const [j, l, on] of L) {
        if (on && Math.abs(l) < NEAR) {
          j0 = Math.min(j0, j);
          j1 = Math.max(j1, j);
        }
      }
      for (let j = j0; j <= j1; j++) {
        st.push({
          o: [t.px[j], t.pz[j]],
          n: [t.nx[j] * sg, t.nz[j] * sg],
          v0: t.hw,
          v1: NEAR + 10,
        });
      }
    } else {
      let sxx = 0;
      let szz = 0;
      let sxz = 0;
      for (const [x, z] of O) {
        sxx += (x - cx) ** 2;
        szz += (z - cz) ** 2;
        sxz += (x - cx) * (z - cz);
      }
      const th = 0.5 * Math.atan2(2 * sxz, sxx - szz);
      const ax = Math.cos(th);
      const az = Math.sin(th);
      const j0 = t.nearest(cx, cz, -1);
      let bx = -az;
      let bz = ax;
      if ((t.px[j0] - cx) * bx + (t.pz[j0] - cz) * bz > 0) {
        bx = -bx;
        bz = -bz;
      }
      let u0 = 1e9;
      let u1 = -1e9;
      let w = 0;
      for (const [x, z] of O) {
        const u = (x - cx) * ax + (z - cz) * az;
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        w = Math.max(w, Math.abs((x - cx) * bx + (z - cz) * bz));
      }
      for (let u = Math.ceil(u0); u <= u1; u++) {
        st.push({
          o: [cx + ax * u - bx * (w + 1), cz + az * u - bz * (w + 1)],
          n: [bx, bz],
          v0: 0,
          v1: 2 * w + 2,
        });
      }
    }
    const at = (S, v) => [S.o[0] + S.n[0] * v, S.o[1] + S.n[1] * v];
    // Across the lot at a station: its far outline (the furthest point inside
    // it, 10 cm steps in from the far side) and its near one.
    const span = (S) => {
      let f = null;
      for (let v = S.v1; v > S.v0; v -= 0.1) {
        if (inside(O, ...at(S, v))) {
          f = v;
          break;
        }
      }
      if (f === null) return null;
      let m = f;
      while (m - 0.1 > S.v0 && inside(O, ...at(S, m - 0.1))) {
        m -= 0.1;
      }
      return [m, f];
    };
    const spans = st.map(span).filter(Boolean);
    const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
    // Too shallow for a stall.
    if (!spans.length || med(spans.map(([m, f]) => f - m)) < DEEP) return out;
    // A lay-by: left plain.
    if (near && med(spans.map(([m]) => m)) < t.hw + LAYBY) return out;
    const ok = (S, va, vb) => {
      for (let f = 0; f <= 1.0001; f += 0.25) {
        const [x, z] = at(S, va + (vb - va) * f);
        if (!inside(O, x, z) || lateral(x, z) <= t.hw + CLEAR) return false;
      }
      return true;
    };
    let prev = null;
    for (let q = 0; q < st.length; q++) {
      const S = st[q];
      const sp = span(S);
      if (!sp) {
        prev = null;
        continue;
      }
      const vF = sp[1] - 0.3;
      const vN = vF - LINE;
      const F = at(S, vF);
      // The next line STALL metres on from the last one, measured where they
      // meet the far outline.
      if (prev && Math.hypot(F[0] - prev[0], F[1] - prev[1]) < STALL) continue;
      if (!ok(S, vF, vN)) {
        prev = null;
        continue;
      }
      out.lines.push([...F, ...at(S, vN)]);
      prev = F;
    }
    return out;
  });
  return RW._marks;
}
/**
 * Builds the parking bays on the ground as drawn, their kerbs and stall
 * lines: one mesh per surface (rwParking), one for the kerbs (rwKerb) and one
 * for the stall lines (rwLotLines), four draw calls.
 *
 * Each outline (parkingOutlines) is cut into 1 m cells (each cell clipped to
 * it and triangulated; cut in four, and again, where the ground bends within
 * one), so the patch follows the ground 2 cm over it; under the road's
 * ribbon it lies a centimetre below it. Round the rest of the outline a kerb
 * (concrete for asphalt, a low rim of packed earth for gravel) stands
 * against the grass.
 * @param {!Object} RW The decoded world (make).
 * @param {!Object} t The track.
 * @param {function(number, number): !Object} surf The ground query, {y, ...}
 *     at (x, z) (fineGround); used where RW.drawnAt is missing.
 * @param {{asphalt: ?Object, gravel: ?Object}} mats The materials per
 *     surface; a surface without one is left out.
 * @return {!Array<!Object>} The meshes (THREE.Mesh).
 */
function parkingMeshes(RW, t, surf, mats) {
  const THREE = root.THREE;
  const by = {asphalt: [], gravel: []};
  const CELL = 1;
  const LIFT = 0.018;
  for (const b of parkingOutlines(RW, t)) {
    (by[b.surf] || by.asphalt).push(b.O);
  }
  let hint = -1;
  const roadSide = (x, z) => {
    const j = hint = t.nearest(x, z, hint);
    return Math.abs(t.along(j, x, z)) < 2 &&
            Math.abs(t.lateral(j, x, z)) < t.hw + 0.4 ?
        j :
        -1;
  };
  const ground = RW.drawnAt || ((x, z) => surf(x, z).y);
  const memo = new Map();
  // The bay's height at (x, z): LIFT over the ground; under the road's
  // ribbon a centimetre below it.
  const yAt = (x, z) => {
    const key = Math.round(x * 100) * 1e6 + Math.round(z * 100);
    let y = memo.get(key);
    if (y !== undefined) return y;
    const j = roadSide(x, z);
    y = j >= 0 ? t.roadY(x, z, j) + 0.01 : ground(x, z, hint) + LIFT;
    memo.set(key, y);
    return y;
  };
  const meshes = [];
  const kp = [];
  const kc = [];
  const C = (h) => new THREE.Color(h).convertSRGBToLinear();
  const KERB = {
    asphalt: {w: 0.15, h: 0.1, c: C('#bdb8ae')},
    gravel: {w: 0.3, h: 0.04, c: C('#6e5f4b')},
  };
  for (const kind of ['asphalt', 'gravel']) {
    if (!by[kind].length || !mats[kind]) continue;
    // rough: [from, to) ranges of idx.
    const pos = [];
    const idx = [];
    const vmap = new Map();
    const rough = [];
    const vert = (x, z) => {
      const key = Math.round(x * 100) + ',' + Math.round(z * 100);
      let v = vmap.get(key);
      if (v !== undefined) return v;
      v = pos.length / 3;
      pos.push(x, yAt(x, z), z);
      vmap.set(key, v);
      return v;
    };
    for (const O of by[kind]) {
      const P = O.map(([x, z]) => [x, z]);
      let x0 = 1e9;
      let x1 = -1e9;
      let z0 = 1e9;
      let z1 = -1e9;
      for (const [x, z] of P) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      // A cell where the ground bends within it (a crease of the drape, a
      // grid edge) is cut in four, down to 12.5 cm (the smallest cells still
      // bent are listed in rough for the pass below).
      const cell = (cx, cz, w) => {
        const c00 = yAt(cx, cz);
        const c10 = yAt(cx + w, cz);
        const c01 = yAt(cx, cz + w);
        const c11 = yAt(cx + w, cz + w);
        let dev = 0;
        for (const [u, v] of [
                 [0.5, 0.5], [0.5, 0], [0, 0.5], [1, 0.5], [0.5, 1]]) {
          dev = Math.max(
              dev,
              Math.abs(
                  yAt(cx + u * w, cz + v * w) -
                  ((c00 * (1 - u) + c10 * u) * (1 - v) +
                   (c01 * (1 - u) + c11 * u) * v)));
        }
        if (dev > 0.008 && w > 0.13) {
          const h = w / 2;
          cell(cx, cz, h);
          cell(cx + h, cz, h);
          cell(cx, cz + h, h);
          cell(cx + h, cz + h, h);
          return;
        }
        const piece = clipCell(P, cx, cz, cx + w, cz + w);
        if (piece.length < 3) return;
        if (dev > 0.008) rough.push(idx.length);
        const tri = THREE.ShapeUtils.triangulateShape(
            piece.map(([x, z]) => new THREE.Vector2(x, z)), []);
        const vi = piece.map(([x, z]) => vert(x, z));
        for (const [a, b, c] of tri) {
          // Wound to face up.
          const A = piece[a];
          const B = piece[b];
          const Cc = piece[c];
          const up =
              (B[1] - A[1]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[1] - A[1]) >
              0;
          if (up) {
            idx.push(vi[a], vi[b], vi[c]);
          } else {
            idx.push(vi[a], vi[c], vi[b]);
          }
        }
        if (dev > 0.008) rough.push(idx.length);
      };
      for (let cz = Math.floor(z0 / CELL) * CELL; cz < z1; cz += CELL) {
        for (let cx = Math.floor(x0 / CELL) * CELL; cx < x1; cx += CELL) {
          if (clipCell(P, cx, cz, cx + CELL, cz + CELL).length >= 3) {
            cell(cx, cz, CELL);
          }
        }
      }
      // The kerb along the outline away from the road: its inner face up
      // from the bay, its top, its outer face down into the ground beside it
      // (outward: the right of a counter-clockwise ring in x, z).
      const K = KERB[kind];
      const n = O.length;
      const out = O.map((p, k) => {
        const a = O[(k + n - 1) % n];
        const b = O[(k + 1) % n];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const L = Math.hypot(dx, dz) || 1;
        return [dz / L, -dx / L];
      });
      for (let k = 0; k < n; k++) {
        const p = O[k];
        const q = O[(k + 1) % n];
        if (p[2] || q[2]) continue;
        const ring = [p, q].map((r, m) => {
          const o = out[(k + m) % n];
          const x = r[0];
          const z = r[1];
          const ox = x + o[0] * K.w;
          const oz = z + o[1] * K.w;
          const yb = yAt(x, z);
          const yo = surf(ox, oz).y;
          return [
            [x, yb - 0.03, z],
            [x, yb + K.h, z],
            [ox, Math.max(yb, yo) + K.h, oz],
            [ox, Math.min(yb, yo) - 0.05, oz],
          ];
        });
        for (let f = 0; f < 3; f++) {
          const A = ring[0][f];
          const B = ring[0][f + 1];
          const Cq = ring[1][f + 1];
          const D = ring[1][f];
          for (const v of [A, D, Cq, A, Cq, B]) {
            kp.push(v[0], v[1], v[2]);
            kc.push(K.c.r, K.c.g, K.c.b);
          }
        }
      }
    }
    // In the smallest cells where the ground still bends (a crease of the
    // drape or the grid), where it bulges up under a triangle, the
    // triangle's corners (not those tucked under the road) are raised until
    // it stays a few millimetres over the ground.
    {
      const up = new Float32Array(pos.length / 3);
      const PTS = [[1 / 3, 1 / 3], [0.5, 0.5], [0, 0.5], [0.5, 0]];
      for (let rq = 0; rq < rough.length; rq += 2) {
        for (let q = rough[rq]; q < rough[rq + 1]; q += 3) {
          const V = [idx[q], idx[q + 1], idx[q + 2]];
          let ex = 0;
          for (const [u, w] of PTS) {
            const r = 1 - u - w;
            const x = pos[V[0] * 3] * u + pos[V[1] * 3] * w + pos[V[2] * 3] * r;
            const z = pos[V[0] * 3 + 2] * u + pos[V[1] * 3 + 2] * w +
                pos[V[2] * 3 + 2] * r;
            if (roadSide(x, z) >= 0) continue;
            const y = pos[V[0] * 3 + 1] * u + pos[V[1] * 3 + 1] * w +
                pos[V[2] * 3 + 1] * r;
            const need = yAt(x, z) - LIFT + 0.003;
            if (need - y > ex) ex = need - y;
          }
          if (ex > 0) {
            for (const v of V) {
              if (roadSide(pos[v * 3], pos[v * 3 + 2]) < 0) {
                up[v] = Math.max(up[v], ex);
              }
            }
          }
        }
      }
      for (let v = 0; v < up.length; v++) {
        pos[v * 3 + 1] += up[v];
      }
    }
    const nv = pos.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Asphalt: a lighter, worn asphalt than the road's, in patches a few
    // metres across, so it does not read as a second lane. Gravel: the
    // terrain shader, gravel all over, no forest tint, no road earth.
    if (kind === 'asphalt') {
      const col = new Float32Array(nv * 3);
      const base = C(LOT_TONE);
      const warm = C(LOT_WORN);
      for (let v = 0; v < nv; v++) {
        const x = pos[v * 3];
        const z = pos[v * 3 + 2];
        const a = vnoise(x / 4.5, z / 4.5);
        const b = vnoise(x / 1.6 + 17, z / 1.6 - 5);
        const f = 0.92 + 0.12 * a + 0.05 * b;
        const w = Math.max(0, a - 0.55) * 1.6;
        col[v * 3] = (base.r + (warm.r - base.r) * w) * f;
        col[v * 3 + 1] = (base.g + (warm.g - base.g) * w) * f;
        col[v * 3 + 2] = (base.b + (warm.b - base.b) * w) * f;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    } else {
      g.setAttribute(
          'aRoad', new THREE.BufferAttribute(new Float32Array(nv).fill(99), 1));
      g.setAttribute(
          'aGrav', new THREE.BufferAttribute(new Float32Array(nv).fill(1), 1));
      g.setAttribute(
          'aFor', new THREE.BufferAttribute(new Float32Array(nv), 1));
      g.setAttribute(
          'aRock', new THREE.BufferAttribute(new Float32Array(nv), 1));
    }
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[kind]);
    m.receiveShadow = true;
    m.name = 'rwParking';
    m.userData.polys = by[kind].length;
    meshes.push(m);
  }
  if (kp.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(kc, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial(
            {vertexColors: true, roughness: 0.9, metalness: 0}));
    m.receiveShadow = true;
    m.name = 'rwKerb';
    m.userData.polys = 0;
    meshes.push(m);
  }
  // The stall lines, painted on the bay (LINE_W wide, following its surface
  // every half metre).
  const marks = lotMarks(RW, t);
  const lp = [];
  const li = [];
  for (const m of marks) {
    for (const [fx, fz, nx, nz] of m.lines) {
      const dx = nx - fx;
      const dz = nz - fz;
      const L = Math.hypot(dx, dz);
      const sx = -dz / L * LINE_W / 2;
      const sz = dx / L * LINE_W / 2;
      const n = Math.max(1, Math.ceil(L / 0.5));
      const b0 = lp.length / 3;
      for (let k = 0; k <= n; k++) {
        const x = fx + dx * k / n;
        const z = fz + dz * k / n;
        for (const e of [-1, 1]) {
          lp.push(x + sx * e, yAt(x + sx * e, z + sz * e) + 0.008, z + sz * e);
        }
      }
      for (let k = 0; k < n; k++) {
        const a = b0 + k * 2;
        li.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  if (lp.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    g.setIndex(li);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: C(LINE_COL),
      roughness: 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }));
    m.receiveShadow = true;
    m.name = 'rwLotLines';
    m.userData.polys = 0;
    meshes.push(m);
  }
  return meshes;
}
// A lot's asphalt and its worn patches; stall line colour and width [m].
const LOT_TONE = '#7c7b78';
const LOT_WORN = '#86837c';
const LINE_COL = '#ebe7de';
const LINE_W = 0.12;
// Value noise in 0..1 (a hash on the integer grid, smoothly blended): the
// worn patches of a lot's asphalt.
const vhash = (i, j) => {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x, z) => {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  return (vhash(i, j) * (1 - su) + vhash(i + 1, j) * su) * (1 - sv) +
      (vhash(i, j + 1) * (1 - su) + vhash(i + 1, j + 1) * su) * sv;
};

// Houses.

/**
 * Builds the world file's buildings as alpine houses.
 *
 * Footprint and eaves height come from the data; a flat gabled roof (22
 * degrees) runs over the long axis with a wide overhang (an L, T or U
 * footprint: one over each rectangle of it, the wings running into the main
 * roof; a round or slanted one: a flat roof). Storeys of about 2.9 m from the
 * floor (just over the highest ground under the house) up to the eaves:
 * white render, the top storey (the top two from four storeys up) dark wood,
 * the gables wood.
 *
 * On a slope the storey grid runs on down the valley side (no blank wall
 * over ~3 m): each wall stands on a stone plinth of at most one storey (from
 * its lowest ground up to the first storey line 0.6 m over it; a row of small
 * cellar windows, a cornice on top), and over it every storey has its
 * windows.
 *
 * Every wall of the footprint, not only a box's four faces, has its windows
 * by storey: green shutters on the render, light frames on the wood, a small
 * window high in a storey the ground comes up into, a row in each gable. A
 * door (two on a big house) goes where the ground in front comes up to within
 * 0.7 m of the threshold and stays under it, with a step and a little canopy.
 *
 * A big house (a footprint of BIG m2 and more, e.g. the hotels of Oberjoch)
 * has a wooden balcony along each wall of BMIN m and more on the top three
 * storeys over the plinth where it stands 2 m over the ground, balcony doors
 * behind it, under deeper eaves. A balcony stops short of an inside corner
 * (the next wall's balcony would cross it) and of the next building and its
 * eaves. A small house keeps its balcony on the valley-side gable. Nothing
 * sits where the ground under it is higher, nor on a wall shared with the
 * next building.
 *
 * Three meshes, one draw call each: the body (vertex colours), and the flat
 * details on the walls in two layers, frames and shutters ROFF off the wall,
 * glass and door leaves 3 cm over them. Each layer has a stronger polygon
 * offset than the one under it, so they never flicker against the wall or
 * each other, even in the cockpit camera (near 0.05) at the fog's edge.
 * @param {!Object} RW The decoded world (make).
 * @param {function(number, number): !Object} surf The ground query, {y, ...}
 *     at (x, z).
 * @param {?Object} t The track: tells which houses are near the road (there
 *     the drape is the ground); none: all are treated as near.
 * @return {{mesh: !Object, foot: !Array<!Object>}} The body mesh (rwHouses,
 *     the detail meshes rwHouseDetail and rwHouseGlass as children,
 *     userData.count and .parts) and the footprint boxes, eaves and
 *     balconies included (nothing grows in them).
 */
function houseMesh(RW, surf, t) {
  const THREE = root.THREE;
  const C = (h) => new THREE.Color(h).convertSRGBToLinear();
  const RENDER = C('#ebe4d6');
  const PLINTH = C('#958e84');
  const STONE = C('#857e74');
  const CORNICE = C('#a8a093');
  const WOOD = C('#5e4029');
  const WOODD = C('#432d1d');
  const BAL = C('#8d6038');
  const ROOF = C('#655852');
  const WIN = C('#262322');
  const SHUT = C('#3e5a3d');
  const FRAME = C('#e3dccb');
  const DOOR = C('#5a3c25');
  const mk = () => ({pos: [], col: []});
  const BODY = mk();
  const DET = mk();
  const TOP = mk();
  const triIn = (M, a, b, c, cl) => {
    M.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) {
      M.col.push(cl.r, cl.g, cl.b);
    }
  };
  const tri = (a, b, c, cl) => triIn(BODY, a, b, c, cl);
  const quad = (a, b, c, d, cl) => {
    tri(a, b, c, cl);
    tri(a, c, d, cl);
  };
  const dquad = (a, b, c, d, cl, top) => {
    const M = top ? TOP : DET;
    triIn(M, a, b, c, cl);
    triIn(M, a, c, d, cl);
  };
  const PITCH = Math.tan(22 * Math.PI / 180);
  const SH = 2.9;
  const BIG = 300;
  const WP = 3.0;
  const WMIN = 2.6;
  const BD = 1.15;
  const BMIN = 6;
  const BP = 0.3;
  const ROFF = 0.07;
  const HW = 0.48;
  const inPoly = (Q, x, z) => {
    let r = false;
    for (let a = 0, b = Q.length - 1; a < Q.length; b = a++) {
      const za = Q[a][1];
      const zb = Q[b][1];
      if ((za > z) !== (zb > z) &&
          x < Q[a][0] + (Q[b][0] - Q[a][0]) * (z - za) / (zb - za)) {
        r = !r;
      }
    }
    return r;
  };
  // The ground as drawn: near the road the drape over the grid (whichever is
  // on top), elsewhere the grid; t tells which houses are near.
  const groundOf = (near, hint) => (x, z) => {
    const s = surf(x, z).y;
    const d = near && RW.drawnAt ? RW.drawnAt(x, z, hint) : NaN;
    return d > s ? d : s;
  };

  // Pass 1: every house's frame, walls, ground, heights and eaves box (the
  // balconies keep clear of the other houses' boxes).
  const H = [];
  (RW.W.buildings || []).forEach((bd, self) => {
    const P = bd.poly.slice();
    if (P.length > 3 && P[0][0] === P[P.length - 1][0] &&
        P[0][1] === P[P.length - 1][1]) {
      P.pop();
    }
    if (P.length < 3) return;
    // The smallest box round the footprint, lined up with one of its edges;
    // the ridge runs along its long side.
    let best = null;
    for (let k = 0; k < P.length; k++) {
      const a = P[k];
      const b = P[(k + 1) % P.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.5) continue;
      const ux = (b[0] - a[0]) / L;
      const uz = (b[1] - a[1]) / L;
      let u0 = 1e9;
      let u1 = -1e9;
      let v0 = 1e9;
      let v1 = -1e9;
      for (const [x, z] of P) {
        const u = x * ux + z * uz;
        const v = -x * uz + z * ux;
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        v0 = Math.min(v0, v);
        v1 = Math.max(v1, v);
      }
      const area = (u1 - u0) * (v1 - v0);
      if (!best || area < best.area) best = {area, ux, uz, u0, u1, v0, v1};
    }
    if (!best) return;
    // u: along the ridge.
    let {ux, uz, u0, u1, v0, v1} = best;
    if (u1 - u0 < v1 - v0) {
      [ux, uz] = [-uz, ux];
      [u0, u1, v0, v1] = [v0, v1, -u1, -u0];
    }
    const cu = (u0 + u1) / 2;
    const cv = (v0 + v1) / 2;
    const hu = (u1 - u0) / 2;
    const hv = (v1 - v0) / 2;
    const ox = cu * ux - cv * uz;
    const oz = cu * uz + cv * ux;
    let near = true;
    let hint = -1;
    if (t) {
      hint = t.nearest(ox, oz, -1);
      near = Math.hypot(t.px[hint] - ox, t.pz[hint] - oz) <
          Math.hypot(hu, hv) + t.hw + 30;
    }
    const ground = groundOf(near, hint);
    // The walls (edges of the footprint) with their outward normals, cut in
    // pieces of up to 4 m; the ground under each cut.
    let pa = 0;
    for (let k = 0, q = P.length - 1; k < P.length; q = k++) {
      pa += (P[q][0] - P[k][0]) * (P[q][1] + P[k][1]);
    }
    const sgn = pa > 0 ? 1 : -1;
    const area = Math.abs(pa) / 2;
    const big = area >= BIG;
    const edges = [];
    let gmin = ground(ox, oz);
    let gmax = gmin;
    for (let k = 0; k < P.length; k++) {
      const a = P[k];
      const b = P[(k + 1) % P.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L < 1e-3) continue;
      const ex = dx / L;
      const ez = dz / L;
      const m = Math.max(1, Math.ceil(L / 4));
      const cuts = [];
      for (let j = 0; j <= m; j++) {
        const x = a[0] + dx * j / m;
        const z = a[1] + dz * j / m;
        const y = ground(x, z);
        gmin = Math.min(gmin, y);
        gmax = Math.max(gmax, y);
        cuts.push([x, z, y]);
      }
      edges.push({
        a,
        L,
        ex,
        ez,
        nx: sgn * ez,
        nz: -sgn * ex,
        cuts,
        c0: 0.2,
        c1: L - 0.2,
      });
    }
    // An inside (concave) corner: both walls' balconies stop where they
    // would meet the corner's bisector, and 0.1 m more.
    for (let k = 0; k < edges.length; k++) {
      const A = edges[(k + edges.length - 1) % edges.length];
      const B = edges[k];
      const cr = A.ex * B.ez - A.ez * B.ex;
      const dt = A.ex * B.ex + A.ez * B.ez;
      if (cr * sgn < -1e-6) {
        const back = BD * Math.tan(Math.atan2(Math.abs(cr), dt) / 2) + 0.1;
        A.c1 = Math.min(A.c1, A.L - back);
        B.c0 = Math.max(B.c0, back);
      }
    }
    const h = clamp(bd.h || 6, 3, 14);
    const base = gmin - 0.6;
    const floor = gmax + 0.35;
    const eaves = gmax + h;
    const ns = Math.max(1, Math.round((eaves - floor) / SH));
    const sh = (eaves - floor) / ns;
    const wood = ns > 1 ? floor + sh * (ns - (ns >= 4 ? 2 : 1)) : eaves;
    const ridge = eaves + hv * PITCH;
    const OE = big ? 1.5 : 0.85;
    const OG = big ? 1.4 : 1.0;
    const ye = eaves - OE * PITCH;
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const i of [-1, 1]) {
      for (const j of [-1, 1]) {
        const x = ox + i * (hu + OG) * ux - j * (hv + OE) * uz;
        const z = oz + i * (hu + OG) * uz + j * (hv + OE) * ux;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
    }
    H.push({
      self,
      P,
      ux,
      uz,
      hu,
      hv,
      ox,
      oz,
      ground,
      sgn,
      big,
      edges,
      h,
      base,
      floor,
      eaves,
      ns,
      sh,
      wood,
      ridge,
      OE,
      OG,
      ye,
      x0,
      x1,
      z0,
      z1,
      px0: Math.min(...P.map((p) => p[0])),
      px1: Math.max(...P.map((p) => p[0])),
      pz0: Math.min(...P.map((p) => p[1])),
      pz1: Math.max(...P.map((p) => p[1])),
    });
  });
  // The houses by 32 m cells of their eaves boxes.
  const CELL = 32;
  const cells = new Map();
  const ck = (i, j) => i * 100003 + j;
  const none = [];
  for (const o of H) {
    for (let i = Math.floor(o.x0 / CELL); i <= Math.floor(o.x1 / CELL); i++) {
      for (let j = Math.floor(o.z0 / CELL); j <= Math.floor(o.z1 / CELL); j++) {
        const key = ck(i, j);
        let L = cells.get(key);
        if (!L) cells.set(key, L = []);
        L.push(o);
      }
    }
  }
  const around = (x, z) =>
      cells.get(ck(Math.floor(x / CELL), Math.floor(z / CELL))) || none;
  // Another building's footprint at (x, z): a window or door would face
  // into it.
  const covered = (self, x, z) => around(x, z).some(
      (o) => o.self !== self && x >= o.px0 && x <= o.px1 && z >= o.pz0 &&
          z <= o.pz1 && inPoly(o.P, x, z));
  // Another house's body or eaves box at (x, z) between heights y0 and y1: a
  // balcony would pierce its wall or roof.
  const boxed = (self, x, z, y0, y1) => around(x, z).some((o) => {
    if (o.self === self || x < o.x0 || x > o.x1 || z < o.z0 || z > o.z1) {
      return false;
    }
    const dx = x - o.ox;
    const dz = z - o.oz;
    const u = dx * o.ux + dz * o.uz;
    const v = -dx * o.uz + dz * o.ux;
    return Math.abs(u) <= o.hu + o.OG + 0.1 &&
        Math.abs(v) <= o.hv + o.OE + 0.1 && y1 > o.base &&
        y0 < o.ridge - Math.max(0, Math.abs(v) - 0.1) * PITCH + 0.1;
  });

  // A house's roof rectangles in its frame (u along the box's ridge, v
  // across; .Q the footprint in that frame). The footprint's outline is cut
  // on the lines through its corners (corners within SNAP of each other on
  // one line; a round footprint on a 2.5 m grid instead), and the cells
  // inside it are joined largest rectangle first (a plain rectangle: one
  // cell, the box; a box with a corner missing: an L, not the box over the
  // missing corner). Each rectangle: centre cu, cv, its ridge along u
  // (alongU) or v, half length hl along the ridge, half width hw, ridge
  // height. More than FLATN rectangles (a round footprint, or long walls
  // slanted across the frame: a stair of small roofs): none, and the house
  // gets a flat roof over its footprint instead (a dark fascia round its top,
  // the roof slab a little over the eaves).
  // A cell is roofed when CELLIN of 9 points over it are inside the
  // footprint: no open wall top at a slanted wall.
  const SNAP = 0.75;
  const CELLIN = 3;
  const FLATN = 16;
  function roofRects(hs) {
    const {P, ox, oz, ux, uz, hu, hv, eaves} = hs;
    const Q = P.map(([x, z]) => {
      const dx = x - ox;
      const dz = z - oz;
      return [dx * ux + dz * uz, -dx * uz + dz * ux];
    });
    const mk = (u0, u1, v0, v1) => {
      const a = (u1 - u0) / 2;
      const b = (v1 - v0) / 2;
      const alongU = a >= b;
      const hw = alongU ? b : a;
      return {
        u0,
        u1,
        v0,
        v1,
        cu: (u0 + u1) / 2,
        cv: (v0 + v1) / 2,
        alongU,
        hl: alongU ? a : b,
        hw,
        ridge: eaves + hw * PITCH,
      };
    };
    let R = [];
    {
      const lines = (k, lo, hi) => {
        const a = Q.map((p) => p[k]).sort((x, y) => x - y);
        const c = [];
        for (const x of a) {
          if (c.length && x - c[c.length - 1][1] < SNAP) {
            c[c.length - 1][1] = x;
          } else {
            c.push([x, x]);
          }
        }
        let g = c.map(([x0, x1]) => (x0 + x1) / 2);
        g[0] = lo;
        g[g.length - 1] = hi;
        if (g.length > 14) {
          const n = Math.max(2, Math.round((hi - lo) / 2.5));
          g = [];
          for (let i = 0; i <= n; i++) {
            g.push(lo + (hi - lo) * i / n);
          }
        }
        return g;
      };
      const U = lines(0, -hu, hu);
      const V = lines(1, -hv, hv);
      const nu = U.length - 1;
      const nv = V.length - 1;
      const cellIn = (i, j) => {
        let n = 0;
        for (const a of [1, 3, 5]) {
          for (const b of [1, 3, 5]) {
            if (inPoly(
                    Q, U[i] + (U[i + 1] - U[i]) * a / 6,
                    V[j] + (V[j + 1] - V[j]) * b / 6)) {
              n++;
            }
          }
        }
        return n >= CELLIN;
      };
      const used = [];
      for (let i = 0; i < nu; i++) {
        used.push([]);
        for (let j = 0; j < nv; j++) {
          used[i].push(!cellIn(i, j));
        }
      }
      for (;;) {
        let best = null;
        for (let i0 = 0; i0 < nu; i0++) {
          for (let j0 = 0; j0 < nv; j0++) {
            if (used[i0][j0]) continue;
            let jEnd = nv;
            for (let i1 = i0; i1 < nu && !used[i1][j0]; i1++) {
              let j1 = j0;
              while (j1 + 1 < jEnd && !used[i1][j1 + 1]) {
                j1++;
              }
              jEnd = j1 + 1;
              const a = (U[i1 + 1] - U[i0]) * (V[j1 + 1] - V[j0]);
              if (!best || a > best.a) best = {a, i0, i1, j0, j1};
            }
          }
        }
        if (!best) break;
        for (let i = best.i0; i <= best.i1; i++) {
          for (let j = best.j0; j <= best.j1; j++) {
            used[i][j] = true;
          }
        }
        R.push(mk(U[best.i0], U[best.i1 + 1], V[best.j0], V[best.j1 + 1]));
      }
    }
    // A round or slanted footprint: no stair of small roofs, a flat roof
    // along its walls instead.
    if (R.length > FLATN) {
      R = [];
    } else if (!R.length) {
      R = [mk(-hu, hu, -hv, hv)];
    }
    // A rectangle's side on an outside wall that runs slanted (or a box over
    // a notched footprint) is moved in to the wall: the roof may then stand
    // back from the wall by up to TRIM_G at a gable end (under the gable
    // overhang), not at all along the eaves, and covers no more ground
    // outside than that leaves. Not out to the wall's outermost corner: that
    // left metres of roof in the air over a slanted end, a gable and its
    // windows standing out past the house.
    const TRIM_G = Math.max(0.3, hs.OG - 0.4);
    R = R.map((r) => {
      const b = [r.u0, r.u1, r.v0, r.v1];
      const nb = b.slice();
      for (let s = 0; s < 4; s++) {
        const onU = s < 2;
        const sg = s % 2 ? 1 : -1;
        const lo = onU ? r.v0 : r.u0;
        const hi = onU ? r.v1 : r.u1;
        const span = onU ? r.u1 - r.u0 : r.v1 - r.v0;
        if (hi - lo < 1 || span < 2) continue;
        const pt = (along, depth) =>
            (onU ? [b[s] - sg * depth, along] : [along, b[s] - sg * depth]);
        const inOther = (p) => R.some(
            (o) => o !== r && p[0] >= o.u0 - 0.05 && p[0] <= o.u1 + 0.05 &&
                p[1] >= o.v0 - 0.05 && p[1] <= o.v1 + 0.05);
        let dmin = 1e9;
        let dmax = 0;
        let shared = false;
        for (let k = 0; k < 9; k++) {
          const al = lo + 0.3 + (hi - lo - 0.6) * k / 8;
          if (inOther(pt(al, -0.3))) {
            shared = true;
            break;
          }
          let dd = 0;
          while (dd < span - 1 && !inPoly(Q, ...pt(al, dd + 0.05))) {
            dd += 0.1;
          }
          dmin = Math.min(dmin, dd);
          dmax = Math.max(dmax, dd);
        }
        if (shared) continue;
        const gable = onU === r.alongU;
        const d = Math.min(dmax, dmin + (gable ? TRIM_G : 0));
        if (d > 0.2) nb[s] = b[s] - sg * d;
      }
      return nb[1] - nb[0] >= 1 && nb[3] - nb[2] >= 1 &&
              (nb[0] !== b[0] || nb[1] !== b[1] || nb[2] !== b[2] ||
               nb[3] !== b[3]) ?
          mk(...nb) :
          r;
    });
    R.Q = Q;
    return R;
  }

  // Pass 2: draw them.
  let nWin = 0;
  let nDoor = 0;
  let nBal = 0;
  const foot = [];
  const per = [];
  const xDoors = [];
  const xBal = [];
  const xEaves = [];
  const xFac = [];
  const xWin = [];
  for (const hs of H) {
    const {
      self,
      ux,
      uz,
      hu,
      hv,
      ox,
      oz,
      ground,
      big,
      edges,
      base,
      floor,
      eaves,
      ns,
      sh,
      wood,
      ridge,
      OE,
      OG,
      ye,
    } = hs;
    const n0 = [nWin, nDoor, nBal];
    // House frame (u along the ridge, v across) to world.
    const W = (u, v, y) => [ox + u * ux - v * uz, y, oz + u * uz + v * ux];
    // Each wall's plinth line (R13b, tools/realroad/test/dressing.check.js):
    // the storey line 0.6 m and more over the lowest ground along it, at
    // most the floor. Under it the stone plinth (at most one storey: its row
    // of cellar windows, a cornice on top), over it windowed storeys up to
    // the eaves.
    for (const e of edges) {
      e.gE = Math.min(...e.cuts.map((c) => c[2]));
      e.jP = Math.min(0, Math.ceil((e.gE + 0.6 - floor) / sh - 1e-9));
      e.yP = floor + e.jP * sh;
    }
    // Walls: stone up to the plinth line, or half a metre over the ground
    // where that is higher (at most up to the floor), white render, wood; the
    // cornice along the plinth line where the stone stands under it.
    for (const e of edges) {
      for (let j = 1; j < e.cuts.length; j++) {
        const [xa, za, ga] = e.cuts[j - 1];
        const [xb, zb, gb] = e.cuts[j];
        const ta = clamp(Math.max(ga + 0.5, e.yP), base + 0.2, floor);
        const tb = clamp(Math.max(gb + 0.5, e.yP), base + 0.2, floor);
        quad([xa, base, za], [xb, base, zb], [xb, tb, zb], [xa, ta, za], STONE);
        quad(
            [xa, ta, za], [xb, tb, zb], [xb, wood, zb], [xa, wood, za], RENDER);
        if (eaves > wood + 1e-3) {
          quad(
              [xa, wood, za], [xb, wood, zb], [xb, eaves, zb], [xa, eaves, za],
              WOOD);
        }
      }
    }
    // The roof over the footprint as rectangles (RR): one, the box, for a
    // rectangular house; an L, T or U (a box wider than the house) as the
    // rectangles of its outline, each with its own gabled roof over its long
    // side (same eaves, same pitch). A rectangle's end on an outside wall is
    // a gable (with its overhang, and its windows where the whole end is
    // outside). One that runs into a part at least as wide carries its roof
    // on until it meets that part's roof (a cross gable: no gable wall, no
    // window in the air); one that meets a narrower part ends in a gable over
    // that part's roof.
    const RR = roofRects(hs);
    const RF = (r, p, q) =>
        (r.alongU ? [r.cu + p, r.cv + q] : [r.cu - q, r.cv + p]);
    const RWp = (r, p, q, y) => {
      const [u, v] = RF(r, p, q);
      return W(u, v, y);
    };
    for (const r of RR) {
      r.ends = [-1, 1].map((sg) => {
        // on: the gable stands on the wall, the footprint just inside its end
        // all along it.
        let out = 0;
        let on = 0;
        for (let k = 0; k < 5; k++) {
          const q = (k / 2 - 1) * Math.max(0, r.hw - 0.3);
          const [u, v] = RF(r, sg * (r.hl + 0.3), q);
          const [ui, vi] = RF(r, sg * (r.hl - 0.3), q);
          if (!inPoly(RR.Q, u, v)) out++;
          if (inPoly(RR.Q, ui, vi)) on++;
        }
        if (out >= 3) return {over: OG, tri: true, win: out === 5 && on === 5};
        const [u, v] = RF(r, sg * (r.hl + 0.3), 0);
        const n = RR.find(
            (o) => o !== r && u >= o.u0 && u <= o.u1 && v >= o.v0 && v <= o.v1);
        if (n && n.hw >= r.hw - 0.05) {
          const dep = r.alongU ?
              (sg > 0 ? n.u1 - (r.cu + r.hl) : r.cu - r.hl - n.u0) :
              (sg > 0 ? n.v1 - (r.cv + r.hl) : r.cv - r.hl - n.v0);
          if (dep >= r.hw + 0.4) {
            return {over: r.hw + 0.3, tri: false, win: false};
          }
        }
        return {over: n ? 0.3 : OG, tri: true, win: false};
      });
    }
    // The gables (wood) at the rectangles' gable ends.
    for (const r of RR) {
      for (const k of [0, 1]) {
        if (r.ends[k].tri) {
          const p = (k ? 1 : -1) * r.hl;
          tri(RWp(r, p, -r.hw, eaves), RWp(r, p, r.hw, eaves),
              RWp(r, p, 0, r.ridge), WOOD);
        }
      }
    }
    // The roofs: two planes each with an overhang, a dark underside and edge
    // boards.
    const T = 0.2;
    for (const r of RR) {
      for (const s of [-1, 1]) {
        const a0 = -r.hl - r.ends[0].over;
        const a1 = r.hl + r.ends[1].over;
        const e0 = RWp(r, a0, s * (r.hw + OE), ye);
        const e1 = RWp(r, a1, s * (r.hw + OE), ye);
        const r0 = RWp(r, a0, 0, r.ridge);
        const r1 = RWp(r, a1, 0, r.ridge);
        quad(e0, e1, r1, r0, ROOF);
        const d = (p) => [p[0], p[1] - T, p[2]];
        quad(d(e0), d(e1), d(r1), d(r0), WOODD);
        // The board along the eaves.
        quad(e0, e1, d(e1), d(e0), WOODD);
        // The boards along the gables.
        quad(r0, e0, d(e0), d(r0), WOODD);
        quad(e1, r1, d(r1), d(e1), WOODD);
      }
    }
    // The flat roof: the footprint as a slab 0.35 m over the eaves, a fascia
    // 0.15 m out from the walls round it.
    if (!RR.length) {
      const yt = eaves + 0.35;
      const Qv = RR.Q.map(([u, v]) => new THREE.Vector2(u, v));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(Qv, [])) {
        tri(W(Qv[a].x, Qv[a].y, yt), W(Qv[b].x, Qv[b].y, yt),
            W(Qv[c].x, Qv[c].y, yt), ROOF);
      }
      for (const e of edges) {
        const p = (s, o, y) =>
            [e.a[0] + e.ex * s + e.nx * o, y, e.a[1] + e.ez * s + e.nz * o];
        quad(
            p(-0.15, 0.15, eaves - 0.25), p(e.L + 0.15, 0.15, eaves - 0.25),
            p(e.L + 0.15, 0.15, yt + 0.05), p(-0.15, 0.15, yt + 0.05), WOODD);
        quad(
            p(-0.15, 0, yt + 0.05), p(e.L + 0.15, 0, yt + 0.05),
            p(e.L + 0.15, 0.15, yt + 0.05), p(-0.15, 0.15, yt + 0.05), WOODD);
      }
    }
    // On a wall: s metres along it, o out from it.
    const at =
        (e, s, o,
         y) => [e.a[0] + e.ex * s + e.nx * o, y, e.a[1] + e.ez * s + e.nz * o];
    const panel = (e, s0, s1, o, y0, y1, cl) => quad(
        at(e, s0, o, y0), at(e, s1, o, y0), at(e, s1, o, y1), at(e, s0, o, y1),
        cl);
    // A flat detail on the wall: on the first layer (ROFF out: frames,
    // shutters) or the top one (ROFF + 0.03: glass, door leaves).
    const dpanel = (e, s0, s1, y0, y1, cl, top) => {
      const o = top ? ROFF + 0.03 : ROFF;
      dquad(
          at(e, s0, o, y0), at(e, s1, o, y0), at(e, s1, o, y1),
          at(e, s0, o, y1), cl, top);
    };
    // A frame round s0..s1, y0..y1, w wide.
    const dframe = (e, s0, s1, y0, y1, w, cl, sill) =>
        dpanel(e, s0 - w, s1 + w, y0 - (sill ? w : 0), y1 + w, cl);
    // A box against the wall (no back face).
    const ebox = (e, s0, s1, o0, o1, y0, y1, cl) => {
      const p = (s, o, y) => at(e, s, o, y);
      quad(p(s0, o1, y0), p(s1, o1, y0), p(s1, o1, y1), p(s0, o1, y1), cl);
      quad(p(s0, o0, y1), p(s1, o0, y1), p(s1, o1, y1), p(s0, o1, y1), cl);
      quad(p(s0, o0, y0), p(s1, o0, y0), p(s1, o1, y0), p(s0, o1, y0), cl);
      quad(p(s0, o0, y0), p(s0, o1, y0), p(s0, o1, y1), p(s0, o0, y1), cl);
      quad(p(s1, o0, y0), p(s1, o1, y0), p(s1, o1, y1), p(s1, o0, y1), cl);
    };
    // The cornice: where the ground lies 0.5 m and more under the plinth
    // line.
    for (const e of edges) {
      if (e.yP - e.gE >= 0.8) {
        const m = e.cuts.length - 1;
        const sAt = (j) => e.L * j / m;
        const ok = (g) => g + 0.5 <= e.yP;
        for (let j = 1; j <= m; j++) {
          const ga = e.cuts[j - 1][2];
          const gb = e.cuts[j][2];
          if (!ok(ga) && !ok(gb)) continue;
          let s0 = sAt(j - 1);
          let s1 = sAt(j);
          const fx = (e.yP - 0.5 - ga) / (gb - ga);
          if (!ok(ga)) {
            s0 = s0 + (s1 - s0) * fx;
          } else if (!ok(gb)) {
            s1 = s0 + (s1 - s0) * fx;
          }
          if (s1 - s0 > 0.05) {
            ebox(e, s0, s1, 0, 0.1, e.yP - 0.14, e.yP, CORNICE);
          }
        }
      }
    }
    const gAt = (e, s, o) => {
      const q = at(e, s, o, 0);
      return ground(q[0], q[2]);
    };
    // Not against the next building.
    const free = (e, s, o) => {
      const q = at(e, s, o, 0);
      return !covered(self, q[0], q[2]);
    };
    // For the checks: each wall with its slots, and what opens in it
    // ([wall, s, y0, y1]).
    const fidOf = (e) => {
      if (e.fid == null) {
        e.fid = xFac.length;
        xFac.push({
          k: self,
          ax: e.a[0],
          az: e.a[1],
          ex: e.ex,
          ez: e.ez,
          nx: e.nx,
          nz: e.nz,
          L: e.L,
          eaves,
          slots: slots(e).map((s) => [s, free(e, s, 0.6)]),
        });
      }
      return e.fid;
    };
    const win = (e, s, y0, y1, onWood) => {
      xWin.push([fidOf(e), s, y0, y1]);
      dpanel(e, s - HW, s + HW, y0, y1, WIN, true);
      if (onWood) {
        dframe(e, s - HW, s + HW, y0, y1, 0.09, FRAME, true);
      } else {
        dpanel(e, s - HW - 0.5, s - HW - 0.03, y0, y1, SHUT);
        dpanel(e, s + HW + 0.03, s + HW + 0.5, y0, y1, SHUT);
      }
      nWin++;
    };
    // The window slots of each wall, evenly spread; the highest ground under
    // a slot's window and shutters (gSlot), under a small window (gSmall).
    const slots = (e) => {
      const n = e.L < 2.1 ?
          0 :
          Math.max(1, Math.min(Math.round(e.L / WP), Math.floor(e.L / WMIN)));
      const r = [];
      for (let k = 0; k < n; k++) {
        r.push((k + 0.5) * e.L / n);
      }
      return r;
    };
    const slotG = new Map();
    const gSlot = (e, s) => {
      const key = e.a[0] + ',' + e.a[1] + ',' + s;
      let g = slotG.get(key);
      if (g === undefined) {
        slotG.set(
            key,
            g = Math.max(
                gAt(e, s - HW - 0.5, 0.05), gAt(e, s, 0.05),
                gAt(e, s + HW + 0.5, 0.05)));
      }
      return g;
    };
    const slotG2 = new Map();
    const gSmall = (e, s) => {
      const key = e.a[0] + ',' + e.a[1] + ',' + s;
      let g = slotG2.get(key);
      if (g === undefined) {
        slotG2.set(
            key,
            g = Math.max(
                gAt(e, s - 0.48, 0.05), gAt(e, s, 0.05),
                gAt(e, s + 0.48, 0.05)));
      }
      return g;
    };
    // The doors: ground-floor slots where the ground in front (to 0.75 m out,
    // across the step's width) lies 0.05 to 0.7 m under the threshold; the
    // smallest drop first, a second one on another wall. The step comes down
    // to the lowest of the same samples. The window slots first; only where
    // they give too few, every half metre of a wall, a door off the slots
    // taking the place of the windows beside it.
    const dl = [];
    const want = big ? 2 : 1;
    const doorAt = (e, k, s, slot) => {
      if (!free(e, s, 0.6) || !free(e, s, 0.9)) return null;
      let lo = Infinity;
      let hi = -Infinity;
      for (const ds of [-0.7, 0, 0.7]) {
        for (const o of [0.05, 0.5, 0.75]) {
          const g = gAt(e, s + ds, o);
          lo = Math.min(lo, g);
          if (o < 0.7) hi = Math.max(hi, g);
        }
      }
      return floor - hi >= 0.05 && floor - lo <= 0.7 ?
          {k, s, e, lo, drop: floor - lo, slot} :
          null;
    };
    for (const pass of [0, 1]) {
      if (dl.length >= want) break;
      const cand = [];
      edges.forEach((e, k) => {
        if (dl.some((d) => d.k === k)) return;
        const S = slots(e);
        if (!pass) {
          for (const s of S) {
            const c = doorAt(e, k, s, true);
            if (c) cand.push(c);
          }
        } else if (e.L >= 1.8) {
          for (let s = 0.9; s <= e.L - 0.9 + 1e-6; s += 0.5) {
            if (!S.some((q) => Math.abs(q - s) < 0.3)) {
              const c = doorAt(e, k, s, false);
              if (c) cand.push(c);
            }
          }
        }
      });
      cand.sort((a, b) => a.drop - b.drop || b.e.L - a.e.L);
      for (const c of cand) {
        if (dl.length >= want) break;
        // A second door on another wall.
        if (dl.some((d) => d.k === c.k)) continue;
        dl.push(c);
      }
    }
    for (const c of dl) {
      const {e, s, lo} = c;
      dpanel(e, s - 0.55, s + 0.55, floor, floor + 2.18, DOOR, true);
      dframe(e, s - 0.55, s + 0.55, floor, floor + 2.18, 0.11, WOODD, false);
      // The canopy.
      ebox(e, s - 0.9, s + 0.9, 0, 1.0, floor + 2.5, floor + 2.64, WOODD);
      // The step.
      if (floor - lo > 0.06) {
        ebox(e, s - 0.7, s + 0.7, 0, 0.75, lo - 0.3, floor, PLINTH);
      }
      xWin.push([fidOf(e), s, floor, floor + 2.18]);
      xDoors.push({
        k: self,
        x: e.a[0] + e.ex * s,
        z: e.a[1] + e.ez * s,
        ex: e.ex,
        ez: e.ez,
        nx: e.nx,
        nz: e.nz,
        floor,
      });
      nDoor++;
    }
    // Windows by storey from the wall's plinth line up (none where the ground
    // comes within 0.55 m of the sill; a small one high in the storey where
    // that still fits); in the plinth under it one row of small cellar
    // windows. A big house's balconies: along each wall of BMIN m and more,
    // on the top three storeys over the plinth whose balcony stands 2 m and
    // more over the ground, in runs of 3 m and more clear of inside corners,
    // of the next building and of its eaves. The windows behind one are
    // balcony doors.
    edges.forEach((e, k) => {
      const S = slots(e);
      const F = S.map((s) => free(e, s, 0.6));
      // Along a big house's wall every metre or so: [s, the highest ground
      // under a balcony there, the point's x/z out to its rail].
      let G = null;
      if (big && e.L >= BMIN && e.c1 - e.c0 >= 3) {
        const n = Math.ceil((e.c1 - e.c0) / 1.0);
        G = [];
        for (let q = 0; q <= n; q++) {
          const s = e.c0 + (e.c1 - e.c0) * q / n;
          G.push([
            s,
            free(e, s, 0.6) && free(e, s, BD + 0.1) ?
                Math.max(gAt(e, s, 0.05), gAt(e, s, BD)) :
                Infinity,
            [0.05, 0.6, BD + 0.1].map((o) => at(e, s, o, 0)),
          ]);
        }
      }
      for (let j = e.jP; j < ns; j++) {
        const yb = floor + j * sh;
        const runs = [];
        // The runs of the wall where the balcony stands 2 m and more over the
        // ground, 3 m and longer, clear of other houses.
        if (G && j >= Math.max(e.jP, ns - 3)) {
          let r0 = -1;
          for (let q = 0; q <= G.length; q++) {
            const ok = q < G.length && G[q][1] <= yb - 2.0 &&
                !G[q][2].some(
                    (p) => boxed(self, p[0], p[2], yb - 0.2, yb + 1.1));
            if (ok && r0 < 0) r0 = q;
            if (!ok && r0 >= 0) {
              const a = G[r0][0];
              const b = G[q - 1][0];
              if (b - a >= 3) runs.push([a, b]);
              r0 = -1;
            }
          }
        }
        const y1 = yb + 0.73 * sh;
        const onWood = yb >= wood - 0.01;
        for (let q = 0; q < S.length; q++) {
          const s = S[q];
          const onBal = runs.some(([a, b]) => s - HW > a && s + HW < b);
          const y0 = yb + (onBal ? 0.1 : 0.3 * sh);
          if (!F[q] ||
              (j === 0 &&
               dl.some(
                   (d) => d.k === k &&
                       Math.abs(d.s - s) < (d.slot ? 0.01 : 2.2)))) {
            continue;
          }
          if (gSlot(e, s) <= y0 - 0.55) {
            win(e, s, y0, y1, onWood);
          } else if (!onBal && gSmall(e, s) <= y1 - 0.6 - 0.55) {
            // The ground comes up into the storey: a small window high in it.
            const a = y1 - 0.6;
            xWin.push([fidOf(e), s, a, y1]);
            dframe(e, s - 0.4, s + 0.4, a, y1, 0.08, FRAME, true);
            dpanel(e, s - 0.4, s + 0.4, a, y1, WIN, true);
            nWin++;
          }
        }
        // The balcony: a dark slab, a balustrade of light boards with gaps
        // under its handrail, closed at both ends.
        for (const [s0, s1] of runs) {
          const yt = yb + 1.0;
          const nb = Math.max(1, Math.round((s1 - s0) / BP));
          const bp = (s1 - s0) / nb;
          ebox(e, s0, s1, 0, BD, yb - 0.18, yb, WOODD);
          for (let q = 0; q < nb; q++) {
            panel(
                e, s0 + q * bp + 0.04, s0 + (q + 1) * bp - 0.04, BD - 0.04, yb,
                yt, BAL);
          }
          ebox(e, s0, s1, BD - 0.1, BD + 0.02, yt, yt + 0.07, WOODD);
          for (const s of [s0, s1]) {
            quad(
                at(e, s, 0, yb), at(e, s, BD - 0.04, yb),
                at(e, s, BD - 0.04, yt), at(e, s, 0, yt), BAL);
          }
          xBal.push({
            k: self,
            ax: e.a[0] + e.ex * s0,
            az: e.a[1] + e.ez * s0,
            bx: e.a[0] + e.ex * s1,
            bz: e.a[1] + e.ez * s1,
            nx: e.nx,
            nz: e.nz,
            yb,
            d: BD + 0.02,
          });
          nBal++;
        }
      }
      // The plinth's cellar windows: small, no shutters, under its cornice.
      {
        const y0 = e.yP - 0.95;
        const y1 = e.yP - 0.35;
        for (let q = 0; q < S.length; q++) {
          if (F[q] && gSmall(e, S[q]) <= y0 - 0.55) {
            xWin.push([fidOf(e), S[q], y0, y1]);
            dpanel(e, S[q] - 0.4, S[q] + 0.4, y0, y1, WIN, true);
            dframe(e, S[q] - 0.4, S[q] + 0.4, y0, y1, 0.07, CORNICE, true);
            nWin++;
          }
        }
      }
      fidOf(e);
    });
    // A row of windows in each gable whose whole end is an outside wall
    // (light frames on the wood) where it is tall enough.
    for (const r of RR) {
      const gq = (sg, va, vb, ya, yb, cl, top) => {
        const o = r.hl + ROFF + (top ? 0.03 : 0);
        dquad(
            RWp(r, sg * o, va, ya), RWp(r, sg * o, vb, ya),
            RWp(r, sg * o, vb, yb), RWp(r, sg * o, va, yb), cl, top);
      };
      const y0 = eaves + 0.4;
      const y1 = eaves + 1.5;
      const room = (v) =>
          (r.ridge - eaves) * (1 - Math.abs(v) / r.hw) >= y1 - eaves + 0.35;
      const w = 0.09;
      let n = Math.min(9, Math.floor(r.hw * 2 / 2.2));
      while (n > 0 && !room((n - 1) / 2 * 2.2 + HW + 0.1)) {
        n--;
      }
      for (const sg of [-1, 1]) {
        if (r.ends[sg > 0 ? 1 : 0].win) {
          for (let k = 0; k < n; k++) {
            const v = (k - (n - 1) / 2) * 2.2;
            gq(sg, v - HW - w, v + HW + w, y0 - w, y1 + w, FRAME);
            gq(sg, v - HW, v + HW, y0, y1, WIN, true);
            nWin++;
          }
        }
      }
    }
    // A small house's balcony on the gable over the lower ground (the valley
    // side), on the upper floor (on the largest roof rectangle, where that
    // gable is an outside wall).
    const rb = RR.length ?
        RR.reduce((a, b) => (b.hl * b.hw > a.hl * a.hw ? b : a)) :
        null;
    const pb1 = rb && RWp(rb, rb.hl, 0, 0);
    const pb0 = rb && RWp(rb, -rb.hl, 0, 0);
    const lob = rb && surf(pb1[0], pb1[2]).y < surf(pb0[0], pb0[2]).y ? 1 : -1;
    if (rb && !big && ns > 1 && rb.ends[lob > 0 ? 1 : 0].win) {
      const hu = rb.hl;
      const hv = rb.hw;
      // A box in the roof rectangle's frame (centre u, v, y; half sizes a, b,
      // c).
      const box = (u, v, y, a, b, c, cl) => {
        const p = (i, j, k) => RWp(rb, u + i * a, v + j * b, y + k * c);
        quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), cl);
        quad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), cl);
        quad(p(-1, -1, -1), p(-1, 1, -1), p(-1, 1, 1), p(-1, -1, 1), cl);
        quad(p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), p(1, -1, 1), cl);
        quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), cl);
        quad(p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), cl);
      };
      const lo = lob;
      const D = 1.1;
      const bw = hv * 0.85;
      const yb = floor + (ns - 1) * sh;
      box(lo * (hu + D / 2), 0, yb + 0.05, D / 2, bw, 0.08, BAL);
      box(lo * (hu + D - 0.04), 0, yb + 0.55, 0.04, bw, 0.45, BAL);
      for (const s of [-1, 1]) {
        box(lo * (hu + D / 2), s * (bw - 0.04), yb + 0.55, D / 2, 0.04, 0.45,
            BAL);
      }
    }
    // The box with its eaves and balconies: nothing grows in it.
    foot.push({ox, oz, ux, uz, hu: hu + OG + 0.5, hv: hv + OE + 0.5});
    xEaves.push(
        {k: self, ox, oz, ux, uz, hu: hu + OG, hv: hv + OE, base, ridge});
    per.push({
      k: self,
      big,
      win: nWin - n0[0],
      door: nDoor - n0[1],
      bal: nBal - n0[2],
    });
  }
  const geo = (M) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(M.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(M.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };
  const m = new THREE.Mesh(geo(BODY), new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
  }));
  const det = (M, name, f, u) => {
    const d = new THREE.Mesh(geo(M), new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: f,
      polygonOffsetUnits: u,
    }));
    d.name = name;
    d.receiveShadow = true;
    m.add(d);
  };
  det(DET, 'rwHouseDetail', -1, -4);
  det(TOP, 'rwHouseGlass', -2, -8);
  m.name = 'rwHouses';
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.count = H.length;
  m.userData.parts = {
    windows: nWin,
    doors: nDoor,
    balconies: nBal,
    tris: (BODY.pos.length + DET.pos.length + TOP.pos.length) / 9,
    bodyTris: BODY.pos.length / 9,
    detailTris: (DET.pos.length + TOP.pos.length) / 9,
    per,
    doorAt: xDoors,
    balconyAt: xBal,
    eaves: xEaves,
    facades: xFac,
    openings: xWin,
  };
  return {mesh: m, foot};
}

// The decoded world of one track at a time (a few tens of MB with the fine
// ground's arrays); a world being disposed lets it go.
let cache = null;
AX.RealWorld = {
  COVER,
  /**
   * The decoded world of a real-road track, decoded once and kept until
   * release() or another track.
   * @param {!Object} track The track (AX.Track); its world file must be
   *     loaded (AX.Assets.ensureTrackWorld).
   * @return {!Object} The world (RW, see the file overview).
   */
  of(track) {
    const id = track.id;
    const W = AX.TRACK_WORLD && AX.TRACK_WORLD[id];
    if (!W) {
      throw new Error(
          'realworld: no world data for ' + id +
          ' (AX.Assets.ensureTrackWorld first)');
    }
    if (!cache || cache.id !== id || cache.W !== W) {
      cache = {id, W, rw: make(W, track)};
    }
    return cache.rw;
  },
  /**
   * Forgets the decoded world (js/world.js calls it when a world is
   * disposed).
   */
  release() {
    cache = null;
  },
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
