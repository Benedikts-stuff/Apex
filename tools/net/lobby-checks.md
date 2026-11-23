# Lobby checks (two or three browser tabs, no Supabase)

Setup for all checks:

1. `python3 tools/lobbyserve.py 8652`
2. Tab A: `http://localhost:8652/?lobby=TESTA` (joins first: host; a lobby code is 5 of A-Z and 2-9 without I and O). Tab B: `http://127.0.0.1:8652/?lobby=TESTA` (guest).
   A third rider (tab C) needs a third origin, e.g. `http://[::1]:8652/?lobby=TESTA` or another browser profile.
3. In every tab first: `localStorage.apex3_settings = JSON.stringify(Object.assign(JSON.parse(localStorage.apex3_settings || '{}'), { vol: 0 }))`, reload.
4. A tab in the background gets no animation frames (the browser stops them), so its game stands still. In every tab that is not
   in front, first: `window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16); APEX._r.resetClock(); APEX._r.frame(performance.now())`.
5. The snippets run in the page's console (`APEX` is the game state, `AX` the namespace, `AX.Online.Lobby` the lobby).
   Shorthands used below: `L = AX.Online.Lobby`, `item(id)` = run the lobby menu item with that id:
   `APEX._ui.menuItem(id)` (exposed for these checks).

## Task 2 - WATCH, and who races

- **watch lets the host start**: B: `item('watch')`. A: `item('start')`. After 1 s:
  A: `APEX.state` → `'countdown'`; `APEX._netOrder().length` → `1`.
  B: `APEX.spectate` → `true`; `L.meta.st` → `'watch'`.
- **all watch**: A: `item('watch')`, B: `item('watch')`, A: `item('start')`. Both: `APEX.state` → `'menu'`; A's lobby note shows `T.lbNoRiders`.
- **ready clears watch**: B: `item('watch')`, then `item('ready')` → `L.meta.watch === false && L.meta.ready === true`.
- **spectator sends nothing**: during a race B watches: `let n = 0; const s0 = L.send; L.send = (m) => { if (m.k === 's') n++; return s0(m); }; await new Promise((r) => setTimeout(r, 3000)); L.send = s0; n` → `0`.
- **grid over riders**: A (host) and C race, B watches: C's `APEX.net.slot` → `1`, A's → `0`.
- **older host**: B in the lobby with `L.meta.watch` false: `APEX._lobbyMsg({ k: 'start', race: 99, at: AX.Online.now() + 8000, track: APEX._settings.track, laps: 3, sky: APEX._settings.sky })` (no `riders`) → B races: `APEX.spectate` → `false`, `APEX.state` → `'countdown'` after loading.
