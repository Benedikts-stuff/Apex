/**
 * @fileoverview Tests for js/champ.js, the weekly winner's emblem (WOCHE):
 * five stages at 1, 2, 3, 5 and 8 wins, a big drawing as inline SVG for the
 * card and the moment, a small one as an <img> for the list rows. Runs in
 * Node, no browser:
 *
 *     node tools/ui/champ.test.js        exits with 1 if any test fails
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
// champ.js is a page's script: it takes AX from window.
globalThis.window = globalThis;
require(path.resolve(__dirname, '../../js/champ.js'));
const C = globalThis.AX.Champ;
// The ids defined in an SVG string, the url(#x) references in it, and the
// SVG inside an <img>'s data: URL.
const ids = (s) => [...s.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const refs = (s) => [...s.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
const src = (img) =>
    decodeURIComponent(/ src="data:image\/svg\+xml,([^"]*)"/.exec(img)[1]);
const T = {
  'STAGES: 1, 2, 3, 5 and 8 wins': () =>
      assert.deepStrictEqual(C.STAGES, [1, 2, 3, 5, 8]),
  'stage: 0 below one win, then 1, 2, 3 for 3-4, 4 for 5-7, 5 from 8 on': () =>
      assert.deepStrictEqual(
          [0, 1, 2, 3, 4, 5, 7, 8, 23].map(C.stage),
          [0, 1, 2, 3, 3, 4, 4, 5, 5]),
  'stage: no number is no win':
      () => {
        for (const n of [undefined, null, NaN, -1, 0.5, 'x']) {
          assert.strictEqual(C.stage(n), 0, String(n));
        }
      },
  'name: SMARAGD in German, DEMON in English, nothing for stage 0': () => {
    assert.strictEqual(C.name(1, 'de'), 'SMARAGD');
    assert.strictEqual(C.name(5, 'en'), 'DEMON');
    assert.strictEqual(C.name(0, 'de'), '');
  },
  'name: the five stages in both languages, nothing outside them': () => {
    assert.deepStrictEqual(
        [1, 2, 3, 4, 5].map((s) => C.name(s, 'de')),
        ['SMARAGD', 'SAPHIR', 'TOPAS', 'DIAMANT', 'DEMON']);
    assert.deepStrictEqual(
        [1, 2, 3, 4, 5].map((s) => C.name(s, 'en')),
        ['EMERALD', 'SAPPHIRE', 'TOPAZ', 'DIAMOND', 'DEMON']);
    for (const s of [6, -1, 1.5, 'length', '__proto__', undefined]) {
      assert.strictEqual(C.name(s, 'de'), '', String(s));
    }
  },
  'svg(1): the big drawing, 64 x 64, the number in it, stage 1': () => {
    const s = C.svg(1);
    assert(
        s.startsWith('<svg class="champ-big champ-s1" viewBox="0 0 64 64"'),
        s.slice(0, 80));
    assert(s.includes('>1</text>'));
    assert(s.includes('champ-s1'));
    assert(s.endsWith('</svg>'));
  },
  'svg(8): the demon\'s octagon, the rays turning on the page\'s clock': () => {
    const s = C.svg(8);
    assert(s.includes('M32 13 44 18 50 31 45 44 32 51 19 44 14 31 20 18z'));
    assert(
        /<g class="ch-rays" style="animation-delay:-\d+ms"/.test(s),
        'no ch-rays with a negative delay');
  },
  'svg: rays from stage 4 (5 wins) on, none at 2 wins': () => {
    assert(C.svg(5).includes('ch-rays'));
    assert(!C.svg(2).includes('ch-rays'));
  },
  'svg: nothing below one win': () => {
    assert.strictEqual(C.svg(0), '');
    assert.strictEqual(C.svg(undefined), '');
  },
  'ids: unique per call, every url(#x) names an id in its own drawing': () => {
    const a = C.svg(3);
    const b = C.svg(3);
    const all = ids(a + b);
    assert(all.length >= 6, 'only ' + all.length + ' ids');
    assert.strictEqual(
        new Set(all).size, all.length, 'an id twice: ' + all.join(' '));
    for (const n of [1, 2, 3, 5, 8, 12]) {
      const s = C.svg(n);
      const own = new Set(ids(s));
      for (const r of refs(s)) {
        assert(
            own.has(r),
            'svg(' + n + '): url(#' + r + ') names no id of its own');
      }
    }
  },
  'img(4): the small drawing as an <img>, stage 3, no text of its own': () => {
    const i = C.img(4);
    assert(i.startsWith('<img class="champ champ-s3"'), i.slice(0, 60));
    assert(i.includes(' alt=""'));
    const s = src(i);
    assert(
        s.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'),
        s.slice(0, 60));
    assert(s.includes('width="30" height="24"'));
    assert(s.includes('viewBox="0 0 30 24"'));
    assert(s.includes('>4</text>'));
    const own = new Set(ids(s));
    for (const r of refs(s)) {
      assert(own.has(r), 'url(#' + r + ') names no id of its own');
    }
  },
  'img: the same string for the same number, nothing below one win': () => {
    assert.strictEqual(C.img(4), C.img(4));
    assert.strictEqual(C.img(0), '');
  },
  'img(12): stage 5, the number 12': () => {
    const i = C.img(12);
    assert(i.includes('champ-s5'));
    assert(src(i).includes('>12</text>'));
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
