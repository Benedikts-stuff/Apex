/**
 * @fileoverview Check of the online name filter: cleanName in api/_lib.js
 * and its rude-word test (rude, from js/names.js). Runs in Node, no database:
 *
 *     node tools/net/names.check.js
 *
 * Exits with 1 if a name lands on the wrong side. BLOCK: names that must not
 * reach a public board, also when written around (digits for letters, dots,
 * doubled letters, accents). PASS: ordinary names that must pass.
 * KNOWN_CAUGHT: harmless names known to be caught (a word inside them), listed
 * so a change that frees or catches more of them is seen.
 *
 * Not caught: numbers alone (88, 1488) and very short words (Hoe, KKK), since
 * the filter reads digits as letters and drops doubled letters.
 */
'use strict';
const {cleanName} = require('../../api/_lib.js');
// True when cleanName accepts the name (it throws on a rejected one).
const ok = (n) => {
  try {
    cleanName(n);
    return true;
  } catch (e) {
    return false;
  }
};
const BLOCK = [
  'Hitler',      'H1tl3r',    'h.i.t.l.e.r',  'Adolf Hitler', 'N4Z1',
  'SS-Nazi88',   'Sieg Heil', 'fuck',         'FUUUCK',       'f u c k',
  'Fck you',     'Fick dich', 'F1ck',         'Hurensohn',    'Huren Sohn',
  'Wichser',     'Wixxer',    'Arschloch',    'Fotze',        'F0tze',
  'Schlampe',    'Spast',     'Spasti',       'Missgeburt',   'Mißgeburt',
  'Schwuchtel',  'Kanake',    'Nigger',       'N1gga',        'Neger',
  'faggot',      'retard',    'Retarded',     'cunt',         'whore',
  'bitch',       'B1tch',     'Bastard',      'Penis',        'Pimmel',
  'Titten',      'Nutte',     'Porn',         'Pornhub',      'Judensau',
  'Holocaust',   'Auschwitz', 'killyourself', 'Asshole',      'Behindert',
  'Behinderter',
];
const PASS = [
  'Bene',     'Max Mustermann', 'Spaßvogel',  'Dickson',     'Cocker',
  'Shitake',  'Hoeness',        'Arschbombe', 'Ninja',       'Kanakis',
  'Jude Law', 'Hans',           'Moto GP',    'Valentino46', 'Älter',
  'Gonzo',    'Schwalbe',       'Bitumen',    'Tittmoning',
];
const KNOWN_CAUGHT = [
  'Scunthorpe',
  'Niger Rider',
  'Penistone',
  'Fagott',
  'Tuntenhausen',
  'Bitchy Bike',
  'Fickel',
];
let bad = 0;
for (const n of BLOCK) {
  if (ok(n)) {
    bad++;
    console.log('FAIL gets through: ' + n);
  }
}
for (const n of PASS) {
  if (!ok(n)) {
    bad++;
    console.log('FAIL caught, but harmless: ' + n);
  }
}
for (const n of KNOWN_CAUGHT) {
  if (ok(n)) console.log('note: now passes (was caught before): ' + n);
}
console.log(
    bad ? bad + ' wrong' :
          'ok   all ' + BLOCK.length + ' bad names caught, all ' + PASS.length +
            ' ordinary ones pass (' + KNOWN_CAUGHT.length +
            ' harmless ones caught, known)');
process.exit(bad ? 1 : 0);
