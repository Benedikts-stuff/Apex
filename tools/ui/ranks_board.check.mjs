/**
 * @fileoverview Check: the rank emblems beside the names on every leaderboard
 * and at your own name (Task 3 of the ranks plan).
 *
 * The real game runs in headless Chrome (sound off). The server is a stand-in
 * inside the page:
 * - /api/config answers.
 * - /api/board answers nine rows whose badges are 'alien', 'expert', null,
 *   'beginner', yours ('intermediate', place 5: the board's standings are a
 *   minute old), none at all (a server from before the ranks), 'legend' (a
 *   badge this game does not know), 'intermediate' (Other's, place 8) and
 *   'constructor' (a word every object answers to). On Waldring your place is
 *   77 of 80 instead, far below the rows sent. The own row ('me') is the
 *   asking player's (player=: yours, or Other's at 8 once he is the player).
 *   The boards can be held until the check lets them answer.
 * - /api/ranks answers your id as expert, Other's as alien.
 *
 * Checks (DE; 1280x720, 900x600, 640x360):
 * - ZEITFAHREN's board (.pg-board), FAHREN's small board (.fb-prev), the
 *   track card's top 3 (.tk-card .tb, where the window has room for it) and
 *   the results board (#resOnline table.board): one .emb-slot per row,
 *   svg.emb-<badge> exactly where the row has a known badge (your own row
 *   with your standing's, AX.Online.mine: expert, fresher than the board's),
 *   the slots' left edges in one line and of one width (names aligned), a
 *   row's text unchanged by the emblem (no <title>), the rank's name as the
 *   slot's tooltip (RANG: ...), a row with an emblem no taller than one
 * without.
 * - ZEITFAHREN's header: PLATZ clear of FAHRER, FAHRER over the names (after
 *   the emblems' slot).
 * - The corner's NAME item: svg.emb-expert before the name (a 16-character
 *   one), on one line, whole, in the window, clear of START. FAHREN's small
 *   board keeps your place.
 * - Your own lines outside the top rows (the track card's DU line,
 *   ZEITFAHREN's .bb-me, FAHREN's pinned own row) carry your emblem
 *   (AX.Online.mine); ZEITFAHREN's has your time under the rows' times.
 *   With your place beyond the rows sent, FAHREN's small board still draws
 *   (no bikeShort(undefined)).
 * - AX.Online.loadMine: an answer for a player you no longer are (a transfer
 *   meanwhile) or for an older ask is dropped, an error keeps what was known,
 *   an answer without you knows nothing, no server or no player asks nothing.
 *   A transfer taken in the menu shows the new player's emblem. /api/ranks is
 *   asked with public ids only, never a secret.
 * - After a transfer the boards asked for the old player show until they are
 *   fetched again (held here). Their own row is still his, with the board's
 *   emblem (intermediate) on FAHREN's small board, the card's DU line,
 *   ZEITFAHREN and the results board, never the new player's standing
 *   (alien). Fetched again for the new player, his own row (Other, 8) carries
 *   his standing's emblem, the old one's row (5) the board's.
 * - AX.Online.setName (O.api stood in for): a new player is a beginner at
 *   once; a rename keeps what was known (the same object).
 * - No secret (yours, the transfer's, the new player's) in any address the
 *   page asked for, in the page or on the network, nor in any console message.
 *
 * A second page has /api/ranks answering 503 (then never answering): no
 * emblem at the name, AX.Online.mine null, the boards' emblems as the board
 * rows say (yours too), your own lines with the board's own row's emblem
 * (intermediate), no error.
 *
 * AX.Emblem's lookups themselves: tools/ui/medals.test.js.
 *
 * Needs python3 and Chrome (see tools/ui/lib.mjs). SHOTS=dir writes
 * ranks-fahren-<w>.png, ranks-zeitfahren-<w>.png (1280, 640) and
 * ranks-far-fahren.png, ranks-far-zeitfahren.png (1280). Exits 1 if a check
 * fails:
 *
 *     node tools/ui/ranks_board.check.mjs < /dev/null
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const shots = process.env.SHOTS;
const shot = async (page, name) => {
  if (!shots) return;
  fs.mkdirSync(shots, {recursive: true});
  await sleep(400);
  await page.shot(path.join(shots, name));
};
// NAME: 16 characters, the longest name.
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'c0ffee12'.repeat(6);
const NAME = 'Wolfgang-Amadeus';
const OTHER = '7e57a11e-2222-4333-8444-955566667777';
const OTHER_SECRET = 'b2'.repeat(24);
// A player made by setName in the page.
const NEW_ID = '5e1f0a2b-3333-4444-8555-966677778888';
const NEW_SECRET = 'a1'.repeat(24);
// The rows of every board by place: [name, badge]. undefined: no field (a
// server from before the ranks). 'legend' and 'constructor': words the game
// does not know as a rank (the second one a property every object has).
// Yours (5) as the board's standings had it a minute ago.
const ROWS = [
  ['Ace', 'alien'],
  ['Bea', 'expert'],
  ['Cid', null],
  ['Dot', 'beginner'],
  [NAME, 'intermediate'],
  ['Old', undefined],
  ['Neu', 'legend'],
  ['Other', 'intermediate'],
  ['Zed', 'constructor'],
];
const KNOWN = ['beginner', 'intermediate', 'expert', 'alien'];
// The slot's tooltip: RANG and the rank's name (the medal of the time has
// its own, MEDAILLE: board_medal.check.mjs).
const LABEL = {
  'emb-beginner': 'RANG: BEGINNER',
  'emb-intermediate': 'RANG: INTERMEDIATE',
  'emb-expert': 'RANG: EXPERT',
  'emb-alien': 'RANG: ALIEN',
};
// The emblem a row should carry: as the board's row says, but yours with your
// standing's (expert) while it is known: on the Pass your row (5), on Waldring
// your place pinned at 77 (place 5 is Eva there). With none known (/api/ranks
// failing) yours as the board's row says (intermediate).
const rowWant = (place) =>
    (ROWS[place - 1] && KNOWN.includes(ROWS[place - 1][1]) ?
         'emb-' + ROWS[place - 1][1] :
         null);
const want = (place) => (place === 5 ? 'emb-expert' : rowWant(place));
const wantFar = (place) => (place === 77 ? 'emb-expert' : rowWant(place));
const wantNoMine = rowWant;
const STAND_IN = (ranks) => `(() => {
  const real = window.fetch.bind(window); window.__asked = []; window.__ranksMode = ${
    JSON.stringify(ranks)};
  window.__holdBoards = false; window.__held = []; window.__releaseBoards = () => { const h = window.__held.splice(0); h.forEach((f) => f()); return h.length; };
  const json = (o, st) => Promise.resolve(new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }));
  const ROWS = ${JSON.stringify(ROWS)}, NAME = ${
    JSON.stringify(NAME)}, RANK = { ${JSON.stringify(ME)}: 'expert', ${
    JSON.stringify(OTHER)}: 'alien' };
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/')) window.__asked.push(s);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/ranks')) {
      if (window.__ranksMode === 503) return json({ error: 'down' }, 503);
      if (window.__ranksMode === 'hang') return new Promise(() => {});
      const players = {};
      for (const id of (new URL(s, location.href).searchParams.get('ids') || '').split(',')) if (RANK[id]) players[id] = { name: RANK[id] === 'expert' ? NAME : 'Other', badge: RANK[id], tiers: { pass: 'g' }, bests: {} };
      return json({ players });
    }
    if (s.includes('/api/board')) {
      // (Waldring: your place far below the rows sent; the own row is the asking player's - Other's at 8 once he is the player)
      const q = new URL(s, location.href).searchParams, track = q.get('track'), far = track === 'waldring', other = q.get('player') === ${
    JSON.stringify(OTHER)};
      const answer = () => { const rows = ROWS.map(([name, badge], i) => Object.assign({ place: i + 1, runId: track + (i + 1), name: far && name === NAME ? 'Eva' : name, me: other ? name === 'Other' : !far && name === NAME, bike: ['corsa', 'strada', 'duetto'][i % 3],
        weather: i === 3 ? 'wet' : 'dry', device: 'keys', steerAssist: false, level: 'pro', time: 70 + i * 1.25, when: '2026-12-13' }, badge === undefined ? {} : { badge }));
        return new Response(JSON.stringify({ track, bike: q.get('bike'), riders: far ? 80 : rows.length, me: other ? { place: 8, of: rows.length, time: 78.75, runId: track + 8 } : far ? { place: 77, of: 80, time: 99.9, runId: 'w77' } : { place: 5, of: rows.length, time: 75, runId: track + 5 }, rows }), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
      if (window.__holdBoards) return new Promise((res) => window.__held.push(() => res(answer())));      // (held: they answer when window.__releaseBoards() says so)
      return Promise.resolve(answer());
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;

// A board's rows (no gap, no placeholder): its place, its slots, the emblem
// drawn, the slot's tooltip and box, the row's text with and without the slots.
const READ = (rowSel, placeSel) => `(() => [...document.querySelectorAll(${
    JSON.stringify(
        rowSel)})].filter((r) => !r.classList.contains('gap') && !r.classList.contains('ph')).map((r) => {
  const slots = r.querySelectorAll('.emb-slot'), s = slots[0], svg = s && s.querySelector('svg'), b = s && s.getBoundingClientRect(), c = r.cloneNode(true);
  c.querySelectorAll('.emb-slot').forEach((e) => e.remove());
  return { place: +((r.querySelector(${
    JSON.stringify(
        placeSel)}) || {}).textContent), n: slots.length, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null,
    tip: s ? s.getAttribute('title') : null, left: b ? Math.round(b.left * 10) / 10 : null, w: b ? Math.round(b.width * 10) / 10 : null, text: r.textContent, plain: c.textContent,
    titles: r.querySelectorAll('.emb-slot title').length, h: Math.round(r.getBoundingClientRect().height * 10) / 10 };
}))()`;
/**
 * Checks a board's rows read by READ: one slot each, the expected emblems,
 * slots aligned and of one width, text unchanged, tooltips, row heights.
 * @param {string} tag Prefix for the messages.
 * @param {?Array<!Object>} rows The rows as READ returns them.
 * @param {function(number): ?string=} expect The emblem class a place should
 *     carry, or null for none.
 */
function judge(tag, rows, expect = want) {
  if (!rows || !rows.length) {
    ok(false, tag + ': rows to read');
    return;
  }
  ok(rows.every((r) => r.n === 1),
     tag + ': one emblem slot per row (' +
         rows.map((r) => r.place + ':' + r.n).join(' ') + ')');
  ok(rows.every((r) => r.emb === expect(r.place)),
     tag + ': the emblem exactly where the row has a known badge (' +
         rows.map((r) => r.place + ':' + (r.emb || '-')).join(' ') + ')');
  const L = rows.map((r) => r.left);
  const W = rows.map((r) => r.w);
  ok(rows.every((r) => r.n) && Math.max(...L) - Math.min(...L) <= 1 &&
         Math.max(...W) - Math.min(...W) <= 0.5 && Math.min(...W) >= 6,
     tag + ': the slots in one line and of one width, emblem or not (left ' +
         L.join(' ') + ', width ' + W.join(' ') + ')');
  ok(rows.every((r) => r.text === r.plain && !r.titles),
     tag + ': a row\'s text unchanged by the emblem (' +
         JSON.stringify(rows[0].text) + ')');
  ok(rows.every((r) => (r.emb ? r.tip === LABEL[r.emb] : r.tip === null)),
     tag + ': the rank\'s name as the tooltip, none on an empty slot (' +
         rows.map((r) => r.place + ':' + r.tip).join(' ') + ')');
  const hw = rows.filter((r) => r.emb).map((r) => r.h);
  const ho = rows.filter((r) => !r.emb).map((r) => r.h);
  ok(!hw.length || !ho.length || Math.max(...hw) <= Math.max(...ho) + 0.5,
     tag + ': a row with an emblem no taller than one without (' +
         hw.join(' ') + ' / ' + ho.join(' ') + ')');
}
// The corner's NAME item: its text, the emblem and where it stands, whole and
// in the window, clear of START, the right column above the corner.
const CORNER =
    `(() => { const it = [...document.querySelectorAll('#mMain .mm-corner [data-corner]')].find((e) => e.textContent.startsWith('NAME')); if (!it) return null;
  const s = it.querySelector('.emb-slot'), svg = s && s.querySelector('svg'), r = it.getBoundingClientRect(), st = document.querySelector('#mMain .act-start').getBoundingClientRect(), c = it.parentElement.getBoundingClientRect(), col = document.getElementById('mRight');
  const rg = document.createRange(), tn = [...it.childNodes].find((n) => n.nodeType === 3); if (tn) rg.selectNodeContents(tn);      // (its words' lines: one rect a line)
  return { text: it.textContent, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, first: !!s && it.firstChild === s, tip: s ? s.getAttribute('title') : null, titles: it.querySelectorAll('title').length,
    whole: it.scrollWidth <= it.clientWidth + 0.5, inWin: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    clear: !(r.left < st.right - 0.5 && r.right > st.left + 0.5 && r.top < st.bottom - 0.5 && r.bottom > st.top + 0.5), above: !col || col.getBoundingClientRect().bottom <= c.top + 0.5,
    lines: tn ? new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size : 0,
    sh: s ? Math.round(s.getBoundingClientRect().height * 10) / 10 : 0, ih: Math.round(r.height * 10) / 10 }; })()`;
// ZEITFAHREN's header: the words' boxes (PLATZ, FAHRER: a range's, the
// letters' own spacing included) and where the first row's name begins (after
// its emblem's slot).
const HEAD =
    `(() => { const th = [...document.querySelectorAll('.pg-board .bb-thead th')], box = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); };
  const td = document.querySelector('.pg-board .bb-scroll tbody tr:not(.gap) td.c1'), nm = td && [...td.childNodes].find((n) => n.nodeType === 3); if (th.length < 2 || !nm) return null;
  const a = box(th[0]), b = box(th[1]); return { words: th[0].textContent + ' / ' + th[1].textContent, gap: Math.round((b.left - a.right) * 10) / 10, head: Math.round(b.left * 10) / 10, name: Math.round(box(nm).left * 10) / 10 }; })()`;
const embOf = (sel) => `(() => { const e = document.querySelector(${
    JSON.stringify(
        sel)}); if (!e) return null; const svg = e.querySelector('.emb-slot svg');
  return { text: e.textContent, n: e.querySelectorAll('.emb-slot').length, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, titles: e.querySelectorAll('title').length,
    shown: getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0 }; })()`;
// ZEITFAHREN's own line (your place below the rows): the emblem at its start,
// the time at its end, under the rows' times (their cell's right edge less
// its padding: left of ABSTAND).
const BBME =
    `(() => { const m = document.querySelector('.pg-board .bb-me'); if (!m) return null; const s = m.querySelector('.emb-slot'), svg = s && s.querySelector('svg'), t = m.querySelector(':scope > span:last-child'), cs = getComputedStyle(m), R = m.getBoundingClientRect();
  const sb = s && s.getBoundingClientRect(), tb = t && t.getBoundingClientRect(), c = document.querySelector('.pg-board .bb-scroll td.c4'), cb = c && c.getBoundingClientRect();
  return { text: m.textContent, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, titles: m.querySelectorAll('title').length,
    start: !!sb && Math.abs(sb.left - (R.left + parseFloat(cs.paddingLeft))) <= 1, end: !!tb && !!cb && Math.abs(tb.right - (cb.right - parseFloat(getComputedStyle(c).paddingRight))) <= 1, last: !!t && t === m.lastElementChild, order: !!sb && !!tb && sb.right <= tb.left,
    timeBig: !!t && !!s && parseFloat(getComputedStyle(t).fontSize) > parseFloat(getComputedStyle(s).fontSize) }; })()`;
const size = async (page, w, h) => {
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: w, height: h, deviceScaleFactor: 1, mobile: false});
  await sleep(400);
};
const fahren = (page, track) => page.ev(`APEX._settings.track = ${
    JSON.stringify(
        track)}; APEX._settings.pick = 'tt'; APEX._ui.goScr('main'); APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.renderMain()`);
const exceptions = (page) =>
    page.errors().filter((e) => e.startsWith('exception'));

const srv = await startServer();
let page;
try {
  // ---- The server answers: your rank is expert.
  page = await openGame(srv.port, {
    settings: {
      track: 'pass',
      bike: 'corsa',
      lang: 'de',
      bbike: 'all',
      pick: 'tt',
      mode: 'tt',
    },
    size: [1280, 720],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
  });
  await page.cdp(
      'Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN('ok')});
  await page.reload();
  await sleep(300);
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await page.waitFor(
      '["pass", "waldring"].every((t) => APEX._board[t + "|all"] && APEX._board[t + "|all"].j)',
      30000);
  await page
      .waitFor('AX.Online.mine && AX.Online.mine.badge === "expert"', 15000)
      .catch(() => {});
  ok(await page.ev(
         'JSON.stringify(AX.Online.mine && { badge: AX.Online.mine.badge, tiers: AX.Online.mine.tiers, t: typeof AX.Online.mine.t })') ===
         JSON.stringify({badge: 'expert', tiers: {pass: 'g'}, t: 'number'}),
     'boot: your standing from the server in AX.Online.mine (' +
         await page.ev('JSON.stringify(AX.Online.mine)') + ')');
  await page
      .waitFor(
          'document.querySelector("#mMain .mm-corner [data-corner] .emb-slot svg.emb-expert")',
          10000)
      .catch(() => {});
  for (const [w, h] of [[1280, 720], [900, 600], [640, 360]]) {
    const tag = w + 'x' + h + ' ';
    await size(page, w, h);
    await fahren(page, 'pass');
    await sleep(200);
    const c = await page.ev(CORNER);
    ok(!!c && c.text === 'NAME · ' + NAME && c.emb === 'emb-expert' &&
           c.first && c.tip === 'RANG: EXPERT' && !c.titles,
       tag +
           'the corner: your emblem (expert) before your name, the text as before (' +
           JSON.stringify(c) + ')');
    ok(!!c && c.whole && c.inWin && c.clear && c.above,
       tag +
           'the corner\'s NAME item whole, in the window, clear of START, the right column above it (' +
           JSON.stringify(c) + ')');
    ok(!!c && c.lines === 1,
       tag +
           'the corner\'s NAME item on one line, the emblem and the 16 characters (' +
           JSON.stringify(c && {lines: c.lines, ih: c.ih}) + ')');
    const prev = await page.ev(READ('#mRight .fb-prev tbody tr', '.c0'));
    ok(prev.some((r) => r.place === 5 && /^5/.test(r.text)),
       tag + 'FAHREN\'s small board keeps your place (5) (' +
           prev.map((r) => r.place).join(' ') + ')');
    judge(tag + 'FAHREN\'s small board', prev);
    const tb = await page.ev(embOf('#mMain .tk-card .tb'));
    if (tb && tb.shown) {
      judge(
          tag + 'the track card\'s top 3',
          await page.ev(READ('#mMain .tk-card .tb .tb-row', 'b')));
      const me = await page.ev(embOf('#mMain .tk-card .tb .tb-me'));
      ok(!!me && me.n === 1 && me.emb === 'emb-expert' &&
             /^DU · 5/.test(me.text) && !me.titles,
         tag + 'the track card\'s own line (place 5) with your emblem (' +
             JSON.stringify(me) + ')');
    } else {
      console.log(
          '     ' + tag +
          '(the track card\'s top 3 are not shown in a window this low: style.css @media (max-height: 520px))');
    }
    if (w !== 900) await shot(page, 'ranks-fahren-' + w + '.png');
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor(
        'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 8',
        10000);
    judge(
        tag + 'ZEITFAHREN\'s board',
        await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0')));
    const hd = await page.ev(HEAD);
    ok(!!hd && hd.gap >= 4 && Math.abs(hd.head - hd.name) <= 1,
       tag +
           'ZEITFAHREN\'s header: PLATZ clear of FAHRER, FAHRER over the names (' +
           JSON.stringify(hd) + ')');
    if (w !== 900) await shot(page, 'ranks-zeitfahren-' + w + '.png');
  }
  await size(page, 1280, 720);

  // ---- Waldring: your place (77) far below the rows sent.
  try {
    await fahren(page, 'waldring');
    await sleep(200);
    const rows = await page.ev(READ('#mRight .fb-prev tbody tr', '.c0'));
    const last = rows[rows.length - 1] || {};
    ok(last.place === 77 && /DU/.test(last.text) && last.emb === 'emb-expert',
       'Waldring: FAHREN\'s small board draws, your place 77 pinned at its end with your emblem (' +
           JSON.stringify(last) + ')');
    judge('Waldring: FAHREN\'s small board', rows, wantFar);
    const me = await page.ev(embOf('#mMain .tk-card .tb .tb-me'));
    ok(!!me && me.emb === 'emb-expert' && /^DU · 77/.test(me.text),
       'Waldring: the track card\'s own line (77) with your emblem (' +
           JSON.stringify(me) + ')');
    await shot(page, 'ranks-far-fahren.png');
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor('document.querySelector(".pg-board .bb-me")', 10000);
    const bm = await page.ev(BBME);
    ok(!!bm && bm.emb === 'emb-expert' && /DU/.test(bm.text) &&
           /77/.test(bm.text) && !bm.titles,
       'Waldring: ZEITFAHREN\'s own line carries your emblem (' +
           JSON.stringify(bm) + ')');
    ok(!!bm && bm.start && bm.end && bm.last && bm.order && bm.timeBig,
       'Waldring: ZEITFAHREN\'s own line: the emblem at its start, the time (in its own size) at its end, under the rows\' times (' +
           JSON.stringify(bm) + ')');
    judge(
        'Waldring: ZEITFAHREN\'s board',
        await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0')), wantFar);
    await shot(page, 'ranks-far-zeitfahren.png');
  } catch (e) {
    ok(false,
       'Waldring: drawn without an exception (' + (e && e.message) + ')');
  }
  await fahren(page, 'pass');

  // ---- The results board (an open road's verified run).
  const resultsBoard = async (tag, expect) => {
    await page.ev(
        `(() => { APEX._settings.track = 'pass'; APEX._settings.mode = 'tt'; APEX.subArgs = { track: 'pass', bike: 'corsa', time: 75 };
      APEX.sub = { state: 'ok', r: { ok: true, time: 75, kept: true, improved: true, best: 75000, rank: { place: 5, of: 8 }, rankAll: { place: 5, of: 8 } } };
      document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); })()`);
    await page
        .waitFor(
            'document.querySelectorAll("#resOnline table.board tr").length >= 5',
            10000)
        .catch(() => {});
    judge(
        tag, await page.ev(READ('#resOnline table.board tr', 'td:first-child')),
        expect);
    await page.ev('APEX._ui.toMenu()');
    await sleep(300);
  };
  await resultsBoard('the results board');

  // ---- AX.Online.loadMine: what it keeps, what it drops, when it asks.
  const u = await page.ev(`(async () => {
    const O = AX.Online, me0 = O.me, ranks0 = O.ranks, up0 = O.up, out = {};
    const ans = (id, badge) => ({ players: { [id]: { name: 'x', badge, tiers: {}, bests: {} } } });
    try {
      let rel; O.ranks = (ids) => (ids[0] === me0.id ? new Promise((r) => { rel = () => r(ans(me0.id, 'alien')); }) : Promise.resolve(ans(ids[0], 'intermediate')));
      const p1 = O.loadMine(); O.adopt({ id: ${
      JSON.stringify(OTHER)}, secret: ${
      JSON.stringify(OTHER_SECRET)}, name: 'Other' }); out.afterAdopt = O.mine;
      await O.loadMine(); rel(); await p1; out.transfer = O.mine && O.mine.badge;
      O.adopt(me0); const late = []; O.ranks = () => new Promise((r) => late.push(r));
      const a1 = O.loadMine(), a2 = O.loadMine(); late[1](ans(me0.id, 'expert')); await a2; late[0](ans(me0.id, 'beginner')); await a1; out.order = O.mine && O.mine.badge;
      O.ranks = () => Promise.reject(Object.assign(new Error('http 503'), { status: 503 })); out.error = ((await O.loadMine()) || {}).badge;
      O.ranks = () => Promise.resolve({ players: {} }); out.none = await O.loadMine(); out.noneMine = O.mine;
      let n = 0; O.ranks = () => { n++; return Promise.resolve(ans(O.me.id, 'alien')); };
      O.up = false; out.off = await O.loadMine(); O.up = up0;
      const me1 = O.me; O.me = null; out.noMe = await O.loadMine(); O.me = me1; out.asked = n;
    } catch (e) { out.err = String(e && e.message); }
    finally { O.ranks = ranks0; O.up = up0; O.adopt(me0); }
    await O.loadMine(); APEX._ui.renderMain(); out.back = O.mine && O.mine.badge;
    return out; })()`);
  ok(!u.err && u.afterAdopt === null && u.transfer === 'intermediate',
     'loadMine: a transfer forgets the old standing; the old player\'s late answer is dropped (' +
         JSON.stringify(u) + ')');
  ok(u.order === 'expert',
     'loadMine: an older ask answering last does not overwrite the newer one (' +
         u.order + ')');
  ok(u.error === 'expert',
     'loadMine: an error keeps what was known (' + u.error + ')');
  ok(u.none === null && u.noneMine === null,
     'loadMine: an answer without you: nothing known, no emblem (' + u.none +
         ')');
  ok(u.off === null && u.noMe === null && u.asked === 0,
     'loadMine: no server or no player of your own: null, nothing asked (' +
         JSON.stringify([u.off, u.noMe, u.asked]) + ')');
  ok(u.back === 'expert', 'loadMine: your standing back (' + u.back + ')');

  // ---- A transfer taken in the menu: the new player's emblem at the name.
  // The Pass's board as asked for you (your row 5 its own), then the boards
  // held: asked again for the new player, they answer only when told.
  const ownRow = (name) =>
      '(() => { const e = APEX._board["pass|all"]; return !!(e && !e.loading && e.j && e.j.rows.some((r) => r.me && r.name === ' +
      JSON.stringify(name) + ')); })()';
  await fahren(page, 'pass');
  await page.ev('APEX._board["pass|all"].t = 0; APEX._ui.renderMain(); true');
  await page.waitFor(ownRow(NAME), 10000);
  await page.ev('window.__holdBoards = true; true');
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
  // JA
  await page.ev('document.querySelector("#takeBtns .pbtn").click()');
  await page
      .waitFor(
          'AX.Online.me.id === ' + JSON.stringify(OTHER) +
              ' && document.querySelector("#mMain .mm-corner [data-corner] .emb-slot svg.emb-alien")',
          10000)
      .catch(() => {});
  const tc = await page.ev(CORNER);
  ok(!!tc && tc.text === 'NAME · Other' && tc.emb === 'emb-alien',
     'a transfer taken: the corner shows the new player\'s emblem (' +
         JSON.stringify(tc) + ')');
  // The board not fetched again yet: its own row is still the old player's
  // (5), with the board's emblem (intermediate) on every board and the card's
  // DU line, never the new player's standing (alien).
  const hold = await page.ev(
      '(() => { const e = APEX._board["pass|all"]; return { loading: !!e.loading, held: window.__held.length, own: (e.j.rows.find((r) => r.me) || {}).name, mine: AX.Online.mine && AX.Online.mine.badge }; })()');
  ok(hold.loading && hold.held > 0 && hold.own === NAME &&
         hold.mine === 'alien',
     'a transfer taken: the Pass\'s board asked again for the new player (held), the old one shown meanwhile; the new standing known (' +
         JSON.stringify(hold) + ')');
  const boards = async (tag, expect, du) => {
    await fahren(page, 'pass');
    await sleep(200);
    judge(
        tag + ': FAHREN\'s small board',
        await page.ev(READ('#mRight .fb-prev tbody tr', '.c0')), expect);
    const me = await page.ev(embOf('#mMain .tk-card .tb .tb-me'));
    ok(!!me && me.n === 1 && me.emb === du[1] &&
           me.text.startsWith('DU · ' + du[0]),
       tag + ': the card\'s own line (DU · ' + du[0] + ') with ' + du[1] +
           ' (' + JSON.stringify(me) + ')');
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor(
        'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 8',
        10000);
    judge(
        tag + ': ZEITFAHREN\'s board',
        await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0')), expect);
    await resultsBoard(tag + ': the results board', expect);
  };
  await boards(
      'after the transfer, the boards not fetched again', rowWant,
      [5, 'emb-intermediate']);
  // Fetched again for the new player: his own row (8) with his standing's
  // emblem (alien), the old player's row (5) with the board's.
  await page.ev('window.__holdBoards = false; window.__releaseBoards(); true');
  await page.waitFor(ownRow('Other'), 10000).catch(() => {});
  await boards(
      'fetched again for the new player',
      (place) => (place === 8 ? 'emb-alien' : rowWant(place)),
      [8, 'emb-alien']);
  await fahren(page, 'pass');

  // ---- AX.Online.setName (the server's answer stood in for by O.api): a new
  // player is a beginner at once, a rename keeps what was known.
  const sn = await page.ev(`(async () => {
    const O = AX.Online, api0 = O.api, me0 = O.me, mine0 = O.mine, out = { asked: [] };
    try {
      O.api = (p, body) => { out.asked.push(p + (body && body.player ? ' (as the player)' : '')); return p === 'player' ? Promise.resolve(Object.assign({ id: ${
      JSON.stringify(
          NEW_ID)}, name: body.name }, body.player ? {} : { secret: ${
      JSON.stringify(NEW_SECRET)} })) : api0.call(O, p, body); };
      O.me = null; O.mine = null;
      await O.setName('Neuling'); const m1 = O.mine; out.first = m1 && JSON.stringify({ badge: m1.badge, tiers: m1.tiers, bests: m1.bests }); out.player = !!O.me && O.me.id === ${
      JSON.stringify(NEW_ID)} && O.me.secret === ${JSON.stringify(NEW_SECRET)};
      await O.setName('Neuling Zwei'); out.same = O.mine === m1; out.renamed = O.me.name; out.kept = O.me.secret === ${
      JSON.stringify(NEW_SECRET)};
    } catch (e) { out.err = String(e && e.message); }
    finally { O.api = api0; O.me = me0; O.mine = mine0; try { localStorage.setItem('apex_online_v1', JSON.stringify(me0)); } catch (e) { /* private mode */ } }
    return out; })()`);
  ok(!sn.err &&
         sn.first ===
             JSON.stringify({badge: 'beginner', tiers: {}, bests: {}}) &&
         sn.player,
     'setName, a new player: a beginner at once (' + JSON.stringify(sn) + ')');
  ok(!sn.err && sn.same && sn.renamed === 'Neuling Zwei' && sn.kept &&
         sn.asked.join() === 'player,player (as the player)',
     'setName, a rename: asked as the player, the same standing (the very object), the secret kept (' +
         JSON.stringify(sn) + ')');

  // ---- What was asked: public ids only.
  const asked = await page.ev('window.__asked.slice()');
  const rk = asked.filter((s) => s.includes('/api/ranks'));
  ok(rk.length >= 2 &&
         rk.every(
             (s) => new RegExp('/api/ranks\\?ids=(' + ME + '|' + OTHER + ')$')
                        .test(s)),
     '/api/ranks asked with your public id alone (' + rk.join(' ') + ')');
  ok(!asked.some((s) => s.includes(SECRET) || s.includes(OTHER_SECRET)),
     'no secret in any request\'s address');
  // The secrets as they are kept, and the transfer link's own form of one.
  const SECRETS = [SECRET, OTHER_SECRET, NEW_SECRET, link.slice(4)];
  const net = page.requests();
  const logs = page.logs();
  ok(net.length > 0 && !net.some((u) => SECRETS.some((s) => u.includes(s))),
     'no secret in the address of any request on the network (' + net.length +
         ' requests)');
  ok(!logs.some((m) => SECRETS.some((s) => m.includes(s))),
     'no secret in any console message (' + logs.length + ' messages)');
  ok(!exceptions(page).length,
     'no exception in the page (' + exceptions(page).join(' | ') + ')');
  await page.close();
  page = null;

  // ---- /api/ranks answers 503, then not at all: no emblem at the name, the
  // boards as their rows say (your own row too), your own lines with the
  // board's own row's emblem, no error.
  page = await openGame(srv.port, {
    settings: {
      track: 'pass',
      bike: 'corsa',
      lang: 'de',
      bbike: 'all',
      pick: 'tt',
      mode: 'tt',
    },
    size: [1280, 720],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
  });
  await page.cdp(
      'Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN(503)});
  await page.reload();
  await sleep(300);
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await page.waitFor(
      'APEX._board["pass|all"] && APEX._board["pass|all"].j && window.__asked.some((s) => s.includes("/api/ranks"))',
      30000);
  await sleep(500);
  for (const mode of [503, 'hang']) {
    if (mode === 'hang') {
      await page.ev('window.__ranksMode = "hang"; AX.Online.loadMine(); 0');
    }
    await fahren(page, 'pass');
    await sleep(200);
    const c = await page.ev(CORNER);
    const mine = await page.ev('AX.Online.mine');
    ok(mine === null && !!c && c.text === 'NAME · ' + NAME && !c.emb && c.whole,
       mode +
           ': no emblem at your name, the item as before, AX.Online.mine null (' +
           JSON.stringify(c) + ')');
    judge(
        mode + ': FAHREN\'s small board',
        await page.ev(READ('#mRight .fb-prev tbody tr', '.c0')), wantNoMine);
    judge(
        mode + ': the track card\'s top 3',
        await page.ev(READ('#mMain .tk-card .tb .tb-row', 'b')), wantNoMine);
    const me = await page.ev(embOf('#mMain .tk-card .tb .tb-me'));
    ok(!!me && me.n === 1 && me.emb === 'emb-intermediate' &&
           /^DU · 5/.test(me.text) && !me.titles,
       mode +
           ': the track card\'s own line with the board\'s own row\'s emblem, intermediate (' +
           JSON.stringify(me) + ')');
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor(
        'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 8',
        10000);
    judge(
        mode + ': ZEITFAHREN\'s board',
        await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0')),
        wantNoMine);
  }
  const errs = page.errors().filter((e) => !/favicon/i.test(e));
  ok(!errs.length,
     '503 / no answer: no error in the page (' +
         errs.join(' | ').slice(0, 300) + ')');
  ok(!page.requests().some((u) => u.includes(SECRET)) &&
         !page.logs().some((m) => m.includes(SECRET)),
     '503 / no answer: your secret in no request on the network, no console message');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (page) await page.close();
  } catch (e) { /* closed */
  }
  srv.stop();
}
console.log(fails ? fails + ' FAIL' : 'ranks board checks passed');
process.exit(fails ? 1 : 0);
