/* js/flora.js without a browser: the region mixes pick each kind at its share, ground without trees picks none, and every kind
   builds a geometry in the style of the pass's trees (vertex colours, normals; the far version lighter than the near one).
   node tools/realroad/test/flora.test.js */
'use strict';
const assert = require('assert'), path = require('path');
const R = path.join(__dirname, '..', '..', '..');
global.window = global;
require(path.join(R, 'js/core.js')); require(path.join(R, 'js/flora.js'));
const F = AX.Flora;

// the Voralpen mix, verbatim from the plan ('spruce' is the pass's own pine)
assert.deepStrictEqual(F.REGIONS.voralpen, {
  1: [['spruce', 0.45], ['beech', 0.30], ['sycamore', 0.15], ['fir', 0.10]],
  2: [['spruce', 0.7], ['fir', 0.3]],
  3: [['beech', 0.7], ['sycamore', 0.3]],
  7: [['reed', 1]]
});

// 10 000 draws per class land within 2 % of each share
const rng = AX.RNG(4242);
for (const [cls, mix] of Object.entries(F.REGIONS.voralpen)) {
  const n = 10000, got = {};
  for (let k = 0; k < n; k++) { const kind = F.pick('voralpen', +cls, rng); got[kind] = (got[kind] || 0) + 1; }
  for (const [kind, share] of mix) assert.ok(Math.abs((got[kind] || 0) / n - share) <= 0.02, 'class ' + cls + ' ' + kind + ': ' + (got[kind] || 0) / n + ' for ' + share);
  assert.strictEqual(Object.keys(got).length, mix.length, 'class ' + cls + ' picked ' + Object.keys(got));
}
// no trees on no data, water or paved ground; meadow is grass, rock and scree get rocks; houses get the odd leaf tree
for (const cls of [0, 4, 9, 10, 11, 13]) for (let k = 0; k < 200; k++) assert.strictEqual(F.pick('voralpen', cls, rng), null, 'class ' + cls);
assert.strictEqual(F.pick('voralpen', 12, rng), 'leaf');
// an unknown region falls back to the Voralpen mix rather than to bare ground
assert.ok(F.pick('nowhere', 1, rng));

// geometry (needs THREE): every new kind, near and far
let THREE = null; try { THREE = require(path.join(R, 'three.min.js')); } catch (e) { /* not loadable in node: skip */ }
if (THREE && THREE.BufferGeometry) {
  global.THREE = THREE;
  for (const kind of F.KINDS) {
    const g = F.geometry(kind, AX.RNG(5), kind === 'reed' ? 1.9 : 14), q = g.userData.flora;
    const far = F.geometry(kind, AX.RNG(6), q.h, { far: true, tone: q.tone });
    for (const x of [g, far]) { assert.ok(x.attributes.position.count > 0 && x.attributes.color && x.attributes.normal, kind); assert.strictEqual(x.attributes.color.count, x.attributes.position.count); }
    assert.ok(far.attributes.position.count < g.attributes.position.count / 1.5, kind + ' far version not lighter: ' + far.attributes.position.count + ' vs ' + g.attributes.position.count);
    g.computeBoundingBox(); far.computeBoundingBox();
    assert.ok(Math.abs(g.boundingBox.max.y - far.boundingBox.max.y) < q.h * 0.15, kind + ' far version a different height');
  }
  console.log('flora ok (pick and geometry)');
} else console.log('flora ok (pick; geometry skipped: three.min.js does not load in node)');
