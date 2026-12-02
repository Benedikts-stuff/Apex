/* APEX: a START that was left before it began does not begin. START's files and build come behind the loading screen, a frame and
   more after the press (startFromMenu); going back to the menu meanwhile (toMenu: a spectator's ZURÜCK ZUR LOBBY while the host's
   start pulls him into watching, or anything else that takes you to the menu) drops it - the menu stays, the loading screen goes, no
   session starts on top of the menu. (lobby_rules.check.mjs met this: B, his thread held up by the bikes loading behind the menu, went
   back to the lobby while the watch start of race 2 was still on its way; that start then began a time trial under the lobby, and B
   was never in the lobby.) A START left alone still begins.   node tools/ui/start_left.check.mjs */
import { startServer, openGame, sleep } from './lib.mjs';

let bad = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
const READY = 'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const where = (p) => p.ev('JSON.stringify({ state: APEX.state, scr: APEX._ms.scr, loading: !document.getElementById("loading").classList.contains("hidden") })');

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, { settings: { track: 'waldring', bike: 'strada', quality: 'trash', lang: 'de' } });
  await page.waitFor(READY, 300000);

  // START, and back to the menu in the same breath (before its loading screen's first frame): it never begins
  await page.ev('APEX._ui.startFromMenu(); APEX._ui.toMenu("main")');
  await sleep(4000); await page.ev('new Promise((r) => requestAnimationFrame(() => setTimeout(r, 200)))');      // (its frame and more: the start would be under way by now)
  const w = JSON.parse(await where(page));
  ok(w.state === 'menu' && w.scr === 'main' && !w.loading, 'START left at once: the menu stays, no loading screen (' + JSON.stringify(w) + ')');

  // START alone: it begins (the drop is the leaving's, not every START's)
  await page.ev('APEX._ui.startFromMenu()');
  try { await page.waitFor('APEX.state === "countdown" || APEX.state === "race"', 300000); } catch (e) { /* below */ }
  ok(['countdown', 'race'].includes(await page.ev('APEX.state')), 'START left alone begins (' + await where(page) + ')');
} catch (e) { bad++; console.log('FAIL ' + e.message); }
finally { if (page) await page.close(); srv.stop(); }
process.exit(bad ? 1 : 0);
