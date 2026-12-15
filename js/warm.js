/**
 * @fileoverview The warm-up behind the loading screen.
 *
 * Once a world (or the garage) is built, the browser still has its shaders
 * to compile, its textures to upload and its caches to fill; done in the
 * first visible frames, that made the first 10-15 s of a ride lag. So the
 * loading screen stays up: everything is compiled and drawn a few times from
 * places along the track (js/game.js warmUp), then normal frames run behind
 * it until the frame time is steady, and only then does it go.
 *
 * Steady is measured against the machine itself (a weak laptop or headless
 * SwiftShader is slow, not unsteady): of the last N = 30 frame times, with
 * m = their median, every one lies within
 *     m / 2 .. max(2 × m, m + 20 ms)
 * The upper bound: no hitch; the + 20 ms lets one missed refresh at 60 Hz or
 * more pass. The lower bound: no frame that only came early to catch up with
 * a late one, so a run of hitches every other frame is not steady either.
 * At least minMs, at most capMs (15 s) from the build: then it goes anyway.
 *
 * The rule runs in Node too (tools/ui/warm.test.js).
 */
(function(root) {
'use strict';
const AX = root.AX = root.AX || {};
// Window [frames], cap from the build [ms], slack for a missed refresh [ms].
const N = 30;
const CAP_MS = 15000;
const SLACK_MS = 20;
/**
 * The median of a list (the mean of the middle two for an even count).
 * @param {!Array<number>} a The values.
 * @return {number} Their median, 0 for an empty list.
 */
const median = (a) => {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
/**
 * Whether the last N frame times are steady: each within
 * m / 2 .. max(2m, m + 20 ms), m being their median.
 * @param {!Array<number>} dts Frame times [ms], oldest first.
 * @return {boolean} True when steady; false with fewer than N times.
 */
function steady(dts) {
  if (dts.length < N) return false;
  const w = dts.slice(-N);
  const m = median(w);
  const hi = Math.max(2 * m, m + SLACK_MS);
  const lo = m / 2;
  return w.every((d) => d <= hi && d >= lo);
}
/**
 * The meter of one warm-up, from t0 (the build done).
 *
 * frame(now) runs at the top of every frame behind the loading screen (the
 * first one only sets the clock: the extra pictures before it are no normal
 * frame). It answers null while the screen stays, and once it may go:
 * {ms (from t0), frames, reason: 'stable' | 'cap', median (ms, of the last
 * N)}. end(now, reason) gives that answer now.
 * @param {number} t0 When the build was done [ms].
 * @param {number} minMs Shortest warm-up [ms].
 * @param {number} capMs Longest warm-up [ms]: then it goes anyway.
 * @return {{
 *     frame: function(number): ?Object,
 *     end: function(number, string): !Object
 * }} The meter.
 */
function meter(t0, minMs, capMs) {
  const dts = [];
  let last = null;
  let frames = 0;
  const out = (now, reason) => ({
    ms: Math.round(now - t0),
    frames,
    reason,
    median: Math.round(median(dts.slice(-N)) * 10) / 10,
  });
  return {
    frame(now) {
      frames++;
      if (last !== null) {
        dts.push(now - last);
        if (dts.length > N) dts.shift();
      }
      last = now;
      if (now - t0 >= capMs) return out(now, 'cap');
      if (now - t0 >= minMs && steady(dts)) return out(now, 'stable');
      return null;
    },
    end(now, reason) {
      return out(now, reason);
    },
  };
}
AX.Warm = {
  N,
  CAP_MS,
  SLACK_MS,
  median,
  steady,
  meter,
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
