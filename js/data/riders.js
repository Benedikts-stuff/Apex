/* APEX physics data — riding profiles: how the virtual rider balances and steers, and which arcade helps he gets.
   kLean / kRate / kInt: front slip angle the rider asks for per rad of lean error, per rad/s of roll rate, and its slow correction
   castor: how much the bars follow where the front wheel is travelling (1) instead of where the corner needs them (0)
   alphaMax: the most slip angle he asks of the front tyre [tan] · armK / armC / armMax: stiffness, damping and strength of his arms on the bars [Nm/rad, Nm s/rad, Nm]
   rollRate: how fast he throws the bike over at most [rad/s] (past about 4 the bike goes weightless over the top of a change of direction)
   rollSnap: rounds off sudden steps in the lean command [1/s], 0 = off
   zeta: damping of the lean response (the bike's leanRate in js/core.js is its speed)
   Arcade helps, each 0..1 or a plain factor - none of them lives in the bike model itself:
     rollAssist     share of a direct righting torque: the bike follows the lean command even where steering alone would not get it there.
                    At 1 the lean answers the keys exactly as in the old physics, and the bars only hold the corner that goes with the lean.
     rollCouple     1 = that torque is sized for tipping bike and rider about the tyres (a pure couple: the tyres react, the bike turns in at once);
                    0 = sized for the bike turning about its own centre (weak: most of the leaning is then left to the steering)
     turnMax        the fastest he lets the bike turn [rad/s]: limits the lean at low speed
     gripShare      the hardest corner he asks for, as a share of what the tyres hold right now
     leanHold       how firmly knee and elbow hold the bike once it leans further than asked (0 = it falls)
     wheelieAssist  the same while the front wheel is in the air (there is nothing to steer with)
     turnComp       1 = the lean command is turned into the lean real, wide tyres need for the same corner
     yawDamp        how firmly the heading is kept turning with the lean [1/s] (0 = the bike is free to swing)
     slideHold / slideAssist   slide angle [rad] past which the rider's body checks the bike's rotation, and how firmly
     backHold / backK / backIn / backD   on the brakes: share of the bike's backing-in angle (js/core.js) the rider holds, how firmly he keeps the rear
                    from swinging further [1/s²], how eagerly he lets it step out to that angle (share of backK), and the damping [1/s];
                    backKeep: share of the angle that stays while he brakes on without steering (the slide keeps turning the bike)
     brakeLean      share of the lean he leaves out while hard on the brakes (the lean comes as the lever is let go)
     brakeShare     how much of what the front tyre carries he uses on the brake lever (keys and ABS)
     frontHold / rearHold   weight forward on the throttle / back on the brakes: torque [Nm] with which he holds the front / rear wheel down
                    beyond what his weight does
                    (today's 1.5 g in first gear and 1.7 g on the brakes are past where a real bike lifts a wheel)
     hangGrip / hangGripOut   grip gained hanging off to the inside, lost to the outside (today: 0.20 / 0.25)
     bodyFA / bodyLat / bodyDrop   how far the rider moves the whole centre of mass: fore-aft and sideways [m], and down when hanging off [share of height] */
(function (root) {
  'use strict';
  const AX = root.AX; AX.PHYS = AX.PHYS || {};
  AX.PHYS.RIDERS = {
    arcade: { kLean: 0.15, kRate: 0.05, kInt: 1.5, alphaMax: 0.24, armK: 2000, armC: 60, armMax: 250, zeta: 0.86, lowSteer: 0.35, castor: 0.15, rollRate: 3.6, rollSnap: 0, leanHold: 0.5, gripShare: 0.9, turnMax: 1.5,
      rollAssist: 1, assistWash: 0, wheelieAssist: 1, turnComp: 1, slideHold: 0.2, slideAssist: 0.6, yawDamp: 40, rollCouple: 1, backHold: 1, backK: 400, backIn: 0.4, backD: 36, backKeep: 0.4, brakeLean: 0.3, brakeShare: 0.95, frontHold: 600, rearHold: 600, hangGrip: 0.20, hangGripOut: 0.25, bodyFA: 0.16, bodyLat: 0.06, bodyDrop: 0.07 }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
