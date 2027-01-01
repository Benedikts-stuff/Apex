/**
 * @fileoverview Checks that a lobby holds together (Benedikt's online test,
 * 31.12.2026): two browsers on tools/lobbyserve.py, whose stand-in shuts a
 * channel at the sixth presence update within 30 s, as Supabase does.
 *
 * - Tracks: the host picks another track twelve times in a row. Nobody is
 *   thrown out (no limit hit, both in), and the guest shows the last one
 *   (it is there in milliseconds; 15 s, as his page may stand still a few
 *   seconds drawing the cards for the first time).
 * - A lost connection: the guest's channel shuts. The host keeps him, he is
 *   back by himself with his READY, and the host stays host after his own.
 * - The start: the guest's world takes longer than 25 s (held). The race does
 *   not start; the host reads who is still loading. Once he has it, it starts
 *   for both, on the same moment. He loses the start message on the way: it
 *   comes again.
 * - Times: both finish while the host's channel shuts at his finish. Both
 *   results show both times; back in the lobby each one's row has the time he
 *   has just ridden there, without a best on the server, and so does his
 *   track card.
 *
 *     node tools/ui/lobby_sync.check.mjs
 */
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const T0 = Date.now();
const ok = (c, msg) => {
  console.log(
      (c ? 'ok   ' : 'FAIL ') + msg + '  [' +
      ((Date.now() - T0) / 1000).toFixed(0) + ' s]');
  if (!c) bad++;
};
const me = (n) =>
    ({apex_online_v1: {id: 'test-' + n, secret: 'secret-' + n, name: n}});
const IN =
    'window.AX && AX.Online.Lobby.status === "in" && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const L = 'AX.Online.Lobby';
const got = async (p, expr, ms) => {
  try {
    await p.waitFor(expr, ms);
    return true;
  } catch (e) {
    return false;
  }
};
const rows = (p) => p.ev(
    '[...document.querySelectorAll("#mMain .lobby-panel .lb-pl")].map((r) => r.textContent).join(" | ")');
// The host's next track, by key: the track row, then Right.
const nextTrack = async () => {
  await A.ev('APEX._ms.tab = "fahren"; APEX._ms.row = "track"; 0');
  await A.key('ArrowRight');
};
const srv = await startServer({lobby: true});
let A;
let B;
try {
  const set = (bike) =>
      ({track: 'waldring', laps: 1, bike, sky: 'violet', lang: 'en', quality: 'trash'});
  A = await openGame(srv.port, {
    host: 'localhost',
    query: '?lobby=TESTS',
    storage: me('Anna'),
    settings: set('corsa'),
  });
  await A.waitFor(IN, 300000);
  B = await openGame(srv.port, {
    host: '127.0.0.1',
    query: '?lobby=TESTS',
    storage: me('Bert'),
    settings: set('corsa'),
  });
  await B.waitFor(IN, 300000);
  ok(await got(A, L + '.list().length === 2', 20000), 'A hosts, B is in');

  // Tracks.
  for (let k = 0; k < 12; k++) {
    await nextTrack();
    await sleep(350);
  }
  const want = await A.ev(L + '.track()');
  ok(await got(
         B, `${L}.status === "in" && ${L}.track() === ${JSON.stringify(want)}`,
         15000),
     'twelve track changes: B shows the last one (' + want + ', B: ' +
         await B.ev(L + '.track()') + ')');
  await sleep(1500);
  const hit = [
    await A.ev('window.__rtLimit || 0'),
    await B.ev('window.__rtLimit || 0'),
  ];
  ok(hit[0] === 0 && hit[1] === 0,
     'nobody ran into the presence limit (A ' + hit[0] + ', B ' + hit[1] + ')');
  ok(await A.ev(L + '.status') === 'in' && await B.ev(L + '.status') === 'in' &&
         await A.ev(L + '.list().length') === 2,
     'both still in the lobby (A ' + await A.ev(L + '.status') + ', B ' +
         await B.ev(L + '.status') + ')');
  if (bad) throw new Error('the lobby is gone: the rest needs it');

  // Lost connections.
  for (let k = 0; k < 9 && await A.ev(L + '.track()') !== 'waldring'; k++) {
    await nextTrack();
    await sleep(60);
  }
  await B.waitFor(L + '.track() === "waldring"', 5000);
  await B.ev(L + '.update({ready: true})');
  await A.waitFor(L + '.peers["test-Bert"].ready === true', 5000);
  await A.ev(
      `window.__min = 9; window.__wh = setInterval(() => { window.__min = Math.min(window.__min, ${
          L}.list().length); }, 20); 0`);
  await B.ev('window.__rtDrop("apex-lobby-"); 0');
  ok(await got(B, `${L}.status === "in" && ${L}.ch && !${L}.lost`, 5000),
     'B\'s connection lost: he is back by himself');
  await sleep(1000);
  ok(await A.ev('window.__min') === 2 &&
         await A.ev(L + '.peers["test-Bert"].ready') === true,
     'A kept him all along, still ready (fewest riders seen: ' +
         await A.ev('window.__min') + ')');
  await B.ev(
      `window.__hosts = new Set(); setInterval(() => window.__hosts.add(${
          L}.host()), 20); 0`);
  await A.ev('window.__rtDrop("apex-lobby-"); 0');
  ok(await got(A, `${L}.ch && !${L}.lost && ${L}.isHost()`, 5000),
     'A\'s connection lost: back, still the host');
  await sleep(1000);
  ok(await B.ev('[...window.__hosts].join()') === 'test-Anna',
     'for B the host never changed (' +
         await B.ev('[...window.__hosts].join()') + ')');

  // The start waits for everyone. B's world is held; his first start message
  // is lost.
  await B.ev(
      `(() => { const a = AX.Assets, f = a.ensureTrackWorld; window.__go = null; const h = new Promise((r) => { window.__go = r; }); a.ensureTrackWorld = function(...x) { return h.then(() => f.apply(a, x)); };
       const o = ${L}.onmsg; window.__lost = 0; ${
          L}.onmsg = (m) => { if (m.k === 'start' && !window.__lost) { window.__lost++; return; } o(m); }; })()`);
  await A.ev('APEX._ui.menuItem("start")');
  await A.waitFor(`(${L}.meta.prep | 0) > 0`, 120000);
  const said = Date.now();
  await sleep(29000);
  ok(await A.ev('APEX.state') === 'menu' && await B.ev('APEX.state') === 'menu',
     'B still loads ' + ((Date.now() - said) / 1000).toFixed(0) +
         ' s after A has the track: no start (' + await A.ev('APEX.state') +
         ')');
  const txt = await A.ev('document.getElementById("loadText").textContent');
  ok(/Bert/.test(txt), 'A reads who is still loading (' + txt + ')');
  await B.ev('window.__go(); 0');
  const both = (await Promise.all([A, B].map(
                    (p) => got(
                        p, 'APEX.state === "countdown" || APEX.state === "race"',
                        120000))))
                   .every(Boolean);
  ok(both && await B.ev('window.__lost') === 1,
     'B has it: the race starts for both, though he lost the first start message (lost: ' +
         await B.ev('window.__lost') + ')');
  const at = [
    await A.ev('APEX.net && APEX.net.startAt'),
    await B.ev('APEX.net && APEX.net.startAt'),
  ];
  ok(at[0] > 0 && at[0] === at[1], 'on the same moment (' + at.join() + ')');

  // Times.
  await Promise.all([A, B].map((p) => p.waitFor('APEX.state === "race"', 90000)));
  const finish = (t) =>
      `(() => { const G = APEX, p = G.player; G.raceTime = ${t}; p.onLap(p, 1, ${
          t}, ${t}); return G.state; })()`;
  await A.ev('window.__rtDrop("apex-lobby-"); 0');
  await A.ev(finish(71.5));
  await sleep(500);
  await B.ev(finish(73.25));
  await Promise.all(
      [A, B].map((p) => got(p, 'APEX.state === "results"', 30000)));
  await sleep(1500);
  const res = (p) => p.ev('document.getElementById("resTable").textContent');
  const ra = await res(A);
  const rb = await res(B);
  ok(/1:11\.500/.test(ra) && /\+1\.750/.test(ra), 'A reads both times (' + ra + ')');
  ok(/1:11\.500/.test(rb) && /\+1\.750/.test(rb), 'B reads both times (' + rb + ')');
  await A.ev('APEX._ui.backToLobby()');
  await B.ev('APEX._ui.backToLobby()');
  await Promise.all([A, B].map((p) => p.waitFor(IN, 60000)));
  await sleep(1500);
  for (const [p, n] of [[A, 'A'], [B, 'B']]) {
    const r = await rows(p);
    ok(/1:11\.500/.test(r) && /1:13\.250/.test(r),
       'back in the lobby ' + n + ' reads both riders\' times (' + r + ')');
    const own = n === 'A' ? '1:11.500' : '1:13.250';
    const card = await p.ev(
        '(document.querySelector("#mMain .tk-card[data-track=waldring] .tk-facts") || {}).textContent || ""');
    ok(card.includes(own), n + ': the track card has his own time (' + card + ')');
  }
  const errs =
      [A, B].flatMap((p) => p.errors()).filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 4)));
} catch (e) {
  console.log('ERR  ' + e.message);
  bad++;
} finally {
  if (A) A.close();
  if (B) B.close();
  srv.stop();
}
console.log(bad ? bad + ' failed' : 'all ok');
process.exit(bad ? 1 : 0);
