/* APEX rank emblems (Design G): four flat badges in the game's colours, drawn as inline SVG so they need no file and scale from a
   board row to the menu. Beginner a ring, Intermediate a shield, Expert a shield with wings, Alien its own sign (a head with two
   almond eyes, in the purple that marks the fastest). The rank itself comes from the server (api/ranks.js, AX.Medals.rank);
   this file only draws it. No state. */
(function () {
  'use strict';
  const AX = window.AX;
  const SHIELD = 'M12 3.2 18.6 6v5.6c0 4.3-2.7 7.5-6.6 9.2-3.9-1.7-6.6-4.9-6.6-9.2V6Z';
  const SHAPES = {
    beginner: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
    intermediate: '<path d="' + SHIELD + '" fill="currentColor"/><path d="M12 6.4 15.9 8v3.7c0 2.7-1.6 4.8-3.9 6-2.3-1.2-3.9-3.3-3.9-6V8Z" fill="#1d1f22" opacity=".28"/>',
    expert: '<path d="M7.3 8.2C5 7.7 2.6 8.4 1 10.3c1.9-.1 3.4.3 4.6 1.1-1.3.2-2.5.9-3.3 2 1.7-.3 3.3 0 4.6.8Z" fill="currentColor"/>' +
      '<path d="M16.7 8.2c2.3-.5 4.7.2 6.3 2.1-1.9-.1-3.4.3-4.6 1.1 1.3.2 2.5.9 3.3 2-1.7-.3-3.3 0-4.6.8Z" fill="currentColor"/>' +
      '<path d="M12 4.6 17 6.8v4.3c0 3.3-2 5.7-5 7-3-1.3-5-3.7-5-7V6.8Z" fill="currentColor"/><path d="m12 7.8.9 1.9 2 .2-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.2Z" fill="#1d1f22" opacity=".35"/>',
    alien: '<path d="M12 2.8c-4.6 0-7.6 3.4-7.6 7.7 0 4.6 3.9 9.4 7.6 10.7 3.7-1.3 7.6-6.1 7.6-10.7 0-4.3-3-7.7-7.6-7.7Z" fill="currentColor"/>' +
      '<path d="M6.8 10.6c.9-1.9 3.1-2.2 4.4-.6-.4 2.1-2.6 2.8-4.4.6ZM17.2 10.6c-.9-1.9-3.1-2.2-4.4-.6.4 2.1 2.6 2.8 4.4.6Z" fill="#1d1f22"/>'
  };
  const LABEL = { de: { beginner: 'BEGINNER', intermediate: 'INTERMEDIATE', expert: 'EXPERT', alien: 'ALIEN' } };
  LABEL.en = LABEL.de;      // (the same words in both languages: they are the ranks' names)
  // a table's own entry only: a word every object answers to ('constructor', '__proto__', 'toString') is no rank and no language
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  AX.Emblem = {
    RANKS: ['beginner', 'intermediate', 'expert', 'alien'],
    // the badge as an inline <svg> (class "emb emb-<rank>", its colour from style.css); '' for an unknown rank
    svg(rank, title) {
      const d = own(SHAPES, rank) ? SHAPES[rank] : ''; if (!d) return '';
      const t = title === false ? '' : '<title>' + AX.Emblem.label(rank) + '</title>';
      return '<svg class="emb emb-' + rank + '" viewBox="0 0 24 24" aria-hidden="' + (title === false) + '" focusable="false">' + t + d + '</svg>';
    },
    // the rank's name ('' for an unknown rank); a language this file does not know: German
    label(rank, lang) { const L = own(LABEL, lang) ? LABEL[lang] : LABEL.de; return own(L, rank) ? L[rank] : ''; }
  };
})();
