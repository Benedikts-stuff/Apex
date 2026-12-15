/**
 * @fileoverview Checks that Track reads a baked real road: heights, edges,
 * verge and the ground strip (Kesselberg and Oberjoch), and that the old
 * tracks keep their fingerprints.
 *
 * Run:
 *
 *     node tools/realroad/test/track.test.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
require(path.join(ROOT, 'js/core.js'));
require(path.join(ROOT, 'js/track.js'));
require(path.join(ROOT, 'js/replay.js'));
const AX = globalThis.AX;

// The old tracks must keep their fingerprints (recorded before real roads
// came in).
const OLD = {
  pass: '8b3621cc8c4b2f8c',
  waldring: '14945d405e08baf7',
  waldmoto: 'e953692262f189a2',
};
for (const id of Object.keys(OLD)) {
  assert.strictEqual(
      AX.trackPrint(new AX.Track(id)), OLD[id], 'trackPrint changed for ' + id);
}

// Per track: startIdx and the least the edge / shoulder coverage must show
// (counts of samples, from what each road really has).
const CHECKS = {
  kesselberg: {
    startIdx: 70,
    photoFire: 710,
    verge: 1000,
    bars: 100,
    inner: 500,
    ends: 50,
    bales: 11,
    walls: 200,
    rock: 1000,
    others: 4000,
    wallRuns: 4,
    nets: 3,
  },
  oberjoch: {
    startIdx: 70,
    photoFire: 4373,
    verge: 500,
    bars: 100,
    inner: 100,
    ends: 20,
    bales: 4,
    walls: 50,
    rock: 50,
    others: 2000,
    wallRuns: 2,
    nets: 0,
  },
};
function check(id, K) {
  const def = AX.TRACKS[id];
  const bakedLen = (def.pts.length - 1) * 2;

  // (c) Spy: the derived barrier pass must not run for a real road.
  let zonesOpenCalls = 0;
  const orig = AX.Track.prototype._zonesOpen;
  AX.Track.prototype._zonesOpen = function() {
    zonesOpenCalls++;
    return orig.apply(this, arguments);
  };
  const t = new AX.Track(id);
  AX.Track.prototype._zonesOpen = orig;
  assert.strictEqual(zonesOpenCalls, 0, '_zonesOpen ran for a real track');

  // (a) Builds, open, length within 1 % of the baked length.
  assert.ok(t.open);
  assert.ok(
      Math.abs(t.length - bakedLen) / bakedLen < 0.01,
      'length ' + t.length + ' vs ' + bakedLen);
  // Baked metres per Track metre.
  const k = bakedLen / t.length;
  assert.strictEqual(t.startIdx, K.startIdx);
  assert.strictEqual(t.finishIdx, t.n - 150);

  // (b) Heights follow the baked y.
  for (let q = 0; q < 20; q++) {
    const i = Math.round((t.n - 1) * q / 19);
    const f = Math.min(i * t.ds * k / 2, def.pts.length - 1);
    const a = Math.floor(f);
    const b = Math.min(a + 1, def.pts.length - 1);
    const y = def.pts[a][2] + (def.pts[b][2] - def.pts[a][2]) * (f - a);
    assert.ok(
        Math.abs(t.py[i] - y) < 0.05, 'py[' + i + '] ' + t.py[i] + ' vs ' + y);
  }
  assert.ok(t.gr && t.gr.length === t.n && t.gr.every(Number.isFinite));

  // (c) Edges become bar / barType / verge.
  const runs = [[], []];
  for (const e of def.edges) {
    runs[e[2]].push(e);
  }
  let checked = 0;
  let bars = 0;
  for (let i = 0; i < t.n; i++) {
    for (let sd = 0; sd < 2; sd++) {
      const sb = i * t.ds * k;
      const e = runs[sd].find((r) => sb >= r[0] && sb < r[1]) ||
          (sb >= runs[sd][runs[sd].length - 1][1] ?
               runs[sd][runs[sd].length - 1] :
               null);
      assert.ok(e, 'no edge at ' + sb);
      if (runs[sd].some(
              (r) =>
                  Math.abs(sb - r[0]) < 1e-3 || Math.abs(sb - r[1]) < 1e-3)) {
        continue;
      }
      assert.strictEqual(t.barType[sd][i], e[3]);
      assert.strictEqual(t.bar[sd][i], Math.fround(e[4]));
      assert.strictEqual(t.vergeSurf[sd][i], e[6]);
      assert.strictEqual(t.verge[sd][i], e[3] === 6 ? Math.fround(e[4]) : 0);
      assert.strictEqual(t.kerb[sd][i], 0);
      if (e[3] === 6) {
        checked++;
      } else {
        bars++;
      }
    }
  }
  assert.ok(
      checked > K.verge && bars > K.bars,
      'edge coverage ' + checked + '/' + bars);

  // surfaceAt: road inside hw, the verge's surface outside.
  assert.strictEqual(t.surfaceAt(Math.round(t.n * 0.17), 0), AX.SURF.ROAD);
  {
    const i = Math.round(t.n * 0.17);
    const e = runs[1].find((r) => i * t.ds * k >= r[0] && i * t.ds * k < r[1]);
    assert.strictEqual(t.surfaceAt(i, t.hw + 1), e[6]);
  }

  // (d) Ground height. The strip the wheels ride is the baked one with the
  // uphill bank laid back (its own checks below).
  const S = def.strip;
  const raw = Buffer.from(S.y, 'base64');
  const cols = Math.round(2 * S.w / S.step) + 1;
  const baked = (r, c) => raw.readInt16LE((r * cols + c) * 2) / 100;
  const cell = (r, c) => t.strip.lay[r * cols + c] / 100;
  // The uphill bank laid back (track.js _layBack):
  // - only ever lower than the baked strip;
  // - the baked strip itself on the rows of a wall, rock face or house,
  //   wherever no lay-back reaches (layEnd), and past the strip's edge less
  //   2 m;
  // - where it is laid back it rises no steeper than the steepest slope
  //   allowed (LAY.max) from column to column;
  // - it reaches the banks it is for.
  {
    const L = AX.Track.LAY;
    const rows = t.strip.rows;
    const c0 = Math.round(S.w / S.step);
    const rowI = (r) => Math.min(t.n - 1, Math.round(r * S.ds / (t.ds * k)));
    assert.strictEqual(t.strip.v.length, t.strip.lay.length);
    let low = 0;
    let keep = 0;
    let deep = 0;
    for (let r = 0; r < rows; r++) {
      for (const sd of [0, 1]) {
        const ty = t.barType[sd][rowI(r)];
        const at = (q) => (sd ? c0 + q : c0 - q);
        for (let q = 0; q <= c0; q++) {
          const b = baked(r, at(q));
          const l = cell(r, at(q));
          const dq = q * S.step;
          assert.ok(
              l <= b + 1e-6,
              'laid back above the DEM at row ' + r + ' side ' + sd +
                  ' column ' + q);
          if (ty === 2 || ty === 3 || ty === 5) {
            assert.strictEqual(
                l, b,
                'lay-back on a kept row at row ' + r + ' ' + sd + ' ' + q);
            keep++;
          }
          // Past the strip's edge less 2 m it meets the DEM, to 5 mm.
          if (dq > S.w - 2 + 1e-6) {
            assert.ok(
                b - l <= 0.0051,
                'lay-back past the strip edge less 2 m at row ' + r + ' ' + sd +
                    ' ' + q);
          }
          if (b - l > 0.02) {
            low++;
            if (b - l > 1) deep++;
          }
          if (q > 0 && dq > t.hw + 1 && b - l > 0.02) {
            assert.ok(
                l - cell(r, at(q - 1)) <= L.max * S.step + 0.01,
                'laid back steeper than LAY.max at row ' + r + ' ' + sd + ' ' +
                    q);
          }
        }
      }
    }
    for (let i = 0; i < t.n; i++) {
      for (const sd of [0, 1]) {
        for (let d = t.layEnd[sd][i] + 0.5; d < S.w; d += 1) {
          const rr = i * t.ds * k / S.ds;
          const r0 = Math.floor(rr);
          const r1 = Math.min(r0 + 1, rows - 1);
          const cc = c0 + (sd ? 1 : -1) * d / S.step;
          const ca = Math.floor(cc);
          const cb = Math.min(ca + 1, cols - 1);
          for (const r of [r0, r1]) {
            for (const c of [ca, cb]) {
              assert.ok(
                  baked(r, c) - cell(r, c) <= 0.0201,
                  'lowered past layEnd at ' + i + ' ' + sd + ' ' + d);
            }
          }
        }
      }
    }
    assert.ok(
        low > 1000 && deep > 100 && keep > 1000,
        'laid back: ' + low + ' cells, ' + deep + ' by over a metre; kept ' +
            keep);
    // Across every seam to another leg of the road (a hairpin's inside: out
    // along a cross-section, the first point whose nearest sample is more
    // than 8 away) the ground the wheels ride steps no more than it did on
    // the baked strip, to 10 cm: the lay-back meets the DEM before the seam,
    // and nothing past it is lowered.
    let seams = 0;
    let worse = 0;
    let worst = 0;
    for (let i = 0; i < t.n; i++) {
      for (const sd of [0, 1]) {
        const sg = sd ? 1 : -1;
        for (let d = t.hw; d <= S.w + 2; d += 0.1) {
          const x = t.px[i] + t.nx[i] * sg * d;
          const z = t.pz[i] + t.nz[i] * sg * d;
          if (Math.abs(t.nearest(x, z, -1) - i) <= 8) continue;
          const xa = t.px[i] + t.nx[i] * sg * (d - 0.1);
          const za = t.pz[i] + t.nz[i] * sg * (d - 0.1);
          const step = () => Math.abs(t.roadY(x, z, -1) - t.roadY(xa, za, -1));
          const sl = step();
          const lay = t.strip.lay;
          t.strip.lay = null;
          const sv = step();
          t.strip.lay = lay;
          seams++;
          if (sl - sv > 0.1) worse++;
          worst = Math.max(worst, sl - sv);
          break;
        }
      }
    }
    assert.ok(
        seams > (id === 'oberjoch' ? 1000 : 50) && worse === 0,
        'seams to another leg: ' + seams + ', ' + worse +
            ' stepping more than 10 cm more than on the baked strip (worst ' +
            worst.toFixed(2) + ' m)');
  }
  for (const i
           of [10, 400, Math.round(t.n * 0.34), Math.round(t.n * 0.5),
               t.n - 20]) {
    assert.ok(Math.abs(t.groundAt(i, 0) - t.heightAt(i, 0)) < 0.01);
    const rr = i * t.ds * k / S.ds;
    const r0 = Math.floor(rr);
    const r1 = Math.min(r0 + 1, def.pts.length - 1);
    const fr = rr - r0;
    for (const d of [t.hw + 5, -(t.hw + 5)]) {
      const cc = (d + S.w) / S.step;
      const c0 = Math.floor(cc);
      const fc = cc - c0;
      const v = (cell(r0, c0) * (1 - fc) + cell(r0, c0 + 1) * fc) * (1 - fr) +
          (cell(r1, c0) * (1 - fc) + cell(r1, c0 + 1) * fc) * fr;
      assert.ok(
          Math.abs(t.groundAt(i, d) - (t.py[i] + v)) < 0.02,
          'groundAt ' + i + ' ' + d);
    }
  }
  // terrainH near the road is groundAt-based, far away stays finite (nearest
  // strip edge).
  {
    const i = Math.round(t.n * 0.27);
    const x = t.px[i] + t.nx[i] * 9;
    const z = t.pz[i] + t.nz[i] * 9;
    assert.ok(
        Math.abs(
            t.terrainH(x, z) -
            t.groundAt(
                t.nearest(x, z, -1), t.lateral(t.nearest(x, z, -1), x, z))) <
        0.01);
    assert.ok(Number.isFinite(t.terrainH(t.px[i] + 3000, t.pz[i] - 3000)));
  }

  // photo: metres along Track's own samples.
  const t2 = new AX.Track(id);
  assert.ok(Math.abs(t2.def.photo.fire - def.photo.fire / k) < 1e-6);
  assert.strictEqual(
      AX.TRACKS[id].photo.fire, K.photoFire,
      'the def itself must not be rewritten');

  // The old hook trk.groundY(x, z) must not exist on plain tracks (models.js
  // standY tests for it).
  for (const id of ['pass', 'waldring']) {
    assert.strictEqual(typeof new AX.Track(id).groundY, 'undefined', id);
  }
  assert.strictEqual(typeof t.groundY, 'undefined');

  // Shoulder: no step at the asphalt edge, the strip itself from hw + 1.5 on.
  for (let q = 0; q < 50; q++) {
    const i = Math.round((t.n - 1) * q / 49);
    for (const sg of [-1, 1]) {
      assert.ok(
          Math.abs(t.groundAt(i, sg * (t.hw + 0.01)) - t.heightAt(i, 0)) < 0.02,
          'step at ' + i);
    }
  }
  const stripAt = (i, d) => {
    const rr = i * t.ds * k / S.ds;
    const r0 = Math.floor(rr);
    const fr = rr - r0;
    const cc = (d + S.w) / S.step;
    const c0 = Math.floor(cc);
    const fc = cc - c0;
    return (cell(r0, c0) * (1 - fc) + cell(r0, c0 + 1) * fc) * (1 - fr) +
        (cell(r0 + 1, c0) * (1 - fc) + cell(r0 + 1, c0 + 1) * fc) * fr;
  };
  // A meadow verge past 40 % of the road.
  {
    let i = Math.round(t.n * 0.4);
    while (t.barType[0][i] !== 6) {
      i++;
    }
    const d = -(t.hw + 2);
    assert.ok(Math.abs(t.groundAt(i, d) - (t.py[i] + stripAt(i, d))) < 0.02);
  }

  // A flat shoulder in front of a barrier, on the samples of its run only:
  // the road's height out to the barrier and its depth, the strip's own
  // ground 1.5 m behind that, no jump anywhere across, easing in over the
  // first and last 2 samples of a run (weights 1/3, 2/3). Depth per type:
  // - rail (0): bar + 0.2;
  // - bales (1): bar + 0.6;
  // - walls (2): bar + 0.5, their body. A valley wall stands on the road's
  //   level like a rail, the ground falling away behind it; a retaining
  //   wall's foot is the road's ditch, not the cut it holds;
  // - rock faces (3): bar + 0.6, the foot of the face: no grass bank of the
  //   DEM's smeared cliff in front of the rock.
  // Every other sample-side keeps the ground from before the flat shoulders
  // exactly (g0: that groundAt, copied here); the barrier line (bar) itself
  // is untouched.
  {
    const sm = (a, b, x) => {
      const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    // The ground before the flat shoulders, on the laid-back strip.
    const g0 = (i, d) => {
      const Sx = t.strip;
      const y = t.py[i];
      if (Math.abs(d) <= t.hw) return y;
      const rr = Math.min(Math.max(i * t.ds * t.bk / Sx.ds, 0), Sx.rows - 1);
      const r0 = Math.floor(rr);
      const r1 = Math.min(r0 + 1, Sx.rows - 1);
      const fr = rr - r0;
      const cc = Math.min(Math.max((d + Sx.w) / Sx.step, 0), Sx.cols - 1);
      const c0 = Math.floor(cc);
      const c1 = Math.min(c0 + 1, Sx.cols - 1);
      const fc = cc - c0;
      const v = Sx.lay;
      const a = v[r0 * Sx.cols + c0] * (1 - fc) + v[r0 * Sx.cols + c1] * fc;
      const b = v[r1 * Sx.cols + c0] * (1 - fc) + v[r1 * Sx.cols + c1] * fc;
      return y +
          (a * (1 - fr) + b * fr) / 100 * sm(t.hw, t.hw + 1.5, Math.abs(d));
    };
    const flat = (sd, i) => i >= 0 && i < t.n && t.barType[sd][i] <= 3;
    let others = 0;
    let inner = 0;
    let ends = 0;
    let bales = 0;
    let walls = 0;
    let rock = 0;
    for (let i = 0; i < t.n; i++) {
      for (const sd of [0, 1]) {
        const sg = sd ? 1 : -1;
        // Not a rail, bales, wall or rock face: the old ground, to the bit.
        if (!flat(sd, i)) {
          for (let d = t.hw; d <= 20; d += 0.25) {
            assert.strictEqual(
                t.groundAt(i, sg * d), g0(i, sg * d),
                'ground changed off the runs at ' + i + ' ' + sd + ' ' + d);
          }
          others++;
          continue;
        }
        // Samples of the run before and after it.
        let k0 = 0;
        let k1 = 0;
        while (flat(sd, i - k0 - 1)) {
          k0++;
        }
        while (flat(sd, i + k1 + 1)) {
          k1++;
        }
        // Behind a retaining wall's face, past its and its neighbours' barrier
        // lines, the flat shoulder holds whole to its first and last sample.
        const T = t.barType[sd][i];
        const w = Math.min(1, (k0 + 1) / 3, (k1 + 1) / 3);
        const B = t.bar[sd][i] + [0.2, 0.6, 0.5, 0.6][T];
        const hold = T === 2 && t.wallHold[sd][i];
        for (let d = t.hw; d <= B; d += 0.1) {
          const Bn = Math.max(
              t.bar[sd][Math.max(0, i - 1)], t.bar[sd][i],
              t.bar[sd][Math.min(t.n - 1, i + 1)]);
          const wd = hold ? w + (1 - w) * sm(Bn, Bn + 0.3, d) : w;
          const want = t.py[i] + (g0(i, sg * d) - t.py[i]) * (1 - wd);
          assert.ok(
              Math.abs(t.groundAt(i, sg * d) - want) < 1e-4,
              'shoulder at ' + i + ' ' + sd + ' ' + d.toFixed(1) + ' (w ' +
                  w.toFixed(2) + ')');
        }
        for (const d of [B + 1.5, B + 3, t.hw + 9]) {
          assert.ok(
              Math.abs(t.groundAt(i, sg * d) - (t.py[i] + stripAt(i, sg * d))) <
                  0.02,
              'strip behind the barrier ' + i);
        }
        let prev = t.groundAt(i, sg * t.hw);
        for (let d = t.hw; d <= t.hw + 6; d += 0.002) {
          const g = t.groundAt(i, sg * d);
          assert.ok(
              Math.abs(g - prev) < 0.06, 'jump at ' + i + ' ' + d.toFixed(2));
          prev = g;
        }
        if (w < 1) {
          ends++;
        } else {
          inner++;
        }
        if (T === 1) bales++;
        if (T === 2) walls++;
        if (T === 3) rock++;
      }
    }
    assert.ok(
        inner > K.inner && ends > K.ends && bales >= K.bales &&
            walls > K.walls && rock > K.rock && others > K.others,
        'flat shoulders checked ' + inner + ' inside, ' + ends +
            ' at run ends, ' + bales + ' bales, ' + walls + ' walls, ' + rock +
            ' rock, ' + others + ' others');
  }

  // A wall's height and kind come from its baked run [.., h, hold] (the
  // survey: a valley wall, a retaining wall); its top is the mean of the
  // baked heights over the 5 samples round it, of its own kind.
  {
    let n = 0;
    const runOf = (s, i) => def.edges.find(
        (e) => e[2] === s && e[3] === 2 && i * t.ds * k >= e[0] &&
            i * t.ds * k < e[1]);
    for (const e of def.edges) {
      if (e[3] !== 2) continue;
      assert.strictEqual(e.length, 9, 'a wall run carries its height and kind');
      const i = Math.round(((e[0] + e[1]) / 2) / (t.ds * k));
      const s = e[2];
      let a = 0;
      let m = 0;
      for (let j = i - 2; j <= i + 2; j++) {
        const r = t.barType[s][j] === 2 && t.wallHold[s][j] === e[8] ?
            runOf(s, j) :
            null;
        if (r) {
          a += r[7];
          m++;
        }
      }
      assert.strictEqual(t.barType[s][i], 2);
      assert.ok(
          Math.abs(t.wallH[s][i] - a / m) < 1e-5,
          'wall height at ' + i + ': ' + t.wallH[s][i] + ' want ' + a / m);
      assert.strictEqual(t.wallHold[s][i], e[8]);
      n++;
    }
    assert.ok(n >= K.wallRuns, 'walls in the baked file: ' + n);
  }
  // A rock run carries whether rockfall netting hangs over the face
  // ([.., net]).
  {
    let nets = 0;
    for (const e of def.edges) {
      if (e[3] !== 3) continue;
      assert.strictEqual(e.length, 8, 'a rock run carries its netting flag');
      const i = Math.round(((e[0] + e[1]) / 2) / (t.ds * k));
      assert.strictEqual(t.rockNet[e[2]][i], e[7], 'rock netting at ' + i);
      nets += e[7];
    }
    assert.ok(nets >= K.nets, 'netted rock runs: ' + nets);
  }

  // (e) The print sees an edge change.
  const p0 = AX.trackPrint(t);
  const e0 = def.edges[5];
  const keep = e0[4];
  e0[4] += 0.5;
  const p1 = AX.trackPrint(new AX.Track(id));
  e0[4] = keep;
  assert.notStrictEqual(p0, p1, 'trackPrint ignores edges');
  assert.strictEqual(AX.trackPrint(new AX.Track(id)), p0);
  // ... and one strip value or one verge-surface value.
  {
    const t2 = new AX.Track(id);
    const j = (t2.strip.v.length >> 1) | 1;
    const kv = t2.strip.v[j];
    t2.strip.v[j] = kv + 7;
    assert.notStrictEqual(
        AX.trackPrint(t2), p0, 'trackPrint ignores the strip');
    t2.strip.v[j] = kv;
    assert.strictEqual(AX.trackPrint(t2), p0);
    // ... and the laid-back strip the wheels ride (a change to Track.LAY moves
    // it).
    {
      let q = 0;
      while (t2.strip.lay[q] === t2.strip.v[q]) {
        q++;
      }
      const kl = t2.strip.lay[q];
      t2.strip.lay[q] = kl - 7;
      assert.notStrictEqual(
          AX.trackPrint(t2), p0, 'trackPrint ignores the lay-back');
      t2.strip.lay[q] = kl;
      assert.strictEqual(AX.trackPrint(t2), p0);
    }
    const i2 = 2 * (t2.n >> 2);
    const ks = t2.vergeSurf[0][i2];
    t2.vergeSurf[0][i2] = (ks + 1) & 7;
    assert.notStrictEqual(
        AX.trackPrint(t2), p0, 'trackPrint ignores vergeSurf');
    t2.vergeSurf[0][i2] = ks;
    assert.strictEqual(AX.trackPrint(t2), p0);
  }
}
require(path.join(ROOT, 'tracks/kesselberg.road.js'));
require(path.join(ROOT, 'tracks/oberjoch.road.js'));
for (const id of ['kesselberg', 'oberjoch']) {
  check(id, CHECKS[id]);
  console.log('track.test.js ' + id + ' ok');
}

// grid_on_straight: the ten grid slots stand on the start straight (yaw
// within 15 degrees of the start's, angles wrapped).
{
  const t = new AX.Track('oberjoch');
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const off = [];
  for (let n = 0; n < 10; n++) {
    off.push(wrap(t.gridSlot(n)[2] - t.yaw[t.startIdx]) * 180 / Math.PI);
  }
  console.log(
      'oberjoch grid yaw off the start (deg): ' +
      off.map((d) => d.toFixed(2)).join(' '));
  off.forEach(
      (d, n) => assert.ok(
          Math.abs(d) < 15,
          'grid slot ' + n + ' stands ' + d.toFixed(1) +
              ' deg off the start yaw'));
}
for (const id of Object.keys(OLD)) {
  assert.strictEqual(AX.trackPrint(new AX.Track(id)), OLD[id]);
}
console.log('track.test.js ok');
