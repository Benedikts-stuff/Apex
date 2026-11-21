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
      this.int = 0; this.rawLP = 0; this.tgt = 0;
      const h = kern.cgBase[1];
      this.iRoll = kern.I[0] + kern.mass * h * h;      // roll inertia about the line where the tyres touch the road
      this.lock = kern.pb.steerLock * DEG * 0.92;
    }
    reset() { this.int = 0; this.rawLP = 0; this.leanTarget = 0; this.tgt = 0; this.steerCmd = 0; }
    control(k, dt) {
      const P = this.p, v = k.vLong, lean = k.lean, rate = k.w[0];
      // the lean he goes for follows the command no faster than a bike can be thrown over with its wheels still on the road
      // ... and he waits while the tyres are light (over the top of a quick change of direction)
      const loaded = clamp((k.nF + k.nR) / (0.55 * k.mass * AX.G), 0.15, 1);
      const want = this.leanTarget, step = P.rollRate * loaded * dt;
      this.tgt += clamp(want - this.tgt, -step, step);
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
        this.int = clamp(this.int + P.kInt * e * dt * fade, -0.08, 0.08);
        const aCmd = clamp(hold + P.kLean * e + P.kRate * rate + this.int, -P.alphaMax, P.alphaMax);
        dRef = (k.betaF + aCmd) * PM.cos(lean) / k.cosRake;
      }
      dRef = clamp(lerp(this.steerCmd * P.lowSteer, dRef, fade), -this.lock, this.lock);
      k.tauSteer = clamp(P.armK * (dRef - k.delta) - P.armC * k.deltaV, -P.armMax, P.armMax);
      // ---- helps: a direct righting torque (feet down at walking pace, body balance in a wheelie, arcade share otherwise)
      const wn = this.spec.leanRate * lerp(1, 0.72, smoothstep(25, 72, v)), low = 1 - smoothstep(2.5, 7, v);
      const sa = k.airR || k.vxR < 2 ? 0 : PM.atan2(-k.vyR, k.vxR), saA = Math.abs(sa);      // how far the rear has stepped out
      const aStand = k.airF ? Math.max(low, P.wheelieAssist) : low;                           // feet down at walking pace, body balance in a wheelie
      const aMove = (1 - aStand) * P.rollAssist * (1 - smoothstep(0.4, 0.75, saA));           // in a big slide the bike is on its own
      // the arcade share only helps while the lean is changing: held steady it fades out, so a steady corner is carried by the tyres alone
      const raw = this.iRoll * ((k.airF && k.airR ? 0 : wn * wn * (tgt - lean)) - 2 * P.zeta * wn * rate);    // both wheels in the air: only calm the roll, do not chase the lean
      this.rawLP += (raw - this.rawLP) * Math.min(1, dt / 0.35);
      // it tips the bike about the line where the tyres touch the road (torque plus a push at the centre of mass), so the wheels stay loaded
      // leaned further than he wants and still going down: knee and elbow on the road hold the bike up (the save)
      const over = lean * tgt >= 0 && Math.abs(lean) > Math.abs(tgt) && !(k.airF && k.airR) ? P.leanHold * wn * wn * (tgt - lean) * (1 - aStand) : 0;
      const alpha = (aStand * raw + aMove * (raw - this.rawLP)) / this.iRoll + over;
      k.tauRoll = k.I[0] * alpha; k.pushSide = k.mass * k.cg[1] * alpha;
      // walking pace: the bike turns the way the bars point, like a bike being paddled round
      const yawT = -this.steerCmd * 2.3 * clamp(v / 3, 0, 1);    // body yaw rate, positive = to the left
      k.tauYaw = low * k.I[1] * 8 * (yawT - k.w[1]);
      // arcade help: past the slide angle he can hold, the rider's body checks the rotation - the slide stays at an angle one can ride
      if (saA > P.slideHold) k.tauYaw += P.slideAssist * k.I[1] * (60 * (saA - P.slideHold) * Math.sign(sa) + 6 * Math.max(0, -k.w[1] * Math.sign(sa))) * (1 - low);
    }
  }
  AX.Rider = Rider;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
