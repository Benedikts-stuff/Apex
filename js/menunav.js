/**
 * @fileoverview APEX menu navigation: which rows the GARAGE and FAHREN tabs
 * offer (per role: solo, lobby host, lobby guest), how Up/Down walks them and
 * how Q/E (LB/RB) switch the tab.
 *
 * Rows are keys, not elements. No DOM: the browser loads it before game.js,
 * Node loads it for tools/ui/menunav.test.js.
 *
 * The context c = {lobby, host, laps, players, race, week}:
 * - in a lobby, laps / players are the lobby rules the host may change;
 * - alone, race = RENNEN is chosen, then laps = the track is closed and has
 *   laps, and the race settings are rows of FAHREN;
 * - week = WOCHE is chosen: the week picks the track and the weather, which
 *   get no rows of their own.
 */
(function(root) {
'use strict';
const AX = root.AX = root.AX || {};
const TABS = ['garage', 'fahren'];
const GARAGE =
    ['bike', 'assist', 'tc', 'abs', 'wc', 'eb', 'cam', 'start', 'corner'];
const MenuNav = {
  TABS,
  START_TAB: 'fahren',
  /**
   * The row keys a tab offers for the given role and choices.
   * @param {string} tab 'garage' or 'fahren'.
   * @param {?Object=} c The context {lobby, host, laps, players, race, week}
   *     (see the file overview).
   * @return {!Array<string>} The row keys, top to bottom.
   */
  rows(tab, c) {
    c = c || {};
    if (tab === 'garage') return GARAGE.slice();
    if (!c.lobby && c.week) return ['mode', 'start', 'corner'];
    if (!c.lobby) {
      return ['track', 'weather', 'mode'].concat(
          c.race ? (c.laps ? ['laps'] : []).concat(['opp', 'diff']) : [],
          ['start', 'corner']);
    }
    // A guest: track, weather and laps are locked.
    if (!c.host) return ['watch', 'start', 'corner'];
    return ['track', 'weather'].concat(
        c.laps ? ['laps'] : [], c.players ? ['players'] : [],
        ['watch', 'start', 'corner']);
  },
  /**
   * One row up or down, clamped to the ends.
   * @param {!Array<string>} rows The row keys.
   * @param {string} cur The current row key.
   * @param {number} d -1 for up, +1 for down.
   * @return {string} The new row key; the first row when cur is not in rows.
   */
  step(rows, cur, d) {
    const i = rows.indexOf(cur);
    if (i < 0) return rows[0];
    return rows[Math.max(0, Math.min(rows.length - 1, i + d))];
  },
  /**
   * Keeps the current row, or falls back to START when it vanished (role
   * change).
   * @param {!Array<string>} rows The row keys.
   * @param {string} cur The current row key.
   * @return {string} cur, or 'start' when cur is not in rows.
   */
  fix(rows, cur) {
    return rows.indexOf(cur) < 0 ? 'start' : cur;
  },
  /**
   * The neighbouring tab (Q/E, LB/RB), clamped to the ends.
   * @param {string} tab The current tab.
   * @param {number} d -1 for left, +1 for right.
   * @return {string} The new tab.
   */
  tabStep(tab, d) {
    const i = TABS.indexOf(tab);
    return TABS[Math.max(0, Math.min(TABS.length - 1, (i < 0 ? 0 : i) + d))];
  },
};
AX.MenuNav = MenuNav;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
