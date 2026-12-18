/**
 * @fileoverview UI check: the weekly winner's emblem (WOCHE, js/champ.js) in a
 * second slot right after the emblem before a name: the medal of the time on a
 * board, the rider's rank in the corner, a lobby and its results.
 *
 * Plan: the weekly challenge plan (Task 6), in the private planning notes.
 *
 * Runs the real game in headless Chrome (tools/ui/lib.mjs, sound off; needs
 * python3 and Chrome, CHROME=<path> otherwise the usual place). The server is
 * a stand-in inside the page: /api/config answers; /api/board answers nine
 * rows on every track, the same names and rank badges (Ace's time an
 * Alien one on the Pass):
 *   - on the Pass the rows carry wins 9, 1, 4, 1 (yours, place 5: the board is
 *     a minute old), 1 and 9 or none; your standing (/api/ranks) has wins:3,
 *     so your row shows 3
 *   - on Waldring (the control) no row has wins and you have no place there:
 *     no winner, no column
 *   - on Capo Vento no row has wins, your place is 77 of 80: the column comes
 *     only from your own line (3), every row's slot stays empty
 * /api/ranks answers your id as EXPERT with wins:3 and lastWin:2; in a lobby
 * (code=TESTA) Anna as a proven ALIEN with 2 wins and Bert, not proven, as
 * EXPERT with 5 (you, proven, with your 3).
 *
 * Checks (DE; the lists at 1280x720, 900x600 and 640x360):
 *   - every list with a winner: the results board (#resOnline table.board),
 *     ZEITFAHREN's page (.pg-board), FAHREN's small board (.fb-prev), the
 *     track card's top 3 (.tk-card .tb, where the window has room for it):
 *     exactly one .ch-slot per row, right after its .emb-slot; the slots' left
 *     edges and widths equal across rows (0.5 px); img.champ.champ-s<stage>
 *     exactly where the row has wins (its tooltip '1 WOCHENSIEG' /
 *     '%n WOCHENSIEGE', none on an empty slot); a row's text unchanged by the
 *     slot; the rows as high as the control's; the Alien's painted extent (its
 *     moving parts included, looked at three times) clear of its row's winner
 *     image
 *   - the control (Waldring): no .ch-slot in any of those lists
 *   - Capo Vento: the rows' slots empty, your own lines (ZEITFAHREN's .bb-me,
 *     FAHREN's pinned DU row, the card's DU line) with 3
 *   - ZEITFAHREN: th FAHRER starts within 1 px of the first name, with the
 *     column and without it
 *   - the corner's NAME item (a 16-character name, EXPERT, 3 wins): at
 *     1280x720 and 900x600 NAME · <name> on one line with both emblems before
 *     it, whole, in the window, clear of START; at 640x360 on one line with
 *     the rank emblem only
 *   - the lobby (put in by hand, 1280x720 and 900x600): one .ch-slot in .lb-l1
 *     right before the name in every row, img.champ-s2 at Anna (proven), none
 *     at Bert (not proven: his 5 do not count), your 3; the names in line; the
 *     rank column as before (Anna's ALIEN, none at Bert); the lobby race's
 *     results (#resTable): the same slots after the rank's
 *   - every img.champ decodes; no exception in the page
 *
 * Usage (exit 1 if a check fails):
 *     node tools/ui/champ_slots.check.mjs < /dev/null
 * SHOTS=dir writes champ-slots-1280.png (FAHREN), champ-corner-900.png,
 * champ-zeitfahren-1280.png, champ-own-1280.png (Capo Vento's ZEITFAHREN),
 * champ-lobby-1280.png and champ-netres-1280.png there.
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
// NAME has 16 characters: the longest name.
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'c0ffee12'.repeat(6);
const NAME = 'Wolfgang-Amadeus';
const ANNA = 'a11ce0a0-2222-4333-8444-955566667777';
const BERT = 'be27be27-3333-4444-8555-966677778888';
// A proof's shape: 32 hex; the stand-in takes them as they are.
const PF = {
  me: 'ab'.repeat(16),
  anna: 'cd'.repeat(16),
  bert: 'ef'.repeat(16),
};
const WIN = 'pass';
const CTRL = 'waldring';
const FAR = 'capovento';
// The rows of every board by place: [name, badge, wins on the Pass]; yours
// (place 5) as the Pass's board had it a minute ago.
const ROWS = [
  ['Ace', 'alien', 9],
  ['Bea', 'expert'],
  ['Cid', null, 1],
  ['Dot', 'beginner', 4],
  [NAME, 'intermediate', 1],
  ['Old', 'expert'],
  ['Neu', 'expert', 1],
  ['Pia', 'intermediate'],
  ['Zed', 'beginner', 9],
];
const OWN = 3;  // Your wins, as /api/ranks says.
// The wins a row should show: on the Pass as the board says, yours from your
// standing; elsewhere none in the rows.
const wantWin = (place) =>
    (place === 5 ? OWN : (ROWS[place - 1] || [])[2] || 0);
const wantNone = () => 0;
const stage = (n) => [1, 2, 3, 5, 8].filter((s) => n >= s).length;
const tipOf = (n) => (n === 1 ? '1 WOCHENSIEG' : n + ' WOCHENSIEGE');
const STAND_IN = `(() => {
  const real = window.fetch.bind(window); window.__asked = [];
  const json = (o, st) => Promise.resolve(new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }));
  const ROWS = ${JSON.stringify(ROWS)}, NAME = ${JSON.stringify(NAME)};
  const SRV = { ${JSON.stringify(ME)}: { name: NAME, badge: 'expert', wins: ${
    OWN}, lastWin: 2, proven: true }, ${
    JSON.stringify(
        ANNA)}: { name: 'Anna', badge: 'alien', wins: 2, lastWin: 1, proven: true },
    ${
    JSON.stringify(
        BERT)}: { name: 'Bert', badge: 'expert', wins: 5, lastWin: 0, proven: false } };
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/')) window.__asked.push(s);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/ranks')) {
      const q = new URL(s, location.href).searchParams, code = q.get('code'), players = {};
      for (const id of (q.get('ids') || '').split(',')) { const p = SRV[id]; if (!p) continue;
        players[id] = { name: p.name, badge: p.badge, tiers: {}, bests: {}, wins: p.wins, lastWin: p.lastWin }; if (code != null) players[id].proven = code === 'TESTA' && p.proven; }
      return json({ players });
    }
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track'), win = track === ${
    JSON.stringify(WIN)}, far = track === ${JSON.stringify(FAR)};
      const rows = ROWS.map(([name, badge, wins], i) => Object.assign({ place: i + 1, runId: track + (i + 1), name: win || name !== NAME ? name : 'Eva', me: win && name === NAME, bike: ['corsa', 'strada', 'duetto'][i % 3],
        weather: i === 3 ? 'wet' : 'dry', device: 'keys', steerAssist: false, level: 'pro', time: i ? 70 + i * 1.25 : 62.5, when: '2026-12-13', badge }, win && wins ? { wins } : {}));
      return json({ track, bike: q.get('bike'), riders: far ? 80 : rows.length, me: win ? { place: 5, of: rows.length, time: 75, runId: track + 5 } : far ? { place: 77, of: 80, time: 99.9, runId: 'c77' } : null, rows });
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;

// Reads a list's rows (no gap, no placeholder): its place, its winner slots,
// whether the first sits right after the emblem's slot, the image in it, the
// slot's tooltip and box, the row's text with and without the winner slots,
// its height; at an Alien with a winner image: the Alien's painted extent (the
// union of its parts' boxes) and whether it reaches into the image.
const READ = (rowSel, placeSel) => `(() => [...document.querySelectorAll(${
    JSON.stringify(
        rowSel)})].filter((r) => !r.classList.contains('gap') && !r.classList.contains('ph')).map((r) => {
  const ch = r.querySelectorAll('.ch-slot'), s = ch[0], emb = r.querySelector('.emb-slot'), im = s && s.querySelector('img'), b = s && s.getBoundingClientRect(), c = r.cloneNode(true);
  c.querySelectorAll('.ch-slot').forEach((e) => e.remove());
  const al = r.querySelector('.emb-slot svg.emb-alien'), ib = im && im.getBoundingClientRect();
  const U = al && [...al.querySelectorAll('*')].map((k) => k.getBoundingClientRect()).filter((q) => q.width > 0 || q.height > 0).reduce((u, q) => ({ l: Math.min(u.l, q.left), r: Math.max(u.r, q.right), t: Math.min(u.t, q.top), b: Math.max(u.b, q.bottom) }), { l: 1e9, r: -1e9, t: 1e9, b: -1e9 });
  const p = r.querySelector(${
    JSON.stringify(placeSel)}), r1 = (x) => Math.round(x * 10) / 10;
  return { place: p ? parseInt(p.textContent.replace(/^\\D+/, ''), 10) : NaN, n: ch.length, after: !!s && !!emb && emb.nextSibling === s, img: im ? im.className : null, imgs: s ? s.querySelectorAll('img').length : 0,
    tip: s ? s.getAttribute('title') : null, left: b ? r1(b.left) : null, w: b ? r1(b.width) : null, text: r.textContent, plain: c.textContent, h: r1(r.getBoundingClientRect().height),
    alien: U && ib ? { right: r1(U.r), img: r1(ib.left), over: U.l < ib.right && U.r > ib.left && U.t < ib.bottom && U.b > ib.top } : null };
}))()`;
// Reads the rows three times while an Alien is there (its aura and wave
// move) and keeps the worst of them.
async function readRows(page, rowSel, placeSel) {
  let rows = null;
  for (let k = 0; k < 3; k++) {
    const now = await page.ev(READ(rowSel, placeSel));
    if (!rows) {
      rows = now;
    } else {
      now.forEach((r, i) => {
        if (rows[i] && rows[i].alien && r.alien) {
          rows[i].alien.over = rows[i].alien.over || r.alien.over;
          rows[i].alien.right = Math.max(rows[i].alien.right, r.alien.right);
        }
      });
    }
    if (!now.some((r) => r.alien)) break;
    await sleep(700);
  }
  return rows;
}
// Judges a list with a winner against the control's rows of the same list
// (by place: their heights).
function judge(tag, rows, want, ctrl) {
  if (!rows || !rows.length) {
    ok(false, tag + ': rows to read');
    return;
  }
  ok(rows.every((r) => r.n === 1 && r.after),
     tag + ': one winner slot per row, right after its emblem slot (' +
         rows.map((r) => r.place + ':' + r.n + (r.after ? '' : '!')).join(' ') +
         ')');
  const L = rows.map((r) => r.left);
  const W = rows.map((r) => r.w);
  ok(rows.every((r) => r.n) && Math.max(...L) - Math.min(...L) <= 0.5 &&
         Math.max(...W) - Math.min(...W) <= 0.5 && Math.min(...W) >= 6,
     tag + ': the winner slots in one line and of one width (left ' +
         L.join(' ') + ', width ' + W.join(' ') + ')');
  ok(rows.every(
         (r) =>
             (want(r.place) ? r.imgs === 1 &&
                      r.img === 'champ champ-s' + stage(want(r.place)) :
                              r.imgs === 0)),
     tag + ': img.champ-s<stage> exactly where the row has wins (' +
         rows.map(
                 (r) => r.place + ':' +
                     (r.img ? r.img.replace('champ champ-', '') : '-'))
             .join(' ') +
         ')');
  ok(rows.every(
         (r) =>
             (want(r.place) ? r.tip === tipOf(want(r.place)) : r.tip === null)),
     tag + ': the wins as the tooltip, none on an empty slot (' +
         rows.map((r) => r.place + ':' + r.tip).join(' ') + ')');
  ok(rows.every((r) => r.text === r.plain),
     tag + ': a row\'s text unchanged by the slot (' +
         JSON.stringify(rows[0].text) + ')');
  if (ctrl) {
    const H = new Map(ctrl.map((r) => [r.place, r.h]));
    const off = rows.filter(
        (r) => H.has(r.place) && Math.abs(r.h - H.get(r.place)) > 0.5);
    ok(rows.some((r) => H.has(r.place)) && !off.length,
       tag + ': the rows as high as the control\'s (' +
           rows.map((r) => r.place + ':' + r.h + '/' + H.get(r.place))
               .join(' ') +
           ')');
  }
  const al = rows.filter((r) => r.alien);
  if (rows.some((r) => r.place === 1 && want(1))) {
    ok(al.length >= 1 && al.every((r) => !r.alien.over),
       tag +
           ': the Alien\'s painted extent clear of its row\'s winner image (' +
           JSON.stringify(al.map((r) => r.alien)) + ')');
  }
}
const none = (tag, rows) =>
    ok(!!rows && rows.length > 0 && rows.every((r) => r.n === 0),
       tag + ': the control (no winner) has no winner slot (' +
           (rows || []).map((r) => r.place + ':' + r.n).join(' ') + ')');
// One own line (the card's DU line, ZEITFAHREN's .bb-me): its winner slot
// right after its rank slot, the image, the text unchanged.
const ownLine = (sel) => `(() => { const e = document.querySelector(${
    JSON.stringify(
        sel)}); if (!e) return null; const s = e.querySelectorAll('.ch-slot'), emb = e.querySelector('.emb-slot'), im = s[0] && s[0].querySelector('img'), c = e.cloneNode(true);
  c.querySelectorAll('.ch-slot').forEach((k) => k.remove()); return { text: e.textContent, plain: c.textContent, n: s.length, after: !!s[0] && !!emb && emb.nextSibling === s[0], img: im ? im.className : null, tip: s[0] ? s[0].getAttribute('title') : null }; })()`;
// The corner's NAME item: its text, both emblems and where they stand (before
// the name, on its line), whole, in the window, clear of START.
const CORNER =
    `(() => { const it = [...document.querySelectorAll('#mMain .mm-corner [data-corner]')].find((e) => e.textContent.startsWith('NAME')); if (!it) return null;
  const s = it.querySelector('.emb-slot'), c = it.querySelector('.ch-slot'), svg = s && s.querySelector('svg'), im = c && c.querySelector('img'), r = it.getBoundingClientRect(), st = document.querySelector('#mMain .act-start').getBoundingClientRect();
  const rg = document.createRange(), tn = [...it.childNodes].find((n) => n.nodeType === 3); if (tn) rg.selectNodeContents(tn);
  const tb = tn && rg.getBoundingClientRect(), sb = s && s.getBoundingClientRect(), cb = c && c.getBoundingClientRect(), shown = !!c && getComputedStyle(c).display !== 'none' && cb.width > 0;
  const onLine = (b) => !!b && !!tb && b.top < tb.bottom && b.bottom > tb.top && b.right <= tb.left + 0.5;
  return { text: it.textContent, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, ch: !!c, after: !!c && s && s.nextSibling === c, shown, img: im ? im.className : null,
    embLine: onLine(sb), chLine: shown && onLine(cb) && !!sb && sb.right <= cb.left + 0.5,
    whole: it.scrollWidth <= it.clientWidth + 0.5, inWin: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    clear: !(r.left < st.right - 0.5 && r.right > st.left + 0.5 && r.top < st.bottom - 0.5 && r.bottom > st.top + 0.5),
    lines: tn ? new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size : 0 }; })()`;
// ZEITFAHREN's header: where FAHRER's word begins and where the first row's
// name begins (after its slots).
const HEAD =
    `(() => { const th = document.querySelector('.pg-board .bb-thead th.c1'), td = document.querySelector('.pg-board .bb-scroll tbody tr:not(.gap) td.c1'), nm = td && [...td.childNodes].find((n) => n.nodeType === 3); if (!th || !nm) return null;
  const box = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); };
  return { word: th.textContent, head: Math.round(box(th).left * 10) / 10, name: Math.round(box(nm).left * 10) / 10, col: !!td.querySelector('.ch-slot') }; })()`;
// The lobby's rows: the winner slots in .lb-l1 and whether the first stands
// right before the name, its image, the rank column's emblem, the name's left
// edge; at an Alien with a winner image, whether its painted extent reaches
// into the image.
const LOBBY =
    `[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].map((r) => { const l1 = r.querySelector('.lb-l1'), nm = r.querySelector('.lb-name'), ch = l1.querySelectorAll('.ch-slot'), s = ch[0], im = s && s.querySelector('img'), g = r.querySelector('.lb-rank svg');
  const al = g && g.classList.contains('emb-alien') ? g : null, ib = im && im.getBoundingClientRect(), b = s && s.getBoundingClientRect();
  const U = al && [...al.querySelectorAll('*')].map((k) => k.getBoundingClientRect()).filter((q) => q.width > 0 || q.height > 0).reduce((u, q) => ({ l: Math.min(u.l, q.left), r: Math.max(u.r, q.right), t: Math.min(u.t, q.top), b: Math.max(u.b, q.bottom) }), { l: 1e9, r: -1e9, t: 1e9, b: -1e9 });
  return { name: nm.textContent, n: r.querySelectorAll('.ch-slot').length, before: !!s && s.nextElementSibling === nm, img: im ? im.className : null, tip: s ? s.getAttribute('title') : null, rank: g ? g.getAttribute('class') : '',
    nameX: Math.round(nm.getBoundingClientRect().left * 10) / 10, left: b ? Math.round(b.left * 10) / 10 : null, w: b ? Math.round(b.width * 10) / 10 : null,
    over: !!(U && ib && U.l < ib.right && U.r > ib.left && U.t < ib.bottom && U.b > ib.top) }; })`;
const DECODED =
    `(async () => { const im = [...document.querySelectorAll('img.champ')]; const bad = []; for (const i of im) { try { await i.decode(); } catch (e) { bad.push(i.className + ' ' + e); } if (!i.naturalWidth) bad.push(i.className + ' 0 wide'); } return { n: im.length, bad }; })()`;
const size = async (page, w, h) => {
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: w, height: h, deviceScaleFactor: 1, mobile: false});
  await sleep(400);
};
const fahren = (page, track) => page.ev(`APEX._settings.track = ${
    JSON.stringify(
        track)}; APEX._settings.pick = 'tt'; APEX._ui.goScr('main'); APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.renderMain()`);
const zeitfahren = async (page) => {
  await page.ev('APEX._ui.goScr("tt")');
  await page.waitFor(
      'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 8',
      10000);
};
const exceptions = (page) =>
    page.errors().filter((e) => e.startsWith('exception'));
// The results board of an open road's verified run on a track (the server's
// place 5 of 9 there).
const results = async (page, track) => {
  await page.ev(`(() => { APEX._settings.track = ${
      JSON.stringify(
          track)}; APEX._settings.mode = 'tt'; APEX.subArgs = { track: ${
      JSON.stringify(track)}, bike: 'corsa', time: 75 };
    APEX.sub = { state: 'ok', r: { ok: true, time: 75, kept: true, improved: true, best: 75000, rank: { place: 5, of: 9 }, rankAll: { place: 5, of: 9 } } };
    document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); })()`);
  await page
      .waitFor(
          'document.querySelectorAll("#resOnline table.board tr").length >= 3',
          10000)
      .catch(() => {});
  const rows =
      await readRows(page, '#resOnline table.board tr', 'td:first-child');
  await page.ev('APEX._ui.toMenu()');
  await sleep(300);
  return rows;
};

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {
      track: WIN,
      bike: 'corsa',
      lang: 'de',
      bbike: 'all',
      pick: 'tt',
      mode: 'tt',
    },
    size: [1280, 720],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
  });
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN});
  await page.reload();
  await sleep(300);
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await page
      .waitFor('AX.Online.mine && AX.Online.mine.badge === "expert"', 15000)
      .catch(() => {});
  ok(await page.ev(
         'JSON.stringify(AX.Online.mine && { badge: AX.Online.mine.badge, wins: AX.Online.mine.wins, lastWin: AX.Online.mine.lastWin })') ===
         JSON.stringify({badge: 'expert', wins: OWN, lastWin: 2}),
     'boot: your standing with your wins in AX.Online.mine (' +
         await page.ev('JSON.stringify(AX.Online.mine)') + ')');
  const boardIn = (t) => page.waitFor(
      'APEX._board[' + JSON.stringify(t + '|all') + '] && APEX._board[' +
          JSON.stringify(t + '|all') + '].j',
      15000);

  // ---- The lists, the corner, ZEITFAHREN's header: each size, the control
  // first (its rows' heights).
  for (const [w, h] of [[1280, 720], [900, 600], [640, 360]]) {
    const tag = w + 'x' + h + ' ';
    await size(page, w, h);
    const ctl = {};
    await fahren(page, CTRL);
    await boardIn(CTRL);
    await fahren(page, CTRL);
    await sleep(200);
    ctl.prev = await readRows(page, '#mRight .fb-prev tbody tr', '.c0');
    none(tag + 'FAHREN\'s small board (Waldring)', ctl.prev);
    const cardShown = await page.ev(
        '(() => { const e = document.querySelector("#mMain .tk-card .tb"); return !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0; })()');
    if (cardShown) {
      ctl.card = await readRows(page, '#mMain .tk-card .tb .tb-row', 'b');
      none(tag + 'the track card\'s top 3 (Waldring)', ctl.card);
    }
    await zeitfahren(page);
    ctl.tt = await readRows(page, '.pg-board .bb-scroll tbody tr', '.c0');
    none(tag + 'ZEITFAHREN\'s board (Waldring)', ctl.tt);
    let hd = await page.ev(HEAD);
    ok(!!hd && !hd.col && Math.abs(hd.head - hd.name) <= 1,
       tag + 'ZEITFAHREN without the column: FAHRER over the names (' +
           JSON.stringify(hd) + ')');
    ctl.res = await results(page, CTRL);
    none(tag + 'the results board (Waldring)', ctl.res);

    await fahren(page, WIN);
    await boardIn(WIN);
    await fahren(page, WIN);
    await sleep(200);
    const c = await page.ev(CORNER);
    if (w > 700) {
      ok(!!c && c.text === 'NAME · ' + NAME && c.emb === 'emb-expert' &&
             c.after && c.shown && c.img === 'champ champ-s' + stage(OWN),
         tag +
             'the corner: your rank emblem, then your winner emblem (3), before your name; the text as before (' +
             JSON.stringify(c) + ')');
      ok(!!c && c.lines === 1 && c.embLine && c.chLine,
         tag +
             'the corner: NAME · <name> on one line, both emblems on it before the name (' +
             JSON.stringify(
                 c && {lines: c.lines, embLine: c.embLine, chLine: c.chLine}) +
             ')');
    } else {
      ok(!!c && c.text === 'NAME · ' + NAME && c.emb === 'emb-expert' &&
             c.embLine && !c.shown,
         tag + 'the corner: the rank emblem only, the winner\'s hidden (' +
             JSON.stringify(c) + ')');
      ok(!!c && c.lines === 1,
         tag + 'the corner: NAME · <name> on one line (' +
             JSON.stringify(c && {lines: c.lines}) + ')');
    }
    ok(!!c && c.whole && c.inWin && c.clear,
       tag + 'the corner\'s NAME item whole, in the window, clear of START (' +
           JSON.stringify(
               c && {whole: c.whole, inWin: c.inWin, clear: c.clear}) +
           ')');
    judge(
        tag + 'FAHREN\'s small board',
        await readRows(page, '#mRight .fb-prev tbody tr', '.c0'), wantWin,
        ctl.prev);
    if (cardShown) {
      judge(
          tag + 'the track card\'s top 3',
          await readRows(page, '#mMain .tk-card .tb .tb-row', 'b'), wantWin,
          ctl.card);
      const me = await page.ev(ownLine('#mMain .tk-card .tb .tb-me'));
      ok(!!me && me.n === 1 && me.after &&
             me.img === 'champ champ-s' + stage(OWN) && me.tip === tipOf(OWN) &&
             me.text === me.plain && /^DU · 5/.test(me.text),
         tag +
             'the track card\'s own line (DU · 5) with your 3 after your rank (' +
             JSON.stringify(me) + ')');
    } else {
      console.log(
          '     ' + tag +
          '(the track card\'s top 3 are not shown in a window this low: style.css @media (max-height: 520px))');
    }
    if (w === 1280) await shot(page, 'champ-slots-1280.png');
    if (w === 900) await shot(page, 'champ-corner-900.png');
    await zeitfahren(page);
    judge(
        tag + 'ZEITFAHREN\'s board',
        await readRows(page, '.pg-board .bb-scroll tbody tr', '.c0'), wantWin,
        ctl.tt);
    hd = await page.ev(HEAD);
    ok(!!hd && hd.col && Math.abs(hd.head - hd.name) <= 1,
       tag + 'ZEITFAHREN with the column: FAHRER over the names (' +
           JSON.stringify(hd) + ')');
    if (w === 1280) await shot(page, 'champ-zeitfahren-1280.png');
    judge(
        tag + 'the results board', await results(page, WIN), wantWin, ctl.res);
  }
  await size(page, 1280, 720);

  // ---- Capo Vento: no row has wins, your place (77) far below the rows sent:
  // the column is there for your own line alone.
  await fahren(page, FAR);
  await boardIn(FAR);
  await fahren(page, FAR);
  await sleep(200);
  const fp = await readRows(page, '#mRight .fb-prev tbody tr', '.c0');
  const pin = fp[fp.length - 1] || {};
  judge(
      'Capo Vento: FAHREN\'s small board (your pinned DU row: 3)', fp,
      (place) => (place === 77 ? OWN : 0));
  ok(pin.place === 77 && /DU/.test(pin.text),
     'Capo Vento: FAHREN\'s small board pins your place 77 (' +
         JSON.stringify(pin) + ')');
  judge(
      'Capo Vento: the track card\'s top 3 (empty slots)',
      await readRows(page, '#mMain .tk-card .tb .tb-row', 'b'), wantNone);
  const cme = await page.ev(ownLine('#mMain .tk-card .tb .tb-me'));
  ok(!!cme && cme.n === 1 && cme.after &&
         cme.img === 'champ champ-s' + stage(OWN) && cme.text === cme.plain &&
         /^DU · 77/.test(cme.text),
     'Capo Vento: the track card\'s own line (DU · 77) with your 3 (' +
         JSON.stringify(cme) + ')');
  await zeitfahren(page);
  judge(
      'Capo Vento: ZEITFAHREN\'s board (empty slots)',
      await readRows(page, '.pg-board .bb-scroll tbody tr', '.c0'), wantNone);
  const bm = await page.ev(ownLine('.pg-board .bb-me'));
  ok(!!bm && bm.n === 1 && bm.after &&
         bm.img === 'champ champ-s' + stage(OWN) && bm.tip === tipOf(OWN) &&
         bm.text === bm.plain && /DU/.test(bm.text) && /77/.test(bm.text),
     'Capo Vento: ZEITFAHREN\'s own line with your 3 after your rank (' +
         JSON.stringify(bm) + ')');
  const fh = await page.ev(HEAD);
  ok(!!fh && fh.col && Math.abs(fh.head - fh.name) <= 1,
     'Capo Vento: FAHRER over the names, the column there for your own line (' +
         JSON.stringify(fh) + ')');
  await shot(page, 'champ-own-1280.png');

  const dec = await page.ev(DECODED);
  ok(dec.n > 0 && !dec.bad.length,
     'every img.champ shown decodes (' + dec.n + ', ' + dec.bad.join(' | ') +
         ')');

  // ---- The lobby, put in by hand: you, Anna (proven, ALIEN, 2 wins), Bert
  // (not proven, 5 wins).
  await page.ev(
      `(() => { const L = AX.Online.Lobby, P = (id, name, j, x) => Object.assign({ id, name, bike: 'corsa', joined: j, st: 'lobby', ready: false, race: 0, res: null, best: null, wet: false, dev: 'keys' }, x);
    L.status = 'in'; L.code = 'TESTA'; L.meta = P(${JSON.stringify(ME)}, ${
          JSON.stringify(
              NAME)}, 1, { track: 'pass', laps: 3, sky: 'violet', pf: ${
          JSON.stringify(PF.me)} });
    L.peers = { [L.meta.id]: Object.assign({}, L.meta), ${
          JSON.stringify(ANNA)}: P(${JSON.stringify(ANNA)}, 'Anna', 2, { pf: ${
          JSON.stringify(PF.anna)} }), ${JSON.stringify(BERT)}: P(${
          JSON.stringify(
              BERT)}, 'Bert', 3, { pf: ${JSON.stringify(PF.bert)} }) };
    APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.goScr('lobby'); L.onchange(); })()`);
  await page
      .waitFor(
          'document.querySelector("#mMain .lobby-panel .lb-rank svg.emb-alien")',
          10000)
      .catch(() => {});
  const lobbyWant = {[NAME]: OWN, Anna: 2, Bert: 0};
  for (const [w, h] of [[1280, 720], [900, 600]]) {
    const tag = w + 'x' + h + ' the lobby';
    await size(page, w, h);
    await page.ev('APEX._ui.renderMain()');
    await sleep(200);
    const r = await page.ev(LOBBY);
    const X = r.map((x) => x.nameX);
    const L = r.map((x) => x.left);
    const W = r.map((x) => x.w);
    ok(r.length === 3 && r.every((x) => x.n === 1 && x.before),
       tag +
           ': one winner slot per row in its first line, right before the name (' +
           JSON.stringify(
               r.map((x) => x.name + ':' + x.n + (x.before ? '' : '!'))) +
           ')');
    ok(r.length === 3 &&
           r.every(
               (x) =>
                   (lobbyWant[x.name] ?
                        x.img === 'champ champ-s' + stage(lobbyWant[x.name]) &&
                            x.tip === tipOf(lobbyWant[x.name]) :
                        x.img === null && x.tip === null)),
       tag +
           ': champ-s2 at Anna (proven), none at Bert (not proven), your 3 (' +
           JSON.stringify(r.map((x) => x.name + ':' + x.img)) + ')');
    ok(r.length === 3 && r.every((x) => x.w > 0) &&
           Math.max(...X) - Math.min(...X) <= 0.5 &&
           Math.max(...L) - Math.min(...L) <= 0.5 &&
           Math.max(...W) - Math.min(...W) <= 0.5,
       tag + ': the names in line, the slots of one width (name ' +
           X.join(' ') + ', slot ' + L.join(' ') + ' / ' + W.join(' ') + ')');
    if (w === 1280) {
      ok(r.length === 3 &&
             r.find((x) => x.name === 'Anna').rank === 'emb emb-alien' &&
             r.find((x) => x.name === 'Bert').rank === '',
         tag + ': the rank column as before - Anna\'s ALIEN, none at Bert (' +
             JSON.stringify(r.map((x) => x.name + ':' + x.rank)) + ')');
      ok(r.every((x) => !x.over),
         tag + ': Anna\'s Alien clear of her winner image');
      await shot(page, 'champ-lobby-1280.png');
    }
  }
  await size(page, 1280, 720);
  // The lobby race's results: everyone finished, the same emblems after the
  // rank's.
  await page.ev(`(() => { APEX.net = { race: 1, names: { ${
      JSON.stringify(
          ME)}: ${JSON.stringify(NAME)}, ${JSON.stringify(ANNA)}: 'Anna', ${
      JSON.stringify(
          BERT)}: 'Bert' }, pfs: {}, fins: { ${JSON.stringify(ANNA)}: 80.25, ${
      JSON.stringify(ME)}: 81.5, ${JSON.stringify(BERT)}: 82 }, ended: true };
    APEX.remote = {}; APEX.spectate = false; document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); })()`);
  const nr = await page.ev(
      `[...document.querySelectorAll('#resTable tr')].map((tr) => { const c = tr.children[1], ch = c.querySelectorAll('.ch-slot'), emb = c.querySelector('.emb-slot'), im = ch[0] && ch[0].querySelector('img'), k = c.cloneNode(true);
    k.querySelectorAll('.ch-slot').forEach((e) => e.remove()); return { name: c.textContent, plain: k.textContent, n: ch.length, after: !!ch[0] && !!emb && emb.nextSibling === ch[0], img: im ? im.className : null, left: ch[0] ? Math.round(ch[0].getBoundingClientRect().left * 10) / 10 : null }; })`);
  ok(nr.length === 3 &&
         nr.every((x) => x.n === 1 && x.after && x.name === x.plain) &&
         new Set(nr.map((x) => x.left)).size === 1,
     'the lobby race\'s results: one winner slot per row after the rank\'s, in line, the text unchanged (' +
         JSON.stringify(nr) + ')');
  ok(nr.length === 3 &&
         nr.every(
             (x) =>
                 (lobbyWant[x.name] ?
                      x.img === 'champ champ-s' + stage(lobbyWant[x.name]) :
                      x.img === null)),
     'the lobby race\'s results: champ-s2 at Anna, none at Bert, your 3 (' +
         JSON.stringify(nr.map((x) => x.name + ':' + x.img)) + ')');
  await shot(page, 'champ-netres-1280.png');

  const dec2 = await page.ev(DECODED);
  ok(dec2.n > 0 && !dec2.bad.length,
     'the lobby\'s img.champ decode (' + dec2.n + ', ' + dec2.bad.join(' | ') +
         ')');
  ok(!exceptions(page).length,
     'no exception in the page (' + exceptions(page).join(' | ') + ')');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (page) await page.close();
  } catch (e) {
    // Already closed.
  }
  srv.stop();
}
console.log(fails ? fails + ' FAIL' : 'champ slot checks passed');
process.exit(fails ? 1 : 0);
