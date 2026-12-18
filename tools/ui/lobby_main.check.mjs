/**
 * @fileoverview Checks the lobby as the main screen: two browsers in one
 * lobby (tools/lobbyserve.py, no Supabase), A first as the host, B the guest.
 *
 * The lobby screen (Phase 1 design E): the main screen in lobby mode (FAHREN)
 * has the track card and a lobby panel with the code and a row per player
 * (bike, best time, ready). The guest's track, weather and laps are the
 * host's (shown locked, skipped by Up/Down): from START ArrowUp lands on his
 * watching row and goes no further; his bike is on GARAGE. A guest's new bike
 * shows in the host's list; the host's new track and weather show in the
 * guest's cards and build nothing; the host's START waits for everyone to be
 * ready; a player's server best (his own, on the lobby track with his bike)
 * shows in the list, with NASS when it was wet, and the medal it earns there
 * (its emblem before it: an empty slot without one). B's net is slow and his
 * background bikes held: his own new bike is still downloading when the host
 * presses START, and the host's bike is one he has not got - his loading
 * screen counts both in percent, the start waits for him, one build each.
 *
 * The lobby in the one menu (Task 7): each player's row shows his input device
 * (the presence's dev: keys, xbox after a pad press), an empty rank slot, his
 * bike and the GASTGEBER mark; the guest's GARAGE shows the strip (the code, a
 * dot per player: the host ready), a click on it goes to FAHREN; after the
 * first race both are back in the lobby, the guest chooses ZUSCHAUEN before
 * the start: the host reads "schaut zu", the guest's big button ZUSEHEN locked
 * (Enter does nothing), the host's START starts a race without him and he is
 * taken in as a spectator.
 *
 * Ranks (Design G): a player's rank slot shows his emblem, the server's rank
 * for his public id (GET /api/ranks, never the presence), only while the
 * server's name for that id is the name he goes by in the lobby. The players
 * have real ids (UUIDs) here. lobbyserve answers /api/ranks 503: the lobby
 * asked (ids only, no secret), the slots stay empty, no error. A stand-in for
 * AX.Online.ranks then answers EXPERT: both rows show it (no text, the rank's
 * name as the tooltip, the names in line); a burst of presence syncs asks
 * once; at 900 px the rank column stays folded; garbage in the list (an id
 * that is no UUID, one in capitals, more than 8 riders): the first 8 UUIDs in
 * one ask, no emblem where the server knows nobody; a server name that is not
 * the lobby's (a rename on another device): no emblem in that row, in the
 * list and in the race's results.
 *
 * The lobby proof: an emblem shows only where the server says the rider's
 * proof is his. Each browser makes it in L.join from its own secret
 * (AX.Online.lobbyProof: the first 32 hex of HMAC-SHA256 under the secret's
 * SHA-256, of 'apex-lobby|code|id|day') and puts it into its presence as pf;
 * the lobby asks with the code and each rider's pf by position. The stand-in
 * for AX.Online.ranks answers as api/ranks.js does: proven only for the
 * proofs Node makes here from the riders' own secrets for that code (the day
 * before, of or after today). Checked:
 * - on localhost and 127.0.0.1 lobbyProof is that Node HMAC and the presence
 *   carries it; the 503 ask carries the code and the presence's pfs by
 *   position, and no address a secret or its hash.
 * - A forger (F, a third page on [::1]) with Cora's id and name and a made-up
 *   48-hex secret in his localStorage joins: no emblem at Cora on any page, in
 *   the list and (his presence put into the race) in the results, while
 *   Cora's own proof of this lobby shows her ALIEN and her proof of another
 *   lobby nothing (a pf with a comma in a presence goes as none, the others'
 *   pfs in place). Bert renamed: none, list and results; Bert's name back: his
 *   emblem in the results. F's console, page and addresses never hold his
 *   secret, its hash or his proof.
 * - On F, out of the lobby, a lobby put in by hand: one ask in flight while
 *   the riders change, a hung ask replaced after 2 min, a late answer from an
 *   older ask dropped, a badge in a peer's presence ignored, a changed proof
 *   asks again, another lobby's code shows nothing; lobbyProof null without
 *   Web Crypto, a player or a secret, or when it throws; loadMine takes the
 *   server's name (saved, id and secret untouched; an older ask's answer or
 *   one for a player you no longer are dropped).
 *
 * A rename on another device: B's browser still has his old name (Bertl), the
 * server Bert - its answer to his own standing comes while he joins through
 * the ?lobby= link: every presence his page sends goes by Bert, the server's
 * name (taken and saved), so his emblem shows. A name the server gives while
 * in the lobby (A: Anna Neu, loadMine's answer after she is in): her entry
 * goes by it at once (her row, B's list) and, the lobby's next ask with it,
 * her emblem stays; back to Anna. On F, the server's name coming in while he
 * joins a lobby of his own (after his entry was made, before he is in): once
 * in, his entry (the relay's presence) goes by it.
 *
 * The race's results keep a rider who finished and left under the name and
 * proof captured at the start: Bert (genuine, on A) keeps his emblem; the
 * forger's Cora (his proof captured as at the start) finished and gone keeps
 * none (A and B).
 *
 * Writes shots/task-9-host.png, task-9-guest.png,
 * task-7-{host,guest}-{fahren,garage}-{1280,1920}.png and
 * ranks-lobby-{host,guest}-1280.png when run with SHOTS=dir (SHOTS_ONLY=regex:
 * only the names it matches). Needs python3 and Chrome (tools/ui/lib.mjs).
 *
 * Usage:
 *     node tools/ui/lobby_main.check.mjs
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
// One check: prints ok or FAIL with the message, counts the fails.
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const only = process.env.SHOTS_ONLY ? new RegExp(process.env.SHOTS_ONLY) : null;
// Whether a shot of this name is written (SHOTS set, SHOTS_ONLY matches).
const want = (name) => shots && !(only && !only.test(name));
// The menu row a page is on (a row key: AX.MenuNav.rows).
const row = (p) => p.ev('APEX._ms.row');
// Keys on a row: the row set and the keys pressed in one go. A lobby update
// in between would draw the screen and put a guest's locked row back to
// START.
const keysAt = (p, r, codes) => p.ev(`(() => { APEX._ms.row = ${
    JSON.stringify(r)}; for (const code of ${
    JSON.stringify(
        codes)}) for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true, cancelable: true })); })()`);
const builds = (p) => p.ev('APEX._builds');
// The players: ids as the server makes them (UUIDs - the lobby asks the
// server's ranks for those only), a secret (48 hex, as api/player.js makes
// them), a name. Cora is known to the server but never rides here with her own
// secret: the forger F has her id and name with a made-up secret. Cleo rides
// only in the lobby put in by hand on F.
const ID = {
  Anna: 'a0a0a0a0-0000-4000-8000-00000000a0a0',
  Bert: 'b0b0b0b0-0000-4000-8000-00000000b0b0',
  Cora: 'c0de0000-0000-4000-8000-00000000c0de',
  Cleo: 'c1e00000-0000-4000-8000-00000000c1e0',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hex48 = (s) => crypto.createHash('sha256')
                         .update('apex-lobby-check:' + s)
                         .digest('hex')
                         .slice(0, 48);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SECRET = {
  Anna: hex48('Anna'),
  Bert: hex48('Bert'),
  Cora: hex48('Cora'),
  Cleo: hex48('Cleo'),
};
const FAKE = hex48('made up by a forger');
// A player's localStorage entry: his id, secret and name.
const me = (n) => ({apex_online_v1: {id: ID[n], secret: SECRET[n], name: n}});
// The lobby proof as the spec has it, made here in Node from the riders'
// secrets (never read from a page): the first 32 hex of HMAC-SHA256 with the
// key the secret's SHA-256 as hex text, of
// 'apex-lobby|' + code + '|' + id + '|' + day. The stand-in server takes the
// day before, of or after today, as api/ranks.js does.
const DAY = 86400000;
const TODAY = Math.floor(Date.now() / DAY);
const proofOf = (secret, code, id, d) =>
    crypto.createHmac('sha256', sha(secret))
        .update('apex-lobby|' + code + '|' + id + '|' + d)
        .digest('hex')
        .slice(0, 32);
// The proofs the stand-in server takes: VALID[code][id], three days each.
const VALID = {};
for (const code of ['TESTA', 'TESTC']) {
  VALID[code] = {};
  for (const n of ['Anna', 'Bert', 'Cora', 'Cleo']) {
    VALID[code][ID[n]] = [TODAY - 1, TODAY, TODAY + 1].map(
        (d) => proofOf(SECRET[n], code, ID[n], d));
  }
}
// The secrets and their hashes: in no address, presence, console or page.
const KEYS = Object.values(SECRET).concat(FAKE).flatMap((s) => [s, sha(s)]);
const leaks = (text, more = []) =>
    KEYS.concat(more).filter((k) => k && String(text).includes(k)).length;
// Masks 32-hex proofs as <pf> in what is printed: this check prints no proof
// either.
const hide = (s) => String(s).replace(/\b[0-9a-f]{32}\b/g, '<pf>');
// A stand-in for the server (api/ranks.js), put into a page: the answer from
// a table { id: { name, badge } } - with a code, proven only for a proof Node
// made from that rider's own secret for that code (VALID), by position.
const SERVER = `window.__valid = ${JSON.stringify(VALID)};
  window.__answerFrom = (srv, ids, code, pfs) => { const players = {}; ids.forEach((id, i) => { const s = srv[id]; if (!s) return; players[id] = { name: s.name, badge: s.badge, tiers: {}, bests: {} };
    if (code != null) players[id].proven = /^[A-Z0-9]{5}$/.test(String(code)) && ((window.__valid[code] || {})[id] || []).includes((pfs || [])[i]); }); return { players }; };`;
// B was renamed on another device: his browser still has Bertl, the server has
// Bert. Put into his page before the game runs: the server's answer to his own
// standing (askMine: GET /api/ranks with his id alone, no code) at once, from a
// stand-in - Bert; every presence his page tracks (lobbymock's POST to the
// relay) written down by its name.
const B_INIT = `(() => { const real = window.fetch.bind(window); window.__tracked = [];
  window.fetch = (u, o) => { const s = String(u && u.url || u);
    if (s.includes('/api/ranks?ids=' + ${
    JSON.stringify(
        ID.Bert)}) && !s.includes('code=')) return Promise.resolve(new Response(JSON.stringify({ players: { [${
    JSON.stringify(
        ID.Bert)}]: { name: 'Bert', badge: 'expert', tiers: {}, bests: {} } } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    if (s.includes('/rt/') && o && o.method === 'POST') { try { const b = JSON.parse(o.body); if (b.op === 'track') window.__tracked.push(b.meta && b.meta.name); } catch (e) { /* not a presence */ } }
    return real(u, o); }; })();`;
// Player n's presence entry (L.peers), as an expression for a page.
const peer = (n) => 'AX.Online.Lobby.peers[' + JSON.stringify(ID[n]) + ']';
const NOT_READY = 'Noch nicht alle bereit.';

// Waits until page p is in the lobby, menu up; throws with its state if not.
async function inLobby(p, who) {
  try {
    await p.waitFor(
        'window.AX && AX.Online.Lobby.status === "in" && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
        300000);
  } catch (e) {
    throw new Error(
        who + ' not in the lobby: ' +
        await p
            .ev('JSON.stringify({ lobby: window.AX && AX.Online.Lobby.status, state: window.APEX && APEX.state, world: !!(window.APEX && APEX.world), scr: window.APEX && APEX._ms.scr, msg: window.APEX && APEX._ms.lobbyMsg })')
            .catch(() => '?'));
  }
}
// A player's row in a page's list: its parts (Task 7).
const plOf = (p, name) => p.ev(
    `(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === ${
        JSON.stringify(name)}); if (!r) return null;
  const q = (s) => r.querySelector(s); return { dev: q('.lb-dev') ? q('.lb-dev').dataset.dev : null, rank: q('.lb-rank') ? q('.lb-rank').textContent : null, bike: q('.lb-bike') ? q('.lb-bike').textContent : null,
    state: q('.lb-state') ? q('.lb-state').textContent : null, host: !!q('.lb-host'), best: q('.lb-best') ? q('.lb-best').textContent : null }; })()`);
// The guest's lobby strip on GARAGE: its text and the dots' classes.
const strip = (p) => p.ev(
    `(() => { const s = document.querySelector('#mMain .lb-strip'); return s ? { text: s.textContent, dots: [...s.querySelectorAll('.lb-dot')].map((d) => d.className) } : null; })()`);
// The big START button: its text and whether it is locked.
const startOf = (p) => p.ev(
    '(() => { const s = document.querySelector("#mMain .act-start"); return { text: s.textContent, locked: s.classList.contains("locked") }; })()');
// A player's row in a page's list (e.g. B's in A's): its text.
const rowOf = (p, name) => p.ev(
    `(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => x.textContent.includes(${
        JSON.stringify(name)})); return r ? r.textContent : ''; })()`);
// A page's list as the presence has it (as js/net.js makes it on a presence
// sync): what was put in by hand goes.
const RESYNC =
    `(() => { const L = AX.Online.Lobby, st = L.ch.presenceState(), P = {}; for (const k in st) { const m = st[k][st[k].length - 1]; if (m && m.id) P[m.id] = m; }
    P[L.meta.id] = Object.assign({}, P[L.meta.id], L.meta); L.peers = P; for (let i = 0; i < 10; i++) L.onchange(); })()`;

const srv = await startServer({lobby: true});
let A;
let B;
let F;
let fErrs = [];
try {
  A = await openGame(srv.port, {
    host: 'localhost',
    query: '?lobby=TESTA',
    storage: me('Anna'),
    settings: {track: 'pass', bike: 'supermoto', sky: 'violet', lang: 'de'},
    size: [1280, 720],
  });
  await inLobby(A, 'A');
  B = await openGame(srv.port, {
    host: '127.0.0.1',
    query: '?lobby=TESTA',
    storage:
        {apex_online_v1: {id: ID.Bert, secret: SECRET.Bert, name: 'Bertl'}},
    init: B_INIT,
    settings: {track: 'pass', bike: 'corsa', lang: 'de'},
    size: [1280, 720],
    net: {mbit: 4, latencyMs: 20},
  });
  await B.waitFor(
      'window.AX && AX.Assets && AX.Assets.hold && window.APEX && APEX.state === "menu"',
      300000);
  // B's background bikes wait: the bikes he has not got stay unfetched until
  // he needs them.
  await B.ev('void AX.Assets.hold(new Promise(() => {}))');
  await inLobby(B, 'B');
  await A.waitFor('AX.Online.Lobby.list().length === 2', 20000);
  await B.waitFor('AX.Online.Lobby.list().length === 2', 20000);
  ok(await A.ev('AX.Online.Lobby.isHost()') &&
         !(await B.ev('AX.Online.Lobby.isHost()')),
     'A hosts, B is the guest');
  // The first lobby after a rename on another device: the server's name (Bert)
  // came while B joined - his entry went out under it from the first presence
  // on, never under the old one (Bertl), and it is his name now, saved (id and
  // secret untouched).
  const bn = await B.ev(
      `(() => { const s = JSON.parse(localStorage.getItem('apex_online_v1') || '{}');
    return { me: AX.Online.me.name, saved: s.name, same: s.id === ${
          JSON.stringify(ID.Bert)} && s.secret === ${
          JSON.stringify(
              SECRET
                  .Bert)}, meta: AX.Online.Lobby.meta.name, tracked: window.__tracked.slice() }; })()`);
  const bAtA = await A.ev(peer('Bert') + '.name');
  ok(bn.me === 'Bert' && bn.saved === 'Bert' && bn.same && bn.meta === 'Bert' &&
         bn.tracked.length > 0 && bn.tracked.every((n) => n === 'Bert') &&
         bAtA === 'Bert',
     'B, renamed elsewhere (Bertl here, Bert on the server): every presence he sent goes by Bert, A sees Bert; the name his and saved (' +
         JSON.stringify({
           me: bn.me,
           saved: bn.saved,
           same: bn.same,
           meta: bn.meta,
           tracked: bn.tracked,
           atA: bAtA,
         }) +
         ')');
  const a0 = await builds(A);
  const b0 = await builds(B);

  // The main screen in lobby mode: the carousels and the lobby panel with both
  // players.
  const look = await A.ev(
      `({ scr: APEX._ms.scr, main: !document.getElementById('mMain').classList.contains('hidden'), tracks: !!document.querySelector('#mMain .mm-tracks'),
    panel: !!document.querySelector('#mMain .lobby-panel'), rows: document.querySelectorAll('#mMain .lobby-panel .lb-pl').length, code: (document.querySelector('#mMain .lobby-panel') || {}).textContent || '' })`);
  ok(look.scr === 'lobby' && look.main && look.tracks && look.panel,
     'A: the main screen with the track card and the lobby panel');
  ok(look.rows === 2 && look.code.includes('TESTA'),
     'A: the panel shows the code and 2 player rows (' + look.rows + ')');
  ok((await A.ev('document.getElementById("mFoot").textContent'))
         .includes('Esc'),
     'A: the lobby footer comes from the hint rows (Esc in it)');

  // Task 7: the host's row as the guest sees it - his device, an empty rank
  // slot, his bike, the GASTGEBER mark.
  const hostBikeName = await A.ev('AX.BIKES[APEX._settings.bike].name');
  let ha = await plOf(B, 'Anna');
  ok(!!ha && ha.dev === 'keys' && ha.rank === '' && ha.bike === hostBikeName &&
         ha.host,
     'B: the host\'s row - device keys, rank slot empty, bike ' + hostBikeName +
         ', GASTGEBER (' + JSON.stringify(ha) + ')');
  const hb = await plOf(A, 'Bert');
  ok(!!hb && hb.dev === 'keys' && !hb.host && hb.state === 'wartet',
     'A: the guest\'s row - device keys, no host mark, "wartet" (' +
         JSON.stringify(hb) + ')');
  // A pad in the host's hands (the right stick: turns the garage camera,
  // nothing else): the guest sees xbox, one presence update.
  await A.ev(
      `(() => { const L = AX.Online.Lobby, u0 = L.update; window.__devUps = 0; L.update = (p) => { if (p && 'dev' in p) window.__devUps++; return u0(p); }; })()`);
  await A.pad({
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    axes: [0, 0, 0.9, 0],
  });
  try {
    await B.waitFor(
        `(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === 'Anna'); return r && r.querySelector('.lb-dev').dataset.dev === 'xbox'; })()`,
        15000);
  } catch (e) { /* below */
  }
  // The pad still held: more frames read it.
  await sleep(1500);
  ha = await plOf(B, 'Anna');
  ok(ha && ha.dev === 'xbox' &&
         await A.ev('AX.Online.Lobby.meta.dev') === 'xbox',
     'B: after a pad press on the host\'s page his row shows xbox (' +
         JSON.stringify(ha) + ')');
  ok(await A.ev('window.__devUps') === 1,
     'A: one presence update for the change (' + await A.ev('window.__devUps') +
         ')');
  await A.pad(null);
  const secret = await A.ev('JSON.stringify(AX.Online.Lobby.meta)');
  ok(!/secret|#me=/.test(secret) && !leaks(secret),
     'A: the presence carries no secret and no hash of one (' + hide(secret) +
         ')');
  // His proof in it: 32 hex, made from his own secret for this lobby (Node's
  // HMAC, today or - past midnight - yesterday).
  for (const [p, who, n] of [[A, 'A', 'Anna'], [B, 'B', 'Bert']]) {
    const pf = await p.ev('AX.Online.Lobby.meta.pf');
    ok(/^[0-9a-f]{32}$/.test(pf || '') &&
           [TODAY, TODAY + 1, TODAY - 1].some(
               (d) => proofOf(SECRET[n], 'TESTA', ID[n], d) === pf) &&
           await (who === 'A' ? B : A).ev(peer(n) + '.pf') === pf,
       who +
           ': his presence carries his proof for TESTA (pf, 32 hex, Node\'s HMAC of his secret), the other page sees it (' +
           hide(pf) + ')');
  }

  // Ranks (Design G): the rank slot holds a player's emblem - the server's rank
  // for his public id, shown while the server's name for that id is the name
  // he goes by here. lobbyserve answers /api/ranks 503: each page asked once
  // for both (ids, no secret), the slots stay empty (no error: checked at the
  // end).
  const lobbyAsks = (p) => p.requests().filter(
      (u) => u.includes('/api/ranks?') && u.includes(ID.Anna) &&
          u.includes(ID.Bert));
  // Each page's ask made and its 503 back.
  for (const p of [A, B]) {
    for (let k = 0; k < 60 && !lobbyAsks(p).length; k++) {
      await sleep(250);
    }
    await p.waitFor('!APEX._lobbyAsk || !APEX._lobbyAsk.busy', 15000)
        .catch(() => {});
  }
  const asked = [A, B].flatMap(
      (p) => p.requests().filter((u) => u.includes('/api/ranks')));
  ok(lobbyAsks(A).length === 1 && lobbyAsks(B).length === 1,
     'A and B: the lobby asked /api/ranks once for both riders (' +
         lobbyAsks(A).length + ', ' + lobbyAsks(B).length + ')');
  ok(asked.length > 0 &&
         asked.every(
             (u) => (new URL(u).searchParams.get('ids') || '')
                        .split(',')
                        .every((id) => UUID.test(id)) &&
                 !/secret/.test(u) && !leaks(u)),
     'every /api/ranks ask: public ids only, no secret, no hash of one (' +
         asked.map((u) => hide(u.replace(/^.*\/api\//, ''))).join(' ') + ')');
  // The lobby's ask: code=TESTA and pf=, each rider's proof as his presence
  // carries it, in the order of the ids.
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const u = new URL(lobbyAsks(p)[0] || 'http://x/');
    const ids = (u.searchParams.get('ids') || '').split(',');
    const pfs = (u.searchParams.get('pf') || '').split(',');
    const pres = await p.ev(`${
        JSON.stringify(
            ids)}.map((id) => (AX.Online.Lobby.peers[id] || {}).pf)`);
    ok(u.searchParams.get('code') === 'TESTA' && ids.length === 2 &&
           pfs.length === 2 &&
           pfs.every((x, i) => /^[0-9a-f]{32}$/.test(x) && x === pres[i]),
       who +
           ': the lobby\'s ask carries code=TESTA and each rider\'s proof from his presence, by position (' +
           hide(u.search) + ')');
  }
  // The proof in the page (localhost and 127.0.0.1: secure contexts, Web Crypto
  // there): AX.Online.lobbyProof(code) is Node's HMAC for the same secret, id,
  // code and day; no request carries it.
  for (const [p, who, n] of [
           [A, 'A (localhost)', 'Anna'], [B, 'B (127.0.0.1)', 'Bert']]) {
    const r0 = p.requests().length;
    const lp = await p.ev(
        `(async () => { if (typeof AX.Online.lobbyProof !== 'function') return { none: true }; const t = AX.Online.now(), pf = await AX.Online.lobbyProof('TESTA'), other = await AX.Online.lobbyProof('TESTB'); return { pf, other, d: Math.floor(t / 86400000) }; })()`);
    await sleep(300);
    const after = p.requests().slice(r0).filter(
        (u) => (lp.pf && u.includes(lp.pf)) ||
            (lp.other && u.includes(lp.other)) || u.includes('TESTB'));
    ok(!lp.none && lp.pf === proofOf(SECRET[n], 'TESTA', ID[n], lp.d) &&
           lp.other === proofOf(SECRET[n], 'TESTB', ID[n], lp.d) &&
           lp.other !== lp.pf && !after.length,
       who +
           ': AX.Online.lobbyProof is Node\'s HMAC of his secret for the code, his id and the day (TESTA, TESTB), in no request (' +
           (lp.none ? 'no lobbyProof' : after.length) + ')');
  }
  // A page's list: per row the name, the rank slot's emblem (the svg's class),
  // text and tooltip, the svg's box in the slot, the name's left edge.
  const embs = (p) => p.ev(
      `[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].map((r) => { const s = r.querySelector('.lb-rank'), g = s.querySelector('svg'), sb = s.getBoundingClientRect(), b = g && g.getBoundingClientRect();
    return { name: r.querySelector('.lb-name').textContent, emb: g ? g.getAttribute('class') : '', text: s.textContent, title: s.getAttribute('title') || '', w: b ? Math.round(b.width) : 0, sw: Math.round(sb.width),
      inside: !b || (b.left >= sb.left - 0.5 && b.right <= sb.right + 0.5 && b.top >= sb.top - 0.5 && b.bottom <= sb.bottom + 0.5), nameX: Math.round(r.querySelector('.lb-name').getBoundingClientRect().left) }; })`);
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const r = await embs(p);
    ok(r.length === 2 && r.every((x) => !x.emb && x.text === '' && !x.title),
       who + ': /api/ranks at 503 - both rank slots empty, no tooltip (' +
           JSON.stringify(r) + ')');
  }
  // A stand-in for the server (SERVER above): each id with the name the server
  // has for him - Anna and Bert EXPERT, Cora ALIEN - proven only for his own
  // proof of this lobby. Two minutes on (the last ask's clock put back), a
  // burst of presence syncs: one ask on each page, for both ids, and none after
  // it.
  const SRV = {
    [ID.Anna]: {name: 'Anna', badge: 'expert'},
    [ID.Bert]: {name: 'Bert', badge: 'expert'},
    [ID.Cora]: {name: 'Cora', badge: 'alien'},
  };
  const stub = (p) => p.ev(`(() => { ${SERVER} window.__srv = ${
      JSON.stringify(SRV)}; window.__ranks = []; window.__asks = [];
    AX.Online.ranks = async (ids, code, pfs) => { window.__ranks.push(ids.slice()); window.__asks.push({ ids: ids.slice(), code, pfs: Array.isArray(pfs) ? pfs.slice() : null }); return window.__answerFrom(window.__srv, ids, code, pfs); }; })()`);
  // Two minutes on (the last ask's clock put back), then n presence syncs.
  const later = (p, n) => p.ev(
      'if (APEX._lobbyAsk) APEX._lobbyAsk.t -= 121000; for (let i = 0; i < ' +
      n + '; i++) AX.Online.Lobby.onchange()');
  // Waits (up to 5 s) for n emblems in a page's list.
  const embsIn = (p, n) =>
      p.waitFor(
           'document.querySelectorAll("#mMain .lobby-panel .lb-rank svg").length === ' +
               n,
           5000)
          .catch(() => {});
  for (const p of [A, B]) {
    await stub(p);
    await later(p, 25);
  }
  for (const p of [A, B]) {
    await embsIn(p, 2);
    await p.ev('for (let i = 0; i < 25; i++) AX.Online.Lobby.onchange()');
  }
  const both = [ID.Anna, ID.Bert].sort().join();
  const calls = await Promise.all([A, B].map((p) => p.ev('window.__ranks')));
  ok(calls.every((c) => c.length === 1 && c[0].slice().sort().join() === both),
     'A and B: 50 presence syncs, one ask each, for both ids (' +
         JSON.stringify(calls) + ')');
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const r = await embs(p);
    ok(r.length === 2 &&
           r.every(
               (x) => x.emb === 'emb emb-expert' && x.text === '' &&
                   x.title === 'RANG: EXPERT' && x.w > 0 && x.inside) &&
           new Set(r.map((x) => x.nameX)).size === 1,
       who +
           ': both rows show the EXPERT emblem in the rank slot - no text, its name as the tooltip, the names in line (' +
           JSON.stringify(r) + ')');
  }
  ha = await plOf(B, 'Anna');
  ok(ha && ha.rank === '' && ha.host && ha.bike === hostBikeName,
     'B: the host\'s row reads as before (' + JSON.stringify(ha) + ')');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    for (const [p, who] of [[A, 'host'], [B, 'guest']]) {
      const name = 'ranks-lobby-' + who + '-1280.png';
      if (want(name)) {
        await p.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
        await sleep(1500);
        await p.shot(path.join(shots, name));
      }
    }
  }
  // A narrow window (900 px): the rank column stays folded - no emblem drawn,
  // the names in line.
  await A.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 900, height: 600, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  await A.ev('APEX._ui.renderMain()');
  const nr = await embs(A);
  ok(nr.length === 2 && nr.every((x) => x.sw === 0 && x.w === 0) &&
         new Set(nr.map((x) => x.nameX)).size === 1,
     'A at 900x600: the rank column folded, no emblem drawn (' +
         JSON.stringify(nr) + ')');
  await A.cdp('Emulation.clearDeviceMetricsOverride', {});
  await sleep(200);
  await A.ev('APEX._ui.renderMain()');
  // Garbage in A's list: an id that is no UUID (a test-<name> stand-in), one in
  // capitals and 9 more riders - one ask for the first 8 UUIDs, no emblem where
  // the server knows nobody; then the list as the presence has it: one more
  // ask, for the two.
  await A.ev(
      `(() => { const L = AX.Online.Lobby, P = Object.assign({}, L.peers), add = (id, k) => { P[id] = { id, name: 'X' + k, bike: 'corsa', joined: 9e15 + k, st: 'lobby', ready: false, race: 0, best: null, wet: false, dev: 'keys' }; };
    add('test-Zed', 0); add('C0C0C0C0-0000-4000-8000-00000000C0C0', 1); for (let k = 0; k < 9; k++) add('c0c0c0c0-0000-4000-8000-00000000000' + k, 2 + k);
    L.peers = P; for (let i = 0; i < 10; i++) L.onchange(); })()`);
  await A.waitFor('window.__ranks.length === 2 && !APEX._lobbyAsk.busy', 5000)
      .catch(() => {});
  const g8 = (await A.ev('window.__ranks')).slice(1);
  const gr = await embs(A);
  ok(g8.length === 1 && g8[0].length === 8 &&
         g8[0].every((id) => UUID.test(id)) && g8[0][0] === ID.Anna &&
         g8[0][1] === ID.Bert,
     'A: 13 in the list - one ask, the first 8 UUIDs, no test-<name>, no capitals (' +
         JSON.stringify(g8) + ')');
  ok(gr.length === 13 &&
         gr.filter((x) => x.emb).map((x) => x.name).join() === 'Anna,Bert',
     'A: an emblem at Anna and Bert only (' +
         gr.filter((x) => x.emb).map((x) => x.name).join() + ' of ' +
         gr.length + ')');
  // As js/net.js does on a presence sync.
  await A.ev(RESYNC);
  await A.waitFor('window.__ranks.length === 3 && !APEX._lobbyAsk.busy', 5000)
      .catch(() => {});
  const g2 = (await A.ev('window.__ranks')).slice(2);
  ok(g2.length === 1 && g2[0].slice().sort().join() === both &&
         (await embs(A)).length === 2,
     'A: the two riders again - one more ask, for both (' + JSON.stringify(g2) +
         ')');
  // A name the server gives while she is in the lobby (her own standing's
  // answer after she is in: renamed on another device). The server's name for
  // her id is Anna Neu (the stand-in on both pages); A's loadMine takes it: her
  // entry goes by it at once - her own row, B's list - and with the lobby's
  // next ask (two minutes on) her emblem stays. Then back to Anna the same way.
  const renameA = async (name) => {
    for (const p of [A, B]) {
      await p.ev(
          'window.__srv[' + JSON.stringify(ID.Anna) +
          '].name = ' + JSON.stringify(name));
    }
    const a = await A.ev(
        `(async () => { const O = AX.Online, m0 = O.mine; await O.loadMine(); O.mine = m0;      // (her standing as it was: only the name counts here)
      return { me: O.me.name, saved: JSON.parse(localStorage.getItem('apex_online_v1')).name, meta: O.Lobby.meta.name, own: (O.Lobby.peers[O.me.id] || {}).name }; })()`);
    await B
        .waitFor(
            peer('Anna') + ' && ' + peer('Anna') +
                '.name === ' + JSON.stringify(name),
            10000)
        .catch(() => {});
    for (const p of [A, B]) {
      await later(p, 1);
      await p.waitFor('!APEX._lobbyAsk.busy', 5000).catch(() => {});
      await sleep(150);
    }
    const at = (r) => (r.find((x) => x.name === name) || {emb: 'none'}).emb;
    return {
      a,
      b: await B.ev(peer('Anna') + '.name'),
      embA: at(await embs(A)),
      embB: at(await embs(B)),
    };
  };
  const rn = await renameA('Anna Neu');
  ok(rn.a.me === 'Anna Neu' && rn.a.saved === 'Anna Neu' &&
         rn.a.meta === 'Anna Neu' && rn.a.own === 'Anna Neu' &&
         rn.b === 'Anna Neu' && rn.embA === 'emb emb-expert' &&
         rn.embB === 'emb emb-expert',
     'A: the server\'s name taken while in the lobby (Anna Neu) - her entry goes by it, her row and B\'s list; her emblem stays with the next ask (' +
         JSON.stringify(rn) + ')');
  const rnBack = await renameA('Anna');
  ok(rnBack.a.me === 'Anna' && rnBack.a.meta === 'Anna' &&
         rnBack.b === 'Anna' && rnBack.embA === 'emb emb-expert' &&
         rnBack.embB === 'emb emb-expert',
     'A: and back to Anna the same way (' + JSON.stringify(rnBack) + ')');
  // ---- A forger (F, a third page on [::1]): Cora's id and name in his
  // localStorage, a made-up 48-hex secret. A console hook goes in before his
  // page runs (the first page he opens is left at once for the lobby's
  // address). He joins: his browser makes its proof from that secret, which the
  // server takes for none of Cora's - no emblem at Cora on A, B or his own
  // page; Anna's and Bert's stay.
  // A hook that writes down everything the page logs (window.__con).
  const CON =
      `window.__con = []; for (const k of ['log', 'info', 'warn', 'error', 'debug', 'trace']) { const f = console[k]; console[k] = function (...a) { try { window.__con.push(k + ' ' + a.map((x) => { try { return typeof x === 'string' ? x : JSON.stringify(x); } catch (e) { return String(x); } }).join(' ')); } catch (e) { /* on */ } return f.apply(this, a); }; }`;
  F = await openGame(srv.port, {
    host: '[::1]',
    storage: {apex_online_v1: {id: ID.Cora, secret: FAKE, name: 'Cora'}},
    settings: {track: 'pass', bike: 'strada', lang: 'de'},
    size: [1280, 720],
  });
  await F.cdp('Page.addScriptToEvaluateOnNewDocument', {source: CON});
  await F.cdp(
      'Page.navigate',
      {url: 'http://[::1]:' + srv.port + '/index.html?lobby=TESTA'});
  // In the lobby; his background bikes wait.
  await inLobby(F, 'F');
  await F.ev('void AX.Assets.hold(new Promise(() => {}))');
  const cora = JSON.stringify(ID.Cora);
  const cut = (r) =>
      r.map((x) => x.name + ':' + x.emb.replace('emb emb-', '')).join(', ');
  for (const p of [A, B]) {
    await p
        .waitFor(
            'AX.Online.Lobby.list().length === 3 && window.__asks.some((a) => a.ids.includes(' +
                cora + ')) && !APEX._lobbyAsk.busy',
            20000)
        .catch(() => {});
  }
  const fpf = await F.ev('AX.Online.Lobby.meta.pf');
  const fd = await F.ev('Math.floor(AX.Online.now() / 86400000)');
  ok(/^[0-9a-f]{32}$/.test(fpf || '') &&
         fpf === proofOf(FAKE, 'TESTA', ID.Cora, fd) &&
         !VALID.TESTA[ID.Cora].includes(fpf),
     'F: his presence carries the proof his browser made from the made-up secret - none of Cora\'s (' +
         hide(fpf) + ')');
  const fAsk = F.requests()
                   .filter(
                       (u) => u.includes('/api/ranks?') &&
                           u.includes(ID.Cora) && u.includes('code='))
                   .pop() ||
      '';
  const fAskOk = (() => {
    try {
      const u = new URL(fAsk);
      const ids = u.searchParams.get('ids').split(',');
      const pfs = (u.searchParams.get('pf') || '').split(',');
      return u.searchParams.get('code') === 'TESTA' &&
          pfs[ids.indexOf(ID.Cora)] === fpf;
    } catch (e) {
      return false;
    }
  })();
  ok(fAskOk && !leaks(fAsk),
     'F: his own lobby ask carries his proof at Cora\'s place, no secret (' +
         hide(fAsk.replace(/^.*\/api\//, '')) + ')');
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const r = await embs(p);
    const at = (n) => r.find((x) => x.name === n) || {};
    const ask = await p.ev(
        'window.__asks.filter((a) => a.ids.includes(' + cora +
        ')).pop() || null');
    ok(r.length === 3 && at('Anna').emb === 'emb emb-expert' &&
           at('Bert').emb === 'emb emb-expert' && at('Cora').emb === '' &&
           !at('Cora').title && !!ask && ask.code === 'TESTA' && !!ask.pfs &&
           ask.pfs[ask.ids.indexOf(ID.Cora)] === fpf,
       who +
           ': the forger with Cora\'s id and name - no emblem at Cora, Anna\'s and Bert\'s stay; asked with code TESTA and his proof (' +
           cut(r) + ')');
  }
  await stub(F);
  await later(F, 1);
  await F.waitFor('window.__asks.length > 0 && !APEX._lobbyAsk.busy', 10000)
      .catch(() => {});
  const rf = await embs(F);
  ok(rf.length === 3 &&
         rf.filter((x) => x.emb).map((x) => x.name).sort().join() ===
             'Anna,Bert',
     'F: on his own page too, no emblem at Cora (' + cut(rf) + ')');
  // His presence as A has it: put into the race further down.
  const FORGED = await A.ev('JSON.stringify(' + peer('Cora') + ' || null)');
  // Untracked: the others' lists are two again at once.
  await F.ev('AX.Online.Lobby.leave()');
  for (const p of [A, B]) {
    await p
        .waitFor(
            'AX.Online.Lobby.list().length === 2 && !APEX._lobbyAsk.busy',
            15000)
        .catch(() => {});
  }
  ok((await embs(A)).length === 2 && (await embs(B)).length === 2,
     'F left the lobby: two riders on A and B again');
  // Cora's own proofs in A's list, as her presence would carry them: her proof
  // of another lobby (TESTB) shows nothing here, her proof of this lobby her
  // ALIEN emblem - the emblem is the proof's, not the id's or the name's; no
  // proof and alien in her presence: nothing.
  const coraAs = async (o) => {
    await A.ev(
        `(() => { const L = AX.Online.Lobby; L.peers = Object.assign({}, L.peers, { [${
            cora}]: Object.assign({ id: ${
            cora}, name: 'Cora', bike: 'strada', joined: 9e15, st: 'lobby', ready: false, race: 0, res: null, best: null, wet: false, dev: 'keys' }, ${
            JSON.stringify(o)}) }); L.onchange(); })()`);
    await A.waitFor('!APEX._lobbyAsk.busy', 5000).catch(() => {});
    await sleep(150);
    return (((await embs(A)).find((x) => x.name === 'Cora')) || {emb: '?'}).emb;
  };
  const c1 = await coraAs({pf: proofOf(SECRET.Cora, 'TESTB', ID.Cora, TODAY)});
  const c2 = await coraAs({pf: VALID.TESTA[ID.Cora][1]});
  const c3 = await coraAs({pf: null, badge: 'alien', rank: 'alien'});
  ok(c1 === '' && c2 === 'emb emb-alien' && c3 === '',
     'A: Cora\'s own proof of another lobby - none; of this one - ALIEN; none, with alien in her presence - none (' +
         [c1, c2, c3].join(' | ') + ')');
  // A pf with a comma in a presence (one that would shift the others' in the
  // ask's pf list): it goes as none, the others' stay in place.
  const c4 = await coraAs({pf: 'zz,' + VALID.TESTA[ID.Cora][1]});
  const a4 = await A.ev('window.__asks[window.__asks.length - 1]');
  const own = await A.ev(`[${JSON.stringify(ID.Anna)}, ${
      JSON.stringify(ID.Bert)}].map((id) => AX.Online.Lobby.peers[id].pf)`);
  ok(c4 === '' && !!a4 && a4.ids.length === 3 &&
         a4.pfs[a4.ids.indexOf(ID.Cora)] === '' &&
         a4.pfs[a4.ids.indexOf(ID.Anna)] === own[0] &&
         a4.pfs[a4.ids.indexOf(ID.Bert)] === own[1],
     'A: a pf with a comma in Cora\'s presence goes as none, Anna\'s and Bert\'s stay in place; no emblem (' +
         (a4 ? a4.pfs.map((x) => x.length).join() : '-') + ')');
  await A.ev(RESYNC);
  await A
      .waitFor(
          'AX.Online.Lobby.list().length === 2 && !APEX._lobbyAsk.busy', 5000)
      .catch(() => {});

  // ---- The asks, on F (out of the lobby; a lobby TESTC put in by hand, as
  // menu_tabs does): AX.Online.ranks answers only when told to.
  // n0: his asks so far (the lobby before); the asks here are n0 + 1, n0 + 2..
  // fl(s) runs s on F with L (the lobby) and ID in scope.
  const n0 = await F.ev('APEX._lobbyAsk.n');
  const fl = (s) => F.ev(`(() => { const L = AX.Online.Lobby, ID = ${
      JSON.stringify(ID)}; ${s} })()`);
  await F.ev(`(() => { ${SERVER} const L = AX.Online.Lobby, ID = ${
      JSON.stringify(ID)}, PF = ${JSON.stringify({
    a: VALID.TESTC[ID.Anna][1],
    b: VALID.TESTC[ID.Bert][1],
  })};
    window.__P = (id, name, j, x) => Object.assign({ id, name, bike: 'corsa', joined: j, st: 'lobby', ready: false, race: 0, res: null, best: null, wet: false, dev: 'keys' }, x);
    window.__calls = []; window.__pend = [];
    AX.Online.ranks = (ids, code, pfs) => new Promise((res, rej) => { window.__calls.push(ids.slice()); window.__pend.push({ res, rej, ids: ids.slice(), code, pfs: Array.isArray(pfs) ? pfs.slice() : [] }); });
    window.__resolve = (k, srv) => { const q = window.__pend[k]; if (q) q.res(window.__answerFrom(srv, q.ids, q.code, q.pfs)); return !!q; };
    L.status = 'in'; L.code = 'TESTC'; L.meta = window.__P(ID.Anna, 'Anna', 1, { track: 'pass', laps: 3, sky: 'violet', pf: PF.a });
    L.peers = { [ID.Anna]: Object.assign({}, L.meta), [ID.Bert]: window.__P(ID.Bert, 'Bert', 2, { pf: PF.b, badge: 'alien', rank: 'alien' }) };
    APEX._ui.goScr('lobby'); L.onchange(); })()`);
  // F's state: the asks so far (each id cut to its first two characters), the
  // ask in flight, the rows as name:emblem.
  const fst = () => F.ev(
      `({ calls: window.__calls.map((c) => c.map((x) => x.slice(0, 2)).join('|')), busy: APEX._lobbyAsk.busy,
    rows: [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].map((r) => r.querySelector('.lb-name').textContent + ':' + ((r.querySelector('.lb-rank svg') ? r.querySelector('.lb-rank svg').getAttribute('class') : '') || '').replace('emb emb-', '')) })`);
  const answer = (k, srv) =>
      F.ev('window.__resolve(' + k + ', ' + JSON.stringify(srv) + ')');
  // A server answer with these badges for Anna, Bert, Cleo (null: not in it).
  const S3 = (a, b, c) => Object.assign(
      {}, a ? {[ID.Anna]: {name: 'Anna', badge: a}} : {},
      b ? {[ID.Bert]: {name: 'Bert', badge: b}} : {},
      c ? {[ID.Cleo]: {name: 'Cleo', badge: c}} : {});
  let s = await fst();
  ok(s.calls.length === 1 && s.calls[0] === 'a0|b0',
     'F: one ask on the first change, for both (' + JSON.stringify(s.calls) +
         ')');
  ok(s.rows.join() === 'Anna:,Bert:',
     'F: no emblem before an answer - Bert\'s presence says alien, the answers of his lobby before count not here (' +
         s.rows + ')');
  // A rider joins while the ask is out: no second ask until it is answered,
  // then one for the three.
  await fl(`L.peers[ID.Cleo] = window.__P(ID.Cleo, 'Cleo', 3, { pf: ${
      JSON.stringify(
          VALID.TESTC[ID.Cleo]
                     [1])} }); for (let i = 0; i < 10; i++) L.onchange();`);
  s = await fst();
  ok(s.calls.length === 1,
     'F: a rider joining while an ask is out - no second ask (' +
         s.calls.length + ')');
  await answer(0, S3('expert', 'beginner'));
  await sleep(300);
  s = await fst();
  ok(s.calls.length === 2 && s.calls[1] === 'a0|b0|c1',
     'F: after the answer one ask for the three (' + JSON.stringify(s.calls) +
         ')');
  ok(s.rows.join() === 'Anna:expert,Bert:beginner,Cleo:',
     'F: the emblems from the answer only, the presence\'s alien ignored, drawn without a sync (' +
         s.rows + ')');
  // Ask 2 hangs: syncs within 2 min ask nothing; 2 min on, one new ask; the
  // hung one answering late is dropped.
  await fl('for (let i = 0; i < 20; i++) L.onchange();');
  s = await fst();
  ok(s.calls.length === 2,
     'F: a hanging ask - syncs within 2 min ask nothing (' + s.calls.length +
         ')');
  await fl(
      'APEX._lobbyAsk.t -= 121000; for (let i = 0; i < 5; i++) L.onchange();');
  s = await fst();
  ok(s.calls.length === 3,
     'F: a hanging ask, 2 min on - one new ask (' + s.calls.length + ')');
  await answer(1, S3(null, 'alien'));
  await sleep(300);
  s = await fst();
  ok(s.rows.join() === 'Anna:expert,Bert:beginner,Cleo:' && s.busy === n0 + 3,
     'F: the hung ask answering late - dropped, the new one still out (' +
         s.rows + ', busy ' + (s.busy - n0) + ')');
  await answer(2, S3('expert', 'intermediate', 'alien'));
  await sleep(300);
  s = await fst();
  ok(s.rows.join() === 'Anna:expert,Bert:intermediate,Cleo:alien' &&
         s.busy === 0 && s.calls.length === 3,
     'F: the newest answer applied, nothing out, no extra ask (' + s.rows +
         ', busy ' + s.busy + ', ' + s.calls.length + ')');
  // A failed ask 2 min on: what was known stays, no retry on the syncs after
  // it.
  await fl('APEX._lobbyAsk.t -= 121000; L.onchange();');
  await F.ev(
      'window.__pend[3] && window.__pend[3].rej(Object.assign(new Error("http 503"), { status: 503 }))');
  await sleep(300);
  await fl('for (let i = 0; i < 20; i++) L.onchange();');
  s = await fst();
  ok(s.calls.length === 4 && s.busy === 0 &&
         s.rows.join() === 'Anna:expert,Bert:intermediate,Cleo:alien',
     'F: a failed ask - what was known stays, no retry on syncs (' +
         s.calls.length + ', ' + s.rows + ')');
  // A changed proof asks again. Bert's made from a made-up secret: no emblem
  // from the moment it changes, none from the answer. His own proof again:
  // asked again, his emblem back.
  await fl(`L.peers[ID.Bert].pf = ${
      JSON.stringify(proofOf(FAKE, 'TESTC', ID.Bert, TODAY))}; L.onchange();`);
  s = await fst();
  const gone = s.rows.join();
  await answer(4, S3('expert', 'intermediate', 'alien'));
  await sleep(300);
  s = await fst();
  ok(s.calls.length === 5 && gone === 'Anna:expert,Bert:,Cleo:alien' &&
         s.rows.join() === 'Anna:expert,Bert:,Cleo:alien',
     'F: Bert\'s proof changed - one new ask, no emblem at once nor from the answer (' +
         gone + ' / ' + s.rows + ')');
  await fl(`L.peers[ID.Bert].pf = ${
      JSON.stringify(VALID.TESTC[ID.Bert][1])}; L.onchange();`);
  await answer(5, S3('expert', 'intermediate', 'alien'));
  await sleep(300);
  s = await fst();
  ok(s.calls.length === 6 &&
         s.rows.join() === 'Anna:expert,Bert:intermediate,Cleo:alien',
     'F: his own proof again - asked again, his emblem back (' +
         s.calls.length + ', ' + s.rows + ')');
  // Under another lobby's code the answers of this one show nothing (no ask:
  // nothing else changed); back here they show again.
  await fl(`L.code = 'TESTD'; L.onchange();`);
  s = await fst();
  const other = s.rows.join();
  await fl(`L.code = 'TESTC'; L.onchange();`);
  s = await fst();
  ok(other === 'Anna:,Bert:,Cleo:' &&
         s.rows.join() === 'Anna:expert,Bert:intermediate,Cleo:alien' &&
         s.calls.length === 6,
     'F: under another lobby code the answers show nothing, back here they do (' +
         other + ' / ' + s.rows + ')');
  // A name the server does not have for that id: no emblem, no ask.
  await fl('L.peers[ID.Cleo].name = "Cleopatra"; L.onchange();');
  await sleep(200);
  s = await fst();
  ok(s.rows.join() === 'Anna:expert,Bert:intermediate,Cleopatra:' &&
         s.calls.length === 6,
     'F: a name the server does not know for that id - no emblem, no ask (' +
         s.rows + ')');
  // A badge that is no rank in an answer: none. A player gone from the
  // answer loses his.
  await fl('APEX._lobbyAsk.t -= 121000; L.onchange();');
  await answer(6, {
    [ID.Anna]: {name: 'Anna', badge: '<b>x</b>'},
    [ID.Bert]: {name: 'Bert', badge: 'alien'},
  });
  await sleep(300);
  s = await fst();
  ok(s.rows.join() === 'Anna:,Bert:alien,Cleopatra:',
     'F: a badge that is no rank shows nothing; a player gone from the answer loses his (' +
         s.rows + ')');
  // Out of the lobby while an ask is out, then its answer: nothing drawn,
  // nothing out.
  await fl('APEX._lobbyAsk.t -= 121000; L.onchange();');
  await F.ev(
      'AX.Online.Lobby.status = "off"; window.__pend[7] && window.__pend[7].res({ players: {} })');
  await sleep(300);
  s = await fst();
  ok(s.busy === 0 && s.calls.length === 8,
     'F: left meanwhile - the answer taken, nothing out (' + s.busy + ', ' +
         s.calls.length + ')');
  // lobbyProof where it cannot be made gives null: no Web Crypto (an insecure
  // origin), an error inside, no player, no secret.
  const neg = await F.ev(
      `(async () => { const O = AX.Online, me = O.me, out = {}; if (typeof O.lobbyProof !== 'function') return null;
    const sd = Object.getOwnPropertyDescriptor(Crypto.prototype, 'subtle'), dg = SubtleCrypto.prototype.digest;
    try { Object.defineProperty(Crypto.prototype, 'subtle', { configurable: true, get: () => undefined }); out.noSubtle = await O.lobbyProof('TESTA'); } finally { Object.defineProperty(Crypto.prototype, 'subtle', sd); }
    try { SubtleCrypto.prototype.digest = () => Promise.reject(new Error('x')); out.throws = await O.lobbyProof('TESTA'); } finally { SubtleCrypto.prototype.digest = dg; }
    try { O.me = null; out.noMe = await O.lobbyProof('TESTA'); O.me = Object.assign({}, me, { secret: '' }); out.noSecret = await O.lobbyProof('TESTA'); } finally { O.me = me; }
    out.again = await O.lobbyProof('TESTA'); out.d = Math.floor(O.now() / 86400000); return out; })()`);
  ok(!!neg && neg.noSubtle === null &&
         neg.throws === null && neg.noMe === null && neg.noSecret === null &&
                        neg.again === proofOf(FAKE, 'TESTA', ID.Cora, neg.d),
                    'F: lobbyProof null without Web Crypto, when it throws, without a player or a secret; else his HMAC (' +
                        hide(JSON.stringify(neg)) + ')');
  // loadMine takes the server's name for your id, saved where adopt and
  // setName save it (id and secret untouched). Not an empty name or one that
  // is no text, not an older ask's answer, not one for a player you no longer
  // are.
  const lm = await F.ev(
      `(async () => { const O = AX.Online, r0 = O.ranks, me0 = Object.assign({}, O.me), up0 = O.up, out = {}, hold = [];
    const say = (name) => async (ids) => ({ players: { [ids[0]]: { name, badge: 'alien', tiers: {}, bests: {} } } }), read = () => JSON.parse(localStorage.getItem('apex_online_v1'));
    const later = (name) => (ids) => new Promise((res) => hold.push(() => res({ players: { [ids[0]]: { name, badge: 'alien', tiers: {}, bests: {} } } })));
    try {
      O.up = true;
      O.ranks = say('Cora Neu'); await O.loadMine(); out.a = { me: Object.assign({}, O.me), ls: read() };
      O.ranks = say(''); await O.loadMine(); out.b = [O.me.name, read().name];
      O.ranks = say(42); await O.loadMine(); out.c = [O.me.name, read().name];
      O.ranks = later('Alt'); const p1 = O.loadMine(); O.ranks = say('Neuer'); await O.loadMine(); hold.shift()(); await p1; out.d = [O.me.name, read().name];
      O.ranks = later('Fremd'); const p2 = O.loadMine(); O.adopt({ id: ${
          JSON.stringify(ID.Cleo)}, secret: ${
          JSON.stringify(hex48(
              'another device'))}, name: 'Cleo' }); hold.shift()(); await p2; out.e = [O.me.id, O.me.name, read().name];
    } finally { O.ranks = r0; O.adopt(me0); O.up = up0; }
    return out; })()`);
  ok(!!lm && lm.a.me.name === 'Cora Neu' && lm.a.ls.name === 'Cora Neu' &&
         lm.a.me.id === ID.Cora && lm.a.ls.id === ID.Cora &&
         lm.a.me.secret === FAKE && lm.a.ls.secret === FAKE,
     'F: loadMine takes the server\'s name for his id and saves it, id and secret untouched (' +
         (lm && lm.a.me.name) + ')');
  ok(!!lm && lm.b.join() === 'Cora Neu,Cora Neu' &&
         lm.c.join() === 'Cora Neu,Cora Neu',
     'F: an empty name or one that is no text - kept as it was (' +
         (lm && [lm.b, lm.c].join(' | ')) + ')');
  ok(!!lm && lm.d.join() === 'Neuer,Neuer',
     'F: an older ask answering after a newer one - its name dropped (' +
         (lm && lm.d) + ')');
  ok(!!lm && lm.e.join() === ID.Cleo + ',Cleo,Cleo',
     'F: an answer for a player he no longer is - dropped (' +
         (lm && lm.e.slice(1)) + ')');
  // The server's name coming in while he joins: his own standing asked (held),
  // then a lobby of his own (START with FREUNDE: a new code). The answer (Cora
  // Zwei) is let go the moment his proof is made: his entry already made under
  // Cora, not yet in. Once in, his entry goes by the server's name: L.meta and
  // the relay's presence (what the others see). Left again, his player as
  // before.
  const jn = await F.ev(`(async () => {
    const O = AX.Online, L = O.Lobby, r0 = O.ranks, lp0 = O.lobbyProof, me0 = Object.assign({}, O.me), up0 = O.up, S = APEX._settings, pick0 = S.pick, out = {};
    let release = null; const wait = async (f, ms) => { for (let t = 0; t < ms && !f(); t += 50) await new Promise((r) => setTimeout(r, 50)); return f(); };
    try {
      O.up = true;
      O.ranks = (ids, code) => (code != null ? new Promise(() => {}) : new Promise((res) => { release = () => res({ players: { [ids[0]]: { name: 'Cora Zwei', badge: 'alien', tiers: {}, bests: {} } } }); }));
      O.lobbyProof = async (code) => { const pf = await lp0.call(O, code); setTimeout(() => { out.at = L.status + ':' + (L.meta && L.meta.name); if (release) release(); }, 0); return pf; };
      const mine = O.loadMine();
      S.pick = 'friends'; APEX._ui.goScr('main'); APEX._ui.padStart();
      out.inLobby = await wait(() => L.status === 'in' && !!out.at, 15000); await mine;
      const relay = async () => { const r = await fetch('/rt/apex-lobby-' + L.code + '?client=check&since=-1&pv=-1', { cache: 'no-store' }).then((x) => x.json()); return Object.values(r.presence || {}).map((m) => m && m.name); };
      await wait(() => L.meta && L.meta.name === 'Cora Zwei', 3000);
      for (let t = 0; t < 3000 && (out.relay = await relay()).join() !== 'Cora Zwei'; t += 100) await new Promise((r) => setTimeout(r, 100));
      out.meta = L.meta && L.meta.name; out.me = O.me.name; out.code = L.code;
    } catch (e) { out.err = String(e && e.message); }
    finally { await L.leave(); O.ranks = r0; O.lobbyProof = lp0; O.adopt(me0); O.up = up0; S.pick = pick0; APEX._ui.goScr('main'); }
    out.back = O.me.name; return out; })()`);
  ok(!jn.err && jn.inLobby && jn.at === 'joining:Cora' &&
         jn.me === 'Cora Zwei' && jn.meta === 'Cora Zwei' &&
         JSON.stringify(jn.relay) === '["Cora Zwei"]' && jn.back === 'Cora',
     'F: the server\'s name came while he joined (his entry made under Cora, not yet in) - once in, his entry and the relay\'s presence go by it (' +
         JSON.stringify({
           at: jn.at,
           me: jn.me,
           meta: jn.meta,
           relay: jn.relay,
           back: jn.back,
           err: jn.err,
         }) +
         ')');
  // F's console (every message since before his page ran), his page and his
  // addresses: not his secret, not its hash, nowhere his proof but in his
  // lobby ask. Searched in the page: its HTML is megabytes of card pictures,
  // too much to fetch through DevTools in one piece.
  const hook = await F.ev(
      'typeof window.__con === "object" && (console.debug("apex-hook"), window.__con.some((x) => x.includes("apex-hook")))');
  const inF = await F.ev(`(() => { const K = ${JSON.stringify([
    FAKE,
    sha(FAKE),
    fpf || 'none',
  ])}, con = window.__con.join('\\n'), dom = document.documentElement.outerHTML;
    return { con: K.filter((k) => con.includes(k)).length, dom: K.filter((k) => dom.includes(k)).length, n: window.__con.length, size: dom.length }; })()`);
  ok(hook && inF.con === 0 && inF.dom === 0 && !leaks(F.requests().join('\n')),
     'F: his secret, its hash and his proof in none of his ' + inF.n +
         ' console messages, not in his page (' + Math.round(inF.size / 1e6) +
         ' MB); no secret in his ' + F.requests().length + ' addresses');
  fErrs = F.errors();
  await F.close();
  F = null;

  // B renamed on another device: the server's name for his id is Bertie, the
  // lobby's Bert. Two minutes on, the next ask: no emblem in his row (on both
  // pages), Anna's stays.
  for (const p of [A, B]) {
    await p.ev('window.__srv[' + JSON.stringify(ID.Bert) + '].name = "Bertie"');
    await later(p, 1);
  }
  for (const p of [A, B]) {
    await embsIn(p, 1);
  }
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const r = await embs(p);
    const an = r.find((x) => x.name === 'Anna');
    const be = r.find((x) => x.name === 'Bert');
    ok(r.length === 2 && !!an && an.emb === 'emb emb-expert' && !!be &&
           !be.emb && !be.title && be.text === '',
       who +
           ': Bert\'s server name is another - no emblem in his row, Anna\'s stays (' +
           JSON.stringify(r) + ')');
  }

  // The guest: START first on FAHREN; Up skips the host's rows (track,
  // weather, laps).
  ok(await row(B) === 'start' && await B.ev('APEX._ms.tab') === 'fahren',
     'B starts on FAHREN, START (' + await row(B) + ')');
  ok((await B.ev('document.querySelector("#mMain .act-start").textContent')) ===
         'BEREIT',
     'B: START reads BEREIT for a guest');
  await B.key('ArrowUp');
  ok(await row(B) === 'watch',
     'B: ArrowUp from START: his watching row (' + await row(B) + ')');
  await B.key('ArrowUp');
  ok(await row(B) === 'watch',
     'B: no further up: track and weather are the host\'s');
  const locked = await B.ev(
      '[...document.querySelectorAll("#mMain .mm-row.locked")].map((r) => r.className).join(" | ")');
  ok(/mm-tracks/.test(locked) && /mm-weather/.test(locked) &&
         (await B.ev('document.getElementById("mMain").textContent'))
             .includes('WÄHLT DER GASTGEBER'),
     'B: track and weather shown locked, with the note (' + locked + ')');
  // Escape never leaves the lobby by itself: it goes to VERLASSEN in the
  // corner.
  await B.key('Escape');
  ok(await row(B) === 'corner' &&
         await B.ev('AX.Online.Lobby.status') === 'in' &&
         await B.ev(
             'document.querySelector("#mMain .mm-corner span.on").textContent') ===
             'VERLASSEN',
     'B: Escape: the corner\'s VERLASSEN, still in the lobby');
  await B.key('KeyQ');  // (GARAGE)
  // Task 7: the strip on GARAGE shows the code, a dot per player, the host's
  // ready; a click on it: FAHREN.
  const s1 = await strip(B);
  ok(!!s1 && s1.text.includes('TESTA') && s1.dots.length === 2 &&
         s1.dots.filter((c) => /\bready\b/.test(c)).length === 1 &&
         s1.dots.filter((c) => /\bwait\b/.test(c)).length === 1,
     'B: GARAGE shows the strip with the code and 2 dots, the host ready, he waits (' +
         JSON.stringify(s1) + ')');
  await B.ev('document.querySelector("#mMain .lb-strip").click()');
  ok(await B.ev('APEX._ms.tab') === 'fahren' && !(await strip(B)),
     'B: a click on the strip: FAHREN (' + await B.ev('APEX._ms.tab') + ')');
  // GARAGE: his bike.
  await B.key('KeyQ');
  await B.ev('APEX._ms.row = "bike"');

  // The guest's new bike shows in the host's list within 2 s.
  const bk0 = await B.ev('APEX._settings.bike');
  await B.key('ArrowRight');
  const bk1 = await B.ev('APEX._settings.bike');
  const name1 = await B.ev('AX.BIKES[APEX._settings.bike].name');
  ok(bk1 !== bk0,
     'B: ArrowRight on the bike row picks another bike (' + bk0 + ' > ' + bk1 +
         ')');
  const t0 = Date.now();
  try {
    await A.waitFor(
        `[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].some((r) => r.textContent.includes('Bert') && r.textContent.includes(${
            JSON.stringify(name1)}))`,
        2000);
  } catch (e) { /* below */
  }
  ok((await rowOf(A, 'Bert')).includes(name1),
     'A: B\'s row shows his new bike ' + name1 + ' (' + (Date.now() - t0) +
         ' ms)');

  // The guest cannot pick the track or the weather.
  const tr0 = await B.ev('APEX._settings.track');
  const sk0 = await B.ev('APEX._settings.sky');
  await B.key('KeyE');  // (FAHREN)
  await keysAt(B, 'track', ['ArrowRight', 'Enter']);
  await keysAt(B, 'weather', ['ArrowRight']);
  await sleep(300);
  ok(await B.ev('APEX._settings.track') === tr0 &&
         await B.ev('APEX._settings.sky') === sk0,
     'B: ArrowRight on the track and weather rows changes nothing');
  ok(!(await A.ev(peer('Bert') + '.ready')),
     '... and Enter on the locked track row did not set him ready');
  await B.ev(
      'document.querySelector("#mMain .mm-tracks .mm-chev[data-step=\\"1\\"]").click()');
  await sleep(200);
  ok(await B.ev('APEX._settings.track') === tr0,
     'B: a click on the track chevron changes nothing');

  // The host picks track and weather: the guest's cards follow, nothing is
  // built.
  await A.ev('APEX._ms.row = "track"');
  await A.key('ArrowRight');
  await A.key('ArrowRight');
  await A.ev('APEX._ms.row = "weather"');
  await A.key('ArrowRight');
  const tr = await A.ev('APEX._settings.track');
  const sk = await A.ev('APEX._settings.sky');
  ok(tr !== tr0 && sk !== sk0, 'A: the host picked ' + tr + ' and ' + sk);
  // 30 s: a slow guest's page may be busy a few seconds drawing the cards of a
  // bike that just came in.
  try {
    await B.waitFor(
        `APEX._settings.track === ${
            JSON.stringify(tr)} && APEX._settings.sky === ${
            JSON.stringify(
                sk)} && (document.querySelector('#mMain .tk-card') || {}).dataset.track === ${
            JSON.stringify(tr)}`,
        30000);
  } catch (e) {
    throw new Error(
        'B did not follow the host: ' +
        await B.ev(
            'JSON.stringify({ track: APEX._settings.track, sky: APEX._settings.sky, meta: AX.Online.Lobby.meta.track, host: ' +
            peer('Anna') + ' && ' + peer('Anna') + '.track, hsky: ' +
            peer('Anna') + ' && ' + peer('Anna') + '.sky })'));
  }
  ok(await B.ev(
         'document.querySelector("#mMain .mm-weather span.on").dataset.sky') ===
         sk,
     'B: his card shows the host\'s track and weather');
  try {
    await B.waitFor(
        `(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === 'Anna'); return r && r.querySelector('.lb-dev').dataset.dev === 'keys'; })()`,
        15000);
  } catch (e) { /* below */
  }
  ok((await plOf(B, 'Anna')).dev === 'keys',
     'B: the host back on his keys: his row shows keys again');
  ok(await builds(A) === a0 && await builds(B) === b0,
     'the host\'s picks built nothing (' + (await builds(A) - a0) + ', ' +
         (await builds(B) - b0) + ')');

  // The host's START with the guest not ready: the note, no start.
  await A.ev('APEX._ms.row = "start"');
  await A.key('Enter');
  await sleep(300);
  ok((await A.ev('document.getElementById("mMain").textContent'))
             .includes(NOT_READY) &&
         await A.ev('APEX.state') === 'menu',
     'A: START with B not ready says "' + NOT_READY + '"');

  // The host's players row: Left/Right picks a player (Task 10 hangs its
  // action there).
  await A.key('ArrowUp');
  ok(await row(A) === 'watch',
     'A: ArrowUp from START: his watching row (' + await row(A) + ')');
  await A.key('ArrowUp');
  ok(await row(A) === 'players',
     'A: ArrowUp again: the players row (' + await row(A) + ')');
  ok((await A.ev(
          '(document.querySelector("#mMain .lobby-panel .lb-pl.on") || {}).textContent || ""'))
         .includes('Bert'),
     'A: the other player is selected');

  // A best time: B's own server best on the lobby track with his bike, wet.
  await B.ev(
      `AX.Online.board = async (track, bike) => ({ track, bike, riders: 1, me: { place: 1, of: 1, time: 101.234, runId: 'r1' },
    rows: [{ place: 1, runId: 'r1', name: 'Bert', me: true, bike, weather: 'wet', time: 101.234 }] })`);
  // Back past his first bike: one he has not got.
  await B.key('KeyQ');
  await B.ev('APEX._ms.row = "bike"');
  await B.key('ArrowLeft');
  await B.key('ArrowLeft');
  const bk2 = await B.ev('APEX._settings.bike');
  const name2 = await B.ev('AX.BIKES[APEX._settings.bike].name');
  const file2 = await B.ev('AX.Assets.bikeFile(APEX._settings.bike)');
  // The stub answers for every bike: wait for his last one.
  try {
    await A.waitFor(
        `[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].some((r) => r.textContent.includes('Bert') && r.textContent.includes('1:41.2') && r.textContent.includes(${
            JSON.stringify(name2)}))`,
        15000);
  } catch (e) { /* below */
  }
  const rb = await rowOf(A, 'Bert');
  ok(rb.includes('1:41.2') && rb.includes('NASS') && rb.includes(name2),
     'A: B\'s row shows his best 1:41.2 with NASS on ' + name2 + ' (' + rb +
         ')');
  ok(/–/.test(await rowOf(A, 'Anna')), 'A: no best of his own: "–"');
  // The best's medal (game.js medalMark, the lobby track and his bike): an
  // empty slot at 1:41.2 (no medal on the Pass), Silver at a Silver time.
  const md = () => A.ev(
      `(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => x.textContent.includes('Bert')), s = r ? r.querySelectorAll('.lb-best .emb-slot') : [], v = s[0] && s[0].querySelector('svg');
    return { n: s.length, cls: v ? v.getAttribute('class') : '', tip: s[0] ? s[0].getAttribute('title') : null, text: r ? r.querySelector('.lb-best').textContent : '' }; })()`);
  let mb = await md();
  ok(mb.n === 1 && mb.cls === '' && !mb.tip,
     'A: B\'s best 1:41.2 on the Pass: an empty medal slot (' +
         JSON.stringify(mb) + ')');
  await A.ev(`(() => { const L = AX.Online.Lobby, id = ${
      JSON.stringify(
          ID.Bert)}, q = L.peers[id], t = AX.Medals.times(q.bike, L.track() || APEX._settings.track).s - 0.1;
    L.peers = Object.assign({}, L.peers, { [id]: Object.assign({}, q, { best: Math.round(t * 1000), wet: false }) }); L.onchange(); })()`);
  await A
      .waitFor(
          '!!document.querySelector("#mMain .lobby-panel .lb-best .emb-slot .emb-intermediate")',
          5000)
      .catch(() => {});
  mb = await md();
  ok(mb.n === 1 && mb.cls === 'emb emb-intermediate' &&
         mb.tip === 'MEDAILLE: SILBER',
     'A: B\'s best at a Silver time on his bike: the Silver emblem before it (' +
         JSON.stringify(mb) + ')');
  await A.ev(RESYNC);

  // B ready (START), A START: B's own bike still on its way and the host's
  // bike not yet his. Progress shows, the start waits, one build each.
  ok(!!file2, 'B: his new bike (' + bk2 + ') is still downloading');
  const hostBike = await A.ev('APEX._settings.bike');
  const hostFile =
      await B.ev('AX.Assets.bikeFile(' + JSON.stringify(hostBike) + ')');
  ok(!!hostFile, 'B has not got the host\'s bike (' + hostBike + ')');
  await B.ev(`(() => { window.__load = []; const el = document.getElementById('loadText');
    new MutationObserver(() => { const t = el.textContent; if (window.__load[window.__load.length - 1] !== t) { window.__load.push(t); if (/VORBEREITET|GETTING READY|Warte|Waiting/.test(t) && !window.__builtAt) window.__builtAt = Date.now(); if (/Warte|Waiting/.test(t)) window.__atWait = { own: AX.Assets.bikeReady(${
      JSON.stringify(bk2)}), host: AX.Assets.bikeReady(${
      JSON.stringify(
          hostBike)}) }; } }).observe(el, { childList: true, characterData: true, subtree: true }); })()`);
  for (let k = 0; k < 7; k++) {
    await B.key('ArrowDown');
  }
  ok(await row(B) === 'start', 'B: ArrowDown past his aids and camera: START');
  await B.key('Enter');
  await A.waitFor(peer('Bert') + ' && ' + peer('Bert') + '.ready', 30000);
  ok((await rowOf(A, 'Bert')).includes('✓'), 'A: B\'s row shows him ready');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await A.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
    await sleep(2500);
    if (want('task-9-host.png')) {
      await A.shot(path.join(shots, 'task-9-host.png'));
    }
    if (want('task-9-guest.png')) {
      await B.shot(path.join(shots, 'task-9-guest.png'));
    }
    // Task 7: host and guest, both tabs, 1280x720 and 1920x1080
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      for (const [p, who] of [[A, 'host'], [B, 'guest']]) {
        for (const t of ['fahren', 'garage']) {
          const name = 'task-7-' + who + '-' + t + '-' + w + '.png';
          if (!want(name)) continue;
          await p.cdp(
              'Emulation.setDeviceMetricsOverride',
              {width: w, height: h, deviceScaleFactor: 1, mobile: false});
          await p.ev(
              'APEX._ms.tab = ' + JSON.stringify(t) +
              '; APEX._ms.row = "start"; APEX._ui.renderMain()');
          await sleep(2500);
          await p.shot(path.join(shots, name));
        }
      }
    }
    for (const p of [A, B]) {
      await p.cdp('Emulation.clearDeviceMetricsOverride', {});
      await p.ev(
          'APEX._ms.tab = "fahren"; APEX._ms.row = "start"; APEX._ui.renderMain()');
    }
  }
  // B, ready, opens EINSTELLUNGEN from the lobby's corner and changes the
  // quality without confirming it: the host's START still builds his world
  // once, in the quality he had confirmed (the unconfirmed one is dropped
  // before the prep's build).
  const bq0 = await B.ev('APEX._settings.quality');
  await B.key('Escape');
  await B.key('ArrowLeft');
  await B.key('ArrowLeft');
  await B.key('Enter');
  await B.key('ArrowRight');
  const bq1 = await B.ev('APEX._settings.quality');
  ok(await B.ev('APEX._ms.scr') === 'settings' && bq1 !== bq0 &&
         await B.ev(peer('Bert') + '.ready'),
     'B: ready, in the settings from the lobby\'s corner, quality ' + bq0 +
         ' > ' + bq1 + ' not confirmed');
  await A.ev(`(() => { const L = AX.Online.Lobby, s0 = L.send; L.send = (m) => { if (m.k === 'start') window.__start = { prep: (L.peers[${
      JSON.stringify(
          ID.Bert)}] || {}).prep, race: m.race, at: Date.now() }; return s0(m); }; })()`);
  // Task 11: B's warm-up (in the prep, or settling during the countdown) is
  // done by the time his loading screen goes, and that is before the green.
  await B.ev(
      `(() => { window.__w0 = APEX._warm; window.__hid = null; const el = document.getElementById('loading');
    new MutationObserver(() => { if (!window.__hid && el.classList.contains('hidden') && APEX.state !== 'menu') window.__hid = { state: APEX.state, warm: APEX._warm !== window.__w0 }; }).observe(el, { attributes: true }); })()`);
  await A.ev('APEX._ms.row = "start"');
  await A.key('Enter');
  await A.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 300000);
  await B.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 300000);
  await B.waitFor('window.__hid', 30000).catch(() => {});
  const hidB = await B.ev('window.__hid');
  const wB = await B.ev('APEX._warm');
  ok(!!hidB && hidB.warm && hidB.state === 'countdown',
     'B: his warm-up done before his loading screen went, during the countdown (' +
         JSON.stringify(hidB) + ', ' + JSON.stringify(wB) + ')');
  ok(await A.ev('APEX.net.startAt') === await B.ev('APEX.net.startAt'),
     'A and B: one shared start');
  const log = await B.ev('window.__load');
  const pct =
      log.map((t) => /(\d+)\s*%/.exec(t)).filter(Boolean).map((m) => +m[1]);
  ok(pct.length >= 2 && pct[pct.length - 1] > pct[0],
     'B: the loading screen counts his downloads up in percent (' +
         pct.join(' ') + ')');
  const atWait = await B.ev('window.__atWait');
  ok(atWait && atWait.own && atWait.host,
     'B: his own bike and the host\'s are in before he says he is ready (' +
         JSON.stringify(atWait) + ')');
  const st = await A.ev('window.__start');
  // B says he is ready once his world is built and warmed up (Task 11). A
  // slow one (headless SwiftShader takes some 20 s to warm up) is taken along
  // by the host's 25 s cap and settles during the countdown: the start still
  // waited for his download and build.
  const builtAt = await B.ev('window.__builtAt');
  ok(st && (st.prep === st.race || (builtAt && builtAt < st.at)),
     'A: the start went out once B had the world built (' + JSON.stringify(st) +
         ', B built at ' + builtAt + ')');
  ok(await builds(A) === a0 + 1 && await builds(B) === b0 + 1,
     'the host\'s START: one build each (' + (await builds(A) - a0) + ', ' +
         (await builds(B) - b0) + ')');
  const bq2 = await B.ev('({ s: APEX._settings.quality, w: APEX.quality })');
  ok(bq2.s === bq0 && bq2.w === bq0,
     'B: his world in the confirmed quality ' + bq0 +
         ', the unconfirmed one dropped (' + JSON.stringify(bq2) + ')');
  const reqs =
      B.requests().filter((u) => u.includes(file2) || u.includes(hostFile));
  ok(reqs.length === 2,
     'B fetched each of the two bike files once (' + reqs.length + ')');

  // Task 7: watching chosen before the start. Both back in the lobby from that
  // race; B ZUSCHAUEN: the host reads "schaut zu", B's big button ZUSEHEN
  // locked; the host's START races without B, B is taken in as a spectator.
  await A.waitFor('APEX.state === "race"', 300000);
  await B.waitFor('APEX.state === "race"', 300000);
  // Ranks: the race's results (each page) carry the same emblems before the
  // names: Anna's; Bert's server name is another, so an empty slot, the
  // names' text as it was. The forger's presence (as A had it) put into the
  // race, racing: an empty slot at Cora. Bert's name back on the server (two
  // minutes on, the next ask): his emblem in the results too, still none at
  // Cora.
  // resultsOf(p): the results on page p, per row its name, whether it has an
  // emblem slot, the emblem's class and the slot's tooltip.
  const resultsOf = (p) => p.ev(
      `(() => { APEX._ui.showResults(); return [...document.querySelectorAll('#resTable tr')].map((tr) => { const c = tr.children[1], s = c && c.querySelector('.emb-slot'), g = s && s.querySelector('svg');
    return { name: c ? c.textContent : '', slot: !!s, emb: g ? g.getAttribute('class') : '', title: s ? s.getAttribute('title') || '' : '' }; }); })()`);
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const n0 = await p.ev('window.__asks.length');
    await p.ev(`(() => { const L = AX.Online.Lobby, f = ${
        FORGED ||
        'null'}; if (!f) return; APEX.net.names[f.id] = f.name; L.peers = Object.assign({}, L.peers, { [f.id]: Object.assign({}, f, { st: 'race', race: APEX.net.race }) }); L.onchange(); })()`);
    await p
        .waitFor(
            'window.__asks.length > ' + n0 + ' && !APEX._lobbyAsk.busy', 5000)
        .catch(() => {});
    const rr = await resultsOf(p);
    const an = rr.find((x) => x.name === 'Anna');
    const be = rr.find((x) => x.name === 'Bert');
    const co = rr.find((x) => x.name === 'Cora');
    ok(rr.length === 3 && !!an && an.slot && an.emb === 'emb emb-expert' &&
           an.title === 'RANG: EXPERT' && !!be && be.slot && !be.emb &&
           !be.title && !!co && co.slot && !co.emb && !co.title,
       who +
           ': the race\'s results - Anna\'s emblem before her name, empty slots at Bert\'s (renamed) and at the forger\'s Cora (' +
           JSON.stringify(rr) + ')');
  }
  for (const p of [A, B]) {
    const n0 = await p.ev('window.__asks.length');
    await p.ev('window.__srv[' + JSON.stringify(ID.Bert) + '].name = "Bert"');
    await later(p, 1);
    await p
        .waitFor(
            'window.__asks.length > ' + n0 + ' && !APEX._lobbyAsk.busy', 5000)
        .catch(() => {});
  }
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const rr = await resultsOf(p);
    const at = (n) => rr.find((x) => x.name === n) || {};
    ok(rr.length === 3 && at('Anna').emb === 'emb emb-expert' &&
           at('Bert').emb === 'emb emb-expert' &&
           at('Bert').title === 'RANG: EXPERT' && at('Cora').slot &&
           !at('Cora').emb,
       who +
           ': Bert\'s name back on the server - his emblem in the results too, still none at Cora (' +
           JSON.stringify(rr) + ')');
    // Riders who finished and then left: a time in, the presence gone (then a
    // sync, as js/net.js has one), the results drawn again. Each one's row
    // stays under the name and the proof captured at the start (G.net.names,
    // G.net.pfs). On A, Bert (genuine) keeps his emblem; on both, the
    // forger's Cora (his proof captured as it would have been at the start)
    // keeps none.
    const leaves = async (id, t, pf) => {
      const n0 = await p.ev('window.__asks.length');
      await p.ev(`(() => { const L = AX.Online.Lobby, id = ${
          JSON.stringify(id)}; APEX.net.fins[id] = ${t}; ${
          pf ? 'APEX.net.pfs[id] = (L.peers[id] || {}).pf;' : ''}
        const P = Object.assign({}, L.peers); delete P[id]; L.peers = P; L.onchange(); })()`);
      await p
          .waitFor(
              'window.__asks.length > ' + n0 + ' && !APEX._lobbyAsk.busy', 5000)
          .catch(() => {});
      return resultsOf(p);
    };
    if (p === A) {
      const rl = await leaves(ID.Bert, 61.2, false);
      const be = rl.find((x) => x.name === 'Bert') || {};
      ok(!(await A.ev(peer('Bert'))) && be.slot &&
             be.emb === 'emb emb-expert' && be.title === 'RANG: EXPERT',
         'A: Bert finished and left (his presence gone) - his row keeps his emblem, from the name and proof captured at the start (' +
             JSON.stringify(rl) + ')');
    }
    const rfo = await leaves(ID.Cora, 59.9, true);
    const cg = rfo.find((x) => x.name === 'Cora') || {};
    ok(!(await p.ev(peer('Cora'))) && cg.slot && !cg.emb && !cg.title,
       who +
           ': the forger\'s Cora finished and left - his row keeps no emblem (' +
           JSON.stringify(rfo) + ')');
    await p.ev(
        '(() => { const n = APEX.net; for (const id of ' +
        JSON.stringify([ID.Cora, ID.Bert]) +
        ') delete n.fins[id]; delete n.pfs[' + JSON.stringify(ID.Cora) +
        ']; delete n.names[' + JSON.stringify(ID.Cora) + ']; })()');
    await p.ev(RESYNC);
  }
  await A.ev('APEX._ui.backToLobby()');
  await B.ev('APEX._ui.backToLobby()');
  await inLobby(A, 'A');
  await inLobby(B, 'B');
  await A.waitFor(
      peer('Bert') + ' && ' + peer('Bert') + '.st === "lobby"', 20000);
  ok(await row(B) === 'start' && !(await startOf(B)).locked,
     'B back in the lobby, on BEREIT');
  await B.key('ArrowUp');
  ok(await row(B) === 'watch', 'B: ArrowUp: the watching row');
  ok(await B.ev(
         'document.querySelector("#mMain [data-row=watch]").textContent') ===
         'ZUSCHAUEN',
     'B: the row reads ZUSCHAUEN');
  await B.key('Enter');
  try {
    await A.waitFor(
        `(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === 'Bert'); return r && r.querySelector('.lb-state').textContent === 'schaut zu'; })()`,
        10000);
  } catch (e) { /* below */
  }
  ok((await plOf(A, 'Bert')).state === 'schaut zu',
     'A: B\'s row reads "schaut zu" (' + JSON.stringify(await plOf(A, 'Bert')) +
         ')');
  ok(await B.ev(
         'document.querySelector("#mMain [data-row=watch]").textContent') ===
         'DOCH MITFAHREN',
     'B: his row now reads DOCH MITFAHREN');
  let sb = await startOf(B);
  ok(sb.text === 'ZUSEHEN' && sb.locked,
     'B: his big button ZUSEHEN, locked (' + JSON.stringify(sb) + ')');
  await B.key('ArrowDown');
  await B.key('Enter');
  await sleep(500);
  sb = await startOf(B);
  ok(await row(B) === 'start' && sb.text === 'ZUSEHEN' &&
         await B.ev('AX.Online.Lobby.meta.watch') === true &&
         !(await B.ev('AX.Online.Lobby.meta.ready')),
     'B: Enter on the locked ZUSEHEN does nothing (still watching, not ready)');
  await B.key('KeyQ');
  const s2 = await strip(B);
  await B.key('KeyE');
  ok(!!s2 && s2.dots.some((c) => /\bwatch\b/.test(c)),
     'B: his dot in the strip: watching (' + JSON.stringify(s2) + ')');
  const sa = await startOf(A);
  ok(sa.text === 'START' && !sa.locked,
     'A: his START (' + JSON.stringify(sa) + ')');
  await A.ev(
      `(() => { const L = AX.Online.Lobby, s0 = L.send; window.__start2 = null; L.send = (m) => { if (m.k === 'start') window.__start2 = { race: m.race, riders: m.riders }; return s0(m); }; })()`);
  await A.ev('APEX._ms.row = "start"');
  await A.key('Enter');
  try {
    await A.waitFor(
        '(APEX.state === "countdown" || APEX.state === "race") && APEX.net && APEX.net.race === 2',
        300000);
  } catch (e) {
    throw new Error(
        'A did not start race 2: ' +
        await A.ev(
            'JSON.stringify({ state: APEX.state, note: APEX._ms.lobbyNote, race: APEX.net && APEX.net.race })'));
  }
  const st2 = await A.ev('window.__start2');
  ok(st2 && JSON.stringify(st2.riders) === JSON.stringify([ID.Anna]),
     'A: START with B watching: the grid is A alone (' + JSON.stringify(st2) +
         ')');
  try {
    await B.waitFor(
        '(APEX.state === "countdown" || APEX.state === "race") && APEX.spectate === true && APEX.net && APEX.net.race === 2',
        300000);
  } catch (e) { /* below */
  }
  ok(await B.ev('APEX.spectate === true && APEX.net && APEX.net.race === 2'),
     'B: taken in as a spectator (' +
         await B.ev(
             'JSON.stringify({ state: APEX.state, spectate: APEX.spectate, race: APEX.net && APEX.net.race })') +
         ')');
  ok(!(await A.ev('APEX._netOrder().map((r) => r.id).join()'))
          .includes(ID.Bert),
     'A: B is not in the race\'s order');
  ok([A, B].every((p) => !leaks(p.requests().join('\n'))),
     'A and B: no secret and no hash of one in any of their ' +
         (A.requests().length + B.requests().length) + ' addresses');
  const errs = [A, B]
                   .flatMap((p) => p.errors())
                   .concat(fErrs)
                   .filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0,
     'no console error, /api aside (A, B and F: ' +
         errs.slice(0, 3).join(' | ') + ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (A) await A.close();
  if (B) await B.close();
  if (F) await F.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
