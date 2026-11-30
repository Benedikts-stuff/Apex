/* Braking upright and straight gets 10 % more (Benedikt, 2026-11-30): the slide brakes as it did before b0636ea - its braking taken away
   (SLIDE_BRAKE) made it feel like sliding on ice - and braking upright, the rear not sliding, stops 10 % harder than it used to.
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
  assert(Math.abs(r.held - HELD[b]) <= 0.5, b + ': a held slide brakes as before (' + r.held + ', before ' + HELD[b] + '; its first 0.4 s are braked straight, with the bonus)');
  assert(r.slide >= 25 && !r.crash, b + ': the slide is still there, and nothing falls (' + r.slide + ' deg, ' + JSON.stringify(r.crash) + ')');
}
console.log('slide braking checks passed');
