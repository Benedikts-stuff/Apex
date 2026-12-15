/**
 * @fileoverview Tests for js/rumble.js: a bike's step -> the rumble levels ->
 * the two motors; the pad's actuator found or not; the effects sent.
 *
 * Runs in Node, no browser. Exits with 1 if any test fails.
 *
 *     node tools/ui/rumble.test.js
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/rumble.js'));
const {Rumble: R, SURF} = globalThis.AX;
const bike = (fx, o) => Object.assign(
    {
      fx: Object.assign(
          {
            rearSkid: 0,
            frontSkid: 0,
            kerb: 0,
            wallHit: 0,
            landing: 0,
            crashStart: false,
          },
          fx),
      surf: SURF.ROAD,
      speed: 30,
      crashed: false,
      tyreG: 0,
      markR: 0,
      markF: 0,
      absAct: 0,
    },
    o);
const inRange = (m) =>
    m.strong >= 0 && m.strong <= 1 && m.weak >= 0 && m.weak <= 1;
const fakePad = (act) => ({connected: true, vibrationActuator: act});
const recorder = (o) => {
  const calls = [];
  const resets = [];
  return Object.assign(
      {
        calls,
        resets,
        effects: ['dual-rumble', 'trigger-rumble'],
        playEffect(t, p) {
          calls.push([t, p]);
          return Promise.resolve('complete');
        },
        reset() {
          resets.push(1);
          return Promise.resolve('complete');
        },
      },
      o);
};
const T = {
  'riding straight on the road: nothing': () => {
    const m = R.mix(R.levels(bike({})), true);
    assert.deepStrictEqual(m, {strong: 0, weak: 0});
  },
  'a trace of slip on an exit stays under the dead zone': () =>
      assert.strictEqual(R.levels(bike({rearSkid: 0.1})).slide, 0),
  'the slide is felt in both motors, light while small, more with more angle':
      () => {
        const a = R.mix(R.levels(bike({rearSkid: 0.4})), true);
        const b = R.mix(R.levels(bike({rearSkid: 0.9})), true);
        assert(
            a.weak >= 0.22 && a.strong >= 0.2 && a.weak < 0.35 &&
                b.weak > a.weak && b.strong > a.strong,
            JSON.stringify([a, b]));
      },
  'a kerb pulses the strong motor: strong and soft in turn': () => {
    const L = R.levels(bike({kerb: 1}, {surf: SURF.KERB}));
    const hi = R.mix(L, true);
    const lo = R.mix(L, false);
    assert(
        hi.strong > lo.strong && lo.strong > 0 && hi.weak > 0,
        JSON.stringify([hi, lo]));
  },
  'a slow kerb is felt too: both halves of the beat clear of the motors\' dead zone':
      () => {
        const L = R.levels(bike({kerb: 0.4}, {surf: SURF.KERB, speed: 10}));
        const lo = R.mix(L, false);
        const hi = R.mix(L, true);
        assert(
            lo.strong >= 0.2 && hi.strong >= 0.4 &&
                hi.strong > lo.strong + 0.15,
            JSON.stringify([hi, lo]));
      },
  'a wheel on the kerb with the middle still on the asphalt (kerbWheels)':
      () => {
        // A straight road along +x, 4 m half-width, a kerb 1.2 m wide on the
        // left (d < 0) from 4 to 5.2 m.
        const t = {
          ds: 1,
          wr: (i) => Math.max(0, Math.min(99, i)),
          lateral: (i, x, z) => z,
          surfaceAt: (i, d) =>
              (d < -4 && d >= -5.2  ? SURF.KERB :
                   Math.abs(d) <= 4 ? SURF.ROAD :
                                      SURF.GRASS),
        };
        const at = (z, yaw) => R.kerbWheels({
          track: t,
          idx: 50,
          x: 50,
          z,
          yaw: yaw || 0,
          spec: {wheelbase: 1.4},
        });
        // The last: the middle at 3.95 m is on the asphalt, the tyres' edge
        // over the kerb.
        assert.strictEqual(at(0), 0);
        assert.strictEqual(at(-4.6), 1);
        assert.strictEqual(at(-3.95), 1);
        // Crossing at an angle: the front over the kerb, the rear not yet.
        assert.strictEqual(at(-3.8, 0.2), 0.5);
        // No track: nothing, no throw.
        assert.strictEqual(R.kerbWheels({x: 0, z: 0, yaw: 0}), 0);
      },
  'f.kerb left on another surface does not count': () =>
      assert.strictEqual(R.levels(bike({kerb: 1})).kerb, 0),
  'standing on a kerb: nothing': () => assert.strictEqual(
      R.levels(bike({}, {surf: SURF.KERB, speed: 1})).kerb, 0),
  'grass at speed: a low murmur, nothing standing still':
      () => {
        assert(R.levels(bike({}, {surf: SURF.GRASS, speed: 30})).off === 1);
        assert(R.levels(bike({}, {surf: SURF.GRAVEL, speed: 2})).off === 0);
        const g = R.mix({off: 1}, true);
        const g2 = R.mix({off: 0.3}, true);
        assert(
            g.strong >= 0.25 && g.strong <= 0.4 && g.weak >= 0.25 &&
                g2.strong >= 0.2 && g2.strong < g.strong,
            JSON.stringify([g, g2]));
      },
  'dirt (a dirt track) does not rumble the whole lap': () =>
      assert.strictEqual(R.levels(bike({}, {surf: SURF.DIRT})).off, 0),
  'a crash: one strong hit, the sliding bike after it nothing':
      () => {
        // The hardest thing there is; GAIN 0.75 caps all at 0.8.
        assert(
            R.mix(R.levels(bike({crashStart: true}, {crashed: true})), true)
                .strong >= 0.7);
        const L = R.levels(bike(
            {rearSkid: 1, frontSkid: 1, kerb: 1, landing: 1},
            {crashed: true, surf: SURF.KERB, tyreG: 2, markR: 1, absAct: 1}));
        assert.deepStrictEqual(R.mix(L, true), {strong: 0, weak: 0});
      },
  'the black line: the stronger it is drawn, the stronger the buzz - a faint one felt too':
      () => {
        const a = R.mix(R.levels(bike({}, {markR: 0.3})), true);
        const b = R.mix(R.levels(bike({}, {markR: 0.9})), true);
        const f = R.mix(R.levels(bike({}, {markF: 0.9})), true);
        // Light: it is there on every exit.
        assert(
            a.weak >= 0.22 && b.weak > a.weak + 0.05 && b.weak <= 0.4 &&
                f.weak > 0 && f.weak < b.weak && b.strong === 0,
            JSON.stringify([a, b, f]));
      },
  'the grip in use: nothing cruising, a hum when pushing, more at the limit':
      () => {
        const w = (g) => R.mix(R.levels(bike({}, {tyreG: g})), true);
        assert.deepStrictEqual(w(0.4), {strong: 0, weak: 0});
        assert(
            w(0.6).weak >= 0.22 && w(0.95).weak > w(0.6).weak + 0.04 &&
                w(0.95).weak <= 0.35 && w(0.95).strong === 0,
            JSON.stringify([w(0.6), w(0.95)]));
      },
  'past the line (a slide or the brakes about to put it down): it grows towards the crash, in both motors':
      () => {
        const m = (g) => R.mix(
            R.levels(bike({rearSkid: 0.8}, {tyreG: g, markR: 0.8})), true);
        assert(
            m(1.2).strong > 0 && m(1.8).strong > m(1.2).strong &&
                m(1.8).weak >= m(1.2).weak && m(1.8).strong >= 0.4,
            JSON.stringify([m(1.2), m(1.8)]));
        const brake = R.mix(
            R.levels(bike({frontSkid: 0.9}, {tyreG: 1.6, markF: 0.5})), true);
        assert(brake.strong >= 0.3 && brake.weak > 0.3, JSON.stringify(brake));
      },
  'the ABS at work: a beat in the strong motor, nothing standing still': () => {
    const L = R.levels(bike({}, {absAct: 1}));
    const hi = R.mix(L, true);
    const lo = R.mix(L, false);
    assert(
        hi.strong >= 0.4 && lo.strong <= 0.3 && hi.weak > lo.weak,
        JSON.stringify([hi, lo]));
    assert.strictEqual(R.levels(bike({}, {absAct: 1, speed: 2})).abs, 0);
  },
  'a wheel landing (the front after a wheelie, the rear after a stoppie): a thump by how hard it comes down, sent at once':
      () => {
        const a = R.mix(R.levels(bike({landing: 0.2})), true);
        const b = R.mix(R.levels(bike({landing: 0.9})), true);
        assert(
            a.strong >= 0.35 && b.strong > a.strong && b.strong <= 0.8,
            JSON.stringify([a, b]));
        assert.strictEqual(R.levels(bike({landing: 0.02})).land, 0);
        const r = new R.Rumble();
        const act = recorder();
        const pad = fakePad(act);
        // 10 ms after the last tick: it does not wait for the next.
        r.feed(bike({}), 1 / 120);
        r.tick(1000, true, pad);
        r.feed(bike({landing: 0.6}), 1 / 120);
        r.tick(1010, true, pad);
        assert(
            act.calls.length === 1 && act.calls[0][1].strongMagnitude >= 0.4,
            JSON.stringify(act.calls));
        // And gone after its moment.
        for (let i = 0; i < 40; i++) {
          r.feed(bike({}), 1 / 120);
        }
        assert.strictEqual(r.s.land, 0);
      },
  // 0.8 at GAIN 0.75: the floor 0.2 plus three quarters of the rest.
  'everything at once stays within 0 .. 1': () => {
    const m = R.mix(
        {
          line: 1,
          slide: 1,
          lock: 1,
          grip: 1,
          edge: 1,
          abs: 1,
          kerb: 1,
          off: 1,
          hit: 1,
          land: 1,
        },
        true);
    assert(inRange(m) && m.strong === 0.8, JSON.stringify(m));
  },
  'the strength setting (gain): a plain multiplier on everything the motors get, the light buzz too; 0.75 (the default) as before':
      () => {
        // Not a scale on only what lies above the motors' floor: riding along
        // is almost all floor, so 25 % and 100 % then felt the same.
        const big = {slide: 1, edge: 1, kerb: 1};
        // The default unchanged.
        assert.strictEqual(R.mix(big, true).strong, 0.8);
        assert.strictEqual(R.mix({line: 0.1}, true).weak, 0.22);
        for (const s
                 of [{line: 0.1}, {grip: 0.5}, {slide: 0.3}, big, {hit: 1},
                     {land: 0.3}]) {
          for (const ph of [true, false]) {
            const d = R.mix(s, ph, 0.75);
            for (const g of [0.25, 0.5, 1]) {
              const m = R.mix(s, ph, g);
              for (const k of ['strong', 'weak']) {
                assert(
                    Math.abs(m[k] - Math.min(1, d[k] * g / 0.75)) <= 0.011,
                    JSON.stringify({s, g, k, m, d}));
              }
            }
          }
        }
        const f = (g) => R.mix({line: 0.1}, true, g).weak;
        assert(
            f(1) >= 0.29 && f(0.25) <= 0.08,
            'a faint line: clearly more at 100 %, gone under the motors\' dead zone at 25 % (' +
                [f(0.25), f(0.75), f(1)] + ')');
        assert.deepStrictEqual(R.mix({}, true, 1), {strong: 0, weak: 0});
        assert.strictEqual(R.GAIN, 0.75);
        for (const g of [NaN, -1, 5, undefined]) {
          assert(inRange(R.mix(big, true, g)), String(g));
        }
      },
  'garbage in: still within 0 .. 1': () => {
    for (const s
             of [{}, {slide: 5, kerb: -2}, {hit: 9},
                 {edge: 3, grip: 2, line: 4, abs: 9, land: 5}]) {
      for (const ph of [true, false]) {
        assert(inRange(R.mix(s, ph)), JSON.stringify(s));
      }
    }
  },
  'the actuator: none for no pad, no actuator, no playEffect, other effects only':
      () => {
        assert.strictEqual(R.actuatorOf(null), null);
        assert.strictEqual(R.actuatorOf({}), null);
        assert.strictEqual(R.actuatorOf(fakePad({})), null);
        assert.strictEqual(
            R.actuatorOf(fakePad(recorder({effects: ['trigger-rumble']}))),
            null);
        assert.strictEqual(
            R.actuatorOf(
                fakePad(recorder({effects: undefined, type: 'vibration'}))),
            null);
        // Older Chrome: type, no effects.
        assert(R.actuatorOf(
            fakePad(recorder({effects: undefined, type: 'dual-rumble'}))));
        assert.strictEqual(
            R.actuatorOf({connected: false, vibrationActuator: recorder()}),
            null);
      },
  'a getter that throws does not escape': () => {
    const p = {connected: true};
    Object.defineProperty(p, 'vibrationActuator', {
      get() {
        throw new Error('x');
      },
    });
    assert.strictEqual(R.actuatorOf(p), null);
  },
  'feed + tick: sliding sends effects every 100 ms, magnitudes in range, longer than the tick':
      () => {
        const r = new R.Rumble();
        const a = recorder();
        const pad = fakePad(a);
        for (let i = 0; i < 30; i++) {
          r.feed(bike({rearSkid: 0.8}), 1 / 120);
          if (i % 2) r.tick(i * 1000 / 120, true, pad);
        }
        assert(
            a.calls.length >= 2 && a.calls.length <= 3,
            'calls ' + a.calls.length);
        for (const [t, p] of a.calls) {
          assert.strictEqual(t, 'dual-rumble');
          assert(
              p.duration > R.TICK &&
                  inRange({strong: p.strongMagnitude, weak: p.weakMagnitude}) &&
                  p.weakMagnitude > 0,
              JSON.stringify(p));
        }
      },
  'off (the setting, the pause, the menu): nothing sent, the motors reset once, the levels gone':
      () => {
        const r = new R.Rumble();
        const a = recorder();
        const pad = fakePad(a);
        for (let i = 0; i < 20; i++) {
          r.feed(bike({kerb: 1}, {surf: SURF.KERB}), 1 / 120);
        }
        r.tick(0, true, pad);
        const n = a.calls.length;
        assert(n === 1);
        for (let t = 200; t < 2000; t += 16) {
          r.tick(t, false, pad);
        }
        assert.strictEqual(a.calls.length, n);
        assert.strictEqual(a.resets.length, 1);
        assert.strictEqual(r.s.kerb, 0);
      },
  'calm again: one reset, then nothing until it rumbles again': () => {
    const r = new R.Rumble();
    const a = recorder();
    const pad = fakePad(a);
    r.feed(bike({rearSkid: 1}), 0.1);
    r.tick(0, true, pad);
    for (let i = 0; i < 240; i++) {
      r.feed(bike({}), 1 / 120);
    }
    for (let t = 100; t < 1500; t += 100) {
      r.tick(t, true, pad);
    }
    assert.strictEqual(a.calls.length, 1);
    assert.strictEqual(a.resets.length, 1);
  },
  'a pad whose playEffect throws or rejects: no exception, no unhandled rejection':
      async () => {
        const r = new R.Rumble();
        r.feed(bike({rearSkid: 1}), 0.1);
        r.tick(0, true, fakePad({
                 effects: ['dual-rumble'],
                 playEffect() {
                   throw new Error('gone');
                 },
               }));
        r.tick(200, true, fakePad({
                 effects: ['dual-rumble'],
                 playEffect() {
                   return Promise.reject(new Error('gone'));
                 },
                 reset() {
                   return Promise.reject(new Error('gone'));
                 },
               }));
        r.tick(400, false, null);
      },
  'no pad at all: nothing happens': () => {
    const r = new R.Rumble();
    r.feed(bike({rearSkid: 1}), 0.1);
    r.tick(0, true, null);
    r.tick(200, true, undefined);
  },
};
let unhandled = 0;
process.on('unhandledRejection', () => {
  unhandled++;
});
(async () => {
  let bad = 0;
  for (const [n, f] of Object.entries(T)) {
    try {
      await f();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log('FAIL ' + n + ': ' + e.message);
    }
  }
  await new Promise((r) => setTimeout(r, 20));
  if (unhandled) {
    bad++;
    console.log('FAIL ' + unhandled + ' unhandled rejection(s)');
  } else {
    console.log('ok   no unhandled rejections');
  }
  process.exit(bad ? 1 : 0);
})();
