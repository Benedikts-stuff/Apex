/**
 * @fileoverview Tests for the def-gated kerbs, apron, cut zones and the jump
 * on a closed lap (js/track.js).
 *
 *     node tools/circuit/zones.test.js
 *
 * ztest is a test-only circuit, registered here and nowhere else: a closed
 * loop of some 1.4 km with a 60 m and a 120 m corner, a chicane (the cut span)
 * and a tabletop on the straight after the 60 m corner, with kerbs.in/.out
 * and a 5 m apron.
 */
'use strict';
const assert = require('assert');
const {AX, closeLap, turtleOf} = require('./lib.js');
const {kerbRole} = require('./check.js');

// The lap (clockwise, from the line heading east); the west straight (10)
// and the north straight (12) are solved so the lap closes.
const SEGS = [
  ['S', 300],
  ['T', 90, 60],
  ['S', 150],
  ['T', 90, 120],
  ['S', 80],
  // The chicane (5-9).
  ['T', -60, 30],
  ['S', 10],
  ['T', 120, 30],
  ['S', 10],
  ['T', -60, 30],
  ['S', 200],
  ['T', 90, 80],
  ['S', 200],
  ['T', 90, 50],
  ['S', 40],
];
const segLen = (s) =>
    (s[0] === 'S' ? s[1] : Math.abs(s[1]) * Math.PI / 180 * s[2]);
// Turtle distance to the start of piece k [m].
const at = (segs, k) => segs.slice(0, k).reduce((a, s) => a + segLen(s), 0);

/**
 * Builds the ztest track def.
 * @param {boolean} full False leaves out every new field (kerbs, apron, cut,
 *     jump).
 * @return {!Object} The def, for AX.TRACKS.ztest.
 */
function ztestDef(full) {
  const segs = closeLap(0, 0, 0, SEGS, 10, 12);
  const L = at(segs, segs.length);
  const j0 = at(segs, 2) + 60;
  const def = {
    id: 'ztest',
    name: 'ZTEST',
    sub: {de: 'Test', en: 'Test'},
    width: 12,
    seed: 7,
    // Flat at 2 m round the tabletop (four equal keyframes: the curve between
    // the middle two is flat).
    elev: [
      [0, 0],
      [200, 1],
      [j0 - 80, 2],
      [j0 - 20, 2],
      [j0 + 50, 2],
      [j0 + 110, 2],
      [800, 4],
      [1100, 2],
    ],
    elevLen: L,
    build: () => turtleOf(0, 0, 0, segs).slice(0, -1),
  };
  if (full) {
    def.kerbs = {in : [2.0, 3.0], out: [1.5, 2.4]};
    def.apron = 5;
    def.cut = [[at(segs, 5) - 10, at(segs, 10) + 10]];
    def.jump = [j0, 7, 7, 9, 0.85];
  }
  return def;
}
module.exports = {ztestDef};

// BARE below: the hashes of the bare ztest (no new fields) built by the code
// before the zones (commit a4ba932). Made by a scratch script that loads
// lib.js, then that commit's js/track.js over it, registers ztestDef(false)
// and prints bareHashes(new AX.Track('ztest')).
const crypto = require('crypto');
const hashArr = (a) => crypto.createHash('sha1')
                           .update(Buffer.from(Float64Array.from(a).buffer))
                           .digest('hex')
                           .slice(0, 16);
/**
 * Short hashes of the track arrays the new fields must not change.
 * @param {!Object} t An AX.Track.
 * @return {!Object<string, string>} Hash per array (per side for the
 *     per-side arrays: kerb0, kerb1, ...).
 */
function bareHashes(t) {
  const o = {py: hashArr(t.py), ld: hashArr(t.ld)};
  for (const k of ['kerb', 'kerbWd', 'bar', 'g0', 'g1', 'barType']) {
    for (let s = 0; s < 2; s++) {
      o[k + s] = hashArr(t[k][s]);
    }
  }
  return o;
}
module.exports.bareHashes = bareHashes;
const BARE = {
  py: '322175cd6cdc060b',
  ld: '31a964f44fbfc32e',
  kerb0: '0af1e87dc7d066ee',
  kerb1: '47d9dc573fa31a14',
  kerbWd0: 'ffd025f945999e53',
  kerbWd1: 'cdd3101663583906',
  bar0: 'd74bcfd5af060735',
  bar1: '6106dcfc05d55a3c',
  g00: '4ff2e85202f23980',
  g01: '53c92d26a4bca9dd',
  g10: '5fe3d17b062b5991',
  g11: '4ff9f9498c28ac02',
  barType0: 'cdf2ec555d7092cf',
  barType1: '9ad275ce906b930d',
};

if (require.main === module) {
  let fails = 0;
  const test = (name, f) => {
    try {
      f();
      console.log('ok   ' + name);
    } catch (e) {
      fails++;
      console.log('FAIL ' + name + ': ' + e.message);
    }
  };
  AX.TRACKS.ztest = ztestDef(true);
  const t = new AX.Track('ztest');
  const N = t.n;
  const ds = t.ds;
  const SURF = AX.SURF;
  const wrapI = (i) => ((i % N) + N) % N;
  console.log(
      'ztest: ' + (t.length / 1000).toFixed(3) + ' km, ' + N + ' samples');

  test('closes', () => {
    const P = t.def.pts;
    const e = turtleOf(0, 0, 0, closeLap(0, 0, 0, SEGS, 10, 12)).pop();
    assert(Math.hypot(e[0], e[1]) < 0.01, 'end ' + e);
    assert(Math.abs(t.length - 1400) < 150, 'length ' + t.length);
    assert(P.length > 100);
  });

  // Samples of an outside kerb with the full apron behind it (15 m clear of
  // the kerb's ends).
  const full = [];
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < N; i++) {
      if (!t.kerb[s][i] || kerbRole(t, s, i) !== -1) continue;
      let end = false;
      for (let o = -Math.ceil(15 / ds); o <= Math.ceil(15 / ds) && !end; o++) {
        if (!t.kerb[s][wrapI(i + o)]) end = true;
      }
      if (!end) full.push([s, i]);
    }
  }
  test('apron_surface', () => {
    assert(t.apronW, 'no track.apronW');
    assert(
        full.length > 20,
        'only ' + full.length + ' outside-kerb samples with a full apron');
    for (const [s, i] of full) {
      const sg = s ? 1 : -1;
      const e = t.kerbEdge(s, i);
      assert.strictEqual(
          t.surfaceAt(i, sg * (e + 1)), SURF.RUNOFF,
          'sample ' + i + ' side ' + s + ' at kerbEdge + 1');
      assert.notStrictEqual(
          t.surfaceAt(i, sg * (e + 5.5)), SURF.RUNOFF,
          'sample ' + i + ' side ' + s + ' at kerbEdge + 5.5');
    }
  });
  test('kerb_ranges', () => {
    let n = 0;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        if (!t.kerb[s][i]) continue;
        n++;
        const r = kerbRole(t, s, i);
        const w = t.kerbWd[s][i];
        if (r === 1) {
          assert(
              w >= 2.0 - 1e-3 && w <= 3.0 + 1e-3,
              'inside kerb ' + w + ' at ' + i + ' side ' + s);
        }
        if (r === -1) {
          assert(
              w >= 1.5 - 1e-3 && w <= 2.4 + 1e-3,
              'outside kerb ' + w + ' at ' + i + ' side ' + s);
        }
      }
    }
    assert(n > 50, 'only ' + n + ' kerb samples');
  });
  test('gravel_behind_apron', () => {
    assert(t.apronW, 'no track.apronW');
    let both = 0;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        const g0 = t.g0[s][i];
        if (!(g0 > 0)) continue;
        if (t.apronW[s][i] > 0) both++;
        assert(
            g0 >= t.kerbEdge(s, i) + t.apronW[s][i] - 1e-4,
            'gravel at ' + g0 + ' inside the apron (' +
                (t.kerbEdge(s, i) + t.apronW[s][i]) + ') at ' + i + ' side ' +
                s);
        assert(t.g1[s][i] > g0, 'gravel ends before it starts at ' + i);
      }
    }
    assert(
        both > 10,
        'gravel and apron meet on only ' + both +
            ' samples (the test would prove nothing)');
  });
  const [c0, c1] = t.def.cut[0];
  test('cut_inside_is_runoff', () => {
    assert(typeof t.cutAt === 'function', 'no track.cutAt');
    let n = 0;
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      const inSpan = s >= c0 && s <= c1;
      assert.strictEqual(t.cutAt(i), inSpan, 'cutAt(' + i + ')');
      if (!inSpan) continue;
      n++;
      // The inner side: the side the chicane's bend round here turns to.
      let kc = 0;
      for (let o = -10; o <= 10; o++) {
        const v = t.k[wrapI(i + o)];
        if (Math.abs(v) > Math.abs(kc)) kc = v;
      }
      const inner = kc > 0 ? 1 : 0;
      assert(
          t.apronW[inner][i] >= 4.9,
          'inner apron ' + t.apronW[inner][i] + ' at ' + i + ' (s ' +
              s.toFixed(1) + ')');
    }
    assert(n > 50, 'span of only ' + n + ' samples');
  });
  test('cut_needs_steering', () => {
    assert(
        typeof AX.trackUtil.cutNeedsSteering === 'function',
        'no AX.trackUtil.cutNeedsSteering');
    assert.strictEqual(AX.trackUtil.cutNeedsSteering(t, c0, c1), true);
    // A span on the straight does not (a straight chord stays on the road
    // there).
    assert.strictEqual(
        AX.trackUtil.cutNeedsSteering(t, 50, 250), false, 'straight');
  });
  test('jump_profile', () => {
    const [s0, up, top, , h] = t.def.jump;
    const ib = Math.floor(s0 / ds);
    const it0 = Math.ceil((s0 + up) / ds);
    const it1 = Math.floor((s0 + up + top) / ds);
    const rise = t.py[it0] - t.py[ib];
    assert(
        Math.abs(rise - h) <= 0.02,
        'rise ' + rise + ' over the ramp, not ' + h);
    let lo = 1e9;
    let hi = -1e9;
    for (let i = it0; i <= it1; i++) {
      lo = Math.min(lo, t.py[i]);
      hi = Math.max(hi, t.py[i]);
    }
    assert(hi - lo <= 0.02, 'top not flat: ' + (hi - lo));
    // The grade the bikes climb against does not see it (as on the Motard).
    assert(Math.abs(t.gr[it0]) < 0.01, 'gr on the top ' + t.gr[it0]);
  });
  test('no_fields_no_change', () => {
    AX.TRACKS.ztest = ztestDef(false);
    const b = new AX.Track('ztest');
    for (let s = 0; s < 2; s++) {
      assert(
          b.apronW && b.apronW[s].every((v) => v === 0),
          'apronW not all zero on side ' + s);
    }
    for (let i = 0; i < b.n; i++) {
      assert.strictEqual(b.cutAt(i), false, 'cutAt(' + i + ')');
    }
    assert(BARE, 'no hashes of the old code');
    const now = bareHashes(b);
    const diff = Object.keys(BARE).filter((k) => BARE[k] !== now[k]);
    assert.deepStrictEqual(
        diff, [], 'differ from the old code: ' + diff.join(', '));
  });
  if (fails) {
    console.log(fails + ' failed');
    process.exit(1);
  }
  console.log('zones: all ok');
}
