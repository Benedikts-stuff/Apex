/**
 * @fileoverview Checks the LENKHILFE (steer assist) mark on the time trial's
 * leaderboard, in German and English.
 *
 * The real game in headless Chrome (sound off). The server is a stand-in
 * inside the page: /api/config answers, /api/board answers with four rows -
 * ridden with the steer assist (steerAssist true), without (false), not known
 * (null) and from a server before it (no field) - everything else is offline.
 * Checks:
 *   1280x720: the device column of the run with it reads 'PAD · LH'
 *             ('PAD · SA': the short name, so it fits), the other three only
 *             the device; a note under the board says what LH means.
 *   640x360 (the device column is hidden there): the mark beside the bike
 *             instead, on that row only.
 *   A board with no run with it: no mark, no note.
 * Needs Chrome and python3 (tools/ui/lib.mjs). SHOTS=dir writes
 * dir/board-lh-<lang>-<w>.png.
 *
 *     node tools/ui/board_lh.check.mjs   (exit 1 if a check fails)
 */
import {startServer, openGame, sleep} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const shots = process.env.SHOTS;
const STAND_IN = `(() => {
  const real = window.fetch.bind(window);
  const json = (o) => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track'), bike = q.get('bike'), none = window.__noLH;
      const sa = [true, false, null, undefined], names = ['Lenker', 'Ohne', 'Alt', 'Vorher'], devs = ['pad', 'keys', 'pad', 'keys'];
      const rows = sa.map((v, i) => Object.assign({ place: i + 1, runId: 100 + i, name: names[i], me: false, bike: i % 2 ? 'strada' : 'corsa', weather: i === 2 ? 'wet' : 'dry', device: devs[i], level: 'pro', time: 61.234 + i * 0.8, when: '2026-12-03' },
        v === undefined ? {} : { steerAssist: none ? false : v }));
      return json({ track, bike, riders: 4, me: null, rows });
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;

const READ =
    `(() => { const rows = [...document.querySelectorAll('.pg-board .bb-scroll tbody tr')].filter((r) => !r.classList.contains('gap'));
  const vis = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  return { rows: rows.map((r) => ({ name: r.querySelector('.c1').innerText.trim(), dev: vis(r.querySelector('.c6')) ? r.querySelector('.c6').innerText.trim() : null,
    bike: r.querySelector('.c2').innerText.trim(), whole: r.querySelector('.c6').scrollWidth <= r.querySelector('.c6').clientWidth + 1, lh: [...r.querySelectorAll('.lh')].filter(vis).length })),
    note: (document.querySelector('.pg-board .lhnote') || {}).innerText || null }; })()`;

const srv = await startServer();
let page;
try {
  for (const lang of ['de', 'en']) {
    const M = lang === 'de' ? 'LH' : 'SA';
    const PAD = lang === 'de' ? 'CONTROLLER' : 'PAD';
    const PADS = 'PAD';
    const KEYS = lang === 'de' ? 'TASTATUR' : 'KEYS';
    page = await openGame(srv.port, {
      settings: {track: 'pass', lang, bbike: 'all'},
      size: [1280, 720],
      storage: {
        apex_online_v1: {
          id: '0b5a4c1e-1111-4222-8333-944455556666',
          secret: 'secret-of-twenty-chars',
          name: 'Tester',
        },
      },
    });
    await page.cdp('Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN});
    await page.reload();
    await sleep(300);
    await page.waitFor(
        'window.APEX && APEX._ready && APEX.state === "menu"', 120000);
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor(
        'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 4',
        30000);
    for (const [w, h] of [[1280, 720], [640, 360]]) {
      await page.cdp(
          'Emulation.setDeviceMetricsOverride',
          {width: w, height: h, deviceScaleFactor: 1, mobile: false});
      await sleep(500);
      await page.ev('APEX._ui.goScr("tt")');
      await sleep(400);
      const r = await page.ev(READ);
      const tag = lang + ' ' + w + 'x' + h + ': ';
      const [a, b, c, d] = r.rows;
      if (w >= 1280) {
        ok(a && a.dev === PADS + ' · ' + M && a.lh === 1 && a.whole,
           tag + 'the run with the steer assist reads "' + PADS + ' · ' + M +
               '", whole in its cell (' + JSON.stringify(a) + ')');
        ok(b && b.dev === KEYS && c && c.dev === PAD && d && d.dev === KEYS &&
               !b.lh && !c.lh && !d.lh,
           tag + 'without, not known and from before: the device only (' +
               JSON.stringify([b, c, d]) + ')');
      } else {
        ok(a && a.dev === null && a.lh === 1 && a.bike.endsWith(' ' + M),
           tag + 'the device column hidden, the mark beside the bike (' +
               JSON.stringify(a) + ')');
        ok(!b.lh && !c.lh && !d.lh && !b.bike.includes(M) &&
               !d.bike.includes(M),
           tag + 'on that row only (' + JSON.stringify([b, c, d]) + ')');
      }
      ok(r.note && r.note.startsWith(M + ' = ') &&
             r.note.includes(lang === 'de' ? 'LENKHILFE' : 'STEER ASSIST'),
         tag + 'the note says what ' + M + ' means (' + r.note + ')');
      if (shots) {
        await page.shot(shots + '/board-lh-' + lang + '-' + w + '.png');
      }
    }
    // The same board with no run with it: no mark and no note.
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
    await page.ev(
        'window.__noLH = true; APEX._settings.bbike = "corsa"; APEX._ui.goScr("tt")');
    await page.waitFor(
        'document.querySelector(".pg-board .bb-tabs span.on") && document.querySelector(".pg-board .bb-tabs span.on").dataset.bike === "corsa" && document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 4',
        30000);
    await sleep(300);
    const n = await page.ev(READ);
    ok(n.rows.length === 4 &&
           n.rows.every((x) => !x.lh && !(x.dev || '').includes(M)) && !n.note,
       lang + ': a board with no run with it shows no mark and no note (' +
           JSON.stringify(n) + ')');
    ok(!page.errors().some((e) => e.startsWith('exception')),
       lang + ': no exception in the page (' +
           page.errors().filter((e) => e.startsWith('exception')).join(' | ') +
           ')');
    await page.close();
    page = null;
  }
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (page) await page.close();
  } catch (e) { /* closed */
  }
  srv.stop();
}
console.log(fails ? fails + ' FAIL' : 'board LH checks passed');
process.exit(fails ? 1 : 0);
