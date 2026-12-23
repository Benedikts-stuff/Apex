/**
 * @fileoverview Check: every track's leaderboard is fetched in the background
 * once the menu is up, so there is no wait at the top 3 when you switch
 * tracks.
 *
 * Runs the real game in headless Chrome (sound off). The server is a stand-in
 * inside the page: /api/config answers, /api/board answers after 300 ms with
 * three rows per track, everything else is offline. Checks:
 *   - within 10 s of the menu, a board for every track (bike 'all') was asked
 *     for, each once;
 *   - once their answers are in (waited for, up to 60 s: in headless
 *     SwiftShader the page is busy for some 20 s after it loads, and the
 *     prefetch's timers and the answers come late), switching to another
 *     track shows its three rows at once (the next frame), with no new
 *     request and no placeholder.
 *
 *     node tools/ui/board_prefetch.check.mjs
 *
 * Exits with 1 if a check fails.
 */
import {startServer, openGame, sleep} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const STAND_IN = `(() => {
  const real = window.fetch.bind(window); window.__boards = [];
  const json = (o, ms) => new Promise((res) => setTimeout(() => res(new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } })), ms || 0));
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track'), bike = q.get('bike');
      window.__boards.push(track + '|' + bike);
      const rows = [1, 2, 3].map((p) => ({ place: p, runId: track + p, name: track.toUpperCase().slice(0, 4) + ' ' + p, me: false, bike: 'corsa', weather: 'dry', device: 'keys', level: 'pro', time: 60 + p, when: '2026-12-01' }));
      return json({ track, bike, riders: 3, me: null, rows }, 300);
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;

const srv = await startServer();
let page;
try {
  page = await openGame(
      srv.port, {settings: {track: 'pass', lang: 'de'}, size: [1280, 720]});
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN});
  await page.reload();
  await sleep(300);
  await page.waitFor('window.APEX && APEX._ready', 120000);
  const tracks =
      await page
          .ev('JSON.stringify([\'pass\',\'waldring\',\'waldmoto\',\'capovento\',\'mesaroja\',\'downs\',\'kesselberg\',\'oberjoch\'].filter((id) => AX.TRACKS[id]))')
          .then(JSON.parse);
  const t0 = Date.now();
  let asked = [];
  while (Date.now() - t0 < 10000) {
    asked = await page.ev('window.__boards.slice()');
    if (tracks.every((id) => asked.includes(id + '|all'))) break;
    await sleep(200);
  }
  ok(tracks.every((id) => asked.includes(id + '|all')),
     'every track\'s board asked for within 10 s of the menu (' +
         asked.filter((k) => k.endsWith('|all')).join(', ') + ')');
  ok(tracks.every((id) => asked.filter((k) => k === id + '|all').length === 1),
     'each of them once');
  // Wait for the prefetched boards' answers (each one's .j set), not a fixed
  // time: a busy page takes them in late.
  const answered = '(' + JSON.stringify(tracks) +
      ').filter((id) => APEX._board[id + "|all"] && APEX._board[id + "|all"].j)';
  await page.waitFor(answered + '.length === ' + tracks.length, 60000)
      .catch(() => {});
  const inAt = await page.ev(answered);
  const before = await page.ev('window.__boards.length');
  const r = await page.ev(
      `(async () => { APEX._settings.track = 'mesaroja'; APEX._ui.renderMain(); await new Promise((res) => requestAnimationFrame(() => res()));
    const rows = [...document.querySelectorAll('#mMain .tb .tb-row')].filter((e) => !e.classList.contains('ph')).map((e) => e.textContent);
    return { rows, ph: document.querySelectorAll('#mMain .tb .tb-row.ph').length }; })()`);
  ok(r.rows.length === 3 && r.rows.every((t) => t.includes('MESA')) &&
         r.ph === 0,
     'Mesa Roja\'s card shows its three rows at once, no placeholder (' +
         JSON.stringify(r) + '; answers in: ' + inAt.join(', ') + ')');
  const after = await page.ev('window.__boards.length');
  ok(after === before,
     'no new board request for it (' + before + ' -> ' + after + ')');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (page) await page.close();
  } catch (e) { /* closed */
  }
  srv.stop();
}
console.log(fails ? fails + ' FAIL' : 'board prefetch checks passed');
process.exit(fails ? 1 : 0);
