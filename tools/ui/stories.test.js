/**
 * @fileoverview Tests for js/stories.js: a short story for each track (the
 * card's line and the loading screen's few sentences, de and en).
 *
 * Runs in Node, no browser. Exits with 1 if any test fails:
 *
 *     node tools/ui/stories.test.js
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/track.js'));
require(path.resolve(__dirname, '../../js/stories.js'));
const AX = globalThis.AX;
const S = AX.TRACK_STORY;
const T = {
  'AX.TRACK_STORY exists': () => assert(S && typeof S === 'object'),
  'every track in TRACK_ORDER has a line and a story in de and en, not empty':
      () => {
        for (const id of AX.TRACK_ORDER) {
          for (const k of ['line', 'story']) {
            for (const l of ['de', 'en']) {
              const t = S[id] && S[id][k] && S[id][k][l];
              assert(
                  typeof t === 'string' && t.trim().length > 0,
                  id + '.' + k + '.' + l);
            }
          }
        }
      },
  'every line is at most 70 characters': () => {
    for (const id of AX.TRACK_ORDER) {
      for (const l of ['de', 'en']) {
        assert(
            S[id].line[l].length <= 70,
            id + ' ' + l + ': ' + S[id].line[l].length);
      }
    }
  },
  'every story is at most 420 characters': () => {
    for (const id of AX.TRACK_ORDER) {
      for (const l of ['de', 'en']) {
        assert(
            S[id].story[l].length <= 420,
            id + ' ' + l + ': ' + S[id].story[l].length);
      }
    }
  },
  'no entry for a track that does not exist': () => {
    for (const id of Object.keys(S)) {
      assert(AX.TRACK_ORDER.includes(id), id);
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
