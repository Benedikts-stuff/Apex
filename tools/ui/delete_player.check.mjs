/**
 * @fileoverview APEX: SPIELER LÖSCHEN on the settings page, end to end.
 *
 * The game from server/server.js with its real API, a made-up Supabase behind
 * it (tools/net/fakesb.js: the tables, the cascade). Sound off (vol 0).
 * Needs Chrome (tools/ui/lib.mjs).
 * - A guest: no item. A player with a name: SPIELER LÖSCHEN among the small
 *   links; it opens the transfer box with its own question ('Delia
 *   löschen?'), NEIN chosen at first; Esc is NEIN: nothing deleted, the
 *   player kept.
 * - Opened again, Left + Enter (JA): the server deletes him (his row, runs,
 *   tapes go), this browser forgets him (apex_online_v1 and apex3_wins_seen
 *   gone, AX.Online.me null), the box closes, the toast says so, the item is
 *   gone and the corner offers NAME FESTLEGEN. Every other key of this
 *   browser stays (its settings, its local times).
 * - The server refuses the delete (a wrong secret in storage): the box stays
 *   with the error and the player is kept.
 *
 *     node tools/ui/delete_player.check.mjs
 *
 * With SHOTS=dir it writes delete-confirm.png (1280x720).
 */
import path from 'path';
import {spawn} from 'child_process';
import {createRequire} from 'module';
import {openGame, sleep} from './lib.mjs';
const require = createRequire(import.meta.url);
const ROOT =
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const FakeSB = require('../net/fakesb.js');
const sha = (s) =>
    require('crypto').createHash('sha256').update(String(s)).digest('hex');

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const P = {
  id: 'dddddddd-1111-4111-8111-111111111111',
  secret: 'd1'.repeat(24),
  name: 'Delia',
};
const Q = {
  id: 'eeeeeeee-2222-4222-8222-222222222222',
  secret: 'e2'.repeat(24),
  name: 'Emil',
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
const HIDDEN =
    'document.getElementById("nameBox").classList.contains("hidden")';
const key = (p, k) => p.ev(
    `(() => { const t = document.getElementById("nameIn"); for (const ty of ['keydown', 'keyup']) t.dispatchEvent(new KeyboardEvent(ty, { key: ${
        JSON.stringify(
            k)}, code: ${JSON.stringify(k)}, bubbles: true })); })()`);
const items = (p) => p.ev(
    '[...document.querySelectorAll("#menu .m-item")].map((e) => e.textContent.trim())');
const openSettings = async (p) => {
  await p.ev('APEX._ui.goScr("main"); APEX._ui.goScr("settings")');
  await sleep(300);
};
const clickDelete = (p) => p.ev(
    '[...document.querySelectorAll("#menu .m-item")].find((e) => e.textContent.trim() === "SPIELER LÖSCHEN").click()');

const sb = await FakeSB.start();
sb.T.players.push(
    {id: P.id, name: P.name, secret_hash: sha(P.secret)},
    {id: Q.id, name: Q.name, secret_hash: sha(Q.secret)});
sb.T.runs.push(
    {id: 1, player_id: P.id, track: 'pass', bike: 'corsa', time_ms: 99000},
    {id: 2, player_id: Q.id, track: 'pass', bike: 'corsa', time_ms: 98000});
sb.T.tapes.push({run_id: 1, data: '{}'}, {run_id: 2, data: '{}'});
const port = 8800 + Math.floor(Math.random() * 90);
const srv = spawn(process.execPath, [path.join(ROOT, 'server/server.js')], {
  stdio: 'ignore',
  env: Object.assign({}, process.env, {
    APEX_PORT: String(port),
    APEX_SUPABASE_URL: sb.url,
    APEX_SUPABASE_SECRET_KEY: 'sb_test',
  }),
});
let A;
let G;
let W;
try {
  for (let k = 0; k < 120; k++) {
    await sleep(250);
    try {
      if ((await fetch('http://127.0.0.1:' + port + '/api/config')).ok) break;
    } catch (e) { /* starting */
    }
  }

  // A guest: no item.
  G = await openGame(port, {settings: SET, size: [1280, 720]});
  await G.waitFor(MENU, 300000);
  await G.waitFor('AX.Online.up === true', 20000);
  await openSettings(G);
  ok(!(await items(G)).includes('SPIELER LÖSCHEN'),
     'a guest: no SPIELER LÖSCHEN on the settings page');
  await G.close();
  G = null;

  A = await openGame(port, {
    settings: SET,
    size: [1280, 720],
    storage: {apex_online_v1: P, apex3_wins_seen: {id: P.id, wins: 0}},
  });
  await A.waitFor(MENU, 300000);
  await A.waitFor('AX.Online.up === true', 20000);
  await openSettings(A);
  const it = await items(A);
  ok(it.includes('SPIELER LÖSCHEN'),
     'a player: SPIELER LÖSCHEN on the settings page: ' + it.join(' | '));
  await A.ev(
      '(() => { const e = document.getElementById("toast"); new MutationObserver(() => { if (e.classList.contains("show")) window.__toast = e.textContent; }).observe(e, { attributes: true, childList: true, characterData: true, subtree: true }); })()');

  // NEIN (Esc): nothing happens.
  await clickDelete(A);
  await A.waitFor(BOX, 5000);
  const q = await A.ev(
      '({ kick: document.getElementById("nameKick").textContent, ask: document.getElementById("nameAsk").textContent, why: document.getElementById("nameWhy").textContent, on: document.querySelector("#takeBtns .on").textContent, btns: [...document.querySelectorAll("#takeBtns .pbtn")].map((b) => b.textContent) })');
  ok(q.kick === 'SPIELER LÖSCHEN' && q.ask === 'Delia löschen?',
     'the box asks: ' + q.kick + ' / ' + q.ask);
  ok(/nicht rückgängig/.test(q.why) &&
         /Zeiten in diesem Browser bleiben/.test(q.why),
     'it says what goes and that it cannot be undone: ' + q.why);
  ok(q.on === 'NEIN' && q.btns.join(',') === 'JA,NEIN',
     'JA / NEIN, NEIN chosen at first');
  if (shots) {
    await A.ev('document.activeElement.blur && 0');
    await sleep(300);
    await A.shot(path.join(shots, 'delete-confirm.png'));
  }
  await key(A, 'Escape');
  await A.waitFor(HIDDEN, 5000);
  ok(await A.ev('AX.Online.me && AX.Online.me.id') === P.id &&
         sb.T.players.some((p) => p.id === P.id) &&
         !sb.calls.some((c) => c.method === 'DELETE'),
     'Esc (NEIN): the player is kept, nothing deleted');

  // JA: deleted.
  const keys0 = await A.ev('Object.keys(localStorage).sort()');
  await clickDelete(A);
  await A.waitFor(BOX, 5000);
  await key(A, 'ArrowLeft');
  ok(await A.ev('document.querySelector("#takeBtns .on").textContent') === 'JA',
     'Left chooses JA');
  await key(A, 'Enter');
  await A.waitFor(HIDDEN, 10000);
  await A.waitFor('window.__toast', 5000).catch(() => {});
  const after = await A.ev(
      '({ me: AX.Online.me, mine: AX.Online.mine, ls: localStorage.getItem("apex_online_v1"), ws: localStorage.getItem("apex3_wins_seen"), keys: Object.keys(localStorage).sort(), toast: window.__toast || "" })');
  ok(!sb.T.players.some((p) => p.id === P.id) &&
         !sb.T.runs.some((r) => r.player_id === P.id) &&
         sb.T.tapes.length === 1,
     'JA: the server deleted his row, run and tape');
  ok(sb.T.players.some((p) => p.id === Q.id) &&
         sb.T.runs.some((r) => r.player_id === Q.id),
     'another player is untouched');
  ok(after.me === null && after.mine === null && after.ls === null &&
         after.ws === null,
     'this browser forgot him: apex_online_v1 and apex3_wins_seen gone');
  ok(JSON.stringify(after.keys) ===
         JSON.stringify(keys0.filter(
             (k) => k !== 'apex_online_v1' && k !== 'apex3_wins_seen')),
     'every other key stays: ' + after.keys.join(', '));
  ok(after.toast === 'Spieler gelöscht. Du fährst jetzt als Gast.',
     'the toast: ' + after.toast);
  await openSettings(A);
  ok(!(await items(A)).includes('SPIELER LÖSCHEN'), 'the item is gone');
  await A.ev('APEX._ui.goScr("main")');
  await sleep(300);
  const corner = await A.ev(
      '[...document.querySelectorAll("#mMain [data-corner]")].map((e) => e.textContent.trim())');
  ok(corner.some((c) => c.includes('NAME FESTLEGEN')) &&
         !corner.some((c) => c.includes('WEITERFAHREN')),
     'a guest now: ' + corner.join(' | '));
  // The made-up database has no board function: those routes answer 502, so
  // network errors on /api/ are left out.
  const er = A.errors().filter((e) => !/^network: .*\/api\//.test(e));
  ok(!er.length,
     'no exceptions or console errors on the page' +
         (er.length ? ': ' + er.join(' / ') : ''));

  // The server refuses (a secret that is not his): the box keeps the question
  // with the error, the player stays.
  W = await openGame(port, {
    settings: SET,
    size: [1280, 720],
    storage:
        {apex_online_v1: {id: Q.id, secret: 'f3'.repeat(24), name: Q.name}},
  });
  await W.waitFor(MENU, 300000);
  await W.waitFor('AX.Online.up === true', 20000);
  await openSettings(W);
  await clickDelete(W);
  await W.waitFor(BOX, 5000);
  await key(W, 'ArrowLeft');
  await key(W, 'Enter');
  await W
      .waitFor(
          'document.getElementById("nameHint").textContent.startsWith("Löschen hat nicht geklappt")',
          10000)
      .catch(() => {});
  const ref = await W.ev(
      '({ hint: document.getElementById("nameHint").textContent, open: !document.getElementById("nameBox").classList.contains("hidden"), me: AX.Online.me && AX.Online.me.id, ls: !!localStorage.getItem("apex_online_v1") })');
  ok(ref.open && ref.hint.startsWith('Löschen hat nicht geklappt') &&
         ref.me === Q.id && ref.ls && sb.T.players.some((p) => p.id === Q.id),
     'refused: the box says so, the player is kept: ' + ref.hint);
} catch (e) {
  ok(false, 'threw: ' + (e && e.stack || e));
} finally {
  for (const p of [A, G, W]) {
    if (p) await p.close();
  }
  srv.kill('SIGKILL');
  sb.stop();
}
console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
