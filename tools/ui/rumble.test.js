/* APEX: tests for js/rumble.js (a bike's step -> the rumble levels -> the two motors; the pad's actuator found or not; the effects sent).
   Runs in Node, no browser:   node tools/ui/rumble.test.js        exits with 1 if any test fails */
'use strict';
const assert = require('node:assert'), path = require('path');
require(path.resolve(__dirname, '../../js/core.js')); require(path.resolve(__dirname, '../../js/rumble.js'));
const { Rumble: R, SURF } = globalThis.AX;
const bike = (fx, o) => Object.assign({ fx: Object.assign({ rearSkid: 0, frontSkid: 0, kerb: 0, wallHit: 0, crashStart: false }, fx), surf: SURF.ROAD, speed: 30, crashed: false }, o);
const inRange = (m) => m.strong >= 0 && m.strong <= 1 && m.weak >= 0 && m.weak <= 1;
const fakePad = (act) => ({ connected: true, vibrationActuator: act });
const recorder = (o) => { const calls = [], resets = []; return Object.assign({ calls, resets, effects: ['dual-rumble', 'trigger-rumble'], playEffect(t, p) { calls.push([t, p]); return Promise.resolve('complete'); }, reset() { resets.push(1); return Promise.resolve('complete'); } }, o); };
const T = {
  'riding straight on the road: nothing': () => { const m = R.mix(R.levels(bike({})), true); assert.deepStrictEqual(m, { strong: 0, weak: 0 }); },
  'a trace of slip on an exit stays under the dead zone': () => assert.strictEqual(R.levels(bike({ rearSkid: 0.1 })).slide, 0),
  'the slide drives the weak motor, more with more angle': () => {
    const a = R.mix(R.levels(bike({ rearSkid: 0.4 })), true), b = R.mix(R.levels(bike({ rearSkid: 0.9 })), true);
    assert(a.weak > 0 && b.weak > a.weak && a.strong === 0, JSON.stringify([a, b]));
  },
  'a kerb pulses the strong motor: strong and soft in turn': () => {
    const L = R.levels(bike({ kerb: 1 }, { surf: SURF.KERB })), hi = R.mix(L, true), lo = R.mix(L, false);
    assert(hi.strong > lo.strong && lo.strong > 0 && hi.weak > 0, JSON.stringify([hi, lo]));
  },
  'f.kerb left on another surface does not count': () => assert.strictEqual(R.levels(bike({ kerb: 1 })).kerb, 0),
  'grass at speed: a low murmur, nothing standing still': () => {
    assert(R.levels(bike({}, { surf: SURF.GRASS, speed: 30 })).off === 1); assert(R.levels(bike({}, { surf: SURF.GRAVEL, speed: 2 })).off === 0);
    assert(R.mix({ off: 1 }, true).weak <= 0.25);
  },
  'dirt (a dirt track) does not rumble the whole lap': () => assert.strictEqual(R.levels(bike({}, { surf: SURF.DIRT })).off, 0),
  'a crash: one strong hit, the sliding bike after it nothing': () => {
    assert(R.mix(R.levels(bike({ crashStart: true }, { crashed: true })), true).strong >= 0.8);
    const L = R.levels(bike({ rearSkid: 1, frontSkid: 1, kerb: 1 }, { crashed: true, surf: SURF.KERB })); assert.deepStrictEqual(R.mix(L, true), { strong: 0, weak: 0 });
  },
  'everything at once stays within 0 .. 1': () => { const m = R.mix({ slide: 1, lock: 1, kerb: 1, off: 1, hit: 1 }, true); assert(inRange(m) && m.strong === 1, JSON.stringify(m)); },
  'garbage in: still within 0 .. 1': () => { for (const s of [{}, { slide: 5, kerb: -2 }, { hit: 9 }]) for (const ph of [true, false]) assert(inRange(R.mix(s, ph)), JSON.stringify(s)); },
  'the actuator: none for no pad, no actuator, no playEffect, other effects only': () => {
    assert.strictEqual(R.actuatorOf(null), null); assert.strictEqual(R.actuatorOf({}), null); assert.strictEqual(R.actuatorOf(fakePad({})), null);
    assert.strictEqual(R.actuatorOf(fakePad(recorder({ effects: ['trigger-rumble'] }))), null);
    assert.strictEqual(R.actuatorOf(fakePad(recorder({ effects: undefined, type: 'vibration' }))), null);
    assert(R.actuatorOf(fakePad(recorder({ effects: undefined, type: 'dual-rumble' }))));      // (older Chrome: type, no effects)
    assert.strictEqual(R.actuatorOf({ connected: false, vibrationActuator: recorder() }), null);
  },
  'a getter that throws does not escape': () => { const p = { connected: true }; Object.defineProperty(p, 'vibrationActuator', { get() { throw new Error('x'); } }); assert.strictEqual(R.actuatorOf(p), null); },
  'feed + tick: sliding sends effects every 100 ms, magnitudes in range, longer than the tick': () => {
    const r = new R.Rumble(), a = recorder(), pad = fakePad(a);
    for (let i = 0; i < 30; i++) { r.feed(bike({ rearSkid: 0.8 }), 1 / 120); if (i % 2) r.tick(i * 1000 / 120, true, pad); }
    assert(a.calls.length >= 2 && a.calls.length <= 3, 'calls ' + a.calls.length);
    for (const [t, p] of a.calls) { assert.strictEqual(t, 'dual-rumble'); assert(p.duration > R.TICK && inRange({ strong: p.strongMagnitude, weak: p.weakMagnitude }) && p.weakMagnitude > 0, JSON.stringify(p)); }
  },
  'off (the setting, the pause, the menu): nothing sent, the motors reset once, the levels gone': () => {
    const r = new R.Rumble(), a = recorder(), pad = fakePad(a);
    for (let i = 0; i < 20; i++) r.feed(bike({ kerb: 1 }, { surf: SURF.KERB }), 1 / 120);
    r.tick(0, true, pad); const n = a.calls.length; assert(n === 1);
    for (let t = 200; t < 2000; t += 16) r.tick(t, false, pad);
    assert.strictEqual(a.calls.length, n); assert.strictEqual(a.resets.length, 1); assert.strictEqual(r.s.kerb, 0);
  },
  'calm again: one reset, then nothing until it rumbles again': () => {
    const r = new R.Rumble(), a = recorder(), pad = fakePad(a);
    r.feed(bike({ rearSkid: 1 }), 0.1); r.tick(0, true, pad);
    for (let i = 0; i < 240; i++) r.feed(bike({}), 1 / 120);
    for (let t = 100; t < 1500; t += 100) r.tick(t, true, pad);
    assert.strictEqual(a.calls.length, 1); assert.strictEqual(a.resets.length, 1);
  },
  'a pad whose playEffect throws or rejects: no exception, no unhandled rejection': async () => {
    const r = new R.Rumble();
    r.feed(bike({ rearSkid: 1 }), 0.1);
    r.tick(0, true, fakePad({ effects: ['dual-rumble'], playEffect() { throw new Error('gone'); } }));
    r.tick(200, true, fakePad({ effects: ['dual-rumble'], playEffect() { return Promise.reject(new Error('gone')); }, reset() { return Promise.reject(new Error('gone')); } }));
    r.tick(400, false, null);
  },
  'no pad at all: nothing happens': () => { const r = new R.Rumble(); r.feed(bike({ rearSkid: 1 }), 0.1); r.tick(0, true, null); r.tick(200, true, undefined); },
};
let unhandled = 0; process.on('unhandledRejection', () => { unhandled++; });
(async () => {
  let bad = 0; for (const [n, f] of Object.entries(T)) { try { await f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message); } }
  await new Promise((r) => setTimeout(r, 20));
  if (unhandled) { bad++; console.log('FAIL ' + unhandled + ' unhandled rejection(s)'); } else console.log('ok   no unhandled rejections');
  process.exit(bad ? 1 : 0);
})();
