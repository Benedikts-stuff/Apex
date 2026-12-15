/**
 * @fileoverview Tests for js/lobbylist.js, the public lobbies on the ONLINE
 * page: which entries show, the filters, the order. Runs in Node:
 *
 *     node tools/ui/lobbylist.test.js        exits with 1 if any test fails
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/names.js'));
require(path.resolve(__dirname, '../../js/lobbylist.js'));
// V: the physics version entries must carry; has(): the tracks this game has.
const L = globalThis.AX.LobbyList;
const V = 'aee8ec9e66e9';
const has = (t) => ['waldring', 'oberjoch'].includes(t);
// E: a good entry with fields overridden; P: presence state, one key per
// meta; one: the list made from a single meta.
const E = (o) => Object.assign(
    {
      code: 'K7QX2',
      host: 'Ben',
      track: 'waldring',
      sky: 'violet',
      laps: 3,
      players: 2,
      max: 4,
      state: 'lobby',
      ver: V,
      t: 1000,
    },
    o);
const P = (...ms) => Object.fromEntries(ms.map((m, i) => ['k' + i, [m]]));
const one = (m) => L.fromPresence(P(m), V, has, 'Fahrer');
const T = {
  'a good entry shows as it is': () =>
      assert.deepStrictEqual(one(E()), [{
                               code: 'K7QX2',
                               host: 'Ben',
                               track: 'waldring',
                               sky: 'violet',
                               laps: 3,
                               players: 2,
                               max: 4,
                               state: 'lobby',
                               t: 1000,
                             }]),
  'the last meta of a key counts': () => assert.strictEqual(
      L.fromPresence({k: [E({players: 1}), E({players: 3})]}, V, has, 'F')[0]
          .players,
      3),
  'another physics version: not shown': () =>
      assert.strictEqual(one(E({ver: 'other'})).length, 0),
  'no version: not shown': () =>
      assert.strictEqual(one(E({ver: undefined})).length, 0),
  'a code that is no lobby code: not shown':
      () => {
        for (const code of ['K7QX', 'K7QX20', 'k7qx2', 'O0I1L', 12345, null]) {
          assert.strictEqual(one(E({code})).length, 0, String(code));
        }
      },
  'a track this game has not: not shown': () =>
      assert.strictEqual(one(E({track: 'nordschleife'})).length, 0),
  'a sky that is none: not shown': () =>
      assert.strictEqual(one(E({sky: 'snow'})).length, 0),
  'players clamped to 1..4':
      () => {
        assert.strictEqual(one(E({players: 99}))[0].players, 4);
        assert.strictEqual(one(E({players: -3}))[0].players, 1);
        assert.strictEqual(one(E({players: 'x'}))[0].players, 1);
      },
  'odd laps: 3': () => assert.strictEqual(one(E({laps: 7}))[0].laps, 3),
  'state other than race: lobby':
      () => {
        assert.strictEqual(one(E({state: 'race'}))[0].state, 'race');
        assert.strictEqual(one(E({state: 'x'}))[0].state, 'lobby');
      },
  'a rude, long or missing host name': () => {
    assert.strictEqual(one(E({host: 'N4Z1'}))[0].host, 'Fahrer');
    assert.strictEqual(one(E({host: 'y'.repeat(500)}))[0].host.length, 16);
    assert.strictEqual(one(E({host: undefined}))[0].host, 'Fahrer');
  },
  'garbage metas do not break it': () => assert.deepStrictEqual(
      L.fromPresence({a: [], b: [null], c: 'x', d: [7]}, V, has, 'F'), []),
  'one entry per code, the newest':
      () => {
        const l = L.fromPresence(
            P(E({t: 1, host: 'Old'}), E({t: 5, host: 'New'})), V, has, 'F');
        assert.strictEqual(l.length, 1);
        assert.strictEqual(l[0].host, 'New');
      },
  'filter: track and sky': () => {
    const l = [
      E({code: 'AAAAA'}),
      E({code: 'BBBBB', track: 'oberjoch', sky: 'rain'}),
    ];
    assert.deepStrictEqual(
        L.filter(l, {track: 'oberjoch'}).map((e) => e.code), ['BBBBB']);
    assert.deepStrictEqual(
        L.filter(l, {sky: 'violet'}).map((e) => e.code), ['AAAAA']);
    assert.strictEqual(L.filter(l, {}).length, 2);
  },
  'filter: free places and waiting': () => {
    const l = [
      E({code: 'AAAAA', players: 4}),
      E({code: 'BBBBB', state: 'race'}),
      E({code: 'CCCCC'}),
    ];
    assert.deepStrictEqual(
        L.filter(l, {free: true}).map((e) => e.code), ['BBBBB', 'CCCCC']);
    assert.deepStrictEqual(
        L.filter(l, {waiting: true}).map((e) => e.code), ['AAAAA', 'CCCCC']);
  },
  'sort: waiting, racing, full, then oldest': () => {
    const l = [
      E({code: 'FULLA', players: 4, t: 1}),
      E({code: 'RACEA', state: 'race', t: 1}),
      E({code: 'WAITB', t: 9}),
      E({code: 'WAITA', t: 2}),
    ];
    assert.deepStrictEqual(
        L.sort(l).map((e) => e.code), ['WAITA', 'WAITB', 'RACEA', 'FULLA']);
  },
  'full at 4': () => {
    assert.strictEqual(L.full(E({players: 4})), true);
    assert.strictEqual(L.full(E({players: 3})), false);
  },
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
