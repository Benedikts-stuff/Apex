/**
 * @fileoverview Tests for AX.Online.loadMine in js/online.js: your own
 * standing and the name the server has for you, and your lobby entry
 * (js/net.js) going by that name.
 *
 * Runs in Node, no browser: js/online.js and js/net.js with stand-ins for the
 * server's answers (AX.Online.ranks held until a test lets it answer,
 * AX.Online.api for a rename), localStorage and a lobby channel. Checks:
 * - the server's name is taken and saved where adopt and setName save it (id
 *   and secret untouched);
 * - a rename made here while the ask was out (setName answered meanwhile; the
 *   server read the name before it): the late answer's old name leaves the
 *   new one, in AX.Online.me and in localStorage; the standing it brings
 *   still counts;
 * - in a lobby (AX.Online.Lobby.status 'in') a name taken goes into your
 *   entry at once: L.update, the presence tracked with it; out of a lobby
 *   nothing is tracked; a late old name after a rename, or the name you have
 *   already, updates nothing;
 * - your weekly wins (WOCHE): wins and lastWin are taken as the answer has
 *   them; an answer without them (or with wins below one or not a whole
 *   number) leaves both out of AX.Online.mine.
 *
 * Usage (exits with 1 if any test fails):
 *     node tools/ui/loadmine.test.js
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => {
    store[k] = String(v);
  },
  removeItem: (k) => {
    delete store[k];
  },
};
globalThis.location = {
  protocol: 'https:',
  origin: 'https://apex.example',
  pathname: '/',
  search: '',
  hash: '',
};
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/online.js'));
require(path.resolve(__dirname, '../../js/net.js'));
const O = globalThis.AX.Online;
const L = O.Lobby;
const ID = '3f2b8c1e-5d4a-4e7b-9c6d-1a2b3c4d5e6f';
const SECRET = '0123456789abcdef'.repeat(3);
const saved = () => JSON.parse(store.apex_online_v1 || 'null');
// No secret in what a failing test prints: only whether it is the same.
const kept = () => {
  const s = saved();
  return !!s && s.id === ID && s.secret === SECRET && O.me.id === ID &&
      O.me.secret === SECRET;
};
let held;
let tracked;
let changes;
// A fresh player under the given name, out of any lobby, with stand-ins for
// the server.
function reset(name) {
  O.me = {id: ID, secret: SECRET, name};
  store.apex_online_v1 = JSON.stringify(O.me);
  O.mine = null;
  O.up = true;
  held = [];
  tracked = [];
  changes = 0;
  // The server's answer to an ask for your own standing, given when the test
  // says so: answer(name, badge, more fields).
  O.ranks = (ids) => new Promise((res) => held.push({
    ids: ids.slice(),
    answer: (n, badge, more) => res({
      players: {
        [ids[0]]: Object.assign({name: n, badge, tiers: {}, bests: {}}, more),
      },
    }),
  }));
  // api/player for a rename: the name as the server keeps it, no new secret.
  O.api = async (p, body) => {
    assert.strictEqual(p, 'player');
    return {id: body.player.id, name: body.name};
  };
  L.status = 'off';
  L.code = null;
  L.meta = null;
  L.peers = {};
  L.ch = null;
  L.onchange = () => {
    changes++;
  };
}
// In a lobby: your entry (and your row in it) under the name given, a
// channel that records what is tracked.
function inLobby(name) {
  L.status = 'in';
  L.code = 'TESTA';
  L.meta = {
    id: ID,
    name,
    joined: 1,
    st: 'lobby',
    ready: false,
    race: 0,
    res: null,
    best: null,
    wet: false,
    pf: null,
  };
  L.peers = {[ID]: Object.assign({}, L.meta)};
  L.ch = {
    track: (m) => {
      tracked.push(m.name);
      return Promise.resolve('ok');
    },
  };
}
const T = {
  'the server\'s name is taken and saved, id and secret untouched':
      async () => {
        reset('Alt');
        const p = O.loadMine();
        held[0].answer('Neu', 'expert');
        await p;
        assert.strictEqual(O.me.name, 'Neu');
        assert.strictEqual(saved().name, 'Neu');
        assert.ok(kept(), 'id and secret kept');
        assert.strictEqual(O.mine && O.mine.badge, 'expert');
      },
  'a rename here while the ask was out: the late answer\'s old name leaves the new one (O.me and localStorage), its standing counts':
      async () => {
        reset('Old');
        const p = O.loadMine();
        await O.setName('New');
        assert.strictEqual(O.me.name, 'New');
        held[0].answer('Old', 'expert');
        await p;
        assert.strictEqual(O.me.name, 'New', 'the name in AX.Online.me');
        assert.strictEqual(saved().name, 'New', 'the name saved');
        assert.ok(kept(), 'id and secret kept');
        assert.strictEqual(
            O.mine && O.mine.badge, 'expert', 'the standing from the answer');
      },
  'a rename here while the ask was out, the server read after it: the new name stays':
      async () => {
        reset('Old');
        const p = O.loadMine();
        await O.setName('New');
        held[0].answer('New', 'expert');
        await p;
        assert.strictEqual(O.me.name, 'New');
        assert.strictEqual(saved().name, 'New');
      },
  'in a lobby: a name taken goes into your entry and the presence at once':
      async () => {
        reset('Alt');
        inLobby('Alt');
        const p = O.loadMine();
        held[0].answer('Neu', 'expert');
        await p;
        assert.strictEqual(O.me.name, 'Neu');
        assert.strictEqual(L.meta.name, 'Neu', 'L.meta');
        assert.strictEqual(L.peers[ID].name, 'Neu', 'your row in the lobby');
        assert.deepStrictEqual(
            tracked, ['Neu'], 'the presence tracked once, with the new name');
        assert.ok(changes >= 1, 'the lobby drawn again');
      },
  'out of a lobby: the name taken, nothing tracked': async () => {
    reset('Alt');
    const p = O.loadMine();
    held[0].answer('Neu', 'expert');
    await p;
    assert.strictEqual(O.me.name, 'Neu');
    assert.strictEqual(L.meta, null);
    assert.deepStrictEqual(tracked, []);
  },
  'in a lobby, a rename here while the ask was out: the late old name updates nothing':
      async () => {
        // The entry set to the new name, as if it went by the rename.
        reset('Old');
        inLobby('Old');
        const p = O.loadMine();
        await O.setName('New');
        L.meta.name = 'New';
        L.peers[ID].name = 'New';
        held[0].answer('Old', 'expert');
        await p;
        assert.strictEqual(O.me.name, 'New');
        assert.strictEqual(L.meta.name, 'New');
        assert.deepStrictEqual(tracked, [], 'nothing tracked');
      },
  'in a lobby, the name you have already: nothing tracked': async () => {
    reset('Same');
    inLobby('Same');
    const p = O.loadMine();
    held[0].answer('Same', 'expert');
    await p;
    assert.strictEqual(L.meta.name, 'Same');
    assert.deepStrictEqual(tracked, []);
  },
  'in a lobby, an older ask answering after a newer one: its name taken nowhere':
      async () => {
        reset('Alt');
        inLobby('Alt');
        const p1 = O.loadMine();
        const p2 = O.loadMine();
        held[1].answer('Neu', 'expert');
        await p2;
        held[0].answer('Uralt', 'beginner');
        await p1;
        assert.strictEqual(O.me.name, 'Neu');
        assert.strictEqual(L.meta.name, 'Neu');
        assert.deepStrictEqual(tracked, ['Neu']);
        assert.strictEqual(O.mine.badge, 'expert');
      },
  'your weekly wins: wins and lastWin taken from the answer': async () => {
    reset('Alt');
    const p = O.loadMine();
    held[0].answer('Alt', 'expert', {wins: 2, lastWin: 5});
    await p;
    assert.strictEqual(O.mine && O.mine.wins, 2, 'wins');
    assert.strictEqual(O.mine.lastWin, 5, 'lastWin');
    assert.strictEqual(O.mine.badge, 'expert');
  },
  'no weekly wins in the answer: neither wins nor lastWin in O.mine':
      async () => {
        reset('Alt');
        const p = O.loadMine();
        held[0].answer('Alt', 'expert');
        await p;
        assert.ok(
            O.mine && !('wins' in O.mine) && !('lastWin' in O.mine),
            JSON.stringify(O.mine));
      },
  'wins below one or not a whole number: none kept': async () => {
    for (const more
             of [{wins: 0, lastWin: 4}, {wins: '2', lastWin: 4}, {wins: 1.5}]) {
      reset('Alt');
      const p = O.loadMine();
      held[0].answer('Alt', 'expert', more);
      await p;
      assert.ok(
          O.mine && !('wins' in O.mine) && !('lastWin' in O.mine),
          JSON.stringify(more) + ' -> ' + JSON.stringify(O.mine));
    }
  },
};
(async () => {
  let bad = 0;
  for (const [n, f] of Object.entries(T)) {
    try {
      await f();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log('FAIL ' + n + ': ' + e.message);
    }
  }
  process.exit(bad ? 1 : 0);
})();
