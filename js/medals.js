/* APEX medal times: one par time per bike and track, and every tier a fixed percent of it (the same gaps everywhere, so a
   Gold on the Pass and one on Oberjoch ask the same of a rider). The pars are the clean AI runs of tools/circuit/ai.check.js
   (dry, grid to line or finish, rounded up to 0.5 s; the TERRA's again after its 53 degrees of lean, 2026-12-03). No DOM: the browser loads it after core.js, Node loads it for tools/ui/medals.test.js. */
(function (root) {
  'use strict';
  const AX = root.AX;

  // the Pass (the first track; a track without an entry in PAR_TRACK uses these)
  const PAR = { corsa: 73.5, strada: 75, saetta: 74.5, fumo: 73.5, duetto: 79.5, supermoto: 77, rally: 85, terra: 79, tempesta: 72 };
  const PAR_TRACK = {
    waldring: { corsa: 74.5, strada: 78, saetta: 75.5, fumo: 73, duetto: 81, supermoto: 83, rally: 89, terra: 81.5, tempesta: 71.5 },
    waldmoto: { corsa: 55, strada: 55.5, saetta: 55, fumo: 54, duetto: 59, supermoto: 59, rally: 63.5, terra: 59, tempesta: 53.5 },
    capovento: { corsa: 82, strada: 83.5, saetta: 82, fumo: 80, duetto: 88.5, supermoto: 90.5, rally: 97.5, terra: 89.5, tempesta: 79 },
    mesaroja: { corsa: 83.5, strada: 85.5, saetta: 84.5, fumo: 82, duetto: 91.5, supermoto: 92, rally: 99, terra: 91, tempesta: 81 },
    kesselberg: { corsa: 142, strada: 147.5, saetta: 144.5, fumo: 141.5, duetto: 155.5, supermoto: 150.5, rally: 166.5, terra: 154.5, tempesta: 139.5 },
    oberjoch: { corsa: 183, strada: 191, saetta: 187, fumo: 183.5, duetto: 201.5, supermoto: 190, rally: 212, terra: 199, tempesta: 180.5 }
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
