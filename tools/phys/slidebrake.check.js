/* Braking upright and straight gets 10 % more (Benedikt, 2026-11-30), and the slide gives up a little of its braking (27 %, SLIDE_BRAKE):
   in a slide the rear tyre's sideways force slows the bike as well, on top of its full braking - more than one tyre has. Taking away
   46 % of the braking (b0636ea) made the slide feel like ice; with 27 % straight braking stays 5 - 10 % ahead (the rally 19 %).
   The cases are the catalogue's keysBrake (tools/phys/manoeuvres.js): on the keys, no aids, full brake from 30 m/s after a second on the
   throttle; 'straight' keeps it straight, 'held' steers into it and holds it (a slide of about 35 degrees), 'taps' taps the steering.
     node tools/phys/slidebrake.check.js */
'use strict';
const assert = require('assert');
const { M } = require('./manoeuvres.js');
const BIKES = ['corsa', 'strada', 'saetta', 'fumo', 'duetto', 'supermoto', 'rally'];
// before either change (the catalogue at 1b57923): straight and a held slide [m/s^2]
const STRAIGHT = { corsa: 14.2, strada: 14.6, saetta: 14.6, fumo: 13.7, duetto: 14.5, supermoto: 15.8, rally: 14.5 };
const HELD = { corsa: 16.6, strada: 16.7, saetta: 16.8, fumo: 15.7, duetto: 16.2, supermoto: 17.7, rally: 15.2 };

const res = {};
for (const b of BIKES) { const k = M.keysBrake('alt', b); res[b] = { straight: k.straight30.decel, held: k.held30.decel, slide: k.held30.slide, crash: k.straight30.crash || k.held30.crash || k.taps30.crash }; }
console.log(JSON.stringify(res));
for (const b of BIKES) {
  const r = res[b], want = STRAIGHT[b] * 1.1;
  assert(Math.abs(r.straight - want) <= 0.25, b + ': straight braking 10 % harder than before (' + r.straight + ', want ' + want.toFixed(1) + ')');
  assert(r.straight >= 1.03 * r.held && r.straight <= (b === 'rally' ? 1.22 : 1.12) * r.held, b + ': straight brakes a few per cent harder than a held slide - the rally more: it always gained least from sliding (' + r.straight + ' vs ' + r.held + ')');
  assert(r.held >= 0.85 * HELD[b], b + ': ... and the slide still bites - no ice (' + r.held + ', before ' + HELD[b] + ')');
  assert(r.slide >= 25 && !r.crash, b + ': the slide is still there, and nothing falls (' + r.slide + ' deg, ' + JSON.stringify(r.crash) + ')');
}
console.log('slide braking checks passed');
