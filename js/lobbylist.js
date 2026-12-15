/**
 * @fileoverview The list of public lobbies on the ONLINE page, from the
 * presence of the channel 'apex-lobbies' (js/net.js AX.Online.Lobbies).
 *
 * The host of a public lobby puts one entry there: {code, host, track, sky,
 * laps, players, max: 4, state: 'lobby'|'race', ver, t}; ver is the physics
 * the host rides (AX.PHYSICS), t when the lobby was opened. Anyone can write
 * anything into that presence, so every entry is checked here before it is
 * shown: a bad one is dropped, a name goes through the word filter
 * (js/names.js). No DOM: the browser loads it after names.js, Node loads it
 * for tools/ui/lobbylist.test.js.
 */
(function(root) {
'use strict';
const AX = root.AX = root.AX || {};
const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/;
const SKIES = ['violet', 'blue', 'rain'];
const LAPS = [1, 2, 3, 5, 10];
const MAX = 4;
const LobbyList = {
  MAX,
  /**
   * The entries of a presence state that are shown: a valid lobby code, a
   * track this game has, a known sky, the physics this page rides; one per
   * code (the newest wins), names through the word filter.
   * @param {?Object<string, !Array<!Object>>} state The presence state, key
   *     to its metas (the last one counts).
   * @param {*} ver The physics version this page rides (AX.PHYSICS).
   * @param {function(string): boolean} has Whether this game has a track id.
   * @param {string} fallback The name shown for a host whose name is
   *     missing or filtered out.
   * @return {!Array<!Object>} The checked entries {code, host, track, sky,
   *     laps, players, max, state, t}.
   */
  fromPresence(state, ver, has, fallback) {
    const by = {};
    for (const k in state || {}) {
      const l = state[k];
      const m = Array.isArray(l) && l.length ? l[l.length - 1] : null;
      if (!m || typeof m !== 'object' || m.ver !== ver ||
          typeof m.code !== 'string' || !CODE.test(m.code) ||
          typeof m.track !== 'string' || !has(m.track) ||
          !SKIES.includes(m.sky)) {
        continue;
      }
      const n = Math.round(+m.players);
      const t = +m.t;
      const e = {
        code: m.code,
        host: AX.Names.shown(m.host, fallback),
        track: m.track,
        sky: m.sky,
        laps: LAPS.includes(m.laps) ? m.laps : 3,
        players: Math.max(1, Math.min(MAX, isFinite(n) ? n : 1)),
        max: MAX,
        state: m.state === 'race' ? 'race' : 'lobby',
        t: isFinite(t) ? t : 0,
      };
      if (!by[e.code] || e.t >= by[e.code].t) by[e.code] = e;
    }
    return Object.values(by);
  },
  /**
   * @param {!Object} e An entry (fromPresence).
   * @return {boolean} Whether the lobby has no free place.
   */
  full: (e) => e.players >= MAX,
  /**
   * The filters of the ONLINE page.
   * @param {!Array<!Object>} list The entries (fromPresence).
   * @param {?Object=} f {track, sky, free, waiting}: a track (null: all), a
   *     sky (null: all), free places only, waiting (no race on) only.
   * @return {!Array<!Object>} The entries that pass.
   */
  filter(list, f) {
    f = f || {};
    return list.filter(
        (e) => (!f.track || e.track === f.track) &&
            (!f.sky || e.sky === f.sky) && (!f.free || !LobbyList.full(e)) &&
            (!f.waiting || e.state === 'lobby'));
  },
  /**
   * Sorts a copy: waiting before racing before full, then the oldest first
   * (the list stays still as lobbies come).
   * @param {!Array<!Object>} list The entries.
   * @return {!Array<!Object>} A sorted copy.
   */
  sort(list) {
    const rank = (e) => (LobbyList.full(e) ? 2 : e.state === 'race' ? 1 : 0);
    return list.slice().sort(
        (a, b) => rank(a) - rank(b) || a.t - b.t || (a.code < b.code ? -1 : 1));
  },
};
AX.LobbyList = LobbyList;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
