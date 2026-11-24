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
// lakes: their nodes are marked wet in the rings (cells with four wet corners are left out of the mesh), the 20 m ring is drawn
// under the corridor tiles; the decoded world is let go on release
{
  const R0 = RW.rings[0]; let wet = 0, under = 0; for (let k = 0; k < R0.wet.length; k++) { wet += R0.wet[k]; under += R0.under[k]; }
  assert.ok(wet > 1000 && under > 100, 'ring 0 wet ' + wet + ' under ' + under);
  assert.ok(RW.ring0At(t.px[2000], t.pz[2000]) < RW.natAt(t.px[2000], t.pz[2000]) - 1, '20 m ring under the tiles');
  AX.RealWorld.release(); assert.notStrictEqual(AX.RealWorld.of(t), RW, 'released');
}
console.log('realworld ok');
