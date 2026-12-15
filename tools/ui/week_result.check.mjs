/**
 * @fileoverview The week's emblem on a WOCHE ride's results, and WOCHE's name
 * box.
 *
 * Runs the real game in headless Chrome (sound off), 1280 x 720 unless said
 * otherwise. The page's clock starts at Saturday 2026-12-19 13:00 UTC
 * (KW 51). The server is a stand-in inside the page: /api/challenge answers
 * KW 51; /api/run answers window.__run; /api/ranks gives your standing as
 * window.__ranks says it (your wins too); /api/board five rows, yours second;
 * /api/config answers; anything else under /api/ fails as a network error.
 * The player has a name.
 *
 * Checks (German UI):
 * - A counted week answer: beside its line (left of it) the big drawing of
 *   js/champ.js for your wins + 1, its stage's name as the tooltip, and a
 *   small line under the place. Place 1 whole with 'Bleibst du bis Montag
 *   vorn, gehört es dir.'; place 3 faded (opacity about 0.35, grey) with 'Wer
 *   am Montag vorn liegt, bekommt es.'; a test week (the ride's wkTest) faded
 *   on place 1 and 3 with 'TESTWOCHE · ZÄHLT NICHT'. 1 win: the emblem for 2
 *   (SAPHIR); 4 wins: the one for 5 (DIAMANT), its rays standing still.
 * - Not counted (late, off, error, copy, combo): no emblem, no small line.
 * - Its size: 48 to 56 px tall at 1280 x 720, smaller at 640 x 360. At
 *   640 x 360, 900 x 500 and 1280 x 720 (with and without a photo beside it)
 *   the buttons stay on screen and nothing overlaps: the emblem and its lines
 *   do not cover the buttons or the lines above and below, the results'
 *   scroll box ends above the buttons, and the week's line scrolled into it
 *   is whole in it.
 * - WOCHE's START without a name: the name box with the usual hint; Esc
 *   closes it and nothing rides (G.state menu, G.week null).
 * - No secret in any request or log, no exception or console error in the
 *   page.
 *
 *     node tools/ui/week_result.check.mjs < /dev/null
 *
 * Exits 1 if a check fails. SHOTS=dir writes wres-p1-1280.png,
 * wres-p1-640.png, wres-p3-1280.png (the results) and wname-1280.png (the
 * name box after START).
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
if (shots) fs.mkdirSync(shots, {recursive: true});
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'c0ffee12'.repeat(6);
const NAME = 'Tester';
const AT = Date.parse('2026-12-19T13:00:00Z');
const INIT = `(() => {
  const real = Date.now.bind(Date), r0 = real(), at = +localStorage.getItem('__at') || 0;
  Date.now = () => (at ? at + real() - r0 : real());
  try { sessionStorage.setItem('apex_name_asked', '1'); } catch (e) { /* (no welcome box) */ }
  const rf = window.fetch.bind(window); window.__urls = []; window.__run = null;
  window.__ranks = { badge: 'intermediate', tiers: {}, bests: {} };
  const res = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }), json = (o, st) => Promise.resolve(res(o, st));
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (!s.includes('/api/')) return rf(u, o);
    window.__urls.push(s);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/challenge')) { const w = AX.Challenge.at(-2); return json({ available: true, week: w, rows: [], me: null, of: 0, prev: null, now: w.start + 13 * 3600e3 + (Date.now() - ${
    AT}) }); }
    if (s.includes('/api/run')) return window.__run ? json(window.__run) : json({ error: 'no answer set' }, 500);
    if (s.includes('/api/ranks')) { const ids = (new URL(s, location.href).searchParams.get('ids') || '').split(','), players = {};
      for (const id of ids) if (AX.Online.me && id === AX.Online.me.id) players[id] = Object.assign({ name: AX.Online.me.name }, JSON.parse(JSON.stringify(window.__ranks)));
      return json({ players }); }
    if (s.includes('/api/board')) { const q = new URL(s, location.href).searchParams, me = AX.Online.me ? AX.Online.me.name : 'Tester';
      const rows = [['Kurvenkönig', 'saetta', 92.412], [me, 'saetta', 93.004], ['Lena R.', 'tempesta', 93.871], ['moto_max', 'duetto', 94.215], ['Feierabendrunde', 'strada', 95.502]]
        .map(([name, bike, time], i) => ({ place: i + 1, name, me: i === 1, bike, weather: 'dry', time }));
      return json({ track: q.get('track'), bike: q.get('bike'), riders: 5, me: { place: 2 }, rows }); }
    return Promise.reject(new TypeError('Failed to fetch'));
  };
})();`;
const TAPE =
    `({ n: 24, inp: new Array(144).fill(0), fl: new Array(24).fill(0), st: new Array(120).fill(0), ev: [], snap: { x: 0 }, level: 'pro', elec0: { tc: 1, abs: 1, wc: 1, eb: 1 } })`;
const ready = (pg) => pg.waitFor(
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
    180000);
const HOLD = 'Bleibst du bis Montag vorn, gehört es dir.';
const CHASE = 'Wer am Montag vorn liegt, bekommt es.';
const TESTL = 'TESTWOCHE · ZÄHLT NICHT';

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {lang: 'de', pick: 'week'},
    storage: {
      apex_online_v1: {id: ME, secret: SECRET, name: NAME},
      __at: String(AT),
    },
    init: INIT,
    size: [1280, 720],
  });
  await ready(page);
  await page.waitFor(
      'AX.Online.up === true && APEX._week.j && !APEX._week.loading', 30000);
  const size = async (w, h) => {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(500);
  };
  await size(1280, 720);
  const M = await page.ev('AX.Medals.times("saetta", "pass")');
  const T1 = Math.round((M.g - 0.2) * 1000) / 1000;
  const W5 = await page.ev(
      '(() => { const w = AX.Challenge.at(5); return { index: w.index, kw: w.kw, test: w.test, combo: w.combo }; })()');
  const toMenu = async () => {
    await page.ev('APEX._ui.toMenu()');
    await page.waitFor(
        'APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
        30000);
  };
  // A WOCHE run's results, read back: wk is the server's week answer; options
  // wins: your wins before it (null: none sent), test: the ride's test flag,
  // improved: a new best (the moment above the line plays too).
  const results =
      async (wk, {wins = null, test = false, improved = false} = {}) => {
    const run = Object.assign(
        {
          ok: true,
          time: T1,
          kept: true,
          improved,
          best: Math.round(T1 * 1000),
          runId: 'r1',
          snaps: 2,
          rank: {place: 2, of: 5},
          rankAll: {place: 2, of: 5},
        },
        {week: wk});
    const mine = Object.assign(
        {badge: 'intermediate', tiers: {pass: 's'}, bests: {}, t: Date.now()},
        wins == null ? {} : {wins, lastWin: 3});
    const ranks = Object.assign(
        {badge: 'intermediate', tiers: {pass: improved ? 'g' : 's'}, bests: {}},
        wins == null ? {} : {wins, lastWin: 3});
    await page.ev(`(() => { APEX.week = ${
        JSON.stringify(Object.assign({}, W5, {test}))}; AX.Online.mine = ${
        JSON.stringify(mine)}; window.__ranks = ${
        JSON.stringify(ranks)}; window.__run = ${JSON.stringify(run)};
      APEX.lastFinish = ${T1}; APEX.prevBestT = ${
        improved ?
            T1 + 1 :
            T1 - 0.5}; APEX.subArgs = { track: 'pass', bike: 'saetta', time: ${
        T1}, tape: ${TAPE}, week: 5, wkTest: ${test} }; APEX.sub = null;
      document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); APEX._ui.submitRun(); })()`);
    await page.waitFor('APEX.sub && APEX.sub.state === "ok"', 15000);
    if (improved) {
      await page.waitFor('document.querySelector("#resOnline .res-up")', 10000)
          .catch(() => {});
    }
    await page.waitFor('document.querySelector("#resOnline table.board")', 5000)
        .catch(() => {});
    // Let the moment's 1.2 s play out.
    await sleep(1500);
    return page.ev(
        `(() => { const on = document.getElementById('resOnline'), r = on.querySelector('.res-wk'), svg = r && r.querySelector('svg.champ-big'), cs = svg && getComputedStyle(svg), rays = r && r.querySelector('.ch-rays');
      const box = r && r.querySelector('.wk-emb').getBoundingClientRect(), txt = r && r.querySelector('.wk-rt').getBoundingClientRect();
      return { text: on.textContent, has: !!r, dim: !!r && r.classList.contains('dim'), cls: svg ? svg.getAttribute('class') : '', n: svg ? svg.querySelector('text').textContent : '',
        title: r ? r.querySelector('.wk-emb').getAttribute('title') : '', small: r ? r.querySelector('.wk-rt i').textContent : '', place: r ? r.querySelector('.wk-rt > span').textContent : '',
        opacity: cs ? +cs.opacity : null, filter: cs ? cs.filter : '', rays: rays ? getComputedStyle(rays).animationName : null, anim: svg ? [...r.querySelectorAll('*')].filter((e) => getComputedStyle(e).animationName !== 'none').length : 0,
        h: box ? box.height : 0, left: box && txt ? box.right <= txt.left : false, champs: on.querySelectorAll('svg.champ-big').length }; })()`);
  };
  // The layout: nothing of the week's line overlaps the buttons or its
  // neighbours, the buttons are on screen, the scroll box ends above them.
  // The results' body scrolls in a small window: the week's line is scrolled
  // into it first (as the rider would), then it must be whole in it.
  const layout = () => page.ev(
      `(() => { const R = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const wk = document.querySelector('#resOnline .res-wk'); if (wk) wk.scrollIntoView({ block: 'center' });
    const btns = [...document.querySelectorAll('#rList .m-item')].map(R), body = R(document.querySelector('#results .res-body'));
    const parts = wk ? [wk.querySelector('.wk-emb'), wk.querySelector('.wk-rt > span'), wk.querySelector('.wk-rt i')].map(R) : [];
    const sibs = wk ? [wk.previousElementSibling, wk.nextElementSibling].filter(Boolean).map(R) : [];
    const photo = document.querySelector('#results .photo-card'), pr = photo ? R(photo) : null;
    return { btns: btns.length, onScreen: btns.every((b) => b.top >= 0 && b.bottom <= innerHeight + 0.5 && b.left >= 0 && b.right <= innerWidth + 0.5),
      btnHit: parts.some((p) => btns.some((b) => hit(p, b))), sibHit: parts.some((p) => sibs.some((s) => hit(p, s))), inner: parts.length === 3 && !hit(parts[0], parts[1]) && !hit(parts[0], parts[2]) && !hit(parts[1], parts[2]),
      photoHit: !!pr && parts.some((p) => hit(p, pr)), bodyAbove: btns.every((b) => body.bottom <= b.top + 0.5), h: parts.length ? parts[0].height : 0,
      inBody: parts.every((p) => p.top >= body.top - 0.5 && p.bottom <= body.bottom + 0.5) }; })()`);

  // ---- Place 1, no wins yet: the emblem for 1 (SMARAGD), whole.
  let r = await results(
      {
        index: 5,
        counted: true,
        improved: true,
        best: Math.round(T1 * 1000),
        place: 1,
        of: 4,
      },
      {improved: true});
  ok(r.has && !r.dim && r.cls === 'champ-big champ-s1' && r.n === '1' &&
         r.title === 'SMARAGD' && r.left,
     'place 1, no wins: the big emblem for 1 left of the line, SMARAGD as its tooltip, not faded (' +
         JSON.stringify({cls: r.cls, n: r.n, title: r.title, dim: r.dim}) +
         ')');
  ok(r.place === 'PLATZ 1 DER WOCHE' && r.small === HOLD && r.opacity === 1,
     '... the line keeps PLATZ 1 DER WOCHE, under it ' + HOLD +
         ', full strength (' + r.small + ', ' + r.opacity + ')');
  ok(r.h >= 48 && r.h <= 56,
     '... 48 to 56 px tall at 1280 x 720 (' + r.h + ')');
  ok(r.anim === 0, '... no animation in it (' + r.anim + ')');
  if (shots) await page.shot(path.join(shots, 'wres-p1-1280.png'));
  let L = await layout();
  ok(L.btns >= 2 && L.onScreen && !L.btnHit && !L.sibHit && L.inner &&
         L.bodyAbove && L.inBody,
     '1280 x 720: the buttons on screen, nothing overlaps (' +
         JSON.stringify(L) + ')');
  for (const [w, h] of [[900, 500], [640, 360]]) {
    await size(w, h);
    await page.ev('APEX._ui.renderSub()');
    await sleep(300);
    L = await layout();
    ok(L.btns >= 2 && L.onScreen && !L.btnHit && !L.sibHit && L.inner &&
           L.bodyAbove && L.inBody && L.h < 48 && L.h >= 24,
       w + ' x ' + h + ': the emblem smaller (' + L.h +
           ' px), the buttons on screen, nothing overlaps (' +
           JSON.stringify(L) + ')');
    if (shots && w === 640) {
      await page.shot(path.join(shots, 'wres-p1-640.png'));
    }
  }
  // With a photo beside it (a circuit's photo point): the same.
  await page.ev(
      `(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#556'; g.fillRect(0, 0, 1600, 900);
    const el = document.createElement('div'); el.className = 'photo-card'; el.innerHTML = '<img alt="" src="' + c.toDataURL('image/jpeg', 0.6) + '"><a class="photo-dl" href="#">FOTO SPEICHERN</a>'; document.querySelector('#results .photo-slot').appendChild(el); })()`);
  for (const [w, h] of [[1280, 720], [900, 500], [640, 360]]) {
    await size(w, h);
    await sleep(300);
    L = await layout();
    ok(L.onScreen && !L.btnHit && !L.sibHit && !L.photoHit && L.bodyAbove &&
           L.inBody,
       'with a photo, ' + w + ' x ' + h +
           ': the buttons on screen, nothing overlaps (' + JSON.stringify(L) +
           ')');
  }
  await size(1280, 720);
  await toMenu();

  // ---- Place 3 of 9: faded, the other line.
  r = await results(
      {index: 5, counted: true, improved: false, best: 80000, place: 3, of: 9});
  ok(r.has && r.dim && r.cls === 'champ-big champ-s1' && r.n === '1' &&
         r.place === 'WOCHE · Platz 3 von 9' && r.small === CHASE,
     'place 3 of 9: the emblem for 1, WOCHE · Platz 3 von 9, under it ' +
         CHASE + ' (' +
         JSON.stringify({n: r.n, place: r.place, small: r.small}) + ')');
  ok(r.opacity > 0.25 && r.opacity < 0.45 && /grayscale/.test(r.filter),
     '... faded: opacity about 0.35, grey (' + r.opacity + ', ' + r.filter +
         ')');
  if (shots) await page.shot(path.join(shots, 'wres-p3-1280.png'));
  L = await layout();
  ok(L.onScreen && !L.btnHit && !L.sibHit && L.inner && L.bodyAbove && L.inBody,
     '... 1280 x 720: nothing overlaps (' + JSON.stringify(L) + ')');
  await toMenu();

  // ---- A test week: faded on every place, the test line.
  for (const pl of [1, 3]) {
    r = await results(
        {
          index: 5,
          counted: true,
          improved: false,
          best: 80000,
          place: pl,
          of: 9,
        },
        {test: true});
    ok(r.has && r.dim && r.opacity < 0.45 && r.small === TESTL &&
           r.place ===
               (pl === 1 ? 'PLATZ 1 DER WOCHE' : 'WOCHE · Platz 3 von 9'),
       'a test week, place ' + pl + ': faded, ' + TESTL + ' (' +
           JSON.stringify({dim: r.dim, opacity: r.opacity, small: r.small}) +
           ')');
    await toMenu();
  }

  // ---- Your wins: 1 win, the emblem for 2; 4 wins, the one for 5 (its rays
  // still).
  r = await results(
      {index: 5, counted: true, improved: false, best: 80000, place: 1, of: 4},
      {wins: 1});
  ok(r.has && !r.dim && r.n === '2' && r.cls === 'champ-big champ-s2' &&
         r.title === 'SAPHIR' && r.small === HOLD,
     '1 win, place 1: the emblem for 2, SAPHIR (' +
         JSON.stringify({n: r.n, cls: r.cls, title: r.title}) + ')');
  await toMenu();
  r = await results(
      {index: 5, counted: true, improved: false, best: 80000, place: 2, of: 4},
      {wins: 4});
  ok(r.has && r.dim && r.n === '5' && r.cls === 'champ-big champ-s4' &&
         r.title === 'DIAMANT' && r.rays === 'none' && r.anim === 0,
     '4 wins, place 2: the faded emblem for 5, DIAMANT, its rays standing still (' +
         JSON.stringify(
             {n: r.n, cls: r.cls, title: r.title, rays: r.rays, anim: r.anim}) +
         ')');
  await toMenu();

  // ---- Not counted: no emblem.
  for (const reason of ['late', 'off', 'error', 'copy', 'combo']) {
    r = await results({index: 5, counted: false, reason});
    ok(!r.has && r.champs === 0 &&
           ![HOLD, CHASE, TESTL].some((t) => r.text.includes(t)),
       reason + ': no emblem, no small line (' + r.text.slice(0, 70) + ')');
    await toMenu();
  }

  // ---- WOCHE's START without a name: the name box, Esc cancels.
  await page.ev(
      'APEX.week = null; AX.Online.me = null; APEX._ui.goScr("main"); APEX._ms.row = "start"; APEX._ui.renderMain(); for (const t of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(t, { code: "Enter", key: "Enter", bubbles: true, cancelable: true }))');
  await page.waitFor('APEX.nameOpen === true', 10000).catch(() => {});
  await sleep(400);
  const nb = await page.ev(
      '({ open: APEX.nameOpen, hint: document.getElementById("nameHint").textContent, week: APEX.week || null })');
  ok(nb.open === true &&
         nb.hint === '2 bis 16 Zeichen · Enter: OK · Esc: abbrechen' &&
         nb.week === null,
     'nameless START on WOCHE: the name box with the usual hint, nothing rides (' +
         JSON.stringify(nb) + ')');
  if (shots) await page.shot(path.join(shots, 'wname-1280.png'));
  await page.ev(
      'document.getElementById("nameIn").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }))');
  await sleep(1000);
  ok(await page.ev(
         'APEX.nameOpen === false && APEX.state === "menu" && !APEX.week && APEX._settings.pick === "week" && document.getElementById("loading").classList.contains("hidden")'),
     '... Esc: the box closes, the menu on WOCHE, no ride');

  // ---- Health.
  const urls = [...page.requests(), ...(await page.ev('window.__urls'))];
  const logs = page.logs();
  const errs = page.errors();
  ok(!urls.some((u) => u.includes(SECRET)) &&
         !logs.some((l) => l.includes(SECRET)),
     'no secret in any request or log');
  const ex = errs.filter((e) => /^(exception|console\.error)/.test(e));
  ok(ex.length === 0,
     'no exception or console error in the page (' +
         ex.join(' | ').slice(0, 300) + ')');
} catch (e) {
  bad++;
  console.log('FAIL threw: ' + (e && e.stack || e));
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? 'week_result: ' + bad + ' FAILED' : 'week_result: ok');
process.exit(bad ? 1 : 0);
