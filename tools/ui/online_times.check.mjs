/**
 * @fileoverview Checks that the times of a race with friends reach the
 * leaderboard: two browsers on tools/lobbyserve.py ride a real lobby race (an
 * AI gives each his inputs), and what they send to /api/run is ridden again
 * here by the server's own code (api/_verify.js).
 *
 *     node tools/ui/online_times.check.mjs         Waldring, two laps
 *     node tools/ui/online_times.check.mjs pass    the Schwarzhornpass
 *
 * - The circuit: both laps of each rider pass, the last one too, and A's
 *   though he is back in the lobby before the answer. The pass: each run.
 * - One of them starts from the second grid place.
 * - None of it goes to the week (WOCHE).
 * - The time is this browser's record as well, a race's first lap without a
 *   ghost; back in the lobby the track card shows it.
 */
import {createRequire} from 'module';
import zlib from 'zlib';
import {startServer, openGame, sleep} from './lib.mjs';

const require = createRequire(import.meta.url);
const {track} = require('../../api/_lib.js');
const {verify, verifyLap} = require('../../api/_verify.js');
const open = process.argv.includes('pass');
const trackId = open ? 'pass' : 'waldring';
const LAPS = open ? 1 : 2;
const L = 'AX.Online.Lobby';
const IN =
    'window.AX && AX.Online.Lobby.status === "in" && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const me = (n) =>
    ({apex_online_v1: {id: 'test-' + n, secret: 'secret-' + n, name: n}});

/**
 * Answers a page's /api/run requests as the server does, without a database.
 * @param {!Object} p The page.
 * @param {number} holdMs How long each answer is held.
 * @return {{got: !Array<!Object>, stop: function()}} What came, checked.
 */
function server(p, holdMs) {
  const got = [];
  let on = true;
  (async () => {
    let next = null;
    while (on) {
      let b = null;
      try {
        b = JSON.parse(await p.ev('JSON.stringify(window.__runs.shift() || null)'));
      } catch (e) { /* the page is gone */
      }
      if (!b) {
        await sleep(200);
        continue;
      }
      const tape = b.tz ?
          JSON.parse(zlib.gunzipSync(Buffer.from(b.tz, 'base64'))) :
          b.tape;
      const v = open ?
          verify(track(b.track), b.bike, tape, b.time) :
          verifyLap(
              track(b.track), b.bike, tape, b.time, b.lap,
              b.chain ? next : null);
      if (v.ok) next = v.next;
      got.push({
        ok: v.ok,
        reason: v.reason,
        snaps: v.snaps,
        time: b.time,
        lap: b.lap,
        slot: tape.slot || 0,
        week: b.week,
        chain: b.chain,
      });
      await sleep(holdMs);
      const r = v.ok ?
          {
            ok: true,
            kept: true,
            improved: true,
            time: v.time,
            best: Math.round(v.time * 1000),
            rank: {place: 1, of: 1},
            rankAll: {place: 1, of: 1},
            chain: 'link',
            at: v.next && v.next.at,
          } :
          {ok: false, reason: v.reason};
      await p.ev(`window.__answer(${JSON.stringify(r)}); 0`).catch(() => {});
    }
  })();
  return {
    got,
    stop: () => {
      on = false;
    },
  };
}
// The page's runs are handed to server() above.
const HOOK = `(() => { const O = AX.Online, a = O.api.bind(O); O.up = true; window.__runs = []; const wait = [];
  window.__answer = (r) => wait.shift()(r);
  O.api = (path, body) => path === 'run' ? new Promise((res) => { wait.push(res); window.__runs.push(body); }) : a(path, body); })()`;
// An AI at the bars, its inputs as the keys' and pad's are: to a thousandth.
// Its level is the page's own; the simulation runs as fast as it can.
const RIDE = `(() => { const G = APEX, r = new AX.RaceRider(G.player, G.track, 0.8, 7); r.react = 0;
  G.ai[0] = { update: (...x) => AX.quantInput(r.update(...x), {}) };
  window.__ride = setInterval(() => { if (G.state !== 'race' || G.player.finished) { clearInterval(window.__ride); return; }
    const t = performance.now(); while (performance.now() - t < 150 && G.state === 'race') G._step(20); }, 160); return 0; })()`;

const srv = await startServer({lobby: true});
let A;
let B;
const servers = [];
try {
  const set = {track: trackId, laps: LAPS, bike: 'corsa', sky: 'violet', lang: 'en', quality: 'trash'};
  const page = (host, n) => openGame(
      srv.port, {host, query: '?lobby=TESTZ', storage: me(n), settings: set});
  A = await page('localhost', 'Anna');
  await A.waitFor(IN, 120000);
  B = await page('127.0.0.1', 'Bert');
  await B.waitFor(IN, 120000);
  await A.waitFor(L + '.list().length === 2', 20000);
  await A.ev(HOOK);
  await B.ev(HOOK);
  servers.push(server(A, 4000), server(B, 200));
  await B.ev(L + '.update({ready: true})');
  await A.waitFor(L + '.peers["test-Bert"].ready === true', 5000);
  await A.ev('APEX._ui.menuItem("start")');
  await Promise.all(
      [A, B].map((p) => p.waitFor('APEX.state === "race"', 180000)));
  await Promise.all([A, B].map((p) => p.ev(RIDE)));
  await Promise.all([A, B].map(
      (p) => p.waitFor(
          'APEX.state === "finished" || APEX.state === "results"', 120000)));
  // A is quick: in the lobby again while the server is still at it.
  await A.waitFor('APEX.state === "results"', 30000);
  await A.ev('APEX._ui.backToLobby()');
  const want = open ? 1 : LAPS;
  for (let k = 0; k < 60 && servers.some((s) => s.got.length < want); k++) {
    await sleep(500);
  }
  await sleep(1000);
  for (const [k, n] of [[0, 'A'], [1, 'B']]) {
    const g = servers[k].got;
    ok(g.length === want && g.every((r) => r.ok),
       n + ': the server takes ' + (open ? 'the run' : 'every lap') + ' (' +
           JSON.stringify(g) + ')');
    ok(g.every((r) => r.week === undefined), n + ': nothing for the week');
  }
  ok(servers.map((s) => s.got[0] && s.got[0].slot).sort().join() === '0,1',
     'one from the first grid place, one from the second');
  const rec = JSON.parse(await B.ev(
      'JSON.stringify(Object.keys(localStorage).filter((k) => { try { return JSON.parse(localStorage[k]).v === 6; } catch (e) { return false; } }).map((k) => { const r = JSON.parse(localStorage[k]); return { k, t: r.t, g: !!r.g }; }))'));
  const times = servers[1].got.map((r) => r.time);
  ok(rec.length === 1 && Math.abs(rec[0].t - Math.min(...times)) < 1e-6 &&
         (open || rec[0].g === (times[1] < times[0])),
     'B: it is his record here (' + JSON.stringify(rec) + ')');
  if (open) {
    await B.waitFor('APEX.state === "results"', 30000);
    const txt = await B.ev(
        '(document.getElementById("resOnline") || {}).textContent || ""');
    ok(/1/.test(txt), 'B: the results say how it counted (' + txt + ')');
  }
  if (await B.ev('APEX.state') !== 'menu') {
    await B.waitFor('APEX.state === "results"', 30000);
    await B.ev('APEX._ui.backToLobby()');
  }
  await B.waitFor(IN, 30000);
  await sleep(500);
  const card = await B.ev(
      `(document.querySelector("#mMain .tk-card[data-track=${trackId}] .tk-facts") || {}).textContent || ""`);
  const shown = await B.ev('AX.formatTime(' + Math.min(...times) + ')');
  ok(card.includes(shown),
     'B: the track card shows ' + shown + ' (' + card + ')');
  const errs =
      [A, B].flatMap((p) => p.errors()).filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 4)));
} catch (e) {
  console.log('ERR  ' + e.message);
  bad++;
} finally {
  servers.forEach((s) => s.stop());
  if (A) A.close();
  if (B) B.close();
  srv.stop();
}
console.log(bad ? bad + ' failed' : 'all ok');
process.exit(bad ? 1 : 0);
