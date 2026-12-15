/**
 * @fileoverview The word filter for player names that others see.
 *
 * Shared by the server (api/_lib.js cleanName: no such name is taken) and the
 * game: a name that came in through a lobby's presence or the public lobby
 * list (js/lobbylist.js) is shown only when it passes, since anyone can put
 * any text into those. No DOM: the browser loads it after core.js, Node loads
 * it for api/_lib.js and tools/ui/names.test.js.
 */
(function(root) {
'use strict';
const AX = root.AX = root.AX || {};
// Names nobody should find on a public leaderboard: slurs, insults, Nazi
// words (German and English). Looked for inside the name once it is folded
// (lower case, accents off, digits and signs read as the letters they stand
// in for, doubled letters single, everything else dropped), so 'N4Z1',
// 'H.i.t.l.e.r' or 'Fuuuck' do not get through. Kept to words that rarely
// sit inside an ordinary name.
const RUDE = [
  'nigger',
  'niger',
  'niga',
  'neger',
  'faget',
  'fagot',
  'kike',
  'chink',
  'retard',
  'whore',
  'cunt',
  'fuck',
  'motherfuck',
  'nazi',
  'hitler',
  'heilhit',
  'siegheil',
  'judensau',
  'holocaust',
  'hurensohn',
  'hurenson',
  'fotze',
  'wichser',
  'misgeburt',
  'spast',
  'schwuchtel',
  'kanake',
  'kanacke',
  'bimbo',
  'tunte',
  'arschloch',
  'schlampe',
  'penis',
  'vagina',
  'pussy',
  'porn',
  // Words that got through before (tools/net/names.check.js).
  'fick',
  'fck',
  'bitch',
  'bastard',
  'nutte',
  'pimmel',
  'titten',
  'asshole',
  'auschwitz',
  'behindert',
  'killyourself',
  'wixer',
];
const LEET = {
  0: 'o',
  1: 'i',
  3: 'e',
  4: 'a',
  5: 's',
  7: 't',
  8: 'b',
  9: 'g',
  '@': 'a',
  '$': 's',
  '!': 'i',
  '|': 'i',
  '+': 't',
};
/**
 * Whether a name contains a word from the list, once folded (see RUDE).
 * @param {*} n The name (made a string).
 * @return {boolean} True when the name must not be taken or shown.
 */
function rude(n) {
  const f = String(n)
                .toLowerCase()
                .normalize('NFD')
                .replace(/[̀-ͯ]/g, '')
                .replace(/ß/g, 'ss')
                .replace(/[0-9@$!|+]/g, (c) => LEET[c])
                .replace(/[^a-z]/g, '')
                .replace(/(.)\1+/g, '$1');
  return RUDE.some((w) => f.includes(w.replace(/(.)\1+/g, '$1')));
}
/**
 * A name from someone else's browser as it may be shown: cleaned as the
 * server would clean it (no control characters or <>, single spaces, at most
 * 16 characters).
 * @param {*} n The name as it came in (anything that is not a string counts
 *     as empty).
 * @param {*} fallback What to show instead.
 * @return {*} The cleaned name, or the fallback when that leaves less than 2
 *     characters or contains a word from the list.
 */
function shown(n, fallback) {
  const s = typeof n === 'string' ?
      Array
          .from(n.normalize('NFC')
                    .replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '')
                    .replace(/\s+/g, ' ')
                    .trim())
          .slice(0, 16)
          .join('')
          .trim() :
      '';
  return s.length < 2 || rude(s) ? fallback : s;
}
AX.Names = {
  rude,
  shown,
};
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
