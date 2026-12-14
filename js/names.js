/* APEX names: the word filter for names others see, shared by the server (api/_lib.js cleanName: no such name is taken) and the game
   (a name that came in through a lobby's presence or the public lobby list, js/lobbylist.js, is shown only when it passes - anyone can put
   any text into those). No DOM: the browser loads it after core.js, Node loads it for api/_lib.js and tools/ui/names.test.js. */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};
  /* names nobody should find on a public leaderboard: slurs, insults, Nazi words (German and English). Looked for inside the
     name once it is folded - lower case, accents off, digits and signs read as the letters they stand in for, doubled letters
     single, everything else dropped - so 'N4Z1', 'H.i.t.l.e.r' or 'Fuuuck' do not get through. Kept to words that rarely sit
     inside an ordinary name. */
  const RUDE = ['nigger', 'niger', 'niga', 'neger', 'faget', 'fagot', 'kike', 'chink', 'retard', 'whore', 'cunt', 'fuck', 'motherfuck',
    'nazi', 'hitler', 'heilhit', 'siegheil', 'judensau', 'holocaust', 'hurensohn', 'hurenson', 'fotze', 'wichser', 'misgeburt',
    'spast', 'schwuchtel', 'kanake', 'kanacke', 'bimbo', 'tunte', 'arschloch', 'schlampe', 'penis', 'vagina', 'pussy', 'porn',
    // 15.12. (tools/net/names.check.js): what got through before
    'fick', 'fck', 'bitch', 'bastard', 'nutte', 'pimmel', 'titten', 'asshole', 'auschwitz', 'behindert', 'killyourself', 'wixer'];
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't' };
  function rude(n) {
    const f = String(n).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[0-9@$!|+]/g, (c) => LEET[c])
      .replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
    return RUDE.some((w) => f.includes(w.replace(/(.)\1+/g, '$1')));
  }
  // a name from someone else's browser as it may be shown: as the server would clean it (no control characters or <>, single spaces,
  // at most 16 characters) - and the fallback where that leaves less than 2 characters, or a word from the list
  function shown(n, fallback) {
    const s = typeof n === 'string' ? Array.from(n.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 16).join('').trim() : '';
    return s.length < 2 || rude(s) ? fallback : s;
  }
  AX.Names = { rude, shown };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
