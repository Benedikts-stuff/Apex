/**
 * @fileoverview The race rider (AX.RaceRider, js/ai.js), without a browser:
 *
 *     node tools/circuit/race_ai.check.js [track ...]   (default: all)
 *
 * - alone, on every bike and at the paces of the easiest and the hardest AI
 *   level (dry), and in the wet on three bikes: no crash, hardly any
 *   grass (MAX_GRASS);
 * - it does not weave: on the straights its lean swings round the one its
 *   line needs there (by more than 5 deg) at most MAX_SWINGS times in 10 s
 *   (the old AIRider: 4 to 11);
 * - eight of them race on the STRADA: at most MAX_FALLS crashes, and with a
 *   far slower rider (AIRider, as a stand-in for a player) near the front,
 *   nobody brings him down.
 *
 * One track takes some 10 s: run several side by side, one process each.
 * Exit 1 when something fails.
 */
'use strict';
const L = require('../phys/lib.js');
const {AX, H, DEG} = L;
require('../../tracks/roads.js');

const MAX_SWINGS = 3.5;
const MAX_FALLS = 3;
// Seconds off the road alone: in the wet the STRADA brushes the verge of the
// Schwarzhornpass once, for 0.7 s.
const MAX_GRASS = 1;
// DIFF in js/game.js: the slowest of the first level, the fastest of the last.
const PACES = [0.705, 1];
const TRACKS = [
  'downs',
  'capovento',
  'waldring',
  'mesaroja',
  'waldmoto',
  'pass',
  'kesselberg',
  'oberjoch',
];
const ids = process.argv.length > 2 ? process.argv.slice(2) : TRACKS;
let bad = 0;
const say = (ok, text) => {
  if (!ok) bad++;
  console.log((ok ? 'ok    ' : 'FAIL  ') + text);
};
const onGrass = (b) => b.surf === AX.SURF.GRASS || b.surf === AX.SURF.GRAVEL;
const through = (b, t) => t.open ? b.sPrev >= t.finishS : b.lap >= 2;

/**
 * One bike alone: from the grid through two laps (an open road: to the top).
 * @param {!Object} t The track.
 * @param {string} bike Bike id.
 * @param {number} pace The rider's pace.
 * @param {string} weather 'dry' or 'wet'.
 */
function alone(t, bike, pace, weather) {
  const b =
      new AX.Bike(AX.BIKES[bike], t, {assist: AX.AI_STYLE_ASSIST, weather});
  b.placeOnGrid(0);
  let falls = 0;
  b.onCrash = () => falls++;
  const ai = new AX.RaceRider(b, t, pace, 107);
  let grass = 0;
  let straight = 0;
  let swings = 0;
  let dir = 0;
  let far = 0;
  let i = 0;
  for (; i * H < 400 && !through(b, t); i++) {
    b.step(H, ai.update(H, [b], i * H));
    if (onGrass(b)) grass += H;
    let calm = b.speed > 14 && !b.crashed;
    for (let o = -30; calm && o < b.speed * 1.2 / t.ds; o += 3) {
      const k = ai.line.k[t.wr(b.idx + o)];
      calm = Math.abs(k) * b.speed * b.speed < 2.5;
    }
    const need = Math.atan(ai.line.k[b.idx] * b.speed * b.speed / AX.G);
    const lean = (b.lean - need) * DEG;
    if (!calm) {
      dir = 0;
      far = lean;
      continue;
    }
    straight += H;
    const way = Math.sign(lean - far);
    if (way === dir) {
      far = lean;
    } else if (Math.abs(lean - far) > 5) {
      if (dir) swings++;
      dir = way;
      far = lean;
    }
  }
  const rate = straight > 8 ? swings / straight * 10 : 0;
  const best = t.open ? i * H : b.bestLap;
  say(through(b, t) && !falls && grass < MAX_GRASS && rate <= MAX_SWINGS,
      `${t.id || t.def.id || ''} ${bike} ${weather} pace ${pace}: ` +
          `${best.toFixed(2)} s, falls ${falls}, grass ${
              grass.toFixed(1)} s, ` +
          `swings ${rate.toFixed(1)} in 10 s`);
}

/**
 * Eight in a race on the STRADA, three laps (an open road: to the top).
 * @param {!Object} t The track.
 * @param {boolean} human With the slow stand-in second on the grid.
 */
function race(t, human) {
  const bikes = [];
  const riders = [];
  let falls = 0;
  let down = 0;
  for (let k = 0; k < 8; k++) {
    const b = new AX.Bike(AX.BIKES.strada, t, {assist: AX.AI_STYLE_ASSIST});
    b.placeOnGrid(k);
    const slow = human && k === 1;
    b.onCrash = () => {
      falls++;
      if (slow) down++;
    };
    bikes.push(b);
    riders.push(
        slow ? new AX.AIRider(b, t, 0.88, 5) :
               new AX.RaceRider(b, t, 1 - 0.01 * k, 100 + k * 31));
  }
  const done = (b) => t.open ? b.sPrev >= t.finishS : b.lap >= 3;
  for (let i = 0; i * H < 420 && !bikes.every(done); i++) {
    for (let k = 0; k < 8; k++) {
      bikes[k].finished = done(bikes[k]);
      bikes[k].step(H, riders[k].update(H, bikes, i * H));
    }
    for (let a = 0; a < 8; a++) {
      for (let c = a + 1; c < 8; c++) {
        AX.collideBikes(bikes[a], bikes[c]);
      }
    }
  }
  say(falls <= MAX_FALLS && !down && bikes.every(done),
      `${t.id || t.def.id || ''} race of eight` +
          `${human ? ' with a slow one' : ''}: falls ${falls}` +
          `${human ? ', his ' + down : ''}`);
}

for (const id of ids) {
  const t = L.track(id);
  t.id = t.id || id;
  for (const bike of AX.BIKE_ORDER) {
    for (const pace of PACES) {
      alone(t, bike, pace, 'dry');
    }
  }
  for (const bike of ['strada', 'corsa', 'terra']) {
    alone(t, bike, 1, 'wet');
  }
  race(t, false);
  race(t, true);
}
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
