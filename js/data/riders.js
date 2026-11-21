/* APEX physics data — riding profiles: how the virtual rider balances and steers, and which arcade helps he gets.
   kLean / kRate / kInt: front slip angle the rider asks for per rad of lean error, per rad/s of roll rate, and its slow correction
   castor: how much the bars follow where the front wheel is travelling (1) instead of where the corner needs them (0)
   alphaMax: the most slip angle he asks of the front tyre [tan] · armK / armC / armMax: stiffness, damping and strength of his arms on the bars [Nm/rad, Nm s/rad, Nm]
   rollRate: how fast he throws the bike over at most [rad/s] (faster and the tyres would leave the road)
   rollSnap: how briskly he starts and ends a change of lean [1/s]
   zeta: damping of the lean response (the bike's leanRate in js/core.js is its speed)
   Arcade helps, each 0..1 or a plain factor - none of them lives in the bike model itself:
     rollAssist     share of a direct righting torque: the bike follows the lean command even where steering alone would not get it there
     turnMax        the fastest he lets the bike turn [rad/s]: limits the lean at low speed
     gripShare      the hardest corner he asks for, as a share of what the tyres hold right now
     leanHold       how firmly knee and elbow hold the bike once it leans further than asked (0 = it falls)
     wheelieAssist  the same while the front wheel is in the air (there is nothing to steer with)
     turnComp       1 = the lean command is turned into the lean real, wide tyres need for the same corner
     yawDamp        how firmly the heading is kept turning with the lean [1/s] (0 = the bike is free to swing)
     slideHold / slideAssist   slide angle [rad] past which the rider's body checks the bike's rotation, and how firmly
     hangGrip / hangGripOut   grip gained hanging off to the inside, lost to the outside (today: 0.20 / 0.25)
     bodyFA / bodyLat / bodyDrop   how far the rider moves the whole centre of mass: fore-aft and sideways [m], and down when hanging off [share of height] */
(function (root) {
  'use strict';
  const AX = root.AX; AX.PHYS = AX.PHYS || {};
  AX.PHYS.RIDERS = {
    arcade: { kLean: 0.15, kRate: 0.05, kInt: 1.5, alphaMax: 0.24, armK: 700, armC: 28, armMax: 140, zeta: 0.86, lowSteer: 0.35, castor: 0.3, rollRate: 3.2, rollSnap: 16, leanHold: 0.5, gripShare: 0.9, turnMax: 1.3,
      rollAssist: 1, assistWash: 0, wheelieAssist: 1, turnComp: 1, slideHold: 0.2, slideAssist: 0.6, yawDamp: 8, hangGrip: 0.20, hangGripOut: 0.25, bodyFA: 0.16, bodyLat: 0.06, bodyDrop: 0.07 }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
