/* APEX: the lobby is the main screen (Phase 1 design E). Two browsers in one lobby (tools/lobbyserve.py, no Supabase): A first, the host;
   B the guest. The main screen in lobby mode (FAHREN) has the track card and a lobby panel with the code and a row per player (bike,
   best time, ready). The guest's track, weather and laps are the host's (shown locked, skipped by Up/Down): from START ArrowUp lands on
   his watching row and goes no further; his bike is on GARAGE.
   A guest's new bike shows in the host's list; the host's new track and weather show in the guest's cards and build nothing; the host's
   START waits for everyone to be ready; a player's server best (his own, on the lobby track with his bike) shows in the list, with NASS
   when it was wet. B's net is slow and his background bikes held: his own new bike is still downloading when the host presses START,
   and the host's bike is one he has not got - his loading screen counts both in percent, the start waits for him, one build each.
   Task 7 (the lobby in the one menu): each player's row shows his input device (the presence's dev: keys, xbox after a pad press), an
   empty rank slot, his bike and the GASTGEBER mark; the guest's GARAGE shows the strip (the code, a dot per player: the host ready),
   a click on it goes to FAHREN; after the first race both are back in the lobby, the guest chooses ZUSCHAUEN before the start: the host
   reads "schaut zu", the guest's big button ZUSEHEN locked (Enter does nothing), the host's START starts a race without him and he is
   taken in as a spectator.
   Ranks (Design G, step 5): a player's rank slot shows his emblem, the server's rank for his public id (GET /api/ranks, never the
   presence), only while the server's name for that id is the name he goes by in the lobby. The players have real ids (UUIDs) here.
   lobbyserve answers /api/ranks 503: the lobby asked (ids only, no secret), the slots stay empty, no error. A stand-in for
   AX.Online.ranks then answers EXPERT: both rows show it (no text, the rank's name as the tooltip, the names in line); a burst of
   presence syncs asks once; at 900 px the rank column stays folded; garbage in the list (an id that is no UUID, one in capitals, more
   than 8 riders): the first 8 UUIDs in one ask, no emblem where the server knows nobody; a server name that is not the lobby's (a rename
   on another device): no emblem in that row, in the list and in the race's results.
   Writes shots/task-9-host.png, task-9-guest.png, task-7-{host,guest}-{fahren,garage}-{1280,1920}.png and
   ranks-lobby-{host,guest}-1280.png when run with SHOTS=dir (SHOTS_ONLY=regex: only the names it matches).
   node tools/ui/lobby_main.check.mjs */
import fs from 'fs';
import path from 'path';
import { startServer, openGame, sleep } from './lib.mjs';

let bad = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
const shots = process.env.SHOTS, only = process.env.SHOTS_ONLY ? new RegExp(process.env.SHOTS_ONLY) : null;
const want = (name) => shots && !(only && !only.test(name));
const row = (p) => p.ev('APEX._ms.row');      // (a row key: AX.MenuNav.rows)
// keys on a row: the row set and the keys pressed in one go (a lobby update in between would draw the screen and put a guest's locked row back to START)
const keysAt = (p, r, codes) => p.ev(`(() => { APEX._ms.row = ${JSON.stringify(r)}; for (const code of ${JSON.stringify(codes)}) for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true, cancelable: true })); })()`);
const builds = (p) => p.ev('APEX._builds');
// the players: ids as the server makes them (UUIDs - the lobby asks the server's ranks for those only), a secret, a name
const ID = { Anna: 'a0a0a0a0-0000-4000-8000-00000000a0a0', Bert: 'b0b0b0b0-0000-4000-8000-00000000b0b0' }, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const me = (n) => ({ apex_online_v1: { id: ID[n], secret: 'secret-' + n, name: n } });
const peer = (n) => 'AX.Online.Lobby.peers[' + JSON.stringify(ID[n]) + ']';      // (his presence entry, as an expression in the page)
const NOT_READY = 'Noch nicht alle bereit.';

async function inLobby(p, who) {
  try { await p.waitFor('window.AX && AX.Online.Lobby.status === "in" && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")', 300000); }
  catch (e) { throw new Error(who + ' not in the lobby: ' + await p.ev('JSON.stringify({ lobby: window.AX && AX.Online.Lobby.status, state: window.APEX && APEX.state, world: !!(window.APEX && APEX.world), scr: window.APEX && APEX._ms.scr, msg: window.APEX && APEX._ms.lobbyMsg })').catch(() => '?')); }
}
// a player's row in a page's list: its parts (Task 7)
const plOf = (p, name) => p.ev(`(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === ${JSON.stringify(name)}); if (!r) return null;
  const q = (s) => r.querySelector(s); return { dev: q('.lb-dev') ? q('.lb-dev').dataset.dev : null, rank: q('.lb-rank') ? q('.lb-rank').textContent : null, bike: q('.lb-bike') ? q('.lb-bike').textContent : null,
    state: q('.lb-state') ? q('.lb-state').textContent : null, host: !!q('.lb-host'), best: q('.lb-best') ? q('.lb-best').textContent : null }; })()`);
const strip = (p) => p.ev(`(() => { const s = document.querySelector('#mMain .lb-strip'); return s ? { text: s.textContent, dots: [...s.querySelectorAll('.lb-dot')].map((d) => d.className) } : null; })()`);
const startOf = (p) => p.ev('(() => { const s = document.querySelector("#mMain .act-start"); return { text: s.textContent, locked: s.classList.contains("locked") }; })()');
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
    panel: !!document.querySelector('#mMain .lobby-panel'), rows: document.querySelectorAll('#mMain .lobby-panel .lb-pl').length, code: (document.querySelector('#mMain .lobby-panel') || {}).textContent || '' })`);
  ok(look.scr === 'lobby' && look.main && look.tracks && look.panel, 'A: the main screen with the track card and the lobby panel');
  ok(look.rows === 2 && look.code.includes('TESTA'), 'A: the panel shows the code and 2 player rows (' + look.rows + ')');
  ok((await A.ev('document.getElementById("mFoot").textContent')).includes('Esc'), 'A: the lobby footer comes from the hint rows (Esc in it)');

  // Task 7: the host's row as the guest sees it - his device, an empty rank slot, his bike, the GASTGEBER mark
  const hostBikeName = await A.ev('AX.BIKES[APEX._settings.bike].name');
  let ha = await plOf(B, 'Anna');
  ok(!!ha && ha.dev === 'keys' && ha.rank === '' && ha.bike === hostBikeName && ha.host, 'B: the host\'s row - device keys, rank slot empty, bike ' + hostBikeName + ', GASTGEBER (' + JSON.stringify(ha) + ')');
  const hb = await plOf(A, 'Bert');
  ok(!!hb && hb.dev === 'keys' && !hb.host && hb.state === 'wartet', 'A: the guest\'s row - device keys, no host mark, "wartet" (' + JSON.stringify(hb) + ')');
  // a pad in the host's hands (the right stick: turns the garage camera, nothing else): the guest sees xbox, one presence update
  await A.ev(`(() => { const L = AX.Online.Lobby, u0 = L.update; window.__devUps = 0; L.update = (p) => { if (p && 'dev' in p) window.__devUps++; return u0(p); }; })()`);
  await A.pad({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', axes: [0, 0, 0.9, 0] });
  try { await B.waitFor(`(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === 'Anna'); return r && r.querySelector('.lb-dev').dataset.dev === 'xbox'; })()`, 15000); } catch (e) { /* below */ }
  await sleep(1500);      // (the pad still held: more frames read it)
  ha = await plOf(B, 'Anna');
  ok(ha && ha.dev === 'xbox' && await A.ev('AX.Online.Lobby.meta.dev') === 'xbox', 'B: after a pad press on the host\'s page his row shows xbox (' + JSON.stringify(ha) + ')');
  ok(await A.ev('window.__devUps') === 1, 'A: one presence update for the change (' + await A.ev('window.__devUps') + ')');
  await A.pad(null);
  const secret = await A.ev('JSON.stringify(AX.Online.Lobby.meta)');
  ok(!/secret|#me=/.test(secret), 'A: the presence carries no secret (' + secret + ')');

  // Ranks (Design G): the rank slot holds a player's emblem - the server's rank for his public id, shown while the server's name for
  // that id is the name he goes by here. lobbyserve answers /api/ranks 503: each page asked once for both (ids, no secret), the slots
  // stay empty (no error: checked at the end)
  const lobbyAsks = (p) => p.requests().filter((u) => u.includes('/api/ranks?') && u.includes(ID.Anna) && u.includes(ID.Bert));
  for (const p of [A, B]) { for (let k = 0; k < 60 && !lobbyAsks(p).length; k++) await sleep(250); await p.waitFor('!APEX._lobbyAsk || !APEX._lobbyAsk.busy', 15000).catch(() => {}); }      // (its 503 back)
  const asked = [A, B].flatMap((p) => p.requests().filter((u) => u.includes('/api/ranks')));
  ok(lobbyAsks(A).length === 1 && lobbyAsks(B).length === 1, 'A and B: the lobby asked /api/ranks once for both riders (' + lobbyAsks(A).length + ', ' + lobbyAsks(B).length + ')');
  ok(asked.length > 0 && asked.every((u) => (new URL(u).searchParams.get('ids') || '').split(',').every((id) => UUID.test(id)) && !/secret/.test(u)), 'every /api/ranks ask: public ids only, no secret (' + asked.map((u) => u.replace(/^.*\/api\//, '')).join(' ') + ')');
  // a page's list: per row the name, the rank slot's emblem (the svg's class), text and tooltip, the svg's box in the slot, the name's left edge
  const embs = (p) => p.ev(`[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].map((r) => { const s = r.querySelector('.lb-rank'), g = s.querySelector('svg'), sb = s.getBoundingClientRect(), b = g && g.getBoundingClientRect();
    return { name: r.querySelector('.lb-name').textContent, emb: g ? g.getAttribute('class') : '', text: s.textContent, title: s.getAttribute('title') || '', w: b ? Math.round(b.width) : 0, sw: Math.round(sb.width),
      inside: !b || (b.left >= sb.left - 0.5 && b.right <= sb.right + 0.5 && b.top >= sb.top - 0.5 && b.bottom <= sb.bottom + 0.5), nameX: Math.round(r.querySelector('.lb-name').getBoundingClientRect().left) }; })`);
  for (const [p, who] of [[A, 'A'], [B, 'B']]) { const r = await embs(p); ok(r.length === 2 && r.every((x) => !x.emb && x.text === '' && !x.title), who + ': /api/ranks at 503 - both rank slots empty, no tooltip (' + JSON.stringify(r) + ')'); }
  // a stand-in for the server: each id with the name he goes by and EXPERT. Two minutes on (the last ask's clock put back), a burst of
  // presence syncs: one ask on each page, for both ids, and none after it
  const stub = (p) => p.ev(`(() => { window.__names = ${JSON.stringify({ [ID.Anna]: 'Anna', [ID.Bert]: 'Bert' })}; window.__ranks = [];
    AX.Online.ranks = async (ids) => { window.__ranks.push(ids.slice()); const players = {}; for (const id of ids) if (window.__names[id]) players[id] = { name: window.__names[id], badge: 'expert', tiers: {}, bests: {} }; return { players }; }; })()`);
  const later = (p, n) => p.ev('if (APEX._lobbyAsk) APEX._lobbyAsk.t -= 121000; for (let i = 0; i < ' + n + '; i++) AX.Online.Lobby.onchange()');
  const embsIn = (p, n) => p.waitFor('document.querySelectorAll("#mMain .lobby-panel .lb-rank svg").length === ' + n, 5000).catch(() => {});
  for (const p of [A, B]) { await stub(p); await later(p, 25); }
  for (const p of [A, B]) { await embsIn(p, 2); await p.ev('for (let i = 0; i < 25; i++) AX.Online.Lobby.onchange()'); }
  const both = [ID.Anna, ID.Bert].sort().join(), calls = await Promise.all([A, B].map((p) => p.ev('window.__ranks')));
  ok(calls.every((c) => c.length === 1 && c[0].slice().sort().join() === both), 'A and B: 50 presence syncs, one ask each, for both ids (' + JSON.stringify(calls) + ')');
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const r = await embs(p);
    ok(r.length === 2 && r.every((x) => x.emb === 'emb emb-expert' && x.text === '' && x.title === 'EXPERT' && x.w > 0 && x.inside) && new Set(r.map((x) => x.nameX)).size === 1,
      who + ': both rows show the EXPERT emblem in the rank slot - no text, its name as the tooltip, the names in line (' + JSON.stringify(r) + ')');
  }
  ha = await plOf(B, 'Anna');
  ok(ha && ha.rank === '' && ha.host && ha.bike === hostBikeName, 'B: the host\'s row reads as before (' + JSON.stringify(ha) + ')');
  if (shots) { fs.mkdirSync(shots, { recursive: true }); for (const [p, who] of [[A, 'host'], [B, 'guest']]) { const name = 'ranks-lobby-' + who + '-1280.png'; if (want(name)) { await p.ev('APEX._ms.row = "start"; APEX._ui.renderMain()'); await sleep(1500); await p.shot(path.join(shots, name)); } } }
  // a narrow window (900 px): the rank column stays folded - no emblem drawn, the names in line
  await A.cdp('Emulation.setDeviceMetricsOverride', { width: 900, height: 600, deviceScaleFactor: 1, mobile: false }); await sleep(200); await A.ev('APEX._ui.renderMain()');
  const nr = await embs(A);
  ok(nr.length === 2 && nr.every((x) => x.sw === 0 && x.w === 0) && new Set(nr.map((x) => x.nameX)).size === 1, 'A at 900x600: the rank column folded, no emblem drawn (' + JSON.stringify(nr) + ')');
  await A.cdp('Emulation.clearDeviceMetricsOverride', {}); await sleep(200); await A.ev('APEX._ui.renderMain()');
  // garbage in A's list: an id that is no UUID (a test-<name> stand-in), one in capitals and 9 more riders - one ask for the first 8
  // UUIDs, no emblem where the server knows nobody; then the list as the presence has it: one more ask, for the two
  await A.ev(`(() => { const L = AX.Online.Lobby, P = Object.assign({}, L.peers), add = (id, k) => { P[id] = { id, name: 'X' + k, bike: 'corsa', joined: 9e15 + k, st: 'lobby', ready: false, race: 0, best: null, wet: false, dev: 'keys' }; };
    add('test-Zed', 0); add('C0C0C0C0-0000-4000-8000-00000000C0C0', 1); for (let k = 0; k < 9; k++) add('c0c0c0c0-0000-4000-8000-00000000000' + k, 2 + k);
    L.peers = P; for (let i = 0; i < 10; i++) L.onchange(); })()`);
  await A.waitFor('window.__ranks.length === 2 && !APEX._lobbyAsk.busy', 5000).catch(() => {});
  const g8 = (await A.ev('window.__ranks')).slice(1), gr = await embs(A);
  ok(g8.length === 1 && g8[0].length === 8 && g8[0].every((id) => UUID.test(id)) && g8[0][0] === ID.Anna && g8[0][1] === ID.Bert, 'A: 13 in the list - one ask, the first 8 UUIDs, no test-<name>, no capitals (' + JSON.stringify(g8) + ')');
  ok(gr.length === 13 && gr.filter((x) => x.emb).map((x) => x.name).join() === 'Anna,Bert', 'A: an emblem at Anna and Bert only (' + gr.filter((x) => x.emb).map((x) => x.name).join() + ' of ' + gr.length + ')');
  await A.ev(`(() => { const L = AX.Online.Lobby, st = L.ch.presenceState(), P = {}; for (const k in st) { const m = st[k][st[k].length - 1]; if (m && m.id) P[m.id] = m; }
    P[L.meta.id] = Object.assign({}, P[L.meta.id], L.meta); L.peers = P; for (let i = 0; i < 10; i++) L.onchange(); })()`);      // (as js/net.js does on a presence sync)
  await A.waitFor('window.__ranks.length === 3 && !APEX._lobbyAsk.busy', 5000).catch(() => {});
  const g2 = (await A.ev('window.__ranks')).slice(2);
  ok(g2.length === 1 && g2[0].slice().sort().join() === both && (await embs(A)).length === 2, 'A: the two riders again - one more ask, for both (' + JSON.stringify(g2) + ')');
  // B renamed on another device: the server's name for his id is Bertie, the lobby's Bert. Two minutes on, the next ask: no emblem in
  // his row (on both pages), Anna's stays
  for (const p of [A, B]) { await p.ev('window.__names[' + JSON.stringify(ID.Bert) + '] = "Bertie"'); await later(p, 1); }
  for (const p of [A, B]) await embsIn(p, 1);
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const r = await embs(p), an = r.find((x) => x.name === 'Anna'), be = r.find((x) => x.name === 'Bert');
    ok(r.length === 2 && !!an && an.emb === 'emb emb-expert' && !!be && !be.emb && !be.title && be.text === '', who + ': Bert\'s server name is another - no emblem in his row, Anna\'s stays (' + JSON.stringify(r) + ')');
  }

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
  await B.key('KeyQ');      // (GARAGE)
  // Task 7: the strip on GARAGE - the code, a dot per player, the host's ready; a click on it: FAHREN
  const s1 = await strip(B);
  ok(!!s1 && s1.text.includes('TESTA') && s1.dots.length === 2 && s1.dots.filter((c) => /\bready\b/.test(c)).length === 1 && s1.dots.filter((c) => /\bwait\b/.test(c)).length === 1, 'B: GARAGE shows the strip with the code and 2 dots, the host ready, he waits (' + JSON.stringify(s1) + ')');
  await B.ev('document.querySelector("#mMain .lb-strip").click()');
  ok(await B.ev('APEX._ms.tab') === 'fahren' && !(await strip(B)), 'B: a click on the strip: FAHREN (' + await B.ev('APEX._ms.tab') + ')');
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
  ok(!(await A.ev(peer('Bert') + '.ready')), '... and Enter on the locked track row did not set him ready');
  await B.ev('document.querySelector("#mMain .mm-tracks .mm-chev[data-step=\\"1\\"]").click()'); await sleep(200);
  ok(await B.ev('APEX._settings.track') === tr0, 'B: a click on the track chevron changes nothing');

  // the host picks track and weather: the guest's cards follow, nothing is built
  await A.ev('APEX._ms.row = "track"'); await A.key('ArrowRight'); await A.key('ArrowRight');
  await A.ev('APEX._ms.row = "weather"'); await A.key('ArrowRight');
  const tr = await A.ev('APEX._settings.track'), sk = await A.ev('APEX._settings.sky');
  ok(tr !== tr0 && sk !== sk0, 'A: the host picked ' + tr + ' and ' + sk);
  // (30 s: a slow guest's page may be busy a few seconds drawing the cards of a bike that just came in)
  try { await B.waitFor(`APEX._settings.track === ${JSON.stringify(tr)} && APEX._settings.sky === ${JSON.stringify(sk)} && (document.querySelector('#mMain .tk-card') || {}).dataset.track === ${JSON.stringify(tr)}`, 30000); }
  catch (e) { throw new Error('B did not follow the host: ' + await B.ev('JSON.stringify({ track: APEX._settings.track, sky: APEX._settings.sky, meta: AX.Online.Lobby.meta.track, host: ' + peer('Anna') + ' && ' + peer('Anna') + '.track, hsky: ' + peer('Anna') + ' && ' + peer('Anna') + '.sky })')); }
  ok(await B.ev('document.querySelector("#mMain .mm-weather span.on").dataset.sky') === sk, 'B: his card shows the host\'s track and weather');
  try { await B.waitFor(`(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === 'Anna'); return r && r.querySelector('.lb-dev').dataset.dev === 'keys'; })()`, 15000); } catch (e) { /* below */ }
  ok((await plOf(B, 'Anna')).dev === 'keys', 'B: the host back on his keys: his row shows keys again');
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
    new MutationObserver(() => { const t = el.textContent; if (window.__load[window.__load.length - 1] !== t) { window.__load.push(t); if (/VORBEREITET|GETTING READY|Warte|Waiting/.test(t) && !window.__builtAt) window.__builtAt = Date.now(); if (/Warte|Waiting/.test(t)) window.__atWait = { own: AX.Assets.bikeReady(${JSON.stringify(bk2)}), host: AX.Assets.bikeReady(${JSON.stringify(hostBike)}) }; } }).observe(el, { childList: true, characterData: true, subtree: true }); })()`);
  for (let k = 0; k < 7; k++) await B.key('ArrowDown');
  ok(await row(B) === 'start', 'B: ArrowDown past his aids and camera: START');
  await B.key('Enter');
  await A.waitFor(peer('Bert') + ' && ' + peer('Bert') + '.ready', 30000);
  ok((await rowOf(A, 'Bert')).includes('✓'), 'A: B\'s row shows him ready');
  if (shots) {
    fs.mkdirSync(shots, { recursive: true }); await A.ev('APEX._ms.row = "start"; APEX._ui.renderMain()'); await sleep(2500);
    if (want('task-9-host.png')) await A.shot(path.join(shots, 'task-9-host.png')); if (want('task-9-guest.png')) await B.shot(path.join(shots, 'task-9-guest.png'));
    // Task 7: host and guest, both tabs, 1280x720 and 1920x1080
    for (const [w, h] of [[1280, 720], [1920, 1080]]) for (const [p, who] of [[A, 'host'], [B, 'guest']]) for (const t of ['fahren', 'garage']) {
      const name = 'task-7-' + who + '-' + t + '-' + w + '.png'; if (!want(name)) continue;
      await p.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await p.ev('APEX._ms.tab = ' + JSON.stringify(t) + '; APEX._ms.row = "start"; APEX._ui.renderMain()'); await sleep(2500); await p.shot(path.join(shots, name));
    }
    for (const p of [A, B]) { await p.cdp('Emulation.clearDeviceMetricsOverride', {}); await p.ev('APEX._ms.tab = "fahren"; APEX._ms.row = "start"; APEX._ui.renderMain()'); }
  }
  // B, ready, opens EINSTELLUNGEN from the lobby's corner and changes the quality without confirming it: the host's START still builds
  // his world once, in the quality he had confirmed (final re-review: the unconfirmed one is dropped before the prep's build)
  const bq0 = await B.ev('APEX._settings.quality');
  await B.key('Escape'); await B.key('ArrowLeft'); await B.key('ArrowLeft'); await B.key('Enter');
  await B.key('ArrowRight');
  const bq1 = await B.ev('APEX._settings.quality');
  ok(await B.ev('APEX._ms.scr') === 'settings' && bq1 !== bq0 && await B.ev(peer('Bert') + '.ready'), 'B: ready, in the settings from the lobby\'s corner, quality ' + bq0 + ' > ' + bq1 + ' not confirmed');
  await A.ev(`(() => { const L = AX.Online.Lobby, s0 = L.send; L.send = (m) => { if (m.k === 'start') window.__start = { prep: (L.peers[${JSON.stringify(ID.Bert)}] || {}).prep, race: m.race, at: Date.now() }; return s0(m); }; })()`);
  // Task 11: B's warm-up (in the prep, or settling during the countdown) is done by the time his loading screen goes, and that is before the green
  await B.ev(`(() => { window.__w0 = APEX._warm; window.__hid = null; const el = document.getElementById('loading');
    new MutationObserver(() => { if (!window.__hid && el.classList.contains('hidden') && APEX.state !== 'menu') window.__hid = { state: APEX.state, warm: APEX._warm !== window.__w0 }; }).observe(el, { attributes: true }); })()`);
  await A.ev('APEX._ms.row = "start"'); await A.key('Enter');
  await A.waitFor('APEX.state === "countdown" || APEX.state === "race"', 300000); await B.waitFor('APEX.state === "countdown" || APEX.state === "race"', 300000);
  await B.waitFor('window.__hid', 30000).catch(() => {});
  const hidB = await B.ev('window.__hid'), wB = await B.ev('APEX._warm');
  ok(!!hidB && hidB.warm && hidB.state === 'countdown', 'B: his warm-up done before his loading screen went, during the countdown (' + JSON.stringify(hidB) + ', ' + JSON.stringify(wB) + ')');
  ok(await A.ev('APEX.net.startAt') === await B.ev('APEX.net.startAt'), 'A and B: one shared start');
  const log = await B.ev('window.__load'), pct = log.map((t) => /(\d+)\s*%/.exec(t)).filter(Boolean).map((m) => +m[1]);
  ok(pct.length >= 2 && pct[pct.length - 1] > pct[0], 'B: the loading screen counts his downloads up in percent (' + pct.join(' ') + ')');
  const atWait = await B.ev('window.__atWait');
  ok(atWait && atWait.own && atWait.host, 'B: his own bike and the host\'s are in before he says he is ready (' + JSON.stringify(atWait) + ')');
  const st = await A.ev('window.__start');
  // (B says he is ready once his world is built and warmed up, Task 11; a slow one - headless SwiftShader takes some 20 s to warm up -
  // is taken along by the host's 25 s cap and settles during the countdown: the start still waited for his download and build)
  const builtAt = await B.ev('window.__builtAt');
  ok(st && (st.prep === st.race || (builtAt && builtAt < st.at)), 'A: the start went out once B had the world built (' + JSON.stringify(st) + ', B built at ' + builtAt + ')');
  ok(await builds(A) === a0 + 1 && await builds(B) === b0 + 1, 'the host\'s START: one build each (' + (await builds(A) - a0) + ', ' + (await builds(B) - b0) + ')');
  const bq2 = await B.ev('({ s: APEX._settings.quality, w: APEX.quality })');
  ok(bq2.s === bq0 && bq2.w === bq0, 'B: his world in the confirmed quality ' + bq0 + ', the unconfirmed one dropped (' + JSON.stringify(bq2) + ')');
  const reqs = B.requests().filter((u) => u.includes(file2) || u.includes(hostFile));
  ok(reqs.length === 2, 'B fetched each of the two bike files once (' + reqs.length + ')');

  // Task 7: watching chosen before the start. Both back in the lobby from that race; B ZUSCHAUEN: the host reads "schaut zu", B's big
  // button ZUSEHEN locked; the host's START races without B, B is taken in as a spectator
  await A.waitFor('APEX.state === "race"', 300000); await B.waitFor('APEX.state === "race"', 300000);
  // Ranks: the race's results (each page) carry the same emblems before the names - Anna's; Bert's server name is another: an empty
  // slot, the names' text as it was
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const rr = await p.ev(`(() => { APEX._ui.showResults(); return [...document.querySelectorAll('#resTable tr')].map((tr) => { const c = tr.children[1], s = c && c.querySelector('.emb-slot'), g = s && s.querySelector('svg');
      return { name: c ? c.textContent : '', slot: !!s, emb: g ? g.getAttribute('class') : '', title: s ? s.getAttribute('title') || '' : '' }; }); })()`);
    const an = rr.find((x) => x.name === 'Anna'), be = rr.find((x) => x.name === 'Bert');
    ok(rr.length === 2 && !!an && an.slot && an.emb === 'emb emb-expert' && an.title === 'EXPERT' && !!be && be.slot && !be.emb && !be.title, who + ': the race\'s results - Anna\'s emblem before her name, an empty slot at Bert\'s (' + JSON.stringify(rr) + ')');
  }
  await A.ev('APEX._ui.backToLobby()'); await B.ev('APEX._ui.backToLobby()');
  await inLobby(A, 'A'); await inLobby(B, 'B');
  await A.waitFor(peer('Bert') + ' && ' + peer('Bert') + '.st === "lobby"', 20000);
  ok(await row(B) === 'start' && !(await startOf(B)).locked, 'B back in the lobby, on BEREIT');
  await B.key('ArrowUp'); ok(await row(B) === 'watch', 'B: ArrowUp: the watching row');
  ok(await B.ev('document.querySelector("#mMain [data-row=watch]").textContent') === 'ZUSCHAUEN', 'B: the row reads ZUSCHAUEN');
  await B.key('Enter');
  try { await A.waitFor(`(() => { const r = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].find((x) => (x.querySelector('.lb-name') || {}).textContent === 'Bert'); return r && r.querySelector('.lb-state').textContent === 'schaut zu'; })()`, 10000); } catch (e) { /* below */ }
  ok((await plOf(A, 'Bert')).state === 'schaut zu', 'A: B\'s row reads "schaut zu" (' + JSON.stringify(await plOf(A, 'Bert')) + ')');
  ok(await B.ev('document.querySelector("#mMain [data-row=watch]").textContent') === 'DOCH MITFAHREN', 'B: his row now reads DOCH MITFAHREN');
  let sb = await startOf(B);
  ok(sb.text === 'ZUSEHEN' && sb.locked, 'B: his big button ZUSEHEN, locked (' + JSON.stringify(sb) + ')');
  await B.key('ArrowDown'); await B.key('Enter'); await sleep(500);
  sb = await startOf(B);
  ok(await row(B) === 'start' && sb.text === 'ZUSEHEN' && await B.ev('AX.Online.Lobby.meta.watch') === true && !(await B.ev('AX.Online.Lobby.meta.ready')), 'B: Enter on the locked ZUSEHEN does nothing (still watching, not ready)');
  await B.key('KeyQ'); const s2 = await strip(B); await B.key('KeyE');
  ok(!!s2 && s2.dots.some((c) => /\bwatch\b/.test(c)), 'B: his dot in the strip: watching (' + JSON.stringify(s2) + ')');
  const sa = await startOf(A);
  ok(sa.text === 'START' && !sa.locked, 'A: his START (' + JSON.stringify(sa) + ')');
  await A.ev(`(() => { const L = AX.Online.Lobby, s0 = L.send; window.__start2 = null; L.send = (m) => { if (m.k === 'start') window.__start2 = { race: m.race, riders: m.riders }; return s0(m); }; })()`);
  await A.ev('APEX._ms.row = "start"'); await A.key('Enter');
  try { await A.waitFor('(APEX.state === "countdown" || APEX.state === "race") && APEX.net && APEX.net.race === 2', 300000); }
  catch (e) { throw new Error('A did not start race 2: ' + await A.ev('JSON.stringify({ state: APEX.state, note: APEX._ms.lobbyNote, race: APEX.net && APEX.net.race })')); }
  const st2 = await A.ev('window.__start2');
  ok(st2 && JSON.stringify(st2.riders) === JSON.stringify([ID.Anna]), 'A: START with B watching: the grid is A alone (' + JSON.stringify(st2) + ')');
  try { await B.waitFor('(APEX.state === "countdown" || APEX.state === "race") && APEX.spectate === true && APEX.net && APEX.net.race === 2', 300000); } catch (e) { /* below */ }
  ok(await B.ev('APEX.spectate === true && APEX.net && APEX.net.race === 2'), 'B: taken in as a spectator (' + await B.ev('JSON.stringify({ state: APEX.state, spectate: APEX.spectate, race: APEX.net && APEX.net.race })') + ')');
  ok(!(await A.ev('APEX._netOrder().map((r) => r.id).join()')).includes(ID.Bert), 'A: B is not in the race\'s order');
  const errs = [A, B].flatMap((p) => p.errors()).filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0, 'no console error, /api aside (' + errs.slice(0, 3).join(' | ') + ')');
} catch (e) { bad++; console.log('FAIL ' + e.message); }
finally { if (A) await A.close(); if (B) await B.close(); srv.stop(); }
process.exit(bad ? 1 : 0);
