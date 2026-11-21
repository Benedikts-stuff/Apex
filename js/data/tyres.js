/* APEX physics data — tyres.
   ck / ca / cg: stiffness for longitudinal slip, slip angle [1/rad] and camber [1/rad], as multiples of the load
   plateau: how far past the limit the full force stays · slide: share of the maximum left when sliding freely · fallWidth: how gently it gets there
   muX: longitudinal grip as a share of the sideways grip · sigma: the force follows the slip only after this much rolling [m]
   loadSens: grip lost per doubling of the load (load0 = the load it is rated at)
   square: 0 = braking and cornering share one circle of grip (a real tyre), 1 = a rounded square: nearly full braking with nearly full cornering
   Values marked (estimate) are not from a data sheet; they are tuned in tools/phys. */
(function (root) {
  'use strict';
  const AX = root.AX; AX.PHYS = AX.PHYS || {};
  AX.PHYS.TYRES = {
    // forgiving sport tyres: the slide is announced early and stays rideable (all estimates)
    sportF: { ck: 22, ca: 13, cg: 0.95, plateau: 0.7, slide: 0.88, fallWidth: 1.4, muX: 1.12, sigma: 0.14, square: 1, loadSens: 0.06, load0: 1300 },
    sportR: { ck: 22, ca: 14, cg: 0.95, plateau: 0.8, slide: 0.88, fallWidth: 1.6, muX: 1.1, sigma: 0.18, square: 1, loadSens: 0.06, load0: 1400 }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
