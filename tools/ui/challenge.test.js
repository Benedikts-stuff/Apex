/**
 * @fileoverview Tests for js/challenge.js, the weekly challenge (WOCHE): the
 * list of the weeks' combinations and the week math.
 *
 * A week starts Monday 00:00 Europe/Berlin, with summer time; week 0 is the
 * one from Monday 14.12.2026, a week before it is a test week (index < 0).
 * Intl is only the oracle here: the module itself uses none. Runs in Node, no
 * browser; exits with 1 if any test fails:
 *
 *     node tools/ui/challenge.test.js
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/track.js'));
// The real roads: the Kesselberg and Oberjoch are in the list.
require(path.resolve(__dirname, '../../tracks/roads.js'));
require(path.resolve(__dirname, '../../js/challenge.js'));
const AX = globalThis.AX;
const C = AX.Challenge;
const DAY = 86400000;
const HOUR = 3600000;
const WEEK = 7 * DAY;
const combo = (track, bike, sky) => ({track, bike, sky});
// Berlin's wall clock for an instant, from Intl.
const FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const berlin = (t) => {
  const p = {};
  for (const x of FMT.formatToParts(t)) {
    p[x.type] = x.value;
  }
  return {
    date: Date.UTC(+p.year, +p.month - 1, +p.day),
    wd: p.weekday,
    h: +p.hour,
    mi: +p.minute,
  };
};
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const T = {
  'week 0: Monday 14.12.2026 00:00 in Berlin (23:00 UTC the day before) to the next Monday, KW 51 of 2026, capovento / saetta / blue':
      () => {
        const t = Date.parse('2026-12-13T23:00:00Z');
        assert.strictEqual(C.EPOCH, t);
        assert.deepStrictEqual(C.week(t), {
          index: 0,
          kw: 51,
          year: 2026,
          test: false,
          start: t,
          end: Date.parse('2026-12-20T23:00:00Z'),
          combo: combo('capovento', 'saetta', 'blue'),
        });
      },
  'now (Thursday 17.12.2026): week 0, not a test week, capovento / saetta / blue':
      () => {
        const w = C.week(Date.parse('2026-12-17T12:00:00Z'));
        assert.strictEqual(w.index, 0);
        assert.strictEqual(w.kw, 51);
        assert.strictEqual(w.test, false);
        assert.deepStrictEqual(w.combo, combo('capovento', 'saetta', 'blue'));
        assert.strictEqual(w.start, C.EPOCH);
      },
  'the last minute and ms before week 0: index -1, KW 50, a test week, LIST[15]':
      () => {
        for (const at of ['2026-12-13T22:59:00Z', '2026-12-13T22:59:59.999Z']) {
          const w = C.week(Date.parse(at));
          assert.strictEqual(w.index, -1, at);
          assert.strictEqual(w.kw, 50, at);
          assert.strictEqual(w.year, 2026, at);
          assert.strictEqual(w.test, true, at);
          assert.deepStrictEqual(w.combo, C.LIST[15], at);
          assert.strictEqual(w.end, C.EPOCH, at);
        }
      },
  'KW 52 (the week of 21.12.2026): index 1, mesaroja / terra / violet': () => {
    const w = C.week(Date.parse('2026-12-21T12:00:00Z'));
    assert.strictEqual(w.index, 1);
    assert.strictEqual(w.kw, 52);
    assert.strictEqual(w.test, false);
    assert.deepStrictEqual(w.combo, combo('mesaroja', 'terra', 'violet'));
    assert.strictEqual(w.start, Date.parse('2026-12-20T23:00:00Z'));
  },
  'KW 53 (the week of 28.12.2026): index 2, capovento / corsa / violet, as before week 0 moved':
      () => {
        const w = C.week(Date.parse('2026-12-28T12:00:00Z'));
        assert.strictEqual(w.index, 2);
        assert.strictEqual(w.kw, 53);
        assert.strictEqual(w.year, 2026);
        assert.strictEqual(w.test, false);
        assert.deepStrictEqual(w.combo, combo('capovento', 'corsa', 'violet'));
        assert.strictEqual(w.start, Date.parse('2026-12-27T23:00:00Z'));
        assert.strictEqual(w.end, Date.parse('2027-01-03T23:00:00Z'));
      },
  'KW 1 of 2027: index 3, kesselberg / duetto / blue': () => {
    const w = C.week(Date.parse('2027-01-04T00:00:00Z'));
    assert.strictEqual(w.index, 3);
    assert.strictEqual(w.kw, 1);
    assert.strictEqual(w.year, 2027);
    assert.strictEqual(w.test, false);
    assert.deepStrictEqual(w.combo, combo('kesselberg', 'duetto', 'blue'));
  },
  'summer time starts (28.3.2027): week 15 starts at 22:00 UTC, week 14 is an hour short':
      () => {
        assert.strictEqual(
            C.week(Date.parse('2027-03-28T21:59:59.999Z')).index, 14);
        assert.strictEqual(
            C.week(Date.parse('2027-03-28T22:00:00Z')).index, 15);
        assert.strictEqual(C.at(15).start, Date.parse('2027-03-28T22:00:00Z'));
        const w = C.at(14);
        assert.strictEqual(w.end - w.start, WEEK - HOUR);
      },
  'summer time ends (31.10.2027): week 46 starts at 23:00 UTC, week 45 is an hour long':
      () => {
        assert.strictEqual(
            C.week(Date.parse('2027-10-31T22:59:59.999Z')).index, 45);
        assert.strictEqual(
            C.week(Date.parse('2027-10-31T23:00:00Z')).index, 46);
        assert.strictEqual(C.at(46).start, Date.parse('2027-10-31T23:00:00Z'));
        const w = C.at(45);
        assert.strictEqual(w.end - w.start, WEEK + HOUR);
      },
  'wraps: week 16 rides LIST[0] again, week -17 LIST[15]': () => {
    assert.deepStrictEqual(C.at(16).combo, C.LIST[0]);
    assert.deepStrictEqual(C.at(-17).combo, C.LIST[15]);
  },
  'Intl as the oracle: 3000 instants over 2026-2030, each in the week of its Berlin Monday, which starts at that Monday 00:00':
      () => {
        const from = Date.UTC(2026, 0, 1);
        const to = Date.UTC(2031, 0, 1);
        const MON0 = Date.UTC(2026, 11, 14);
        const offsets = new Set();
        // Instants whose Berlin date is not their UTC date (the offset decides
        // the day).
        let crossed = 0;
        for (let k = 0; k < 3000; k++) {
          const t = Math.round(from + (to - from) * k / 3000);
          const b = berlin(t);
          const at = new Date(t).toISOString();
          const w = C.week(t);
          const monday = b.date - WD.indexOf(b.wd) * DAY;
          assert.strictEqual(w.index, (monday - MON0) / WEEK, at);
          const s = berlin(w.start);
          assert.deepStrictEqual(
              [s.date, s.wd, s.h, s.mi], [monday, 'Mon', 0, 0],
              at + ': start ' + new Date(w.start).toISOString());
          assert(w.start <= t && t < w.end, at);
          offsets.add(AX.mod(b.h - new Date(t).getUTCHours(), 24));
          if (b.date !==
              Date.UTC(
                  new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(),
                  new Date(t).getUTCDate())) {
            crossed++;
          }
        }
        assert.deepStrictEqual(
            [...offsets].sort(), [1, 2], 'winter and summer time both seen');
        assert(
            crossed > 0, 'no instant on a Berlin date other than its UTC date');
      },
  'the list: the 16 combinations of the plan, each a track, bike and sky of the game, its weather the game\'s, no week like the one before':
      () => {
        assert.strictEqual(C.LIST.length, 16);
        assert.strictEqual(
            C.LIST.map((c) => c.track + ' ' + c.bike + ' ' + c.sky).join(' · '),
            'capovento saetta blue · mesaroja terra violet · capovento corsa violet · kesselberg duetto blue · ' +
                'waldring fumo violet · mesaroja strada rain · waldmoto supermoto violet · pass saetta blue · ' +
                'capovento tempesta rain · waldring corsa blue · oberjoch terra violet · mesaroja fumo violet · ' +
                'waldmoto duetto blue · pass rally violet · waldring tempesta rain · kesselberg strada violet');
        C.LIST.forEach((c, i) => {
          assert(AX.TRACKS[c.track], i + ': track ' + c.track);
          assert(AX.BIKES[c.bike], i + ': bike ' + c.bike);
          assert(c.sky in AX.SKY_WEATHER, i + ': sky ' + c.sky);
          assert.strictEqual(
              C.weather(c), AX.weatherOf(c.sky), i + ': weather');
          // 15 -> 0 too.
          assert.notDeepStrictEqual(
              c, C.LIST[(i + 1) % 16], i + ' and the week after');
        });
        assert.strictEqual(C.weather(combo('pass', 'corsa', 'rain')), 'wet');
        assert.strictEqual(C.weather(combo('pass', 'corsa', 'violet')), 'dry');
        assert.strictEqual(C.weather(combo('pass', 'corsa', 'blue')), 'dry');
      },
  'at and week agree: each week from -5 to 60 runs from its start to the ms before its end':
      () => {
        for (let i = -5; i <= 60; i++) {
          const w = C.at(i);
          assert.strictEqual(C.week(w.start).index, i, 'start of ' + i);
          assert.strictEqual(C.week(w.end - 1).index, i, 'end of ' + i);
          assert.deepStrictEqual(
              C.week(w.start), w, 'week(at(' + i + ').start)');
        }
      },
  'left: days, hours and minutes, the minutes rounded up; nothing when the time is up':
      () => {
        assert.deepStrictEqual(C.left(3 * DAY + 4 * HOUR), {d: 3, h: 4, m: 0});
        assert.deepStrictEqual(C.left(30000), {d: 0, h: 0, m: 1});
        assert.deepStrictEqual(C.left(0), {d: 0, h: 0, m: 0});
        assert.deepStrictEqual(C.left(-5), {d: 0, h: 0, m: 0});
      },
  'matches: the week\'s track, bike and weather, and only those': () => {
    assert.strictEqual(C.matches(0, 'capovento', 'saetta', 'dry'), true);
    assert.strictEqual(C.matches(0, 'capovento', 'saetta', 'wet'), false);
    assert.strictEqual(C.matches(0, 'capovento', 'corsa', 'dry'), false);
    assert.strictEqual(C.matches(2, 'capovento', 'corsa', 'dry'), true);
    // The list wraps.
    assert.strictEqual(C.matches(16, 'capovento', 'saetta', 'dry'), true);
    // Only a whole number is a week, nothing coerced (the server's gate).
    for (const index of ['0', 0.5, null, undefined, [0], true, NaN, Infinity]) {
      assert.strictEqual(
          C.matches(index, 'capovento', 'saetta', 'dry'), false, String(index));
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
