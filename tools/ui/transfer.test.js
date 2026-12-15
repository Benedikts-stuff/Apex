/**
 * @fileoverview Tests for the transfer link in js/online.js (continue on
 * another device). Runs in Node, no browser:
 *
 *     node tools/ui/transfer.test.js    exits with 1 if any test fails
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
  origin: 'https://apex.example',
  pathname: '/play/',
  search: '',
  hash: '',
};
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/online.js'));
const O = globalThis.AX.Online;
const ID = '3f2b8c1e-5d4a-4e7b-9c6d-1a2b3c4d5e6f';
const SECRET = '0123456789abcdef'.repeat(3);
const mk = (o) => Object.assign({id: ID, secret: SECRET, name: 'Bené Ünal'}, o);
const hashOf = (o) =>
    '#me=' + Buffer.from(JSON.stringify(o)).toString('base64url');
const T = {
  'the link is origin + path + #me=, no query': () => {
    O.me = mk();
    const l = O.transferLink();
    assert.ok(l.startsWith('https://apex.example/play/#me='));
    assert.ok(!l.includes('?'));
  },
  'round trip: parseTransfer(link hash) equals me (umlauts too)': () => {
    O.me = mk();
    assert.deepStrictEqual(
        O.parseTransfer(new URL(O.transferLink()).hash), mk());
  },
  'the link has only id, secret and name': () => {
    O.me = Object.assign(mk(), {extra: 1});
    assert.deepStrictEqual(
        O.parseTransfer(new URL(O.transferLink()).hash), mk());
  },
  'a 47-hex secret: null': () => assert.strictEqual(
      O.parseTransfer(hashOf(mk({secret: SECRET.slice(1)}))), null),
  'a non-hex secret of 48 chars: null': () => assert.strictEqual(
      O.parseTransfer(hashOf(mk({secret: 'g'.repeat(48)}))), null),
  'a non-UUID id: null': () =>
      assert.strictEqual(O.parseTransfer(hashOf(mk({id: 'test-Anna'}))), null),
  'an empty name: null': () =>
      assert.strictEqual(O.parseTransfer(hashOf(mk({name: '  '}))), null),
  'a 17-char name: null': () => assert.strictEqual(
      O.parseTransfer(hashOf(mk({name: 'x'.repeat(17)}))), null),
  'a name with markup is cleaned, not kept': () => assert.strictEqual(
      O.parseTransfer(hashOf(mk({name: '<b>Ann</b>'}))).name, 'bAnn/b'),
  'garbage base64: null': () =>
      assert.strictEqual(O.parseTransfer('#me=%%%not-base64!!'), null),
  'base64 of not-JSON: null': () => assert.strictEqual(
      O.parseTransfer('#me=' + Buffer.from('hello').toString('base64url')),
      null),
  '#lobby=ABCDE: null': () =>
      assert.strictEqual(O.parseTransfer('#lobby=ABCDE'), null),
  'empty and non-strings: null':
      () => {
        assert.strictEqual(O.parseTransfer(''), null);
        assert.strictEqual(O.parseTransfer(undefined), null);
      },
  'adopt stores it under the same key': () => {
    O.me = null;
    O.adopt(mk());
    assert.deepStrictEqual(O.me, mk());
    assert.deepStrictEqual(JSON.parse(store.apex_online_v1), mk());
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
