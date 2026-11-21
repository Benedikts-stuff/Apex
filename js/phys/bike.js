/* APEX physics — the new bike as the game sees it (AX.Bike2).
   Same fields and methods as the old AX.Bike (x, z, yaw, lean, pitch, speed, rpm, gear, slipAngle, fx, ...), so game, graphics,
   sound and AI need no changes. Inside it runs the Kern (js/phys/body.js) in 8 substeps per 120 Hz step, steered by the virtual rider.
   For now it borrows crash, respawn and lap counting from the old class; those move over in a later phase (PHYSIK_PLAN.md). */
(function (root) {
  'use strict';
  const AX = root.AX, PM = AX.PM;
  const { clamp, lerp, damp, smoothstep, approach, G, SURF, SURF_DATA } = AX;
  const DEG = Math.PI / 180;
  const BACKIN = { k: 1, v: [9, 16], hold: 0.3, rear: 1, eng: 1, stoppie: 1, lock: 1, rb: 0 };   // as in the old physics; a bike can bring its own (spec.backIn)

  class Bike2 extends AX.Bike {
    constructor(spec, track, opts) {
      super(spec, track, opts);
      const pb = AX.PHYS.BIKES[spec.id];
      this.pb = pb;
      this.profile = AX.PHYS.RIDERS[(opts && opts.profile) || 'arcade'];
      const k = this.k = new AX.Kern(spec, pb, AX.PHYS.TYRES);
      // today's power-to-weight ratio stays: the engine grows with the mass
      k.drive = this.drive = new AX.Drive(spec, pb, spec.power * 1000 * k.mass / spec.mass * (pb.powerK || 1));
      k.rider = this.riderCtl = new AX.Rider(this.profile, spec, k);
      // air drag so that top speed is where it is today
      const d = this.drive, last = d.nGears - 1, top = Math.min(spec.dragTop, spec.gears[spec.gears.length - 1] * 0.985);
      d.gear = last; const aTop = d.torque(top * d.ratio[last] / pb.Rr / d.wRed, 1, 1) * d.ratio[last] * d.eff / pb.Rr / k.mass; d.gear = 0;
      k.dragK = (aTop - k.rollRes) / (top * top);
      this.aWheelie0 = G * (pb.cg[0] + pb.wb / 2) / pb.cg[1];
      this.aStoppie0 = G * (pb.wb / 2 - pb.cg[0]) / pb.cg[1];
      this._o = [0, 0, 0];
      this._place(0);
    }
    static has(spec) { return !!(AX.PHYS && AX.PHYS.BIKES && AX.PHYS.BIKES[spec.id]); }

    reset(x, z, yaw, idx) { super.reset(x, z, yaw, idx); if (this.k) this._place(0); }
    respawn() { super.respawn(); this._place(3); }
    /* tests: start rolling at v in a fitting gear */
    launch(v) { this._place(v); }
    kick(dv) { this.k.vel[0] += -Math.sin(this.yaw) * dv; this.k.vel[2] += Math.cos(this.yaw) * dv; }

    _roadY(x, z) { const t = this.track; return t.py ? t.heightAt(this.idx, t.along(this.idx, x, z)) : 0; }
    _place(v) {
      const k = this.k, d = this.drive;
      const t = this.track, slope = t.gr ? t.gr[this.idx] * (Math.cos(this.yaw) * t.tx[this.idx] + Math.sin(this.yaw) * t.tz[this.idx]) : 0;
      k.place(this.x, this._roadY(this.x, this.z), this.z, this.yaw, v, Math.atan(slope));        // standing on the road, nose up the hill
      this.riderCtl.reset();
      d.gear = 0; while (d.gear < d.nGears - 1 && v > d.wRed / d.ratio[d.gear] * this.pb.Rr * 0.8) d.gear++;
      d.shiftT = 0; d.shiftDir = 0;
      this.vx = Math.cos(this.yaw) * v; this.vz = Math.sin(this.yaw) * v; this.speed = v; this.vf = v; this.gear = d.gear;
      this._airF = false; this._leanPrev = 0; this._brkLim = 1; this._biasB = 0; this._tauB = 0; this._wcLim = 1; this._straightT = 0; this._yawPrev = this.yaw; this._ground();
    }
    /* the road under each wheel: a point and the normal there */
    _plane(g, x, z, grip) {
      const t = this.track; g.p[0] = x; g.p[2] = z; g.grip = grip;
      if (t.py) {
        g.p[1] = t.heightAt(this.idx, t.along(this.idx, x, z));
        const gr = t.gr ? t.gr[this.idx] : 0, nx = -gr * t.tx[this.idx], nz = -gr * t.tz[this.idx], l = Math.sqrt(nx * nx + 1 + nz * nz);
        g.n[0] = nx / l; g.n[1] = 1 / l; g.n[2] = nz / l;
      } else { g.p[1] = 0; g.n[0] = 0; g.n[1] = 1; g.n[2] = 0; }
    }
    _ground() {
      const k = this.k, grip = SURF_DATA[this.surf].grip, fx = Math.cos(this.yaw), fz = Math.sin(this.yaw), hw = this.pb.wb / 2;
      k.origin(this._o);
      this._plane(k.gF, this._o[0] + fx * hw, this._o[2] + fz * hw, grip);
      this._plane(k.gR, this._o[0] - fx * hw, this._o[2] - fz * hw, grip);
    }

    step(dt, inp) {
      this._clearFx();
      this.time += dt;
      if (this.ghostT > 0) this.ghostT -= dt;
      if (this.crashed) { this._stepCrash(dt); this._progress(); return; }
      const spec = this.spec, as = this.assist, t = this.track, f = this.fx, k = this.k, P = this.profile, d = this.drive, pb = this.pb;
      AX.Input.shape(this, inp, dt);

      // ---- where are we
      this.idx = t.nearest(this.x, this.z, this.idx);
      this.d = t.lateral(this.idx, this.x, this.z);
      this.surf = t.surfaceAt(this.idx, this.d);
      const sd = SURF_DATA[this.surf], vf = this.vf;
      if (this.surf === SURF.GRASS || this.surf === SURF.GRAVEL) this.offT += dt; else this.offT = 0;
      if (this.surf === SURF.KERB) f.kerb = clamp(vf / 25, 0, 1);

      // ---- the rider's body: hanging off and moving fore and aft shift the centre of mass (and, as an arcade help, the grip)
      let hangT = clamp(inp.bodyX || 0, -1, 1), auto = false;
      if (inp.autoHang && Math.abs(hangT) < 0.01) { auto = true; hangT = Math.sign(this.lean) * smoothstep(0.22, 0.6, Math.abs(this.lean) / (spec.maxLean * DEG)); }
      this.hang = approach(this.hang, hangT, auto ? 3.5 : 5, auto ? 3.5 : 5, dt);
      this.fb = approach(this.fb, clamp(inp.bodyY || 0, -1, 1), 6, 6, dt);
      const turnDir = Math.abs(this.lean) > 0.05 ? Math.sign(this.lean) : Math.sign(this.steer);
      const hi = this.hangIn = clamp(this.hang * turnDir, -1, 1);
      const back = Math.max(0, -this.fb), fwd = Math.max(0, this.fb);
      k.setCg(pb.cg[0] + P.bodyFA * this.fb, pb.cg[1] * (1 - P.bodyDrop * Math.abs(this.hang) * smoothstep(0.1, 0.45, Math.abs(this.lean))), P.bodyLat * this.hang);
      k.muScale = this.gripScale * (as.gripL || 1) * (1 + P.hangGrip * Math.max(0, hi) - P.hangGripOut * Math.max(0, -hi));
      const GrL = spec.mu * G * sd.grip * k.muScale;

      // ---- what the player asks for
      // The command keeps its meaning (full command = the bike's full lean, as today); what the rider goes for is capped:
      let lm = (spec.maxLean + (as.leanX || 0) + 9 * Math.max(0, hi)) * DEG * smoothstep(0.8, 8.5, vf);
      if (as.leanLimit) lm = Math.min(lm, Math.atan(0.985 * GrL / G));
      const cap = Math.min(
        Math.atan(P.gripShare * GrL / G),                           // never more corner than the tyres hold at the moment (the bike runs wide instead of falling)
        Math.atan(P.turnMax * Math.max(vf, 0) / G));                // and never a tighter turn than a rider makes: at low speed full lean would spin the bike on the spot
      // hard on the brakes he does not lay it right down: the lean comes as the lever is let go
      const bf0 = Math.min(1.2, this.brake * pb.brakeF / GrL);
      // ... and with the rear wheel in the air he keeps the bike upright (a stoppie leaned over ends on the ground)
      const rearUp = smoothstep(0.04, 0.16, -this.pitch);
      const cmd = clamp(this.steer * lm * (1 - P.brakeLean * smoothstep(0.65, 1.0, bf0)) * (1 - 0.85 * rearUp), -cap, cap);
      // "corner as hard as a bike leaned this far would on knife-edge tyres" (as today); on real, wide tyres that takes a few degrees
      // more lean, less of it when the rider hangs off
      const rollMax = (spec.maxLean + 9) * DEG;                     // as far as the bike is ever laid over (knee, elbow and fairing are down by then)
      const rc = this.riderCtl, bi = spec.backIn || BACKIN;
      rc.leanTarget = clamp(P.turnComp ? this._rollFor(cmd) : cmd, -rollMax, rollMax); rc.steerCmd = this.steer;
      // on the brakes the rider holds the rear where he wants it: straight behind, or stepped out a little towards the corner (backing in)
      rc.braking = this.throttle < 0.3 ? smoothstep(0.15, 0.45, Math.max(this.brake, this.rearBrake)) : 0;
      // steering asks for it; once the rear is out it stays out a little while he is on the brakes, and the bike keeps coming round
      const stK = smoothstep(0.06, 0.35, Math.abs(this.steer)), saNow = this.slipAngle;
      const keepK = (stK < 0.01 || saNow * this.steer > 0) ? P.backKeep * smoothstep(0.05, 0.12, Math.abs(saNow)) : 0;
      rc.backAngle = bi.hold * bi.k * smoothstep(bi.v[0], bi.v[1], vf) * Math.max(stK, keepK) * (stK >= 0.01 ? Math.sign(this.steer) : Math.sign(saNow));
      this._helps(inp, dt, back, fwd);
      k.slipper = as.slipper == null ? 1 : as.slipper;
      const tuckK = 1 - 0.1 * fwd * (1 - Math.min(1, Math.abs(this.steer) * 2)), sitK = 1 + back * (this.brake > 0.1 ? 0.7 : 0.18);
      k.dragMul = tuckK * sitK * (1 + (sd.drag + sd.dragV * vf) / Math.max(1, k.dragK * vf * vf));    // soft ground drags like more air

      // ---- gearbox, then the bike itself
      const ev = d.shift(dt, k.wR, this.throttle, this.brake, Math.max(0, vf), pb.Rr); if (ev) f.shift = ev;
      this._ground();
      const SUB = Bike2.substeps, h = dt / SUB; let aL = 0, slF = 0, slR = 0, useMax = 0;
      for (let i = 0; i < SUB; i++) { k.substep(h); aL += k.aLongNow; slF += k.slideF; slR += k.slideR; if (k.useR > useMax) useMax = k.useR; if (k.useF > useMax) useMax = k.useF; }
      aL /= SUB; slF /= SUB; slR /= SUB;
      if (!(k.pos[0] === k.pos[0])) { this._place(0); return; }     // never let a broken number through

      // ---- what the game reads
      k.origin(this._o);
      this.x = this._o[0]; this.z = this._o[2];
      this.vx = k.vel[0]; this.vz = k.vel[2]; this.speed = Math.hypot(this.vx, this.vz);
      this.yaw = k.yawA; this.omega = AX.wrapAngle(this.yaw - this._yawPrev) / dt; this._yawPrev = this.yaw;
      this.vf = k.vLong; this.vl = k.vLat;
      this.lean = k.lean; this.leanVel = k.w[0];
      this.pitch = Math.atan2(k.gapF - k.gapR, pb.wb); this.pitchVel = k.w[2];
      this.slipAngle = this.vf > 2 && !k.airR ? Math.atan2(-k.vyR, Math.max(k.vxR, 0.5)) : 0;       // how far the rear steps out
      this.aLong = aL; this.aLat = this.vf * this.omega;
      this.gear = d.gear; this.shiftT = d.shiftT; this.shiftDir = d.shiftDir; this.limiter = d.limiter;
      let rpmT = Math.min(Math.max(d.n, d.nIdle), 1.03) * spec.redline;
      if (d.limiter) rpmT = spec.redline * (0.985 + 0.02 * Math.sin(this.time * 70));
      this.rpm = damp(this.rpm, rpmT, this.shiftT > 0 ? 30 : 22, dt);
      if (this.thrHist > 0.75 && this.throttle < 0.12 && d.n > 0.62) f.backfire = clamp(d.n, 0, 1);
      this.thrHist = damp(this.thrHist, this.throttle, 9, dt);
      this.slope = t.gr ? t.gr[this.idx] * (Math.cos(this.yaw) * t.tx[this.idx] + Math.sin(this.yaw) * t.tz[this.idx]) : 0;
      this.util = useMax; this.Gr = GrL; this.latFrac = Math.min(1, Math.abs(this.aLat) / GrL);
      this.aFull = d.torque(Math.max(d.n, 0.2), 1, 1) * d.ratio[d.gear] * d.eff / pb.Rr / k.mass;
      // sliding, spinning, locking: from the power each tyre turns into heat and rubber
      const rearW = k.airR ? 0 : slR, frontW = k.airF ? 0 : slF;
      this.spin = damp(this.spin, this.throttle > 0.2 && !k.airR ? clamp((k.kR - 0.1) * 5, 0, 1) : 0, 14, dt);
      this.rearLock = damp(this.rearLock, !k.airR && this.vf > 3 && k.wR * pb.Rr < this.vf * 0.5 ? 1 : 0, 20, dt);
      const markT = clamp((rearW - 1500) / 9000, 0, 1);
      this.mark = damp(this.mark, markT, markT > this.mark ? 30 : 8, dt);
      f.rearSkid = clamp((rearW - 1000) / 7000, 0, 1) * (vf > 3 ? 1 : this.spin);
      f.frontSkid = clamp((frontW - 1000) / 6000, 0, 1);
      f.squeal = clamp(Math.max(f.rearSkid * 0.8, f.frontSkid, (this.util - 0.97) * 3), 0, 1) * (this.surf <= SURF.KERB || this.surf === SURF.RUNOFF ? 1 : 0);
      if (this._airF && !k.airF) { f.landing = clamp(Math.abs(k.xfV) / 1.5, 0, 1); }
      this._airF = k.airF;
      this.headShake = clamp((Math.abs(k.deltaV) - 2) / 5, 0, 1);
      if (this.pitch > 0.03) { this.wheelieAir += dt; this.wheelieT += dt; } else { this.wheelieAir = 0; this.wheelieT = 0; }

      // ---- off the bike: lying on its side, looped, over the bars
      if (this.pitch > 1.22 || k.pitchA > 1.3) return this.crash('loop');
      if (this.pitch < -1.0 || k.pitchA < -1.1) return this.crash('stoppie');
      if (Math.abs(this.lean) > 1.34) return this.crash(this._leanPrev * this.lean < 0 ? 'highside' : 'lowside');   // on its side; thrown over the other side = highside
      if (this.vf > -50 && this.speed > 6 && !k.airR && Math.abs(Math.atan2(-k.vyR, k.vxR)) > 1.15) return this.crash('lowside');   // travelling sideways: the rider is off
      if (Math.abs(this.lean) > 0.3) this._leanPrev = this.lean;
      if (this._barriers()) return;
      this.y = this._roadY(this.x, this.z);
      this._progress();
    }
    /* the lean angle at which the line from the tyres' contact to the centre of mass stands at the angle c */
    _rollFor(c) {
      const k = this.k, rho = (this.pb.crownF + this.pb.crownR) / 2, h = k.cg[1] - rho, dz = k.cg[2];
      let phi = c;
      for (let i = 0; i < 3; i++) { const sn = PM.sin(phi), cs = PM.cos(phi); phi += c - PM.atan2(h * sn + dz * cs, h * cs + rho - dz * sn); }
      return clamp(phi, -1.2, 1.2);
    }
    /* Electronics and the rider's instinct: what reaches the engine and the brakes. The assist level decides which of them work.
       They act on real signals now (wheel slip, wheel load, pitch). This block becomes js/phys/ecu.js and part of the riding profile in phase 5. */
    _helps(inp, dt, back, fwd) {
      const as = this.assist, k = this.k, d = this.drive, pb = this.pb, bi = this.spec.backIn || BACKIN, m = k.mass;
      let thr = this.throttle, brk = this.brake, rb = this.rearBrake;
      const pitch = this.pitch, pv = this.pitchVel, q = -pitch, keys = !inp.analog, steerA = Math.abs(this.steer);
      // where the centre of mass sits over the two contact points: that decides when a wheel comes up
      const fx = Math.cos(this.yaw), fz = Math.sin(this.yaw);
      const bR = (k.pos[0] - k.pR[0]) * fx + (k.pos[2] - k.pR[2]) * fz, hR = Math.max(0.25, k.pos[1] - k.pR[1]);
      const bF = (k.pF[0] - k.pos[0]) * fx + (k.pF[2] - k.pos[2]) * fz, hF = Math.max(0.25, k.pos[1] - k.pF[1]);
      const aDrag = k.dragK * k.dragMul * this.speed * this.speed;
      let tauHold = 0;

      // ---- throttle hand: the front wheel comes up only as far as the rider's weight asks for.
      //      Wheelie control does it for the assists; on keys the rider does it himself (the keys are on/off, his wrist is not).
      if (as.wcBase != null || keys) {
        // Running straight for a moment, the front may skim the road (a small power wheelie); weight back asks for a real one.
        // As soon as he steers or the bike is leaned, some weight stays on the front tyre - it has to steer.
        this._straightT = steerA < 0.05 && Math.abs(this.lean) < 0.08 ? this._straightT + dt : 0;
        const calm = smoothstep(0.5, 0.9, this._straightT), wantUp = smoothstep(0.2, 0.9, back);
        const tp = (as.wcBase != null ? lerp(as.wcBase, as.wcBack, wantUp) : lerp(0.05 * calm, 0.6, wantUp)) * (1 - smoothstep(0.15, 0.8, fwd));
        const keep = 0.14 * (1 - Math.max(calm, wantUp));          // share of the front's load he does not give away
        // drive the bike can take before the front lifts, plus what steers the wheelie to its height
        // (about the rear tyre's contact: the weight holds the front down, the drive and the air on the rider lift it; bR and hR are
        //  measured level and plumb, so on a hill the weight's arm is already right and only the tyre's share of the climb is added)
        let aLim = (G * bR * (1 - keep) - aDrag * pb.cpH) / Math.max(0.25, hR - bR * this.slope) + aDrag + G * this.slope + 56 * (tp - pitch) - 17 * pv;
        const spinUp = 1 + d.iWheel / (m * pb.Rr * pb.Rr);         // part of the drive only spins up wheel and crank
        const aFull = d.torque(d.n, 1, 1) * d.ratio[d.gear] / pb.Rr / m, aEb = d.torque(d.n, 0, k.slipper) * d.ratio[d.gear] / pb.Rr / m;
        // arcade help: lying on the tank he holds the front down harder than his weight alone could (frontHold, js/data/riders.js) -
        // used only as far as the throttle asks for it
        const hold = this.profile.frontHold * smoothstep(0.2, 0.9, fwd) * (1 - wantUp);
        tauHold = clamp(((aEb + thr * (aFull - aEb)) / spinUp - aLim) * m * hR, 0, hold);
        aLim = (aLim + tauHold / (m * hR)) * spinUp;
        if (aFull > aEb + 0.1) thr = Math.min(thr, clamp((aLim - aEb) / (aFull - aEb), 0, 1));
      }
      // traction control: keeps the rear tyre's slip just short of its peak
      if (as.tc > 0) thr *= clamp(1 - (k.kR - 0.11 * as.tc) * 14, 0.08, 1) * clamp(1 - (k.useR - 0.95 * as.tc) * 4, 0.1, 1);
      // slide control: past the assist's angle the power is taken away
      const sa = Math.abs(this.slipAngle), catchSa = as.stop < 0 && keys ? 0.46 : as.catchSa;
      if (sa > catchSa) thr *= Math.max(0.15, 1 - (sa - catchSa) * 6);

      // ---- brake hand: the rear wheel comes up only as far as asked for. ABS does it for the assists; on keys the rider eases the lever.
      //      Weight back keeps the rear on the road (so it can slide), neutral lets it go light, weight forward lets it come up.
      if (as.abs || keys) {
        const qT = as.abs ? as.stop * bi.stoppie * (1 - smoothstep(0.1, 0.35, Math.abs(this.lean)))
          : lerp(lerp(0.05, -0.04, smoothstep(0.2, 0.8, back)), 0.5 * (1 - smoothstep(0.1, 0.35, Math.abs(this.lean))), smoothstep(0.3, 0.8, fwd)) * bi.stoppie;   // no stoppie leaned over
        // No harder than the load on the front tyre carries right now, less what the corner already takes of it
        // (the lever comes in as the fork loads up, and goes out as the bike is leaned over) ...
        const capF = this.spec.mu * k.muScale * k.gF.grip * k.nF, lat = Math.min(0.98, Math.abs(k.fyF) / Math.max(capF, 1)), sq = k.tyF.square || 0;
        const room = lerp(Math.sqrt(1 - lat * lat), Math.sqrt(Math.sqrt(1 - lat * lat * lat * lat)), sq);
        brk = Math.min(brk, this.profile.brakeShare * capF * room / (m * pb.brakeF));
        // ... and should the wheel lock or the tyre let go all the same, he eases off
        this._brkLim = clamp(this._brkLim + (k.kF < -0.16 || k.useF > 1.1 ? -5 : 3) * dt, 0.15, 1);
        brk = Math.min(brk, this._brkLim);
        // Braking the tyres can do before the rear lifts (about the front tyre's contact; the air and the hill brake as well, without tipping the bike as much)
        let aLim = (G * bF + aDrag * pb.cpH) / Math.max(0.25, hF + bF * this.slope) - aDrag - G * this.slope;
        const aRear = Math.max(0, -k.fxR) / m;                                        // what the rear tyre already does
        // He feels how light the rear is: the load still on the rear tyre says how much harder he could brake, and corrects the
        // estimate above for what it does not know (a crest, the wheels' own inertia, the suspension moving).
        if (!k.airR && this.brake > 0.05 && this.vf > 5) {
          const real = -(k.fxF + k.fxR) / m + (k.nR * pb.wb - this._tauB) / (m * hF);
          this._biasB = clamp(this._biasB + (real - aLim - this._biasB) * Math.min(1, dt * 12), -5, 5);
        } else if (this.brake <= 0.05) this._biasB = 0;
        aLim += this._biasB + 56 * (qT - q) + 17 * pv;
        // arcade help: sitting back he holds the rear down harder than his weight alone could (rearHold, js/data/riders.js) -
        // used only as far as the lever asks for it. The rear tyre keeps some load: it brakes, and it can slide.
        const hold = this.profile.rearHold * smoothstep(0.2, 0.9, back);
        const tauB = clamp((brk * pb.brakeF + aRear - aLim) * m * hF, 0, hold);
        aLim += tauB / (m * hF); tauHold -= tauB; this._tauB = tauB;
        brk = Math.min(brk, clamp((aLim - aRear) / pb.brakeF, 0, 1));
      }
      if (as.rearAbs && k.kR < -0.2) rb *= 0.3;
      k.throttle = thr; k.brakeF = brk; k.brakeR = rb; k.tauPitch = -tauHold;
    }
    /* walls and the ends of an open road, as in the old physics; returns true if the bike went down */
    _barriers() {
      const t = this.track, k = this.k, f = this.fx;
      const side = this.d < 0 ? 0 : 1, sg = side ? 1 : -1, lim = t.bar[side][this.idx] - 0.6;
      if (Math.abs(this.d) > lim) {
        const nx = t.nx[this.idx] * sg, nz = t.nz[this.idx] * sg, pen = Math.abs(this.d) - lim;
        k.pos[0] -= nx * pen; k.pos[2] -= nz * pen; this.x -= nx * pen; this.z -= nz * pen;
        const vn = k.vel[0] * nx + k.vel[2] * nz;
        if (vn > 0) {
          const soft = t.barType[side][this.idx] === 1 ? 1.25 : 1;
          if (vn > 5.2 * soft) { f.wallHit = clamp(vn / 12, 0.3, 1); this.vx = (k.vel[0] - nx * vn * 1.3) * 0.55; this.vz = (k.vel[2] - nz * vn * 1.3) * 0.55; this.crash('wall'); return true; }
          const loss = 1 - clamp(vn / 9, 0.02, 0.4);
          k.vel[0] = (k.vel[0] - nx * vn * 1.25) * loss; k.vel[2] = (k.vel[2] - nz * vn * 1.25) * loss;
          f.wallHit = clamp(vn / 12, 0.05, 1); f.scrape = 1;
        }
      }
      if (t.open) {
        const a = t.along(this.idx, this.x, this.z);
        for (const [i, s] of [[t.n - 1, 1], [0, -1]]) {
          if (this.idx !== i || a * s <= 0) continue;
          k.pos[0] -= t.tx[i] * a; k.pos[2] -= t.tz[i] * a; this.x -= t.tx[i] * a; this.z -= t.tz[i] * a;
          const vt = k.vel[0] * t.tx[i] + k.vel[2] * t.tz[i];
          if (vt * s > 0) { k.vel[0] -= t.tx[i] * vt * 1.4; k.vel[2] -= t.tz[i] * vt * 1.4; f.wallHit = Math.min(1, Math.abs(vt) / 12); }
        }
      }
      return false;
    }
  }
  Bike2.substeps = 8;                  // substeps per 120 Hz step: 960 Hz
  AX.Bike2 = Bike2;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
