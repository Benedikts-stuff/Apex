/* APEX medal times: one par time per bike and track, and every tier a fixed percent of it (the same gaps everywhere, so a
   Gold on the Pass and one on Oberjoch ask the same of a rider). The pars are the clean AI runs of tools/circuit/ai.check.js
   (dry, grid to line or finish, rounded up to 0.5 s; the TERRA's again after its 53 degrees of lean, 2026-12-03). No DOM: the browser loads it after core.js, Node loads it for tools/ui/medals.test.js. */
(function (root) {
  'use strict';
  const AX = root.AX;

  // the Pass (the first track; a track without an entry in PAR_TRACK uses these)
  const PAR = { corsa: 73.5, strada: 74.0, saetta: 74.3, fumo: 73.0, duetto: 79.5, supermoto: 77.0, rally: 85.0, terra: 79, tempesta: 72.0 };
  const PAR_TRACK = {
    waldring: { corsa: 74, strada: 75.5, saetta: 74.5, fumo: 72.5, duetto: 80.5, supermoto: 83, rally: 88.5, terra: 81, tempesta: 71.5 },
    waldmoto: { corsa: 54.5, strada: 55, saetta: 55, fumo: 53.5, duetto: 58.5, supermoto: 58.5, rally: 63.5, terra: 58.5, tempesta: 53 },
    capovento: { corsa: 82, strada: 82.5, saetta: 82, fumo: 80, duetto: 88.5, supermoto: 90.5, rally: 97, terra: 89, tempesta: 78.5 },
    mesaroja: { corsa: 83, strada: 85.5, saetta: 83.5, fumo: 81.5, duetto: 90, supermoto: 91.5, rally: 99, terra: 90.5, tempesta: 80.5 },
    kesselberg: { corsa: 141.5, strada: 145.5, saetta: 144, fumo: 141.5, duetto: 155, supermoto: 150, rally: 166.5, terra: 154.5, tempesta: 139 },
    oberjoch: { corsa: 182.5, strada: 188.5, saetta: 186.5, fumo: 183, duetto: 200.5, supermoto: 189.5, rally: 212, terra: 198.5, tempesta: 179.5 }
  };
  // the tiers as a share of par: Gold / Silver / Bronze round up to 0.1 s, Alien down; a time counts when t <= the threshold
  const GAP = { g: 1.02, s: 1.075, b: 1.175 }, ALIEN = 0.9875;
  const up = (x) => Math.ceil(x * 10 - 1e-6) / 10, down = (x) => Math.floor(x * 10 + 1e-6) / 10;

  const Medals = {
    PAR, PAR_TRACK,
    par(bike, track) { return (PAR_TRACK[track] && PAR_TRACK[track][bike]) || PAR[bike] || 75; },
    times(bike, track) { const p = Medals.par(bike, track); return { a: down(p * ALIEN), g: up(p * GAP.g), s: up(p * GAP.s), b: up(p * GAP.b) }; },
    // the best tier a time earns: 'a' (Alien), 'g', 's', 'b', or null
    tier(bike, track, t) { const m = Medals.times(bike, track); return t <= m.a ? 'a' : t <= m.g ? 'g' : t <= m.s ? 's' : t <= m.b ? 'b' : null; }
  };
  AX.Medals = Medals;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
