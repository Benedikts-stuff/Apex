/**
 * @fileoverview UI check: continue on another device (the profile item
 * AUF ANDEREM GERÄT WEITERFAHREN). Two origins stand for two browsers
 * (tools/lobbyserve.py answers /api/config, so the profile item shows).
 *
 * - Page 1 (localhost) has player P1: the profile item copies the link
 *   (clipboard stubbed), the warning shows as a toast. The link has the
 *   player in its fragment, nothing in its query.
 * - Page 2 (127.0.0.1) has its own player P2 and opens the link: the fragment
 *   is gone from the address at once (a ?lobby= query stays) and the box
 *   asks. NEIN by the pad's B: P2 is kept (the box keeps no secret). Opened
 *   again, JA by keys (Left, Enter): AX.Online.me is P1, stored too. A link
 *   pasted while that tab is in the lobby is asked about only once the lobby
 *   is left.
 * - A bad fragment asks nothing and is gone from the address too.
 *
 * With SHOTS=dir it writes task-11-confirm.png, task-11-profile.png and
 * task-11-copyfail.png (1280x720) into dir. Needs python3 and Chrome (see
 * tools/ui/lib.mjs).
 *
 *     node tools/ui/transfer.check.mjs
 *     SHOTS=shots node tools/ui/transfer.check.mjs
 */
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const P1 = {
  id: '11111111-1111-4111-8111-111111111111',
  secret: 'a1'.repeat(24),
  name: 'Anna',
};
const P2 = {
  id: '22222222-2222-4222-8222-222222222222',
  secret: 'b2'.repeat(24),
  name: 'Bert',
};
const SET = {
  track: 'pass',
  bike: 'corsa',
  lang: 'de',
  quality: 'trash',
};
const MENU =
    'window.AX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const BOX =
    '(() => { const b = document.getElementById("nameBox"); return !!b && !b.classList.contains("hidden") && b.classList.contains("take"); })()';
const key = (p, k) => p.ev(
    `(() => { const t = document.getElementById("nameIn"); for (const ty of ['keydown', 'keyup']) t.dispatchEvent(new KeyboardEvent(ty, { key: ${
        JSON.stringify(
            k)}, code: ${JSON.stringify(k)}, bubbles: true })); })()`);
const stored = (p) =>
    p.ev('JSON.parse(localStorage.getItem("apex_online_v1")).id');

const srv = await startServer({lobby: true});
let A;
let B;
let C;
try {
  A = await openGame(srv.port, {
    host: 'localhost',
    storage: {apex_online_v1: P1},
    settings: SET,
    size: [1280, 720],
  });
  await A.waitFor(MENU, 300000);
  await A.waitFor('AX.Online.up === true', 20000);
  await A.ev(
      '(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__clip = t; return Promise.resolve(); } }, configurable: true }); })()');
  const items = await A.ev(
      '[...document.querySelectorAll("#mMain [data-corner]")].map((e) => e.textContent.trim())');
  ok(items.includes('AUF ANDEREM GERÄT WEITERFAHREN'),
     'the profile item is in the corner: ' + items.join(' | '));
  // A slow page may read the toast after its 5 s are up: an observer
  // remembers what it said while it showed.
  await A.ev(
      '(() => { const e = document.getElementById("toast"); new MutationObserver(() => { if (e.classList.contains("show")) window.__toast = e.textContent; }).observe(e, { attributes: true, childList: true, characterData: true, subtree: true }); })()');
  await A.ev(
      '[...document.querySelectorAll("#mMain [data-corner]")].find((e) => e.textContent.includes("WEITERFAHREN")).click()');
  await A.waitFor('window.__clip', 5000);
  const link = await A.ev('window.__clip');
  const u = new URL(link);
  ok(u.origin === 'http://localhost:' + srv.port && u.search === '' &&
         u.hash.startsWith('#me='),
     'the link: origin + path + #me=, no query (' + u.origin + u.pathname +
         u.search + ')');
  ok(!link.includes(P1.secret), 'the secret is not in the link as plain text');
  await A.waitFor('window.__toast', 5000).catch(() => {});
  const tt = await A.ev('window.__toast');
  ok(tt === 'Wer diesen Link hat, fährt unter deinem Namen.',
     'the warning shows: ' + tt);
  if (shots) {
    await A.ev('window.__toast = null');
    await A.ev(
        'document.getElementById("toast").classList.contains("show") || [...document.querySelectorAll("#mMain [data-corner]")].find((e) => e.textContent.includes("WEITERFAHREN")).click()');
    await sleep(600);
    await A.shot(path.join(shots, 'task-11-profile.png'));
  }

  ok((await A.ev(
         '(document.querySelector("#mMain .corner-note") || {}).textContent')) ===
         'Deine Zeiten hängen an diesem Browser.',
     'the note that times belong to this browser stands with the item');

  // The clipboard refuses (a pad press in Firefox / Safari, http, no
  // permission): the link goes in a box to copy by hand, never in a toast.
  await A.ev(
      '(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("denied")); window.__toast = null; })()');
  await A.ev(
      '[...document.querySelectorAll("#mMain [data-corner]")].find((e) => e.textContent.includes("WEITERFAHREN")).click()');
  await A.waitFor(
      'document.getElementById("nameBox") && !document.getElementById("nameBox").classList.contains("hidden")',
      5000);
  const fb = await A.ev(
      '(() => { const i = document.getElementById("nameIn"); return { mode: document.getElementById("nameBox").mode, v: i.value, ro: i.readOnly, sel: i.selectionStart === 0 && i.selectionEnd === i.value.length, why: document.getElementById("nameWhy").textContent, toast: window.__toast || "", focus: document.activeElement === i }; })()');
  ok(fb.mode === 'show' && fb.v === link && fb.ro && fb.sel && fb.focus,
     'clipboard refused: the link stands in a read-only, selected, focused field');
  ok(fb.why === 'Wer diesen Link hat, fährt unter deinem Namen.',
     'with the warning beside it');
  ok(!fb.toast.includes('#me=') && !fb.toast.includes(P1.secret),
     'and no toast carries the link');
  if (shots) await A.shot(path.join(shots, 'task-11-copyfail.png'));
  await A.pad({id: 'Standard Gamepad', buttons: [0, 1]});
  await sleep(1200);
  await A.pad(null);
  await A.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  ok(!(await A.ev('APEX.nameOpen')), 'pad A / B closes the box');
  await A.ev(
      '[...document.querySelectorAll("#mMain [data-corner]")].find((e) => e.textContent.includes("WEITERFAHREN")).click()');
  await A.waitFor(
      'document.getElementById("nameBox").mode === "show" && !document.getElementById("nameBox").classList.contains("hidden")',
      5000);
  await key(A, 'Escape');
  await A.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  ok(true, 'Esc closes it too');
  ok(await A.ev('document.getElementById("nameIn").value') === '',
     'closed: the link is gone from the hidden field (final review M1)');

  // Page 2: its own player, the link opened. NEIN by the pad.
  B = await openGame(srv.port, {
    host: '127.0.0.1',
    storage: {apex_online_v1: P2},
    settings: SET,
    query: '?lobby=TESTA' + u.hash,
    size: [1280, 720],
  });
  await B.waitFor(MENU, 300000);
  await B.waitFor(BOX, 20000);
  ok(await B.ev('location.hash') === '' &&
         await B.ev('location.search') === '?lobby=TESTA',
     'the fragment is gone from the address, the ?lobby= query stays');
  const ask = await B.ev('document.getElementById("nameAsk").textContent');
  ok(ask ===
         'Als Anna weiterfahren? Die Zeiten dieses Browsers gehen verloren.',
     'the box asks: ' + ask);
  ok(await B.ev('document.querySelector("#takeBtns .on").textContent') ===
         'NEIN',
     'NEIN is chosen at first');
  ok((await B.ev('document.getElementById("nameHint").textContent'))
         .includes('NEIN'),
     'the hint row names Esc: NEIN');
  ok(await B.ev('AX.Online.Lobby.status') !== 'in',
     'the lobby waits behind the question');
  ok(await B.ev('document.getElementById("nameKick").textContent') ===
         'WEITERFAHREN',
     'the box has its own kicker');
  ok(await B.ev('document.getElementById("takeBtns").nextElementSibling.id') ===
         'nameHint',
     'the hints stand below the buttons');
  if (shots) await B.shot(path.join(shots, 'task-11-confirm.png'));
  await B.pad({id: 'Standard Gamepad', buttons: [0, 1]});
  await sleep(250);
  await B.pad(null);
  await B.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  ok(await B.ev('AX.Online.me.id') === P2.id && await stored(B) === P2.id,
     'NEIN (pad B): his own player is kept');
  ok(await B.ev(
         'document.getElementById("nameBox").me == null && document.getElementById("nameIn").value === ""'),
     'NEIN: the other player\'s secret is not kept in the box (final review M1)');
  await B.waitFor('AX.Online.Lobby.status === "in"', 30000);
  ok(true, 'the lobby is joined once the question is answered');

  // Again: the same link, JA by the keys.
  await B.ev('location.assign("about:blank")');
  await sleep(500);
  await B.reload();
  await B.waitFor(MENU, 300000);
  await B.waitFor(BOX, 20000);
  ok(await B.ev('location.hash') === '',
     'reopened: the fragment is gone at once again');
  await key(B, 'ArrowLeft');
  ok(await B.ev('document.querySelector("#takeBtns .on").textContent') === 'JA',
     'ArrowLeft chooses JA');
  await key(B, 'Enter');
  await B.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  ok(await B.ev('AX.Online.me.id') === P1.id &&
         await B.ev('AX.Online.me.secret') === P1.secret &&
         await B.ev('AX.Online.me.name') === 'Anna',
     'JA: AX.Online.me is the first browser\'s player');
  ok(await stored(B) === P1.id, 'and it is stored');

  // A link pasted while the tab is in a lobby: stripped at once, asked only
  // once the lobby is left, so the presence never carries one player while
  // AX.Online.me is another.
  await B.waitFor('AX.Online.Lobby.status === "in"', 30000);
  const p2link = '#me=' + Buffer.from(JSON.stringify(P2)).toString('base64url');
  await B.ev('location.hash = ' + JSON.stringify(p2link));
  await sleep(1500);
  ok(await B.ev('location.hash') === '' && !(await B.ev(BOX)),
     'in a lobby: the link is stripped, nothing asked yet');
  ok(await B.ev('AX.Online.me.id') === P1.id &&
         await B.ev('AX.Online.Lobby.meta.id') === P1.id,
     'in a lobby: still the same player, in the presence too');
  await B.ev('APEX._ui.menuItem("leave")');
  await B.waitFor(BOX, 10000);
  ok(await B.ev('AX.Online.Lobby.status') !== 'in' &&
         (await B.ev('document.getElementById("nameAsk").textContent'))
             .includes('Bert'),
     'the lobby left: now asked about Bert');
  await key(B, 'Escape');
  await B.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  ok(await B.ev('AX.Online.me.id') === P1.id, 'Esc: he stays Anna');
  // A join under way holds the question too; a join that failed ('error':
  // no presence) does not.
  await B.ev(
      'AX.Online.Lobby.status = "joining"; location.hash = ' +
      JSON.stringify(p2link));
  await sleep(1500);
  ok(await B.ev('location.hash') === '' && !(await B.ev(BOX)),
     'a join under way: stripped, nothing asked yet');
  await B.ev('AX.Online.Lobby.status = "error"');
  try {
    await B.waitFor(BOX, 5000);
  } catch (e) {
    // Checked just below.
  }
  ok(await B.ev(BOX), 'the join failed (status error): now asked');
  await key(B, 'Escape');
  await B.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  await B.ev('AX.Online.Lobby.status = "off"');

  // Esc is NEIN (page C, [::1], his own player P2).
  C = await openGame(srv.port, {
    host: '[::1]',
    storage: {apex_online_v1: P2},
    settings: SET,
    query: u.hash,
  });
  await C.waitFor(MENU, 300000);
  await C.waitFor(BOX, 20000);
  await key(C, 'Escape');
  await C.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  ok(await C.ev('AX.Online.me.id') === P2.id && await stored(C) === P2.id,
     'Esc is NEIN: his own player is kept');
  await C.close();

  // A bad fragment: gone from the address, nothing asked (page D, [::1]
  // again).
  C = await openGame(srv.port, {
    host: '[::1]',
    storage: {apex_online_v1: P2},
    settings: SET,
    query: '#me=garbage',
  });
  await C.waitFor(MENU, 300000);
  await sleep(1500);
  ok(await C.ev('location.hash') === '' && !(await C.ev(BOX)) &&
         !(await C.ev('AX.Online.Lobby.status === "in"')),
     'a bad fragment: gone from the address, no question');
  ok(await C.ev('AX.Online.me.id') === P2.id, 'and his player stays');

  // The link pasted into a tab where the game is already open (no reload,
  // only a hashchange): out of the address at once, then asked.
  await C.ev('location.hash = ' + JSON.stringify(u.hash));
  await C.waitFor(BOX, 10000);
  ok(await C.ev('location.hash') === '',
     'hashchange: the fragment is gone from the address, the box asks');
  await key(C, 'Escape');
  await C.waitFor(
      'document.getElementById("nameBox").classList.contains("hidden")', 5000);
  // The link of the player he already is: stripped, nothing asked.
  const own = '#me=' + Buffer.from(JSON.stringify(P2)).toString('base64url');
  await C.ev('location.hash = ' + JSON.stringify(own));
  await sleep(1500);
  ok(await C.ev('location.hash') === '' && !(await C.ev(BOX)),
     'the link of his own player: stripped, no question');
  await C.ev('location.hash = ' + JSON.stringify(u.hash));
  await C.waitFor(BOX, 10000);
  ok(true, 'and again a different player: asked');
} catch (e) {
  console.log('FAIL ' + e.message);
  bad++;
} finally {
  for (const p of [A, B, C]) {
    if (p) await p.close();
  }
  srv.stop();
}
process.exit(bad ? 1 : 0);
