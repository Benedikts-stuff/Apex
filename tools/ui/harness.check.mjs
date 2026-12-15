/**
 * @fileoverview Self-test of the headless UI harness (tools/ui/lib.mjs): the
 * game opens to the menu, the test hooks exist, a key press reaches the menu,
 * a screenshot is written.
 *
 *     node tools/ui/harness.check.mjs
 */
import fs from 'fs';
import {startServer, openGame} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const srv = await startServer();
let page;
try {
  page = await openGame(srv.port);
  // The menu is up only after the boot's warm-up has hidden the loading screen.
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  ok(await page.ev('typeof APEX._builds') === 'number',
     'APEX._builds is a number');
  const ui = await page.ev(
      'Object.keys(APEX._ui).filter((k) => ["mainKey","navKey","renderMain","pauseItems","menuItems"].includes(k)).sort().join()');
  ok(ui === 'mainKey,menuItems,navKey,pauseItems,renderMain',
     'G._ui has the menu hooks (' + ui + ')');
  const row = await page.ev('APEX._ms.row');
  await page.key('ArrowUp');
  const row2 = await page.ev('APEX._ms.row');
  ok(row2 ===
             await page.ev(
                 'AX.MenuNav.step(AX.MenuNav.rows(APEX._ms.tab, {}), ' +
                 JSON.stringify(row) + ', -1)') &&
         row2 !== row,
     'ArrowUp moves the main row ' + row + ' -> ' + row2);
  const file = '/tmp/apex-harness.png';
  try {
    fs.rmSync(file);
  } catch (e) { /* none yet */
  }
  await page.shot(file);
  ok(fs.existsSync(file) && fs.statSync(file).size > 10000,
     'screenshot written (' +
         (fs.existsSync(file) ? fs.statSync(file).size : 0) + ' bytes)');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
