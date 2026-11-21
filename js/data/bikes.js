/* APEX physics data — what the new bike model needs beyond AX.BIKES (js/core.js).
   Geometry is the 3D model's own (SPRUNG in js/models.js): origin in the middle of the wheelbase on the road, x forward, y up, metres.
   Keep both in step, or the wheels are drawn where the physics does not have them.
   Engine power, rev range, torque curve, grip and lean limit still come from AX.BIKES; power is scaled with the mass, so the
   power-to-weight ratio of today's game stays.
   (estimate) = not from the service manual / data sheet. See PHYSIK_PLAN.md, "Vorbilder und Ausgangsdaten". */
(function (root) {
  'use strict';
  const AX = root.AX; AX.PHYS = AX.PHYS || {};
  AX.PHYS.RIDER_MASS = 75;      // rider with gear, the same on every bike
  AX.PHYS.BIKES = {
    /* Yamaha YZF-R6 RJ15, service manual LIT-11616-21-61 */
    corsa: {
      wb: 1.38, Rr: 0.317, Rf: 0.30, rake: 24, head: [0.4145, 0.8451], spr: [-0.0287, 0.435], chainR: [0.0407, 0.1037],
      piv: [-0.1, 0.405],                                // swingarm pivot: 2.5 cm lower than drawn (0.43). With the game's low centre of mass the drawn pivot
                                                         // makes the rear rise hard under power (anti-squat about 125 %); this gives about 100 %
      crownR: 0.096, crownF: 0.06,                       // radius of the tyres' cross-section
      massBike: 188,                                     // with oil and fuel
      cg: [-0.03, 0.58],                                 // centre of mass with rider, in the model's pose (as today: 0.66 m ahead of the rear contact, 0.58 m high)
      inertia: [24, 52, 64],                             // roll, yaw, pitch about the centre of mass [kg m2] (estimate)
      wheelI: [0.45, 0.65], crankI: 0.011, crankDir: 1,  // wheels front/rear, crank with clutch [kg m2] (estimate); crankDir -1 = turns backwards
      steerI: 0.55, steerLock: 27, steerDamp: 5,         // fork, wheel and bars about the steering axis [kg m2] (estimate), lock [deg], steering damper [Nm s/rad]
      // fork: 9.0 N/mm per leg and the air above the oil; rear: 103 N/mm at the shock, 60 mm of shock for 120 mm at the wheel
      fork: { k: 20000, kProg: 230000, cComp: 1000, cReb: 2400, travel: 0.115, sag: 0.035 },   // kProg: the air above the oil stiffens the last part of the stroke [N/m2]
      shock: { k: 25750, cComp: 1200, cReb: 3000, travel: 0.120, sag: 0.030 },
      primary: 85 / 41, gearRatios: [31 / 12, 32 / 16, 30 / 18, 26 / 18, 27 / 21, 23 / 20],
      finalReal: 45 / 16,                                // the chain ratio in the game is chosen so that top gear ends where it does today
      powerK: 1.22,                                      // makes up for the spinning masses and the taller real gears: the bike accelerates as it does today
      brakeF: 13.4, brakeR: 5.9,                         // full lever / pedal [m/s2 of the whole bike], as today
      cpH: 0.72,                                         // height at which the wind pushes [m] (estimate)
      tyreF: 'sportF', tyreR: 'sportR'
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
