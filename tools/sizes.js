/**
 * @fileoverview Writes js/sizes.js: the size in bytes of every file the game
 * loads while it runs (a bike, assets/bike_<v>.js; a real track's ground,
 * tracks/<id>.world.js), so the loading screen can show how much of them is
 * in (js/game.js loading()). Run it again after tools/pack_bikes.py or a
 * track bake:
 *
 *     node tools/sizes.js          write js/sizes.js
 *     node tools/sizes.js --check  exit 1 if js/sizes.js does not match the
 *                                  files (nothing written)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'js/sizes.js');
const files = [].concat(
                    fs.readdirSync(path.join(ROOT, 'assets'))
                        .filter((f) => /^bike_[a-z0-9]+\.js$/.test(f))
                        .map((f) => 'assets/' + f),
                    fs.readdirSync(path.join(ROOT, 'tracks'))
                        .filter((f) => /^[a-z0-9]+\.world\.js$/.test(f))
                        .map((f) => 'tracks/' + f))
                  .sort();
const sizes = {};
for (const f of files) {
  sizes[f] = fs.statSync(path.join(ROOT, f)).size;
}
const text =
    '/* APEX: the size in bytes of the files loaded while the game runs, for the loading screen\'s progress. Written by\n' +
    '   tools/sizes.js (node tools/sizes.js after tools/pack_bikes.py or a track bake); do not edit. */\n' +
    '(function (root) { root.AX = root.AX || {}; root.AX.FILE_SIZES = ' +
    JSON.stringify(sizes, null, 2).replace(/"/g, '\'') +
    '; })(typeof globalThis !== \'undefined\' ? globalThis : window);\n';
if (process.argv.includes('--check')) {
  const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === text;
  console.log(
      same ? 'js/sizes.js is up to date' :
             'js/sizes.js is stale: run node tools/sizes.js');
  process.exit(same ? 0 : 1);
}
fs.writeFileSync(OUT, text);
console.log(
    'js/sizes.js: ' + files.length + ' files, ' +
    (Object.values(sizes).reduce((a, b) => a + b, 0) / 1e6).toFixed(1) + ' MB');
