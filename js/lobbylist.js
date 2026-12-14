/* APEX public lobbies (design F): the list on the ONLINE page, from the presence of the channel 'apex-lobbies' (js/net.js
   AX.Online.Lobbies). The host of a public lobby puts one entry there: { code, host, track, sky, laps, players, max: 4,
   state: 'lobby'|'race', ver, t } - ver the physics he rides (AX.PHYSICS), t when the lobby was opened. Anyone can write anything into
   that presence, so every entry is checked here before it is shown: a bad one is dropped, a name goes through the word filter
   (js/names.js). No DOM: the browser loads it after names.js, Node loads it for tools/ui/lobbylist.test.js. */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};
  const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/, SKIES = ['violet', 'blue', 'rain'], LAPS = [1, 2, 3, 5, 10], MAX = 4;
  const LobbyList = {
    MAX,
    // the entries of a presence state (key -> [metas], the last one counts) that are shown: a lobby code, a track this game has (has(id)),
    // a sky, the physics this page rides (ver); one per code (the newest wins), names through the filter
    fromPresence(state, ver, has, fallback) {
      const by = {};
      for (const k in state || {}) {
        const l = state[k], m = Array.isArray(l) && l.length ? l[l.length - 1] : null;
        if (!m || typeof m !== 'object' || m.ver !== ver || typeof m.code !== 'string' || !CODE.test(m.code) || typeof m.track !== 'string' || !has(m.track) || !SKIES.includes(m.sky)) continue;
        const n = Math.round(+m.players), t = +m.t;
        const e = { code: m.code, host: AX.Names.shown(m.host, fallback), track: m.track, sky: m.sky, laps: LAPS.includes(m.laps) ? m.laps : 3,
          players: Math.max(1, Math.min(MAX, isFinite(n) ? n : 1)), max: MAX, state: m.state === 'race' ? 'race' : 'lobby', t: isFinite(t) ? t : 0 };
        if (!by[e.code] || e.t >= by[e.code].t) by[e.code] = e;
      }
      return Object.values(by);
    },
    full: (e) => e.players >= MAX,
    // the filters of the ONLINE page: a track (null: all), a sky (null: all), free places only, waiting (no race on) only
    filter(list, f) {
      f = f || {};
      return list.filter((e) => (!f.track || e.track === f.track) && (!f.sky || e.sky === f.sky) && (!f.free || !LobbyList.full(e)) && (!f.waiting || e.state === 'lobby'));
    },
    // waiting before racing before full, then the oldest first (the list stays still as lobbies come)
    sort(list) {
      const rank = (e) => (LobbyList.full(e) ? 2 : e.state === 'race' ? 1 : 0);
      return list.slice().sort((a, b) => rank(a) - rank(b) || a.t - b.t || (a.code < b.code ? -1 : 1));
    }
  };
  AX.LobbyList = LobbyList;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
