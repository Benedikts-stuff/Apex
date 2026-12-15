/**
 * @fileoverview Checks the public lobbies and the ONLINE page.
 *
 * Design: docs/superpowers/specs/2026-12-14-server-browser-design.md.
 * Three browsers on tools/lobbyserve.py (no Supabase): A (Anna, localhost),
 * B (Bert, 127.0.0.1), C (Cleo, [::1]).
 * - FAHREN's mode chip reads ONLINE and opens the page: MIT CODE BEITRETEN,
 *   the filters, the list's card, the big button LOBBY ERÖFFNEN. Only the page
 *   joins the channel 'apex-lobbies' (out of it: left again).
 * - A opens a lobby with the big button: private (no entry). The empty list on
 *   B says so and offers EIGENE ÖFFENTLICHE LOBBY ERÖFFNEN.
 * - A's switch in the lobby's head (a click) makes it public: B's list has
 *   Anna's line (track, weather, 1 / 4, wartet). The switch by keys (Left from
 *   LINK KOPIEREN in the corner, Enter) makes it private again and the line
 *   goes; once more public and it is back.
 * - The filters: another track hides it (Keine Lobby passt), ALLE again shows
 *   it; WETTER the same; FREIE PLÄTZE and WARTET keep it.
 * - Entries put into the channel by hand: a rude host name shows as Fahrer;
 *   another physics version, a bad code, a track the game does not have: not
 *   shown; a full one (4 / 4) drawn dimmed, not chosen by Up/Down, no click
 *   target.
 * - B's focus on Anna's line stays on it when an older lobby comes in above.
 * - B joins with Enter: in Anna's lobby; A's entry says 2 / 4; C's list shows
 *   2 / 4.
 * - A leaves: B is host, the lobby stays public under Bert (C's list); B makes
 *   it private: gone from C's list.
 * - A name put into the lobby's presence by hand that does not pass the
 *   filter: Fahrer in the list.
 * - C, on an empty list, opens his own public lobby with its button: in,
 *   public, listed.
 *
 * Usage:
 *     node tools/ui/online_browser.check.mjs
 *     SHOTS=dir node tools/ui/online_browser.check.mjs
 * With SHOTS=dir it writes
 *     online-{empty,list,filter,lobby-host,lobby-guest}.png
 * there. Needs python3 and Chrome (tools/ui/lib.mjs: CHROME=<path>).
 */
import {startServer, openGame, sleep} from './lib.mjs';
import path from 'path';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const ID = {
  Anna: '11111111-1111-4111-8111-111111111111',
  Bert: '22222222-2222-4222-8222-222222222222',
  Cleo: '33333333-3333-4333-8333-333333333333',
};
const me = (n) => ({
  apex_online_v1: {
    id: ID[n],
    secret: n.toLowerCase().repeat(12).slice(0, 48).padEnd(48, 'x'),
    name: n,
  },
});
const READY =
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const lines = (p) => p.ev(
    `[...document.querySelectorAll('#mMain .ol-row')].map((r) => ({ code: r.dataset.code, text: r.innerText.replace(/\\s+/g, ' ').trim(), full: r.classList.contains('full'), focus: r.classList.contains('focus'), pb: r.dataset.pb || null }))`);
const msg = (p) => p.ev(
    `(document.querySelector('#mMain .ol-list .bb-msg') || {}).textContent || ''`);
const scr = (p) => p.ev('APEX._ms.scr');
const dirOf = (p) => p.ev('AX.Online.Lobbies.status');
// An entry put into the channel by hand, as anyone could (a key of its own).
const forge = (p, key, meta) => p.ev(
    `fetch('/rt/apex-lobbies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'track', client: ${
        JSON.stringify(
            key)}, meta: ${JSON.stringify(meta)} }) }).then(() => 1)`);
const unforge = (p, key) => p.ev(
    `fetch('/rt/apex-lobbies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'untrack', client: ${
        JSON.stringify(key)} }) }).then(() => 1)`);
const until = async (p, f, what, ms = 15000) => {
  try {
    await p.waitFor(f, ms);
    return true;
  } catch (e) {
    return false;
  }
};

const srv = await startServer({lobby: true});
let A;
let B;
let C;
try {
  const opt = (n, host) => ({
    host,
    storage: me(n),
    settings: {lang: 'de', track: 'pass', sky: 'violet'},
    size: [1280, 720],
  });
  A = await openGame(srv.port, opt('Anna', 'localhost'));
  B = await openGame(srv.port, opt('Bert', '127.0.0.1'));
  C = await openGame(srv.port, opt('Cleo', '[::1]'));
  for (const p of [A, B, C]) {
    await p.waitFor(READY, 300000);
  }
  const VER = await A.ev('AX.PHYSICS');

  // ---- The chip and the page.
  ok(await B.ev(
         '[...document.querySelectorAll("#mMain [data-row=mode] [data-pick]")].map((e) => e.textContent).join(" ")') ===
         'ZEITFAHREN WOCHE RENNEN ONLINE',
     'the modes end in ONLINE');
  await B.ev('document.querySelector("#mMain [data-pick=friends]").click()');
  ok(await scr(B) === 'friends' &&
         await B.ev('document.getElementById("mBack").textContent.trim()') ===
             'ONLINE',
     'a click on ONLINE opens its page, its back arrow reads ONLINE (' +
         await scr(B) + ', ' +
         await B.ev('document.getElementById("mBack").textContent.trim()') +
         ')');
  ok(await until(B, 'AX.Online.Lobbies.status === "in"'),
     'the page joins the public lobbies\' channel');
  ok(await B.ev('document.querySelector("#mMain .act-start").textContent') ===
             'LOBBY ERÖFFNEN' &&
         await B.ev(
             '[...document.querySelectorAll("#mMain .pg-row .pbtn")].map((b) => b.textContent).slice(0, 5).join("|")') ===
             'MIT CODE BEITRETEN|STRECKE ALLE|WETTER ALLE|FREIE PLÄTZE|WARTET',
     'its buttons: MIT CODE BEITRETEN, the four filters, LOBBY ERÖFFNEN (' +
         await B.ev(
             '[...document.querySelectorAll("#mMain .pg-row .pbtn")].map((b) => b.textContent).slice(0, 5).join("|")') +
         ')');

  // ---- A opens a lobby with the big button: private.
  await A.ev('document.querySelector("#mMain [data-pick=friends]").click()');
  await sleep(200);
  await A.ev('document.querySelector("#mMain .act-start").click()');
  ok(await until(
         A, 'AX.Online.Lobby.status === "in" && APEX._ms.scr === "lobby"'),
     'A: LOBBY ERÖFFNEN opens a lobby');
  ok(await A.ev('AX.Online.Lobby.meta.pub') === false &&
         await A.ev('AX.Online.Lobbies.entry') === null,
     'A\'s lobby is private: no entry');
  await until(
      A, 'AX.Online.Lobbies.status === "off"', 'A left the channel', 5000);
  ok(await dirOf(A) === 'off',
     'A, in a private lobby, is not on the channel (' + await dirOf(A) + ')');
  await sleep(800);
  ok((await lines(B)).length === 0 &&
         await msg(B) === 'Gerade keine offene Lobby.' &&
         await B.ev(
             '[...document.querySelectorAll("#mMain .ol-mine .pbtn")].map((b) => b.textContent).join()') ===
             'EIGENE ÖFFENTLICHE LOBBY ERÖFFNEN',
     'B: no open lobby, and the button for one of his own (' + await msg(B) +
         ')');
  if (shots) await B.shot(path.join(shots, 'online-empty.png'));
  const code = await A.ev('AX.Online.Lobby.code');

  // ---- A goes public by a click on the switch.
  ok(await A.ev(
         '!!document.querySelector("#mMain .lobby-panel .lb-pub") && !document.querySelector("#mMain .lobby-panel .lb-pub.is")'),
     'A\'s head has the switch, off');
  await A.ev('document.querySelector("#mMain .lb-pub").click()');
  ok(await A.ev(
         'AX.Online.Lobby.meta.pub === true && document.querySelector("#mMain .lb-pub").classList.contains("is")'),
     'a click: public, the switch on');
  ok(await until(
         B,
         `[...document.querySelectorAll('#mMain .ol-row')].some((r) => r.dataset.code === ${
             JSON.stringify(code)})`),
     'B\'s list has A\'s lobby');
  let l = await lines(B);
  ok(l.length === 1 &&
         /^Anna SCHWARZHORNPASS ABENDSONNE 1 \/ 4 WARTET$/.test(l[0].text),
     'its line: Anna, the track, the weather, 1 / 4, wartet (' +
         (l[0] && l[0].text) + ')');
  if (shots) await A.shot(path.join(shots, 'online-lobby-host.png'));

  // ---- The switch by keys: the corner, Left from LINK KOPIEREN, Enter.
  await A.ev(
      'APEX._ms.row = "corner"; APEX._ms.corner = 1; APEX._ui.renderMain()');
  ok(await A.ev('!!document.querySelector("#mMain .lb-copy.on")'),
     'A: the corner on LINK KOPIEREN');
  await A.key('ArrowLeft');
  ok(await A.ev('!!document.querySelector("#mMain .lb-pub.on")'),
     'Left: the switch chosen');
  await A.key('Enter');
  ok(await A.ev('AX.Online.Lobby.meta.pub') === false, 'Enter: private');
  ok(await until(B, `!document.querySelector('#mMain .ol-row')`),
     'B: the line is gone');
  await A.key('Enter');
  ok(await A.ev('AX.Online.Lobby.meta.pub') === true, 'Enter again: public');
  ok(await until(B, `document.querySelectorAll('#mMain .ol-row').length === 1`),
     'B: the line is back');

  // ---- The filters (B's keys: Down to the filters, Right / Enter).
  await B.ev('APEX._ms.prow = 1; APEX._ms.pcol[1] = 0; APEX._ui.renderMain()');
  const f0 = () =>
      B.ev('document.querySelector("#mMain .ol-filters .pbtn").textContent');
  await B.key('Enter');
  ok(await f0() === 'STRECKE SCHWARZHORNPASS' && (await lines(B)).length === 1,
     'STRECKE: the first track, Anna\'s: shown (' + await f0() + ')');
  await B.key('Enter');
  ok((await lines(B)).length === 0 &&
         await msg(B) === 'Keine Lobby passt zu den Filtern.',
     'STRECKE on the next track (' + await f0() +
         '): hidden, "Keine Lobby passt zu den Filtern." (' + await msg(B) +
         ')');
  for (let i = 0; i < 20 &&
       !(await B.ev(
             'document.querySelector("#mMain .ol-filters .pbtn").textContent'))
            .endsWith('ALLE');
       i++) {
    await B.key('Enter');
  }
  ok((await lines(B)).length === 1, 'STRECKE ALLE again: shown');
  await B.key('ArrowRight');
  await B.key('Enter');
  ok((await lines(B)).length === 1, 'WETTER ABENDSONNE, Anna\'s: shown');
  await B.key('Enter');
  ok((await lines(B)).length === 0, 'WETTER KLAR: hidden');
  await B.key('Enter');
  await B.key('Enter');
  ok((await lines(B)).length === 1, 'WETTER ALLE again (past NASS): shown');
  await B.key('ArrowRight');
  await B.key('Enter');
  await B.key('ArrowRight');
  await B.key('Enter');
  ok(await B.ev(
         'document.querySelectorAll("#mMain .ol-filters .pbtn.sel").length') ===
             2 &&
         (await lines(B)).length === 1,
     'FREIE PLÄTZE and WARTET on: still shown');
  await B.key('Enter');
  await B.key('ArrowLeft');
  await B.key('Enter');
  ok(await B.ev(
         'document.querySelectorAll("#mMain .ol-filters .pbtn.sel").length') ===
         0,
     'both off again');

  // ---- Entries put in by hand.
  const base = {
    host: 'X',
    track: 'waldring',
    sky: 'rain',
    laps: 3,
    players: 2,
    max: 4,
    state: 'lobby',
    ver: VER,
    t: 1,
  };
  await forge(
      B, 'f-rude',
      Object.assign(
          {}, base, {code: 'RRRRR', host: 'N4Z1-K1ng', t: Date.now() + 5000}));
  await forge(
      B, 'f-full',
      Object.assign({}, base, {code: 'FFFFF', host: 'Voll', players: 4}));
  await forge(
      B, 'f-ver',
      Object.assign({}, base, {code: 'VVVVV', host: 'Alt', ver: 'oldphysics'}));
  await forge(
      B, 'f-code', Object.assign({}, base, {code: 'BAD', host: 'Kaputt'}));
  await forge(
      B, 'f-track',
      Object.assign(
          {}, base, {code: 'TTTTT', host: 'Fremd', track: 'nordschleife'}));
  ok(await until(B, `document.querySelectorAll('#mMain .ol-row').length === 3`),
     'B: three lines (Anna, the rude one, the full one)');
  l = await lines(B);
  ok(l.map((x) => x.code).join() === [code, 'RRRRR', 'FFFFF'].join(),
     'in order: waiting (older first), then full (' +
         l.map((x) => x.code).join() + ')');
  ok(/^Fahrer /.test(l[1].text) &&
         !l.some((x) => /N4Z1|Alt|Kaputt|Fremd/.test(x.text)),
     'the rude name shows as Fahrer; the old version, the bad code, the unknown track are not shown');
  ok(l[2].full && !l[2].pb && /VOLL$/.test(l[2].text),
     'the full one: dimmed, VOLL, no click target');
  // Focus: Down from the filters to Anna's line, then an older lobby comes in
  // above it.
  await B.ev('APEX._ms.prow = 1; APEX._ui.renderMain()');
  await B.key('ArrowDown');
  ok((await lines(B)).find((x) => x.focus).code === code,
     'Down from the filters: Anna\'s line chosen');
  await forge(
      B, 'f-old', Object.assign({}, base, {code: 'QQQQQ', host: 'Olaf', t: 0}));
  ok(await until(B, `document.querySelectorAll('#mMain .ol-row').length === 4`),
     'an older lobby comes in');
  l = await lines(B);
  ok(l[0].code === 'QQQQQ' && l.find((x) => x.focus).code === code,
     'it stands first; the focus stayed on Anna\'s (' +
         l.map((x) => x.code + (x.focus ? '*' : '')).join() + ')');
  await B.key('ArrowDown');
  await B.key('ArrowDown');
  ok((await lines(B)).find((x) => x.focus) == null &&
         await B.ev('APEX._ms.prow') === 5,
     'Down past the rude one: the big button, never the full line');
  await B.key('ArrowUp');
  await B.key('ArrowUp');
  for (const k of ['f-rude', 'f-full', 'f-ver', 'f-code', 'f-track', 'f-old']) {
    await unforge(B, k);
  }
  ok(await until(B, `document.querySelectorAll('#mMain .ol-row').length === 1`),
     'the forged ones gone');
  if (shots) {
    await forge(B, 'f-s1', Object.assign({}, base, {
      code: 'KXQ7R',
      host: 'Max',
      track: 'capovento',
      sky: 'blue',
      players: 4,
      state: 'lobby',
      t: 5,
    }));
    await forge(B, 'f-s2', Object.assign({}, base, {
      code: 'MNP34',
      host: 'Lea',
      track: 'oberjoch',
      sky: 'rain',
      players: 3,
      state: 'race',
      t: 6,
    }));
    await until(B, `document.querySelectorAll('#mMain .ol-row').length === 3`);
    await B.shot(path.join(shots, 'online-list.png'));
    // FREIE PLÄTZE on: Max's full one goes.
    await B.ev(
        'document.querySelectorAll("#mMain .ol-filters .pbtn")[2].click()');
    await until(B, `document.querySelectorAll('#mMain .ol-row').length === 2`);
    await B.shot(path.join(shots, 'online-filter.png'));
    await B.ev(
        'document.querySelectorAll("#mMain .ol-filters .pbtn")[2].click()');
    await unforge(B, 'f-s1');
    await unforge(B, 'f-s2');
    await until(B, `document.querySelectorAll('#mMain .ol-row').length === 1`);
  }

  // ---- B joins with Enter on Anna's line.
  await B.ev(
      `APEX._ms.olCode = ${JSON.stringify(code)}; APEX._ui.renderMain()`);
  ok((await lines(B)).find((x) => x.focus).code === code, 'B on Anna\'s line');
  await B.key('Enter');
  ok(await until(
         B,
         `AX.Online.Lobby.status === "in" && AX.Online.Lobby.code === ${
             JSON.stringify(code)} && AX.Online.Lobby.list().length === 2`),
     'Enter: B is in Anna\'s lobby');
  ok(await until(B, 'AX.Online.Lobbies.status === "off"', '', 5000),
     'B, a guest, is off the channel');
  ok(await B.ev('document.querySelector("#mMain .lobby-panel .k").textContent')
             .then((t) => /ÖFFENTLICH/.test(t)) &&
         await B.ev('!document.querySelector("#mMain .lb-pub")'),
     'B\'s head says ÖFFENTLICH, no switch for a guest');
  ok(await until(
         A, 'AX.Online.Lobbies.entry && AX.Online.Lobbies.entry.players === 2'),
     'A\'s entry says 2 players');
  await C.ev('APEX._ui.goScr("friends")');
  ok(await until(
         C,
         `[...document.querySelectorAll('#mMain .ol-row')].some((r) => / 2 \\/ 4 /.test(r.innerText.replace(/\\s+/g, ' ')))`),
     'C\'s list: Anna\'s lobby with 2 / 4');
  if (shots) {
    await B.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
    await B.shot(path.join(shots, 'online-lobby-guest.png'));
  }

  // ---- A name in the lobby's presence that does not pass the filter.
  await A.ev(
      `fetch('/rt/apex-lobby-' + AX.Online.Lobby.code, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'track', client: 'troll', meta: { id: 'troll', name: 'H.i.t.l.e.r', joined: Date.now(), st: 'lobby', bike: 'corsa' } }) })`);
  ok(await until(
         A,
         `[...document.querySelectorAll('#mMain .lobby-panel .lb-name')].map((e) => e.textContent).join() === 'Anna,Bert,Fahrer'`),
     'A\'s list: Anna, Bert, Fahrer for the rude name (' +
         await A.ev(
             `[...document.querySelectorAll('#mMain .lobby-panel .lb-name')].map((e) => e.textContent).join()`) +
         ')');
  await A.ev(
      `fetch('/rt/apex-lobby-' + AX.Online.Lobby.code, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'untrack', client: 'troll' }) })`);
  await until(A, 'AX.Online.Lobby.list().length === 2');

  // ---- A leaves: B is host and carries it on, public.
  await A.ev('APEX._ui.menuItems().find((it) => it.id === "leave").run()');
  ok(await until(
         B,
         'AX.Online.Lobby.isHost() && AX.Online.Lobby.meta.pub === true && AX.Online.Lobbies.entry && AX.Online.Lobbies.entry.host === "Bert"'),
     'A gone: B is host, the lobby still public, its entry under Bert');
  ok(await until(
         C,
         `[...document.querySelectorAll('#mMain .ol-row')].some((r) => /^Bert /.test(r.innerText.replace(/\\s+/g, ' ')) && / 1 \\/ 4 /.test(r.innerText.replace(/\\s+/g, ' ')))`),
     'C\'s list: Bert, 1 / 4');
  ok(await B.ev('!!document.querySelector("#mMain .lb-pub.is")'),
     'B, now host, has the switch, on');
  await B.ev('document.querySelector("#mMain .lb-pub").click()');
  ok(await until(C, `!document.querySelector('#mMain .ol-row')`),
     'B makes it private: gone from C\'s list');

  // ---- C opens his own public lobby from the empty list.
  await C.ev('document.querySelector("#mMain .ol-mine .pbtn").click()');
  ok(await until(
         C,
         'AX.Online.Lobby.status === "in" && AX.Online.Lobby.meta.pub === true && AX.Online.Lobbies.entry && AX.Online.Lobbies.entry.host === "Cleo"'),
     'C: EIGENE ÖFFENTLICHE LOBBY ERÖFFNEN opens a public lobby, listed');
  await A.ev('APEX._ui.goScr("friends")');
  ok(await until(
         A,
         `[...document.querySelectorAll('#mMain .ol-row')].some((r) => /^Cleo /.test(r.innerText.replace(/\\s+/g, ' ')))`),
     'A sees it on ONLINE');
  await A.key('Escape');
  ok(await scr(A) === 'main' &&
         await until(A, 'AX.Online.Lobbies.status === "off"', '', 5000),
     'Escape: back to the main screen, off the channel');
  for (const [n, p] of [['A', A], ['B', B], ['C', C]]) {
    const e =
        p.errors().filter((x) => !/status of 50[34]|status of 404/.test(x));
    ok(!e.length, n + ': no errors (' + e.join(' | ').slice(0, 300) + ')');
  }
} catch (e) {
  bad++;
  console.log('FAIL ' + (e && e.stack || e));
} finally {
  for (const p of [A, B, C]) {
    if (p) await p.close();
  }
  srv.stop();
}
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
