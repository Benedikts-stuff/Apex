/**
 * @fileoverview Tests for js/garage.js: the orbit camera round the bike in
 * the garage, its pose, and how far the paddock stand lifts a bike.
 *
 * Runs in Node, no browser; exits with 1 if any test fails:
 *     node tools/ui/garage.test.js
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/garage.js'));
const {Garage} = globalThis.AX;

// standLift's {y, pitch} applied to a point of the bike at rest: lifted by
// y, then turned by pitch about the front contact point (fx, front bottom +
// y = 0). pitch > 0 lifts the rear (it lies at x < fx).
const lifted = (lift, fx, x, y) => {
  const dx = x - fx;
  const dy = y + lift.y;
  return -dx * Math.sin(lift.pitch) + dy * Math.cos(lift.pitch);
};
// The front wheel bottom ends on the floor, the rear wheel bottom 0.03
// above it.
const standCase = (bike) => {
  const L = Garage.standLift(bike);
  const fx = 0.7;
  assert.ok(
      Math.abs(lifted(L, fx, fx, bike.frontWheelBottomY)) <= 1e-6,
      'front wheel bottom at 0: ' + lifted(L, fx, fx, bike.frontWheelBottomY));
  const r = lifted(L, fx, fx - bike.wheelbase, bike.rearWheelBottomY);
  assert.ok(
      Math.abs(r - 0.03) <= 1e-3,
      'rear wheel bottom 0.03 above the floor: ' + r);
};
const T = {
  'no input: the camera stays exactly where it is': () => {
    let o = {yaw: 1, pitch: 0.2, tYaw: 1, tPitch: 0.2};
    for (let i = 0; i < 300; i++) {
      o = Garage.orbitStep(o, {dYaw: 0, dPitch: 0}, 1 / 60);
    }
    assert.strictEqual(o.yaw, 1);
    assert.strictEqual(o.pitch, 0.2);
  },
  'a turn of 0.5 settles there': () => {
    let o = Garage.orbitStep(
        {yaw: 1, pitch: 0.2, tYaw: 1, tPitch: 0.2}, {dYaw: 0.5, dPitch: 0},
        1 / 60);
    for (let i = 0; i < 180; i++) {
      o = Garage.orbitStep(o, {dYaw: 0, dPitch: 0}, 1 / 60);
    }
    assert.ok(Math.abs(o.yaw - 1.5) < 1e-3, 'yaw ' + o.yaw);
  },
  'the turn is damped, not a jump': () => {
    const o = Garage.orbitStep(
        {yaw: 1, pitch: 0.2, tYaw: 1, tPitch: 0.2}, {dYaw: 0.5, dPitch: 0},
        1 / 60);
    assert.ok(o.yaw > 1 && o.yaw < 1.1, 'yaw after one frame ' + o.yaw);
    assert.strictEqual(o.tYaw, 1.5);
  },
  'the pitch target is clamped to [0.10, 0.45]': () => {
    assert.strictEqual(
        Garage
            .orbitStep(
                {yaw: 0, pitch: 0.2, tYaw: 0, tPitch: 0.2},
                {dYaw: 0, dPitch: 5}, 1 / 60)
            .tPitch,
        0.45);
    assert.strictEqual(
        Garage
            .orbitStep(
                {yaw: 0, pitch: 0.2, tYaw: 0, tPitch: 0.2},
                {dYaw: 0, dPitch: -5}, 1 / 60)
            .tPitch,
        0.10);
  },
  'yaw goes all the way round': () => {
    let o = {yaw: 0, pitch: 0.2, tYaw: 0, tPitch: 0.2};
    o = Garage.orbitStep(o, {dYaw: 7, dPitch: 0}, 1 / 60);
    for (let i = 0; i < 600; i++) {
      o = Garage.orbitStep(o, {dYaw: 0, dPitch: 0}, 1 / 60);
    }
    assert.ok(Math.abs(o.yaw - 7) < 1e-3, 'yaw ' + o.yaw);
  },
  'camPose: 8.2 m from the centre, looking at it': () => {
    const c = {x: 1, y: 0.8, z: -2};
    for (const o
             of [{yaw: 0.62, pitch: 0.22}, {yaw: -3, pitch: 0.45},
                 {yaw: 10, pitch: 0.1}]) {
      const p = Garage.camPose(o, c);
      assert.ok(
          Math.abs(
              Math.hypot(p.pos.x - c.x, p.pos.y - c.y, p.pos.z - c.z) - 8.2) <=
          1e-9);
      assert.deepStrictEqual(p.look, c);
      assert.ok(p.pos.y > c.y, 'above the centre');
    }
    const p = Garage.camPose({yaw: 0, pitch: 0.2}, c, 5);
    assert.ok(
        Math.abs(Math.hypot(p.pos.x - c.x, p.pos.y - c.y, p.pos.z - c.z) - 5) <=
        1e-9);
  },
  'the input rates': () => {
    assert.strictEqual(Garage.WHEEL_RAD, 0.0025);
    assert.strictEqual(Garage.DRAG_RAD, 0.008);
    assert.strictEqual(Garage.STICK_RAD, 2.2);
  },
  'standLift: wheels level at rest': () => standCase(
      {rearWheelBottomY: 0.1, frontWheelBottomY: 0.1, wheelbase: 1.4}),
  'standLift: the rear wheel sits higher than the front at rest': () =>
      standCase(
          {rearWheelBottomY: 0.12, frontWheelBottomY: 0.08, wheelbase: 1.6}),
};
let bad = 0;
for (const [n, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + ': ' + e.message);
  }
}
process.exit(bad ? 1 : 0);
