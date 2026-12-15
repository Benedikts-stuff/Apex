/**
 * @fileoverview Tests for js/menunav.js: the row order of the GARAGE and
 * FAHREN tabs per role, stepping between rows, and stepping between tabs.
 * Runs in Node, no browser:
 *
 *     node tools/ui/menunav.test.js    (exit 1 if any test fails)
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/menunav.js'));
const {MenuNav} = globalThis.AX;
const host = {
  lobby: true,
  host: true,
  laps: true,
  players: true,
};
const T = {
  'tabs and start tab': () => {
    assert.deepStrictEqual(MenuNav.TABS, ['garage', 'fahren']);
    assert.strictEqual(MenuNav.START_TAB, 'fahren');
  },
  'garage rows': () => assert.deepStrictEqual(
      MenuNav.rows('garage', {}),
      ['bike', 'assist', 'tc', 'abs', 'wc', 'eb', 'cam', 'start', 'corner']),
  'garage rows are the same for a lobby guest': () => assert.deepStrictEqual(
      MenuNav.rows('garage', {lobby: true}), MenuNav.rows('garage', {})),
  'fahren solo rows': () => assert.deepStrictEqual(
      MenuNav.rows('fahren', {}),
      ['track', 'weather', 'mode', 'start', 'corner']),
  'fahren solo rows with RENNEN: the race settings between the mode and START':
      () => assert.deepStrictEqual(
          MenuNav.rows('fahren', {race: true, laps: true}),
          [
            'track',
            'weather',
            'mode',
            'laps',
            'opp',
            'diff',
            'start',
            'corner',
          ]),
  'fahren solo rows with RENNEN on an open road: no laps': () =>
      assert.deepStrictEqual(
          MenuNav.rows('fahren', {race: true, laps: false}),
          ['track', 'weather', 'mode', 'opp', 'diff', 'start', 'corner']),
  'fahren solo rows without RENNEN ignore laps': () => assert.deepStrictEqual(
      MenuNav.rows('fahren', {race: false, laps: true}),
      ['track', 'weather', 'mode', 'start', 'corner']),
  'fahren solo rows with WOCHE: the mode, START and the corner (the week picks track and weather)':
      () => assert.deepStrictEqual(
          MenuNav.rows('fahren', {week: true}), ['mode', 'start', 'corner']),
  'a lobby and GARAGE ignore week':
      () => {
        assert.deepStrictEqual(
            MenuNav.rows('fahren', Object.assign({week: true}, host)),
            MenuNav.rows('fahren', host));
        assert.deepStrictEqual(
            MenuNav.rows('fahren', {lobby: true, host: false, week: true}),
            ['watch', 'start', 'corner']);
        assert.deepStrictEqual(
            MenuNav.rows('garage', {week: true}), MenuNav.rows('garage', {}));
      },
  'a lobby ignores race': () => {
    assert.deepStrictEqual(
        MenuNav.rows(
            'fahren', {lobby: true, host: false, race: true, laps: true}),
        ['watch', 'start', 'corner']);
    assert.deepStrictEqual(
        MenuNav.rows('fahren', Object.assign({race: true}, host)),
        MenuNav.rows('fahren', host));
  },
  'garage rows ignore race': () => assert.deepStrictEqual(
      MenuNav.rows('garage', {race: true, laps: true}),
      MenuNav.rows('garage', {})),
  'fix keeps a race row, and a vanished one falls back to start':
      () => {
        const r = MenuNav.rows('fahren', {race: true, laps: true});
        assert.strictEqual(MenuNav.fix(r, 'opp'), 'opp');
        assert.strictEqual(
            MenuNav.fix(MenuNav.rows('fahren', {}), 'opp'), 'start');
      },
  'fahren lobby host rows': () => assert.deepStrictEqual(
      MenuNav.rows('fahren', host),
      ['track', 'weather', 'laps', 'players', 'watch', 'start', 'corner']),
  'fahren lobby host without laps and players': () => assert.deepStrictEqual(
      MenuNav.rows(
          'fahren', {lobby: true, host: true, laps: false, players: false}),
      ['track', 'weather', 'watch', 'start', 'corner']),
  'fahren lobby guest rows': () => assert.deepStrictEqual(
      MenuNav.rows(
          'fahren', {lobby: true, host: false, laps: true, players: true}),
      ['watch', 'start', 'corner']),
  'step up from start is the row before it':
      () => {
        const r = MenuNav.rows('fahren', host);
        assert.strictEqual(MenuNav.step(r, 'start', -1), 'watch');
      },
  'step down moves on': () => {
    const r = MenuNav.rows('fahren', {});
    assert.strictEqual(MenuNav.step(r, 'track', 1), 'weather');
  },
  'step is clamped at both ends': () => {
    const r = MenuNav.rows('fahren', {});
    assert.strictEqual(MenuNav.step(r, r[0], -1), r[0]);
    assert.strictEqual(MenuNav.step(r, 'corner', 1), 'corner');
  },
  'step from a row not in the list lands on the first': () =>
      assert.strictEqual(
          MenuNav.step(['watch', 'start', 'corner'], 'track', 1), 'watch'),
  'fix moves a missing row to start': () => assert.strictEqual(
      MenuNav.fix(['watch', 'start', 'corner'], 'players'), 'start'),
  'fix keeps a present row': () => assert.strictEqual(
      MenuNav.fix(MenuNav.rows('fahren', host), 'players'), 'players'),
  'tabStep':
      () => {
        assert.strictEqual(MenuNav.tabStep('fahren', -1), 'garage');
        assert.strictEqual(MenuNav.tabStep('garage', -1), 'garage');
        assert.strictEqual(MenuNav.tabStep('garage', 1), 'fahren');
        assert.strictEqual(MenuNav.tabStep('fahren', 1), 'fahren');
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
