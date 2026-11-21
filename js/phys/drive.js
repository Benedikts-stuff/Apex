/* APEX physics — engine, clutch, gearbox, chain ratio.
   Works in real units: torque at the crank [Nm], speeds [rad/s]. The torque curve and the power come from AX.BIKES (js/core.js),
   the ratios from js/data/bikes.js. The gearbox shifts by itself, as today. */
(function (root) {
  'use strict';
  const AX = root.AX;
  const { clamp, smoothstep } = AX;

  class Drive {
    /* power [W] is what the engine makes at its peak */
    constructor(spec, pb, power) {
      this.spec = spec;
      this.wRed = spec.redline * 2 * Math.PI / 60;                 // crank speed at the red line
      this.nIdle = spec.idle / spec.redline;
      let pk = 0; for (let n = 0.3; n <= 1.0; n += 0.01) pk = Math.max(pk, AX.torqueAt(spec, n) * n);
      this.tUnit = power / (pk * this.wRed);                        // crank torque where the curve reads 1.0
      // chain ratio: top gear reaches the red line at the same road speed as in today's game
      const g = pb.gearRatios, last = g.length - 1, vTop = spec.gears[spec.gears.length - 1];
      this.final = this.wRed * pb.Rr / (vTop * pb.primary * g[last]);
      this.ratio = g.map((x) => pb.primary * x * this.final);       // crank turns per wheel turn, per gear
      this.nGears = g.length;
      this.crankI = pb.crankI;
      this.eff = 1;                                                 // losses are part of the power figure
      this.gear = 0; this.shiftT = 0; this.shiftDir = 0; this.limiter = false; this.slipping = false; this.n = this.nIdle;
      this.tWheel = 0; this.iWheel = pb.wheelI[1]; this.crankRatio = 0;
    }
    /* crank torque [Nm] at relative speed n (1 = red line) and throttle 0..1; slipper scales the engine braking */
    torque(n, throttle, slipper) {
      const s = this.spec, drive = this.tUnit * AX.torqueAt(s, n) * (s.gearTq ? s.gearTq[this.gear] || 1 : 1);
      const brake = this.tUnit * (0.06 + 0.16 * n) * smoothstep(this.nIdle, this.nIdle * 1.8, n) * slipper;
      return throttle * drive - (1 - throttle) * brake;
    }
    /* once per 120 Hz step: shift up or down by the rear wheel's speed */
    shift(dt, wWheel, throttle, brake, vRoad, rWheel) {
      if (this.shiftT > 0) this.shiftT -= dt;
      let event = 0;
      const n = Math.max(0, wWheel) * this.ratio[this.gear] / this.wRed;
      if (this.shiftT <= 0) {
        // up at the red line - but not on wheelspin alone: the road speed has to fit the next gear
        if (n > 0.972 && this.gear < this.nGears - 1 && throttle > 0.15 && vRoad * this.ratio[this.gear + 1] / rWheel / this.wRed > 0.45) { this.gear++; this.shiftT = 0.06; this.shiftDir = 1; event = 1; }
        else if (this.gear > 0) {
          // down by the road speed, not by a rear wheel that hangs in the air or is locked under braking
          const nDown = Math.max(wWheel, vRoad / rWheel, 0) * this.ratio[this.gear - 1] / this.wRed;
          const thr = brake > 0.2 ? 0.88 : (throttle > 0.6 ? 0.66 : 0.74);
          if (nDown < thr) { this.gear--; this.shiftT = 0.1; this.shiftDir = -1; event = -1; }
        }
      }
      return event;
    }
    /* every substep: torque at the rear wheel and the inertia the wheel has to spin up with it. Writes this.tWheel, this.iWheel, this.n */
    update(wWheel, throttle, slipper, wheelI) {
      const r = this.ratio[this.gear];
      let n = Math.max(0, wWheel) * r / this.wRed;
      // pulling away in first: the clutch slips, the engine holds its revs and the wheel only has to spin itself up
      const nSlip = this.nIdle + throttle * 0.58;
      this.slipping = this.gear === 0 && n < nSlip;
      if (this.slipping) n = nSlip;
      this.limiter = n >= 1.0 && throttle > 0.3;
      let t = 0;
      if (this.shiftT <= 0 || this.shiftDir < 0) t = this.limiter ? 0 : this.torque(n, throttle, slipper);     // a quick-shifter cuts the drive while shifting up
      if (this.slipping && t < 0) t = 0;
      this.n = n;
      this.tWheel = t * r * this.eff;
      this.iWheel = wheelI + (this.slipping ? 0 : this.crankI * r * r);
      this.crankRatio = this.slipping ? 0 : r;
    }
  }
  AX.Drive = Drive;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
