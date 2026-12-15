/**
 * @fileoverview APEX controllers: which family a pad belongs to and the
 * symbol each family prints for every action.
 *
 * The family comes from the pad's id (Sony 054c, Microsoft 045e, Nintendo
 * 057e); anything else is generic and drawn with the Xbox symbols. The
 * buttons themselves are the browser's standard mapping for all of them (b0
 * is the bottom button, b1 the right one ...); only the print on them
 * differs. No DOM: the browser loads it before game.js, Node loads it for
 * tools/ui/pad.test.js.
 */
(function(root) {
'use strict';
const AX = root.AX;
const ACTIONS = [
  'confirm',
  'back',
  'throttle',
  'frontBrake',
  'rearBrake',
  'steer',
  'body',
  'look',
  'camera',
  'respawn',
  'pause',
  'prev',
  'next',
];
const XBOX = [
  'A',
  'B',
  'RT',
  'LT',
  'LB',
  'L-Stick',
  'R-Stick',
  'X',
  'Y',
  'B',
  '☰',
  'LB',
  'RB',
];
const SYMBOLS = {
  xbox: XBOX,
  generic: XBOX,
  ps: [
    '✕',
    '○',
    'R2',
    'L2',
    'L1',
    'L-Stick',
    'R-Stick',
    '□',
    '△',
    '○',
    'OPTIONS',
    'L1',
    'R1',
  ],
  // The bottom button confirms: the browser's b0, printed B.
  switch: [
    'B',
    'A',
    'ZR',
    'ZL',
    'L',
    'L-Stick',
    'R-Stick',
    'Y',
    'X',
    'A',
    '+',
    'L',
    'R',
  ],
};
/** Controller families and the symbols they print. */
const Pad = {
  /** Every action that has a pad symbol, in the order of the tables. */
  ACTIONS,
  /**
   * The controller family of a pad, from its Gamepad id.
   * @param {*} id The pad's id string (may be empty or missing).
   * @return {string} 'ps', 'switch', 'xbox' or 'generic'.
   */
  family(id) {
    const s = String(id || '').toLowerCase();
    if (/054c|dualsense|dualshock|playstation/.test(s)) return 'ps';
    if (/057e|nintendo|pro controller|joy-?con/.test(s)) return 'switch';
    if (/045e|xbox|xinput/.test(s)) return 'xbox';
    return 'generic';
  },
  /**
   * The symbol a family prints for an action.
   * @param {string} family A family from family(); unknown ones are generic.
   * @param {string} action One of ACTIONS.
   * @return {string} The symbol, or '' for an unknown action.
   */
  glyph(family, action) {
    const t = SYMBOLS[family] || SYMBOLS.generic;
    const i = ACTIONS.indexOf(action);
    return i < 0 ? '' : t[i];
  },
};
AX.Pad = Pad;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
