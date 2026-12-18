/**
 * @fileoverview Checks WOCHE in the menu, FAHREN's fourth mode (Task 7 of
 * the weekly challenge plan): its card of the
 * week (the server's week; a card of its own, no row, nothing to pick on it),
 * its list in the right column and on a page of its own, and the week's bike
 * on the stand.
 *
 * Runs the real game in headless Chrome (sound off).
 *
 * The page's clock starts at Saturday 19.12.2026 13:00 UTC (KW 51, whatever
 * day the check runs): localStorage __at sets it; __shift and window.__dt
 * move it.
 *
 * The server is a stand-in inside the page:
 * - /api/challenge answers window.__week, its clock 13 h into the week it
 *   answers (KW 51: Monday 14.12. 12:00 UTC, 'noch 6 T 11 h'), and counts its
 *   asks in window.__asked;
 * - /api/board answers the Pass's ten places (you 4th), no place elsewhere;
 * - /api/config answers;
 * - anything else under /api/ fails as a network error (all of /api/ with
 *   localStorage __offline).
 *
 * Settings: the Pass, the Strada, golden hour, ZEITFAHREN (not in the settings
 * lib.mjs puts back at every load, so a reload keeps a saved WOCHE); a player
 * with a name.
 *
 * Checks (DE unless said):
 * - the modes: ZEITFAHREN WOCHE RENNEN ONLINE (EN: TIME TRIAL WEEKLY RACE
 *   ONLINE; design F), from 1280x720 up each whole and all on one line
 * - keys and pad: Right from ZEITFAHREN is WOCHE; Up / Down walk mode, START,
 *   the corner; Enter opens the week's page, Escape goes back to the mode row;
 *   the pad's Start on the page starts the ride (the loading screen, or the
 *   menu left)
 * - the card (KW 51, week 0): KW 51, CAPO VENTO, the Saetta, KLAR,
 *   noch 6 T 11 h, ERSTE WOCHE DER SAISON, no TESTWOCHE; your own track,
 *   bike and weather untouched, in S and stored; a test week (index -1,
 *   KW 50): TESTWOCHE, TESTWOCHEN ZÄHLEN NICHT, no winner;
 *   week 4: SIEGER KW 1 with the winner's name, time and big emblem
 *   (svg.champ-big.champ-s1), or KEIN SIEGER · WENIGER ALS 3 FAHRER; a real
 *   road's week (Kesselberg): its sources in #mCredits
 * - the card takes no input: a sideways wheel over it leaves the track and
 *   the row alone (over ZEITFAHREN's card it changes the track), a click
 *   leaves the row
 * - the stand (AX.Garage.id): WOCHE with the Saetta's file held shows the
 *   card, the Strada stays; the file in: the Saetta; ZEITFAHREN: the Strada
 *   (by keys, and again by clicks); the end of the week passing: the next
 *   week's bike; a reload in WOCHE with the Saetta's file held: the boot waits
 *   for it, the Saetta at APEX._ready; in a lobby (host and guest) no card,
 *   the host's track and weather, your bike
 * - the list: FAHREN's preview shows the places that fit and DU pinned after
 *   a gap, not scrolling, inside the right column; a click on it opens the
 *   page (the pick still WOCHE): no .pg-row, PLATZ FAHRER HILFEN GERÄT ZEIT,
 *   WOCHENLISTE · KW 51, the DU line, WOCHE at the back arrow, the plain
 *   footer with Esc and no bike filter; 50 places at 1280x720 and 640x360
 *   scroll, the right stick scrolls them and leaves the camera; an empty week
 *   says NOCH KEINE ZEIT IN DIESER WOCHE
 * - available:false: GERADE NICHT VERFÜGBAR, the card still the week's; a
 *   combo without track and bike is refused as an error (the last answer
 *   stays, no exception); offline: the card by the browser's own clock and
 *   DIE WOCHENLISTE GILT NUR ONLINE; New York and a clock two days ahead:
 *   online the server's KW 51 and its time left, offline the browser's own
 *   week
 * - the end of the week passing in the menu (the server still answers the old
 *   week, its clock past the end): asked again exactly once in 3 s, at most
 *   two rebuilds of #mMain, the next week's card, no old places; a failing
 *   ask then: once more, GERADE NICHT VERFÜGBAR; the next week answered: its
 *   list after APEX._week.t = 0 and weekTick()
 * - the layouts at 640x360, 900x600, 1280x720, 1280x580, 1920x600 and
 *   1920x1080 (DE and EN, with a winner and without): the card inside #mLeft,
 *   the preview inside #mRight, nothing over START, no text cut without an
 *   ellipsis, every row Up / Down reaches in view
 * - the week is asked with your public id only; no secret in any request or
 *   log; no exception in the page
 *
 * SHOTS=dir writes week-menu-1280.png, week-menu-640.png and
 * week-page-1280.png.
 *
 *     node tools/ui/week_menu.check.mjs < /dev/null
 *
 * Exits with 1 if a check fails.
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
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'c0ffee12'.repeat(6);
const NAME = 'Tester';
const AT = Date.parse('2026-12-19T13:00:00Z');
const DAY = 86400000;
const PLAYER = {
  apex_online_v1: {id: ME, secret: SECRET, name: NAME},
  __at: String(AT),
};
const SETTINGS = {
  track: 'pass',
  bike: 'strada',
  sky: 'violet',
  lang: 'de',
};
const INIT = `(() => {
  const real = Date.now.bind(Date), r0 = real(), at = +localStorage.getItem('__at') || 0, sh = +localStorage.getItem('__shift') || 0;
  Date.now = () => (at ? at + real() - r0 : real()) + sh + (window.__dt || 0);
  const rf = window.fetch.bind(window); window.__asked = []; window.__urls = []; window.__week = null; window.__fail = false;
  const json = (o) => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const net = () => Promise.reject(new TypeError('Failed to fetch'));
  // n places of a week (yours: me), the first with 3 weekly wins
  window.__rows = (n, me) => Array.from({ length: n }, (_, i) => Object.assign({ place: i + 1, name: 'W' + (i + 1), me: i + 1 === me, time: 80 + i * 0.5, level: ['pro', 'sport', 'easy'][i % 3],
    device: i % 2 ? 'pad' : 'keys', steerAssist: i % 4 === 1, badge: ['alien', 'expert', 'intermediate', 'beginner', null][i % 5] }, i === 0 ? { wins: 3 } : {}));
  // the server's answer from now on: the week of index (x: the answer's other keys; 'off': available:false), its clock 13 h into that week
  window.__setWeek = (index, x) => { const C = AX.Challenge, w = C.at(index), p = index > 0 && C.at(index - 1);
    const body = x === 'off' ? { available: false, week: w } : Object.assign({ available: true, week: w, rows: [], me: null, of: 0, prev: p ? { index: p.index, kw: p.kw, combo: p.combo, of: 0, winner: null } : null }, x);
    window.__week = { srv: w.start + 13 * 3600e3, set: Date.now(), body }; };
  window.fetch = (u, o) => {
    const s = String(u && u.url || u), hold = localStorage.getItem('__hold');
    if (hold && s.includes('assets/bike_' + hold + '.js')) return new Promise((res) => { window.__release = () => res(rf(u, o)); });
    if (!s.includes('/api/')) return rf(u, o);
    window.__urls.push(s);
    if (localStorage.getItem('__offline')) return net();
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/challenge')) {
      window.__asked.push(s); if (window.__fail) return net();
      if (!window.__week) window.__setWeek(0, { rows: window.__rows(30), me: { place: 77, of: 80, time: 99.5 }, of: 80 });
      const w = window.__week; return json(Object.assign({}, w.body, { now: w.srv + (Date.now() - w.set) }));
    }
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track'), pass = track === 'pass';
      const rows = pass ? Array.from({ length: 10 }, (_, i) => ({ place: i + 1, runId: 'b' + i, name: i === 3 ? ${
    JSON.stringify(
        NAME)} : 'B' + (i + 1), me: i === 3, bike: 'strada', weather: 'dry', level: 'pro', device: 'keys', time: 100 + i, when: '2026-12-13', badge: 'expert' })) : [];
      return json({ track, bike: q.get('bike'), riders: rows.length, me: pass ? { place: 4, of: 10, time: 103, runId: 'b3' } : null, rows });
    }
    return net();
  };
})();`;
// KW 51's list: 30 places, you 77th of 80.
const DEF =
    '{ rows: __rows(30), me: { place: 77, of: 80, time: 99.5 }, of: 80 }';
const WIN2 = (name, wins) =>
    `{ rows: __rows(8), of: 8, prev: { index: 3, kw: 1, combo: AX.Challenge.at(3).combo, of: 5, winner: { name: ${
        JSON.stringify(
            name)}, time: 75.432, badge: 'expert', wins: ${wins} } } }`;
// Page helpers (menu_tabs.check.mjs's __t9): start() lists what overlaps
// START's box; cut() lists text cut without an ellipsis, or out of its column
// or the window; seen() says whether the focused row is whole in view.
const T9 = `window.__t9 = {
  vis(e) { if (!e.getClientRects().length) return null; const cs = getComputedStyle(e); if (cs.visibility !== 'visible' || +cs.opacity === 0) return null;
    const r = e.getBoundingClientRect(); let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const ps = getComputedStyle(p); if (+ps.opacity === 0) return null;
      if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') { const q = p.getBoundingClientRect(); x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom); } }
    return x1 - x0 > 0.5 && y1 - y0 > 0.5 ? [x0, y0, x1, y1] : null; },
  name(e) { return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.getAttribute('class') ? '.' + e.getAttribute('class').trim().split(/\\s+/).join('.') : '') + ' "' + (e.textContent || '').trim().slice(0, 24) + '"'; },
  start() { const s = document.querySelector('#mMain .act-start'); if (!s) return ['no START']; const S = s.getBoundingClientRect();
    return [...document.querySelectorAll('#menu *')].filter((e) => e !== s && !s.contains(e) && !e.contains(s)).filter((e) => { const v = this.vis(e);
      return v && v[0] < S.right - 0.5 && v[2] > S.left + 0.5 && v[1] < S.bottom - 0.5 && v[3] > S.top + 0.5; }).map((e) => this.name(e)); },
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
  seen() { const k = APEX._ms.row; let e;
    if (k === 'corner') { const lit = document.querySelectorAll('#mMain .mm-corner.focus span.on'); if (lit.length !== 1) return false; e = lit[0]; }
    else e = document.querySelector('#mMain [data-row="' + k + '"]'); if (!e) return false;
    const v = this.vis(e), r = e.getBoundingClientRect(); return !!v && Math.abs(v[1] - r.top) < 1 && Math.abs(v[3] - r.bottom) < 1 && r.bottom <= innerHeight + 0.5 && r.top >= -0.5; },
};`;
// 'ok' when the box is inside the right column, off START, the corner and the
// left column, with no place cut and not scrolling; else what is wrong
// (fahren_preview.check.mjs's clear).
const CLEAR = (sel) =>
    `(() => { const R = (q) => { const e = document.querySelector(q); return e && e.getBoundingClientRect(); }, b = R(${
        JSON.stringify(
            sel)}), c = R('#mRight'), l = R('#mLeft'), s = R('#mMain .act-start'), k = R('#mMain .mm-corner');
  if (!b) return 'missing'; const hit = (y) => y && b.left < y.right - 0.5 && b.right > y.left + 0.5 && b.top < y.bottom - 0.5 && b.bottom > y.top + 0.5;
  const bad = []; if (b.left < c.left - 0.5 || b.right > c.right + 0.5 || b.bottom > c.bottom + 0.5 || b.top < c.top - 0.5) bad.push('outside the column');
  if (hit(s)) bad.push('over START'); if (hit(k)) bad.push('over the corner'); if (hit(l)) bad.push('over the left column');
  const box = document.querySelector(${
        JSON.stringify(
            sel)}), cut = [...box.querySelectorAll('tr')].filter((r) => r.getBoundingClientRect().bottom > b.bottom + 0.5);
  if (cut.length) bad.push(cut.length + ' places cut'); if (box.scrollHeight > box.clientHeight + 1) bad.push('scrolls');
  return bad.join(', ') || 'ok'; })()`;
const LOBBY4 = `(() => { const L = AX.Online.Lobby;
  const P = (id, name, bike, x) => Object.assign({ id, name, bike, joined: 0, st: 'lobby', ready: false, race: 0, best: null, wet: false, dev: 'keys' }, x);
  const ps = [P('p1', 'Maximilian Huber', 'duetto', { joined: 1, best: 101234, wet: true, dev: 'ps', track: 'pass', laps: 3, sky: 'violet' }), P('p2', 'Wolfgang-Amadeus', 'saetta', { joined: 2, ready: true, best: 99999, wet: true, dev: 'xbox' }),
    P('p3', 'Annegret Schulze', 'duetto', { joined: 3, watch: true, dev: 'switch' }), P('p4', 'Ottokar Brennecke', 'saetta', { joined: 4, dev: 'generic', best: 75500, wet: true })];
  L.status = 'in'; L.code = 'TESTA'; L.meta = Object.assign({}, ps[0]); L.peers = {}; for (const p of ps) L.peers[p.id] = p; APEX._ms.endedRace = 0; APEX._ui.goScr('lobby'); })()`;
const GEN = {
  id: 'Standard Gamepad',
  mapping: 'standard',
  buttons: [],
};
const held = (base, ...idx) => Object.assign({}, base, {
  buttons: Array.from(
      {length: Math.max(...idx) + 1}, (_, i) => (idx.includes(i) ? 1 : 0)),
});
const XB = (axes) => ({
  id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
  mapping: 'standard',
  buttons: new Array(17).fill(0),
  axes,
});
const ready = (pg) => pg.waitFor(
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
    180000);

const srv = await startServer();
let page;
const urls = [];
const logs = [];
const errs = [];
try {
  page = await openGame(
      srv.port,
      {settings: SETTINGS, storage: PLAYER, init: INIT, size: [1280, 720]});
  const size = async (w, h) => {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(300);
  };
  await size(1280, 720);
  await ready(page);
  // The sleep lets the boot's boards come in, one by one.
  const settle = async () => {
    await page.waitFor('AX.Online.up === true && !APEX.nameOpen', 30000);
    await sleep(3200);
    await page.ev(T9);
  };
  await settle();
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
  const shot = async (name) => {
    if (!shots) return;
    fs.mkdirSync(shots, {recursive: true});
    await manual(false);
    await sleep(2500);
    await page.shot(path.join(shots, name));
  };
  const S = (k) => page.ev('APEX._settings.' + k);
  const row = () => page.ev('APEX._ms.row');
  const scr = () => page.ev('APEX._ms.scr');
  const mine = () => page.ev(
      '(() => { const S = APEX._settings, o = JSON.parse(localStorage.getItem("apex3_settings") || "{}"); return [S.track, S.bike, S.sky, o.track, o.bike, o.sky].join(); })()');
  const OWN = 'pass,strada,violet,pass,strada,violet';
  const card = () => page.ev(
      '(() => { const c = document.querySelector("#mMain .wk-card"); return c ? c.textContent : null; })()');
  const prev = () => page.ev(
      '(() => { const b = document.querySelector("#mRight .fb-prev"); return b ? b.textContent : null; })()');
  const modes = () => page.ev(
      '[...document.querySelectorAll("#mMain [data-row=mode] span")].map((s) => s.textContent).join(" ")');
  const stand = () => page.ev('AX.Garage.id');
  // The server answers the week of index from now on (x: its list, or 'off');
  // the week is asked afresh, and this returns once it is in and drawn.
  const setWeek = async (index, x = 'undefined') => {
    await page.waitFor('!APEX._week.loading', 10000);
    await page.ev(`(() => { window.__setWeek(${index}, ${
        x}); APEX._week.t = 0; APEX._ui.renderMain(); })()`);
    await page.waitFor(
        `!APEX._week.loading && APEX._week.j && APEX._week.j.week.index === ${
            index}`,
        10000);
    await sleep(100);
  };
  const collect = async (pg) => {
    urls.push(...pg.requests(), ...(await pg.ev('window.__urls || []')));
    logs.push(...pg.logs());
    errs.push(...pg.errors());
  };

  // ---- the modes
  ok(await S('pick') === 'tt' && await mine() === OWN,
     'it opens on ZEITFAHREN with your Pass, Strada and golden hour (' +
         await S('pick') + ', ' + await mine() + ')');
  ok(await modes() === 'ZEITFAHREN WOCHE RENNEN ONLINE',
     'the modes read ZEITFAHREN WOCHE RENNEN ONLINE (' + await modes() + ')');
  await page.ev('APEX._settings.lang = "en"; APEX._ui.goScr("main")');
  ok(await modes() === 'TIME TRIAL WEEKLY RACE ONLINE',
     'EN: TIME TRIAL WEEKLY RACE ONLINE (' + await modes() + ')');
  for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440]]) {
    await size(w, h);
    for (const lang of ['de', 'en']) {
      const m = await page.ev(`(() => { APEX._settings.lang = ${
          JSON.stringify(
              lang)}; APEX._ui.goScr('main'); const s = [...document.querySelectorAll('#mMain [data-row=mode] span')], t = s.map((e) => Math.round(e.getBoundingClientRect().top));
        return { n: s.length, line: Math.max(...t) - Math.min(...t) <= 1, cut: s.filter((e) => e.scrollWidth > e.clientWidth + 0.5).map((e) => e.textContent + ' ' + e.clientWidth + '/' + e.scrollWidth) }; })()`);
      ok(m.n === 4 && m.line && !m.cut.length,
         w + 'x' + h + ' ' + lang + ': the four modes whole and on one line' +
             (m.cut.length || !m.line ? ' (' + JSON.stringify(m) + ')' : ''));
    }
  }
  await size(1280, 720);
  await page.ev('APEX._settings.lang = "de"; APEX._ui.goScr("main")');

  // ---- keys
  await page.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
  await page.key('ArrowUp');
  ok(await row() === 'mode',
     'Up from START: the mode row (' + await row() + ')');
  await page.key('ArrowRight');
  ok(await S('pick') === 'week' && await scr() === 'main' &&
         await card() !== null,
     'Right from ZEITFAHREN: WOCHE, its card (' + await S('pick') + ')');
  const domRows = await page.ev(
      '[...document.querySelectorAll("#mMain [data-row]")].map((e) => e.dataset.row).join()');
  ok(domRows === 'mode,start,corner' &&
         domRows ===
             await page.ev('AX.MenuNav.rows("fahren", { week: true }).join()'),
     'its rows: mode, START, the corner, as MenuNav.rows(fahren, { week }) (' +
         domRows + ')');
  const walk = [];
  for (const k
           of ['ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp',
               'ArrowUp']) {
    await page.key(k);
    walk.push(await row());
  }
  ok(walk.join() === 'mode,start,corner,corner,start,mode',
     'Up / Down walk mode, START, the corner (' + walk.join() + ')');
  await page.key('Enter');
  ok(await scr() === 'week' && await S('pick') === 'week',
     'Enter on WOCHE: its page (' + await scr() + ')');
  await page.key('Escape');
  ok(await scr() === 'main' && await row() === 'mode',
     'Escape: back on the mode row (' + await scr() + ' / ' + await row() +
         ')');
  ok(await mine() === OWN,
     'WOCHE chosen: your track, bike and weather untouched (' + await mine() +
         ')');
  // The pad's Start on the page starts the ride (between this task and the
  // next one, with your own track and bike).
  await page.ev('APEX._ui.goScr("week")');
  await manual(true);
  await page.pad(GEN);
  await frames(3);
  await page.pad(held(GEN, 9));
  await frames(3);
  const started = await page.ev(
      '!document.getElementById("loading").classList.contains("hidden") || APEX.state !== "menu"');
  await page.pad(null);
  await frames(2);
  ok(started, 'the pad\'s Start on the week\'s page starts the ride');
  await page.ev('APEX._ui.toMenu()');
  await manual(false);
  await page.waitFor(
      'APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      30000);
  ok(await scr() === 'main' && await S('pick') === 'week',
     'back in the menu, WOCHE still chosen');

  // ---- the card
  await setWeek(0, DEF);
  let c = await card();
  const sae = await page.ev('AX.BIKES.saetta.name');
  for (const t
           of ['KW 51', 'CAPO VENTO', sae, 'KLAR', 'noch 6 T 11 h',
               'ERSTE WOCHE DER SAISON']) {
    ok(c && c.includes(t),
       'KW 51: the card says ' + t +
           (c && c.includes(t) ? '' : ' (' + c + ')'));
  }
  ok(c && !c.includes('TESTWOCHE'),
     'KW 51 is week 0: no TESTWOCHE on the card (' + c + ')');
  ok(await mine() === OWN,
     '... and your track, bike and weather are still yours, in S and stored (' +
         await mine() + ')');
  const kinds = await page.ev(
      '(() => { const c = document.querySelector("#mMain .wk-card"); return { cls: c.className, attrs: [...c.querySelectorAll("[data-track], [data-step], [data-row], [data-sky]")].length + (c.closest("[data-row]") ? 1 : 0), map: (c.querySelector("canvas[data-map]") || { dataset: {} }).dataset.map || "", img: !!c.querySelector(".tk-img"), left: !!c.querySelector("[data-wk-left]"), weather: !!document.querySelector("#mMain .mm-weather") }; })()');
  ok(kinds.cls === 'wk-card' && !kinds.attrs && kinds.map === 'capovento' &&
         kinds.img && kinds.left && !kinds.weather,
     'the card: .wk-card, no row, no data-track / data-step, the route of capovento and its picture, [data-wk-left], no weather row (' +
         JSON.stringify(kinds) + ')');
  await setWeek(-1, '{ rows: __rows(3), of: 3 }');
  c = await card();
  ok(c.includes('KW 50') && c.includes('TESTWOCHE') &&
         c.includes('TESTWOCHEN ZÄHLEN NICHT') && !c.includes('SIEGER') &&
         !c.includes('ERSTE WOCHE DER SAISON'),
     'a test week (index -1): KW 50, TESTWOCHE, TESTWOCHEN ZÄHLEN NICHT, no winner (' +
         c + ')');
  await setWeek(4, WIN2('Siegerin', 1));
  c = await card();
  const big = await page.ev(
      '(() => { const s = document.querySelector("#mMain .wk-card svg.champ-big"); return s ? s.getAttribute("class") + " " + Math.round(s.getBoundingClientRect().width) : ""; })()');
  ok(c.includes('SIEGER KW 1') && c.includes('Siegerin') &&
         c.includes('1:15.432') && c.includes('KESSELBERG') &&
         /champ-big champ-s1 \d+/.test(big) && +big.split(' ').pop() >= 24,
     'week 4: SIEGER KW 1, the winner, his time, the week before\'s track, the big emblem (' +
         big + '; ' + c + ')');
  ok(c.includes(
         'KESSELBERG · ' + await page.ev('AX.BIKES.duetto.name') + ' · KLAR'),
     '... its track · bike · weather (' + c + ')');
  await setWeek(4, '{ rows: __rows(2), of: 2 }');
  c = await card();
  ok(c.includes('KEIN SIEGER · WENIGER ALS 3 FAHRER') &&
         !c.includes('SIEGER KW'),
     'week 4 without a winner: KEIN SIEGER · WENIGER ALS 3 FAHRER (' + c + ')');
  // A real road's week: its sources in the credits line (your own track, the
  // Pass, has none).
  const cred = () => page.ev(
      '(() => { const e = document.getElementById("mCredits"); return e.classList.contains("hidden") ? "" : e.textContent; })()');
  await setWeek(3, '{ rows: __rows(4), of: 4 }');
  c = await card();
  const cr = await cred();
  ok(c.includes('KESSELBERG') && /OpenStreetMap/.test(cr) &&
         /Bayerische Vermessungsverwaltung/.test(cr),
     'a Kesselberg week: the card, and its sources in #mCredits (' +
         cr.slice(0, 80) + ')');
  await page.ev('APEX._ms.row = "mode"; APEX._ui.renderMain()');
  await page.key('ArrowLeft');
  ok(await S('pick') === 'tt' && await cred() === '',
     'ZEITFAHREN (the Pass): no credits line (' + await cred() + ')');
  await page.key('ArrowRight');
  await setWeek(0, DEF);

  // ---- the card takes no input: a sideways wheel and a click change nothing
  // (on ZEITFAHREN's card the wheel changes the track)
  const wheel = (sel) =>
      page.ev(`(() => { APEX._ms.wheelT = 0; const e = document.querySelector(${
          JSON.stringify(sel)}), r = e.getBoundingClientRect();
    e.dispatchEvent(new WheelEvent('wheel', { deltaX: 120, deltaY: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); })()`);
  await page.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
  await wheel('#mMain .wk-card');
  ok(await mine() === OWN && await row() === 'start',
     'a sideways wheel over the week\'s card: the track and the row stay (' +
         await mine() + ', ' + await row() + ')');
  await page.ev(
      'document.querySelector("#mMain .wk-card .tk-facts").click(); document.querySelector("#mMain .wk-card").click()');
  ok(await row() === 'start' && await S('pick') === 'week',
     'a click on the week\'s card: the row stays (' + await row() + ')');
  await page.ev('APEX._settings.pick = "tt"; APEX._ui.renderMain()');
  await wheel('#mMain .tk-card');
  ok(await S('track') !== 'pass',
     'the same wheel over ZEITFAHREN\'s card changes the track (' +
         await S('track') + ')');
  // Your Pass again.
  await page.ev(
      '(() => { const o = JSON.parse(localStorage.getItem("apex3_settings")); o.track = APEX._settings.track = "pass"; localStorage.setItem("apex3_settings", JSON.stringify(o)); APEX._ms.row = "mode"; APEX._ui.renderMain(); })()');

  // ---- the stand: the week's bike in WOCHE once its file is in, your own on
  // ZEITFAHREN
  await page.waitFor(
      'AX.BIKE_ORDER.every((id) => AX.Assets.bikeReady(id))', 300000);
  await page.waitFor('AX.Garage.id === "strada"', 20000);
  const stub = (id) => page.ev(`(() => { const A = AX.Assets, id = ${
      JSON.stringify(
          id)}, o = window.__stub = { ready: A.bikeReady, ensure: A.ensureBike };
    o.p = new Promise((r) => { o.res = r; }); A.bikeReady = (b) => (b === id ? false : o.ready(b)); A.ensureBike = (b, f) => (b === id ? o.p : o.ensure(b, f)); })()`);
  const unstub = () => page.ev(
      '(async () => { const A = AX.Assets, o = window.__stub; A.bikeReady = o.ready; A.ensureBike = o.ensure; o.res(); await o.p; await new Promise((r) => setTimeout(r, 0)); })()');
  await stub('saetta');
  await page.key('ArrowRight');
  ok(await S('pick') === 'week' && await card() !== null &&
         await stand() === 'strada',
     'keys, WOCHE with the Saetta\'s file not in: the card, the stand keeps the Strada (' +
         await stand() + ')');
  await unstub();
  ok(await stand() === 'saetta',
     '... its file in: the Saetta on the stand (' + await stand() + ')');
  await page.key('ArrowLeft');
  ok(await S('pick') === 'tt' && await stand() === 'strada',
     'ZEITFAHREN: your Strada again (' + await stand() + ')');
  const pb = await prev();
  ok(/BESTENLISTE/.test(pb) && /B1/.test(pb) && /Tester/.test(pb) &&
         !/WOCHENLISTE|W1/.test(pb),
     'ZEITFAHREN\'s preview: the Pass\'s board (you 4th), not the week\'s list (' +
         pb.slice(0, 60) + ')');
  await stub('saetta');
  await page.ev('document.querySelector("#mMain [data-pick=week]").click()');
  ok(await S('pick') === 'week' && await card() !== null &&
         await stand() === 'strada',
     'a click on WOCHE, the file not in: the card, the Strada stays (' +
         await stand() + ')');
  await unstub();
  ok(await stand() === 'saetta',
     '... its file in: the Saetta (' + await stand() + ')');
  await page.ev('document.querySelector("#mMain [data-pick=tt]").click()');
  ok(await stand() === 'strada',
     'a click on ZEITFAHREN: the Strada (' + await stand() + ')');
  await page.ev('document.querySelector("#mMain [data-pick=week]").click()');
  ok(await stand() === 'saetta', 'WOCHE again: the Saetta');
  // In a lobby (host and guest) WOCHE is not there: no card, the host's track
  // and weather rows, your own bike.
  for (const who of ['host', 'guest']) {
    await page.ev(LOBBY4);
    if (who === 'guest') {
      await page.ev(
          'AX.Online.Lobby.meta = Object.assign({}, AX.Online.Lobby.peers.p2); APEX._ui.renderMain()');
    }
    const L = await page.ev(
        '({ card: !!document.querySelector("#mMain .wk-card"), track: !!document.querySelector("#mMain [data-row=track] .tk-card"), weather: !!document.querySelector("#mMain [data-row=weather] [data-sky]"), stand: AX.Garage.id, bike: APEX._settings.bike, pick: APEX._settings.pick })');
    ok(L.pick === 'week' && !L.card && L.track && L.weather &&
           L.stand === L.bike,
       'a lobby (' + who +
           ') with WOCHE saved: no card, the track and weather rows, your own bike on the stand (' +
           JSON.stringify(L) + ')');
  }
  await page.ev(
      '(() => { const L = AX.Online.Lobby; L.status = "off"; L.code = null; L.meta = null; L.peers = {}; APEX._ui.goScr("main"); })()');
  ok(await card() !== null && await stand() === 'saetta',
     'out of the lobby: the card and the Saetta again (' + await stand() + ')');

  // ---- the list: FAHREN's preview, then its page
  await page.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
  const pv = await page.ev(
      '[...document.querySelectorAll("#mRight .fb-prev tbody tr")].map((r) => r.className.trim() + "|" + r.textContent)');
  ok(pv.length >= 4 && pv.length < 30 && /^p1\|1W11:20\.000$/.test(pv[0]),
     'the preview: some of the week\'s places, the first W1 at 1:20.000 (' +
         pv.length + ': ' + pv[0] + ')');
  ok(pv[pv.length - 2].startsWith('gap') &&
         /^me\|77DU1:39\.500$/.test(pv[pv.length - 1]),
     '... and DU, 77th, pinned after a gap (' + pv.slice(-2).join(' / ') + ')');
  ok(/WOCHENLISTE/.test(await prev()) && /80 Fahrer/.test(await prev()),
     'its head: WOCHENLISTE, 80 Fahrer (' + (await prev()).slice(0, 40) + ')');
  ok(await page.ev(CLEAR('#mRight .fb-prev')) === 'ok',
     'it does not scroll, inside the right column, off START and the corner (' +
         await page.ev(CLEAR('#mRight .fb-prev')) + ')');
  ok(await page.ev(
         '!!document.querySelector("#mRight .fb-prev tbody tr:first-child .emb-slot + .ch-slot img.champ.champ-s3")'),
     'W1\'s three weekly wins right after the emblem\'s slot');
  await page.ev('document.querySelector("#mRight .fb-prev").click()');
  ok(await scr() === 'week' && await S('pick') === 'week',
     'a click on the preview: the week\'s page, WOCHE still chosen (' +
         await scr() + ')');
  const pg = await page.ev(
      `(() => { const t = (q) => (document.querySelector(q) || {}).textContent || ''; return { rows: document.querySelectorAll('#mMain .pg-row').length, th: [...document.querySelectorAll('#mMain .pg-board .bb-thead th')].map((e) => e.textContent).join(' '),
    k: t('#mMain .pg-board .k'), me: t('#mMain .pg-board .bb-me'), places: document.querySelectorAll('#mMain .pg-board .bb-scroll tbody tr').length, tabs: !!document.querySelector('#mMain .bb-tabs'), mid: !!document.querySelector('#mMain .pg-wrap.mid'),
    back: t('#mBack span'), foot: t('#mFoot'), key: (document.querySelector('#mMain .bb-scroll') || { dataset: {} }).dataset.k }; })()`);
  ok(pg.rows === 0 && !pg.tabs && !pg.mid,
     'the page: no row of buttons, no bike tabs, the board\'s room (' +
         JSON.stringify(pg) + ')');
  ok(pg.th === 'PLATZ FAHRER HILFEN GERÄT ZEIT',
     'its header: PLATZ FAHRER HILFEN GERÄT ZEIT (' + pg.th + ')');
  ok(pg.k === 'WOCHENLISTE · KW 51' && pg.places === 30 && pg.key === 'week|0',
     'its head WOCHENLISTE · KW 51, 30 places, the scroll key week|0 (' + pg.k +
         ', ' + pg.places + ', ' + pg.key + ')');
  ok(/DU · Platz 77 von 80/.test(pg.me) && /1:39\.500/.test(pg.me),
     'the DU line: Platz 77 von 80, 1:39.500 (' + pg.me + ')');
  ok(pg.back === 'WOCHE' && /Esc/.test(pg.foot) && !/BIKE/.test(pg.foot),
     'the back arrow WOCHE, the footer with Esc and no bike filter (' +
         pg.back + ' | ' + pg.foot + ')');
  await shot('week-page-1280.png');
  await manual(true);
  await setWeek(
      0, '{ rows: __rows(50), me: { place: 77, of: 80, time: 99.5 }, of: 80 }');
  for (const [w, h] of [[1280, 720], [640, 360]]) {
    await size(w, h);
    await page.ev('APEX._ui.renderMain()');
    const sc = await page.ev(
        '(() => { const s = document.querySelector("#mMain .pg-board .bb-scroll"); return s ? { h: s.scrollHeight, c: s.clientHeight, n: s.querySelectorAll("tbody tr").length } : null; })()');
    ok(sc && sc.n === 50 && sc.h > sc.c + 50,
       w + 'x' + h + ': 50 places scroll in the board (' + JSON.stringify(sc) +
           ')');
    await page.ev('APEX._r.resetClock()');
    await page.pad(XB([0, 0, 0, 0]));
    await frames(5);
    const y0 = await page.ev(
        '[document.querySelector("#mMain .pg-board .bb-scroll").scrollTop, APEX._orbit.pitch]');
    await page.pad(XB([0, 0, 0, 1]));
    await frames(30);
    await page.pad(XB([0, 0, 0, 0]));
    await frames(2);
    const y1 = await page.ev(
        '[document.querySelector("#mMain .pg-board .bb-scroll").scrollTop, APEX._orbit.pitch]');
    ok(y1[0] > y0[0] + 20 && y1[1] === y0[1],
       w + 'x' + h +
           ': the right stick scrolls the places, the camera stays (' + y0 +
           ' -> ' + y1 + ')');
    await page.pad(null);
    await frames(2);
  }
  await size(1280, 720);
  await setWeek(0, '{ rows: [], me: null, of: 0 }');
  ok(/NOCH KEINE ZEIT IN DIESER WOCHE/.test(await page.ev(
         'document.querySelector("#mMain .pg-board").textContent')),
     'an empty week\'s page: NOCH KEINE ZEIT IN DIESER WOCHE');
  await page.key('Escape');
  ok(await scr() === 'main' && await row() === 'mode',
     'Escape: back on the mode row');
  ok(/NOCH KEINE ZEIT IN DIESER WOCHE/.test(await prev()),
     'its preview too (' + await prev() + ')');
  await manual(false);

  // ---- the server without its list (available:false): the card is the
  // week's all the same
  await setWeek(0, '"off"');
  c = await card();
  ok(c.includes('KW 51') && c.includes('CAPO VENTO') && c.includes(sae) &&
         c.includes('GERADE NICHT VERFÜGBAR'),
     'available:false: the card of KW 51 (CAPO VENTO, the Saetta) and GERADE NICHT VERFÜGBAR (' +
         c + ')');
  ok(/GERADE NICHT VERFÜGBAR/.test(await prev()) && !/W1/.test(await prev()),
     '... the preview: GERADE NICHT VERFÜGBAR, no places (' + await prev() +
         ')');
  await setWeek(0, DEF);
  // ---- a malformed answer (the week's combo without its track and bike):
  // refused as an error, like a failed ask. The last answer stays (the card of
  // KW 51, its list in the preview), no exception. Taken as it is, it threw in
  // the card's title and left the menu half drawn.
  const er0 = page.errors().length;
  await page.waitFor('!APEX._week.loading', 10000);
  await page.ev(`(() => { window.__setWeek(0, ${
      DEF}); window.__week.body.week = Object.assign({}, window.__week.body.week, { combo: { sky: 'blue' } }); APEX._week.t = 0; APEX._ui.renderMain(); })()`);
  await sleep(300);
  await page.waitFor('!APEX._week.loading', 10000);
  await sleep(300);
  c = await card();
  const wkErr = await page.ev('APEX._week.err');
  ok(!!c && c.includes('KW 51') && c.includes('CAPO VENTO') &&
         c.includes(sae) && wkErr === 'error' && /W1/.test(await prev()) &&
         page.errors().length === er0,
     'a combo without track and bike: refused as an error (' + wkErr +
         '), the card of KW 51 and the last list, no exception (' + c + ' · ' +
         page.errors().slice(er0).join(' | ') + ')');
  await setWeek(0, DEF);
  await sleep(300);
  await page.waitFor('!APEX._week.loading && !APEX._week.err', 10000);

  // ---- the end of the week passes with the menu open: the page's clock and
  // the server's past the end, the server still on KW 51
  await page.ev(
      `(() => { window.__mo = 0; new MutationObserver((ms) => { for (const m of ms) if (m.addedNodes.length) window.__mo++; }).observe(document.getElementById('mMain'), { childList: true });
    const w = APEX._week.j.week; window.__dt = (window.__dt || 0) + (w.end - (Date.now() + APEX.wkOff)) + 60000; window.__n0 = window.__asked.length; APEX._ui.weekTick(); })()`);
  await sleep(3000);
  let e1 = await page.ev(
      '({ asked: window.__asked.length - window.__n0, mo: window.__mo, kw: APEX._week.j.week.kw })');
  c = await card();
  ok(e1.asked === 1,
     'the end passes: asked again exactly once in 3 s (' + e1.asked + ')');
  ok(e1.mo <= 2, '... #mMain rebuilt at most twice (' + e1.mo + ')');
  ok(e1.kw === 51 && c.includes('KW 52') && c.includes('MESA ROJA') &&
         c.includes(await page.ev('AX.BIKES.terra.name')),
     '... the server still on KW 51, the card on the next week, KW 52 (' + c +
         ')');
  ok(!/W1/.test(await prev()),
     '... no old places in the preview (' + await prev() + ')');
  await page.waitFor('AX.Garage.id === "terra"', 20000).catch(() => {});
  ok(await stand() === 'terra',
     '... the next week\'s bike on the stand (' + await stand() + ')');
  await page.ev(
      'window.__fail = true; window.__n0 = window.__asked.length; window.__mo = 0; APEX._week.t = 0; APEX._ui.weekTick()');
  await sleep(3000);
  e1 = await page.ev(
      '({ asked: window.__asked.length - window.__n0, mo: window.__mo })');
  ok(e1.asked === 1 && /GERADE NICHT VERFÜGBAR/.test(await card()) &&
         /GERADE NICHT VERFÜGBAR/.test(await prev()),
     'it fails: one more ask in 3 s, GERADE NICHT VERFÜGBAR (' + e1.asked +
         ' asks; ' + await prev() + ')');
  await page.ev(
      'window.__fail = false; window.__setWeek(1, { rows: __rows(12), of: 12 }); APEX._week.t = 0; APEX._ui.weekTick()');
  await page
      .waitFor('!APEX._week.loading && APEX._week.j.week.index === 1', 10000)
      .catch(() => {});
  const p1 = await page.ev(
      '[...document.querySelectorAll("#mRight .fb-prev tbody tr")].map((r) => r.textContent)');
  ok(p1.length >= 3 && /^1W1/.test(p1[0]) && (await card()).includes('KW 52'),
     'the next week answered: its list after weekTick (' +
         p1.slice(0, 2).join(' / ') + ')');
  await page.ev('window.__dt = 0');
  await setWeek(0, DEF);
  ok((await card()).includes('KW 51'), 'the clock back: KW 51 again');

  // ---- the layouts (with a winner, a long name and the demon; without one),
  // DE and EN
  for (const [w, h] of [
           [640, 360], [900, 600], [1280, 720], [1280, 580], [1920, 600],
           [1920, 1080]]) {
    await size(w, h);
    for (const [v, x] of [
             ['winner', WIN2('Wolfgang-Amadeus', 9)],
             ['no winner', '{ rows: __rows(2), of: 2 }']]) {
      await setWeek(4, x);
      for (const lang of ['de', 'en']) {
        await page.ev(
            'APEX._settings.lang = "' + lang +
            '"; APEX._ui.goScr("main"); APEX._ms.row = "start"; APEX._ui.renderMain()');
        const tag = w + 'x' + h + ' ' + v + ' ' + lang + ': ';
        const g = await page.ev(
            '(() => { const c = document.querySelector("#mMain .wk-card").getBoundingClientRect(), l = document.getElementById("mLeft").getBoundingClientRect(); return { inside: c.left >= l.left - 0.5 && c.right <= l.right + 0.5 && c.top >= l.top - 0.5 && c.bottom <= l.bottom + 0.5, c: [c.top, c.bottom].map(Math.round), l: [l.top, l.bottom].map(Math.round) }; })()');
        ok(g.inside,
           tag + 'the card inside #mLeft (' + JSON.stringify(g) + ')');
        const cl = await page.ev(CLEAR('#mRight .fb-prev'));
        ok(cl === 'ok', tag + 'the preview inside #mRight (' + cl + ')');
        const st = await page.ev('__t9.start()');
        ok(st.length === 0,
           tag + 'nothing over START' +
               (st.length ? ' (' + st.join(', ') + ')' : ''));
        const cut = await page.ev('__t9.cut()');
        ok(cut.length === 0,
           tag + 'no text cut without an ellipsis, nothing out of its column' +
               (cut.length ? ' (' + cut.join(', ') + ')' : ''));
        const unseen = [];
        for (let i = 0; i < 4; i++) {
          await page.key('ArrowUp');
        }
        for (let i = 0; i < 6; i++) {
          if (!(await page.ev('__t9.seen()'))) unseen.push(await row());
          const r0 = await row();
          await page.key('ArrowDown');
          if (await row() === r0) break;
        }
        ok(unseen.length === 0,
           tag + 'every row Up / Down reaches is in view' +
               (unseen.length ? ' (not: ' + unseen.join(', ') + ')' : ''));
        await page.ev('APEX._ms.row = "start"; APEX._ui.renderMain()');
        if (v === 'winner' && lang === 'de' &&
            (w === 1280 && h === 720 || w === 640)) {
          await shot('week-menu-' + w + '.png');
        }
      }
    }
  }
  await size(1280, 720);
  await page.ev('APEX._settings.lang = "de"; APEX._ui.goScr("main")');

  // ---- offline (no server at all): the card by the browser's own clock, the
  // list online only
  await collect(page);
  await page.ev('localStorage.setItem("__offline", "1")');
  await page.reload();
  await ready(page);
  await sleep(1500);
  let off = await page.ev(
      '(() => { const w = AX.Challenge.week(Date.now()); return { kw: w.kw, track: AX.TRACKS[w.combo.track].name, bike: AX.BIKES[w.combo.bike].name, up: AX.Online.up, pick: APEX._settings.pick }; })()');
  c = await card();
  ok(off.up === false && off.pick === 'week' && c &&
         c.includes('KW ' + off.kw) && c.includes(off.track) &&
         c.includes(off.bike) && c.includes('DIE WOCHENLISTE GILT NUR ONLINE'),
     'offline: the card of the browser\'s week (KW ' + off.kw + ', ' +
         off.track + '), DIE WOCHENLISTE GILT NUR ONLINE (' + c + ')');
  ok(/DIE WOCHENLISTE GILT NUR ONLINE/.test(await prev()),
     '... the preview says so too (' + await prev() + ')');

  // ---- New York, a clock two days ahead: online the server's week and its
  // time left, offline the browser's own
  await collect(page);
  await page.cdp(
      'Emulation.setTimezoneOverride', {timezoneId: 'America/New_York'});
  await page.ev(
      'localStorage.removeItem("__offline"); localStorage.setItem("__shift", String(2 * ' +
      DAY + '))');
  await page.reload();
  await ready(page);
  await page.waitFor('APEX._week.j && !APEX._week.loading', 20000)
      .catch(() => {});
  const loc = await page.ev(
      '(() => { const w = AX.Challenge.week(Date.now()); return { kw: w.kw, tz: new Date(0).getTimezoneOffset(), track: AX.TRACKS[w.combo.track].name }; })()');
  c = await card();
  ok(loc.tz === 300 && loc.kw === 52,
     'New York (UTC-5), the clock two days ahead: the browser alone would say KW ' +
         loc.kw + ' (' + loc.tz + ')');
  ok(c && c.includes('KW 51') && c.includes('CAPO VENTO') &&
         c.includes('noch 6 T 11 h') && !c.includes(loc.track),
     'online: the server\'s KW 51 and its time left, noch 6 T 11 h (' + c +
         ')');
  await collect(page);
  await page.ev('localStorage.setItem("__offline", "1")');
  await page.reload();
  await ready(page);
  await sleep(1500);
  off = await page.ev(
      '(() => { const w = AX.Challenge.week(Date.now()), l = AX.Challenge.left(w.end - Date.now()); return { kw: w.kw, track: AX.TRACKS[w.combo.track].name, left: l.d + " T " + l.h + " h" }; })()');
  c = await card();
  ok(c && off.kw === 52 && c.includes('KW 52') && c.includes(off.track) &&
         c.includes('noch ' + off.left),
     'offline: the browser\'s own week by its own clock, KW 52, ' + off.track +
         ', noch ' + off.left + ' (' + c + ')');
  await collect(page);
  await page.cdp('Emulation.setTimezoneOverride', {timezoneId: ''});
  await page.ev(
      'localStorage.removeItem("__offline"); localStorage.removeItem("__shift")');

  // ---- a reload in WOCHE with the Saetta's file held: the boot waits for it,
  // the Saetta on the stand at APEX._ready
  await page.ev(
      'localStorage.setItem("__hold", AX.Assets.variantOf(AX.BIKES.saetta))');
  await page.reload();
  await page.waitFor('typeof window.__release === "function"', 60000);
  await sleep(2500);
  ok(!(await page.ev('!!(window.APEX && APEX._ready)')),
     'a reload in WOCHE, the Saetta\'s file held: not ready yet (the boot waits for it)');
  await page.ev('localStorage.removeItem("__hold"); window.__release()');
  await page.waitFor('window.APEX && APEX._ready', 120000);
  const at = await page.ev(
      '({ id: AX.Garage.id, pick: APEX._settings.pick, bike: APEX._settings.bike })');
  ok(at.id === 'saetta' && at.pick === 'week' && at.bike === 'strada',
     'the file in: at APEX._ready the Saetta on the stand, your bike still the Strada (' +
         JSON.stringify(at) + ')');

  // ---- health: the week asked with your public id only, no secret anywhere,
  // no exception
  await collect(page);
  const ch = urls.filter((u) => /\/api\/challenge/.test(u));
  ok(ch.length > 0 &&
         ch.every((u) => u.endsWith('/api/challenge?player=' + ME)),
     'the week asked as /api/challenge?player=<your public id> (' + ch.length +
         ' asks, ' + [...new Set(ch)].join(' ') + ')');
  ok(!urls.some((u) => u.includes(SECRET)) &&
         !logs.some((l) => l.includes(SECRET)),
     'no secret in any request or log');
  const ex = errs.filter((e) => /^exception/.test(e));
  ok(ex.length === 0,
     'no exception in the page (' + ex.join(' | ').slice(0, 300) + ')');
} catch (e) {
  bad++;
  console.log('FAIL threw: ' + (e && e.stack || e));
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? 'week_menu: ' + bad + ' FAILED' : 'week_menu: ok');
process.exit(bad ? 1 : 0);
