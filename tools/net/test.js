/**
 * @fileoverview Tests for js/netrec.js (ONLINE: the recording of a lobby race
 * and the send rate). Runs in Node, no browser.
 *
 *     node tools/net/test.js        exits with 1 if any test fails
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/netrec.js'));
const {NetRec} = globalThis.AX;
// A rider state at race time rt [s] and position x [m], plus extra fields.
const S = (rt, x, extra) => Object.assign(
    {
      ts: 1e6 + rt * 1000,
      rt,
      x,
      z: 0,
      y: 0,
      yaw: 0,
      speed: 10,
      crashed: false,
      finished: false,
    },
    extra);
const T = {
  'hz: 2 racers in a lobby of 2 send 10': () =>
      assert.strictEqual(NetRec.hz(2, 2), 10),
  'hz: 3 racers, 4 members send 10': () =>
      assert.strictEqual(NetRec.hz(3, 4), 10),
  'hz: 4 racers, 4 members send 7': () =>
      assert.strictEqual(NetRec.hz(4, 4), 7),
  'hz: never below 3, never above 10, 1 racer alone sends 10':
      () => {
        assert.strictEqual(NetRec.hz(1, 1), 10);
        assert.strictEqual(NetRec.hz(40, 40), 3);
      },
  'add keeps increasing rt': () => {
    const r = NetRec.create(1);
    assert(NetRec.add(r, 'a', {name: 'A', bike: 'corsa'}, S(0.1, 0)));
    assert(NetRec.add(r, 'a', {}, S(0.2, 1)));
    assert.strictEqual(r.riders.a.hist.length, 2);
  },
  'add ignores old and repeated states': () => {
    const r = NetRec.create(1);
    NetRec.add(r, 'a', {}, S(0.5, 0));
    assert(!NetRec.add(r, 'a', {}, S(0.5, 9)));
    assert(!NetRec.add(r, 'a', {}, S(0.3, 9)));
    assert.strictEqual(r.riders.a.hist.length, 1);
  },
  'at interpolates between states': () => {
    const h = [S(1, 0), S(2, 10)];
    const o = {};
    assert.strictEqual(NetRec.at(h, 1.5, o), 'on');
    assert.strictEqual(o.x, 5);
  },
  'at takes yaw the short way round': () => {
    const h = [S(1, 0, {yaw: 3.0}), S(2, 0, {yaw: -3.0})];
    const o = {};
    NetRec.at(h, 1.5, o);
    assert(Math.abs(Math.abs(o.yaw) - Math.PI) < 0.02);
  },
  'at does not interpolate across a jump of more than 30 m': () => {
    const h = [S(1, 0), S(2, 100)];
    const o = {};
    NetRec.at(h, 1.5, o);
    assert.strictEqual(o.x, 0);
  },
  'at before the first state leaves out alone': () => {
    const o = {x: 7};
    assert.strictEqual(NetRec.at([S(1, 0)], 0.5, o), 'before');
    assert.strictEqual(o.x, 7);
  },
  'at after the last state holds it': () => {
    const o = {};
    assert.strictEqual(NetRec.at([S(1, 0), S(2, 4)], 9, o), 'after');
    assert.strictEqual(o.x, 4);
  },
  'end is the latest last rt': () => {
    const r = NetRec.create(1);
    NetRec.add(r, 'a', {}, S(5, 0));
    NetRec.add(r, 'b', {}, S(7, 0));
    assert.strictEqual(NetRec.end(r), 7);
    assert.strictEqual(NetRec.end(NetRec.create(2)), 0);
  },
  'end covers finished, left and own riders': () => {
    const r = NetRec.create(1);
    NetRec.add(r, 'a', {}, S(4, 0));
    NetRec.add(r, 'b', {}, S(9, 0, {finished: true}));
    NetRec.add(r, 'me', {me: true}, S(6, 0));
    assert.strictEqual(NetRec.end(r), 9);
    assert(r.riders.me.me);
  },
  'add after close is ignored': () => {
    const r = NetRec.create(1);
    NetRec.add(r, 'a', {}, S(1, 0));
    NetRec.close(r);
    assert(!NetRec.add(r, 'a', {}, S(2, 0)));
    assert(!NetRec.add(r, 'b', {}, S(3, 0)));
    assert.strictEqual(NetRec.end(r), 1);
  },
  'goAt is ts minus rt': () =>
      assert.strictEqual(NetRec.goAt({ts: 50000, rt: 12.5}), 37500),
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
