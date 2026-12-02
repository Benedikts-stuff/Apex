/* APEX controller rumble: what the tyres and the kerbs do, felt in the hands. levels() reads a bike after its physics step (read only),
   mix() turns the smoothed levels into the two motors' strengths - both pure, for tools/ui/rumble.test.js. Rumble keeps the levels and
   talks to the pad's vibrationActuator; where there is none (no pad, a pad that cannot vibrate, Safari, Firefox) it does nothing and
   never throws. No DOM: the browser loads it after core.js and before game.js, Node loads it for the test. */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const over = (v, d) => clamp((v - d) / (1 - d), 0, 1);      // (a small dead zone: a trace of slip on every exit must not buzz)
  const TICK = 100, DUR = 160;      // a new effect every 100 ms, each a little longer: no gap between them, and no spamming the pad
  const SURF = AX.SURF;      // (core.js, loaded first)

  /* what the bike's last step did, 0 .. 1 each: the rear sliding (by its angle, spin or lock), the front washing or locked, a kerb under
     the wheels (by speed), grass or gravel (by speed); a crash or a wall as a one-off hit */
  function levels(bk) {
    const f = bk.fx || {}, sp = bk.speed || 0, rolling = !bk.crashed;
    const offRoad = bk.surf === SURF.GRASS || bk.surf === SURF.GRAVEL;
    return {
      slide: rolling ? over(f.rearSkid || 0, 0.12) : 0,
      lock: rolling ? over(f.frontSkid || 0, 0.15) : 0,
      kerb: rolling && bk.surf === SURF.KERB ? clamp(f.kerb || 0, 0, 1) : 0,
      off: rolling && offRoad ? clamp((sp - 3) / 22, 0, 1) : 0,
      hit: f.crashStart ? 0.85 : !bk.crashed && f.wallHit > 0.15 ? clamp(0.45 * f.wallHit, 0, 0.45) : 0,
    };
  }

  /* the two motors from the smoothed levels s. The weak one (the fine, fast buzz) is the tyres: the slide, the front, the grass; the strong
     one (the deep thump) is the kerb's teeth - strong and soft in turn, tick by tick (phase), a steady beat - and a hit. Kept low: it is a
     whole race in the hands. */
  function mix(s, phase) {
    const k = s.kerb || 0, on = phase ? 1 : 0.3;
    const weak = 0.45 * (s.slide || 0) + 0.3 * (s.lock || 0) + 0.2 * (s.off || 0) + 0.2 * k * on;
    const strong = 0.4 * k * on + 0.12 * (s.off || 0) + (s.hit || 0);
    const r = (v) => Math.round(clamp(v, 0, 1) * 100) / 100;
    return { strong: r(strong), weak: r(weak) };
  }

  // the pad's motors, or null: the Gamepad API's vibrationActuator with the dual-rumble effect (Chrome, Edge); anything else is none
  function actuatorOf(pad) {
    try {
      const a = pad && pad.connected !== false && pad.vibrationActuator;
      if (!a || typeof a.playEffect !== 'function') return null;
      if (a.effects && typeof a.effects.includes === 'function' && !a.effects.includes('dual-rumble')) return null;
      if (!a.effects && a.type && a.type !== 'dual-rumble') return null;
      return a;
    } catch (e) { return null; }
  }
  const quiet = (p) => { if (p && typeof p.catch === 'function') p.catch(() => { /* preempted, or the pad is gone */ }); };

  class Rumble {
    constructor() { this.s = { slide: 0, lock: 0, kerb: 0, off: 0, hit: 0 }; this.hitT = 0; this.lastT = -1e9; this.phase = false; this.live = null; }
    /* after each of the player's physics steps: in quickly, out a little slower - calm, never a random kick. A hit holds for 0.25 s */
    feed(bk, dt) {
      const L = levels(bk), s = this.s;
      for (const k of ['slide', 'lock', 'kerb', 'off']) { const r = L[k] > s[k] ? 14 : 7; s[k] += (L[k] - s[k]) * (1 - Math.exp(-r * dt)); if (s[k] < 0.005) s[k] = 0; }
      if (L.hit > 0 && L.hit >= s.hit) { s.hit = L.hit; this.hitT = 0.25; }
      else if ((this.hitT -= dt) <= 0) { this.hitT = 0; s.hit = 0; }
    }
    /* once a frame: on = the setting on and riding (not paused, no menu, replay or spectating); pad = the Gamepad in the hand, or null */
    tick(now, on, pad) {
      const a = on ? actuatorOf(pad) : null;
      if (!a) { this.stop(); return; }
      if (now - this.lastT < TICK) return;
      this.lastT = now; this.phase = !this.phase;
      const m = mix(this.s, this.phase);
      if (m.strong <= 0.01 && m.weak <= 0.01) { this.silence(); return; }
      try { quiet(a.playEffect('dual-rumble', { startDelay: 0, duration: DUR, strongMagnitude: m.strong, weakMagnitude: m.weak })); this.live = a; this.last = m; }
      catch (e) { this.live = null; }
    }
    /* the motors off now (if they were sent anything); the levels stay */
    silence() {
      const a = this.live; this.live = null; this.last = null; if (!a) return;
      try { if (typeof a.reset === 'function') quiet(a.reset()); else quiet(a.playEffect('dual-rumble', { duration: 0, strongMagnitude: 0, weakMagnitude: 0 })); } catch (e) { /* the pad is gone */ }
    }
    /* out of the ride (pause, results, menu, focus lost, pad pulled): the motors off and nothing left over for the next ride */
    stop() { this.silence(); for (const k in this.s) this.s[k] = 0; this.hitT = 0; }
  }

  AX.Rumble = { levels, mix, actuatorOf, Rumble, TICK, DUR };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
