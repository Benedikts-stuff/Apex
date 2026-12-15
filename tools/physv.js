/**
 * @fileoverview Writes js/physv.js: the fingerprint of the physics
 * (api/_lib.js PHYSICS: the files that decide how a bike rides, and the real
 * roads), so the browser can tell the server which physics it rode
 * (api/_verify.js versionOk). Run it after every change to those files:
 *
 *     node tools/physv.js          write js/physv.js
 *     node tools/physv.js --check  exit 1 if js/physv.js is not the physics
 *                                  as it is (tools/net/version-device.check.js
 *                                  does this too)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const {PHYSICS} = require('../api/_lib.js');
const FILE = path.join(__dirname, '..', 'js', 'physv.js');
const text =
    '/* APEX - the physics this page rides, as the server fingerprints it (api/_lib.js PHYSICS). Made by tools/physv.js: do not edit. */\n' +
    '(function (root) { \'use strict\'; root.AX = root.AX || {}; root.AX.PHYSICS = \'' +
    PHYSICS +
    '\'; })(typeof window !== \'undefined\' ? window : globalThis);\n';
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '';
  if (cur !== text) {
    console.error('js/physv.js is out of date: run node tools/physv.js');
    process.exit(1);
  }
  console.log('js/physv.js is current (' + PHYSICS + ')');
} else {
  fs.writeFileSync(FILE, text);
  console.log('wrote js/physv.js (' + PHYSICS + ')');
}
