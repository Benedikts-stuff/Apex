/**
 * @fileoverview APEX online: a lobby race, recorded, and the send rate that
 * keeps a lobby within its budget.
 *
 * What every rider sends (AX.packState: his state, a few times a second, with
 * his race time rt, seconds since GO) is kept for the whole race, so that the
 * race can be watched and replayed with everyone in it. No DOM, no three.js:
 * the browser loads it before game.js, Node loads it for tools/net/test.js.
 */
(function(root) {
'use strict';
const AX = root.AX;

// The fields that are blended between two states. The rest (gear, surf, idx,
// crashed, ...) are taken from the earlier state as they are.
AX.NET_LERP = [
  'x',     'y',         'z',      'lean',      'pitch',  'speed',
  'steer', 'throttle',  'brake',  'rearBrake', 'rpm',    'suspF',
  'suspR', 'slipAngle', 'crashT', 'hang',      'hangIn', 'aLong',
  'slope', 'sPrev',     'saveK',  'prog',      'markR',  'markF',
];
// [m] Two states further apart than this (a reset onto the road) are not
// blended: the rider is put there.
const JUMP = 30;

const NetRec = {
  /**
   * How often a racer sends his state: about 90 deliveries a second for the
   * whole lobby (every racer to everyone else; spectators receive but send
   * nothing), never under 3 or over 10 a second.
   * @param {number} racers Riders in the race.
   * @param {number} members Everyone in the lobby, spectators included.
   * @return {number} Sends per second, 3..10.
   */
  hz(racers, members) {
    return Math.max(
        3,
        Math.min(
            10,
            Math.floor(90 / Math.max(1, racers * Math.max(1, members - 1)))));
  },
  /**
   * Starts an empty recording.
   * @param {*} race The online race's id (G.net.race in game.js).
   * @return {{race: *, riders: !Object, closed: boolean}} The recording.
   */
  create(race) {
    return {race, riders: {}, closed: false};
  },
  /**
   * Marks the race as over (everyone in): nothing more is kept, so the replay
   * ends with the last finish, however long anyone lingers.
   * @param {!Object} rec The recording.
   */
  close(rec) {
    rec.closed = true;
  },
  /**
   * Adds one state of rider id. It is kept only if it is later than his last
   * (broadcast can bring states out of order, or twice).
   * @param {!Object} rec The recording.
   * @param {string} id The rider's id.
   * @param {?Object} info Optional rider info: name, bike, mapCol, me.
   * @param {!Object} st The state, with its race time rt [s since GO].
   * @return {boolean} Whether the state was kept.
   */
  add(rec, id, info, st) {
    if (rec.closed) return false;
    let r = rec.riders[id];
    if (!r) {
      r = rec.riders[id] =
          {name: '', bike: '', mapCol: '', me: false, hist: []};
    }
    if (info) {
      for (const k of ['name', 'bike', 'mapCol']) {
        if (info[k]) r[k] = info[k];
      }
      if (info.me) r.me = true;
    }
    const h = r.hist;
    if (h.length && !(st.rt > h[h.length - 1].rt)) return false;
    h.push(st);
    return true;
  },
  /**
   * Where a rider was at race time t.
   * @param {!Array<!Object>} hist The rider's states, ordered by rt.
   * @param {number} t Race time [s since GO].
   * @param {!Object} out Receives the state.
   * @return {string} 'before' his first state (out untouched), 'on' (blended
   *     between the two states either side) or 'after' his last (out is that
   *     state, as it was).
   */
  at(hist, t, out) {
    if (!hist.length || t < hist[0].rt) return 'before';
    let lo = 0;
    let hi = hist.length - 1;
    if (t >= hist[hi].rt) {
      Object.assign(out, hist[hi]);
      return t > hist[hi].rt ? 'after' : 'on';
    }
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (hist[m].rt <= t) {
        lo = m;
      } else {
        hi = m;
      }
    }
    const a = hist[lo];
    const b = hist[hi];
    Object.assign(out, a);
    if (Math.hypot(b.x - a.x, b.z - a.z) > JUMP) return 'on';
    const k = (t - a.rt) / (b.rt - a.rt);
    for (const f of AX.NET_LERP) {
      if (typeof a[f] === 'number' && typeof b[f] === 'number') {
        out[f] = a[f] + (b[f] - a[f]) * k;
      }
    }
    out.yaw = a.yaw + AX.wrapAngle(b.yaw - a.yaw) * k;
    return 'on';
  },
  /**
   * The race time of the last state anyone sent: the end of the recording.
   * @param {!Object} rec The recording.
   * @return {number} Race time [s since GO], 0 when nothing was recorded.
   */
  end(rec) {
    let e = 0;
    for (const id in rec.riders) {
      const h = rec.riders[id].hist;
      if (h.length && h[h.length - 1].rt > e) e = h[h.length - 1].rt;
    }
    return e;
  },
  /**
   * GO on the server clock, from any state: for someone who comes into a
   * race that is already on.
   * @param {!Object} st A state with its server time ts [ms] and rt [s].
   * @return {number} The server time of GO [ms].
   */
  goAt(st) {
    return st.ts - st.rt * 1000;
  },
};
AX.NetRec = NetRec;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
