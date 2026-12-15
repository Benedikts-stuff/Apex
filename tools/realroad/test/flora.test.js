/**
 * @fileoverview Tests js/flora.js without a browser: the region mixes pick
 * each kind at its share, ground without trees picks none, and every kind
 * builds a geometry in the style of the pass's trees (vertex colours,
 * normals; the far version lighter than the near one). The geometry part
 * needs three.min.js to load in Node and is skipped otherwise.
 *
 *     node tools/realroad/test/flora.test.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const R = path.join(__dirname, '..', '..', '..');
global.window = global;
require(path.join(R, 'js/core.js'));
require(path.join(R, 'js/flora.js'));
const F = AX.Flora;

// The Voralpen mix, verbatim from the plan ('spruce' is the pass's own
// pine).
assert.deepStrictEqual(F.REGIONS.voralpen, {
  1: [['spruce', 0.45], ['beech', 0.30], ['sycamore', 0.15], ['fir', 0.10]],
  2: [['spruce', 0.7], ['fir', 0.3]],
  3: [['beech', 0.7], ['sycamore', 0.3]],
  7: [['reed', 1]],
});

// 10 000 draws per class land within 2 % of each share.
const rng = AX.RNG(4242);
for (const [cls, mix] of Object.entries(F.REGIONS.voralpen)) {
  const n = 10000;
  const got = {};
  for (let k = 0; k < n; k++) {
    const kind = F.pick('voralpen', +cls, rng);
    got[kind] = (got[kind] || 0) + 1;
  }
  for (const [kind, share] of mix) {
    assert.ok(
        Math.abs((got[kind] || 0) / n - share) <= 0.02,
        'class ' + cls + ' ' + kind + ': ' + (got[kind] || 0) / n + ' for ' +
            share);
  }
  assert.strictEqual(
      Object.keys(got).length, mix.length,
      'class ' + cls + ' picked ' + Object.keys(got));
}
// No trees on no data, water or paved ground; meadow is grass, rock and
// scree get rocks; houses get the odd leaf tree.
for (const cls of [0, 4, 9, 10, 11, 13]) {
  for (let k = 0; k < 200; k++) {
    assert.strictEqual(F.pick('voralpen', cls, rng), null, 'class ' + cls);
  }
}
assert.strictEqual(F.pick('voralpen', 12, rng), 'leaf');
// An unknown region falls back to the Voralpen mix rather than to bare
// ground.
assert.ok(F.pick('nowhere', 1, rng));

// The Allgaeu: more spruce, lone sycamores on the meadows (4) and young trees
// on scrub (5).
assert.deepStrictEqual(F.REGIONS.allgaeu, {
  1: [['spruce', 0.60], ['beech', 0.20], ['sycamore', 0.15], ['fir', 0.05]],
  2: [['spruce', 0.85], ['fir', 0.15]],
  3: [['beech', 0.6], ['sycamore', 0.4]],
  4: [['sycamore', 1]],
  5: [['sycamore', 0.5], ['spruce', 0.5]],
});
for (const [cls, mix] of Object.entries(F.REGIONS.allgaeu)) {
  const n = 10000;
  const got = {};
  for (let k = 0; k < n; k++) {
    const kind = F.pick('allgaeu', +cls, rng);
    got[kind] = (got[kind] || 0) + 1;
  }
  for (const [kind, share] of mix) {
    assert.ok(
        Math.abs((got[kind] || 0) / n - share) <= 0.02,
        'allgaeu class ' + cls + ' ' + kind);
  }
}
// The Voralpen has no meadow or scrub mix, and picking there must not consume
// a random number (it would shift the Kesselberg's draw order).
{
  let calls = 0;
  const count = () => {
    calls++;
    return 0.5;
  };
  for (const cls of [4, 5]) {
    assert.strictEqual(F.pick('voralpen', cls, count), null);
  }
  assert.strictEqual(
      calls, 0, 'pick drew a random number for a class without a mix');
}
assert.strictEqual(F.density('voralpen', 4), undefined);
assert.strictEqual(F.density('voralpen', 5), undefined);
assert.strictEqual(F.density('nowhere', 4), undefined);
assert.ok(F.density('allgaeu', 4) > 0 && F.density('allgaeu', 5) > 0);
assert.strictEqual(F.density('allgaeu', 12), undefined);

// Geometry (needs THREE): every new kind, near and far.
let THREE = null;
try {
  THREE = require(path.join(R, 'three.min.js'));
} catch (e) {
  // Not loadable in Node: skip.
}
if (THREE && THREE.BufferGeometry) {
  global.THREE = THREE;
  for (const kind of F.KINDS) {
    const g = F.geometry(kind, AX.RNG(5), kind === 'reed' ? 1.9 : 14);
    const q = g.userData.flora;
    const far = F.geometry(kind, AX.RNG(6), q.h, {far: true, tone: q.tone});
    for (const x of [g, far]) {
      assert.ok(
          x.attributes.position.count > 0 && x.attributes.color &&
              x.attributes.normal,
          kind);
      assert.strictEqual(x.attributes.color.count, x.attributes.position.count);
    }
    assert.ok(
        far.attributes.position.count < g.attributes.position.count / 1.5,
        kind + ' far version not lighter: ' + far.attributes.position.count +
            ' vs ' + g.attributes.position.count);
    g.computeBoundingBox();
    far.computeBoundingBox();
    assert.ok(
        Math.abs(g.boundingBox.max.y - far.boundingBox.max.y) < q.h * 0.15,
        kind + ' far version a different height');
  }
  console.log('flora ok (pick and geometry)');
} else {
  console.log(
      'flora ok (pick; geometry skipped: three.min.js does not load in node)');
}
