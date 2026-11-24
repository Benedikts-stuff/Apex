/* APEX online - a lobby race, recorded. What every rider sends (AX.packState: his state, a few times a second, with his race time rt,
   seconds since GO) is kept for the whole race, so that the race can be watched and replayed with everyone in it. And the send rate
   that keeps a lobby within its budget. No DOM, no three.js: the browser loads it before game.js, Node loads it for tools/net/test.js. */
(function (root) {
  'use strict';
  const AX = root.AX;

  // the fields that are blended between two states (the rest - gear, surf, idx, crashed … - are taken from the earlier one as they are)
  AX.NET_LERP = ['x', 'y', 'z', 'lean', 'pitch', 'speed', 'steer', 'throttle', 'brake', 'rearBrake', 'rpm', 'suspF', 'suspR', 'slipAngle', 'crashT', 'hang', 'hangIn', 'aLong', 'slope', 'sPrev', 'saveK', 'prog', 'markR', 'markF'];
  const JUMP = 30;      // [m] two states further apart than this (a reset onto the road) are not blended: the rider is put there

  const NetRec = {
    /* how often a racer sends his state: about 90 deliveries a second for the whole lobby - every racer to everyone else
       (spectators receive, but send nothing) - and never under 3 or over 10 a second */
    hz(racers, members) { return Math.max(3, Math.min(10, Math.floor(90 / Math.max(1, racers * Math.max(1, members - 1))))); },
    create(race) { return { race, riders: {}, closed: false }; },
    // the race is over (everyone in): nothing more is kept, so the replay ends with the last finish, however long anyone lingers
    close(rec) { rec.closed = true; },
    /* one state of rider id: kept only if it is later than his last (broadcast can bring them out of order, or twice) */
    add(rec, id, info, st) {
      if (rec.closed) return false;
      let r = rec.riders[id]; if (!r) r = rec.riders[id] = { name: '', bike: '', mapCol: '', me: false, hist: [] };
      if (info) { for (const k of ['name', 'bike', 'mapCol']) if (info[k]) r[k] = info[k]; if (info.me) r.me = true; }
      const h = r.hist; if (h.length && !(st.rt > h[h.length - 1].rt)) return false;
      h.push(st); return true;
    },
    /* where a rider was at race time t: 'before' his first state (out untouched), 'on' (blended between the two either side),
       'after' his last (that one, as it was) */
    at(hist, t, out) {
      if (!hist.length || t < hist[0].rt) return 'before';
      let lo = 0, hi = hist.length - 1;
      if (t >= hist[hi].rt) { Object.assign(out, hist[hi]); return t > hist[hi].rt ? 'after' : 'on'; }
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (hist[m].rt <= t) lo = m; else hi = m; }
      const a = hist[lo], b = hist[hi]; Object.assign(out, a);
      if (Math.hypot(b.x - a.x, b.z - a.z) > JUMP) return 'on';
      const k = (t - a.rt) / (b.rt - a.rt);
      for (const f of AX.NET_LERP) if (typeof a[f] === 'number' && typeof b[f] === 'number') out[f] = a[f] + (b[f] - a[f]) * k;
      out.yaw = a.yaw + AX.wrapAngle(b.yaw - a.yaw) * k;
      return 'on';
    },
    /* the race time of the last state anyone sent: the end of the recording */
    end(rec) { let e = 0; for (const id in rec.riders) { const h = rec.riders[id].hist; if (h.length && h[h.length - 1].rt > e) e = h[h.length - 1].rt; } return e; },
    /* GO on the server clock [ms], from any state: for someone who comes into a race that is already on */
    goAt(st) { return st.ts - st.rt * 1000; }
  };
  AX.NetRec = NetRec;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
