/* APEX physics — the virtual rider.
   The player asks for a lean angle; the rider turns that into torque on the bars, the way a rider does: he keeps the front wheel
   pointing where it travels and adds or takes away a little slip angle to tip the bike in or pick it up (counter-steering falls out of that).
   On top come the arcade helps of the riding profile (js/data/riders.js). control() runs every substep. */
(function (root) {
  'use strict';
  const AX = root.AX, PM = AX.PM;
  const { clamp, lerp, smoothstep } = AX;
  const DEG = Math.PI / 180;

  class Rider {
    constructor(profile, spec, kern) {
      this.p = profile; this.spec = spec;
      this.leanTarget = 0;        // what the player asks for [rad]
      this.steerCmd = 0;          // the raw steering command -1..1 (used at walking pace)
      this.int = 0; this.rawLP = 0; this.tgt = 0; this.tgtV = 0;
      this.helpNow = 0; this.braking = 0; this.backAngle = 0; this.saPrev = 0; this.saV = 0;   // on the brakes (0..1), the slide angle he holds there [rad]
      const h = kern.cgBase[1];
      this.iRoll = kern.I[0] + kern.mass * h * h;      // roll inertia about the line where the tyres touch the road
      this.lock = kern.pb.steerLock * DEG * 0.92;
    }
    reset() { this.int = 0; this.rawLP = 0; this.leanTarget = 0; this.tgt = 0; this.tgtV = 0; this.steerCmd = 0; this.helpNow = 0; this.braking = 0; this.backAngle = 0; this.saPrev = 0; this.saV = 0; }
    control(k, dt) {
      const P = this.p, v = k.vLong, lean = k.lean, rate = k.w[0];
      // he throws the bike over no faster than rollRate, and waits while the tyres are light (over the top of a quick change of direction)
      const loaded = clamp((k.nF + k.nR) / (0.55 * k.mass * AX.G), 0.15, 1), vMax = P.rollRate * loaded;
      // rollSnap rounds off sudden steps in the command (0 = off: the keys and the stick are already eased in by js/input.js)
      const want = this.leanTarget, wr = P.rollSnap;
      if (wr > 0) { this.tgtV += (wr * wr * (want - this.tgt) - 2 * wr * this.tgtV) * dt; this.tgt += this.tgtV * dt; } else { this.tgt = want; this.tgtV = 0; }
      const tgt = this.tgt, e = lean - tgt, fade = smoothstep(1.5, 5, v);
      // ---- the bars
      let dRef;
      if (k.airF) {
        dRef = k.betaF * PM.cos(lean) / k.cosRake;               // front wheel in the air: keep it pointing where the bike travels, so it lands straight
      } else {
        // what the front tyre has to do anyway to hold this lean: its camber gives most of it, a little slip angle the rest
        const rho = k.pb.crownF, hh = k.cg[1] - rho, dz = k.cg[2], sn = PM.sin(lean), cs = PM.cos(lean);
        const need = (hh * sn + dz * cs) / Math.max(0.05, hh * cs + rho - dz * sn);        // side force per load for this lean, on tyres this wide
        const hold = AX.Tyre.holdTanAlpha(k.tyF, this.spec.mu * k.muScale, lean, need);
        this.int = clamp(this.int + P.kInt * e * dt * fade * (1 - this.helpNow), -0.08, 0.08);
        // never more slip angle than the front tyre has left at this lean
        const muF = this.spec.mu * k.muScale * k.gF.grip, aTop = Math.min(P.alphaMax, Math.max(0.02, (0.95 * 2 * muF - k.tyF.cg * Math.abs(lean)) / k.tyF.ca));
        // He balances with the bars only as far as the direct help (rollAssist, below) is not doing it for him: with the full help
        // the bars just hold the corner that goes with the lean, and the bike never steers the wrong way first.
        const bars = 1 - this.helpNow;
        const aCmd = clamp(hold + bars * (P.kLean * e + P.kRate * rate) + this.int, -aTop, aTop);
        // Where the bars point: mostly where a bike leaned this far has to steer for its corner (so the front tyre resists
        // the bike swinging round, as any vehicle's does), partly where the front wheel is travelling anyway (the bars' own castor,
        // which steers into a slide). All castor and the bike swings like a pendulum behind its front wheel.
        const kin = PM.atan(k.pb.wb * AX.G * need / Math.max(v * v, 9));
        dRef = ((1 - P.castor) * kin + P.castor * k.betaF + aCmd) * PM.cos(lean) / k.cosRake;
      }
      dRef = clamp(lerp(this.steerCmd * P.lowSteer, dRef, fade), -this.lock, this.lock);
      k.tauSteer = clamp(P.armK * (dRef - k.delta) - P.armC * k.deltaV, -P.armMax, P.armMax);
      // ---- helps: a direct righting torque (feet down at walking pace, body balance in a wheelie, arcade share otherwise)
      const wn = this.spec.leanRate * lerp(1, 0.72, smoothstep(25, 72, v)), low = 1 - smoothstep(2.5, 7, v);
      const sa = k.airR || k.vxR < 2 ? 0 : PM.atan2(-k.vyR, k.vxR), saA = Math.abs(sa);      // how far the rear has stepped out
      const aStand = k.airF ? Math.max(low, P.wheelieAssist) : low;                           // feet down at walking pace, body balance in a wheelie
      const aMove = (1 - aStand) * P.rollAssist * (1 - smoothstep(0.4, 0.75, saA));           // in a big slide the bike is on its own
      // the arcade share only helps while the lean is changing: held steady it fades out, so a steady corner is carried by the tyres alone
      // the lean follows the command like a damped spring (the bike's leanRate and zeta - the response of the old physics),
      // but never faster than vMax; with both wheels in the air he only calms the roll and does not chase the lean
      const rateWant = k.airF && k.airR ? 0 : clamp(wn / (2 * P.zeta) * (tgt - lean), -vMax, vMax);
      const raw = this.iRoll * 2 * P.zeta * wn * (rateWant - rate);
      if (P.assistWash > 0) this.rawLP += (raw - this.rawLP) * Math.min(1, dt / P.assistWash); else this.rawLP = 0;      // assistWash 0: the help also holds a steady lean
      // It tips the bike about the line where the tyres touch the road. Thrown over this fast a bike would slam into its suspension
      // at the start and go weightless over the top; pushK tells the bike model to take that off the tyres (see body.js).
      // leaned further than he wants and still going down: knee and elbow on the road hold the bike up (the save)
      const over = lean * tgt >= 0 && Math.abs(lean) > Math.abs(tgt) && !(k.airF && k.airR) ? P.leanHold * wn * wn * (tgt - lean) * (1 - aStand) : 0;
      const alpha = (aStand * raw + aMove * (raw - this.rawLP)) / this.iRoll + over;
      this.helpNow = P.assistWash > 0 ? 0 : aMove;                 // how much of the balancing the direct help does right now
      k.tauRoll = (k.I[0] + (P.rollCouple || 0) * k.mass * k.cg[1] * k.cg[1]) * alpha; k.pushK = (1 - aStand) * P.rollAssist;
      // walking pace: the bike turns the way the bars point, like a bike being paddled round
      const yawT = -this.steerCmd * 2.3 * clamp(v / 3, 0, 1);    // body yaw rate, positive = to the left
      k.tauYaw = low * k.I[1] * 8 * (yawT - k.w[1]);
      // arcade help: the bike's heading stays with its lean - it turns as fast as a bike leaned this far does, and swings about that
      // are calmed (hips and knees on the tank). Without it quick left-right-left inputs set the bike swinging like a pendulum.
      {
        const rho = k.pb.crownF, hh = k.cg[1] - rho, dz = k.cg[2], sn = PM.sin(lean), cs = PM.cos(lean);
        const needNow = (hh * sn + dz * cs) / Math.max(0.05, hh * cs + rho - dz * sn);
        let turn = -AX.G * needNow / Math.max(v, 6);                  // yaw rate about the vertical that goes with this lean (positive = to the left)
        // on the brakes with the rear stepped out the heading follows the way the bike is actually travelling instead:
        // the slide angle is then held by the help below, and the sliding bike keeps turning
        if (this.braking > 0) {
          const F = k._F, vx = k.vel[0], vz = k.vel[2], course = (vz * F[0] - vx * F[2]) / (k.mass * Math.max(vx * vx + vz * vz, 36));
          turn += this.braking * (course - turn);
        }
        // with the front wheel light or in the air there is little to turn the bike with: the help fades with it
        const front = k.airF ? 0.35 : lerp(0.35, 1, smoothstep(0.03, 0.2, k.nF / (k.mass * AX.G)));
        k.tauYawW = k.airF && k.airR ? 0 : P.yawDamp * front * k.I[1] * (turn - k._wW[1]) * (1 - low) * (1 - 0.6 * smoothstep(0.15, 0.45, saA));
      }
      // arcade help on the brakes: hard braking leaves the rear tyre almost no load, and a bike braked by its front wheel wants to
      // swing round it. The rider keeps the rear where he wants it - behind him, or stepped out towards the corner by the angle
      // he can hold - with hips and knees (a real rider does it with the rear brake and the clutch as well).
      {
        const saB = k.vxR < 2 ? 0 : PM.atan2(-k.vyR, k.vxR);          // also with the rear wheel in the air
        this.saV += ((saB - this.saPrev) / dt - this.saV) * Math.min(1, dt * 90); this.saPrev = saB;
        if (this.braking > 0 && v > 5) {
          const eB = saB - this.backAngle * P.backHold, out = eB * Math.sign(this.backAngle || saB) > 0;    // out: further round than he wants
          k.tauYaw += this.braking * smoothstep(5, 9, v) * k.I[1] * ((out ? P.backK : P.backK * P.backIn) * eB + P.backD * this.saV);
        }
      }
      // arcade help: past the slide angle he can hold, the rider's body checks the rotation - the slide stays at an angle one can ride
      if (saA > P.slideHold) k.tauYaw += P.slideAssist * k.I[1] * (60 * (saA - P.slideHold) * Math.sign(sa) + 6 * Math.max(0, -k.w[1] * Math.sign(sa))) * (1 - low);
    }
  }
  AX.Rider = Rider;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
