/**
 * @fileoverview Tests js/realworld.js without a browser: the baked worlds
 * (Kesselberg, Oberjoch) decode, the corridor ground agrees with the physics
 * next to the road, and the 2 m grid never stands above the verge drape. Also
 * the real altitude, the car parks' stall lines and the lakes.
 *
 *     node tools/realroad/test/realworld.test.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const R = path.join(__dirname, '..', '..', '..');
global.window = global;
require(path.join(R, 'js/core.js'));
require(path.join(R, 'js/track.js'));
for (const id of ['kesselberg', 'oberjoch']) {
  require(path.join(R, 'tracks/' + id + '.road.js'));
  require(path.join(R, 'tracks/' + id + '.world.js'));
}
require(path.join(R, 'js/realworld.js'));
// What is true of one road only:
// - lakes: the lakes' water levels, or false;
// - PARKS / PLAIN: the lots with stall lines / the plain lay-bys, by lot
//   number; minLines: the fewest stall lines a car park has; big: [lot, at
//   least that many lines];
// - gap: the widest spacing of the stall lines' starts along a far outline
//   that runs oblique to them;
// - wet: the fewest wet nodes in ring 0;
// - vscale: the world's height scale;
// - peak: [x, z, real height in m] of a peak in the far rings (the
//   Karwendel's Birkkarspitze 2749 m, the Gaishorn 2247 m).
const K = {
  kesselberg: {
    lakes: [-28.79, 233.98],
    PARKS: [0, 2, 3, 10],
    PLAIN: [1, 4, 5, 6, 9],
    minLines: 8,
    gap: 4,
    big: [[0, 20], [10, 15]],
    wet: 1000,
    vscale: 1.3,
    peak: [6240, 24960, 2749],
  },
  // The Oberjoch's lots were renumbered after three were left out
  // (grade.clashes): the lot past the finish 90 m off, the one inside the
  // 16 m bend at s 240, the small one on the hillside by hairpin 3198.
  oberjoch: {
    lakes: false,
    PARKS: [0, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    PLAIN: [1, 6],
    minLines: 4,
    gap: 6,
    big: [[0, 50], [10, 25]],
    wet: 300,
    vscale: 1.3,
    peak: [-480, 7260, 2247],
  },
};
// Runs every test on the road id, with K its road-only facts (above).
function check(id, K) {
  // I2: a sample up the road.
  const t = new AX.Track(id);
  const RW = AX.RealWorld.of(t);
  const I2 = 2000;
  let seed = 7;
  const r = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Tiles decode to their baked heights: a node of a tile is min + value / 100
  // (a tile up the road).
  {
    const Tg = RW.tileAt(t.px[I2], t.pz[I2]);
    const W = AX.TRACK_WORLD[id];
    const T0 = W.tiles.list.find((T) => T.x0 === Tg.x0 && T.z0 === Tg.z0);
    const b = Buffer.from(T0.h, 'base64');
    const k = 65 * 10 + 7;
    const want = T0.min + b.readUInt16LE(k * 2) / 100;
    assert.ok(
        Math.abs(RW.natAt(T0.x0 + 7 * 2, T0.z0 + 10 * 2) - want) < 1e-3,
        'tile node height');
  }
  // Every road point lies on a corridor tile; the baked ground under the road
  // is near the road's height (bridges aside: at most 3 % of samples more
  // than 3 m off).
  {
    let off = 0;
    let far = 0;
    for (let i = 0; i < t.n; i += 5) {
      if (!RW.inCorridor(t.px[i], t.pz[i])) off++;
      if (Math.abs(RW.natAt(t.px[i], t.pz[i]) - t.py[i]) > 3) far++;
    }
    assert.strictEqual(off, 0, 'road off the corridor');
    assert.ok(
        far < t.n / 5 * 0.03,
        'ground under the road far from it at ' + far + ' samples');
  }
  // Outside the corridor the far rings answer, and the lakes sit below their
  // water.
  {
    if (K.lakes) {
      assert.ok(
          !RW.inCorridor(-1201, -1236) &&
              RW.natAt(-1201, -1236) <= K.lakes[0] - 1.4,
          'Kochelsee bed under its water');
      assert.ok(
          RW.natAt(-364, 5154) <= K.lakes[1] - 1.4,
          'Walchensee bed under its water');
    }
    assert.strictEqual(RW.cover(-20000, 0), 0);
    assert.ok(RW.COVER[RW.cover(t.px[I2], t.pz[I2])] !== undefined);
  }
  // The real altitude RW.alt takes the world's height scale out again:
  // real = ref + (alt0 + y - ref) / vscale. The start (y 0) is at alt0 within
  // a few cm of ref, and a real peak comes out at its real height (within
  // 120 m: the coarse ring smooths it a little).
  {
    const W = AX.TRACK_WORLD[id];
    const real = (y) => RW.alt[0] + RW.alt[1] * y;
    assert.strictEqual(W.vscale, K.vscale);
    assert.ok(Math.abs(W.ref - W.alt0) < 0.1, 'ref near alt0');
    assert.ok(
        Math.abs(real(0) - W.alt0) < 0.1 &&
            Math.abs(real(100) - real(0) - 100 / K.vscale) < 1e-9,
        'real altitude by the scale');
    const [x, z, h] = K.peak;
    assert.ok(
        Math.abs(real(RW.natAt(x, z)) - h) < 120,
        'peak at ' + Math.round(real(RW.natAt(x, z))) + ' m, real ' + h + ' m');
  }
  // The fine ground: surf() (the drape as drawn) is the physics' ground on the
  // rideable verge within 5 cm. The grid's drawn triangles lie under the drape
  // everywhere within it: 2 cm under it, not above it in its last exact metre.
  // Triangles wholly under the drape are not drawn at all.
  {
    const FG = RW.fineGround(t, null, null);
    // The grid's drawn height at x, z; -Infinity where it is not drawn.
    const gridY = (x, z) => {
      const T = RW.tileAt(x, z);
      const N = RW.NN;
      const fx = (x - T.x0) / 2;
      const fz = (z - T.z0) / 2;
      const ix = Math.min(N - 2, Math.floor(fx));
      const iz = Math.min(N - 2, Math.floor(fz));
      const u = fx - ix;
      const v = fz - iz;
      const a = iz * N + ix;
      const bb = a + N;
      const c = bb + 1;
      const d = a + 1;
      const G = T.GH;
      const C = T.CV;
      if (u + v <= 1 ? C[a] && C[bb] && C[d] : C[bb] && C[c] && C[d]) {
        return -Infinity;
      }
      return u + v <= 1 ?
          G[a] + (G[d] - G[a]) * u + (G[bb] - G[a]) * v :
          G[c] + (G[bb] - G[c]) * (1 - u) + (G[d] - G[c]) * (1 - v);
    };
    let worst = 0;
    let poke = 0;
    let n = 0;
    for (let k = 0; k < 20000; k++) {
      // The drape is the physics' ground out to half a metre short of the
      // nearer of its two rows' reaches (on the rideable verge it ends at the
      // barrier and the reach is a metre past it).
      const i = t.startIdx + Math.floor(r() * (t.finishIdx - t.startIdx));
      const s = r() < 0.5 ? 0 : 1;
      const sg = s ? 1 : -1;
      const Ei = Math.min(FG.E[s][i], FG.E[s][i + 1]);
      const d = r() * (Ei - 0.5);
      const x = t.px[i] + t.nx[i] * sg * d;
      const z = t.pz[i] + t.nz[i] * sg * d;
      if (Math.abs(t.nearest(x, z, -1) - i) > 6) continue;
      n++;
      // The whole rideable verge, past the strip's edge too where a verge
      // reaches it.
      const want = t.roadY(x, z, i);
      const Wd = t.strip.w;
      const vEnd =
          Math.max(t.bar[s][Math.max(0, i - 1)], t.bar[s][i], t.bar[s][i + 1]);
      if (d <= t.bar[s][i]) {
        worst = Math.max(worst, Math.abs(FG.surf(x, z).y - want));
      }
      // Past the strip's edge and the verge the drape runs from the physics'
      // ground onto the grid: there the grid must lie under the drape as
      // drawn, to a centimetre. The drape bends from the physics' level value
      // down or up onto the grid there, metres at times, and between its
      // 25 cm columns the grid's creases stand a few millimetres over its
      // chords; its polygon offset draws it over that.
      const past = d > Math.max(Wd, vEnd);
      const top = past ? RW.drapeAt(x, z, i) + 0.01 : want;
      // (It keeps 5 mm more: its test points lie 25 cm apart.)
      if (d > t.hw && gridY(x, z) > top - (d > Ei - 1 || past ? 0 : 0.02)) {
        poke++;
      }
    }
    assert.ok(n > 15000);
    assert.ok(worst < 0.05, 'surf on the rideable verge off by ' + worst);
    assert.strictEqual(poke, 0, 'grid above the drape at ' + poke + ' points');
  }
  // Parking lots read as car parks, not as a second lane: every asphalt car
  // park has white stall lines, on the side away from the road (each runs
  // from just inside the far outline in toward the road), inside its outline,
  // off the road and its shoulder, 2.5-4 m apart. Lay-bys (1, 5, 6, 9: their
  // near edge the asphalt's edge) stay plain, since short marks there read as
  // the dashes of a lane; so does lot 4 (4.8 m deep in the forest, no room for
  // a stall). No parked cars: they stood in the rideable verge and could be
  // ridden through.
  {
    const inPoly = (P, x, z) => {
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
    const toEdge = (P, x, z) => {
      let e = 1e9;
      for (let q = 0, w = P.length - 1; q < P.length; w = q++) {
        const ax = P[w][0];
        const az = P[w][1];
        const dx = P[q][0] - ax;
        const dz = P[q][1] - az;
        const L2 = dx * dx + dz * dz || 1;
        const u =
            Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        e = Math.min(e, Math.hypot(ax + dx * u - x, az + dz * u - z));
      }
      return e;
    };
    // Distance to the nearest road sample (lots also stand far from the road,
    // in the corridor).
    const off = (x, z) => {
      const j = t.nearest(x, z, -1);
      return Math.hypot(x - t.px[j], z - t.pz[j]);
    };
    const marks = RW.lotMarks(t);
    const bays = RW.parkingOutlines(t);
    const PARKS = K.PARKS;
    const PLAIN = K.PLAIN;
    assert.strictEqual(marks.length, bays.length);
    marks.forEach((m, k) => {
      const O = bays[k].O;
      assert.deepStrictEqual(
          Object.keys(m), ['lines'],
          'lot ' + k + ': only stall lines, no cars');
      if (bays[k].surf !== 'asphalt' || PLAIN.includes(k)) {
        assert.strictEqual(m.lines.length, 0, 'marks on lot ' + k);
        return;
      }
      assert.ok(
          PARKS.includes(k) && m.lines.length >= K.minLines,
          'car park ' + k + ' has ' + m.lines.length + ' stall lines');
      m.lines.forEach(([fx, fz, nx, nz], q) => {
        for (const f of [0, 0.5, 1]) {
          const x = fx + (nx - fx) * f;
          const z = fz + (nz - fz) * f;
          assert.ok(inPoly(O, x, z), 'line outside lot ' + k);
          assert.ok(off(x, z) > t.hw + 0.5, 'line on the road at lot ' + k);
        }
        assert.ok(
            toEdge(O, fx, fz) < 0.7,
            'lot ' + k + ' line ' + q + ' does not start at the far outline');
        // A lot far out in the corridor has no "toward the road".
        assert.ok(
            off(fx, fz) > 40 || off(fx, fz) >= off(nx, nz) - 1e-6,
            'lot ' + k + ' line ' + q + ' runs away from the road');
        if (q) {
          const [px, pz] = m.lines[q - 1];
          const d = Math.hypot(fx - px, fz - pz);
          assert.ok(
              d > 2.3 && d < K.gap || d > 7,
              'lot ' + k + ' lines ' + d.toFixed(2) + ' m apart');
        }
      });
    });
    for (const [k, n] of K.big) {
      assert.ok(
          marks[k].lines.length >= n,
          'lot ' + k + ' marked: ' + marks[k].lines.length);
    }
  }
  // Lakes: their nodes are marked wet in the rings (cells with four wet
  // corners are left out of the mesh); the 20 m ring is drawn under the
  // corridor tiles; the decoded world is let go on release.
  {
    const R0 = RW.rings[0];
    let wet = 0;
    let under = 0;
    for (let k = 0; k < R0.wet.length; k++) {
      wet += R0.wet[k];
      under += R0.under[k];
    }
    assert.ok(
        wet > K.wet && under > 100, 'ring 0 wet ' + wet + ' under ' + under);
    assert.ok(
        RW.ring0At(t.px[I2], t.pz[I2]) < RW.natAt(t.px[I2], t.pz[I2]) - 1,
        '20 m ring under the tiles');
    AX.RealWorld.release();
    assert.notStrictEqual(AX.RealWorld.of(t), RW, 'released');
  }
}
for (const id of ['kesselberg', 'oberjoch']) {
  check(id, K[id]);
  console.log('realworld ' + id + ' ok');
}
console.log('realworld ok');
