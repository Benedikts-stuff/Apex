/**
 * @fileoverview Check: a board still being asked for you when you take a
 * transfer link is not kept as fresh for the new player.
 *
 * Runs the real game in headless Chrome (sound off). The server is a stand-in
 * inside the page: /api/board answers seven rows whose own row ('me') is the
 * asking player's (player= yours, Wolfgang-Amadeus at 5, or Other's at 7) and
 * can be held until the check lets it answer; /api/ranks answers your id as
 * expert, Other's as alien.
 *
 * Checks (DE, 1280x720, FAHREN): the Pass's board is asked again for you and
 * held; the transfer is taken while that ask is out; the old answer, let go
 * after JA, is not kept as fresh for the new player: the board is asked again
 * for him at once, and then his row (Other, 7) is the board's own row, the
 * track card's DU line says 7 and FAHREN's small board pins his row, each with
 * the medal of his time (1:15.0 on the CORSA: Silver); no secret (yours, the
 * transfer's) in any address the page asked for or in any console message; no
 * error in the page.
 *
 *     node tools/ui/board_inflight.check.mjs < /dev/null
 *
 * Exits with 1 if a check fails.
 */
import {startServer, openGame, sleep} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'c0ffee12'.repeat(6);
const NAME = 'Wolfgang-Amadeus';
const OTHER = '7e57a11e-2222-4333-8444-955566667777';
const OTHER_SECRET = 'b2'.repeat(24);
const STAND_IN = `(() => {
  const real = window.fetch.bind(window); window.__boardAsks = []; window.__hold = false; window.__held = []; window.__release = () => { const h = window.__held.splice(0); h.forEach((f) => f()); return h.length; };
  const json = (o) => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/ranks')) { const ids = (new URL(s, location.href).searchParams.get('ids') || '').split(','), players = {};
      for (const id of ids) { if (id === ${
    JSON.stringify(ME)}) players[id] = { name: ${
    JSON.stringify(
        NAME)}, badge: 'expert', tiers: {}, bests: {} }; if (id === ${
    JSON.stringify(
        OTHER)}) players[id] = { name: 'Other', badge: 'alien', tiers: {}, bests: {} }; }
      return json({ players }); }
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track'), pl = q.get('player');
      window.__boardAsks.push(track + '|' + (pl === ${
    JSON.stringify(
        ME)} ? 'old' : pl === ${JSON.stringify(OTHER)} ? 'new' : pl));
      const ROWS = [['Ace', 'alien'], ['Bea', 'expert'], ['Cid', null], ['Dot', 'beginner'], [${
    JSON.stringify(NAME)}, 'expert'], ['Old', 'beginner'], ['Other', 'alien']];
      const rows = ROWS.map(([name, badge], i) => ({ place: i + 1, runId: track + (i + 1), name, me: (pl === ${
    JSON.stringify(ME)} && name === ${JSON.stringify(NAME)}) || (pl === ${
    JSON.stringify(
        OTHER)} && name === 'Other'), bike: 'corsa', weather: 'dry', device: 'keys', steerAssist: false, level: 'pro', time: 60 + i * 2.5, when: '2026-12-13', badge }));
      const mine = rows.find((r) => r.me), body = { track, bike: q.get('bike'), riders: rows.length, me: mine ? { place: mine.place, of: rows.length, time: mine.time, runId: mine.runId } : null, rows };
      if (window.__hold) return new Promise((res) => window.__held.push(() => res(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
      return json(body);
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;
// The Pass's board as the page has it: whose it is, its own row, the card's DU
// line and the small board's pinned row, with their emblems.
const READ =
    `(() => { const e = APEX._board['pass|all'], du = document.querySelector('#mMain .tk-card .tb .tb-me'), pm = document.querySelector('#mRight .fb-prev tbody tr.me');
  const em = (x) => { if (!x) return 'none'; const v = x.querySelector('.emb-slot svg'); return v ? [...v.classList].find((k) => k.startsWith('emb-') && k !== 'emb') : 'empty'; };
  return { me: AX.Online.me && AX.Online.me.name, pidIsNew: e.pid === ${
        JSON.stringify(
            OTHER)}, loading: !!e.loading, own: e.j && (e.j.rows.find((r) => r.me) || {}).name,
    du: du ? du.textContent : null, duEmb: em(du), pm: pm ? pm.textContent : null, pmEmb: em(pm), asks: window.__boardAsks.filter((k) => k.startsWith('pass|')) }; })()`;

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {
      track: 'pass',
      bike: 'corsa',
      lang: 'de',
      pick: 'tt',
      mode: 'tt',
      sky: 'violet',
      bbike: 'all',
    },
    size: [1280, 720],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
    init: STAND_IN,
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      180000);
  await page.waitFor(
      '(() => { const B = APEX._board["pass|all"]; return !!(B && B.j && B.j.rows && !B.loading); })()',
      30000);
  await page.waitFor(
      'AX.Online.mine && AX.Online.mine.badge === "expert"', 20000);
  await page.ev('APEX._ms.tab = "fahren"; APEX._ui.goScr("main"); true');
  await sleep(300);
  // The Pass's board asked again for you, its answer held; the transfer taken
  // while it is out.
  await page.ev(
      'window.__hold = true; APEX._board["pass|all"].t = 0; APEX._ui.renderMain(); true');
  await page.waitFor('APEX._board["pass|all"].loading', 5000);
  const link = '#me=' +
      Buffer
          .from(
              JSON.stringify({id: OTHER, secret: OTHER_SECRET, name: 'Other'}))
          .toString('base64')
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');
  await page.ev('location.hash = ' + JSON.stringify(link));
  await page.waitFor(
      '(() => { const b = document.getElementById("nameBox"); return !!b && !b.classList.contains("hidden") && b.classList.contains("take"); })()',
      10000);
  const held = await page.ev('window.__held.length');
  ok(held >= 1,
     'the Pass\'s board asked for you is still out when the transfer is offered (' +
         held + ' held)');
  await page.ev(
      'window.__hold = false; document.querySelector("#takeBtns .pbtn").click(); true');
  await page.waitFor(
      'AX.Online.me.id === ' + JSON.stringify(OTHER) +
          ' && AX.Online.mine && AX.Online.mine.badge === "alien"',
      10000);
  const let_go = await page.ev('window.__release()');
  ok(let_go >= 1, 'the old answer let go after JA (' + let_go + ')');
  // The board as asked for the new player: within a few seconds, with no
  // redraw from the check.
  const fresh =
      await page
          .waitFor(
              '(() => { const e = APEX._board["pass|all"]; return !e.loading && e.pid === ' +
                  JSON.stringify(OTHER) +
                  ' && !!e.j && (e.j.rows.find((r) => r.me) || {}).name === "Other"; })()',
              8000)
          .then(() => true, () => false);
  await sleep(300);
  const r = await page.ev(READ);
  ok(fresh && r.pidIsNew && r.own === 'Other' && r.asks.includes('pass|new'),
     'the old answer is not kept as fresh: the Pass\'s board asked again for the new player, his row the own one (' +
         JSON.stringify(r) + ')');
  ok(/^DU · 7/.test(r.du || '') && r.duEmb === 'emb-intermediate',
     'the track card\'s DU line: the new player\'s place (7) with his time\'s medal, Silver (' +
         JSON.stringify({du: r.du, emb: r.duEmb}) + ')');
  ok(/Other/.test(r.pm || '') && r.pmEmb === 'emb-intermediate',
     'FAHREN\'s small board pins the new player\'s row with his time\'s medal (' +
         JSON.stringify({pm: r.pm, emb: r.pmEmb}) + ')');
  ok(!page.requests().some(
         (u) => u.includes(SECRET) || u.includes(OTHER_SECRET)) &&
         !page.logs().some(
             (m) => m.includes(SECRET) || m.includes(OTHER_SECRET)),
     'no secret (yours, the transfer\'s) in any request or console message');
  const errs = page.errors().filter((e) => !/favicon/i.test(e));
  ok(!errs.length,
     'no error in the page (' + errs.join(' | ').slice(0, 300) + ')');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (page) await page.close();
  } catch (e) { /* closed */
  }
  srv.stop();
}
console.log(fails ? fails + ' FAIL' : 'board in-flight checks passed');
process.exit(fails ? 1 : 0);
