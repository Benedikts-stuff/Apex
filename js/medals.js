/**
 * @fileoverview APEX medal times and ranks.
 *
 * One par time per bike and track: the clean AI runs of
 * tools/circuit/ai.check.js (dry, grid to line or finish, rounded up to
 * 0.5 s; the TERRA's re-derived after its lean went to 53 degrees). Par is
 * scaled by how fast a good rider is against the AI on that kind of track
 * (PACE), and every tier is a fixed share of that pace, so a Gold on the Pass
 * and one on Oberjoch ask the same of a rider. Measured against the live
 * boards (tools/medals/calibrate.js): the AI leaves more on the table on the
 * circuits (the best riders' bests 0.79-0.82 of par) than on the open roads
 * (0.87-0.89).
 *
 * The ranks (Design G): a rider's best tier on each track (any bike, any
 * weather, any aids), counted over the tracks.
 *
 * No DOM: the browser loads it after core.js; Node loads it for the server
 * (api/_lib.js) and tools/ui/medals.test.js.
 */
(function(root) {
'use strict';
const AX = root.AX;

// Par on the Pass (the first track); a track without an entry in PAR_TRACK
// uses these too.
const PAR = {
  corsa: 73.5,
  strada: 74.5,
  saetta: 74.3,
  fumo: 73.0,
  duetto: 79.5,
  supermoto: 77.0,
  rally: 85.0,
  terra: 79,
  tempesta: 72.0,
};
const PAR_TRACK = {
  waldring: {
    corsa: 74,
    strada: 75,
    saetta: 74.5,
    fumo: 72.5,
    duetto: 80.5,
    supermoto: 83,
    rally: 88.5,
    terra: 81.5,
    tempesta: 71.5,
  },
  waldmoto: {
    corsa: 54.5,
    strada: 55,
    saetta: 55,
    fumo: 53.5,
    duetto: 58.5,
    supermoto: 58.5,
    rally: 63.5,
    terra: 59,
    tempesta: 53,
  },
  capovento: {
    corsa: 82,
    strada: 82,
    saetta: 82,
    fumo: 80,
    duetto: 88.5,
    supermoto: 90.5,
    rally: 97,
    terra: 89.5,
    tempesta: 78.5,
  },
  mesaroja: {
    corsa: 83,
    strada: 85,
    saetta: 83.5,
    fumo: 81.5,
    duetto: 90,
    supermoto: 91.5,
    rally: 99,
    terra: 91.5,
    tempesta: 80.5,
  },
  downs: {
    corsa: 91,
    strada: 91.5,
    saetta: 91,
    fumo: 88.5,
    duetto: 98.5,
    supermoto: 100.5,
    rally: 108.5,
    terra: 99.5,
    tempesta: 87.5,
  },
  kesselberg: {
    corsa: 141.5,
    strada: 145,
    saetta: 144,
    fumo: 141.5,
    duetto: 155,
    supermoto: 150,
    rally: 166.5,
    terra: 154.5,
    tempesta: 139,
  },
  oberjoch: {
    corsa: 182.5,
    strada: 188,
    saetta: 186.5,
    fumo: 183,
    duetto: 200.5,
    supermoto: 189.5,
    rally: 212,
    terra: 199,
    tempesta: 179.5,
  },
};
// A good rider's pace as a share of the AI's par: PACE_TRACK for the open
// roads, PACE for every other track (the circuits, and any new one).
const PACE = 0.85;
const PACE_TRACK = {
  pass: 0.92,
  kesselberg: 0.92,
  oberjoch: 0.92,
};
// The tiers as a share of that pace. Gold / Silver / Bronze round up to
// 0.1 s, Alien rounds down; a time counts when t <= the threshold.
const GAP = {
  a: 0.93,
  g: 1.03,
  s: 1.12,
  b: 1.30,
};
const up = (x) => Math.ceil(x * 10 - 1e-6) / 10;
const down = (x) => Math.floor(x * 10 + 1e-6) / 10;
const ORDER = {
  b: 1,
  s: 2,
  g: 3,
  a: 4,
};
const NEXT = {
  b: 's',
  s: 'g',
  g: 'a',
};

/** Medal times, tiers and ranks; published as AX.Medals. */
const Medals = {
  PAR,
  PAR_TRACK,
  PACE,
  PACE_TRACK,
  GAP,
  ORDER,
  RANKS: ['beginner', 'intermediate', 'expert', 'alien'],
  /**
   * The AI's par time for a bike on a track (75 s for an unknown bike).
   * @param {string} bike Bike id.
   * @param {string} track Track id.
   * @return {number} Par time [s].
   */
  par(bike, track) {
    return (PAR_TRACK[track] && PAR_TRACK[track][bike]) || PAR[bike] || 75;
  },
  /**
   * A good rider's pace on a track as a share of par.
   * @param {string} track Track id.
   * @return {number} The share, e.g. 0.85.
   */
  pace(track) {
    return PACE_TRACK[track] || PACE;
  },
  /**
   * The medal thresholds for a bike on a track.
   * @param {string} bike Bike id.
   * @param {string} track Track id.
   * @return {{a: number, g: number, s: number, b: number}} Threshold times
   *     [s] for Alien, Gold, Silver and Bronze.
   */
  times(bike, track) {
    const p = Medals.par(bike, track) * Medals.pace(track);
    return {
      a: down(p * GAP.a),
      g: up(p * GAP.g),
      s: up(p * GAP.s),
      b: up(p * GAP.b),
    };
  },
  /**
   * The best tier a time earns.
   * @param {string} bike Bike id.
   * @param {string} track Track id.
   * @param {number} t Lap or run time [s].
   * @return {?string} 'a' (Alien), 'g', 's', 'b', or null for no medal.
   */
  tier(bike, track, t) {
    const m = Medals.times(bike, track);
    return t <= m.a ? 'a' :
        t <= m.g    ? 'g' :
        t <= m.s    ? 's' :
        t <= m.b    ? 'b' :
                      null;
  },
  /**
   * The best tier on each track from a rider's runs (any bike, weather,
   * aids).
   * @param {?Array<!Object>} runs Runs as {track, bike, time}.
   * @return {!Object<string, string>} Track id to 'a' | 'g' | 's' | 'b'.
   */
  tiers(runs) {
    const o = {};
    for (const r of runs || []) {
      const k = r && Number.isFinite(r.time) ?
          Medals.tier(r.bike, r.track, r.time) :
          null;
      if (k && (!o[r.track] || ORDER[k] > ORDER[o[r.track]])) o[r.track] = k;
    }
    return o;
  },
  /**
   * The rank from those tiers: Alien = alien on 3 tracks, Expert = gold or
   * better on 5, Intermediate = silver or better on 4, else Beginner.
   * @param {?Object<string, string>} tiers Track id to tier, from tiers().
   * @return {string} One of RANKS.
   */
  rank(tiers) {
    const v = Object.values(tiers || {});
    const n = (min) => v.filter((k) => ORDER[k] >= min).length;
    return n(4) >= 3 ? 'alien' :
        n(3) >= 5    ? 'expert' :
        n(2) >= 4    ? 'intermediate' :
                       'beginner';
  },
  /**
   * The next tier above a best time on this bike and track, its time and
   * how far off. Without a time: Bronze; past Alien: null.
   * @param {string} bike Bike id.
   * @param {string} track Track id.
   * @param {number=} t The rider's best time [s], if any.
   * @return {?{tier: string, time: number, gap: ?number}} The next tier,
   *     its threshold [s] and the gap to it [s] (null without a time).
   */
  next(bike, track, t) {
    const k = Number.isFinite(t) ? Medals.tier(bike, track, t) : null;
    const nx = k ? NEXT[k] : 'b';
    if (!nx) return null;
    const time = Medals.times(bike, track)[nx];
    return {
      tier: nx,
      time,
      gap: Number.isFinite(t) ? Math.round((t - time) * 100) / 100 : null,
    };
  },
};
AX.Medals = Medals;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
