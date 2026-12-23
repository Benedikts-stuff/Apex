/**
 * @fileoverview Tests for js/medals.js (the medal times in percent of a good
 * rider's pace, the ranks from the tiers) and js/emblems.js (an emblem and its
 * name for the four ranks only).
 *
 * Runs in Node, no browser; exits with 1 if any test fails:
 *     node tools/ui/medals.test.js
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/medals.js'));
// emblems.js is a page's script: it takes AX from window.
globalThis.window = globalThis;
require(path.resolve(__dirname, '../../js/emblems.js'));
const AX = globalThis.AX;
const {Medals} = AX;
const TRACKS = [
  'pass',
  'waldring',
  'waldmoto',
  'capovento',
  'mesaroja',
  'downs',
  'kesselberg',
  'oberjoch',
];
const T = {
  // A circuit: a good rider's pace is 0.85 of the AI's par (82 s -> 69.7 s),
  // the tiers 0.93 / 1.03 / 1.12 / 1.30 of it.
  'corsa on Capo Vento (par 82, pace 69.7): a 64.8, g 71.8, s 78.1, b 90.7':
      () => assert.deepStrictEqual(
          Medals.times('corsa', 'capovento'),
          {a: 64.8, g: 71.8, s: 78.1, b: 90.7}),
  // An open road: 0.92 of par (141.5 s -> 130.18 s).
  'corsa on the Kesselberg (par 141.5, pace 130.18): a 121.0, g 134.1, s 145.9, b 169.3':
      () => assert.deepStrictEqual(
          Medals.times('corsa', 'kesselberg'),
          {a: 121, g: 134.1, s: 145.9, b: 169.3}),
  'the Pass and Oberjoch count as open roads, the other five as circuits':
      () => {
        for (const tr of ['pass', 'kesselberg', 'oberjoch']) {
          assert.strictEqual(Medals.pace(tr), 0.92, tr);
        }
        for (const tr
                 of ['waldring', 'waldmoto', 'capovento', 'mesaroja', 'downs',
                     'a-new-circuit']) {
          assert.strictEqual(Medals.pace(tr), 0.85, tr);
        }
      },
  'tier: 64.8 is alien': () =>
      assert.strictEqual(Medals.tier('corsa', 'capovento', 64.8), 'a'),
  'tier: 71.8 is gold, 71.9 silver':
      () => {
        assert.strictEqual(Medals.tier('corsa', 'capovento', 71.8), 'g');
        assert.strictEqual(Medals.tier('corsa', 'capovento', 71.9), 's');
      },
  'tier: 90.7 is bronze, 90.8 nothing': () => {
    assert.strictEqual(Medals.tier('corsa', 'capovento', 90.7), 'b');
    assert.strictEqual(Medals.tier('corsa', 'capovento', 90.8), null);
  },
  'tier: 64.9 is gold (just over alien)': () =>
      assert.strictEqual(Medals.tier('corsa', 'capovento', 64.9), 'g'),
  // The ranks (Design G): Intermediate = silver or better on 4 tracks,
  // Expert = gold or better on 5, Alien = alien on 3.
  'rank: nothing, or bronze everywhere, is a beginner':
      () => {
        assert.strictEqual(Medals.rank({}), 'beginner');
        assert.strictEqual(Medals.rank(null), 'beginner');
        assert.strictEqual(
            Medals.rank({
              pass: 'b',
              waldring: 'b',
              waldmoto: 'b',
              capovento: 'b',
              mesaroja: 'b',
              kesselberg: 'b',
              oberjoch: 'b',
            }),
            'beginner');
      },
  'rank: silver or better on 4 tracks is intermediate, on 3 not': () => {
    assert.strictEqual(
        Medals.rank({pass: 's', waldring: 'g', waldmoto: 'a', capovento: 's'}),
        'intermediate');
    assert.strictEqual(
        Medals.rank({pass: 's', waldring: 'g', waldmoto: 'a', capovento: 'b'}),
        'beginner');
  },
  'rank: gold or better on 5 tracks is expert, on 4 intermediate': () => {
    assert.strictEqual(
        Medals.rank({
          pass: 'g',
          waldring: 'g',
          waldmoto: 'a',
          capovento: 'g',
          mesaroja: 'a',
        }),
        'expert');
    assert.strictEqual(
        Medals.rank({
          pass: 'g',
          waldring: 'g',
          waldmoto: 'a',
          capovento: 'g',
          mesaroja: 's',
        }),
        'intermediate');
  },
  'rank: alien on 3 tracks is alien, whatever the rest; on 2 not': () => {
    assert.strictEqual(
        Medals.rank({pass: 'a', waldring: 'a', waldmoto: 'a'}), 'alien');
    assert.strictEqual(
        Medals.rank({
          pass: 'a',
          waldring: 'a',
          waldmoto: 'g',
          capovento: 'g',
          mesaroja: 'g',
        }),
        'expert');
  },
  'tiers: the best tier per track over every bike and run, a time without a tier left out':
      () => {
        const runs = [
          {track: 'capovento', bike: 'corsa', time: 75},
          {track: 'capovento', bike: 'duetto', time: 74.0},
          {track: 'capovento', bike: 'corsa', time: 64.8},
          {track: 'kesselberg', bike: 'corsa', time: 160},
          {track: 'oberjoch', bike: 'corsa', time: 999},
        ];
        assert.deepStrictEqual(
            Medals.tiers(runs), {capovento: 'a', kesselberg: 'b'});
        assert.deepStrictEqual(Medals.tiers([]), {});
        assert.deepStrictEqual(Medals.tiers(null), {});
      },
  'next: the next tier above a best and how far it is; none past alien': () => {
    assert.deepStrictEqual(
        Medals.next('corsa', 'capovento', 72.6),
        {tier: 'g', time: 71.8, gap: 0.8});
    assert.deepStrictEqual(
        Medals.next('corsa', 'capovento', 95),
        {tier: 'b', time: 90.7, gap: 4.3});
    assert.deepStrictEqual(
        Medals.next('corsa', 'capovento', null),
        {tier: 'b', time: 90.7, gap: null});
    assert.strictEqual(Medals.next('corsa', 'capovento', 64.0), null);
  },
  'every bike has a finite par on every track': () => {
    assert.strictEqual(AX.BIKE_ORDER.length, 9);
    for (const bike of AX.BIKE_ORDER) {
      for (const tr of TRACKS) {
        const p = tr === 'pass' ? Medals.PAR[bike] : Medals.PAR_TRACK[tr][bike];
        assert(Number.isFinite(p), bike + ' on ' + tr);
        assert.strictEqual(Medals.par(bike, tr), p);
        // The AI's Kesselberg is 141.5 s on the corsa and the fumo, so the
        // floor there is 120 s, not the 150 s of Oberjoch.
        if (tr === 'kesselberg') {
          assert(p > 120, bike + ' on ' + tr + ' par ' + p);
        }
        if (tr === 'oberjoch') {
          assert(p > 150, bike + ' on ' + tr + ' par ' + p);
        }
      }
    }
  },
  // The TEMPESTA GP is the fastest bike: on every track its own par, below
  // the FUMO's and below every other bike's.
  'tempesta has its own par below every other bike on every track': () => {
    for (const tr of TRACKS) {
      const p =
          tr === 'pass' ? Medals.PAR.tempesta : Medals.PAR_TRACK[tr].tempesta;
      assert(Number.isFinite(p), 'tempesta on ' + tr);
      assert.strictEqual(Medals.par('tempesta', tr), p);
      for (const bike of AX.BIKE_ORDER.filter((b) => b !== 'tempesta')) {
        assert(
            p < Medals.par(bike, tr),
            'tempesta ' + p + ' not below ' + bike + ' ' +
                Medals.par(bike, tr) + ' on ' + tr);
      }
    }
  },
  // The emblems (js/emblems.js): the four ranks drawn and named, in both
  // languages; any other word (even one every object answers to, such as
  // constructor) draws and names nothing.
  'emblems: the four ranks, each an svg of its own and its name': () => {
    for (const k of AX.Emblem.RANKS) {
      assert(
          AX.Emblem.svg(k).startsWith('<svg class="emb emb-' + k + '" ') &&
              AX.Emblem.svg(k).includes(
                  '<title>' + k.toUpperCase() + '</title>'),
          k);
      assert(
          !AX.Emblem.svg(k, false).includes('<title>'),
          k + ' without its title');
      for (const lang of ['de', 'en', undefined, 'fr']) {
        assert.strictEqual(
            AX.Emblem.label(k, lang), k.toUpperCase(), k + ' in ' + lang);
      }
    }
  },
  'emblems: a word that is no rank - constructor, __proto__, toString, hasOwnProperty, legend - draws and names nothing':
      () => {
        for (const k
                 of ['constructor', '__proto__', 'toString', 'hasOwnProperty',
                     'valueOf', 'legend', '', null, undefined]) {
          assert.strictEqual(AX.Emblem.svg(k), '', 'svg ' + k);
          assert.strictEqual(
              AX.Emblem.svg(k, false), '', 'svg ' + k + ', false');
          assert.strictEqual(AX.Emblem.label(k), '', 'label ' + k);
          assert.strictEqual(
              AX.Emblem.label(k, 'en'), '', 'label ' + k + ', en');
        }
        for (const lang of ['constructor', '__proto__', 'toString']) {
          assert.strictEqual(
              AX.Emblem.label('expert', lang), 'EXPERT',
              'a language that is none: ' + lang);
        }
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
