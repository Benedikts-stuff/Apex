/* APEX: the lobby is the main screen (Phase 1 design E). Two browsers in one lobby (tools/lobbyserve.py, no Supabase): A first, the host;
   B the guest. The main screen in lobby mode (FAHREN) has the track carousel and a lobby panel with the code and a row per player (bike,
   best time, ready). The guest's track, weather and laps are the host's (shown locked, skipped by Up/Down): from START ArrowUp lands on
   his watching row and goes no further; his bike is on GARAGE.
   A guest's new bike shows in the host's list; the host's new track and weather show in the guest's cards and build nothing; the host's
   START waits for everyone to be ready; a player's server best (his own, on the lobby track with his bike) shows in the list, with NASS
   when it was wet. B's net is slow and his background bikes held: his own new bike is still downloading when the host presses START,
   and the host's bike is one he has not got - his loading screen counts both in percent, the start waits for him, one build each.
   Writes shots/task-9-host.png and task-9-guest.png (1280x720) when run with SHOTS=dir.   node tools/ui/lobby_main.check.mjs */
import fs from 'fs';
import path from 'path';
import { startServer, openGame, sleep } from './lib.mjs';

let bad = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
const shots = process.env.SHOTS;
const row = (p) => p.ev('APEX._ms.row');      // (a row key: AX.MenuNav.rows)
// keys on a row: the row set and the keys pressed in one go (a lobby update in between would draw the screen and put a guest's locked row back to START)
const keysAt = (p, r, codes) => p.ev(`(() => { APEX._ms.row = ${JSON.stringify(r)}; for (const code of ${JSON.stringify(codes)}) for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true, cancelable: true })); })()`);
const builds = (p) => p.ev('APEX._builds');
const me = (n) => ({ apex_online_v1: { id: 'test-' + n, secret: 'secret-' + n, name: n } });
const NOT_READY = 'Noch nicht alle bereit.';

async function inLobby(p, who) {
  try { await p.waitFor('window.AX && AX.Online.Lobby.status === "in" && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")', 300000); }
  catch (e) { throw new Error(who + ' not in the lobby: ' + await p.ev('JSON.stringify({ lobby: window.AX && AX.Online.Lobby.status, state: window.APEX && APEX.state, world: !!(window.APEX && APEX.world), scr: window.APEX && APEX._ms.scr, msg: window.APEX && APEX._ms.lobbyMsg })').catch(() => '?')); }
}
// B's row in A's player list: its text
const rowOf = (p, name) => p.ev(`(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => x.textContent.includes(${JSON.stringify(name)})); return r ? r.textContent : ''; })()`);

const srv = await startServer({ lobby: true });
let A, B;
try {
  A = await openGame(srv.port, { host: 'localhost', query: '?lobby=TESTA', storage: me('Anna'), settings: { track: 'pass', bike: 'supermoto', sky: 'violet', lang: 'de' }, size: [1280, 720] });
  await inLobby(A, 'A');
  B = await openGame(srv.port, { host: '127.0.0.1', query: '?lobby=TESTA', storage: me('Bert'), settings: { track: 'pass', bike: 'corsa', lang: 'de' }, size: [1280, 720], net: { mbit: 4, latencyMs: 20 } });
  await B.waitFor('window.AX && AX.Assets && AX.Assets.hold && window.APEX && APEX.state === "menu"', 300000);
  await B.ev('void AX.Assets.hold(new Promise(() => {}))');      // (B's background bikes wait: the bikes he has not got stay unfetched until he needs them)
  await inLobby(B, 'B');
  await A.waitFor('AX.Online.Lobby.list().length === 2', 20000); await B.waitFor('AX.Online.Lobby.list().length === 2', 20000);
  ok(await A.ev('AX.Online.Lobby.isHost()') && !(await B.ev('AX.Online.Lobby.isHost()')), 'A hosts, B is the guest');
  const a0 = await builds(A), b0 = await builds(B);

  // the main screen in lobby mode: the carousels and the lobby panel with both players
  const look = await A.ev(`({ scr: APEX._ms.scr, main: !document.getElementById('mMain').classList.contains('hidden'), tracks: !!document.querySelector('#mMain .mm-tracks'),
    panel: !!document.querySelector('#mMain .lobby-panel'), rows: document.querySelectorAll('#mMain .lobby-panel .lb-pl').length, code: (document.querySelector('#mMain .lobby-panel') || {}).textContent || '',
    board: !document.getElementById('mBoard').classList.contains('hidden') })`);
  ok(look.scr === 'lobby' && look.main && look.tracks && look.panel && !look.board, 'A: the main screen with the track carousel and the lobby panel, no separate lobby board');
  ok(look.rows === 2 && look.code.includes('TESTA'), 'A: the panel shows the code and 2 player rows (' + look.rows + ')');
  ok((await A.ev('document.getElementById("mFoot").textContent')).includes('Esc'), 'A: the lobby footer comes from the hint rows (Esc in it)');

  // the guest: START first on FAHREN; Up skips the host's rows (track, weather, laps)
  ok(await row(B) === 'start' && await B.ev('APEX._ms.tab') === 'fahren', 'B starts on FAHREN, START (' + await row(B) + ')');
  ok((await B.ev('document.querySelector("#mMain .act-start").textContent')) === 'BEREIT', 'B: START reads BEREIT for a guest');
  await B.key('ArrowUp'); ok(await row(B) === 'watch', 'B: ArrowUp from START: his watching row (' + await row(B) + ')');
  await B.key('ArrowUp'); ok(await row(B) === 'watch', 'B: no further up: track and weather are the host\'s');
  const locked = await B.ev('[...document.querySelectorAll("#mMain .mm-row.locked")].map((r) => r.className).join(" | ")');
  ok(/mm-tracks/.test(locked) && /mm-weather/.test(locked) && (await B.ev('document.getElementById("mMain").textContent')).includes('WÄHLT DER GASTGEBER'), 'B: track and weather shown locked, with the note (' + locked + ')');
  // Escape never leaves the lobby by itself: it goes to VERLASSEN in the corner
  await B.key('Escape');
  ok(await row(B) === 'corner' && await B.ev('AX.Online.Lobby.status') === 'in' && await B.ev('document.querySelector("#mMain .mm-corner span.on").textContent') === 'VERLASSEN', 'B: Escape: the corner\'s VERLASSEN, still in the lobby');
  await B.key('KeyQ'); await B.ev('APEX._ms.row = "bike"');      // (GARAGE: his bike)

  // the guest's new bike shows in the host's list within 2 s
  const bk0 = await B.ev('APEX._settings.bike');
  await B.key('ArrowRight'); const bk1 = await B.ev('APEX._settings.bike'), name1 = await B.ev('AX.BIKES[APEX._settings.bike].name');
  ok(bk1 !== bk0, 'B: ArrowRight on the bike row picks another bike (' + bk0 + ' > ' + bk1 + ')');
  const t0 = Date.now(); try { await A.waitFor(`[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].some((r) => r.textContent.includes('Bert') && r.textContent.includes(${JSON.stringify(name1)}))`, 2000); } catch (e) { /* below */ }
  ok((await rowOf(A, 'Bert')).includes(name1), 'A: B\'s row shows his new bike ' + name1 + ' (' + (Date.now() - t0) + ' ms)');

  // the guest cannot pick the track or the weather
  const tr0 = await B.ev('APEX._settings.track'), sk0 = await B.ev('APEX._settings.sky');
  await B.key('KeyE');      // (FAHREN)
  await keysAt(B, 'track', ['ArrowRight', 'Enter']);
  await keysAt(B, 'weather', ['ArrowRight']);
  await sleep(300);
  ok(await B.ev('APEX._settings.track') === tr0 && await B.ev('APEX._settings.sky') === sk0, 'B: ArrowRight on the track and weather rows changes nothing');
  ok(!(await A.ev('AX.Online.Lobby.peers["test-Bert"].ready')), '... and Enter on the locked track row did not set him ready');
  await B.ev('document.querySelector("#mMain .mm-tracks .mm-chev[data-step=\\"1\\"]").click()'); await sleep(200);
  ok(await B.ev('APEX._settings.track') === tr0, 'B: a click on the track chevron changes nothing');

  // the host picks track and weather: the guest's cards follow, nothing is built
  await A.ev('APEX._ms.row = "track"'); await A.key('ArrowRight'); await A.key('ArrowRight');
  await A.ev('APEX._ms.row = "weather"'); await A.key('ArrowRight');
  const tr = await A.ev('APEX._settings.track'), sk = await A.ev('APEX._settings.sky');
  ok(tr !== tr0 && sk !== sk0, 'A: the host picked ' + tr + ' and ' + sk);
  // (30 s: a slow guest's page may be busy a few seconds drawing the cards of a bike that just came in)
  try { await B.waitFor(`APEX._settings.track === ${JSON.stringify(tr)} && APEX._settings.sky === ${JSON.stringify(sk)} && (document.querySelector('#mMain .mm-tracks .mm-card.on') || {}).dataset.track === ${JSON.stringify(tr)}`, 30000); }
  catch (e) { throw new Error('B did not follow the host: ' + await B.ev('JSON.stringify({ track: APEX._settings.track, sky: APEX._settings.sky, meta: AX.Online.Lobby.meta.track, host: AX.Online.Lobby.peers["test-Anna"] && AX.Online.Lobby.peers["test-Anna"].track, hsky: AX.Online.Lobby.peers["test-Anna"] && AX.Online.Lobby.peers["test-Anna"].sky })')); }
  ok(await B.ev('document.querySelector("#mMain .mm-weather span.on").dataset.sky') === sk, 'B: his card shows the host\'s track and weather');
  ok(await builds(A) === a0 && await builds(B) === b0, 'the host\'s picks built nothing (' + (await builds(A) - a0) + ', ' + (await builds(B) - b0) + ')');

  // the host's START with the guest not ready: the note, no start
  await A.ev('APEX._ms.row = "start"'); await A.key('Enter'); await sleep(300);
  ok((await A.ev('document.getElementById("mMain").textContent')).includes(NOT_READY) && await A.ev('APEX.state') === 'menu', 'A: START with B not ready says "' + NOT_READY + '"');

  // the host's players row: Left/Right picks a player (Task 10 hangs its action there)
  await A.key('ArrowUp'); ok(await row(A) === 'watch', 'A: ArrowUp from START: his watching row (' + await row(A) + ')');
  await A.key('ArrowUp'); ok(await row(A) === 'players', 'A: ArrowUp again: the players row (' + await row(A) + ')');
  ok((await A.ev('(document.querySelector("#mMain .lobby-panel .lb-pl.on") || {}).textContent || ""')).includes('Bert'), 'A: the other player is selected');

  // a best time: B's own server best on the lobby track with his bike, wet
  await B.ev(`AX.Online.board = async (track, bike) => ({ track, bike, riders: 1, me: { place: 1, of: 1, time: 101.234, runId: 'r1' },
    rows: [{ place: 1, runId: 'r1', name: 'Bert', me: true, bike, weather: 'wet', time: 101.234 }] })`);
  await B.key('KeyQ'); await B.ev('APEX._ms.row = "bike"'); await B.key('ArrowLeft'); await B.key('ArrowLeft');      // (back past his first bike: one he has not got)
  const bk2 = await B.ev('APEX._settings.bike'), name2 = await B.ev('AX.BIKES[APEX._settings.bike].name'), file2 = await B.ev('AX.Assets.bikeFile(APEX._settings.bike)');
  try { await A.waitFor(`[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].some((r) => r.textContent.includes('Bert') && r.textContent.includes('1:41.2') && r.textContent.includes(${JSON.stringify(name2)}))`, 15000); } catch (e) { /* below */ }      // (the stub answers for every bike: wait for his last one)
  const rb = await rowOf(A, 'Bert');
  ok(rb.includes('1:41.2') && rb.includes('NASS') && rb.includes(name2), 'A: B\'s row shows his best 1:41.2 with NASS on ' + name2 + ' (' + rb + ')');
  ok(/–/.test(await rowOf(A, 'Anna')), 'A: no best of his own: "–"');

  // B ready (START), A START: B's own bike still on its way and the host's bike not yet his - progress, the start waits, one build each
  ok(!!file2, 'B: his new bike (' + bk2 + ') is still downloading');
  const hostBike = await A.ev('APEX._settings.bike'), hostFile = await B.ev('AX.Assets.bikeFile(' + JSON.stringify(hostBike) + ')');
  ok(!!hostFile, 'B has not got the host\'s bike (' + hostBike + ')');
  await B.ev(`(() => { window.__load = []; const el = document.getElementById('loadText');
    new MutationObserver(() => { const t = el.textContent; if (window.__load[window.__load.length - 1] !== t) { window.__load.push(t); if (/Warte|Waiting/.test(t)) window.__atWait = { own: AX.Assets.bikeReady(${JSON.stringify(bk2)}), host: AX.Assets.bikeReady(${JSON.stringify(hostBike)}) }; } }).observe(el, { childList: true, characterData: true, subtree: true }); })()`);
  for (let k = 0; k < 7; k++) await B.key('ArrowDown');
  ok(await row(B) === 'start', 'B: ArrowDown past his aids and camera: START');
  await B.key('Enter');
  await A.waitFor('AX.Online.Lobby.peers["test-Bert"] && AX.Online.Lobby.peers["test-Bert"].ready', 30000);
  ok((await rowOf(A, 'Bert')).includes('✓'), 'A: B\'s row shows him ready');
  if (shots) {
    fs.mkdirSync(shots, { recursive: true }); await A.ev('APEX._ms.row = "start"; APEX._ui.renderMain()'); await sleep(2500);
    await A.shot(path.join(shots, 'task-9-host.png')); await B.shot(path.join(shots, 'task-9-guest.png'));
  }
  await A.ev(`(() => { const L = AX.Online.Lobby, s0 = L.send; L.send = (m) => { if (m.k === 'start') window.__start = { prep: (L.peers['test-Bert'] || {}).prep, race: m.race }; return s0(m); }; })()`);
  await A.ev('APEX._ms.row = "start"'); await A.key('Enter');
  await A.waitFor('APEX.state === "countdown" || APEX.state === "race"', 300000); await B.waitFor('APEX.state === "countdown" || APEX.state === "race"', 300000);
  const log = await B.ev('window.__load'), pct = log.map((t) => /(\d+)\s*%/.exec(t)).filter(Boolean).map((m) => +m[1]);
  ok(pct.length >= 2 && pct[pct.length - 1] > pct[0], 'B: the loading screen counts his downloads up in percent (' + pct.join(' ') + ')');
  const atWait = await B.ev('window.__atWait');
  ok(atWait && atWait.own && atWait.host, 'B: his own bike and the host\'s are in before he says he is ready (' + JSON.stringify(atWait) + ')');
  const st = await A.ev('window.__start');
  ok(st && st.prep === st.race, 'A: the start went out once B had the world built (' + JSON.stringify(st) + ')');
  ok(await builds(A) === a0 + 1 && await builds(B) === b0 + 1, 'the host\'s START: one build each (' + (await builds(A) - a0) + ', ' + (await builds(B) - b0) + ')');
  const reqs = B.requests().filter((u) => u.includes(file2) || u.includes(hostFile));
  ok(reqs.length === 2, 'B fetched each of the two bike files once (' + reqs.length + ')');
} catch (e) { bad++; console.log('FAIL ' + e.message); }
finally { if (A) await A.close(); if (B) await B.close(); srv.stop(); }
process.exit(bad ? 1 : 0);
