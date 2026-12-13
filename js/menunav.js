/* APEX menu navigation: which rows the GARAGE and FAHREN tabs offer (per role: solo, lobby host, lobby guest), how Up/Down walks them
   and how Q/E (LB/RB) switch the tab. Rows are keys, not elements. No DOM: the browser loads it before game.js, Node loads it for
   tools/ui/menunav.test.js. c = { lobby, host, laps, players, race, week } (laps / players: the lobby rules the host may change; alone: race = RENNEN is chosen, then
   laps = the track is closed and has laps, and the race settings are rows of FAHREN; week = WOCHE is chosen: the week picks the track and the weather, no rows of
   their own). */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};
  const TABS = ['garage', 'fahren'];
  const GARAGE = ['bike', 'assist', 'tc', 'abs', 'wc', 'eb', 'cam', 'start', 'corner'];
  const MenuNav = {
    TABS, START_TAB: 'fahren',
    rows(tab, c) {
      c = c || {};
      if (tab === 'garage') return GARAGE.slice();
      if (!c.lobby && c.week) return ['mode', 'start', 'corner'];
      if (!c.lobby) return ['track', 'weather', 'mode'].concat(c.race ? (c.laps ? ['laps'] : []).concat(['opp', 'diff']) : [], ['start', 'corner']);
      if (!c.host) return ['watch', 'start', 'corner'];                                  // a guest: track, weather, laps are locked
      return ['track', 'weather'].concat(c.laps ? ['laps'] : [], c.players ? ['players'] : [], ['watch', 'start', 'corner']);
    },
    step(rows, cur, d) {                                                                  // one row up (-1) / down (+1), clamped
      const i = rows.indexOf(cur);
      if (i < 0) return rows[0];
      return rows[Math.max(0, Math.min(rows.length - 1, i + d))];
    },
    fix(rows, cur) { return rows.indexOf(cur) < 0 ? 'start' : cur; },                    // a row that vanished (role change) falls back to START
    tabStep(tab, d) { const i = TABS.indexOf(tab); return TABS[Math.max(0, Math.min(TABS.length - 1, (i < 0 ? 0 : i) + d))]; },
  };
  AX.MenuNav = MenuNav;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
