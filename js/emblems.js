/**
 * @fileoverview Rank emblems (design G): four flat badges in the game's
 * colours, drawn as inline SVG so they need no file and scale from a board row
 * to the menu.
 *
 * Beginner a ring, Intermediate a shield, Expert a shield with wings, Alien its
 * own sign (a head with two almond eyes, in the purple that marks the fastest;
 * it moves, style.css .al-*). The rank itself comes from the server
 * (api/ranks.js, AX.Medals.rank). The same four stand for the medals Bronze,
 * Silver, Gold and Alien of a time on the boards (game.js medalMark,
 * AX.Medals.tier). This file only draws them. No state.
 */
(function() {
'use strict';
const AX = window.AX;
const SHIELD =
    'M12 3.2 18.6 6v5.6c0 4.3-2.7 7.5-6.6 9.2-3.9-1.7-6.6-4.9-6.6-9.2V6Z';
// The Alien's head.
const HEAD =
    'M12 2.2C6.6 2.2 4.4 6 4.4 9.6c0 4 4 9 7.6 11.8 3.6-2.8 7.6-7.8 7.6-11.8 0-3.6-2.2-7.4-7.6-7.4Z';
const SHAPES = {
  beginner:
      '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
  intermediate: '<path d="' + SHIELD +
      '" fill="currentColor"/><path d="M12 6.4 15.9 8v3.7c0 2.7-1.6 4.8-3.9 6-2.3-1.2-3.9-3.3-3.9-6V8Z" fill="#1d1f22" opacity=".28"/>',
  expert:
      '<path d="M7.3 8.2C5 7.7 2.6 8.4 1 10.3c1.9-.1 3.4.3 4.6 1.1-1.3.2-2.5.9-3.3 2 1.7-.3 3.3 0 4.6.8Z" fill="currentColor"/>' +
      '<path d="M16.7 8.2c2.3-.5 4.7.2 6.3 2.1-1.9-.1-3.4.3-4.6 1.1 1.3.2 2.5.9 3.3 2-1.7-.3-3.3 0-4.6.8Z" fill="currentColor"/>' +
      '<path d="M12 4.6 17 6.8v4.3c0 3.3-2 5.7-5 7-3-1.3-5-3.7-5-7V6.8Z" fill="currentColor"/><path d="m12 7.8.9 1.9 2 .2-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.2Z" fill="#1d1f22" opacity=".35"/>',
  // Alien (design H): the head with its black eyes in an aura, a wave going
  // out, two energy balls on a slanted orbit and a spark. style.css moves
  // them (.al-*): calmly in the lists, all of it in the medal row, at your
  // name and in the moment.
  alien:
      '<circle class="al-aura" cx="12" cy="11" r="10.6" fill="currentColor"/>' +
      '<circle class="al-ring" cx="12" cy="11" r="9.4" fill="none" stroke="#9ff5d6" stroke-width="1.5"/>' +
      '<g transform="translate(12 12.6) rotate(-16) scale(1 .34)"><circle r="11.4" fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.6"/></g>' +
      '<g class="al-bob"><path d="' + HEAD +
      '" fill="currentColor"/><path class="al-flash" d="' + HEAD +
      '" fill="#efe7ff"/>' +
      '<path d="M6.2 13.8c1.6 2.9 3.9 5.5 5.8 7 1.9-1.5 4.2-4.1 5.8-7-1.8 1.9-3.8 3-5.8 3s-4-1.1-5.8-3Z" fill="#7c5ce6" opacity=".55"/>' +
      '<path d="M8.2 4.4c2.2-1.2 5.4-1.2 7.6 0-2.3-.6-5.3-.6-7.6 0Z" fill="#efe7ff" opacity=".7"/>' +
      '<path d="M5.9 10.4c1-2.5 4.2-2.7 5.4-.3-.5 2.5-3.7 3-5.4.3ZM18.1 10.4c-1-2.5-4.2-2.7-5.4-.3.5 2.5 3.7 3 5.4.3Z" fill="#1d1f22"/></g>' +
      '<g transform="translate(12 12.6) rotate(-16) scale(1 .34)"><g class="al-spin"><circle cx="11.4" r="2.6" fill="#9ff5d6"/><circle cx="-11.4" r="2" fill="currentColor"/></g></g>' +
      '<path class="al-spark" d="M20.4 1.2l.55 1.25 1.25.55-1.25.55-.55 1.25-.55-1.25-1.25-.55 1.25-.55Z" fill="#9ff5d6"/>',
};
const LABEL = {
  de: {
    beginner: 'BEGINNER',
    intermediate: 'INTERMEDIATE',
    expert: 'EXPERT',
    alien: 'ALIEN',
  },
};
// The same words in both languages: they are the ranks' names.
LABEL.en = LABEL.de;
// A table's own entry only: a word every object answers to ('constructor',
// '__proto__', 'toString') is no rank and no language.
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Rank emblems: the badge as SVG and the rank's name. */
AX.Emblem = {
  /** @const {!Array<string>} The ranks, lowest first. */
  RANKS: ['beginner', 'intermediate', 'expert', 'alien'],
  /**
   * The badge as an inline <svg> (class "emb emb-<rank>", its colour from
   * style.css).
   * @param {string} rank The rank, one of RANKS.
   * @param {boolean=} title False: no <title> and aria-hidden; otherwise
   *     the rank's name as the <title>.
   * @return {string} The SVG markup, or '' for an unknown rank.
   */
  svg(rank, title) {
    const d = own(SHAPES, rank) ? SHAPES[rank] : '';
    if (!d) return '';
    const t =
        title === false ? '' : '<title>' + AX.Emblem.label(rank) + '</title>';
    // The Alien's moves run on one clock, the page's: drawn again (boards
    // redraw on every key) it goes on where it was, not from the start.
    const clock = rank === 'alien' && typeof performance !== 'undefined' ?
        ' style="--al-t:-' + Math.round(performance.now()) + 'ms"' :
        '';
    return '<svg class="emb emb-' + rank +
        '" viewBox="0 0 24 24" aria-hidden="' + (title === false) +
        '" focusable="false"' + clock + '>' + t + d + '</svg>';
  },
  /**
   * The rank's name.
   * @param {string} rank The rank, one of RANKS.
   * @param {string=} lang 'de' or 'en'; a language this file does not know
   *     gives German.
   * @return {string} The name, or '' for an unknown rank.
   */
  label(rank, lang) {
    const L = own(LABEL, lang) ? LABEL[lang] : LABEL.de;
    return own(L, rank) ? L[rank] : '';
  },
};
})();
