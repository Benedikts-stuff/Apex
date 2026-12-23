/**
 * @fileoverview Checks the track pictures on FAHREN's track card.
 *
 * Each of the 8 tracks has assets/tracks/<id>.webp, rendered from the game by
 * tools/ui/trackshots.mjs: a real WebP (RIFF....WEBP), 640 x 360, at most
 * 120 000 bytes. The card asks for it (its id in TRACK_PICS, js/game.js);
 * tools/ui/trackshots.json holds the camera spot it was rendered from.
 *
 *     node tools/ui/trackimg.test.js    (exit 1 if a test fails)
 */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const IDS = [
  'waldmoto',
  'waldring',
  'pass',
  'mesaroja',
  'downs',
  'capovento',
  'kesselberg',
  'oberjoch',
];
const file = (id) => path.join(ROOT, 'assets/tracks', id + '.webp');
// A WebP's [width, height] from its first chunk: VP8 (lossy), VP8L
// (lossless) or VP8X (extended); null for another chunk.
function webpSize(b) {
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8 ') {
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  }
  if (kind === 'VP8L') {
    const v = b.readUInt32LE(21);
    return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1];
  }
  if (kind === 'VP8X') {
    return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  }
  return null;
}
const T = {};
for (const id of IDS) {
  T[id + '.webp: there, RIFF/WEBP, 640 x 360, at most 120 000 bytes'] = () => {
    assert(fs.existsSync(file(id)), 'missing: assets/tracks/' + id + '.webp');
    const b = fs.readFileSync(file(id));
    assert.strictEqual(b.toString('ascii', 0, 4), 'RIFF', 'no RIFF header');
    assert.strictEqual(b.toString('ascii', 8, 12), 'WEBP', 'no WEBP header');
    assert(b.length <= 120000, b.length + ' bytes');
    assert.deepStrictEqual(webpSize(b), [640, 360]);
  };
}
T['the card asks for all 8 (TRACK_PICS in js/game.js)'] = () => {
  const m = /const TRACK_PICS = \[([^\]]*)\]/.exec(
      fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8'));
  assert(m, 'no TRACK_PICS in js/game.js');
  const ids = [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
  assert.deepStrictEqual(ids.slice().sort(), IDS.slice().sort());
};
T['trackshots.json: a spot for each of the 8 (s, side, h, yawDeg, fov as numbers)'] =
    () => {
      const J = JSON.parse(
          fs.readFileSync(path.join(__dirname, 'trackshots.json'), 'utf8'));
      assert.deepStrictEqual(Object.keys(J).sort(), IDS.slice().sort());
      for (const id of IDS) {
        for (const k of ['s', 'side', 'h', 'yawDeg', 'fov']) {
          assert(Number.isFinite(J[id][k]), id + '.' + k);
        }
      }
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
