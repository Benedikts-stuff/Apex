/* APEX: the rank emblems (Design G) beside the names on every leaderboard and at your own name (Task 3 of
   docs/superpowers/plans/2026-12-13-raenge.md). The real game in headless Chrome (sound off); the server is a stand-in inside the page:
   /api/config answers; /api/board answers nine rows whose badges are 'alien', 'expert', null, 'beginner', yours ('expert', place 5),
   none at all (a server from before the ranks), 'legend' (a badge this game does not know), 'intermediate' and 'constructor' (a word every
   object answers to) - on Waldring your place is 77 of 80 instead, far below the rows sent; /api/ranks answers your id as expert.
   Checks (DE, 1280x720, 900x600, 640x360):
     - ZEITFAHREN's board (.pg-board), FAHREN's small board (.fb-prev), the track card's top 3 (.tk-card .tb, where the window has room
       for it) and the results board (#resOnline table.board): one .emb-slot per row, svg.emb-<badge> exactly where the row has a known
       badge, the slots' left edges in one line and of one width (names aligned), a row's text unchanged by the emblem (no <title>), the
       rank's name as the slot's tooltip, a row with an emblem no taller than one without
     - the corner's NAME item: svg.emb-expert before the name (a 16-character one), whole, in the window, clear of START
     - your own lines outside the top rows - the track card's DU line, ZEITFAHREN's .bb-me, FAHREN's pinned own row - carry your
       emblem (AX.Online.mine); your place beyond the rows sent: FAHREN's small board draws (no bikeShort(undefined) any more)
     - AX.Online.loadMine: an answer for a player you no longer are (a transfer meanwhile) or for an older ask is dropped, an error keeps
       what was known, an answer without you knows nothing, no server or no player asks nothing; a transfer taken in the menu shows the
       new player's emblem; /api/ranks is asked with public ids only, never a secret
   A second page, /api/ranks answering 503 (then never answering): no emblem at the name, AX.Online.mine null, the boards' emblems as
   the board rows say, empty slots on your own lines, no error.
   SHOTS=dir writes ranks-fahren-<w>.png, ranks-zeitfahren-<w>.png (1280, 640) and ranks-far-fahren.png, ranks-far-zeitfahren.png (1280).
     node tools/ui/ranks_board.check.mjs < /dev/null   (exit 1 if a check fails) */
import fs from 'fs';
import path from 'path';
import { startServer, openGame, sleep } from './lib.mjs';

let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const shots = process.env.SHOTS;
const shot = async (page, name) => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await sleep(400); await page.shot(path.join(shots, name)); };
const ME = '0b5a4c1e-1111-4222-8333-944455556666', SECRET = 'c0ffee12'.repeat(6), NAME = 'Wolfgang-Amadeus';      // (16 characters: the longest name)
const OTHER = '7e57a11e-2222-4333-8444-955566667777', OTHER_SECRET = 'b2'.repeat(24);
// the rows of every board by place: [name, badge]; undefined: no field (a server from before the ranks), 'legend' and 'constructor': words the
// game does not know as a rank (the second one a property every object has)
const ROWS = [['Ace', 'alien'], ['Bea', 'expert'], ['Cid', null], ['Dot', 'beginner'], [NAME, 'expert'], ['Old', undefined], ['Neu', 'legend'], ['Ida', 'intermediate'], ['Zed', 'constructor']];
const KNOWN = ['beginner', 'intermediate', 'expert', 'alien'], LABEL = { 'emb-beginner': 'BEGINNER', 'emb-intermediate': 'INTERMEDIATE', 'emb-expert': 'EXPERT', 'emb-alien': 'ALIEN' };
const want = (place) => (place === 77 ? 'emb-expert' : ROWS[place - 1] && KNOWN.includes(ROWS[place - 1][1]) ? 'emb-' + ROWS[place - 1][1] : null);      // (77: your own place on Waldring, your own emblem)
const STAND_IN = (ranks) => `(() => {
  const real = window.fetch.bind(window); window.__asked = []; window.__ranksMode = ${JSON.stringify(ranks)};
  const json = (o, st) => Promise.resolve(new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }));
  const ROWS = ${JSON.stringify(ROWS)}, NAME = ${JSON.stringify(NAME)}, RANK = { ${JSON.stringify(ME)}: 'expert', ${JSON.stringify(OTHER)}: 'alien' };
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
      const q = new URL(s, location.href).searchParams, track = q.get('track'), far = track === 'waldring';      // (Waldring: your place far below the rows sent)
      const rows = ROWS.map(([name, badge], i) => Object.assign({ place: i + 1, runId: track + (i + 1), name: far && name === NAME ? 'Eva' : name, me: !far && name === NAME, bike: ['corsa', 'strada', 'duetto'][i % 3],
        weather: i === 3 ? 'wet' : 'dry', device: 'keys', steerAssist: false, level: 'pro', time: 70 + i * 1.25, when: '2026-12-13' }, badge === undefined ? {} : { badge }));
      return json({ track, bike: q.get('bike'), riders: far ? 80 : rows.length, me: far ? { place: 77, of: 80, time: 99.9, runId: 'w77' } : { place: 5, of: rows.length, time: 75, runId: track + 5 }, rows });
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;

// a board's rows (no gap, no placeholder): its place, its slots, the emblem drawn, the slot's tooltip and box, the row's text with and without the slots
const READ = (rowSel, placeSel) => `(() => [...document.querySelectorAll(${JSON.stringify(rowSel)})].filter((r) => !r.classList.contains('gap') && !r.classList.contains('ph')).map((r) => {
  const slots = r.querySelectorAll('.emb-slot'), s = slots[0], svg = s && s.querySelector('svg'), b = s && s.getBoundingClientRect(), c = r.cloneNode(true);
  c.querySelectorAll('.emb-slot').forEach((e) => e.remove());
  return { place: +((r.querySelector(${JSON.stringify(placeSel)}) || {}).textContent), n: slots.length, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null,
    tip: s ? s.getAttribute('title') : null, left: b ? Math.round(b.left * 10) / 10 : null, w: b ? Math.round(b.width * 10) / 10 : null, text: r.textContent, plain: c.textContent,
    titles: r.querySelectorAll('.emb-slot title').length, h: Math.round(r.getBoundingClientRect().height * 10) / 10 };
}))()`;
function judge(tag, rows, expect = want) {
  if (!rows || !rows.length) { ok(false, tag + ': rows to read'); return; }
  ok(rows.every((r) => r.n === 1), tag + ': one emblem slot per row (' + rows.map((r) => r.place + ':' + r.n).join(' ') + ')');
  ok(rows.every((r) => r.emb === expect(r.place)), tag + ': the emblem exactly where the row has a known badge (' + rows.map((r) => r.place + ':' + (r.emb || '-')).join(' ') + ')');
  const L = rows.map((r) => r.left), W = rows.map((r) => r.w);
  ok(rows.every((r) => r.n) && Math.max(...L) - Math.min(...L) <= 1 && Math.max(...W) - Math.min(...W) <= 0.5 && Math.min(...W) >= 6, tag + ': the slots in one line and of one width, emblem or not (left ' + L.join(' ') + ', width ' + W.join(' ') + ')');
  ok(rows.every((r) => r.text === r.plain && !r.titles), tag + ': a row\'s text unchanged by the emblem (' + JSON.stringify(rows[0].text) + ')');
  ok(rows.every((r) => (r.emb ? r.tip === LABEL[r.emb] : r.tip === null)), tag + ': the rank\'s name as the tooltip, none on an empty slot (' + rows.map((r) => r.place + ':' + r.tip).join(' ') + ')');
  const hw = rows.filter((r) => r.emb).map((r) => r.h), ho = rows.filter((r) => !r.emb).map((r) => r.h);
  ok(!hw.length || !ho.length || Math.max(...hw) <= Math.max(...ho) + 0.5, tag + ': a row with an emblem no taller than one without (' + hw.join(' ') + ' / ' + ho.join(' ') + ')');
}
// the corner's NAME item: its text, the emblem and where it stands, whole and in the window, clear of START, the right column above the corner
const CORNER = `(() => { const it = [...document.querySelectorAll('#mMain .mm-corner [data-corner]')].find((e) => e.textContent.startsWith('NAME')); if (!it) return null;
  const s = it.querySelector('.emb-slot'), svg = s && s.querySelector('svg'), r = it.getBoundingClientRect(), st = document.querySelector('#mMain .act-start').getBoundingClientRect(), c = it.parentElement.getBoundingClientRect(), col = document.getElementById('mRight');
  return { text: it.textContent, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, first: !!s && it.firstChild === s, tip: s ? s.getAttribute('title') : null, titles: it.querySelectorAll('title').length,
    whole: it.scrollWidth <= it.clientWidth + 0.5, inWin: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    clear: !(r.left < st.right - 0.5 && r.right > st.left + 0.5 && r.top < st.bottom - 0.5 && r.bottom > st.top + 0.5), above: !col || col.getBoundingClientRect().bottom <= c.top + 0.5,
    sh: s ? Math.round(s.getBoundingClientRect().height * 10) / 10 : 0, ih: Math.round(r.height * 10) / 10 }; })()`;
const embOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const svg = e.querySelector('.emb-slot svg');
  return { text: e.textContent, n: e.querySelectorAll('.emb-slot').length, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, titles: e.querySelectorAll('title').length,
    shown: getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0 }; })()`;
// ZEITFAHREN's own line (your place below the rows): the emblem at its start, the time still at its end
const BBME = `(() => { const m = document.querySelector('.pg-board .bb-me'); if (!m) return null; const s = m.querySelector('.emb-slot'), svg = s && s.querySelector('svg'), t = m.querySelector(':scope > span:last-child'), cs = getComputedStyle(m), R = m.getBoundingClientRect();
  const sb = s && s.getBoundingClientRect(), tb = t && t.getBoundingClientRect();
  return { text: m.textContent, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, titles: m.querySelectorAll('title').length,
    start: !!sb && Math.abs(sb.left - (R.left + parseFloat(cs.paddingLeft))) <= 1, end: !!tb && Math.abs(tb.right - (R.right - parseFloat(cs.paddingRight))) <= 1, order: !!sb && !!tb && sb.right <= tb.left,
    timeBig: !!t && !!s && parseFloat(getComputedStyle(t).fontSize) > parseFloat(getComputedStyle(s).fontSize) }; })()`;
const size = async (page, w, h) => { await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(400); };
const fahren = (page, track) => page.ev(`APEX._settings.track = ${JSON.stringify(track)}; APEX._settings.pick = 'tt'; APEX._ui.goScr('main'); APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.renderMain()`);
const exceptions = (page) => page.errors().filter((e) => e.startsWith('exception'));

const srv = await startServer();
let page;
try {
  // ---- the server answers: your rank is expert
  page = await openGame(srv.port, { settings: { track: 'pass', bike: 'corsa', lang: 'de', bbike: 'all', pick: 'tt', mode: 'tt' }, size: [1280, 720], storage: { apex_online_v1: { id: ME, secret: SECRET, name: NAME } } });
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: STAND_IN('ok') });
  await page.reload(); await sleep(300);
  await page.waitFor('window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")', 120000);
  await page.waitFor('["pass", "waldring"].every((t) => APEX._board[t + "|all"] && APEX._board[t + "|all"].j)', 30000);
  await page.waitFor('AX.Online.mine && AX.Online.mine.badge === "expert"', 15000).catch(() => {});
  ok(await page.ev('JSON.stringify(AX.Online.mine && { badge: AX.Online.mine.badge, tiers: AX.Online.mine.tiers, t: typeof AX.Online.mine.t })') === JSON.stringify({ badge: 'expert', tiers: { pass: 'g' }, t: 'number' }), 'boot: your standing from the server in AX.Online.mine (' + await page.ev('JSON.stringify(AX.Online.mine)') + ')');
  await page.waitFor('document.querySelector("#mMain .mm-corner [data-corner] .emb-slot svg.emb-expert")', 10000).catch(() => {});
  for (const [w, h] of [[1280, 720], [900, 600], [640, 360]]) {
    const tag = w + 'x' + h + ' ';
    await size(page, w, h); await fahren(page, 'pass'); await sleep(200);
    const c = await page.ev(CORNER);
    ok(!!c && c.text === 'NAME · ' + NAME && c.emb === 'emb-expert' && c.first && c.tip === 'EXPERT' && !c.titles, tag + 'the corner: your emblem (expert) before your name, the text as before (' + JSON.stringify(c) + ')');
    ok(!!c && c.whole && c.inWin && c.clear && c.above, tag + 'the corner\'s NAME item whole, in the window, clear of START, the right column above it (' + JSON.stringify(c) + ')');
    judge(tag + 'FAHREN\'s small board', await page.ev(READ('#mRight .fb-prev tbody tr', '.c0')));
    const tb = await page.ev(embOf('#mMain .tk-card .tb'));
    if (tb && tb.shown) {
      judge(tag + 'the track card\'s top 3', await page.ev(READ('#mMain .tk-card .tb .tb-row', 'b')));
      const me = await page.ev(embOf('#mMain .tk-card .tb .tb-me'));
      ok(!!me && me.n === 1 && me.emb === 'emb-expert' && /^DU · 5/.test(me.text) && !me.titles, tag + 'the track card\'s own line (place 5) with your emblem (' + JSON.stringify(me) + ')');
    } else console.log('     ' + tag + '(the track card\'s top 3 are not shown in a window this low: style.css @media (max-height: 520px))');
    if (w !== 900) await shot(page, 'ranks-fahren-' + w + '.png');
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor('document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 8', 10000);
    judge(tag + 'ZEITFAHREN\'s board', await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0')));
    if (w !== 900) await shot(page, 'ranks-zeitfahren-' + w + '.png');
  }
  await size(page, 1280, 720);

  // ---- Waldring: your place (77) far below the rows sent
  try {
    await fahren(page, 'waldring'); await sleep(200);
    const rows = await page.ev(READ('#mRight .fb-prev tbody tr', '.c0')), last = rows[rows.length - 1] || {};
    ok(last.place === 77 && /DU/.test(last.text) && last.emb === 'emb-expert', 'Waldring: FAHREN\'s small board draws, your place 77 pinned at its end with your emblem (' + JSON.stringify(last) + ')');
    judge('Waldring: FAHREN\'s small board', rows);
    const me = await page.ev(embOf('#mMain .tk-card .tb .tb-me'));
    ok(!!me && me.emb === 'emb-expert' && /^DU · 77/.test(me.text), 'Waldring: the track card\'s own line (77) with your emblem (' + JSON.stringify(me) + ')');
    await shot(page, 'ranks-far-fahren.png');
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor('document.querySelector(".pg-board .bb-me")', 10000);
    const bm = await page.ev(BBME);
    ok(!!bm && bm.emb === 'emb-expert' && /DU/.test(bm.text) && /77/.test(bm.text) && !bm.titles, 'Waldring: ZEITFAHREN\'s own line carries your emblem (' + JSON.stringify(bm) + ')');
    ok(!!bm && bm.start && bm.end && bm.order && bm.timeBig, 'Waldring: ZEITFAHREN\'s own line: the emblem at its start, the time (in its own size) at its end (' + JSON.stringify(bm) + ')');
    judge('Waldring: ZEITFAHREN\'s board', await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0')));
    await shot(page, 'ranks-far-zeitfahren.png');
  } catch (e) { ok(false, 'Waldring: drawn without an exception (' + (e && e.message) + ')'); }
  await fahren(page, 'pass');

  // ---- the results board (an open road's verified run)
  await page.ev(`(() => { APEX._settings.track = 'pass'; APEX._settings.mode = 'tt'; APEX.subArgs = { track: 'pass', bike: 'corsa', time: 75 };
    APEX.sub = { state: 'ok', r: { ok: true, time: 75, kept: true, improved: true, best: 75000, rank: { place: 5, of: 8 }, rankAll: { place: 5, of: 8 } } };
    document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); })()`);
  await page.waitFor('document.querySelectorAll("#resOnline table.board tr").length >= 5', 10000).catch(() => {});
  judge('the results board', await page.ev(READ('#resOnline table.board tr', 'td:first-child')));
  await page.ev('APEX._ui.toMenu()'); await sleep(300);

  // ---- AX.Online.loadMine: what it keeps, what it drops, when it asks
  const u = await page.ev(`(async () => {
    const O = AX.Online, me0 = O.me, ranks0 = O.ranks, up0 = O.up, out = {};
    const ans = (id, badge) => ({ players: { [id]: { name: 'x', badge, tiers: {}, bests: {} } } });
    try {
      let rel; O.ranks = (ids) => (ids[0] === me0.id ? new Promise((r) => { rel = () => r(ans(me0.id, 'alien')); }) : Promise.resolve(ans(ids[0], 'intermediate')));
      const p1 = O.loadMine(); O.adopt({ id: ${JSON.stringify(OTHER)}, secret: ${JSON.stringify(OTHER_SECRET)}, name: 'Other' }); out.afterAdopt = O.mine;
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
  ok(!u.err && u.afterAdopt === null && u.transfer === 'intermediate', 'loadMine: a transfer forgets the old standing; the old player\'s late answer is dropped (' + JSON.stringify(u) + ')');
  ok(u.order === 'expert', 'loadMine: an older ask answering last does not overwrite the newer one (' + u.order + ')');
  ok(u.error === 'expert', 'loadMine: an error keeps what was known (' + u.error + ')');
  ok(u.none === null && u.noneMine === null, 'loadMine: an answer without you: nothing known, no emblem (' + u.none + ')');
  ok(u.off === null && u.noMe === null && u.asked === 0, 'loadMine: no server or no player of your own: null, nothing asked (' + JSON.stringify([u.off, u.noMe, u.asked]) + ')');
  ok(u.back === 'expert', 'loadMine: your standing back (' + u.back + ')');

  // ---- a transfer taken in the menu: the new player's emblem at the name
  const link = '#me=' + Buffer.from(JSON.stringify({ id: OTHER, secret: OTHER_SECRET, name: 'Other' })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await page.ev('location.hash = ' + JSON.stringify(link));
  await page.waitFor('(() => { const b = document.getElementById("nameBox"); return !!b && !b.classList.contains("hidden") && b.classList.contains("take"); })()', 10000);
  await page.ev('document.querySelector("#takeBtns .pbtn").click()');      // (JA)
  await page.waitFor('AX.Online.me.id === ' + JSON.stringify(OTHER) + ' && document.querySelector("#mMain .mm-corner [data-corner] .emb-slot svg.emb-alien")', 10000).catch(() => {});
  const tc = await page.ev(CORNER);
  ok(!!tc && tc.text === 'NAME · Other' && tc.emb === 'emb-alien', 'a transfer taken: the corner shows the new player\'s emblem (' + JSON.stringify(tc) + ')');

  // ---- what was asked: public ids only
  const asked = await page.ev('window.__asked.slice()'), rk = asked.filter((s) => s.includes('/api/ranks'));
  ok(rk.length >= 2 && rk.every((s) => new RegExp('/api/ranks\\?ids=(' + ME + '|' + OTHER + ')$').test(s)), '/api/ranks asked with your public id alone (' + rk.join(' ') + ')');
  ok(!asked.some((s) => s.includes(SECRET) || s.includes(OTHER_SECRET)), 'no secret in any request\'s address');
  ok(!exceptions(page).length, 'no exception in the page (' + exceptions(page).join(' | ') + ')');
  await page.close(); page = null;

  // ---- /api/ranks answers 503, then not at all: no emblem at the name, the boards as their rows say, no error
  page = await openGame(srv.port, { settings: { track: 'pass', bike: 'corsa', lang: 'de', bbike: 'all', pick: 'tt', mode: 'tt' }, size: [1280, 720], storage: { apex_online_v1: { id: ME, secret: SECRET, name: NAME } } });
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: STAND_IN(503) });
  await page.reload(); await sleep(300);
  await page.waitFor('window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")', 120000);
  await page.waitFor('APEX._board["pass|all"] && APEX._board["pass|all"].j && window.__asked.some((s) => s.includes("/api/ranks"))', 30000);
  await sleep(500);
  for (const mode of [503, 'hang']) {
    if (mode === 'hang') await page.ev('window.__ranksMode = "hang"; AX.Online.loadMine(); 0');
    await fahren(page, 'pass'); await sleep(200);
    const c = await page.ev(CORNER), mine = await page.ev('AX.Online.mine');
    ok(mine === null && !!c && c.text === 'NAME · ' + NAME && !c.emb && c.whole, mode + ': no emblem at your name, the item as before, AX.Online.mine null (' + JSON.stringify(c) + ')');
    judge(mode + ': FAHREN\'s small board', await page.ev(READ('#mRight .fb-prev tbody tr', '.c0')));
    judge(mode + ': the track card\'s top 3', await page.ev(READ('#mMain .tk-card .tb .tb-row', 'b')));
    const me = await page.ev(embOf('#mMain .tk-card .tb .tb-me'));
    ok(!!me && me.n === 1 && !me.emb && /^DU · 5/.test(me.text), mode + ': the track card\'s own line: an empty slot (' + JSON.stringify(me) + ')');
    await page.ev('APEX._ui.goScr("tt")');
    await page.waitFor('document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 8', 10000);
    judge(mode + ': ZEITFAHREN\'s board', await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0')));
  }
  const errs = page.errors().filter((e) => !/favicon/i.test(e));
  ok(!errs.length, '503 / no answer: no error in the page (' + errs.join(' | ').slice(0, 300) + ')');
} catch (e) { ok(false, 'ran through: ' + (e && e.message)); }
finally { try { if (page) await page.close(); } catch (e) { /* closed */ } srv.stop(); }
console.log(fails ? fails + ' FAIL' : 'ranks board checks passed');
process.exit(fails ? 1 : 0);
