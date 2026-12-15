/**
 * @fileoverview APEX race bookkeeping: progress along the track, laps and lap
 * times. Not physics; shared by every bike model.
 *
 * A bike needs: track, idx, x, z, sPrev, prog, lap, lapStartT, time, speed,
 * lastLap, bestLap, flying, onLap.
 */
(function(root) {
'use strict';
const AX = root.AX;

/**
 * Advances the bike's distance along the track and counts laps. On crossing
 * the line it sets lastLap / bestLap (until the bike has finished) and calls
 * b.onLap(b, lap, lapTime, tCross); the first crossing (lap -1 -> 0) reports
 * lap 0 with time 0 and starts the clock only on a flying start. The crossing
 * time is interpolated back from the overshoot at the current speed.
 * @param {!Object} b The bike (fields as listed in the file overview).
 */
function progress(b) {
  const t = b.track;
  const L = t.length;
  const sNow = b.idx * t.ds + t.along(b.idx, b.x, b.z);
  let dl = sNow - b.sPrev;
  if (dl > L / 2) {
    dl -= L;
  } else if (dl < -L / 2) {
    dl += L;
  }
  b.sPrev = sNow;
  b.prog += dl;
  const lapNow = Math.floor(b.prog / L);
  if (lapNow > b.lap) {
    const over = b.prog - lapNow * L;
    const tCross = b.time - (b.speed > 1 ? over / b.speed : 0);
    if (b.lap < 0) {
      if (b.flying) b.lapStartT = tCross;
      b.lap = lapNow;
      if (b.onLap) b.onLap(b, 0, 0, tCross);
    } else {
      const lapTime = tCross - b.lapStartT;
      b.lapStartT = tCross;
      b.lap = lapNow;
      if (!b.finished) {
        b.lastLap = lapTime;
        if (!b.bestLap || lapTime < b.bestLap) b.bestLap = lapTime;
      }
      if (b.onLap) b.onLap(b, lapNow, lapTime, tCross);
    }
  }
}

AX.Race = {progress};
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
