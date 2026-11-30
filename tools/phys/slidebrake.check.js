/* Braking straight beats braking in a slide (Benedikt, 2026-11-30): upright and straight the bike stops at least 10 % harder than with
   the rear sliding sideways. Before, the slide braked 5 - 17 % HARDER: the rear kept its full braking while its grip went sideways as
   well, more than one tyre has. Straight braking - and so the braking points and the AI - stays exactly as it was.
   The cases are the catalogue's keysBrake (tools/phys/manoeuvres.js): on the keys, no aids, full brake from 30 m/s after a second on the
   throttle; 'held' steers into it and holds it (a slide of about 35 degrees), 'taps' taps the steering (about 20 degrees).
     node tools/phys/slidebrake.check.js */
'use strict';
const assert = require('assert');
const { M } = require('./manoeuvres.js');
const BIKES = ['corsa', 'strada', 'saetta', 'fumo', 'duetto', 'supermoto', 'rally'];
// straight braking as it was before the change (the catalogue at 1b57923): it must not move
const STRAIGHT = { corsa: 14.2, strada: 14.6, saetta: 14.6, fumo: 13.7, duetto: 14.5, supermoto: 15.8, rally: 14.5 };

const res = {};
for (const b of BIKES) { const k = M.keysBrake('alt', b); res[b] = { straight: k.straight30.decel, held: k.held30.decel, taps: k.taps30.decel, slide: k.held30.slide, crash: k.held30.crash || k.taps30.crash }; }
console.log(JSON.stringify(res));
for (const b of BIKES) {
  const r = res[b];
  assert.strictEqual(r.straight, STRAIGHT[b], b + ': straight braking as before (' + r.straight + ')');
  assert(r.straight >= 1.1 * r.held, b + ': straight brakes at least 10 % harder than a held slide (' + r.straight + ' vs ' + r.held + ')');
  assert(r.straight >= r.taps, b + ': ... and no worse than a tapped one (' + r.straight + ' vs ' + r.taps + ')');
  assert(r.slide >= 25 && !r.crash, b + ': the slide is still there, and still rideable (' + r.slide + ' deg, ' + JSON.stringify(r.crash) + ')');
}
console.log('slide braking checks passed');
