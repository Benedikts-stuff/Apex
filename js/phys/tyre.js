/* APEX physics — tyre model, one call per wheel and substep.
   In:  load on the tyre [N], longitudinal slip (wheel faster than road: > 0), tan of the slip angle (wheel pointing right of where it
        travels: > 0), camber (wheel leaning right: > 0, rad), grip factor of the surface.
   Out: force along the wheel's heading (fx) and to its right (fy), both in the road plane, and how far over its limit it is.
   The shape of the curve is the tyre's "slip window" (js/data/tyres.js):
     up to use = 1 the force rises (parabola), then stays at the maximum for `plateau`, then falls towards `slide` x maximum.
   A wide plateau and a small fall make a forgiving arcade tyre; a narrow one with a big fall bites. */
(function (root) {
  'use strict';
  const AX = root.AX;

  /* force / maximum force over combined use (1 = at the limit) */
  function shape(T, u) {
    if (u <= 1) return u * (2 - u);
    const o = u - 1 - T.plateau;
    if (o <= 0) return 1;
    const q = o / T.fallWidth;
    return T.slide + (1 - T.slide) / (1 + q * q);
  }

  function force(T, mu0, load, kappa, tanAlpha, camber, surfGrip, out) {
    if (load <= 0) { out.fx = 0; out.fy = 0; out.use = 0; out.mu = 0; return out; }
    // more load brings less than proportionally more grip
    let ls = 1 - T.loadSens * (load / T.load0 - 1); if (ls < 0.75) ls = 0.75; else if (ls > 1.1) ls = 1.1;
    const muY = mu0 * surfGrip * ls, muX = muY * T.muX;
    const sx = T.ck * kappa / (2 * muX), sy = (T.ca * tanAlpha + T.cg * camber) / (2 * muY);
    let u = Math.sqrt(sx * sx + sy * sy);
    if (u < 1e-9) { out.fx = 0; out.fy = 0; out.use = 0; out.mu = muY; return out; }
    // braking and cornering together: a circle (square = 0) is what a real tyre does; towards 1 the limit becomes a rounded square -
    // the tyre brakes hard and still corners (an arcade tyre for trail braking). Alone, each direction is unchanged.
    if (T.square) u += T.square * (Math.sqrt(Math.sqrt(sx * sx * sx * sx + sy * sy * sy * sy)) - u);
    const g = shape(T, u);
    out.fx = muX * load * g * sx / u; out.fy = muY * load * g * sy / u; out.use = u; out.mu = muY;
    return out;
  }
  /* the slip angle (tan) that carries a steady corner at this camber: used by the rider to hold a lean without a standing error */
  function holdTanAlpha(T, mu, camber, need) {
    let f = Math.abs(need == null ? AX.PM.tan(camber) : need) / mu; if (f > 0.999) f = 0.999;
    const u = 1 - Math.sqrt(1 - f), slip = 2 * mu * u - T.cg * Math.abs(camber);
    return (camber < 0 ? -1 : 1) * slip / T.ca;
  }
  AX.Tyre = { force, shape, holdTanAlpha };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
