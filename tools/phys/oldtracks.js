/**
 * @fileoverview The three original circuits (Kiefernring, Hafenkurs,
 * Alpenspeedway) for the physics tests. They are out of the game, but the
 * physics reference (ref_alt.json) rides the Kiefernring, so they live on
 * here, for tools/phys only. Loaded by lib.js after js/track.js.
 */
'use strict';
(function() {
const AX = globalThis.AX;
Object.assign(AX.TRACKS, {
  kiefern: {
    id: 'kiefern',
    name: 'KIEFERNRING',
    sub: {de: 'Flüssiger Waldkurs', en: 'Flowing forest circuit'},
    width: 13,
    theme: 'forest',
    seed: 11,
    pts: [
      [-40, -190], [90, -190],  [215, -186],  [296, -150],  [318, -78],
      [282, -18],  [292, 52],   [330, 112],   [300, 182],   [218, 206],
      [142, 172],  [112, 100],  [60, 48],     [-12, 62],    [-44, 128],
      [-112, 178], [-204, 180], [-268, 124],  [-262, 44],   [-208, -4],
      [-218, -62], [-288, -96], [-300, -160], [-230, -192], [-140, -190],
    ],
  },
  hafen: {
    id: 'hafen',
    name: 'HAFENKURS',
    sub: {de: 'Technisch mit Haarnadeln', en: 'Technical with hairpins'},
    width: 12.5,
    theme: 'coast',
    seed: 23,
    pts: [
      [-60, -150], [60, -150],  [180, -150], [262, -138],  [300, -86],
      [276, -30],  [206, -22],  [150, -52],  [92, -44],    [70, 14],
      [112, 62],   [196, 64],   [262, 96],   [276, 158],   [226, 198],
      [150, 176],  [84, 148],   [20, 170],   [-52, 200],   [-128, 180],
      [-150, 112], [-104, 64],  [-60, 20],   [-96, -34],   [-170, -30],
      [-232, 14],  [-290, -10], [-300, -84], [-262, -140], [-170, -150],
    ],
  },
  alpen: {
    id: 'alpen',
    name: 'ALPENSPEEDWAY',
    sub: {de: 'Schnell und weit', en: 'Fast and wide open'},
    width: 14,
    theme: 'alpine',
    seed: 37,
    pts: [
      [-80, -210],  [80, -210],   [240, -206], [352, -172], [398, -86],
      [372, 6],     [300, 62],    [264, 142],  [196, 204],  [92, 214],
      [20, 166],    [-20, 84],    [-92, 40],   [-180, 66],  [-232, 144],
      [-320, 176],  [-398, 124],  [-404, 24],  [-346, -50], [-362, -138],
      [-300, -200], [-200, -212],
    ],
  },
});
})();
