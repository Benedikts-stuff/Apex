/**
 * @fileoverview The leaderboard's bike tabs (ALLE BIKES and one per bike:
 * ten with the TERRA and the TEMPESTA) on the time trial's page.
 *
 * A board of three put in by the lobby stand-in (tools/lobbyserve.py, so it
 * needs python3), the TERRA's tab chosen, in German and English:
 *   1280x720: every tab whole in the row with the bikes' full names, nothing
 *       to scroll
 *   640x360: every tab whole in the row (the short names: 'TERRA'), nothing
 *       to scroll
 *   375x667 (narrower than the game asks for): the row scrolls, the chosen
 *       tab is in view, a fade at the edge where there is more behind
 * Needs Chrome (tools/ui/lib.mjs; CHROME=<path>). SHOTS=dir writes
 * board-tabs-<lang>-<w>.png.
 *     node tools/ui/board_tabs.check.mjs
 */
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const srv = await startServer({lobby: true});
let page;
try {
  for (const lang of ['de', 'en']) {
    page = await openGame(srv.port, {
      settings: {track: 'waldring', bike: 'terra', lang, bbike: 'terra'},
      size: [1280, 720],
      storage: {
        apex_online_v1:
            {id: 'test-tabs', secret: 'secret-tabs', name: 'Tester'},
      },
    });
    await page.waitFor(
        'window.APEX && APEX._ready && APEX.state === "menu"', 120000);
    // ALLE BIKES and one per bike.
    const NT = await page.ev('AX.BIKE_ORDER.length + 1');
    await page.ev('APEX._settings.bbike = "terra"; APEX._ui.goScr("tt")');
    await page.waitFor('!!document.querySelector(".pg-board .bb-tabs")', 30000);
    for (const [w, h] of [[1280, 720], [640, 360], [375, 667]]) {
      await page.cdp(
          'Emulation.setDeviceMetricsOverride',
          {width: w, height: h, deviceScaleFactor: 1, mobile: false});
      await sleep(500);
      await page.ev('APEX._ui.goScr("tt")');
      await sleep(400);
      const r = await page.ev(
          `(() => { const t = document.querySelector('.pg-board .bb-tabs'), b = t.getBoundingClientRect(), s = [...t.children];
        const whole = s.filter((e) => { const q = e.getBoundingClientRect(); return q.left >= b.left - 0.5 && q.right <= b.right + 0.5; }).length;
        const on = t.querySelector('span.on'), q = on.getBoundingClientRect();
        return { n: s.length, whole, scroll: t.scrollWidth > t.clientWidth + 0.5, short: t.classList.contains('short'), fade: t.classList.contains('fl') || t.classList.contains('fr'),
          on: on.dataset.bike, onIn: q.left >= b.left - 0.5 && q.right <= b.right + 0.5, labels: s.map((e) => e.innerText.trim()).join(' | ') }; })()`);
      const tag = lang + ' ' + w + 'x' + h + ': ';
      ok(r.n === NT && r.on === 'terra' && r.onIn,
         tag + NT + ' tabs, the TERRA\'s chosen and in view (' +
             JSON.stringify(r) + ')');
      if (w >= 640) {
        ok(!r.scroll && r.whole === NT,
           tag + 'every tab whole in the row, nothing to scroll' +
               (w >= 1280 ? ', full names' : '') + ' (' + r.labels + ')');
      }
      if (w >= 1280) ok(!r.short, tag + 'the full names at 1280');
      if (w < 640) {
        ok(r.scroll && r.fade, tag + 'the row scrolls with a fade at its edge');
      }
      if (shots) {
        await page.shot(shots + '/board-tabs-' + lang + '-' + w + '.png');
      }
    }
    await page.close();
    page = null;
  }
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? bad + ' FAILED' : 'board tab checks passed');
process.exit(bad ? 1 : 0);
