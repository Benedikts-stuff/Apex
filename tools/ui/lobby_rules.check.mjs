/**
 * @fileoverview Checks the lobby's rules (Design E, Task 10 of
 * docs/superpowers/plans/2026-11-30-phase1-haerten.md).
 *
 * Three browsers in one lobby (tools/lobbyserve.py, no Supabase), each its own
 * origin: A (localhost) first, the host; B (127.0.0.1) and C ([::1]) guests.
 * Needs python3 and Chrome (see tools/ui/lib.mjs).
 * - Kick: the host picks C in the player list, Enter asks RAUSWERFEN?, Enter
 *   again kicks: C is out of the lobby with the message, the code gone from
 *   his address. C opens the lobby link again: kicked again within 3 s, the
 *   host doing nothing (he sends the kick again on the presence sync).
 *   Her page is quiet first: she reaches the lobby (the link's join asks the
 *   server's /api/config first) only once the bikes behind the menu are all in
 *   and drawn. Their loading holds a swiftshader page up for seconds at a time
 *   and has nothing to do with the kick; at most 60 s after the loading screen
 *   went, else a FAIL. Then 3 s, no exclusions, both ends on her page's clock:
 *   from the later of the host seeing her and her page quiet, to the kick's
 *   message on her screen. A guest cannot kick.
 * - Focus: the host's laps row goes when the track becomes an open road, the
 *   players row when the last guest leaves: focus to START.
 * - Race end: A and B race on Waldring, 1 lap. A finishes (put on the line),
 *   B stands. B's HUD shows ENDE IN from A's finish; the clock runs 40 s ahead
 *   on every page; B drops the host's end message and is out (nicht im Ziel)
 *   all the same within 46 s of A's finish, his results have ZURÜCK ZUR
 *   LOBBY chosen. One Enter takes A to the lobby on START. B stays on his
 *   results: the ended race holds nothing up. A's START reads START and starts
 *   race 2 for A, not a view of the ended race.
 * - The last rider in: race 3, A and B both put on the line. The host ends the
 *   race at once, not 45 s on: A back in the lobby while B reads his results,
 *   START reads START within seconds; the host's presence says ended; B back:
 *   BEREIT.
 *
 * Writes shots/task-10-endin.png (B's HUD countdown, 1280x720) when run with
 * SHOTS=dir.
 *
 *     node tools/ui/lobby_rules.check.mjs
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
// A row key: AX.MenuNav.rows.
const row = (p) => p.ev('APEX._ms.row');
const me = (n) =>
    ({apex_online_v1: {id: 'test-' + n, secret: 'secret-' + n, name: n}});
const KICKED = 'Vom Gastgeber aus der Lobby entfernt.';
const ASK = 'RAUSWERFEN?';
const END_IN = 'ENDE IN';
const DNF = 'nicht im Ziel';
const BACK = 'ZURÜCK ZUR LOBBY';
const IN =
    'window.AX && AX.Online.Lobby.status === "in" && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';

async function inLobby(p, who) {
  try {
    await p.waitFor(IN, 300000);
  } catch (e) {
    throw new Error(
        who + ' not in the lobby: ' +
        await p
            .ev('JSON.stringify({ lobby: window.AX && AX.Online.Lobby.status, state: window.APEX && APEX.state, world: !!(window.APEX && APEX.world), msg: window.APEX && APEX._ms.lobbyMsg })')
            .catch(() => '?'));
  }
}
const rowOf = (p, name) => p.ev(
    `(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => x.textContent.includes(${
        JSON.stringify(name)})); return r ? r.textContent : ''; })()`);
const selRow = (p) => p.ev(
    '(document.querySelector("#mMain .lobby-panel .lb-pl.on") || {}).textContent || ""');
const toastOf = (p) => p.ev(
    '(() => { const t = document.getElementById("toast"); return { text: t.textContent, shown: t.classList.contains("show") && t.getClientRects().length > 0 }; })()');

const srv = await startServer({lobby: true});
let A;
let B;
let C;
try {
  // Light graphics: three swiftshader pages at once.
  const set = (bike, quality = 'trash') =>
      ({track: 'waldring', laps: 1, bike, sky: 'violet', lang: 'de', quality});
  A = await openGame(srv.port, {
    host: 'localhost',
    query: '?lobby=TESTA',
    storage: me('Anna'),
    settings: set('corsa'),
  });
  await inLobby(A, 'A');
  B = await openGame(srv.port, {
    host: '127.0.0.1',
    query: '?lobby=TESTA',
    storage: me('Bert'),
    settings: set('supermoto', 'low'),
    size: [1280, 720],
  });
  await inLobby(B, 'B');
  C = await openGame(srv.port, {
    host: '[::1]',
    query: '?lobby=TESTA',
    storage: me('Cleo'),
    settings: set('strada'),
  });
  await inLobby(C, 'C');
  await A.waitFor('AX.Online.Lobby.list().length === 3', 20000);
  ok(await A.ev('AX.Online.Lobby.isHost()'), 'A hosts a lobby of three');

  // A guest cannot kick: the others take a kick only from the host.
  await B.ev('AX.Online.Lobby.send({ k: "kick", id: "test-Anna" })');
  await sleep(1500);
  ok(await A.ev('AX.Online.Lobby.status') === 'in',
     'a kick sent by a guest: the host stays');

  // The host picks C in the list: Enter asks, Enter again kicks.
  await A.ev(
      `(() => { const L = AX.Online.Lobby, s0 = L.send; window.__kicks = []; L.send = (m) => { if (m.k === 'kick') window.__kicks.push({ id: m.id, t: Date.now() }); return s0(m); }; })()`);
  ok(await row(A) === 'start', 'A starts on START');
  await A.key('ArrowUp');
  ok(await row(A) === 'watch', 'A: ArrowUp: his watching row');
  await A.key('ArrowUp');
  ok(await row(A) === 'players', 'A: ArrowUp again: the players row');
  for (let k = 0; k < 3 && !(await selRow(A)).includes('Cleo'); k++) {
    await A.key('ArrowRight');
  }
  ok((await selRow(A)).includes('Cleo'), 'A: Cleo chosen in the list');
  await A.key('Enter');
  const ask = await A.ev(
      '(document.querySelector("#mMain .lobby-panel .lb-pl.on .pbtn") || {}).textContent || ""');
  ok(ask === ASK, 'A: Enter on her row asks ' + ASK + ' (' + ask + ')');
  await sleep(500);
  ok(await C.ev('AX.Online.Lobby.status') === 'in',
     'C: still in after the question');
  await A.key('Enter');
  try {
    await C.waitFor('AX.Online.Lobby.status === "off"', 5000);
  } catch (e) { /* checked below */
  }
  ok(await C.ev('AX.Online.Lobby.status') === 'off',
     'C: out of the lobby after the second Enter');
  const t1 = await toastOf(C);
  ok(t1.text === KICKED && t1.shown,
     'C: the message "' + KICKED + '" on screen (' + JSON.stringify(t1) + ')');
  ok(!(await C.ev('location.search')).includes('lobby'),
     'C: the code is gone from his address (' + await C.ev('location.href') +
         ')');
  try {
    await A.waitFor('AX.Online.Lobby.list().length === 2', 10000);
  } catch (e) { /* checked below */
  }
  ok(await A.ev('AX.Online.Lobby.list().length') === 2,
     'A: two left in the lobby');

  // C opens the lobby link again: kicked again within 3 s, the host doing
  // nothing.
  const k0 = (await A.ev('window.__kicks')).length;
  // C's page is quiet once every bike of BIKE_ORDER is in, no card picture is
  // pending and the loading screen is gone; noted as __quietAt on its clock.
  // Until then its /api/config waits, so the link's join (AX.Online.check
  // first) starts on a quiet page. The kick's moment is noted as __kickedAt:
  // a MutationObserver's callback runs right after the task that kicked her.
  await C.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
    const quiet = () => !!(window.APEX && APEX._ready && window.AX && AX.Assets && AX.BIKE_ORDER.every((id) => AX.Assets.bikeReady(id)) && !APEX._ms.profT && document.getElementById('loading').classList.contains('hidden'));
    const gate = new Promise((res) => { const iv = setInterval(() => { if (quiet()) { clearInterval(iv); window.__quietAt = Date.now(); res(); } }, 50); });
    const f0 = window.fetch; window.fetch = function (u) { const a = arguments, me = this; return String(u && u.url || u).includes('/api/config') ? gate.then(() => f0.apply(me, a)) : f0.apply(me, a); };
    addEventListener('DOMContentLoaded', () => { const t = document.getElementById('toast'); if (t) new MutationObserver(() => { if (!window.__kickedAt && t.textContent === ${
        JSON.stringify(
            KICKED)}) window.__kickedAt = Date.now(); }).observe(t, { childList: true, characterData: true, subtree: true }); });
  })()`,
  });
  await C.reload();
  await C.waitFor(
      'window.APEX && APEX._ready && document.getElementById("loading").classList.contains("hidden")',
      300000);
  try {
    await C.waitFor('window.__quietAt', 60000);
  } catch (e) {
    throw new Error(
        'C\'s page never went quiet within 60 s of its loading screen: ' +
        await C
            .ev('JSON.stringify({ bikes: AX.BIKE_ORDER.filter((id) => !AX.Assets.bikeReady(id)), profT: !!APEX._ms.profT })')
            .catch(() => '?') +
        ' still to come');
  }
  // The host sends the kick the moment he sees her back in the lobby: from
  // then on, 3 s.
  try {
    await A.waitFor('window.__kicks.length > ' + k0, 300000);
  } catch (e) {
    throw new Error(
        'the host never sent the kick again: ' +
        await C
            .ev('JSON.stringify({ href: location.href, st: window.AX && AX.Online.Lobby.status, scr: window.APEX && APEX._ms.scr, toast: document.getElementById("toast").textContent })')
            .catch(() => '?') +
        ' A sees ' +
        await A.ev('AX.Online.Lobby.list().map((q) => q.id).join()'));
  }
  // From the later of the host seeing her and her page quiet (she can only
  // come after that) to the kick's message: 3 s, nothing left out.
  const tSeen = (await A.ev('window.__kicks'))[k0].t;
  const tQuiet = await C.ev('window.__quietAt');
  const tin = Math.max(tSeen, tQuiet);
  try {
    await C.waitFor(
        'window.__kickedAt && AX.Online.Lobby.status === "off"', 30000);
  } catch (e) { /* checked below */
  }
  const tSaw = Date.now();
  const tKick = await C.ev('window.__kickedAt || 0');
  const gone = await C.ev('AX.Online.Lobby.status') === 'off';
  const dt = (tKick || tSaw) - tin;
  ok(gone && tKick > 0 && dt <= 3000,
     'C opens the link again: kicked again within 3 s (' + dt +
         ' ms; her page quiet ' + ((tSeen - tQuiet) / 1000).toFixed(1) +
         ' s before the host saw her; seen here ' + (tSaw - tin) + ' ms on; ' +
         await C.ev('AX.Online.Lobby.status') + ')');
  const kicks = (await A.ev('window.__kicks')).slice(k0);
  ok(kicks.some((k) => k.id === 'test-Cleo'),
     'A sent the kick again by itself on the presence sync (' + kicks.length +
         ')');
  ok((await toastOf(C)).text === KICKED &&
         !(await C.ev('location.search')).includes('lobby'),
     'C: the message again, the code gone again');
  await C.close();
  C = null;
  try {
    await A.waitFor('AX.Online.Lobby.list().length === 2', 10000);
  } catch (e) { /* checked below */
  }

  // Focus: the laps row goes with an open road.
  await A.ev('APEX._ms.row = "laps"; APEX._ui.renderMain()');
  ok(await row(A) === 'laps', 'A: on the laps row');
  await A.ev(
      'APEX._settings.track = "pass"; AX.Online.Lobby.update({ track: "pass" })');
  await sleep(200);
  ok(await row(A) === 'start' &&
         !!(await A.ev('document.querySelector("#mMain .act-start.focus")')),
     'A: the track an open road (no laps row): focus on START (' +
         await row(A) + ')');
  await A.ev(
      'APEX._settings.track = "waldring"; AX.Online.Lobby.update({ track: "waldring", laps: 1 })');
  await B.waitFor('APEX._settings.track === "waldring"', 10000);

  // The race: B ready, A START.
  ok(await row(B) === 'start', 'B on START');
  await B.key('Enter');
  await A.waitFor(
      'AX.Online.Lobby.peers["test-Bert"] && AX.Online.Lobby.peers["test-Bert"].ready',
      20000);
  await A.ev('APEX._ms.row = "start"');
  await A.key('Enter');
  await A.waitFor('APEX.state === "race"', 300000);
  await B.waitFor('APEX.state === "race"', 300000);
  // B loses the host's 'end' (a broadcast can go missing): he must be out all
  // the same.
  await B.ev(
      `(() => { const L = AX.Online.Lobby, o = L.onmsg; window.__endLost = 0; L.onmsg = (m) => { if (m.k === 'end') { window.__endLost++; return; } o(m); }; })()`);
  await sleep(1500);
  ok(!(await B.ev('document.getElementById("hRem").textContent'))
          .includes(END_IN),
     'B: no ENDE IN before anyone finished (' +
         await B.ev('document.getElementById("hRem").textContent') + ')');

  // A on the line: one step and he is through.
  await A.ev(
      '(() => { const p = APEX.player; if (p.lap < 0) p.lap = 0; p.prog = APEX.track.length + 0.5; APEX._step(1); })()');
  await A.waitFor('APEX.player.finished', 5000);
  const tfin = Date.now();
  ok(await A.ev(
         'APEX.player.finished && APEX.net && APEX.net.fins[AX.Online.Lobby.meta.id] > 0'),
     'A finished (' +
         await A.ev('APEX.net && APEX.net.fins[AX.Online.Lobby.meta.id]') +
         ' s)');
  // 30 s: under swiftshader on a busy machine a page may draw a frame only
  // every few seconds.
  try {
    await B.waitFor(
        'document.getElementById("hRem").textContent.includes(' +
            JSON.stringify(END_IN) + ')',
        30000);
  } catch (e) { /* checked below */
  }
  const rem = await B.ev('document.getElementById("hRem").textContent');
  const secs = +((/ENDE IN\s*(\d+)/.exec(rem) || [])[1]);
  const since = (Date.now() - tfin) / 1000;
  ok(secs <= 45 && secs >= 45 - since - 2,
     'B: the HUD shows ENDE IN ' + secs + ' s, ' + since.toFixed(1) +
         ' s after A\'s finish (' + rem + ')');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await B.shot(path.join(shots, 'task-10-endin.png'));
  }

  // 40 s on: B is out.
  for (const p of [A, B]) {
    await p.ev('void (AX.Online.now = () => Date.now() + 40000)');
  }
  const ne0 = {
    A: await A.ev('APEX._netEnd()'),
    B: await B.ev('APEX._netEnd()'),
  };
  try {
    await B.waitFor('APEX.state === "results"', 46000 - (Date.now() - tfin));
  } catch (e) { /* checked below */
  }
  const tres = Date.now() - tfin;
  ok(await B.ev('APEX.state') === 'results' && tres <= 46000,
     'B, his end message lost: the results ' + (tres / 1000).toFixed(1) +
         ' s after A\'s finish' +
         (tres > 46000 ? ' ' + JSON.stringify(ne0) : ''));
  ok(await B.ev('window.__endLost') >= 1,
     'B: the host\'s end did come, and was dropped (' +
         await B.ev('window.__endLost') + ')');
  const btab = await B.ev('document.getElementById("resTable").textContent');
  ok(btab.includes(DNF) &&
         await B.ev('APEX.net.fins[AX.Online.Lobby.meta.id] === null'),
     'B: his row says ' + DNF + ' (' + btab + ')');
  const bsel = await B.ev(
      '(document.querySelector("#rList .m-item.sel") || {}).textContent || ""');
  ok(bsel === BACK, 'B: ' + BACK + ' is chosen (' + bsel + ')');
  try {
    await A.waitFor(
        'APEX.state === "results" && document.getElementById("resTable").textContent.includes(' +
            JSON.stringify(DNF) + ')',
        10000);
  } catch (e) { /* checked below */
  }
  ok((await A.ev('document.getElementById("resTable").textContent'))
         .includes(DNF),
     'A: B is ' + DNF + ' in his results too');
  ok(!(await A.ev(
           'APEX._ui.menuItems && [...document.querySelectorAll("#rList .m-item")].map((e) => e.textContent).join("|")'))
          .includes('DEN ANDEREN ZUSEHEN'),
     'A: nobody left to watch');

  // One press back to the lobby, on START.
  await A.key('Enter');
  await A.waitFor('APEX.state === "menu" && APEX._ms.scr === "lobby"', 10000);
  ok(await row(A) === 'start', 'A: one Enter: the lobby, on START');

  // B stays on his results: the ended race holds nothing up. A's START is a
  // START, and starts a race of his own, not a view of the old one.
  await sleep(1000);
  ok(await B.ev('APEX.state') === 'results', 'B stays on his results');
  const lab =
      await A.ev('document.querySelector("#mMain .act-start").textContent');
  const brow = await rowOf(A, 'Bert');
  ok(lab === 'START' && brow.includes('beim Ergebnis'),
     'A: START reads START, B\'s row "beim Ergebnis" (' + lab + ' | ' + brow +
         ')');
  await A.key('Enter');
  try {
    await A.waitFor(
        '(APEX.state === "countdown" || APEX.state === "race") && APEX.net && APEX.net.race === 2',
        300000);
  } catch (e) {
    throw new Error(
        'A did not start race 2: ' +
        await A.ev(
            'JSON.stringify({ state: APEX.state, spectate: APEX.spectate, race: APEX.net && APEX.net.race, note: APEX._ms.lobbyNote })'));
  }
  ok(await A.ev('APEX.spectate') === false && await A.ev('APEX.net.race') === 2,
     'A: a race of his own (race 2), not watching the old one');
  ok(!(await A.ev('APEX._netOrder().map((r) => r.id).join()'))
          .includes('test-Bert'),
     'A: B is not in it');

  // The last rider in ends the race at once: race 3, A and B both on the line.
  // A back in the lobby while B reads his results: within a few seconds A's
  // START reads START, not RENNEN ANSEHEN into a race nobody rides; B back:
  // BEREIT.
  await A.ev('APEX._ui.backToLobby()');
  await A.waitFor('APEX.state === "menu" && APEX._ms.scr === "lobby"', 30000);
  await B.ev('APEX._ui.backToLobby()');
  await inLobby(B, 'B');
  await A.waitFor(
      'AX.Online.Lobby.peers["test-Bert"] && AX.Online.Lobby.peers["test-Bert"].st === "lobby"',
      20000);
  // And B sees the host back in the lobby: until his presence says so, B's
  // big button reads RENNEN ANSEHEN (A's race 2 still on) and Enter would
  // watch it, not say BEREIT. A presence change takes a poll and a frame to
  // arrive.
  await B.waitFor(
      '(document.querySelector("#mMain .act-start") || {}).textContent === "BEREIT"',
      10000);
  await B.ev('APEX._ms.row = "start"');
  await B.key('Enter');
  await A.waitFor(
      'AX.Online.Lobby.peers["test-Bert"] && AX.Online.Lobby.peers["test-Bert"].ready',
      20000);
  await A.ev('APEX._ms.row = "start"');
  await A.key('Enter');
  try {
    for (const p of [A, B]) {
      await p.waitFor(
          'APEX.state === "race" && APEX.net && APEX.net.race === 3', 300000);
    }
  } catch (e) {
    throw new Error(
        'race 3 did not start: ' +
        await A.ev(
            'JSON.stringify({ state: APEX.state, race: APEX.net && APEX.net.race, note: APEX._ms.lobbyNote })'));
  }
  for (const p of [A, B]) {
    await p.ev(
        '(() => { const P = APEX.player; if (P.lap < 0) P.lap = 0; P.prog = APEX.track.length + 0.5; APEX._step(1); })()');
  }
  for (const p of [A, B]) {
    await p.waitFor('APEX.player.finished', 5000);
  }
  const tBoth = Date.now();
  await A.ev('APEX._ui.backToLobby()');
  await A.waitFor('APEX.state === "menu" && APEX._ms.scr === "lobby"', 30000);
  try {
    await A.waitFor(
        'document.querySelector("#mMain .act-start").textContent === "START"',
        8000);
  } catch (e) { /* checked below */
  }
  const lab3 =
      await A.ev('document.querySelector("#mMain .act-start").textContent');
  const dt3 = (Date.now() - tBoth) / 1000;
  ok(lab3 === 'START' && dt3 < 10 &&
         await B.ev('AX.Online.Lobby.meta.st') === 'race',
     'A: both in, B on his results: START reads START ' + dt3.toFixed(1) +
         ' s after the second finish (' + lab3 + ')');
  // The host's tick sets it within 0.5 s; then a poll to B.
  try {
    await B.waitFor(
        '(AX.Online.Lobby.peers["test-Anna"] || {}).ended === 3', 3000);
  } catch (e) { /* checked below */
  }
  ok((await B.ev('(AX.Online.Lobby.peers["test-Anna"] || {}).ended')) === 3,
     'B: the host\'s presence says race 3 ended (' +
         await B.ev('(AX.Online.Lobby.peers["test-Anna"] || {}).ended') + ')');
  await B.ev('APEX._ui.backToLobby()');
  await inLobby(B, 'B');
  const labB =
      await B.ev('document.querySelector("#mMain .act-start").textContent');
  ok(labB === 'BEREIT',
     'B back in the lobby: his big button reads BEREIT (' + labB + ')');

  // Focus: the players row goes with the last guest (A back in the lobby from
  // his race).
  await A.ev('APEX.state === "menu" || APEX._ui.backToLobby()');
  await A.waitFor('APEX.state === "menu" && APEX._ms.scr === "lobby"', 30000);
  await A.key('ArrowUp');
  await A.key('ArrowUp');
  ok(await row(A) === 'players',
     'A: on the players row (ArrowUp past his watching row)');
  await B.ev('APEX._ui.menuItem("leave")');
  try {
    await A.waitFor('AX.Online.Lobby.list().length === 1', 10000);
  } catch (e) { /* checked below */
  }
  await sleep(200);
  ok(await row(A) === 'start' &&
         !!(await A.ev('document.querySelector("#mMain .act-start.focus")')),
     'A: the last guest gone: focus on START (' + await row(A) + ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (A) await A.close();
  if (B) await B.close();
  if (C) await C.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
