/**
 * @fileoverview How the medal tiers and ranks (js/medals.js) sit against the
 * real riders on the live boards.
 *
 * Reads every track's board (GET /api/board?track=..&bike=all: the best 50
 * per track, each player's best per bike and weather), then prints per rider
 * the best tier on each track, the rank it gives, and how far each track's
 * Alien is (in s and %, the best bike there).
 *
 * Use it to tune PACE / GAP in js/medals.js once enough people have ridden.
 * The aim: Alien just within reach of the best rider on 1-3 tracks; casual
 * riders with the aids on get Bronze.
 *
 *     node tools/medals/calibrate.js https://<the game's address>
 *
 * (the address without /api)
 */
'use strict';
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/medals.js'));
const {Medals} = globalThis.AX;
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
const base = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error(
      'usage: node tools/medals/calibrate.js https://<the game\'s address>');
  process.exit(2);
}

(async () => {
  const rows = [];
  for (const t of TRACKS) {
    const r = await fetch(base + '/api/board?track=' + t + '&bike=all');
    if (!r.ok) {
      console.error(t + ': HTTP ' + r.status);
      continue;
    }
    const j = await r.json();
    for (const x of j.rows || []) {
      rows.push({
        track: t,
        name: x.name,
        bike: x.bike,
        weather: x.weather,
        time: x.time,
        level: x.level,
        when: String(x.when || '').slice(0, 10),
      });
    }
  }
  console.log(
      rows.length + ' rows on ' + TRACKS.length +
      ' tracks (names are not unique: one name may be several players)');
  console.log(
      'PACE ' + Medals.PACE + ' (roads ' + JSON.stringify(Medals.PACE_TRACK) +
      '), GAP ' + JSON.stringify(Medals.GAP) + '\n');
  const by = {};
  for (const x of rows) {
    (by[x.name] = by[x.name] || []).push(x);
  }
  const out = Object.entries(by).map(
      ([name, xs]) => ({name, xs, tiers: Medals.tiers(xs), n: xs.length}));
  out.sort(
      (p, q) => Medals.RANKS.indexOf(Medals.rank(q.tiers)) -
              Medals.RANKS.indexOf(Medals.rank(p.tiers)) ||
          q.n - p.n);
  for (const o of out) {
    console.log(
        o.name.padEnd(18) + Medals.rank(o.tiers).toUpperCase().padEnd(14) +
        TRACKS.map((t) => t + ':' + (o.tiers[t] || '-')).join(' '));
    const toAlien = TRACKS
                        .map((t) => {
                          let best = null;
                          for (const x of o.xs.filter((q) => q.track === t)) {
                            const a = Medals.times(x.bike, t).a;
                            const d = x.time - a;
                            if (!best || d < best.d) {
                              best = {d, pct: d / a * 100, bike: x.bike};
                            }
                          }
                          return best ? t + ' ' +
                                  (best.d <= 0 ? 'IN' :
                                                 '+' + best.d.toFixed(1) +
                                           's/' + best.pct.toFixed(1) + '%') +
                                  ' (' + best.bike + ')' :
                                        null;
                        })
                        .filter(Boolean);
    console.log(''.padEnd(18) + 'to Alien: ' + toAlien.join(', '));
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
