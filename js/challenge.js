/**
 * @fileoverview APEX weekly challenge (WOCHE): one fixed track, bike and sky a
 * week, from a list of 16 that starts over at its end.
 *
 * A week starts Monday 00:00 Europe/Berlin, with summer time. Week 0 is the
 * one from Monday 14.12.2026 (ISO KW 51); a week before it is a test week
 * (index < 0: the list runs, the card says TESTWOCHE, it never makes a win).
 * Only this module computes weeks, and with no Intl: Berlin is UTC+1, and
 * UTC+2 under the EU rule, from the last Sunday of March 01:00 UTC to the last
 * Sunday of October 01:00 UTC. The server's clock decides the week; the
 * browser computes one itself only when offline.
 * No DOM: the browser loads it after core.js; Node loads it for the server
 * (api/_lib.js) and tools/ui/challenge.test.js.
 */
(function(root) {
'use strict';
const AX = root.AX;

// The weeks' combinations, index 0 the week from 14.12.2026. sky is one of
// S.sky ('violet' evening sun, 'blue' clear, 'rain' wet). Week 0 was moved
// from 28.12.2026 to 14.12.2026 with the list turned by two, so every
// calendar week kept its combination.
const LIST = [
  ['capovento', 'saetta', 'blue'],
  ['mesaroja', 'terra', 'violet'],
  ['capovento', 'corsa', 'violet'],
  ['kesselberg', 'duetto', 'blue'],
  ['waldring', 'fumo', 'violet'],
  ['mesaroja', 'strada', 'rain'],
  ['waldmoto', 'supermoto', 'violet'],
  ['pass', 'saetta', 'blue'],
  ['capovento', 'tempesta', 'rain'],
  ['waldring', 'corsa', 'blue'],
  ['oberjoch', 'terra', 'violet'],
  ['mesaroja', 'fumo', 'violet'],
  ['waldmoto', 'duetto', 'blue'],
  ['pass', 'rally', 'violet'],
  ['waldring', 'tempesta', 'rain'],
  ['kesselberg', 'strada', 'violet'],
].map(([track, bike, sky]) => Object.freeze({track, bike, sky}));
// Shared by every week, the server's and the browser's: nobody changes it
// in passing.
Object.freeze(LIST);
// Monday 14.12.2026 00:00 in Berlin (winter time): the start of week 0.
const EPOCH = Date.UTC(2026, 11, 13, 23);
const DAY = 86400000;
const HOUR = 3600000;
// The same Monday as a day number of the wall clock.
const DAY0 = Date.UTC(2026, 11, 14) / DAY;

// The last Sunday of a month (0-based) at 01:00 UTC: when summer time
// starts (March) and ends (October).
const lastSunday = (y, m) => {
  const d = Date.UTC(y, m + 1, 0);
  return d - new Date(d).getUTCDay() * DAY + HOUR;
};
const offset = (t) => {
  const y = new Date(t).getUTCFullYear();
  return t >= lastSunday(y, 2) && t < lastSunday(y, 9) ? 2 * HOUR : HOUR;
};
// A day number of Berlin's wall clock -> the UTC ms of its 00:00: day * DAY
// less 1 or 2 hours. For a Monday the clocks last changed on the Sunday at
// 01:00 UTC, 21 hours or more before, so the offset at day * DAY - 1 h is
// the one at that midnight.
const midnight = (day) => day * DAY - offset(day * DAY - HOUR);
const comboOf = (index) => LIST[AX.mod(index, LIST.length)];

const Challenge = {
  LIST,
  EPOCH,
  /**
   * The week an instant falls in.
   * @param {number} t The instant [ms since the epoch].
   * @return {!Object} The week, as at() returns it.
   */
  week(t) {
    return Challenge.at(
        Math.floor((Math.floor((t + offset(t)) / DAY) - DAY0) / 7));
  },
  /**
   * A week by its index.
   * @param {number} index The week index (0 the week from 14.12.2026,
   *     negative a test week).
   * @return {{index: number, kw: number, year: number, test: boolean,
   *     start: number, end: number, combo: !Object}} kw and year are the ISO
   *     week of its Monday (the week of that Monday's Thursday); start and
   *     end the UTC ms of this Monday 00:00 and the next one in Berlin.
   */
  at(index) {
    const monday = DAY0 + 7 * index;
    const thursday = new Date((monday + 3) * DAY);
    const year = thursday.getUTCFullYear();
    const kw = Math.floor((monday + 3 - Date.UTC(year, 0, 1) / DAY) / 7) + 1;
    return {
      index,
      kw,
      year,
      test: index < 0,
      start: midnight(monday),
      end: midnight(monday + 7),
      combo: comboOf(index),
    };
  },
  /**
   * The weather of a week's combination.
   * @param {?Object} combo An entry of LIST.
   * @return {string} 'wet' in the rain, 'dry' otherwise.
   */
  weather(combo) {
    return AX.weatherOf(combo && combo.sky);
  },
  /**
   * Whether a run's track, bike and weather are the week's. index must be
   * a whole number: nothing is coerced, this is the server's gate.
   * @param {*} index The week index.
   * @param {string} track
   * @param {string} bike
   * @param {string} weather 'wet' or 'dry'.
   * @return {boolean}
   */
  matches(index, track, bike, weather) {
    const c = Number.isInteger(index) && comboOf(index);
    return !!c && c.track === track && c.bike === bike &&
        Challenge.weather(c) === weather;
  },
  /**
   * The time left in days, hours and minutes, the minutes rounded up; all
   * zero once it is up.
   * @param {number} ms The time left [ms].
   * @return {{d: number, h: number, m: number}}
   */
  left(ms) {
    if (!(ms > 0)) return {d: 0, h: 0, m: 0};
    const n = Math.ceil(ms / 60000);
    return {d: Math.floor(n / 1440), h: Math.floor(n / 60) % 24, m: n % 60};
  },
};
AX.Challenge = Challenge;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
