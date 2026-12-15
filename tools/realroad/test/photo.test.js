/**
 * @fileoverview The photo point on an open (real) road: where the tripod
 * stands and when it fires.
 *
 *     node tools/realroad/test/photo.test.js
 *
 * js/photo.js is loaded as it is, with just enough of THREE and the page
 * stubbed for place() and frame(); the tracks are the Kesselberg and the
 * Oberjoch as Track builds them (its photo point comes from the baked def).
 */
'use strict';
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
require(path.join(ROOT, 'js/core.js'));
require(path.join(ROOT, 'js/track.js'));
require(path.join(ROOT, 'tracks/kesselberg.road.js'));
require(path.join(ROOT, 'tracks/oberjoch.road.js'));
const AX = globalThis.AX;

// The bits of THREE and the page photo.js touches.
const v3 = () => ({
  x: 0,
  y: 0,
  z: 0,
  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  },
});
/** A stand-in for three.js geometry: only what js/photo.js calls. */
class Geo {
  rotateZ() {
    return this;
  }
}
globalThis.THREE = {
  CylinderGeometry: Geo,
  Matrix4: class {
    makeRotationFromEuler() {
      return this;
    } setPosition() {
      return this;
    }
  },
  Euler: class {},
  Mesh: class {
    constructor() {
      this.position = v3();
      this.rotation = v3();
    }
  },
  MeshStandardMaterial: class {},
  PerspectiveCamera: class {
    constructor() {
      this.position = v3();
    } lookAt() {} updateProjectionMatrix() {}
  },
};
globalThis.window = globalThis;
globalThis.document = {
  createElement: () => ({getContext: () => ({drawImage() {}})}),
};
AX.Models = {
  GeoBuilder: class {
    add() {
      return this;
    } build() {
      return new Geo();
    }
  },
  roundedBox: () => new Geo(),
  M: () => null,
};
require(path.join(ROOT, 'js/photo.js'));

// Checks the tripod's place and the firing on one track; throws on failure.
function check(id) {
  const t = new AX.Track(id);
  const added = [];
  const world = {scene: {add: (m) => added.push(m)}};
  const surf = (x, z) => ({
    y: t.groundAt(t.nearest(x, z, -1), t.lateral(t.nearest(x, z, -1), x, z)),
    e: 0,
    w: 0,
  });

  // (1) The tripod: placed once, named, outside the barrier line of its
  // sample on its side.
  AX.Photo.place(world, t, surf);
  const tri = added.find((m) => m.name === 'photoTripod');
  assert.ok(tri, 'no photoTripod');
  const ph = t.def.photo;
  const j = Math.round(ph.stand / t.ds);
  const lat = t.lateral(j, tri.position.x, tri.position.z);
  const sd = ph.side > 0 ? 1 : 0;
  assert.strictEqual(
      Math.sign(lat), Math.sign(ph.side), 'tripod on the wrong side');
  assert.ok(
      Math.abs(lat) > t.bar[sd][j] + 1,
      'tripod inside the barrier line: |lat| ' + Math.abs(lat).toFixed(2) +
          ' bar ' + t.bar[sd][j]);

  // (2) Firing: a rider moving up the road at 2 m a frame takes exactly one
  // picture, at the sample of `fire`.
  const fireAt = (fire) => {
    t.def.photo.fire = fire * t.ds;
    AX.Photo.place(world, t, surf);
    const G = {
      state: 'race',
      time: 0,
      track: t,
      player: {
        idx: 0,
        x: 0,
        z: 0,
        y: 0,
        yaw: 0,
        speed: 20,
        lean: 0.5,
        crashed: false,
        spec: {name: 'x'},
      },
      vis: [],
      world: {scene: {}},
    };
    const post = {render() {}};
    const renderer = {domElement: {width: 1600, height: 900}};
    const shots = [];
    for (let i = 0; i < t.n; i += 2) {
      G.time += 0.1;
      Object.assign(G.player, {idx: i, x: t.px[i], z: t.pz[i], yaw: t.yaw[i]});
      if (AX.Photo.frame(G, null, post, renderer)) shots.push(i);
    }
    return shots;
  };
  const fire0 = ph.fire;
  const real = fireAt(Math.round(fire0 / t.ds));
  assert.strictEqual(real.length, 1, id + ': ' + real.length + ' pictures');
  assert.ok(
      real[0] >= Math.round(fire0 / t.ds) &&
          real[0] - Math.round(fire0 / t.ds) < 2,
      'fired at ' + real[0]);
  // Near the road's start (the modulo test must not wrap on an open road):
  // fire at sample 5 and 39.
  for (const f of [5, 39]) {
    const s = fireAt(f);
    assert.deepStrictEqual(s.length, 1, 'fire ' + f + ': ' + s);
    assert.ok(s[0] >= f && s[0] - f < 2);
  }
  // And near its end.
  {
    const f = t.n - 20;
    const s = fireAt(f);
    assert.strictEqual(s.length, 1, 'fire near the end: ' + s);
  }
  t.def.photo.fire = fire0;
  console.log(
      'photo ok ' + id + ' (tripod at |lat| ' + Math.abs(lat).toFixed(2) +
      ' m past bar ' + t.bar[sd][j].toFixed(2) + ', fires once at sample ' +
      real[0] + ')');
}
for (const id of ['kesselberg', 'oberjoch']) {
  check(id);
}
