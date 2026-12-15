/**
 * @fileoverview Checks the main menu's two tabs GARAGE and FAHREN in the real
 * game (headless Chrome, 1280x720 unless a size is named).
 *
 * Tabs (Task 2): the menu opens on FAHREN with START focused. Q / E,
 * PageUp / PageDown and the pad's LB / RB switch the tab. Each tab's rows, in
 * DOM order, are AX.MenuNav.rows of that tab, and Up / Down walks them;
 * Left / Right only changes the focused row's value. START is the same box on
 * both tabs. The footer shows the tab keys (Q E, LB RB on a pad). Enter on
 * START starts; Escape on the solo main screen does nothing.
 *
 * FAHREN's track card (Task 4): one card, nothing of another track in the
 * page; its count "i / 7", route, picture (or the quiet placeholder where
 * assets/tracks/<id>.webp is not there: never fetched, no console error),
 * length, height, best time. The weather row as wide as the card in three
 * equal fields, both inside the left column at every usual window. A guest's
 * card is locked, with the note.
 *
 * GARAGE (Task 5): one bike card, its count "i / n", four bars of one length
 * (GESCHWINDIGKEIT, BESCHLEUNIGUNG, DREHMOMENT, HANDLING, each with its icon)
 * and the bike's weight. A picked bike that is loaded is on the stand at once;
 * one still loading shows its card at once with the loading mark, and the old
 * bike stays on the stand until the file is in. One fast press more than there
 * are bikes ends with the stand on the last pick (not the first). The bike's
 * picture big (2x, >= 0.9 of the card, >= 130 px). The aids in one panel, a
 * label above one bar each, all bars one width and each bar's fields one
 * width, at every usual window. The camera a chooser ‹ VERFOLGER › through
 * its five values.
 *
 * The lobby (Task 7; a lobby of four put into the page, no server): at every
 * usual window each player's row whole inside the right column - state, best,
 * GASTGEBER, device and rank slot whole, a long name or bike cut with an
 * ellipsis (never under 3 em), all four rows in view without scrolling.
 * GARAGE's strip between the columns, below the tabs, its four dots (down to
 * 640 px).
 *
 * Every window size (Task 9): 640x360 up to 2560x1440, both tabs, alone, as
 * host and as guest - START overlaps nothing; from 1100 px the middle band is
 * >= 30 % of the width; no text cut without an ellipsis or out of its column;
 * every row Up / Down reaches is in view; START one width for every label
 * (de, en); LINK KOPIEREN once, in the lobby's head (Left from
 * EINSTELLUNGEN); the lobby's corner EINSTELLUNGEN, STEUERUNG, VERLASSEN (no
 * NAME) whole in the window at 640x360 and 1280x720, settings and controls
 * open from it and Esc comes back to it; no host diamond; device symbols
 * >= 28 px with a mark for Xbox / PlayStation; a watching guest's READY does
 * nothing; the card titles big at 1280; one --col; a resize keeps tab and row.
 *
 * With SHOTS=dir it writes task-2-garage.png, task-2-fahren.png,
 * task-4-fahren-1280.png, task-4-fahren-1920.png, task-5-garage-1280.png,
 * task-5-garage-1920.png, task-5-loading-1280.png and
 * task-9-{solo,host}-{garage,fahren}-{640,1280,1920,2560}.png into dir;
 * SHOTS_ONLY=regex writes only the names it matches. Needs python3 and Chrome
 * (CHROME=<path> if it is not in the usual place; see tools/ui/lib.mjs).
 *
 * Usage:
 *     node tools/ui/menu_tabs.check.mjs
 *     SHOTS=shots SHOTS_ONLY=task-9 node tools/ui/menu_tabs.check.mjs
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep, ROOT} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const only = process.env.SHOTS_ONLY ? new RegExp(process.env.SHOTS_ONLY) : null;
const GEN = {
  id: 'Standard Gamepad',
  mapping: 'standard',
  buttons: [],
};
const held = (base, ...idx) => Object.assign({}, base, {
  buttons: Array.from(
      {length: Math.max(...idx) + 1}, (_, i) => (idx.includes(i) ? 1 : 0)),
});

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de'},
    size: [1280, 720],
  });
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  // Headless Chrome draws only a few frames a second: the check drives the
  // frames itself (as nav.check.mjs does) so that the pad is read.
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
  const frames = (n) => page.ev(
      `(() => { const G = APEX; let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._r.frame(t); } })()`);
  const press = async (st) => {
    await page.pad(st);
    await frames(3);
  };
  const tab = () => page.ev('APEX._ms.tab');
  const row = () => page.ev('APEX._ms.row');
  const domRows = () => page.ev(
      '[...document.querySelectorAll("#mMain [data-row]")].map((e) => e.dataset.row).join()');
  const navRows = (t) =>
      page.ev('AX.MenuNav.rows(' + JSON.stringify(t) + ', {}).join()');
  const focused = () => page.ev(
      '[...document.querySelectorAll("#mMain [data-row].focus")].map((e) => e.dataset.row).join()');
  const tabOn = () => page.ev(
      '[...document.querySelectorAll("#mTabs [data-tab].on")].map((e) => e.dataset.tab).join()');
  const startBox = () => page.ev(
      '(() => { const r = document.querySelector("#mMain .act-start").getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v)).join(); })()');
  const kbds = () => page.ev(
      '[...document.querySelectorAll("#mFoot kbd")].map((k) => k.textContent).join(" ")');
  const shot = async (name) => {
    if (!shots || (only && !only.test(name))) return;
    fs.mkdirSync(shots, {recursive: true});
    await manual(false);
    await sleep(2500);
    await page.shot(path.join(shots, name));
    await manual(true);
  };
  await manual(true);

  // It opens on FAHREN, START focused.
  ok(await tab() === 'fahren' && await row() === 'start',
     'the menu opens on FAHREN with START (' + await tab() + ' / ' +
         await row() + ')');
  ok(await tabOn() === 'fahren',
     '#mTabs: FAHREN is lit (' + await tabOn() + ')');
  ok(await domRows() === await navRows('fahren'),
     'FAHREN: its rows in DOM order are MenuNav.rows (' + await domRows() +
         ')');
  ok(await focused() === 'start',
     'one row focused, START (' + await focused() + ')');
  const tabTexts = await page.ev(
      '[...document.querySelectorAll("#mTabs [data-tab]")].map((e) => e.textContent).join("|")');
  ok(tabTexts === 'GARAGE|FAHREN',
     'the tabs read GARAGE | FAHREN (' + tabTexts + ')');
  const cols = await page.ev(
      '["mLeft", "mRight"].map((id) => { const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().width) : -1; })');
  ok(cols.every((w) => w > 0 && w <= 0.26 * 1280 + 1),
     '#mLeft and #mRight at most 26vw wide (' + cols + ')');
  const kb0 = await kbds();
  ok(/\bQ\b/.test(kb0) && /\bE\b/.test(kb0),
     'the footer shows the tab keys Q E (' + kb0 + ')');
  const box0 = await startBox();
  // The mode and weather labels whole, inside their column, at every usual
  // window (online: four modes, on one line).
  const up0 = await page.ev('AX.Online.up');
  await page.ev('AX.Online.up = true; APEX._ui.renderMain()');
  // Helpers in the page: __cut lists labels cut off or out of their column;
  // __even checks the aid bars' widths (one width for all, one per field
  // within a bar).
  await page.ev(
      `window.__cut = (sel) => [...document.querySelectorAll(sel)].filter((s) => { const c = s.closest('.mm-col').getBoundingClientRect(), r = s.getBoundingClientRect();
      return s.scrollWidth > s.clientWidth + 0.5 || r.left < c.left - 0.5 || r.right > c.right + 0.5; }).map((s) => s.textContent + ' ' + s.clientWidth + '/' + s.scrollWidth);
    window.__even = () => { const col = document.getElementById('mRight').getBoundingClientRect(), W = (e) => Math.round(e.getBoundingClientRect().width * 10) / 10;
      const rows = ['assist', 'tc', 'abs', 'wc', 'eb'].map((k) => document.querySelector('#mMain .as-panel [data-row=' + k + ']'));
      if (rows.some((r) => !r)) return { ok: false, why: 'rows missing' };
      const bars = rows.map((r) => r.querySelectorAll('.seg')), one = bars.every((b) => b.length === 1), w = bars.map((b) => b[0] && W(b[0])), f = bars.map((b) => b[0] ? [...b[0].querySelectorAll('[data-ov]')].map(W) : []);
      const above = rows.every((r) => { const l = r.querySelector('.lab'), s = r.querySelector('.seg'); return l && s && l.getBoundingClientRect().bottom <= s.getBoundingClientRect().top + 0.5; });
      const inside = [...document.querySelectorAll('#mMain .as-panel')].every((p) => { const r = p.getBoundingClientRect(); return r.left >= col.left - 0.5 && r.right <= col.right + 0.5 && r.bottom <= col.bottom + 0.5; });
      const ok = one && above && inside && Math.max(...w) - Math.min(...w) <= 1 && f.every((x) => x.length > 1 && Math.max(...x) - Math.min(...x) <= 1);
      return { ok, w, f, above, inside }; };`);
  ok(await page.ev(
         '[...document.querySelectorAll("#mMain [data-row=mode] [data-pick]")].map((e) => e.dataset.pick).join()') ===
         'tt,week,race,friends',
     'online: four modes, tt, week, race, friends (' +
         await page.ev(
             '[...document.querySelectorAll("#mMain [data-row=mode] [data-pick]")].map((e) => e.dataset.pick).join()') +
         ')');
  await shot('task-2-fahren.png');
  // The longest track name, SCHWARZHORNPASS.
  await page.ev('APEX._settings.track = "pass"');
  // The usual windows, and wide, short ones (the bike's picture capped, the
  // card still inside).
  for (const [w, h] of [
           [1280, 720], [1280, 800], [1280, 1024], [1440, 900], [1512, 982],
           [1920, 1080], [1920, 800], [2560, 1080], [2560, 1440]]) {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(200);
    const cut = await page.ev(
        `(() => { APEX._ui.renderMain(); return [...document.querySelectorAll('#mMain .mm-col .mm-modes span, #mMain .mm-col .mm-weather span, #mMain .mm-weather em, #mMain .tk-facts span, #mMain .tk-facts b, #mMain .tk-name h3')].filter((s) => {
      const c = s.closest('.mm-col').getBoundingClientRect(), r = s.getBoundingClientRect();
      return s.scrollWidth > s.clientWidth || r.left < c.left - 0.5 || r.right > c.right + 0.5; }).map((s) => s.textContent + ' ' + s.clientWidth + '/' + s.scrollWidth); })()`);
    ok(cut.length === 0,
       w + 'x' + h +
           ': every mode, weather and track label whole and inside its column' +
           (cut.length ? ' (' + cut.join(', ') + ')' : ''));
    const line = await page.ev(
        '(() => { const t = [...document.querySelectorAll("#mMain [data-row=mode] span")].map((e) => Math.round(e.getBoundingClientRect().top)); return t.length === 4 && Math.max(...t) - Math.min(...t) <= 1; })()');
    ok(line, w + 'x' + h + ': the four modes share one line');
    const g = await page.ev(
        `(() => { const c = document.querySelector('#mMain .tk-card'), wx = document.querySelector('#mMain .mm-weather'), col = document.getElementById('mLeft'); if (!c || !wx) return null;
      const rc = c.getBoundingClientRect(), rw = wx.getBoundingClientRect(), rl = col.getBoundingClientRect(), f = [...wx.querySelectorAll('[data-sky]')].map((s) => s.getBoundingClientRect().width);
      return { cw: Math.round(rc.width * 10) / 10, ww: Math.round(rw.width * 10) / 10, f: f.map((v) => Math.round(v * 10) / 10), inside: rc.left >= rl.left - 0.5 && rc.right <= rl.right + 0.5 && rw.right <= rl.right + 0.5 && rw.bottom <= rl.bottom + 0.5 && rc.bottom <= rw.top }; })()`);
    ok(!!g && Math.abs(g.cw - g.ww) <= 1 && g.f.length === 3 &&
           Math.max(...g.f) - Math.min(...g.f) <= 1,
       w + 'x' + h +
           ': the weather row as wide as the track card, three equal fields (' +
           JSON.stringify(g) + ')');
    ok(!!g && g.inside,
       w + 'x' + h +
           ': the card, the weather below it, both inside the left column');
    // GARAGE at the same size, every bike (one not loaded yet shows its
    // loading mark): the bike card's and the aids' labels whole, the bars
    // even.
    const gg = await page.ev(
        `(() => { const S = APEX._settings, b0 = S.bike, cut = [], geo = []; APEX._ms.tab = 'garage';
      for (const b of AX.BIKE_ORDER) { S.bike = b; APEX._ui.renderMain(); cut.push(...__cut('#mMain .bk-name h3, #mMain .bk-count, #mMain .bk-kind, #mMain .bk-bars span, #mMain .bk-load, #mMain .as-panel .lab, #mMain .as-panel .seg span, #mMain .as-pick b, #mMain .as-title'));
        const c = document.querySelector('#mMain .bk-card'), l = document.getElementById('mLeft').getBoundingClientRect(), r = c && c.getBoundingClientRect();
        if (!c || r.left < l.left - 0.5 || r.right > l.right + 0.5 || r.bottom > l.bottom + 0.5) cut.push(b + ': the bike card outside the left column'); }
      const ev = __even(); S.bike = b0; APEX._ms.tab = 'fahren'; APEX._ui.renderMain(); return { cut: [...new Set(cut)], ev }; })()`);
    ok(gg.cut.length === 0,
       w + 'x' + h +
           ': GARAGE, every bike: the bike card\'s and the aids\' labels whole and inside their column' +
           (gg.cut.length ? ' (' + gg.cut.join(', ') + ')' : ''));
    ok(gg.ev.ok,
       w + 'x' + h +
           ': GARAGE: the aid bars one width, each bar\'s fields one width, the label above its bar, inside the column (' +
           JSON.stringify(gg.ev) + ')');
  }
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  await page.ev(
      'AX.Online.up = ' + JSON.stringify(up0) +
      '; APEX._settings.track = "waldring"; APEX._ui.renderMain()');

  // The track card (Task 4): one card, nothing of another track, its count;
  // the first track 1 / 7, ArrowLeft from it 7 / 7 (an open road: +N m).
  const card = () => page.ev(
      `(() => { const v = [...document.querySelectorAll('#mMain .tk-card')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; });
    const c = v[0], im = c && c.querySelector('img.tk-img');
    return { n: v.length, id: c ? c.dataset.track : '', ids: [...new Set([...document.querySelectorAll('#mMain [data-track], #mMain [data-map]')].map((e) => e.dataset.track || e.dataset.map))], count: c ? (c.querySelector('.tk-count') || {}).textContent : '',
      text: c ? c.textContent : '', ph: !!(c && c.querySelector('.tk-img.ph')), img: im ? im.naturalWidth : 0, map: c ? (c.querySelector('.tk-map canvas[data-map]') || { width: 0 }).width : 0, locked: !!(c && c.classList.contains('locked')) }; })()`);
  await page.ev(
      'APEX._settings.track = "pass"; APEX._ms.row = "track"; APEX._ui.renderMain()');
  let c = await card();
  ok(c.n === 1 && c.id === 'pass' && c.ids.join() === 'pass',
     'one track card, nothing of another track in the page (' + c.n +
         ' cards, ids ' + c.ids + ')');
  ok(c.count === '1 / 7', 'the first track reads 1 / 7 (' + c.count + ')');
  ok(c.map >= 256, 'the route drawn on a big canvas (' + c.map + ' px)');
  ok(/LÄNGE\s*[\d.]+ km/.test(c.text) && /HÖHE\s*\+?\d+ m/.test(c.text) &&
         c.text.includes('DEINE BESTZEIT'),
     'length, height and DEINE BESTZEIT on the card');
  await page.key('ArrowLeft');
  c = await card();
  ok(c.count === '7 / 7' && c.n === 1 && c.ids.join() === c.id &&
         c.id === 'oberjoch',
     'ArrowLeft from the first: 7 / 7, Oberjoch alone (' + c.count + ', ' +
         c.ids + ')');
  ok(/HÖHE\s*\+\d+ m/.test(c.text), 'an open road\'s height reads +N m');
  await page.key('ArrowRight');
  ok((await card()).count === '1 / 7', 'ArrowRight: 1 / 7 again');
  // The picture, or the placeholder where its file is not there: such a file
  // is never asked for, and nothing goes to the console.
  for (let i = 0; i < 7; i++) {
    c = await card();
    const has = fs.existsSync(path.join(ROOT, 'assets/tracks', c.id + '.webp'));
    if (has) {
      try {
        await page.waitFor(
            '(document.querySelector("#mMain img.tk-img") || {}).naturalWidth > 0',
            5000);
      } catch (e) {
        // The check below reports it.
      }
      c = await card();
    }
    ok(has ? c.img > 0 && !c.ph : c.ph && !c.img,
       c.id + ': ' +
           (has ? 'its picture' :
                  'no picture file: the placeholder .tk-img.ph'));
    await page.key('ArrowRight');
  }
  const asked = page.requests().filter(
      (u) => /assets\/tracks\//.test(u) &&
          !fs.existsSync(path.join(ROOT, new URL(u).pathname)));
  ok(asked.length === 0,
     'no missing picture file was asked for (' + asked.join(', ') + ')');
  // serve.py has no /api: the game's online parts fail to load, as they
  // should.
  const errs = page.errors().filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0,
     'no console error so far, /api aside (' + errs.join(' | ') + ')');
  // A guest (the lobby, not the host): the card locked, with the note.
  await page.ev('APEX._ui.goScr("lobby")');
  c = await card();
  ok(c.n === 1 && c.locked && c.text.includes('WÄHLT DER GASTGEBER'),
     'a guest: the card .locked with WÄHLT DER GASTGEBER');
  await page.ev(
      'APEX._ui.goScr("main"); APEX._ms.row = "start"; APEX._ui.renderMain()');
  await shot('task-4-fahren-1280.png');
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  await page.ev('APEX._ms.row = "track"; APEX._ui.renderMain()');
  await shot('task-4-fahren-1920.png');
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  await page.ev(
      'APEX._settings.track = "waldring"; APEX._ms.row = "start"; APEX._ui.renderMain()');

  // Escape on the solo main screen does nothing.
  await page.key('Escape');
  await sleep(100);
  ok(await page.ev('APEX._ms.scr') === 'main' && await tab() === 'fahren' &&
         await row() === 'start' && await page.ev('APEX.state') === 'menu',
     'Escape on the solo main screen does nothing');

  // Up from START: mode, weather, track; Left on the track changes the
  // track, the row stays.
  await page.key('ArrowUp');
  ok(await row() === 'mode' && await focused() === 'mode',
     'ArrowUp from START: mode');
  await page.key('ArrowUp');
  ok(await row() === 'weather', 'ArrowUp: weather');
  await page.key('ArrowUp');
  ok(await row() === 'track', 'ArrowUp: track');
  await page.key('ArrowUp');
  ok(await row() === 'track', 'ArrowUp on the first row stays there');
  const tr0 = await page.ev('APEX._settings.track');
  await page.key('ArrowLeft');
  const tr1 = await page.ev('APEX._settings.track');
  ok(tr1 !== tr0 && await row() === 'track',
     'ArrowLeft on the track: another track (' + tr0 + ' > ' + tr1 +
         '), the row stays track');
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.track') === tr0,
     'ArrowRight: back to ' + tr0);
  for (let i = 0; i < 3; i++) {
    await page.key('ArrowDown');
  }
  ok(await row() === 'start', 'three times ArrowDown: START again');

  // The tabs by keys: Q, E, PageUp, PageDown.
  await page.key('KeyQ');
  ok(await tab() === 'garage' && await tabOn() === 'garage', 'Q: GARAGE');
  ok(await domRows() === await navRows('garage'),
     'GARAGE: its rows in DOM order are MenuNav.rows (' + await domRows() +
         ')');
  ok(await row() === 'start' && await focused() === 'start',
     'the tab changed, START stays focused');
  ok(await startBox() === box0,
     'START is the same box on both tabs (' + box0 + ' / ' + await startBox() +
         ')');
  await page.key('KeyQ');
  ok(await tab() === 'garage', 'Q on the first tab stays');
  await page.key('KeyE');
  ok(await tab() === 'fahren', 'E: FAHREN');
  await page.key('PageUp');
  ok(await tab() === 'garage', 'PageUp: GARAGE');
  await page.key('PageDown');
  ok(await tab() === 'fahren', 'PageDown: FAHREN');
  // A click on a tab.
  await page.ev('document.querySelector("#mTabs [data-tab=garage]").click()');
  ok(await tab() === 'garage', 'a click on GARAGE');
  await page.ev('document.querySelector("#mTabs [data-tab=fahren]").click()');
  ok(await tab() === 'fahren', 'a click on FAHREN');

  // The pad: LB / RB, and the footer turns to the pad's keys.
  await press(GEN);
  await press(held(GEN, 4));
  ok(await tab() === 'garage', 'pad LB (4): GARAGE');
  await press(GEN);
  await press(held(GEN, 5));
  ok(await tab() === 'fahren', 'pad RB (5): FAHREN');
  await press(GEN);
  await press(held(GEN, 4));
  await press(GEN);
  const kb1 = await kbds();
  ok(kb1.includes('LB') && kb1.includes('RB'),
     'after a pad press the footer shows LB RB (' + kb1 + ')');
  await press(null);
  await page.key('KeyW');

  // GARAGE: Down walks bike, the aids, the camera, START.
  ok(await tab() === 'garage', 'on GARAGE');
  for (let i = 0; i < 9; i++) {
    await page.key('ArrowUp');
  }
  ok(await row() === 'bike', 'ArrowUp to the top: bike');
  const walk = ['bike'];
  for (let i = 0; i < 7; i++) {
    await page.key('ArrowDown');
    walk.push(await row());
  }
  ok(walk.join() === 'bike,assist,tc,abs,wc,eb,cam,start',
     'ArrowDown walks ' + walk.join(' > '));
  ok(await focused() === 'start', '... and START is the focused element');
  // Left / Right on an aid row changes its value.
  await page.key('ArrowUp');
  const c0 = await page.ev('APEX._settings.cam');
  await page.key('ArrowRight');
  const c1 = await page.ev('APEX._settings.cam');
  ok(c1 !== c0 && await row() === 'cam',
     'ArrowRight on the camera: ' + c0 + ' > ' + c1 + ', the row stays');
  await page.key('ArrowLeft');
  ok(await page.ev('APEX._settings.cam') === c0, 'ArrowLeft: back to ' + c0);
  const b0 = await page.ev('APEX._settings.bike');
  for (let i = 0; i < 6; i++) {
    await page.key('ArrowUp');
  }
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.bike') !== b0 && await row() === 'bike',
     'ArrowRight on the bike: another bike');
  await page.key('ArrowLeft');
  ok(await page.ev('APEX._settings.bike') === b0, 'ArrowLeft: back to ' + b0);
  // A click on an aid card focuses its row.
  await page.ev(
      'document.querySelector("#mMain [data-row=abs] [data-ov=\\"1\\"]").click()');
  ok(await row() === 'abs' && await page.ev('APEX._settings.abs') === 1,
     'a click on ABS NUR VORNE: the abs row, abs 1');
  for (let i = 0; i < 4; i++) {
    await page.key('ArrowDown');
  }
  ok(await row() === 'start', 'down to START');

  // GARAGE's bike card (Task 5): one card, nothing of another bike, its
  // count, four bars of one length (GESCHWINDIGKEIT, BESCHLEUNIGUNG,
  // DREHMOMENT, HANDLING).
  const NB = await page.ev('AX.BIKE_ORDER.length');
  const BO = await page.ev('AX.BIKE_ORDER');
  const bk = () => page.ev(
      `(() => { const v = [...document.querySelectorAll('#mMain .bk-card')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; });
    const c = v[0];
    return { n: v.length, id: c ? c.dataset.bike : '', ids: [...new Set([...document.querySelectorAll('#mMain [data-bike]')].map((e) => e.dataset.bike))], count: c ? (c.querySelector('.bk-count') || {}).textContent : '',
      text: c ? c.textContent + ' ' + [...c.querySelectorAll('.bk-bars span')].map((e) => e.title).join(' ') : '', icons: c ? c.querySelectorAll('.bk-bars span svg.bar-i').length : 0, bars: c ? [...c.querySelectorAll('.bk-bars b')].map((b) => Math.round(b.getBoundingClientRect().width * 10) / 10) : [], loading: !!(c && c.classList.contains('loading')),
      garage: AX.Garage.id, bike: APEX._settings.bike }; })()`);
  const bk0 = await page.ev('APEX._settings.bike');
  await page.ev(
      'APEX._settings.bike = AX.BIKE_ORDER[0]; APEX._ms.row = "bike"; APEX._ui.renderMain()');
  let b = await bk();
  ok(b.n === 1 && b.id === BO[0] && b.ids.join() === BO[0],
     'one bike card, nothing of another bike in the page (' + b.n +
         ' cards, ids ' + b.ids + ')');
  ok(b.count === '1 / ' + NB,
     'the first bike reads 1 / ' + NB + ' (' + b.count + ')');
  ok(/GESCHWINDIGKEIT/.test(b.text) && /BESCHLEUNIGUNG/.test(b.text) &&
         /DREHMOMENT/.test(b.text) && /HANDLING/.test(b.text) &&
         b.bars.length === 4 && b.icons === 4 &&
         Math.max(...b.bars) - Math.min(...b.bars) <= 1 && b.bars[0] > 60,
     'four bars of one length, each with its icon (titled GESCHWINDIGKEIT, BESCHLEUNIGUNG, DREHMOMENT, HANDLING) (' +
         b.bars + ')');
  ok(/\d+ kg/.test(b.text),
     'the card names the bike\'s weight (' +
         (b.text.match(/\d+ kg/) || ['none'])[0] + ')');
  // The bike's picture big: nearly the card's inner width, at least 130 px
  // high, drawn sharp (2x), the card clear of the footer (1280x720).
  const pic = await page.ev(
      `(() => { const c = document.querySelector('#mMain .bk-card'), v = c.querySelector('.bk-vis'), cs = getComputedStyle(c), f = document.getElementById('mFoot').getBoundingClientRect();
    const inner = c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), r = v.getBoundingClientRect(), im = v.querySelector('img.bk-side'), cr = c.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), inner: Math.round(inner), img: im ? im.naturalWidth : -1, bottom: Math.round(cr.bottom), foot: Math.round(f.top) }; })()`);
  ok(pic.w >= 0.9 * pic.inner && pic.h >= 130,
     'the bike\'s picture big: ' + pic.w + 'x' + pic.h + ' in a card ' +
         pic.inner + ' px wide inside');
  ok(pic.img >= 720, 'its side view drawn at 2x (' + pic.img + ' px wide)');
  ok(pic.bottom <= pic.foot,
     'the card clear of the footer (card bottom ' + pic.bottom +
         ', footer top ' + pic.foot + ')');
  await page.key('ArrowLeft');
  b = await bk();
  ok(b.n === 1 && b.count === NB + ' / ' + NB && b.id === BO[NB - 1] &&
         b.ids.join() === b.id,
     'ArrowLeft from the first: ' + NB + ' / ' + NB + ', ' + BO[NB - 1] +
         ' alone (' + b.count + ', ' + b.ids + ')');
  await page.ev(
      'document.querySelector("#mMain .bk-card [data-step=\\"1\\"]").click()');
  b = await bk();
  ok(b.count === '1 / ' + NB && await row() === 'bike',
     'a click on the card\'s right chevron: 1 / ' + NB +
         ' again, the bike row');
  // A picked bike whose file is in: on the stand at once (no frame between).
  const nextId = (id, d = 1) => BO[(BO.indexOf(id) + d + NB) % NB];
  await page.waitFor(
      'AX.BIKE_ORDER.every((id) => AX.Assets.bikeReady(id))', 300000);
  await page.waitFor('AX.Garage.id === APEX._settings.bike', 30000);
  const sw = await page.ev(
      `(() => { const t = performance.now(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', key: 'ArrowRight', bubbles: true, cancelable: true }));
    const ms = performance.now() - t; window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight', key: 'ArrowRight', bubbles: true, cancelable: true })); return { ms: Math.round(ms), garage: AX.Garage.id, bike: APEX._settings.bike }; })()`);
  ok(sw.garage === sw.bike && sw.bike === nextId(BO[0]),
     'ArrowRight to a loaded bike: the stand shows it at once (' + sw.garage +
         ' = ' + sw.bike + ', the key took ' + sw.ms + ' ms)');
  ok(!(await bk()).loading, '... and its card has no loading mark');
  // A bike whose file is not in yet: its card at once with the loading mark;
  // the old bike stays until the file is in, then the new one.
  const stub = (id) => page.ev(`(() => { const A = AX.Assets, id = ${
      JSON.stringify(
          id)}, o = window.__stub = { ready: A.bikeReady, ensure: A.ensureBike };
    o.p = new Promise((r) => { o.res = r; }); A.bikeReady = (b) => (b === id ? false : o.ready(b)); A.ensureBike = (b, f) => (b === id ? o.p : o.ensure(b, f)); })()`);
  const unstub = () => page.ev(
      '(async () => { const A = AX.Assets, o = window.__stub; A.bikeReady = o.ready; A.ensureBike = o.ensure; o.res(); await o.p; await new Promise((r) => setTimeout(r, 0)); })()');
  const was = sw.bike;
  const slow = nextId(was);
  await stub(slow);
  await page.key('ArrowRight');
  await frames(5);
  b = await bk();
  ok(b.bike === slow && b.id === slow && b.loading && b.garage === was,
     'a bike still loading: its card at once (' + b.id +
         '), .loading, the stand keeps ' + b.garage);
  ok(/LÄDT/.test(b.text), '... the card says LÄDT');
  await shot('task-5-loading-1280.png');
  await unstub();
  await frames(2);
  b = await bk();
  ok(b.garage === slow && !b.loading,
     'its file in: the stand shows ' + b.garage + ', the loading mark gone');
  // A burst of fast presses, one bike on the way not loaded (its file comes
  // in only after the last press): the stand ends on the last pick.
  // NB + 1 presses over NB bikes: the burst ends one past where it began.
  const late = nextId(slow, 2);
  const end = nextId(slow, NB + 1);
  await stub(late);
  await page.ev(`(() => { for (let i = 0; i < ${
      NB +
      1}; i++) for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'ArrowRight', key: 'ArrowRight', bubbles: true, cancelable: true })); })()`);
  await frames(2);
  b = await bk();
  ok(b.bike === end && b.bike !== slow && b.garage === b.bike && !b.loading,
     (NB + 1) + ' fast ArrowRight: the card and the stand on ' + b.bike +
         ', not the start ' + slow + ' (stand ' + b.garage + ')');
  await unstub();
  await frames(2);
  b = await bk();
  ok(b.garage === b.bike && b.bike === end,
     '... and the late file of ' + late + ' does not take the stand (' +
         b.garage + ')');
  // The rider aids: one panel, a label above one bar each; the camera a
  // chooser ‹ VERFOLGER ›, Left / Right through its five values.
  const ev0 = await page.ev('__even()');
  ok(ev0.ok,
     'the aid bars one width, each bar\'s fields one width (' +
         JSON.stringify(ev0) + ')');
  ok(await page.ev(
         'document.querySelectorAll("#mMain .as-panel").length === 1 && ["assist","tc","abs","wc","eb","cam"].every((k) => !!document.querySelector("#mMain .as-panel [data-row=" + k + "]"))'),
     'one .as-panel holds the rows assist, tc, abs, wc, eb, cam');
  const camTxt = () => page.ev(
      '(() => { const r = document.querySelector("#mMain [data-row=cam]"); return { segs: r.querySelectorAll(".seg, [data-ov]").length, chev: r.querySelectorAll("[data-od]").length, v: (r.querySelector(".as-pick b") || {}).textContent }; })()');
  await page.ev(
      'APEX._settings.cam = "chase"; APEX._ms.row = "cam"; APEX._ui.renderMain()');
  let ct = await camTxt();
  ok(ct.segs === 0 && ct.chev === 2 && ct.v === 'VERFOLGER',
     'the camera: a chooser ‹ VERFOLGER › (' + JSON.stringify(ct) + ')');
  const cams = [];
  for (let i = 0; i < 5; i++) {
    await page.key('ArrowRight');
    cams.push(await page.ev('APEX._settings.cam'));
  }
  ok(new Set(cams).size === 5 && cams[4] === 'chase' && await row() === 'cam',
     'ArrowRight on the camera: five values, back to chase (' +
         cams.join(' > ') + ')');
  ct = await camTxt();
  ok(ct.v === 'VERFOLGER', '... the chooser reads VERFOLGER again');
  await page.ev(
      'document.querySelector("#mMain [data-row=cam] [data-od=\\"-1\\"]").click()');
  ok(await page.ev('APEX._settings.cam') === cams[3],
     'a click on the chooser\'s left arrow: one back (' +
         await page.ev('APEX._settings.cam') + ')');
  await page.ev(
      'document.querySelector("#mMain [data-row=cam] [data-od=\\"1\\"]").click()');
  ok(await page.ev('APEX._settings.cam') === 'chase',
     'its right arrow: chase again');
  const errs5 = page.errors().filter((e) => !/\/api\//.test(e));
  ok(errs5.length === 0,
     'GARAGE: no console error, /api aside (' + errs5.join(' | ') + ')');
  await page.ev('APEX._ms.row = "bike"; APEX._ui.renderMain()');
  await shot('task-5-garage-1280.png');
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  await page.ev('APEX._ui.renderMain()');
  await shot('task-5-garage-1920.png');
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  await page.ev(
      'APEX._settings.bike = ' + JSON.stringify(bk0) +
      '; AX.Garage.setBike(APEX._settings.bike); APEX._ms.row = "start"; APEX._ui.renderMain()');
  // A lobby opened from GARAGE (its START with MULTIPLAYER chosen) shows
  // FAHREN: the code and the players.
  await page.ev('APEX._ui.goScr("lobby")');
  ok(await page.ev('APEX._ms.scr') === 'lobby' && await tab() === 'fahren' &&
         await row() === 'start' &&
         !!(await page.ev('document.querySelector("#mMain .lobby-panel")')),
     'a lobby entered from GARAGE: on FAHREN, START, the lobby panel');
  await page.ev('APEX._ui.goScr("main")');
  await page.key('KeyQ');
  ok(await page.ev('APEX._ms.scr') === 'main' && await tab() === 'garage' &&
         await row() === 'start',
     'back on the main screen, GARAGE, START');
  await shot('task-2-garage.png');

  // The lobby's player list (Task 7): a lobby of four put into the page -
  // long names, the longest bike names, every state.
  await page.ev(
      `(() => { const L = AX.Online.Lobby; window.__lb0 = { status: L.status, code: L.code, meta: L.meta, peers: L.peers };
    const P = (id, name, bike, x) => Object.assign({ id, name, bike, joined: 0, st: 'lobby', ready: false, race: 0, best: null, wet: false, dev: 'keys' }, x);
    const ps = [P('p1', 'Maximilian Huber', 'duetto', { joined: 1, best: 101234, wet: true, dev: 'ps', track: 'waldring', laps: 3, sky: 'violet' }), P('p2', 'Wolfgang-Amadeus', 'saetta', { joined: 2, ready: true, best: 99999, wet: true, dev: 'xbox' }),
      P('p3', 'Annegret Schulze', 'duetto', { joined: 3, watch: true, dev: 'switch' }), P('p4', 'Ottokar Brennecke', 'saetta', { joined: 4, st: 'race', race: 1, dev: 'generic', best: 75500, wet: true })];
    L.status = 'in'; L.code = 'TESTA'; L.meta = Object.assign({}, ps[0]); L.peers = {}; for (const p of ps) L.peers[p.id] = p; APEX._ms.endedRace = 1; APEX._ui.goScr('lobby'); })()`);
  const lbFit = () => page.ev(
      `(() => { const cut = [], col = document.getElementById('mRight').getBoundingClientRect(), em = (e) => parseFloat(getComputedStyle(e).fontSize);
    const rows = [...document.querySelectorAll('#mMain .lobby-panel .lb-pl')];
    if (rows.length !== 4) cut.push(rows.length + ' rows');
    for (const r of rows) {
      for (const sel of ['.lb-state', '.lb-best', '.lb-host', '.lb-dev', '.lb-rank']) for (const e of r.querySelectorAll(sel)) { const b = e.getBoundingClientRect();
        if (e.scrollWidth > e.clientWidth + 0.5 || b.left < col.left - 0.5 || b.right > col.right + 0.5) cut.push(sel + ' ' + e.textContent + ' ' + e.clientWidth + '/' + e.scrollWidth); }
      for (const sel of ['.lb-name', '.lb-bike']) { const e = r.querySelector(sel), b = e.getBoundingClientRect();
        if (b.left < col.left - 0.5 || b.right > col.right + 0.5) cut.push(sel + ' ' + e.textContent + ' outside');
        if (e.scrollWidth > e.clientWidth + 0.5 && (getComputedStyle(e).textOverflow !== 'ellipsis' || e.clientWidth < 3 * em(e))) cut.push(sel + ' ' + e.textContent + ' cut to ' + e.clientWidth + ' px'); }
      if (!r.querySelector('.lb-dev svg')) cut.push('no device symbol: ' + r.querySelector('.lb-name').textContent);
    }
    const ranks = rows.map((r) => Math.round(r.querySelector('.lb-rank').getBoundingClientRect().left)), names = rows.map((r) => Math.round(r.querySelector('.lb-name').getBoundingClientRect().left));
    if (new Set(ranks).size !== 1 || new Set(names).size !== 1) cut.push('the rank slots or names not in one line (' + ranks + ' / ' + names + ')');
    const ls = document.querySelector('#mMain .lb-list'), p = document.querySelector('#mMain .lobby-panel').getBoundingClientRect();
    if (ls.scrollHeight > ls.clientHeight + 1 || p.bottom > col.bottom + 0.5) cut.push('the list does not fit (' + ls.clientHeight + '/' + ls.scrollHeight + ', panel bottom ' + Math.round(p.bottom) + ' > ' + Math.round(col.bottom) + ')');
    for (const e of document.querySelectorAll('#mMain .lobby-panel .k, #mMain .lb-copy, #mMain .lobby-panel h2')) { const b = e.getBoundingClientRect(); if (e.scrollWidth > e.clientWidth + 0.5 || b.right > col.right + 0.5) cut.push(e.textContent + ' cut'); }
    return cut; })()`);
  const stripFit = () => page.ev(
      `(() => { const s = document.querySelector('#mMain .lb-strip'); if (!s) return ['no strip'];
    const b = s.getBoundingClientRect(), t = document.getElementById('mTabs').getBoundingClientRect(), l = document.getElementById('mLeft').getBoundingClientRect(), r = document.getElementById('mRight').getBoundingClientRect(), cut = [];
    if (b.top < t.bottom || b.left < l.right || b.right > r.left) cut.push('the strip overlaps the tabs or a column');
    if (s.querySelectorAll('.lb-dot').length !== 4 || s.scrollWidth > s.clientWidth + 0.5) cut.push('dots ' + s.querySelectorAll('.lb-dot').length + ', ' + s.clientWidth + '/' + s.scrollWidth);
    return cut; })()`);
  for (const [w, h] of [
           [1280, 720], [1280, 800], [1440, 900], [1512, 982], [1920, 1080],
           [2560, 1440]]) {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(200);
    for (const [who, id] of [['host', 'p1'], ['guest', 'p2']]) {
      await page.ev(
          'AX.Online.Lobby.meta = Object.assign({}, AX.Online.Lobby.peers.' +
          id +
          '); APEX._ms.tab = "fahren"; APEX._ms.row = "start"; APEX._ui.renderMain()');
      const cut = await lbFit();
      ok(cut.length === 0,
         w + 'x' + h + ' (' + who +
             '): the lobby\'s four rows whole inside the right column, long names and bikes with an ellipsis' +
             (cut.length ? ' (' + cut.join(', ') + ')' : ''));
    }
    await page.ev('APEX._ms.tab = "garage"; APEX._ui.renderMain()');
    const sc = await stripFit();
    ok(sc.length === 0,
       w + 'x' + h +
           ': GARAGE\'s lobby strip below the tabs, between the columns, four dots' +
           (sc.length ? ' (' + sc.join(', ') + ')' : ''));
  }
  // The strip at narrow windows too: its four dots never spill out of the
  // band between the columns.
  for (const [w, h] of [[900, 600], [800, 600], [640, 360]]) {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(200);
    await page.ev('APEX._ms.tab = "garage"; APEX._ui.renderMain()');
    const sc = await stripFit();
    ok(sc.length === 0,
       w + 'x' + h +
           ': GARAGE\'s lobby strip below the tabs, between the columns, four dots' +
           (sc.length ? ' (' + sc.join(', ') + ')' : ''));
  }
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await sleep(200);

  // Every window size (Task 9): at 640x360, 1280x720, 1920x1080 and 2560x1440
  // (and a narrow, a mid and a wide short one), both tabs, alone and as the
  // lobby's host:
  // - START overlaps nothing else of the menu
  // - from 1100 px on, the band between the columns is >= 30 % of the width
  // - no text cut without an ellipsis, nothing out of its column or the window
  // - every row Up / Down reaches is in view (a long panel scrolls to it)
  // The shots: task-9-{solo,host}-{garage,fahren}-{640,1280,1920,2560}.png
  await page.ev(`window.__t9 = {
    vis(e) { if (!e.getClientRects().length) return null; const cs = getComputedStyle(e); if (cs.visibility !== 'visible' || +cs.opacity === 0) return null;
      const r = e.getBoundingClientRect(); let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const ps = getComputedStyle(p); if (+ps.opacity === 0) return null;
        if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') { const q = p.getBoundingClientRect(); x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom); } }
      return x1 - x0 > 0.5 && y1 - y0 > 0.5 ? [x0, y0, x1, y1] : null; },
    name(e) { return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.getAttribute('class') ? '.' + e.getAttribute('class').trim().split(/\\s+/).join('.') : '') + ' "' + (e.textContent || '').trim().slice(0, 24) + '"'; },
    // what of the menu START's box overlaps (a part scrolled out of its panel does not count)
    start() { const s = document.querySelector('#mMain .act-start'); if (!s) return ['no START']; const S = s.getBoundingClientRect();
      return [...document.querySelectorAll('#menu *')].filter((e) => e !== s && !s.contains(e) && !e.contains(s)).filter((e) => { const v = this.vis(e);
        return v && v[0] < S.right - 0.5 && v[2] > S.left + 0.5 && v[1] < S.bottom - 0.5 && v[3] > S.top + 0.5; }).map((e) => this.name(e)); },
    // a text cut off without an ellipsis, spilling out of its box, out of its column or out of the window (inside a panel that scrolls: only cut / spill)
    cut() { const out = [];
      for (const e of document.querySelectorAll('#mMain *, #mFoot *, #mLegal *')) {
        if (!this.vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const cs = getComputedStyle(e), r = e.getBoundingClientRect(), wide = e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 0.5;
        if (wide && (cs.overflowX === 'visible' || cs.textOverflow !== 'ellipsis')) { out.push('cut ' + this.name(e) + ' ' + e.clientWidth + '/' + e.scrollWidth); continue; }
        let sc = false; for (let p = e.parentElement; p && p.id !== 'mMain'; p = p.parentElement) { const ps = getComputedStyle(p); if (ps.overflowY === 'auto' || ps.overflowY === 'scroll') sc = true; }
        if (sc) continue;
        if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push('off the window ' + this.name(e));
        const col = e.closest('.mm-col'); if (col) { const c = col.getBoundingClientRect(); if (r.left < c.left - 0.5 || r.right > c.right + 0.5 || r.bottom > c.bottom + 0.5) out.push('out of its column ' + this.name(e)); }
      }
      return [...new Set(out)]; },
    // the focused row in view: whole inside the window and inside the panel it scrolls in (the players row: the chosen player)
    seen() { const k = APEX._ms.row; let e;
      if (k === 'corner') { const lit = document.querySelectorAll('#mMain .mm-corner.focus span.on, #mMain .lb-copy.on'); if (lit.length !== 1) return false; e = lit[0]; }      // (the corner: one item lit, and seen)
      else e = document.querySelector('#mMain [data-row="' + k + '"]'); if (!e) return false;
      if (k === 'players') e = e.querySelector('.lb-pl.on') || e;
      const v = this.vis(e), r = e.getBoundingClientRect(); return !!v && Math.abs(v[1] - r.top) < 1 && Math.abs(v[3] - r.bottom) < 1 && r.bottom <= innerHeight + 0.5 && r.top >= -0.5; },
  }`);
  const LOBBY4 = `(() => { const L = AX.Online.Lobby;
    const P = (id, name, bike, x) => Object.assign({ id, name, bike, joined: 0, st: 'lobby', ready: false, race: 0, best: null, wet: false, dev: 'keys' }, x);
    const ps = [P('p1', 'Maximilian Huber', 'duetto', { joined: 1, best: 101234, wet: true, dev: 'ps', track: 'pass', laps: 3, sky: 'violet' }), P('p2', 'Wolfgang-Amadeus', 'saetta', { joined: 2, ready: true, best: 99999, wet: true, dev: 'xbox' }),
      P('p3', 'Annegret Schulze', 'duetto', { joined: 3, watch: true, dev: 'switch' }), P('p4', 'Ottokar Brennecke', 'saetta', { joined: 4, dev: 'generic', best: 75500, wet: true })];
    L.status = 'in'; L.code = 'TESTA'; L.meta = Object.assign({}, ps[0]); L.peers = {}; for (const p of ps) L.peers[p.id] = p; APEX._ms.endedRace = 0; APEX._ui.goScr('lobby'); })()`;
  const as = async (who) => {
    if (who === 'solo') {
      await page.ev('APEX._ui.goScr("main")');
    } else {
      await page.ev(LOBBY4);
      if (who === 'guest') {
        await page.ev(
            'AX.Online.Lobby.meta = Object.assign({}, AX.Online.Lobby.peers.p2); APEX._ui.renderMain()');
      }
    }
  };
  const size = async (w, h) => {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(250);
  };
  // Online, with a name: the corner at its fullest.
  await page.ev(
      'APEX._settings.track = "pass"; AX.Online.up = true; window.__me0 = AX.Online.me; AX.Online.me = { id: "t9", secret: "t9", name: "Wolfgang-Amadeus" }');
  for (const [w, h] of [
           [640, 360], [800, 600], [900, 600], [1100, 700], [1280, 720],
           [1920, 1080], [2560, 1080], [2560, 1440]]) {
    await size(w, h);
    for (const who of ['solo', 'host', 'guest']) {
      await as (who);
      for (const t of ['garage', 'fahren']) {
        await page.ev(
            'APEX._ms.tab = "' + t +
            '"; APEX._ms.row = "start"; APEX._ui.renderMain()');
        const st = await page.ev('__t9.start()');
        const sw = await page.ev(
            '(() => { const s = document.querySelector("#mMain .act-start"); return s.scrollWidth <= s.clientWidth ? "" : s.textContent + " " + s.clientWidth + "/" + s.scrollWidth; })()');
        ok(!sw,
           w + 'x' + h + ' ' + who + ' ' + t + ': START\'s text whole' +
               (sw ? ' (' + sw + ')' : ''));
        ok(st.length === 0,
           w + 'x' + h + ' ' + who + ' ' + t + ': START overlaps nothing' +
               (st.length ? ' (' + st.join(', ') + ')' : ''));
        if (w >= 1100) {
          const band = await page.ev(
              '(() => { const l = document.getElementById("mLeft").getBoundingClientRect(), r = document.getElementById("mRight").getBoundingClientRect(); return Math.round(r.left - l.right); })()');
          ok(band >= 0.3 * w,
             w + 'x' + h + ' ' + who + ' ' + t +
                 ': the band between the columns ' + band + ' px >= 30 % of ' +
                 w);
        }
        const cut = await page.ev('__t9.cut()');
        ok(cut.length === 0,
           w + 'x' + h + ' ' + who + ' ' + t +
               ': no text cut without an ellipsis, nothing out of its column or the window' +
               (cut.length ? ' (' + cut.join(', ') + ')' : ''));
        // Every row Up / Down reaches, in view (from the top row down to the
        // corner).
        const unseen = [];
        for (let i = 0; i < 12; i++) {
          await page.key('ArrowUp');
        }
        for (let i = 0; i < 12; i++) {
          if (!(await page.ev('__t9.seen()'))) unseen.push(await row());
          const r0 = await row();
          await page.key('ArrowDown');
          if (await row() === r0) break;
        }
        ok(unseen.length === 0,
           w + 'x' + h + ' ' + who + ' ' + t +
               ': every row Up / Down reaches is in view' +
               (unseen.length ? ' (not: ' + unseen.join(', ') + ')' : ''));
        await page.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
        const sh = {640: 640, 1280: 1280, 1920: 1920, 2560: 2560}[w];
        if (sh && (w !== 2560 || h === 1440) && who !== 'guest') {
          await shot('task-9-' + who + '-' + t + '-' + sh + '.png');
        }
      }
    }
  }
  await size(1280, 720);
  // START one box whatever it says (START, BEREIT, DOCH NICHT BEREIT,
  // RENNEN ANSEHEN; READY, NOT READY, WATCH RACE), its text whole, the
  // footer's hints beside it.
  for (const [w, h] of [[640, 360], [1024, 768], [1280, 720], [2560, 1440]]) {
    await size(w, h);
    const boxes = [];
    const cuts = [];
    for (const lang of ['de', 'en']) {
      await page.ev(
          'APEX._settings.lang = "' + lang + '"; APEX._ui.goScr("main")');
      const get = () => page.ev(
          '(() => { const s = document.querySelector("#mMain .act-start"), r = s.getBoundingClientRect(), f = document.getElementById("mFoot").getBoundingClientRect(); return { t: s.textContent, w: Math.round(r.width * 10) / 10, cut: s.scrollWidth > s.clientWidth + 0.5, foot: f.width > 0 && f.right > r.left - 8 && f.bottom > r.top }; })()');
      let b = await get();
      boxes.push(b);
      await page.ev(LOBBY4);
      for (const set of ['', 'p2', 'p2 ready', 'p2 race']) {
        await page.ev(`(() => { const L = AX.Online.Lobby, id = ${
            JSON.stringify(
                set.split(' ')[0] ||
                'p1')}; L.meta = Object.assign({}, L.peers[id]); L.meta.ready = ${
            set.includes('ready')}; L.peers.p4.st = ${
            set.includes('race') ? '\'race\'' :
                                   '\'lobby\''}; L.peers.p4.race = ${
            set.includes('race') ?
                1 :
                0}; APEX._ms.tab = 'fahren'; APEX._ui.renderMain(); })()`);
        b = await get();
        boxes.push(b);
      }
    }
    for (const b of boxes) {
      if (b.cut || b.foot) {
        cuts.push(
            b.t + (b.cut ? ' cut' : '') + (b.foot ? ' under the hints' : ''));
      }
    }
    const ws = boxes.map((b) => b.w);
    ok(Math.max(...ws) - Math.min(...ws) <= 0.5,
       w + 'x' + h + ': START one width whatever it says (' +
           boxes.map((b) => b.t + ' ' + b.w).join(', ') + ')');
    ok(cuts.length === 0,
       w + 'x' + h + ': its text whole, the footer\'s hints clear of it' +
           (cuts.length ? ' (' + cuts.join(', ') + ')' : ''));
    await page.ev(
        'APEX._settings.lang = "de"; AX.Online.Lobby.peers.p4.st = "lobby"; AX.Online.Lobby.meta = Object.assign({}, AX.Online.Lobby.peers.p1); APEX._ui.renderMain()');
  }
  await size(1280, 720);
  // The lobby's head: LINK KOPIEREN only there (not in the corner), reached by
  // keys (Left from EINSTELLUNGEN, the corner's first item), and Enter copies.
  // The corner: EINSTELLUNGEN, STEUERUNG, VERLASSEN, VERLASSEN last. No NAME
  // there: a new name under a live presence.
  await page.ev(LOBBY4);
  await page.ev(
      'APEX._ms.tab = "fahren"; APEX._ms.row = "start"; APEX._ui.renderMain()');
  const cornerTxt = () => page.ev(
      '[...document.querySelectorAll("#mMain .mm-corner [data-corner]")].map((e) => e.textContent).join("|")');
  const litC = () => page.ev(
      '(document.querySelector("#mMain .mm-corner span.on") || {}).textContent');
  const footT = () => page.ev('document.getElementById("mFoot").textContent');
  ok(await cornerTxt() === 'EINSTELLUNGEN|STEUERUNG|VERLASSEN',
     'the lobby\'s corner: EINSTELLUNGEN, STEUERUNG, VERLASSEN (' +
         await cornerTxt() + ')');
  ok(await page.ev('document.querySelectorAll("#mMain .lb-copy").length') ===
             1 &&
         await page.ev(
             '[...document.querySelectorAll("#mMain *")].filter((e) => e.children.length === 0 && e.textContent === "LINK KOPIEREN").length') ===
             1,
     'LINK KOPIEREN once, in the panel\'s head');
  await page.key('Escape');
  ok(await row() === 'corner' && await litC() === 'VERLASSEN',
     'Escape: VERLASSEN chosen');
  ok(!(await footT()).includes('LINK KOPIEREN'),
     'on VERLASSEN the footer does not point Left to the link (' +
         await footT() + ')');
  await page.key('ArrowLeft');
  ok(await litC() === 'STEUERUNG', 'Left from VERLASSEN: STEUERUNG');
  await page.key('ArrowLeft');
  ok(await litC() === 'EINSTELLUNGEN' &&
         (await footT()).includes('LINK KOPIEREN'),
     'Left: EINSTELLUNGEN, the footer shows ← LINK KOPIEREN (' + await footT() +
         ')');
  await page.key('ArrowLeft');
  ok(await row() === 'corner' &&
         await page.ev(
             '!!document.querySelector("#mMain .lb-copy.on") && !document.querySelector("#mMain .mm-corner span.on")'),
     'Left from EINSTELLUNGEN: LINK KOPIEREN in the head chosen');
  await page.ev(
      'AX.Online.Lobby.__link = AX.Online.Lobby.link; AX.Online.Lobby.link = () => "copied-link"; APEX._ms.lobbyNote = ""');
  await page.key('Enter');
  await sleep(300);
  ok(/copied-link|Link kopiert/.test(
         await page.ev('document.querySelector("#mMain .lb-msg").textContent')),
     'Enter on it: the link copied (or shown to copy by hand)');
  await page.ev(
      'AX.Online.Lobby.link = AX.Online.Lobby.__link; APEX._ms.lobbyNote = ""');
  await page.key('ArrowRight');
  ok(await litC() === 'EINSTELLUNGEN', 'Right: EINSTELLUNGEN again');
  // The corner's settings and controls in a lobby: Enter opens them, Esc comes
  // back to the lobby's corner on that item, still in the lobby.
  await page.key('Enter');
  ok(await page.ev('APEX._ms.scr') === 'settings',
     'Enter on EINSTELLUNGEN in the lobby: the settings');
  await page.key('Escape');
  ok(await page.ev('APEX._ms.scr') === 'lobby' && await row() === 'corner' &&
         await litC() === 'EINSTELLUNGEN' && await tab() === 'fahren',
     'Esc: back in the lobby\'s corner on EINSTELLUNGEN (' +
         await page.ev('APEX._ms.scr') + ', ' + await litC() + ')');
  await page.key('ArrowRight');
  await page.key('Enter');
  ok(await page.ev('APEX._ms.scr') === 'controls',
     'Right, Enter: the controls');
  await page.ev('document.getElementById("mBack").click()');
  ok(await page.ev('APEX._ms.scr') === 'lobby' && await litC() === 'STEUERUNG',
     'the back arrow: the lobby\'s corner on STEUERUNG (' + await litC() + ')');
  await page.ev(
      '[...document.querySelectorAll("#mMain .mm-corner [data-corner]")].find((e) => e.textContent === "EINSTELLUNGEN").click()');
  ok(await page.ev('APEX._ms.scr') === 'settings',
     'a click on EINSTELLUNGEN: the settings');
  await page.ev('document.querySelector("#mPin .m-item:last-child").click()');
  ok(await page.ev('APEX._ms.scr') === 'lobby',
     'its ZURÜCK: the lobby (' + await page.ev('APEX._ms.scr') + ')');
  // STEUERUNG: after the head's stops (the host's switch, LINK KOPIEREN) and
  // EINSTELLUNGEN.
  await page.ev(
      'APEX._ms.row = "corner"; APEX._ms.corner = APEX._ui.menuItems().filter((it) => ["pub", "copy"].includes(it.id)).length + 1; APEX._ui.renderMain()');
  await page.key('ArrowRight');
  ok(await litC() === 'VERLASSEN', 'Right: VERLASSEN');
  await page.key('KeyQ');
  ok(await tab() === 'garage' && await row() === 'corner' &&
         await litC() === 'VERLASSEN',
     'Q in the corner: GARAGE, VERLASSEN still chosen');
  ok(await cornerTxt() === 'EINSTELLUNGEN|STEUERUNG|VERLASSEN',
     'GARAGE: the same corner (' + await cornerTxt() + ')');
  for (let i = 0; i < 3; i++) {
    await page.key('ArrowLeft');
  }
  ok(await litC() === 'VERLASSEN' &&
         !(await page.ev('document.querySelector("#mMain .lb-copy")')),
     'GARAGE: Left round the corner comes back to VERLASSEN (no head to copy from)');
  // The corner whole in the window, clear of START, the right column ending
  // above it (--corner-h); host and guest, 640x360 and 1280x720.
  for (const [w, h] of [[640, 360], [1280, 720]]) {
    await size(w, h);
    for (const who of ['host', 'guest']) {
      for (const t of ['fahren', 'garage']) {
        await as (who);
        await page.ev(
            'APEX._ms.tab = "' + t +
            '"; APEX._ms.row = "corner"; APEX._ms.corner = 0; APEX._ui.renderMain()');
        const fit = await page.ev(
            `(() => { const c = document.querySelector('#mMain .mm-corner'), cr = c.getBoundingClientRect(), s = document.querySelector('#mMain .act-start').getBoundingClientRect(), r = document.getElementById('mRight').getBoundingClientRect();
        const items = [...c.querySelectorAll('[data-corner]')].map((e) => e.getBoundingClientRect()), inWin = items.every((q) => q.left >= -0.5 && q.top >= -0.5 && q.right <= innerWidth + 0.5 && q.bottom <= innerHeight + 0.5);
        const clear = items.every((q) => q.right <= s.left + 0.5 || q.left >= s.right - 0.5 || q.bottom <= s.top + 0.5 || q.top >= s.bottom - 0.5);
        return { n: items.length, inWin, clear, above: r.bottom <= cr.top + 0.5, cut: [...c.querySelectorAll('[data-corner]')].filter((e) => e.scrollWidth > e.clientWidth + 0.5).length }; })()`);
        ok(fit.n === 3 && fit.inWin && fit.clear && fit.above && fit.cut === 0,
           w + 'x' + h + ' ' + who + ' ' + t +
               ': the lobby corner\'s three items whole in the window, clear of START, the right column above it (' +
               JSON.stringify(fit) + ')');
      }
    }
  }
  await size(1280, 720);
  await page.ev(LOBBY4);
  await page.ev(
      'APEX._ms.tab = "fahren"; APEX._ms.row = "start"; APEX._ui.renderMain()');
  // Down from START into the corner (a guest, the host, alone; MS.corner left
  // on 0 as after a fresh start): the corner item lit at the bottom right
  // (VERLASSEN in a lobby), never the head's LINK KOPIEREN; Enter there does
  // not copy; the footer shows the way to the link.
  for (const who of ['host', 'guest', 'solo']) {
    await as (who);
    await page.ev(
        'APEX._ms.tab = "fahren"; APEX._ms.row = "start"; APEX._ms.corner = 0; APEX._ms.lobbyNote = ""; APEX._ui.renderMain()');
    await page.key('ArrowDown');
    const dn = await page.ev(
        `(() => { const on = document.querySelector('#mMain .mm-corner.focus span.on'); return { row: APEX._ms.row, lit: on ? on.textContent : null, seen: __t9.seen(), copy: !!document.querySelector('#mMain .lb-copy.on'), foot: document.getElementById('mFoot').textContent }; })()`);
    ok(dn.row === 'corner' && dn.lit && dn.seen && !dn.copy &&
           (who === 'solo' || dn.lit === 'VERLASSEN'),
       who + ': Down from START: the corner, ' +
           (who === 'solo' ? 'its item' : 'VERLASSEN') +
           ' lit and seen, LINK KOPIEREN not (' + JSON.stringify(dn) + ')');
    if (who !== 'solo') {
      ok(!dn.foot.includes('LINK KOPIEREN') && dn.foot.includes('VERLASSEN'),
         who +
             ': on VERLASSEN the footer shows the lobby\'s keys, not ← LINK KOPIEREN (' +
             dn.foot + ')');
      await page.key('ArrowLeft');
      await page.key('ArrowLeft');
      const f2 = await page.ev(
          '({ lit: (document.querySelector("#mMain .mm-corner span.on") || {}).textContent, foot: document.getElementById("mFoot").textContent })');
      ok(f2.lit === 'EINSTELLUNGEN' && f2.foot.includes('LINK KOPIEREN'),
         who +
             ': Left twice: EINSTELLUNGEN, the footer shows ← LINK KOPIEREN (' +
             JSON.stringify(f2) + ')');
      await page.key('ArrowRight');
      await page.key('ArrowRight');
      await page.ev(
          '(() => { const L = AX.Online.Lobby; L.__leave = L.leave; L.leave = () => {}; L.__link = L.link; L.link = () => "copied-link"; })()');
      await page.key('Enter');
      const en = await page.ev(
          '({ scr: APEX._ms.scr, note: APEX._ms.lobbyNote || "" })');
      ok(en.scr === 'main' && !/copied-link|kopiert/.test(en.note),
         who + ': Enter there leaves, it does not copy (' + JSON.stringify(en) +
             ')');
      await page.ev(
          '(() => { const L = AX.Online.Lobby; L.leave = L.__leave; L.link = L.__link; })()');
    } else {
      await page.key('Enter');
      ok(await page.ev('APEX._ms.scr') === 'settings' &&
             !(await page.ev('APEX._ms.lobbyNote')),
         'solo: Enter there opens its item (settings), nothing copied');
      await page.key('Escape');
    }
  }
  // 640x360: LINK KOPIEREN (in the lobby panel, which scrolls there) in view
  // when chosen; Enter copies.
  await size(640, 360);
  await page.ev(LOBBY4);
  await page.ev(
      'APEX._ms.tab = "fahren"; APEX._ms.row = "watch"; APEX._ui.renderMain()');
  await page.key('Escape');
  for (let i = 0; i < 3; i++) {
    await page.key('ArrowLeft');
  }
  const c640 = await page.ev(
      '({ seen: __t9.seen(), on: !!document.querySelector("#mMain .lb-copy.on") })');
  ok(c640.on && c640.seen,
     '640x360: Esc, Left x3: LINK KOPIEREN lit and in view (' +
         JSON.stringify(c640) + ')');
  await page.ev(
      'AX.Online.Lobby.__link = AX.Online.Lobby.link; AX.Online.Lobby.link = () => "copied-link"; APEX._ms.lobbyNote = ""');
  await page.key('Enter');
  await sleep(300);
  ok(/copied-link|kopiert/.test(await page.ev('APEX._ms.lobbyNote || ""')),
     '640x360: Enter on it copies');
  await page.ev(
      'AX.Online.Lobby.link = AX.Online.Lobby.__link; APEX._ms.lobbyNote = ""');
  await size(1280, 720);
  await page.ev(LOBBY4);
  await page.ev(
      'APEX._ms.tab = "fahren"; APEX._ms.row = "start"; APEX._ui.renderMain()');
  // The players: no host diamond, the GASTGEBER chip; the device symbols big
  // enough at 1280, and Xbox / PlayStation told apart by a mark.
  const pl = await page.ev(
      `(() => { const rows = [...document.querySelectorAll('#mMain .lb-pl')]; return { marks: rows.filter((r) => /[◆◇]/.test(r.textContent)).length, chip: rows.filter((r) => r.querySelector('.lb-host')).length,
    dev: Object.fromEntries(rows.map((r) => { const d = r.querySelector('.lb-dev'), s = d.querySelector('svg'); return [d.dataset.dev, { w: Math.round(s.getBoundingClientRect().width), mark: (d.querySelector('[data-fam]') || {}).textContent || '' }]; })) }; })()`);
  ok(pl.marks === 0 && pl.chip === 1,
     'no ◆ / ◇ mark, one GASTGEBER chip (' + JSON.stringify(pl) + ')');
  ok(['xbox', 'ps', 'switch', 'generic'].every(
         (d) => pl.dev[d] && pl.dev[d].w >= 28),
     '1280x720: every device symbol at least 28 px wide (' +
         JSON.stringify(pl.dev) + ')');
  ok(pl.dev.xbox.mark && pl.dev.ps.mark && pl.dev.xbox.mark !== pl.dev.ps.mark,
     'Xbox and PlayStation each carry their own family mark (' +
         pl.dev.xbox.mark + ' / ' + pl.dev.ps.mark + ')');
  // A guest who watches: READY (the lobby's 'ready' item) does nothing, as his
  // big button does nothing.
  await page.ev(
      '(() => { const L = AX.Online.Lobby; L.meta = Object.assign({}, L.peers.p3); window.__upd = []; L.__update = L.update; L.update = (o) => { window.__upd.push(o); }; APEX._ui.renderMain(); })()');
  await page.ev('APEX._ui.menuItem("ready")');
  await page.ev(
      'APEX._ui.renderMain(); document.querySelector("#mMain .act-start").click()');
  ok(await page.ev('window.__upd.length') === 0,
     'a watching guest: READY and his big button send nothing (' +
         await page.ev('JSON.stringify(window.__upd)') + ')');
  await page.ev(
      '(() => { const L = AX.Online.Lobby; L.update = L.__update; L.meta = Object.assign({}, L.peers.p1); APEX._ui.renderMain(); })()');
  // The card titles big at 1280: a short name >= 22 px, the longest
  // (SCHWARZHORNPASS) >= 19 px, both whole.
  const ttl = await page.ev(
      `(() => { const o = {}; for (const tr of ['waldring', 'pass']) { APEX._settings.track = tr; APEX._ms.tab = 'fahren'; APEX._ui.renderMain(); const e = document.querySelector('#mMain .tk-name h3'); o[tr] = [parseFloat(getComputedStyle(e).fontSize), e.scrollWidth <= e.clientWidth]; }
    APEX._ms.tab = 'garage'; APEX._ui.renderMain(); const b = document.querySelector('#mMain .bk-name h3'); o.bike = [parseFloat(getComputedStyle(b).fontSize), b.scrollWidth <= b.clientWidth]; APEX._ms.tab = 'fahren'; APEX._ui.renderMain(); return o; })()`);
  ok(ttl.waldring[0] >= 22 && ttl.bike[0] >= 22 && ttl.pass[0] >= 19 &&
         ttl.waldring[1] && ttl.pass[1] && ttl.bike[1],
     '1280x720: the card titles big and whole (' + JSON.stringify(ttl) + ')');
  // The credit line of a bike made from someone else's model (FUMO, TEMPESTA,
  // TERRA: CREDITS.md) whole on the card: on one or two lines, nothing cut,
  // inside the card; at 1280x720 and 640x360, in both languages.
  for (const [w, h] of [[1280, 720], [640, 360]]) {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(200);
    const cr = await page.ev(
        `(() => { const o = {}, S = APEX._settings, b0 = S.bike, l0 = S.lang; APEX._ms.tab = 'garage';
      for (const id of AX.BIKE_ORDER.filter((b) => AX.BIKES[b].credit)) for (const lang of ['de', 'en']) { S.bike = id; S.lang = lang; APEX._ui.renderMain();
        const e = document.querySelector('#mMain .bk-credit'), c = document.querySelector('#mMain .bk-card'); if (!e) { o[id + ' ' + lang] = 'none'; continue; }
        const r = e.getBoundingClientRect(), q = c.getBoundingClientRect(), lh = parseFloat(getComputedStyle(e).lineHeight), lines = Math.round(r.height / lh);
        const bad = e.scrollWidth > e.clientWidth + 0.5 || e.scrollHeight > e.clientHeight + 0.5 || lines > 2 || r.left < q.left - 0.5 || r.right > q.right + 0.5 || r.bottom > q.bottom + 0.5 || e.textContent !== AX.BIKES[id].credit[lang];
        o[id + ' ' + lang] = (bad ? 'BAD ' : '') + lines + ' line(s), ' + Math.round(r.width) + ' px, ' + getComputedStyle(e).fontSize; }
      S.bike = b0; S.lang = l0; APEX._ms.tab = 'fahren'; APEX._ui.renderMain(); return o; })()`);
    ok(Object.keys(cr).length >= 6 &&
           Object.values(cr).every((v) => !/BAD|none/.test(v)),
       w + 'x' + h +
           ': the credit line on the FUMO\'s, the TEMPESTA\'s and the TERRA\'s card whole, on one or two lines, inside the card (' +
           JSON.stringify(cr) + ')');
  }
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  // One --col: the column's width written once in style.css.
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  ok((css.match(/min\(26vw,\s*460px\)/g) || []).length === 1 &&
         /--col:/.test(css),
     'style.css: the column width min(26vw, 460px) written once, as --col (' +
         (css.match(/min\(26vw,\s*460px\)/g) || []).length + 'x)');
  // A resize keeps the tab and the row (1280x720 > 640x360 > 1280x720).
  for (const who of ['solo', 'host']) {
    await as (who);
    await page.ev(
        'APEX._ms.tab = "garage"; APEX._ms.row = "wc"; APEX._ui.renderMain()');
    await size(640, 360);
    const a = [await tab(), await row(), await focused()];
    await size(1280, 720);
    const b2 = [await tab(), await row(), await focused()];
    ok(a.join() === 'garage,wc,wc' && b2.join() === 'garage,wc,wc',
       who + ': a resize to 640x360 and back keeps GARAGE and the row (' + a +
           ' / ' + b2 + ')');
  }
  await page.ev(
      'AX.Online.up = ' + JSON.stringify(up0) +
      '; AX.Online.me = window.__me0; APEX._settings.track = "waldring"');
  await size(1280, 720);
  await page.ev(LOBBY4);
  await page.ev(
      'AX.Online.Lobby.peers.p4.st = "race"; AX.Online.Lobby.peers.p4.race = 1; APEX._ms.endedRace = 1');
  await page.ev(
      '(() => { const L = AX.Online.Lobby, o = window.__lb0; Object.assign(L, o); APEX._ms.endedRace = 0; APEX._ui.goScr("main"); APEX._ms.tab = "garage"; APEX._ms.row = "start"; APEX._ui.renderMain(); })()');
  ok(await page.ev('APEX._ms.scr') === 'main' && await tab() === 'garage' &&
         await row() === 'start' &&
         !(await page.ev('document.querySelector("#mMain .lb-strip")')),
     'the lobby put away: the main screen, GARAGE, START, no strip');

  // START on GARAGE starts the mode chosen on FAHREN.
  await manual(false);
  await page.key('Enter');
  await page.waitFor('APEX.state !== "menu"', 120000);
  ok(await page.ev('APEX.state') !== 'menu',
     'Enter on START: the menu is left (' + await page.ev('APEX.state') + ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
