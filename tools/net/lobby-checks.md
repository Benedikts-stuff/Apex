# Lobby checks (two or three browser tabs, no Supabase)

Setup for all checks:

1. `python3 tools/lobbyserve.py 8652`
2. Tab A: `http://localhost:8652/?lobby=TESTA` (joins first: host; a lobby code is 5 of A-Z and 2-9 without I and O). Tab B: `http://127.0.0.1:8652/?lobby=TESTA` (guest).
   A third rider (tab C) needs a third origin, e.g. `http://[::1]:8652/?lobby=TESTA` or another browser profile.
3. In every tab first: `localStorage.apex3_settings = JSON.stringify(Object.assign(JSON.parse(localStorage.apex3_settings || '{}'), { vol: 0 }))`, reload.
4. A tab in the background gets no animation frames (the browser stops them), so its game stands still. In every tab that is not
   in front, first: `window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16); APEX._r.resetClock(); APEX._r.frame(performance.now())`.
5. The snippets run in the page's console (`APEX` is the game state, `AX` the namespace, `AX.Online.Lobby` the lobby).
   Shorthands used below: `L = AX.Online.Lobby`, `item(id)` = run the lobby action with that id: `APEX._ui.menuItem(id)` (exposed for
   these checks). Since Task 9 the lobby is the main screen in lobby mode, and the ids are what its controls do: `start` (the host's START),
   `ready` (a guest's START: BEREIT / DOCH NICHT BEREIT), `watchrace` (START while a race is on: RENNEN ANSEHEN), `track` (the host's
   track carousel one on), `laps` (the host's laps one on), `watch` (the panel's row: ZUSCHAUEN / DOCH MITFAHREN), and the corner's
   `copy` (LINK KOPIEREN, drawn in the lobby panel's head: on FAHREN the corner's first stop, Left from VERLASSEN), `leave`. The same by keys: `APEX._ms.tab` is `'garage'` or `'fahren'` (Q / E), `APEX._ms.row` a row key of
   `AX.MenuNav.rows(tab, { lobby, host, laps, players })`; on FAHREN a guest's Up/Down walks only watch, start and corner (track, weather
   and laps are the host's, shown locked); his bike and aids are on GARAGE.

## Offline smoke (after any change to the session code)

- **race against the AI**: offline, mode race, 3 opponents → after GO `APEX.ai[0] === null && APEX.ai.length === APEX.bikes.length`; after 3 s every AI bike moves and yours only on your input.
- **circuit time trial**: offline, mode tt, track waldring → `APEX.player.flying === true`.

## The lobby holds together (v296)

Scripted in `tools/ui/lobby_sync.check.mjs` (two headless pages): many track changes in a row, lost connections, a start that waits
for a slow rider, a start message that gets lost, the times after a race. The stand-in (`tools/lobbymock.js`) shuts a channel at the
sixth `track()`/`untrack()` within 30 s, as Supabase does; `window.__rtDrop('apex-lobby-')` cuts a page's connection by hand.

The times of a race with friends go to the leaderboard (v297): `tools/ui/online_times.check.mjs` (a circuit) and with `pass` (an open
road), the server's check on its own in `tools/net/grid-slot.check.js`.

## Task 9 - the lobby is the main screen

Scripted in `tools/ui/lobby_main.check.mjs` (two headless pages on lobbyserve): the panel with code and players, a guest's Up/Down
skipping the host's rows, a guest's bike in the host's list, the host's track and weather in the guest's cards without a build, START
waiting for READY, the best time with NASS, and a guest still downloading his bike at the host's START (progress, one build each). By hand:

- **Esc never leaves by itself**: Escape on the lobby screen → `APEX._ms.row` → `'corner'` with VERLASSEN chosen, `L.status` still `'in'`; Enter → left.
- **host's players row**: A with B in the lobby: from START, ArrowUp twice (watch, players) → `APEX._ms.row` → `'players'`, B's row in the panel lit (`.lb-pl.on`). (Task 10 hangs its action there.)

## Task 10 - kick, the race's end, back in one press

Scripted in `tools/ui/lobby_rules.check.mjs` (three headless pages on lobbyserve: localhost, 127.0.0.1, [::1]): the host's RAUSWERFEN
(Enter asks RAUSWERFEN?, Enter again kicks: the message, the code gone from the address), the kicked one kicked again within 3 s when
he opens the link again (his page quiet first - the bikes behind the menu all in and drawn, his join held until then, 60 s at most -
then 3 s with nothing left out, from the later of the host seeing him and his page quiet to the kick's message, on his page's clock), a
guest's kick ignored; focus to START when the laps row (open road) or the players row (last guest gone)
goes; a 1-lap Waldring race with A put on the line and B standing: ENDE IN in B's HUD, B out (nicht im Ziel) after the 45 s (run 40 s
ahead with `AX.Online.now = () => Date.now() + 40000`) even with the host's `end` message dropped on B (the host's presence
`ended`), ZURÜCK ZUR LOBBY chosen, one Enter to the lobby on START; B staying on his results holds nothing up: A's START reads START
(B's row: beim Ergebnis) and starts race 2 for A, not a view of the ended race. By hand:

- **the cap**: B before the host's START: `const o = L.onmsg; L.onmsg = (m) => { if (m.k === 'start') window.__cap = m.cap; o(m); }` → after GO
  `__cap` is the slowest bike's bronze × laps × 2 (`AX.Medals.times(bike, track).b`). Nobody finishes; run the clock past
  `APEX.net.startAt + __cap * 1000` on both (`AX.Online.now = () => Date.now() + <ms>`) → both results, both `nicht im Ziel`.
- **the host back in the lobby**: A finishes and goes to the lobby at once; B rides on → B is still out 45 s after A's finish (the host's timer, not his race, sends `end`).
- **everyone in**: A and B both finish → the race ends at once (A's presence `ended` is the race within a second; no 45 s wait), A's START reads START with B still on his results.
- (the presence carries no `level` any more: nothing in the lobby shows it since the redesign)

## Task 2 - WATCH, and who races

- **watch lets the host start**: B: `item('watch')`. A: `item('start')`. After 1 s:
  A: `APEX.state` → `'countdown'`; `APEX._netOrder().length` → `1`.
  B: `APEX.spectate` → `true`; `L.meta.st` → `'watch'`.
- **all watch**: A: `item('watch')`, B: `item('watch')`, A: `item('start')`. Both: `APEX.state` → `'menu'`; A's lobby note shows `T.lbNoRiders`.
- **ready clears watch**: B: `item('watch')`, then `item('ready')` → `L.meta.watch === false && L.meta.ready === true`.
- **spectator sends nothing**: during a race B watches: `let n = 0; const s0 = L.send; L.send = (m) => { if (m.k === 's') n++; return s0(m); }; await new Promise((r) => setTimeout(r, 3000)); L.send = s0; n` → `0`.
- **grid over riders**: A (host) and C race, B watches: C's `APEX.net.slot` → `1`, A's → `0`.
- **older host**: B in the lobby with `L.meta.watch` false: `APEX._lobbyMsg({ k: 'start', race: 99, at: AX.Online.now() + 8000, track: APEX._settings.track, laps: 3, sky: APEX._settings.sky })` (no `riders`) → B races: `APEX.spectate` → `false`, `APEX.state` → `'countdown'` after loading.

## Task 3 - the viewer

A races, B watches (Task 2's setup). A second racer for B to switch to can be faked in B: a peer entry and states from it,
`L.peers.fake = { id: 'fake', name: 'Fake', race: APEX.net.race, st: 'race', bike: 'strada' }` and, every 100 ms,
`APEX._lobbyMsg({ k: 's', r: APEX.net.race, f: 'fake', d: <A's last state from APEX.remote, packed, x + 20>, b: 'strada' })`.

- **spectator follows the leader**: in B after GO: `APEX.watch` → A's id; `Math.hypot(APEX.camLook.x - APEX.remote[APEX.watch].b.x, APEX.camLook.z - APEX.remote[APEX.watch].b.z)` → `< 12`.
- **switching**: with the fake racer, ArrowRight in B → `APEX.watch` becomes the other id; over the next 10 frames no camera step is larger than 3× the median step.
- **HUD shows the watched rider**: in B, `+document.getElementById('hSpeed').textContent` is within 2 of `Math.round(APEX.remote[APEX.watch].b.speed * 3.6)`.
- **own bike hidden and still**: in B, `APEX.vis[0].root.visible` → `false`; `APEX.player.x` unchanged over 2 s.
- **spectator menu**: Esc in B opens the race menu (`APEX.netMenu` → `true`), the race goes on (`APEX.state` → `'race'`); its *To lobby* → `AX.Online.Lobby.meta.st` → `'lobby'`.
- **rider leaves while watched**: B watches the fake racer; stop its states → within 6 s `APEX.watch` is A's id; no console errors.

## Task 4 - joining a race in progress, watching after your finish

- **join mid-race**: A races alone (B in the lobby, not watching); after GO in B: the lobby menu has `watchrace` (`APEX._ui.menuItem('watchrace')` → `true`);
  within 2 s `APEX.spectate` → `true`, `APEX.state` → `'race'` (no countdown), `APEX.watch` → A's id, and `APEX.raceTime` is within 0.5 s of A's `APEX.raceTime`.
- **watch after finish**: A and B race; when A has finished (results shown): A's results list has `T.watchRest` while B races; it shows the race with
  `APEX.watch` → B's id; Escape brings the results back; once B has finished the item is gone. (A quick finish: in A, `APEX._r` frames with the
  AI riding; or set B to finish by `APEX._lobbyMsg({ k: 'fin', race: APEX.net.race, time: 99, f: <B's id> })` in A.)
- **spectator's results**: B watched the whole race; when every racer has finished, B shows the online results: `APEX.state` → `'results'`,
  `document.getElementById('resTitle').textContent` → `'–'`; *To lobby* → `L.meta.st` → `'lobby'`, `L.meta.watch` → `true`.
- **next start pulls the spectator in**: B still on the results of the last race, `L.meta.st === 'watch'`; A starts again → B: `APEX.net.race` is the new race, `APEX.spectate` → `true`.

## Task 5 - the replay with everyone

- **replay only when over**: A finishes first → A's results have no *Replay* while B rides; once B has finished it appears.
- **replay shows everyone to the end**: A won clearly; A starts the replay → after 2 s `Object.values(APEX.remote).filter((r) => r.replay && r.vis.root.visible).length` → `1`;
  at `APEX.replayT` = A's finish + 3 s, A's own bike is still drawn and moving (from A's own recording) and B's is still riding;
  the replay ends (`APEX.state` → `'results'`) within 2 s after `AX.NetRec.end(APEX.netRec) + 1.6`.
- **switch in replay**: during the replay ArrowRight → `APEX.watch` → B's id, and the camera follows B.
- **recording size**: after the race, `JSON.stringify(APEX.netRec).length` stays under 1.5 MB per rider-minute (`< 3e6` for two riders and two minutes).
- **offline replay unchanged**: a solo time trial's replay plays your run and ends 1.6 s after it (`APEX.netRec` → `null`).
