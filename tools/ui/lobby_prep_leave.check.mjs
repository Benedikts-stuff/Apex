/**
 * @fileoverview Checks that a guest on a lobby race's prep screen can leave
 * the lobby with Esc, or the pad's B, as he could before.
 *
 * The prep screen is the loading screen over the lobby while the race's world
 * loads, builds and warms up. Leaving there means the lobby's leave, the
 * screen gone, the main menu up. No other key reaches the menu under that
 * screen. The host's race starts without him. Two games in headless Chrome on
 * the local lobby server (tools/ui/lib.mjs: python3 and Chrome).
 *
 *     node tools/ui/lobby_prep_leave.check.mjs [pad]
 */
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const me = (n) =>
    ({apex_online_v1: {id: 'test-' + n, secret: 'secret-' + n, name: n}});
// Waits until page p is in the lobby, on the menu, the loading screen gone.
async function inLobby(p, who) {
  try {
    await p.waitFor(
        'window.AX && AX.Online.Lobby.status === "in" && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
        300000);
  } catch (e) {
    throw new Error(
        who + ' not in the lobby: ' +
        await p
            .ev('JSON.stringify({ lobby: window.AX && AX.Online.Lobby.status, state: window.APEX && APEX.state })')
            .catch(() => '?'));
  }
}
// Walks the main menu to the row called name, switching tabs if needed.
async function toRow(p, name) {
  for (let k = 0; k < 12; k++) {
    const st = await p.ev(
        '({ tab: APEX._ms.tab, r: APEX._ms.row, rows: [...document.querySelectorAll("#mMain [data-row]")].map((e) => e.dataset.row) })');
    if (st.r === name) return;
    if (!st.rows.includes(name)) {
      await p.key(st.tab === 'garage' ? 'KeyE' : 'KeyQ');
      continue;
    }
    await p.key(
        st.rows.indexOf(st.r) > st.rows.indexOf(name) ? 'ArrowUp' :
                                                        'ArrowDown');
  }
  throw new Error(
      'row ' + name + ' not reached (' + await p.ev('APEX._ms.row') + ')');
}

const viaPad = process.argv[2] === 'pad';
const srv = await startServer({lobby: true});
let A;
let B;
try {
  // A real road: its ground comes as a file, and B's slow line keeps him on
  // the prep screen a while with his frames running. So a press is read
  // there, not after a start the host's 25 s cap sent while a busy machine
  // was still building and warming up B's world.
  A = await openGame(srv.port, {
    host: 'localhost',
    query: '?lobby=TESTP',
    storage: me('Anna'),
    settings: {track: 'kesselberg', lang: 'de'},
  });
  await inLobby(A, 'A');
  B = await openGame(srv.port, {
    host: '127.0.0.1',
    query: '?lobby=TESTP',
    storage: me('Bert'),
    settings: {track: 'pass', lang: 'de'},
    net: {mbit: 2, latencyMs: 20},
  });
  await inLobby(B, 'B');
  await A.waitFor('AX.Online.Lobby.list().length === 2', 20000);
  await toRow(B, 'start');
  await B.key('Enter');  // B ready
  await A.waitFor(
      'AX.Online.Lobby.list().every((q) => q.ready || q.id === AX.Online.Lobby.meta.id)',
      20000);
  await toRow(A, 'start');
  await A.key('Enter');
  // B on the prep screen: the loading screen over his lobby, the race being
  // prepared.
  await B.waitFor(
      'APEX.state === "menu" && APEX._ms.prepRace > 0 && !document.getElementById("loading").classList.contains("hidden")',
      120000);
  ok(/Lädt/.test(
         await B.ev('document.getElementById("loadText").textContent')),
     'B on the prep screen, his track still downloading (' +
         await B.ev('document.getElementById("loadText").textContent') + ')');
  const tab0 = await B.ev('APEX._ms.tab');
  const row0 = await B.ev('APEX._ms.row');
  await B.key('ArrowUp');
  await B.key('KeyQ');
  ok(await B.ev('APEX._ms.tab') === tab0 && await B.ev('APEX._ms.row') === row0,
     'the prep screen: other keys do not reach the menu under it (' + tab0 +
         ', ' + row0 + ')');
  // Waits 3 frames: a pad is read once a frame.
  const frames = (p) => p.ev(
      'new Promise((r) => { let k = 0; const f = () => (++k >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })');
  if (viaPad) {
    await B.pad({buttons: [0, 1]});
    await frames(B);
    await B.pad({buttons: [0, 0]});
    await frames(B);
    await B.pad(null);
  } else {
    await B.key('Escape');
  }
  try {
    await B.waitFor(
        'AX.Online.Lobby.status === "off" && document.getElementById("loading").classList.contains("hidden") && APEX.state === "menu"',
        60000);
  } catch (e) { /* below */
  }
  const st = await B.ev(
      '({ lobby: AX.Online.Lobby.status, hid: document.getElementById("loading").classList.contains("hidden"), scr: APEX._ms.scr, state: APEX.state, addr: location.search })');
  ok(st.lobby === 'off' && st.hid && st.scr === 'main' && st.state === 'menu' &&
         !/lobby=/.test(st.addr),
     (viaPad ? 'pad B' : 'Esc') +
         ' on the prep screen: B left the lobby, the screen gone, the main menu up (' +
         JSON.stringify(st) + ')');
  await sleep(2000);
  ok(await B.ev(
         'APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden") && AX.Online.Lobby.status === "off"'),
     'B stays out: no prep report, no start reaches him');
  try {
    await A.waitFor(
        'APEX.state === "countdown" || APEX.state === "race"', 300000);
  } catch (e) { /* below */
  }
  ok(await A.ev('APEX.state === "countdown" || APEX.state === "race"'),
     'A\'s race starts without B (' + await A.ev('APEX.state') + ')');
  const errs =
      [A, B].flatMap((p) => p.errors()).filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0,
     'no console error, /api aside (' + errs.slice(0, 3).join(' | ') + ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (A) await A.close();
  if (B) await B.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
