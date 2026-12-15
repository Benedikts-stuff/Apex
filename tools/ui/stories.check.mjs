/**
 * @fileoverview APEX: a short story for each track (js/stories.js).
 *
 * FAHREN's track card shows the track's line (small, dim, under the name) and
 * changes it with the track and the language (de / en). At 1280x720 and
 * 1920x1080 it shows in full inside the card with the weather row in view and
 * clear of the card; at 640x360 it is hidden (no room: style.css,
 * max-height 520 px) and the weather row is in view. START shows the track's
 * few sentences on the loading screen (not over the bar, the title or the
 * credits) and they are gone with the screen; the boot's loading screen has
 * none. Needs Chrome and python3 (tools/ui/lib.mjs).
 *
 *     node tools/ui/stories.check.mjs
 *
 * With SHOTS=dir it writes dir/task-14-*.png.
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
const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings:
        {track: 'capovento', pick: 'tt', lang: 'de', sky: 'violet', mode: 'tt'},
    size: [1280, 720],
  });
  // The boot's loading screen: no story. A script from the first moment of the
  // next load watches every change of the page while the loading screen is up
  // and records the story's text then. The page is reloaded; it must have seen
  // the boot screen up for this to count.
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source:
        `window.__boot = { up: 0, texts: [] }; new MutationObserver(() => { const l = document.getElementById('loading'), q = document.getElementById('loadStory'); if (l && q && !l.classList.contains('hidden')) { window.__boot.up++; if (q.textContent) window.__boot.texts.push(q.textContent.slice(0, 30)); } }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });`,
  });
  await page.reload();
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  const boot = await page.ev('JSON.stringify(window.__boot)').then(JSON.parse);
  ok(boot.up > 0 && boot.texts.length === 0,
     'the boot loading screen was up (' + boot.up +
         ' changes seen) and never had a story (' + JSON.stringify(boot.texts) +
         ')');
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden") && APEX._ms.scr === "main" && !APEX.nameOpen',
      120000);
  await sleep(1500);
  const manual = async (on) => {
    await page.ev(
        on ?
            'APEX._manual = true; APEX._noRender = true' :
            'APEX._manual = false; APEX._noRender = false; APEX._r.frame(performance.now())');
    if (on) {
      await sleep(300);
      await page.ev('APEX._r.resetClock()');
    }
  };
  const ST = await page.ev('JSON.stringify(AX.TRACK_STORY)').then(JSON.parse);
  const line = () => page.ev(
      '(() => { const e = document.querySelector("#mRight .tk-line, #mMain .tk-line"); return e ? e.textContent : null; })()');
  const size = async (w, h) => {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(500);
    await page.ev('APEX._ui.renderMain()');
    await sleep(400);
  };
  const shot = async (name) => {
    if (!shots) return;
    fs.mkdirSync(shots, {recursive: true});
    await manual(false);
    await sleep(2500);
    await page.shot(path.join(shots, name));
    await manual(true);
  };
  // The line whole inside the card, the weather row in view and clear of the
  // card's other parts.
  const fit = () => page.ev(
      `(() => { const R = (q) => { const e = document.querySelector(q); return e && e.getBoundingClientRect(); }, l = document.querySelector('.tk-line'), a = R('.tk-line'), card = R('.tk-card'), w = R('.mm-weather'), v = R('.tk-vis'), h = R('.tk-head'), W = innerWidth, H = innerHeight;
    if (!a || !card || !w) return JSON.stringify({ missing: [!a && 'line', !card && 'card', !w && 'weather'].filter(Boolean) });
    const cs = getComputedStyle(l), lines = Math.round(a.height / parseFloat(cs.lineHeight));
    return JSON.stringify({ lines, whole: l.scrollWidth <= l.clientWidth + 1 && l.scrollHeight <= l.clientHeight + 1, inCard: a.left >= card.left - 0.5 && a.right <= card.right + 0.5 && a.top >= card.top - 0.5 && a.bottom <= card.bottom + 0.5,
      between: a.top >= h.bottom - 0.5 && a.bottom <= v.top + 0.5, wxInView: w.top >= 0 && w.bottom <= H && w.left >= 0 && w.right <= W, wxClear: w.top >= card.bottom - 0.5 || w.bottom <= card.top + 0.5 }); })()`);

  // ---- The card follows the track and the language.
  await manual(true);
  ok(await page.ev('APEX._ms.scr') === 'main' &&
         await page.ev('APEX._settings.track') === 'capovento',
     'FAHREN on Capo Vento');
  ok(await line() === ST.capovento.line.de,
     'the card shows the line of Capo Vento (de): ' + await line());
  await page.ev('APEX._ms.row = "track"; APEX._ui.renderMain()');
  await page.key('ArrowRight');
  await sleep(400);
  const t2 = await page.ev('APEX._settings.track');
  ok(t2 === 'mesaroja' && await line() === ST.mesaroja.line.de,
     'Right on the track row: the next track, ' + t2 +
         ', and its line: ' + await line());
  await page.ev('APEX._settings.lang = "en"; APEX._ui.renderMain()');
  await sleep(300);
  ok(await line() === ST.mesaroja.line.en, 'en: ' + await line());
  await page.ev(
      'APEX._settings.lang = "de"; APEX._settings.track = "capovento"; APEX._ui.renderMain()');
  await sleep(300);
  // Every track's line, de.
  let all = true;
  for (const id of Object.keys(ST)) {
    await page.ev(
        `APEX._settings.track = ${JSON.stringify(id)}; APEX._ui.renderMain()`);
    if (await line() !== ST[id].line.de) {
      all = false;
      console.log('  mismatch ' + id);
    }
  }
  ok(all, 'every track shows its own line (de)');
  await page.ev('APEX._settings.track = "capovento"; APEX._ui.renderMain()');

  // ---- Sizes.
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await size(w, h);
    for (const lang of ['de', 'en']) {
      for (const id of Object.keys(ST)) {
        await page.ev(`APEX._settings.lang = ${
            JSON.stringify(lang)}; APEX._settings.track = ${
            JSON.stringify(id)}; APEX._ui.renderMain()`);
        const f = JSON.parse(await fit());
        const good = f.whole && f.inCard && f.between && f.wxInView &&
            f.wxClear && f.lines <= 2;
        if (!good) {
          console.log(
              '  ' + w + ' ' + lang + ' ' + id + ' ' + JSON.stringify(f));
        }
        if (!good) bad++;
      }
    }
    await page.ev(
        'APEX._settings.lang = "de"; APEX._settings.track = "capovento"; APEX._ui.renderMain()');
    console.log(
        'ok   ' + w + 'x' + h +
        ': all 14 lines whole, at most two lines, inside the card, between name and picture, the weather row in view and clear (' +
        await fit() + ')');
    await shot('task-14-card-' + (w === 1280 ? '1280' : '1920') + '.png');
  }
  // ---- 640x360: the line is hidden, the weather row in view.
  await size(640, 360);
  const small =
      await page
          .ev(`(() => { const l = document.querySelector('.tk-line'), w = document.querySelector('.mm-weather').getBoundingClientRect(), s = document.querySelector('.act-start').getBoundingClientRect(), c = document.querySelector('.tk-card').getBoundingClientRect();
    return JSON.stringify({ lineShown: !!l && l.getClientRects().length > 0, wxInView: w.top >= 0 && w.bottom <= innerHeight, wxClear: w.top >= c.bottom - 0.5 || w.bottom <= c.top + 0.5, startOk: s.bottom <= innerHeight }); })()`)
          .then(JSON.parse);
  ok(!small.lineShown && small.wxInView && small.wxClear && small.startOk,
     '640x360: the line is hidden (no room), the weather row and START in view (' +
         JSON.stringify(small) + ')');
  await shot('task-14-card-640.png');
  await size(1280, 720);

  // ---- The loading screen after START (Mesa Roja, de): the story, below the
  // bar, clear of the title and the credits; gone with the screen.
  await page.ev(
      'APEX._settings.lang = "de"; APEX._settings.track = "mesaroja"; APEX._ui.renderMain()');
  await manual(false);
  // The test holds the warm-up (its meter and its cap): the screen stays up
  // until window.__go.
  await page.ev(
      'window.__go = false; AX.Warm.CAP_MS = 600000; { const m0 = AX.Warm.meter; AX.Warm.meter = (a, b, c) => { const m = m0(a, b, c); return { frame: (now) => { const r = m.frame(now); return window.__go ? r || m.end(now, "cap") : null; }, end: m.end }; }; } APEX._ui.startFromMenu()');
  try {
    await page.waitFor(
        '!document.getElementById("loading").classList.contains("hidden") && /VORBEREITET/.test(document.getElementById("loadText").textContent)',
        180000);
  } catch (e) {
    console.log(
        '  state: ' +
        await page.ev(
            'JSON.stringify({ s: APEX.state, m: APEX._manual, nr: APEX._noRender, w: APEX._warm, h: document.getElementById("loading").className })'));
    throw e;
  }
  const L = JSON.parse(await page.ev(
      `(() => { const R = (q) => document.getElementById(q).getBoundingClientRect(), s = R('loadStory'), t = document.querySelector('#loading b').getBoundingClientRect(), x = R('loadText'), b = R('loadBar'), c = R('loadCredits'), cs = getComputedStyle(document.getElementById('loadStory'));
    return JSON.stringify({ text: document.getElementById('loadStory').textContent, shown: !document.getElementById('loading').classList.contains('hidden') && s.height > 0, loadText: document.getElementById('loadText').textContent,
      clear: s.top >= x.bottom - 0.5 && s.top >= t.bottom - 0.5 && (c.height === 0 || s.bottom <= c.top + 0.5) && (b.height === 0 || b.bottom <= s.top + 0.5 || b.top >= s.bottom - 0.5), inView: s.left >= 0 && s.right <= innerWidth && s.bottom <= innerHeight, width: s.width, ch: parseFloat(cs.fontSize) * 0.5 }); })()`));
  ok(L.shown && L.text === ST.mesaroja.story.de && L.clear && L.inView,
     'START (Mesa Roja, de): the story is on the loading screen, clear of the title, the text and the bar (' +
         JSON.stringify(L) + ')');
  ok(/VORBEREITET/.test(L.loadText),
     'while WIRD VORBEREITET shows (' + L.loadText + ')');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await page.shot(path.join(shots, 'task-14-loading-1280.png'));
  }
  // A low window: the same, smaller.
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 640, height: 360, deviceScaleFactor: 1, mobile: false});
  await sleep(400);
  const L2 = JSON.parse(await page.ev(
      `(() => { const R = (q) => document.getElementById(q).getBoundingClientRect(), s = R('loadStory'), t = document.querySelector('#loading b').getBoundingClientRect(), x = R('loadText'), c = R('loadCredits'), b = R('loadBar');
    return JSON.stringify({ clear: s.top >= x.bottom - 0.5 && s.top >= t.bottom - 0.5 && (c.height === 0 || s.bottom <= c.top + 0.5) && (b.height === 0 || b.bottom <= s.top + 0.5 || b.top >= s.bottom - 0.5), inView: s.left >= 0 && s.right <= innerWidth && s.top >= 0 && s.bottom <= innerHeight, h: s.height }); })()`));
  ok(L2.clear && L2.inView,
     '640x360: the story is inside the window and clear of the title, the text and the bar (' +
         JSON.stringify(L2) + ')');
  if (shots) await page.shot(path.join(shots, 'task-14-loading-640.png'));
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await page.ev('window.__go = true');
  await page.waitFor(
      'document.getElementById("loading").classList.contains("hidden")', 60000);
  await page.waitFor(
      '(APEX.state === "countdown" || APEX.state === "race") && document.getElementById("loading").classList.contains("hidden")',
      120000);
  ok(await page.ev(
         '(() => { const q = document.getElementById("loadStory"); return q.getClientRects().length === 0 || !q.textContent; })()'),
     'the ride started (' + await page.ev('APEX.state') +
         '): the loading screen is gone and the story with it')
  const errs = page.errors().filter(
      (e) => !/Failed to load resource|favicon|404|offline|\/api\//i.test(e));
  ok(!errs.length,
     'no console errors (' + errs.join(' | ').slice(0, 200) + ')');
} catch (e) {
  console.log('FAIL ' + e.message);
  bad++;
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
