/**
 * @fileoverview Tests the keys of local records (AX.recKey), per track and
 * bike. Old tracks keep their keys exactly; a real road's key carries its
 * track print, and so does a circuit with its own kerbs (def.kerbs: Capo
 * Vento, Mesa Roja, Il Tuffo reshaped).
 *
 *     node tools/realroad/test/reckey.test.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const lib = require(path.join(ROOT, 'api/_lib.js'));
const AX = lib.AX;
require(path.join(ROOT, 'js/replay.js'));
// The key as js/game.js made it before track prints.
const OLD = (track, bike, weather) => 'apex2_best_' + track + '_' + bike +
    (track === 'pass' ? '_v2' : '') + (weather === 'wet' ? '_wet' : '');
const bikes = Object.keys(AX.BIKES);
let n = 0;
const byPrint = (id) => !!(AX.TRACKS[id].real || AX.TRACKS[id].kerbs);
for (const id of Object.keys(AX.TRACKS)) {
  if (byPrint(id)) continue;
  for (const b of bikes) {
    for (const w of ['dry', 'wet', undefined]) {
      assert.strictEqual(AX.recKey(id, b, w, () => {
        throw new Error('an old track must not ask for a print');
      }), OLD(id, b, w));
      n++;
    }
  }
}
assert.ok(n > 0 && AX.TRACKS.pass && AX.TRACKS.waldring);
const real = Object.keys(AX.TRACKS).filter(byPrint);
assert.ok(
    Object.keys(AX.TRACKS).filter((id) => AX.TRACKS[id].real).length >= 2,
    'both real roads are known');
assert.ok(
    real.includes('capovento') && real.includes('mesaroja'),
    'the kerbed circuits are keyed by print');
for (const id of real) {
  const p = AX.trackPrint(new AX.Track(id));
  const k1 = AX.recKey(id, 'strada', 'dry', () => p);
  const k2 = AX.recKey(id, 'strada', 'dry', () => 'ffffffffffffffff');
  assert.notStrictEqual(k1, OLD(id, 'strada', 'dry'));
  assert.notStrictEqual(k1, k2, id + ': a changed print changes the key');
  assert.strictEqual(
      k1, AX.recKey(id, 'strada', 'dry', () => p), 'stable for one print');
  assert.ok(AX.recKey(id, 'strada', 'wet', () => p).endsWith('_wet'));
}
console.log(
    'reckey ok: ' + n + ' old-track keys identical, ' + real.length +
    ' tracks keyed by print (' + real.join(', ') + ')');
