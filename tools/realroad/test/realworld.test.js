/* js/realworld.js without a browser: the baked Kesselberg world decodes, the corridor ground agrees with the physics next to
   the road, and the 2 m grid never stands above the verge drape.  node tools/realroad/test/realworld.test.js */
'use strict';
const assert = require('assert'), path = require('path');
const R = path.join(__dirname, '..', '..', '..');
global.window = global;
require(path.join(R, 'js/core.js')); require(path.join(R, 'js/track.js'));
require(path.join(R, 'tracks/kesselberg.road.js')); require(path.join(R, 'tracks/kesselberg.world.js')); require(path.join(R, 'js/realworld.js'));
const t = new AX.Track('kesselberg'), RW = AX.RealWorld.of(t);
let seed = 7; const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// tiles decode to their baked heights: a node of a tile is min + value / 100 (a tile up the road, well above the lakes)
{
  const Tg = RW.tileAt(t.px[2000], t.pz[2000]), W = AX.TRACK_WORLD.kesselberg, T0 = W.tiles.list.find((T) => T.x0 === Tg.x0 && T.z0 === Tg.z0), b = Buffer.from(T0.h, 'base64');
  const k = 65 * 10 + 7, want = T0.min + b.readUInt16LE(k * 2) / 100;
  assert.ok(Math.abs(RW.natAt(T0.x0 + 7 * 2, T0.z0 + 10 * 2) - want) < 1e-3, 'tile node height');
}
// every road point lies on a corridor tile; the baked ground under the road is near the road's height (bridges aside)
{
  let off = 0, far = 0; for (let i = 0; i < t.n; i += 5) { if (!RW.inCorridor(t.px[i], t.pz[i])) off++; if (Math.abs(RW.natAt(t.px[i], t.pz[i]) - t.py[i]) > 3) far++; }
  assert.strictEqual(off, 0, 'road off the corridor'); assert.ok(far < t.n / 5 * 0.03, 'ground under the road far from it at ' + far + ' samples');
}
// outside the corridor the far rings answer, and the lakes sit below their water
{
  assert.ok(!RW.inCorridor(-1201, -1236) && RW.natAt(-1201, -1236) <= -22.15 - 1.4, 'Kochelsee bed under its water');
  assert.ok(RW.natAt(-364, 5154) <= 180 - 1.4, 'Walchensee bed under its water');
  assert.strictEqual(RW.cover(-20000, 0), 0); assert.ok(RW.COVER[RW.cover(t.px[2000], t.pz[2000])] !== undefined);
}
// the fine ground: surf() (the drape as drawn) is the physics' ground on the rideable verge within 5 cm; the grid's drawn
// triangles lie under the drape everywhere
// within it (2 cm under it, not above it in its last exact metre; triangles wholly under the drape are not drawn at all)
{
  const FG = RW.fineGround(t, null, null);
  const gridY = (x, z) => { const T = RW.tileAt(x, z), N = RW.NN, fx = (x - T.x0) / 2, fz = (z - T.z0) / 2, ix = Math.min(N - 2, Math.floor(fx)), iz = Math.min(N - 2, Math.floor(fz)), u = fx - ix, v = fz - iz, a = iz * N + ix, bb = a + N, c = bb + 1, d = a + 1, G = T.GH, C = T.CV;
    if (u + v <= 1 ? C[a] && C[bb] && C[d] : C[bb] && C[c] && C[d]) return -Infinity;      // (not drawn)
    return u + v <= 1 ? G[a] + (G[d] - G[a]) * u + (G[bb] - G[a]) * v : G[c] + (G[bb] - G[c]) * (1 - u) + (G[d] - G[c]) * (1 - v); };
  let worst = 0, poke = 0, n = 0;
  for (let k = 0; k < 20000; k++) {
    // (the drape is the physics' ground out to half a metre short of the nearer of its two rows' reaches: on the rideable verge,
    // it ends at the barrier and the reach is a metre past it)
    const i = t.startIdx + Math.floor(r() * (t.finishIdx - t.startIdx)), s = r() < 0.5 ? 0 : 1, sg = s ? 1 : -1, Ei = Math.min(FG.E[s][i], FG.E[s][i + 1]), d = r() * (Ei - 0.5), x = t.px[i] + t.nx[i] * sg * d, z = t.pz[i] + t.nz[i] * sg * d;
    if (Math.abs(t.nearest(x, z, -1) - i) > 6) continue; n++;
    const want = t.roadY(x, z, i); if (d <= Math.min(t.bar[s][i], 16)) worst = Math.max(worst, Math.abs(FG.surf(x, z).y - want));
    if (d > t.hw && gridY(x, z) > want - (d > Ei - 1 ? 0 : 0.02)) poke++;      // (it keeps 5 mm more: its test points lie 25 cm apart)
  }
  assert.ok(n > 15000); assert.ok(worst < 0.05, 'surf on the rideable verge off by ' + worst);
  assert.strictEqual(poke, 0, 'grid above the drape at ' + poke + ' points');
}
// (Task 11e) parking lots read as car parks, not as a second lane: every asphalt lot has white stall lines, on the side away
// from the road (each runs from just inside the far outline in toward the road), inside its outline, off the road and its
// shoulder, 2.5-5 m apart; parked cars stand inside the outlines, between the lines, well off the road's edge
{
  const inPoly = (P, x, z) => { let o = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const za = P[a][1], zb = P[b][1]; if ((za > z) !== (zb > z) && x < P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za)) o = !o; } return o; };
  const toEdge = (P, x, z) => { let e = 1e9; for (let q = 0, w = P.length - 1; q < P.length; w = q++) { const ax = P[w][0], az = P[w][1], dx = P[q][0] - ax, dz = P[q][1] - az, L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); e = Math.min(e, Math.hypot(ax + dx * u - x, az + dz * u - z)); } return e; };
  const off = (x, z) => { const j = t.nearest(x, z, -1); return Math.abs(t.along(j, x, z)) < 2 ? Math.abs(t.lateral(j, x, z)) : 1e9; };      // (lateral from the road where a cross-section reaches the point)
  const marks = RW.lotMarks(t), bays = RW.parkingOutlines(t);
  assert.strictEqual(marks.length, bays.length);
  let lines = 0, cars = 0;
  marks.forEach((m, k) => {
    const O = bays[k].O;
    if (bays[k].surf !== 'asphalt') { assert.strictEqual(m.lines.length, 0, 'lines on gravel lot ' + k); return; }
    if (k !== 9) assert.ok(m.lines.length >= 2, 'lot ' + k + ' has ' + m.lines.length + ' stall lines');      // (lot 9: a sliver under the road's edge)
    m.lines.forEach(([fx, fz, nx, nz], q) => {
      for (const f of [0, 0.5, 1]) { const x = fx + (nx - fx) * f, z = fz + (nz - fz) * f; assert.ok(inPoly(O, x, z), 'line outside lot ' + k); assert.ok(off(x, z) > t.hw + 0.5, 'line on the road at lot ' + k); }
      assert.ok(toEdge(O, fx, fz) < 0.7, 'lot ' + k + ' line ' + q + ' does not start at the far outline');
      assert.ok(Math.min(off(fx, fz), 1e8) >= Math.min(off(nx, nz), 1e8) - 1e-6, 'lot ' + k + ' line ' + q + ' runs away from the road');
      if (q) { const [px, pz] = m.lines[q - 1], d = Math.hypot(fx - px, fz - pz); assert.ok(d > 2.3 && d < 6 || d > 7, 'lot ' + k + ' lines ' + d.toFixed(2) + ' m apart'); }
    });
    for (const c of m.cars) {
      for (const [x, z] of c.corners) { assert.ok(inPoly(O, x, z), 'car outside lot ' + k); assert.ok(off(x, z) > t.hw + 2.5, 'car by the road at lot ' + k); }
      // (no stall line runs under the car: none of its points inside the car's rectangle)
      const [A, B, , D] = c.corners, ux = B[0] - A[0], uz = B[1] - A[1], vx = D[0] - A[0], vz = D[1] - A[1], uu = ux * ux + uz * uz, vv = vx * vx + vz * vz;
      for (const [fx, fz, nx, nz] of m.lines) for (let f = 0; f <= 1; f += 0.05) { const px = fx + (nx - fx) * f - A[0], pz = fz + (nz - fz) * f - A[1], a = (px * ux + pz * uz) / uu, b = (px * vx + pz * vz) / vv; assert.ok(!(a > 0 && a < 1 && b > 0 && b < 1), 'car on a stall line at lot ' + k); }
    }
    lines += m.lines.length; cars += m.cars.length;
  });
  assert.ok(marks[0].lines.length >= 20 && marks[10].lines.length >= 8, 'lots 0 and 10 marked: ' + marks[0].lines.length + ', ' + marks[10].lines.length);
  assert.ok(cars >= 8 && cars <= lines, 'parked cars ' + cars);
}
// lakes: their nodes are marked wet in the rings (cells with four wet corners are left out of the mesh), the 20 m ring is drawn
// under the corridor tiles; the decoded world is let go on release
{
  const R0 = RW.rings[0]; let wet = 0, under = 0; for (let k = 0; k < R0.wet.length; k++) { wet += R0.wet[k]; under += R0.under[k]; }
  assert.ok(wet > 1000 && under > 100, 'ring 0 wet ' + wet + ' under ' + under);
  assert.ok(RW.ring0At(t.px[2000], t.pz[2000]) < RW.natAt(t.px[2000], t.pz[2000]) - 1, '20 m ring under the tiles');
  AX.RealWorld.release(); assert.notStrictEqual(AX.RealWorld.of(t), RW, 'released');
}
console.log('realworld ok');
