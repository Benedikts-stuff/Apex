/* APEX: the world is built once, after START (Leitregel, Phase 1 design A). Choosing a track, a bike or a SETUP chip builds
   nothing and fetches no world file; START on Oberjoch shows its download in percent and builds once; the menu after the race
   keeps that world. In a lobby: the host's track picks build nothing, his START builds once in every browser, and back in the
   lobby after the race (the host has picked another track meanwhile) nothing is built. A saved real road is not built at boot (a saved circuit is).   node tools/ui/load_once.check.mjs [solo|boot|lobby|fallback] */
import { startServer, openGame, sleep } from './lib.mjs';

let bad = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
const builds = (p) => p.ev('APEX._builds');
// every text #loadText shows, from now on
const watchLoad = (p) => p.ev(`(() => { window.__load = []; const el = document.getElementById('loadText');
  new MutationObserver(() => { if (window.__load[window.__load.length - 1] !== el.textContent) window.__load.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true }); })()`);

async function solo() {
  const srv = await startServer();
  let page;
  try {
    page = await openGame(srv.port, { net: { mbit: 20, latencyMs: 20 }, settings: { track: 'pass' } });
    await page.waitFor('window.APEX && APEX.state === "menu" && APEX.world && document.getElementById("loading").classList.contains("hidden")', 120000);
    const b0 = await builds(page);
    for (let k = 0; k < 5; k++) await page.key('ArrowUp');      // the track row (FAHREN)
    for (let k = 0; k < 6; k++) { await page.key('ArrowRight'); await sleep(150); }
    ok(await page.ev('APEX._settings.track') === 'oberjoch', 'six tracks on: Oberjoch (' + await page.ev('APEX._settings.track') + ')');
    const bike0 = await page.ev('APEX._settings.bike');
    await page.key('KeyQ'); for (let k = 0; k < 9; k++) await page.key('ArrowUp');      // GARAGE, the bike row
    await page.key('ArrowRight'); await sleep(1000);
    ok(await page.ev('APEX._settings.bike') !== bike0, 'another bike picked');
    await page.key('ArrowDown'); await page.key('Enter'); await sleep(300);      // (the assist level)
    ok(await builds(page) === b0, 'choosing builds nothing (' + b0 + ' -> ' + await builds(page) + ')');
    const worlds = page.requests().filter((u) => /tracks\/[^/]+\.world\.js/.test(u));
    ok(worlds.length === 0, 'choosing fetches no world file (' + worlds.join(' ') + ')');
    await watchLoad(page);
    for (let k = 0; k < 6; k++) await page.key('ArrowDown');
    ok(await page.ev('APEX._ms.row') === 'start', 'on START');
    await page.key('Enter');
    await page.waitFor('APEX.state === "countdown"', 180000);
    const log = await page.ev('window.__load'), pct = log.map((t) => /(\d+)\s*%/.exec(t)).filter(Boolean).map((m) => +m[1]);
    const rising = pct.length >= 2 && pct.every((v, i) => i === 0 || v >= pct[i - 1]) && pct[pct.length - 1] > pct[0];
    ok(rising, 'the loading screen counts up in percent (' + pct.join(' ') + ')');
    ok(log.length > 0 && /^(Welt wird gebaut|Building the world) …$/.test(log[log.length - 1]), 'then the build phase without percent (' + log[log.length - 1] + ')');
    ok(await builds(page) === b0 + 1, 'START built once (' + b0 + ' -> ' + await builds(page) + ')');
    await page.key('Escape'); await sleep(200);
    await page.ev('APEX._ui.toMenu()'); await page.waitFor('APEX.state === "menu"', 10000); await sleep(500);
    ok(await builds(page) === b0 + 1, 'the menu keeps the world (' + await builds(page) + ')');
  } catch (e) { bad++; console.log('FAIL ' + e.message); }
  finally { if (page) await page.close(); srv.stop(); }
}

// waits for the page in the lobby's menu (its world built, the loading screen gone); on a timeout says where that page stands.
// (300 s: two headless browsers building worlds on a busy machine took over 120 s once - Task 3's flaky run)
async function inLobby(p, who) {
  try { await p.waitFor('window.AX && AX.Online.Lobby.status === "in" && APEX.state === "menu" && APEX.world && document.getElementById("loading").classList.contains("hidden")', 300000); }
  catch (e) { throw new Error(who + ' not in the lobby: ' + await p.ev('JSON.stringify({ lobby: window.AX && AX.Online.Lobby.status, up: window.AX && AX.Online.up, state: window.APEX && APEX.state, world: !!(window.APEX && APEX.world), scr: window.APEX && APEX._ms.scr, msg: window.APEX && APEX._ms.lobbyMsg })').catch(() => '?')); }
}
// the lobby is the main screen (Task 9): its rows by keys, as a player moves on it (APEX._ms.row: a row key; the rows of the tab on
// show are the [data-row] elements, top to bottom; a row on the other tab: Q / E first)
async function toRow(p, name) {
  for (let k = 0; k < 12; k++) {
    const st = await p.ev('({ tab: APEX._ms.tab, r: APEX._ms.row, rows: [...document.querySelectorAll("#mMain [data-row]")].map((e) => e.dataset.row) })');
    if (st.r === name) return;
    if (!st.rows.includes(name)) { await p.key(st.tab === 'garage' ? 'KeyE' : 'KeyQ'); continue; }
    await p.key(st.rows.indexOf(st.r) > st.rows.indexOf(name) ? 'ArrowUp' : 'ArrowDown');
  }
  throw new Error('row ' + name + ' not reached (' + await p.ev('APEX._ms.row') + ')');
}
async function lobby() {
  const srv = await startServer({ lobby: true });
  const me = (n) => ({ apex_online_v1: { id: 'test-' + n, secret: 'secret-' + n, name: n } });
  let A, B;
  try {
    A = await openGame(srv.port, { host: 'localhost', query: '?lobby=TESTA', storage: me('Anna'), settings: { track: 'pass' } });
    await inLobby(A, 'A');
    B = await openGame(srv.port, { host: '127.0.0.1', query: '?lobby=TESTA', storage: me('Bert'), settings: { track: 'pass' } });
    await inLobby(B, 'B');
    await A.waitFor('AX.Online.Lobby.list().length === 2', 20000); await B.waitFor('AX.Online.Lobby.list().length === 2', 20000);
    ok(await A.ev('AX.Online.Lobby.isHost()') && !(await B.ev('AX.Online.Lobby.isHost()')), 'A hosts, B is the guest');
    const a0 = await builds(A), g0 = await builds(B);
    await toRow(B, 'start'); await B.key('Enter');      // (a guest's START: ready)
    await toRow(A, 'track'); for (let k = 0; k < 3; k++) { await A.key('ArrowRight'); await sleep(300); }
    const tr = await A.ev('APEX._settings.track');
    await B.waitFor('APEX._settings.track === ' + JSON.stringify(tr), 10000);
    ok(await builds(A) === a0 && await builds(B) === g0, 'the host picks a track three times: nothing built (' + tr + ')');
    await A.waitFor('AX.Online.Lobby.list().every((q) => q.ready || q.id === AX.Online.Lobby.meta.id)', 10000);
    await toRow(A, 'start'); await A.key('Enter');
    await A.waitFor('APEX.state === "countdown" || APEX.state === "race"', 300000); await B.waitFor('APEX.state === "countdown" || APEX.state === "race"', 300000);
    ok(await builds(A) === a0 + 1 && await builds(B) === g0 + 1, 'the host\'s START: one build each (' + (await builds(A) - a0) + ', ' + (await builds(B) - g0) + ')');
    await A.ev('APEX._ui.backToLobby()'); await A.waitFor('APEX.state === "menu"', 10000);
    await toRow(A, 'track'); await A.key('ArrowRight'); const tr2 = await A.ev('APEX._settings.track');
    await sleep(1500);
    await B.ev('APEX._ui.backToLobby()'); await B.waitFor('APEX.state === "menu"', 10000); await sleep(500);
    ok(await B.ev('APEX._settings.track') === tr2 && await B.ev('APEX.track.id') !== tr2, 'the guest takes the host\'s new track as his choice (' + tr2 + '), the world on show stays');
    ok(await builds(A) === a0 + 1 && await builds(B) === g0 + 1, 'back in the lobby after the host changed track: nothing built (' + (await builds(A) - a0) + ', ' + (await builds(B) - g0) + ')');
  } catch (e) { bad++; console.log('FAIL ' + e.message); }
  finally { if (A) await A.close(); if (B) await B.close(); srv.stop(); }
}

// a saved real road (Oberjoch): the boot builds the menu world (Waldmoto), never fetches or builds Oberjoch; the card shows Oberjoch,
// and START builds it, once, with its download in percent (ruling R10)
async function boot() {
  const srv = await startServer();
  let page;
  try {
    page = await openGame(srv.port, { net: { mbit: 20, latencyMs: 20 }, settings: { track: 'oberjoch' } });
    await page.waitFor('window.APEX && APEX.state === "menu" && APEX.world && document.getElementById("loading").classList.contains("hidden")', 120000);
    await sleep(500);
    const st = await page.ev('({ builds: APEX._builds, shown: APEX.track.id, chosen: APEX._settings.track, card: (document.querySelector(".mm-tracks .mm-card.on") || {}).dataset.track, real: !!AX.TRACKS[APEX.track.id].real, oj: !!(AX.TRACK_WORLD && AX.TRACK_WORLD.oberjoch) })');
    const fetched = page.requests().filter((u) => /tracks\/oberjoch\.world\.js/.test(u));
    ok(st.builds === 1 && st.shown !== 'oberjoch' && !st.real, 'the menu stands on one cheap world (' + st.shown + ', ' + st.builds + ' build)');
    ok(st.chosen === 'oberjoch' && st.card === 'oberjoch', 'the card shows the saved Oberjoch (' + st.card + ')');
    ok(fetched.length === 0 && !st.oj, 'Oberjoch\'s world neither fetched nor loaded before START (' + fetched.length + ')');
    await watchLoad(page);
    ok(await page.ev('APEX._ms.row') === 'start', 'on START'); await page.key('Enter');
    await page.waitFor('APEX.state === "countdown"', 180000);
    const log = await page.ev('window.__load'), pct = log.map((t) => /(\d+)\s*%/.exec(t)).filter(Boolean).map((m) => +m[1]);
    ok(pct.length >= 2 && pct.every((v, i) => i === 0 || v >= pct[i - 1]) && pct[pct.length - 1] > pct[0], 'START: Oberjoch\'s download in percent (' + pct[0] + ' .. ' + pct[pct.length - 1] + ', ' + pct.length + ' steps)');
    ok(await page.ev('APEX._builds') === 2 && await page.ev('APEX.track.id') === 'oberjoch', 'START built Oberjoch once (' + await page.ev('APEX._builds') + ' builds in all)');
  } catch (e) { bad++; console.log('FAIL ' + e.message); }
  finally { if (page) await page.close(); srv.stop(); }
}

// a saved circuit (Capo Vento, no world file): the boot builds it, as before, and START builds nothing more (ruling R11)
async function bootCircuit() {
  const srv = await startServer();
  let page;
  try {
    page = await openGame(srv.port, { settings: { track: 'capovento', mode: 'tt', pick: 'tt' } });
    await page.waitFor('window.APEX && APEX.state === "menu" && APEX.world && document.getElementById("loading").classList.contains("hidden")', 120000);
    await sleep(500);
    const st = await page.ev('({ builds: APEX._builds, shown: APEX.track.id, card: (document.querySelector(".mm-tracks .mm-card.on") || {}).dataset.track })');
    ok(st.builds === 1 && st.shown === 'capovento' && st.card === 'capovento', 'a saved circuit: the boot builds it, card and world match (' + st.shown + ' / ' + st.card + ', ' + st.builds + ' build)');
    ok(await page.ev('APEX._ms.row') === 'start', 'on START'); await page.key('Enter');
    await page.waitFor('APEX.state === "countdown" || APEX.state === "race"', 120000);
    ok(await page.ev('APEX._builds') === 1 && await page.ev('APEX.track.id') === 'capovento', 'START builds nothing more (' + await page.ev('APEX._builds') + ' build in all)');
  } catch (e) { bad++; console.log('FAIL ' + e.message); }
  finally { if (page) await page.close(); srv.stop(); }
}

// where the bytes cannot be counted against a size: a file js/sizes.js does not know shows MB; from file:// (no fetch) the
// files come as plain script tags, without progress, and START still works
async function fallback() {
  const srv = await startServer();
  let page;
  try {
    page = await openGame(srv.port, { net: { mbit: 40, latencyMs: 20 }, settings: { track: 'kesselberg', lang: 'de' } });      // (German: x,x MB)
    await page.waitFor('window.APEX && APEX.state === "menu" && APEX.world && document.getElementById("loading").classList.contains("hidden")', 120000);
    const b0 = await builds(page);
    // (a real track for START, its size forgotten)
    await page.ev('APEX._settings.track = "oberjoch"; delete AX.FILE_SIZES["tracks/oberjoch.world.js"]');
    await watchLoad(page); await page.ev('APEX._ui.startFromMenu()');
    await page.waitFor('APEX.state === "countdown"', 180000);
    const log = await page.ev('window.__load');
    ok(log.some((t) => /\d,\d MB/.test(t)) && !log.some((t) => /%/.test(t)), 'a size not known: MB, no percent (' + log.filter((t) => /MB/.test(t)).slice(0, 3).join(' | ') + ')');
    ok(await builds(page) === b0 + 1, 'built once (' + (await builds(page) - b0) + ')');
  } catch (e) { bad++; console.log('FAIL ' + e.message); }
  finally { if (page) await page.close(); srv.stop(); }
  try {
    page = await openGame(0, { file: true, settings: { track: 'pass' } });
    await page.waitFor('window.APEX && APEX.state === "menu" && APEX.world && document.getElementById("loading").classList.contains("hidden")', 120000);
    const b0 = await builds(page);
    await page.ev('APEX._settings.track = "oberjoch"'); await watchLoad(page); await page.ev('APEX._ui.startFromMenu()');
    await page.waitFor('APEX.state === "countdown"', 180000);
    const log = await page.ev('window.__load');
    ok(await page.ev('!!AX.TRACK_WORLD.oberjoch') && await builds(page) === b0 + 1, 'from file://: Oberjoch loaded by a script tag and built once (' + log.join(' | ') + ')');
  } catch (e) { bad++; console.log('FAIL ' + e.message); }
  finally { if (page) await page.close(); }
}

const only = process.argv[2];      // (solo, boot, lobby or fallback: just that part)
if (!only || only === 'solo') await solo();
if (!only || only === 'boot') { await boot(); await bootCircuit(); }
if (!only || only === 'lobby') await lobby();
if (!only || only === 'fallback') await fallback();
process.exit(bad ? 1 : 0);
