/* APEX: the warm-up behind the loading screen (menu redesign, Task 11). Once a world (or the garage) is built, the browser still has
   its shaders to compile, its textures to upload and its caches to fill; done in the first visible frames, that made the first
   10-15 s of a ride lag. So the loading screen stays up: everything is compiled and drawn a few times from places along the
   track (js/game.js warmUp), then normal frames run behind it until the frame time is steady, and only then does it go.
   Steady is measured against the machine itself (a weak laptop or headless SwiftShader is slow, not unsteady):
     the last N = 30 frame times, m = their median: every one of them lies within m / 2 .. max(2 × m, m + 20 ms)
   (the upper bound: no hitch; the + 20 ms lets one missed refresh at 60 Hz or more pass; the lower bound: no frame that only came
   early to catch up with a late one, so a run of hitches every other frame is not steady either). At least minMs, at most capMs
   (15 s) from the build: then it goes anyway.
   The rule runs in Node too (tools/ui/warm.test.js). */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};
  const N = 30, CAP_MS = 15000, SLACK_MS = 20;
  const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  // the last N frame times (ms) steady: each within m / 2 .. max(2m, m + 20 ms) of their median m
  function steady(dts) {
    if (dts.length < N) return false;
    const w = dts.slice(-N), m = median(w), hi = Math.max(2 * m, m + SLACK_MS), lo = m / 2;
    return w.every((d) => d <= hi && d >= lo);
  }
  /* the meter of one warm-up, from t0 (the build done): frame(now) at the top of every frame behind the loading screen (the first
     one only sets the clock: the extra pictures before it are no normal frame); it answers null while the screen stays, and once
     it may go: { ms (from t0), frames, reason: 'stable' | 'cap', median (ms, of the last N) }. end(now, reason): that answer now */
  function meter(t0, minMs, capMs) {
    const dts = []; let last = null, frames = 0;
    const out = (now, reason) => ({ ms: Math.round(now - t0), frames, reason, median: Math.round(median(dts.slice(-N)) * 10) / 10 });
    return {
      frame(now) {
        frames++;
        if (last !== null) { dts.push(now - last); if (dts.length > N) dts.shift(); }
        last = now;
        if (now - t0 >= capMs) return out(now, 'cap');
        if (now - t0 >= minMs && steady(dts)) return out(now, 'stable');
        return null;
      },
      end(now, reason) { return out(now, reason); },
    };
  }
  AX.Warm = { N, CAP_MS, SLACK_MS, median, steady, meter };
})(typeof globalThis !== 'undefined' ? globalThis : window);
