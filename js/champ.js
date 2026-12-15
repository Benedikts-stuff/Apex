/**
 * @fileoverview The weekly winner's emblem (WOCHE): a medal in laurel with the
 * number of weekly wins in it, in five stages by wins (1, 2, 3, 5, 8:
 * SMARAGD, SAPHIR, TOPAS, DIAMANT, DEMON).
 *
 * The drawings follow the approved design
 * (docs/superpowers/specs/2026-12-13-wochensieger-emblem.html): a big one as
 * inline SVG (the week's card, the win moment) and its own small, crisp one
 * for list rows, as an <img> with an SVG data URL. So a row gets no text from
 * it and no rank emblem's class (emb*: the code takes those for the rank).
 * The wins come from the server; this file only draws them. No state but a
 * counter for the big drawing's ids and the small images, kept per number.
 */
(function() {
'use strict';
const AX = window.AX;
// Per stage: the metal (m: light, mid, dark), the disc (d), the ribbons, the
// gems, the number (tx). The demon (5) has its own colours.
const PAL = {
  1: {
    m: ['#fbe7a6', '#e8bb4f', '#a8721c'],
    d: ['#36c98a', '#073b25'],
    rib: '#1d8a56',
    gem: '#6af5b3',
    tx: '#fbe7a6',
  },
  2: {
    m: ['#fbe7a6', '#e8bb4f', '#a8721c'],
    d: ['#4470d6', '#121d47'],
    rib: '#2b4aa6',
    gem: '#86a8ff',
    tx: '#fbe7a6',
  },
  3: {
    m: ['#ffe6a8', '#f2a63e', '#8f4a0e'],
    d: ['#ff9a3c', '#4d1c05'],
    rib: '#c25e16',
    gem: '#ffd27a',
    tx: '#fff3d6',
  },
  4: {
    m: ['#ffffff', '#d3dbe8', '#7a879c'],
    d: ['#7ae6ff', '#082a40'],
    rib: '#2a8fc0',
    gem: '#c9f7ff',
    tx: '#ffffff',
  },
};
const INK = '#0d0b0c';
const BLOOD = '#7d0d14';
const RED = '#d81e2b';
const EMBER = '#ff6a2b';
const NAMES = {
  de: ['SMARAGD', 'SAPHIR', 'TOPAS', 'DIAMANT', 'DEMON'],
  en: ['EMERALD', 'SAPPHIRE', 'TOPAZ', 'DIAMOND', 'DEMON'],
};
const STAGES = [1, 2, 3, 5, 8];
/**
 * The emblem stage for a number of weekly wins.
 * @param {number} n Weekly wins.
 * @return {number} 1..5, or 0 for no number or below one win.
 */
const stage = (n) => STAGES.filter((s) => n >= s).length;
// In an <img> this falls back to a system font: accepted.
const FONT = 'Inter,Helvetica Neue,Arial,sans-serif';
let uid = 0;
const small = new Map();

// The gradients: the metal (<id>g), the disc (<id>d), the demon's red
// (<id>r).
function grads(id, st) {
  const P = PAL[st] || PAL[2];
  return '<defs><linearGradient id="' + id +
      'g" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="' +
      P.m[0] + '"/><stop offset=".55" stop-color="' + P.m[1] +
      '"/><stop offset="1" stop-color="' + P.m[2] + '"/></linearGradient>' +
      '<radialGradient id="' + id +
      'd" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="' +
      (st === 5 ? '#3a0a0e' : P.d[0]) + '"/><stop offset="1" stop-color="' +
      (st === 5 ? INK : P.d[1]) + '"/></radialGradient>' +
      '<linearGradient id="' + id +
      'r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + EMBER +
      '"/><stop offset=".5" stop-color="' + RED +
      '"/><stop offset="1" stop-color="' + BLOOD +
      '"/></linearGradient></defs>';
}

// The big drawing, 64 x 64: laurel, medal, star or crown, wings from Topas,
// turning rays from Diamant; the demon its own.
function big(n) {
  const st = stage(n);
  const id = 'champ' + (++uid);
  const g = 'url(#' + id + 'g)';
  const d = 'url(#' + id + 'd)';
  const r = 'url(#' + id + 'r)';
  // The rays turn on one clock, the page's: drawn again they go on where they
  // were, not from the start.
  const spin = ' style="animation-delay:-' +
      Math.round(
          typeof performance !== 'undefined' ? performance.now() % 30000 : 0) +
      'ms"';
  let s = '<svg class="champ-big champ-s' + st +
      '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      grads(id, st);
  if (st === 5) {
    s += '<g class="ch-rays"' + spin + ' opacity=".85">';
    for (let i = 0; i < 12; i++) {
      const a = i * 30 * Math.PI / 180;
      const b = (i * 30 + 7) * Math.PI / 180;
      const c = (i * 30 - 7) * Math.PI / 180;
      const L = i % 2 ? 26 : 31;
      s += '<path d="M32 32L' + (32 + L * Math.cos(a)).toFixed(1) + ' ' +
          (32 + L * Math.sin(a)).toFixed(1) + 'L' +
          (32 + 13 * Math.cos(b)).toFixed(1) + ' ' +
          (32 + 13 * Math.sin(b)).toFixed(1) + 'L32 32L' +
          (32 + 13 * Math.cos(c)).toFixed(1) + ' ' +
          (32 + 13 * Math.sin(c)).toFixed(1) + 'Z" fill="' +
          (i % 2 ? BLOOD : RED) + '"/>';
    }
    s += '</g>';
    // Bat wings, angular.
    const w = 'M20 27 2 13l4 11-5 1 7 6-6 3 9 4-3 5 12-4z';
    s += '<path d="' + w + '" fill="' + INK + '" stroke="' + RED +
        '" stroke-width="1.2" stroke-linejoin="miter"/><path d="' + w +
        '" transform="translate(64 0) scale(-1 1)" fill="' + INK +
        '" stroke="' + RED + '" stroke-width="1.2"/>';
    // Horns.
    s += '<path d="M23 21 15 3l12 12z" fill="' + r +
        '"/><path d="M41 21l8-18-12 12z" fill="' + r + '"/>';
    // The body, an octagon.
    s += '<path d="M32 13 44 18 50 31 45 44 32 51 19 44 14 31 20 18z" fill="' +
        INK + '" stroke="' + r +
        '" stroke-width="2.4" stroke-linejoin="miter"/>';
    s +=
        '<path d="M32 17.5 41.5 21.5 46 31.5 42 41.5 32 47 22 41.5 18 31.5 22.5 21.5z" fill="' +
        d + '"/>';
    s += '<path d="M26 52l6 9 6-9-6 3z" fill="' + r + '"/>';
    const fs = n >= 10 ? 14 : 17;
    s += '<text x="32" y="' + (32 + fs * 0.36).toFixed(1) +
        '" text-anchor="middle" font-family="' + FONT +
        '" font-weight="900" font-size="' + fs + '" fill="' + EMBER +
        '" stroke="' + INK + '" stroke-width=".6">' + n + '</text>';
    return s + '</svg>';
  }
  if (st >= 4) {
    s += '<g class="ch-rays"' + spin + ' opacity=".7">';
    for (let i = 0; i < 16; i++) {
      const a = i * 22.5;
      const L = i % 2 ? 27 : 31;
      s += '<path d="M32 32L' +
          (32 + L * Math.cos((a - 4) * Math.PI / 180)).toFixed(1) + ' ' +
          (32 + L * Math.sin((a - 4) * Math.PI / 180)).toFixed(1) + 'L' +
          (32 + L * Math.cos((a + 4) * Math.PI / 180)).toFixed(1) + ' ' +
          (32 + L * Math.sin((a + 4) * Math.PI / 180)).toFixed(1) +
          'Z" fill="' + (i % 2 ? PAL[st].gem : g) + '"/>';
    }
    s += '</g>';
  }
  if (st >= 3) {
    const w =
        'M21 30C15 23 8 19 1 19c3 2.5 5 4.6 6 6.6-3 .2-5 1-6.4 2.4 3.8.6 6.8 1.6 8.8 3-3 .6-5.2 1.8-6.4 3.4 4.4-.2 8.4.2 11.6 1.6-2 1.2-3.4 2.8-4 4.6 4.2-1.6 8.4-2.4 12-2.2z';
    s += '<path d="' + w + '" fill="' + g + '" stroke="' + PAL[st].m[2] +
        '" stroke-width=".5"/><path d="' + w +
        '" transform="translate(64 0) scale(-1 1)" fill="' + g + '" stroke="' +
        PAL[st].m[2] + '" stroke-width=".5"/>';
  }
  const P = PAL[st];
  s += '<path d="M25 41 20.5 56l5-2.8L28 58l3.4-15z" fill="' + P.rib +
      '" stroke="' + P.m[1] +
      '" stroke-width=".7"/><path d="M39 41l4.5 15-5-2.8L36 58l-3.4-15z" fill="' +
      P.rib + '" stroke="' + P.m[1] + '" stroke-width=".7"/>';
  // The laurel: two rows of leaves, thick.
  const leaf = (cx, cy, rot, f) => '<path d="M' + (cx - 5).toFixed(1) + ' ' +
      cy.toFixed(1) + 'q5 -3.4 10 0q-5 3.4 -10 0z" transform="rotate(' +
      rot.toFixed(0) + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')" fill="' +
      f + '"/>';
  for (let i = 0; i < 7; i++) {
    const a = (108 + i * 19) * Math.PI / 180;
    const R = 19;
    const x = 32 + R * Math.cos(a);
    const y = 33 + R * Math.sin(a);
    const rot = (108 + i * 19) + 90 + 26;
    s += leaf(x, y, rot, g) + leaf(64 - x, y, 180 - rot, g);
  }
  // The medal: a metal ring, the disc, a gloss.
  s += '<circle cx="32" cy="32" r="15.2" fill="' + g +
      '"/><circle cx="32" cy="32" r="15.2" fill="none" stroke="' + P.m[2] +
      '" stroke-width=".6"/><circle cx="32" cy="32" r="12.4" fill="' + d +
      '"/>';
  s +=
      '<path d="M21.6 27.5a11 11 0 0 1 20.8 0 18 9 0 0 0-20.8 0z" fill="#fff" opacity=".14"/>';
  if (st >= 4) {
    s += '<circle cx="32" cy="32" r="13.6" fill="none" stroke="' + P.gem +
        '" stroke-width=".7" stroke-dasharray="1.2 1.6"/>';
  }
  // On top: a star (Smaragd) or a crown.
  if (st === 1) {
    s +=
        '<path d="M32 4.5l2.3 4.7 5.2.8-3.8 3.6.9 5.1L32 16.3l-4.6 2.4.9-5.1-3.8-3.6 5.2-.8z" fill="' +
        g + '" stroke="' + P.m[2] + '" stroke-width=".5"/>';
  } else {
    s +=
        '<path d="M21.5 18.2 19.5 7.5l6.4 5L32 4l6.1 8.5 6.4-5-2 10.7z" fill="' +
        g + '" stroke="' + P.m[2] +
        '" stroke-width=".6"/><rect x="21.5" y="16.6" width="21" height="2.4" rx=".6" fill="' +
        P.m[2] + '"/>';
    s += '<circle cx="32" cy="10.8" r="' + (st >= 3 ? 2.3 : 1.7) + '" fill="' +
        P.gem + '" stroke="' + P.m[0] +
        '" stroke-width=".5"/><circle cx="25.3" cy="13.6" r="1.1" fill="' +
        P.gem + '"/><circle cx="38.7" cy="13.6" r="1.1" fill="' + P.gem + '"/>';
  }
  const fs = n >= 10 ? 13 : 16;
  s += '<text x="32" y="' + (32 + fs * 0.36).toFixed(1) +
      '" text-anchor="middle" font-family="' + FONT +
      '" font-weight="900" font-size="' + fs + '" fill="' + P.tx +
      '" stroke="' + P.d[1] + '" stroke-width=".5">' + n + '</text>';
  return s + '</svg>';
}

// The small drawing for list rows, 30 x 24: its own, crisp (no thin
// leaves), the number as big as it gets. A document of its own (an <img>):
// its ids clash with nothing, and it needs the namespace to show at all.
function smallSvg(n) {
  const st = stage(n);
  const id = 'c';
  const g = 'url(#' + id + 'g)';
  const d = 'url(#' + id + 'd)';
  const r = 'url(#' + id + 'r)';
  let s =
      '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="24" viewBox="0 0 30 24">' +
      grads(id, st);
  const cx = 15;
  const cy = 13.2;
  const R = 9.6;
  if (st === 5) {
    s += '<path d="M7.5 8 3.5 1 10.5 6z M22.5 8 26.5 1 19.5 6z" fill="' + r +
        '"/>';
    s +=
        '<path d="M8 11 1 7l2 6-2.4 1.2 4.8 2.4L4 19l5-.6z M22 11l7-4-2 6 2.4 1.2-4.8 2.4L26 19l-5-.6z" fill="' +
        INK + '" stroke="' + RED +
        '" stroke-width=".8" stroke-linejoin="miter"/>';
    s +=
        '<path d="M15 2.6 22.6 6 25.6 13.2 22.6 20.4 15 23.6 7.4 20.4 4.4 13.2 7.4 6z" fill="' +
        INK + '" stroke="' + r +
        '" stroke-width="1.6" stroke-linejoin="miter"/>';
    s += '<text x="15" y="' + (cy + (n >= 10 ? 3.4 : 4.1)).toFixed(1) +
        '" text-anchor="middle" font-family="' + FONT +
        '" font-weight="900" font-size="' + (n >= 10 ? 9.4 : 11.5) +
        '" fill="' + EMBER + '">' + n + '</text>';
    return s + '</svg>';
  }
  if (st >= 4) {
    for (let i = 0; i < 8; i++) {
      const a = (i * 45 + 22.5) * Math.PI / 180;
      s += '<path d="M' + (cx + 8 * Math.cos(a - 0.25)).toFixed(1) + ' ' +
          (cy + 8 * Math.sin(a - 0.25)).toFixed(1) + 'L' +
          (cx + 13 * Math.cos(a)).toFixed(1) + ' ' +
          (cy + 12.2 * Math.sin(a)).toFixed(1) + 'L' +
          (cx + 8 * Math.cos(a + 0.25)).toFixed(1) + ' ' +
          (cy + 8 * Math.sin(a + 0.25)).toFixed(1) + 'z" fill="' + PAL[st].gem +
          '"/>';
    }
  }
  if (st >= 3) {
    s +=
        '<path d="M6.3 11.5 0.4 8.6l1.6 3.8-1.6.6 4 2.2-2.2 1.4 4.6.4z M23.7 11.5l5.9-2.9-1.6 3.8 1.6.6-4 2.2 2.2 1.4-4.6.4z" fill="' +
        g + '"/>';
  } else {
    s +=
        '<path d="M5.4 10.6c-1.3 2.6-.9 5.6.9 7.8 .3-2.8-.1-5.4-.9-7.8z M24.6 10.6c1.3 2.6.9 5.6-.9 7.8-.3-2.8.1-5.4.9-7.8z" fill="' +
        g + '"/>';
  }
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="' + g +
      '"/><circle cx="' + cx + '" cy="' + cy + '" r="' + (R - 1.9) +
      '" fill="' + d + '"/>';
  if (st >= 2) {
    s += '<path d="M9.6 5.2 8.8 0.6l3 2.1L15 0l3.2 2.7 3-2.1-.8 4.6z" fill="' +
        g + '" stroke="' + PAL[st].m[2] + '" stroke-width=".4"/>';
  } else {
    s +=
        '<path d="M15 0.2l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z" fill="' +
        g + '"/>';
  }
  s += '<text x="15" y="' + (cy + (n >= 10 ? 3.3 : 4)).toFixed(1) +
      '" text-anchor="middle" font-family="' + FONT +
      '" font-weight="900" font-size="' + (n >= 10 ? 9 : 11) + '" fill="' +
      PAL[st].tx + '">' + n + '</text>';
  return s + '</svg>';
}

AX.Champ = {
  STAGES,
  stage,
  /**
   * The stage's name; a language this file does not know gets German.
   * @param {number} st The stage, 1..5.
   * @param {string=} lang 'en' or 'de'.
   * @return {string} The name, or '' for any other stage.
   */
  name(st, lang) {
    return Number.isInteger(st) && st >= 1 && st <= 5 ?
        (lang === 'en' ? NAMES.en : NAMES.de)[st - 1] :
        '';
  },
  /**
   * The big drawing as inline <svg class="champ-big champ-s<stage>">, its
   * ids unique per call.
   * @param {number} n Weekly wins.
   * @return {string} SVG markup, or '' below one win.
   */
  svg(n) {
    return stage(n) ? big(n) : '';
  },
  /**
   * The small drawing as <img class="champ champ-s<stage>" alt="">, the same
   * string for the same number (cached).
   * @param {number} n Weekly wins.
   * @return {string} The <img> markup, or '' below one win.
   */
  img(n) {
    if (!stage(n)) return '';
    if (!small.has(n)) {
      small.set(
          n,
          '<img class="champ champ-s' + stage(n) +
              '" alt="" src="data:image/svg+xml,' +
              encodeURIComponent(smallSvg(n)) + '">');
    }
    return small.get(n);
  },
};
})();
