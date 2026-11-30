/* APEX controllers: which family a pad belongs to (from its id: Sony 054c, Microsoft 045e, Nintendo 057e; anything else generic, drawn
   with the Xbox symbols) and the symbol each family prints for every action. The buttons themselves are the browser's standard
   mapping for all of them (b0 is the bottom button, b1 the right one ...); only the print on them differs. No DOM: the browser loads
   it before game.js, Node loads it for tools/ui/pad.test.js. */
(function (root) {
  'use strict';
  const AX = root.AX;
  const ACTIONS = ['confirm', 'back', 'throttle', 'frontBrake', 'rearBrake', 'steer', 'body', 'look', 'camera', 'respawn', 'pause', 'prev', 'next'];
  const XBOX = ['A', 'B', 'RT', 'LT', 'LB', 'L-Stick', 'R-Stick', 'X', 'Y', 'B', '☰', 'LB', 'RB'];
  const SYMBOLS = {
    xbox: XBOX,
    generic: XBOX,
    ps: ['✕', '○', 'R2', 'L2', 'L1', 'L-Stick', 'R-Stick', '□', '△', '○', 'OPTIONS', 'L1', 'R1'],
    switch: ['B', 'A', 'ZR', 'ZL', 'L', 'L-Stick', 'R-Stick', 'Y', 'X', 'A', '+', 'L', 'R'],      // (the bottom button confirms: the browser's b0, printed B)
  };
  const Pad = {
    ACTIONS,
    family(id) {
      const s = String(id || '').toLowerCase();
      if (/054c|dualsense|dualshock|playstation/.test(s)) return 'ps';
      if (/057e|nintendo|pro controller|joy-?con/.test(s)) return 'switch';
      if (/045e|xbox|xinput/.test(s)) return 'xbox';
      return 'generic';
    },
    glyph(family, action) { const t = SYMBOLS[family] || SYMBOLS.generic, i = ACTIONS.indexOf(action); return i < 0 ? '' : t[i]; },
  };
  AX.Pad = Pad;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
