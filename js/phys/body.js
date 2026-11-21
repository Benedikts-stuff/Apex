/* APEX physics — the bike itself ("Kern").
   One rigid body (frame, engine, rider) with full roll, yaw and pitch, plus:
     · the steering (fork, bars, front wheel) turning about the steering axis        delta, deltaV
     · the fork sliding along that axis and the swingarm turning about its pivot     both follow the road, their springs carry the bike
     · both wheels spinning, the crank geared to the rear one                        wF, wR
     · a tyre force per wheel (js/phys/tyre.js) that builds up only as the wheel rolls
   Frames: world x east, y up, z south (as the game). Bike frame: origin mid-wheelbase on the road, x forward, y up, z right.
   Lean to the right, steering to the right and nose-up pitch are positive, as in the old physics.
   Nothing in here knows about keys, assists or the track: the facade (js/phys/bike.js) and the rider (js/phys/rider.js) feed it. */
(function (root) {
  'use strict';
  const AX = root.AX, V = AX.V, PM = AX.PM;
  const G = AX.G, DEG = Math.PI / 180;
  const V0 = 2.0;            // below this speed [m/s] slip is measured against V0, so nothing divides by zero at a standstill
  const SLIP_DIRECT = 0.25;  // share of the slip that acts at once; the rest only builds up as the tyre rolls (also damps the wheel's spin)
  const TOPOUT = 0.012;      // give of the top-out stops at full extension [m]
  const K_TOP = 2.5e5;       // and their stiffness [N/m]
  const K_STOP = 4.0e5, C_STOP = 3000;   // bump stops [N/m, N s/m]

  const v3 = () => [0, 0, 0];

  class Kern {
    constructor(spec, pb, tyres) {
      this.spec = spec; this.pb = pb;
      this.tyF = tyres[pb.tyreF]; this.tyR = tyres[pb.tyreR];
      this.mass = pb.massBike + AX.PHYS.RIDER_MASS;
      this.I = pb.inertia.slice();
      // geometry in the bike frame
      const r = pb.rake * DEG;
      this.u = [-Math.sin(r), Math.cos(r), 0];                    // steering axis, pointing up and back
      this.cosRake = Math.cos(r);
      this.head = [pb.head[0], pb.head[1], 0];
      this.cf0 = [pb.wb / 2, pb.Rf, 0];                           // front axle in the model's pose
      this.cr0 = [-pb.wb / 2, pb.Rr, 0];
      this.piv = [pb.piv[0], pb.piv[1], 0];
      const ax = this.cr0[0] - this.piv[0], ay = this.cr0[1] - this.piv[1];
      this.armL = Math.sqrt(ax * ax + ay * ay);
      this.th0 = Math.atan2(-ay, -ax);                            // swingarm angle below level in the model's pose
      this.thMax = Math.asin(Math.sin(this.th0) + (pb.shock.sag + TOPOUT) / this.armL);              // fully extended
      this.thMin = Math.asin(Math.sin(this.th0) - (pb.shock.travel - pb.shock.sag + 0.02) / this.armL);  // on the bump stop
      this.cgBase = [pb.cg[0], pb.cg[1], 0];
      this.cg = this.cgBase.slice();
      // spring forces that hold the model's pose at rest
      const b = pb.cg[0] + pb.wb / 2;                             // centre of mass ahead of the rear contact
      const nF = this.mass * G * b / pb.wb, nR = this.mass * G - nF;
      this.forkF0 = nF * this.cosRake; this.shockF0 = nR;
      this.nStatF = nF; this.nStatR = nR;
      // state
      this.pos = v3(); this.vel = v3(); this.q = [1, 0, 0, 0]; this.w = v3();
      this.R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      this.delta = 0; this.deltaV = 0; this.wF = 0; this.wR = 0;
      this.xf = 0; this.xfV = 0; this.th = this.th0; this.zr = 0; this.zrV = 0;
      this.kF = 0; this.aF = 0; this.kR = 0; this.aR = 0;        // slip the tyres have built up (longitudinal, tan of slip angle)
      this.fxF = 0; this.fyF = 0; this.nF = nF; this.fxR = 0; this.fyR = 0; this.nR = nR;
      this.useF = 0; this.useR = 0; this.slideF = 0; this.slideR = 0;
      this.gapF = 0; this.gapR = 0; this.airF = false; this.airR = false;
      // inputs, set by the facade / rider
      this.throttle = 0; this.brakeF = 0; this.brakeR = 0; this.slipper = 1; this.muScale = 1; this.dragK = 0; this.dragMul = 1; this.rollRes = 0.25;
      this.tauSteer = 0; this.tauRoll = 0; this.tauYaw = 0; this.tauPitch = 0; this.pushK = 0; this.rollAcc = 0; this.w0Prev = 0; this.tauYawW = 0;
      this.gF = { p: v3(), n: [0, 1, 0], grip: 1 }; this.gR = { p: v3(), n: [0, 1, 0], grip: 1 };
      this.drive = null; this.rider = null;
      // outputs refreshed every substep
      this.lean = 0; this.leanV = 0; this.pitchA = 0; this.yawA = 0; this.vLong = 0; this.vLat = 0; this.betaF = 0;
      this.pF = v3(); this.pR = v3();
      // scratch
      this._a = v3(); this._b = v3(); this._c = v3(); this._d = v3(); this._e = v3(); this._f = v3(); this._g = v3(); this._h = v3();
      this._F = v3(); this._T = v3(); this._wW = v3(); this._ex = v3(); this._ey = v3(); this._ez = v3(); this._uW = v3(); this._axF = v3(); this._hdW = v3();
      this._tf = { fx: 0, fy: 0, use: 0, mu: 0 }; this._z = [0, 0, 1];
      this.sinTh0 = Math.sin(this.th0); this.fxBal = 0; this.vxR = 0; this.vyR = 0; this.vxF = 0; this.vyF = 0; this.aLongNow = 0;
    }

    /* put the bike on the road at (x, z), facing yaw (game angle), rolling at v; y is the road height there */
    place(x, y, z, yaw, v, pitch) {
      const h = -yaw / 2, p2 = (pitch || 0) / 2, cy = Math.cos(h), sy = Math.sin(h), cz = Math.cos(p2), sz = Math.sin(p2);
      this.q[0] = cy * cz; this.q[1] = sy * sz; this.q[2] = sy * cz; this.q[3] = cy * sz;        // heading, then nose up by the road's slope
      V.quatToMat(this.R, this.q);
      V.copy(this.cg, this.cgBase);
      V.rot(this._a, this.R, this.cg); this.pos[0] = x + this._a[0]; this.pos[1] = y + this._a[1]; this.pos[2] = z + this._a[2];
      V.set(this.vel, this.R[0] * v, this.R[3] * v, this.R[6] * v); V.set(this.w, 0, 0, 0);
      this.delta = 0; this.deltaV = 0; this.wF = v / this.pb.Rf; this.wR = v / this.pb.Rr;
      this.xf = 0; this.xfV = 0; this.th = this.th0; this.zr = 0; this.zrV = 0;
      this.kF = this.aF = this.kR = this.aR = 0; this.fxF = this.fyF = this.fxR = this.fyR = 0; this.nF = this.nStatF; this.nR = this.nStatR;
      this.useF = this.useR = this.slideF = this.slideR = 0; this.airF = this.airR = false; this.gapF = this.gapR = 0; this.fxBal = 0;
      this.tauSteer = this.tauRoll = this.tauYaw = this.tauPitch = 0; this.pushK = 0; this.rollAcc = 0; this.w0Prev = 0; this.tauYawW = 0;
      this._attitude();
    }
    /* world position of the bike frame's origin (the point on the road between the wheels, in the model's pose) */
    origin(o) { V.rot(this._a, this.R, this.cg); return V.sub(o, this.pos, this._a); }
    /* move the centre of mass inside the bike (the rider shifts): the bike moves the other way, the whole keeps its place */
    setCg(x, y, z) { this.cg[0] = x; this.cg[1] = y; this.cg[2] = z; }

    _attitude() {
      const R = this.R, ex = this._ex, ey = this._ey, ez = this._ez;
      V.set(ex, R[0], R[3], R[6]); V.set(ey, R[1], R[4], R[7]); V.set(ez, R[2], R[5], R[8]);
      // level vector pointing right of the heading: forward x up
      let hx = -ex[2], hz = ex[0]; const hl = Math.sqrt(hx * hx + hz * hz) || 1; hx /= hl; hz /= hl;
      this.lean = PM.atan2(ey[0] * hx + ey[2] * hz, ey[1]);
      this.yawA = PM.atan2(ex[2], ex[0]);
      this.pitchA = PM.asin(ex[1]);
      this.leanV = this.w[0];
      this.vLong = (this.vel[0] * hz - this.vel[2] * hx);         // along the level heading (hz, 0, -hx)
      this.vLat = this.vel[0] * hx + this.vel[2] * hz;            // to the right
    }

    substep(dt) {
      const pb = this.pb, R = this.R, pos = this.pos, vel = this.vel, w = this.w, m = this.mass;
      const a = this._a, b = this._b, c = this._c, d = this._d, e = this._e, f = this._f, g = this._g, h = this._h;
      const F = this._F, T = this._T, wW = this._wW, ex = this._ex, ey = this._ey, ez = this._ez, uW = this._uW, axF = this._axF, hdW = this._hdW, tf = this._tf;
      V.quatToMat(R, this.q); this._attitude();
      V.rot(wW, R, w);
      V.set(F, 0, -m * G, 0); V.set(T, 0, 0, 0);
      const drive = this.drive;
      drive.update(this.wR, this.throttle, this.slipper, pb.wheelI[1]);

      /* ------------------------------------------------ front wheel */
      const sd = PM.sin(-this.delta), cd = PM.cos(-this.delta);       // steering right = turning about u the negative way
      V.rot(uW, R, this.u);
      V.turn(a, this._z, this.u, sd, cd); V.rot(axF, R, a);         // axle direction, world
      V.sub(a, this.cf0, this.head); V.turn(a, a, this.u, sd, cd);  // head -> axle, steered
      V.add(b, this.head, a); V.sub(b, b, this.cg); V.rot(c, R, b); V.add(c, c, pos);       // c: axle centre at fork travel 0 (world)
      V.sub(a, this.head, this.cg); V.rot(hdW, R, a); V.add(hdW, hdW, pos);
      let nrm = this.gF.n, dn = V.dot(nrm, axF);
      V.addS(d, nrm, axF, -dn); V.scale(d, d, -1); V.norm(d, d);     // in the wheel's plane, pointing at the road
      V.addS(e, c, d, pb.Rf - pb.crownF);                           // e: lowest point of the tyre's crown circle
      V.sub(a, e, this.gF.p);
      const unTrue = V.dot(uW, nrm), gap0F = V.dot(a, nrm) - pb.crownF, unF = Math.max(0.3, unTrue);
      V.sub(a, e, pos); V.cross(b, wW, a); V.add(b, b, vel);        // b: velocity of that point, carried by the frame
      let x = -gap0F / unF, xV = -V.dot(b, nrm) / unF;
      const fk = pb.fork, xMin = -fk.sag, xMax = fk.travel - fk.sag;
      let forkF = 0;
      const gapExt = gap0F + (xMin - TOPOUT) * unTrue;            // tyre above the road with the fork fully out
      this.airF = gapExt > 0;
      if (this.airF) { this.gapF = gapExt; x = xMin - TOPOUT; xV = 0; this.nF = 0; this.fxF = this.fyF = 0; }
      else {
        this.gapF = 0;
        const xs = x > xMax ? xMax : x;
        forkF = this.forkF0 + fk.k * xs + (xs > 0 ? fk.kProg * xs * xs : 0) + (xV > 0 ? fk.cComp : fk.cReb) * xV;
        if (x < xMin) forkF += K_TOP * (x - xMin);                  // top-out stop: it holds the wheel back, the load fades out
        if (x > xMax) forkF += K_STOP * (x - xMax) + C_STOP * Math.max(0, xV);
      }
      this.xf = x; this.xfV = xV;
      V.addS(e, e, uW, x);                                          // crown point with the fork where it is
      V.addS(this.pF, e, nrm, -pb.crownF);                          // contact point
      // road frame of the wheel: t along its heading, s to its right
      V.cross(g, nrm, axF); V.norm(g, g); V.cross(h, g, nrm);
      let fxF = 0, fyF = 0, wFdot = 0;
      const RrollF = pb.Rf - pb.crownF + pb.crownF * Math.sqrt(Math.max(0, 1 - dn * dn));
      // velocity of the contact point: frame + the steering turning about its axis
      V.sub(a, this.pF, pos); V.cross(b, wW, a); V.add(b, b, vel);
      {
        // direction the front contact travels in, measured from the frame's heading (what the rider steers against)
        V.addS(c, ex, nrm, -V.dot(ex, nrm)); V.norm(c, c); V.cross(d, c, nrm);
        this.betaF = PM.atan2(V.dot(b, d), Math.max(V.dot(b, c), V0));
      }
      V.sub(c, this.pF, hdW); V.cross(d, uW, c); V.addS(b, b, d, -this.deltaV);
      const vxF = V.dot(b, g), vyF = V.dot(b, h); this.vxF = vxF; this.vyF = vyF;
      if (!this.airF) {
        // the fork carries what pushes along its axis: load, brake force and - leaned over - part of the side force
        // (side force that grows with the load is solved together with it; one pushing the other way is taken as it is, or the two would chase each other)
        const hu = V.dot(h, uW), cyF = this.nF > 50 ? this.fyF / this.nF : 0, together = cyF * hu > 0;
        this.nF = Math.max(0, (forkF - this.fxF * V.dot(g, uW) - (together ? 0 : this.fyF * hu)) / (together ? unF + cyF * hu : unF));
        if (this.nF > 4 * this.nStatF + (x > xMax ? 1e5 : 0)) this.nF = 4 * this.nStatF;
        const vref = Math.max(Math.abs(vxF), V0), kap = (this.wF * RrollF - vxF) / vref, tanA = -vyF / vref;
        const rate = Math.min(1, (Math.max(Math.abs(vxF), Math.abs(this.wF * RrollF)) + 2) / this.tyF.sigma * dt);   // the tyre builds force as it rolls - or spins
        this.kF += (kap - this.kF) * rate; this.aF += (tanA - this.aF) * rate;
        AX.Tyre.force(this.tyF, this.spec.mu * this.muScale, this.nF, this.kF + SLIP_DIRECT * (kap - this.kF), this.aF + SLIP_DIRECT * (tanA - this.aF), PM.asin(-dn), this.gF.grip, tf);
        fxF = tf.fx; fyF = tf.fy; this.useF = tf.use;
        this.slideF = Math.abs(fxF * (this.wF * RrollF - vxF)) + Math.abs(fyF * vyF);          // power turned into heat and rubber [W]
        // wheel spin: road force and brake
        const dfdw = this.tyF.ck * this.nF * SLIP_DIRECT * RrollF / vref;
        const w0 = this.wF; this.wF += dt * (-fxF * RrollF) / (pb.wheelI[0] + dt * RrollF * dfdw);
        const tb = this.brakeF * m * pb.brakeF * pb.Rf * dt / pb.wheelI[0];
        if (Math.abs(this.wF) <= tb) this.wF = 0; else this.wF -= Math.sign(this.wF) * tb;
        wFdot = (this.wF - w0) / dt;
      } else {
        const w0 = this.wF, tb = this.brakeF * m * pb.brakeF * pb.Rf * dt / pb.wheelI[0];
        if (Math.abs(this.wF) <= tb) this.wF = 0; else this.wF -= Math.sign(this.wF) * tb;
        wFdot = (this.wF - w0) / dt; this.useF = 0; this.slideF = 0;
      }
      this.fxF = fxF; this.fyF = fyF;
      // force on the bike at the front contact; its moment about the steering axis turns the bars
      V.scale(c, nrm, this.nF); V.addS(c, c, g, fxF); V.addS(c, c, h, fyF);
      V.add(F, F, c); V.cross(d, a, c); V.add(T, T, d);
      V.sub(d, this.pF, hdW); V.cross(d, d, c);
      const mU = V.dot(d, uW);
      // gyro of the front wheel: spin vector points left when rolling forward
      V.scale(c, axF, -pb.wheelI[0] * this.wF);                     // angular momentum of the spin
      V.addS(d, wW, uW, -this.deltaV); V.cross(d, d, c);            // (rate of the front assembly) x L
      const gU = V.dot(d, uW);
      V.sub(T, T, d); V.addS(T, T, uW, gU);                         // the frame feels it, except the part the steering takes up
      V.addS(T, T, axF, pb.wheelI[0] * wFdot);                      // speeding the wheel up or braking it tips the bike

      /* ------------------------------------------------ rear wheel */
      nrm = this.gR.n; dn = V.dot(nrm, ez);
      V.addS(d, nrm, ez, -dn); V.scale(d, d, -1); V.norm(d, d);
      let th = this.th, gapR = 0, dgap = -1;
      for (let it = 0; it < 2; it++) {
        const ct = PM.cos(th), st = PM.sin(th);
        V.set(a, this.piv[0] - this.armL * ct - this.cg[0], this.piv[1] - this.armL * st - this.cg[1], -this.cg[2]);
        V.rot(c, R, a); V.add(c, c, pos); V.addS(e, c, d, pb.Rr - pb.crownR);
        V.sub(b, e, this.gR.p); gapR = V.dot(b, nrm) - pb.crownR;
        V.set(a, this.armL * st, -this.armL * ct, 0); V.rot(b, R, a); dgap = V.dot(b, nrm); if (dgap > -0.05) dgap = -0.05;
        th -= gapR / dgap;
        if (th > this.thMax) { th = this.thMax; } else if (th < this.thMin - 0.2) th = this.thMin - 0.2;
      }
      // final geometry at th
      const ct = PM.cos(th), st = PM.sin(th), sh = pb.shock;
      const crx = this.piv[0] - this.armL * ct, cry = this.piv[1] - this.armL * st;
      V.set(a, crx - this.cg[0], cry - this.cg[1], -this.cg[2]); V.rot(c, R, a); V.add(c, c, pos); V.addS(e, c, d, pb.Rr - pb.crownR);
      V.sub(b, e, this.gR.p); gapR = V.dot(b, nrm) - pb.crownR;
      this.airR = th >= this.thMax - 1e-9 && gapR > 1e-5;
      let z = this.armL * (this.sinTh0 - st), zV = 0, shockF = 0;
      V.addS(this.pR, e, nrm, -pb.crownR);
      V.sub(a, this.pR, pos); V.cross(b, wW, a); V.add(b, b, vel);  // b: velocity of the rear contact point (a: lever arm from the centre of mass)
      const zMin = -sh.sag, zMax = sh.travel - sh.sag;
      if (this.airR) { this.gapR = gapR; this.nR = 0; this.fxR = this.fyR = 0; }
      else {
        this.gapR = 0;
        zV = -this.armL * ct * (-V.dot(b, nrm) / dgap);
        const zs = z > zMax ? zMax : z;
        shockF = this.shockF0 + sh.k * zs + (zV > 0 ? sh.cComp : sh.cReb) * zV;
        if (z < zMin) shockF += K_TOP * (z - zMin);
        if (z > zMax) shockF += K_STOP * (z - zMax) + C_STOP * Math.max(0, zV);
      }
      this.th = th; this.zr = z; this.zrV = zV;
      V.cross(g, nrm, ez); V.norm(g, g); V.cross(h, g, nrm);
      const RrollR = pb.Rr - pb.crownR + pb.crownR * Math.sqrt(Math.max(0, 1 - dn * dn));
      const vxR = V.dot(b, g), vyR = V.dot(b, h); this.vxR = vxR; this.vyR = vyR;
      let fxR = 0, fyR = 0, wRdot = 0;
      const tDrive = drive.tWheel, iR = drive.iWheel;
      if (!this.airR) {
        // the swingarm (with wheel and chain) is in balance about its pivot: that sets the load for a given shock force.
        // Drive pushes through the swingarm and pulls on the chain - how much the rear squats or rises under power follows from these points.
        V.rotT(c, R, nrm); V.rotT(d, R, g); V.rotT(e, R, h);        // road normal, heading, right - in the bike frame
        V.sub(f, this.pR, pos); V.rotT(f, R, f); V.add(f, f, this.cg);   // contact point in the bike frame
        const rcx = f[0] - this.piv[0], rcy = f[1] - this.piv[1];
        const mN = rcx * c[1] - rcy * c[0], mT = rcx * d[1] - rcy * d[0], mS = rcx * e[1] - rcy * e[0];
        const mShock = (crx - this.piv[0]) * (-shockF);
        const up = tDrive >= 0 ? 1 : -1, r1 = pb.chainR[0], r2 = pb.chainR[1];
        const cax = crx, cay = cry + up * r2, cbx = pb.spr[0], cby = pb.spr[1] + up * r1;
        let cdx = cbx - cax, cdy = cby - cay; const cl = Math.sqrt(cdx * cdx + cdy * cdy) || 1; cdx /= cl; cdy /= cl;
        const tc = Math.abs(tDrive) / r2;
        const mChain = (cax - this.piv[0]) * tc * cdy - (cay - this.piv[1]) * tc * cdx;
        // drive counts only as far as the engine supplies it (a spinning wheel catching grip does not lift the bike), and softly
        const fxT = this.fxR > 0 ? Math.min(this.fxR, Math.max(0, tDrive) / RrollR) : this.fxR;
        this.fxBal += (fxT - this.fxBal) * Math.min(1, dt / 0.02);
        const cyR = this.nR > 50 ? this.fyR / this.nR : 0, together = cyR * mS < 0;      // mN is negative: a side force that adds to it is solved together with the load
        let den = together ? mN + cyR * mS : mN; if (den > -0.05) den = -0.05;
        this.nR = Math.max(0, -(mShock + mChain + this.fxBal * mT + (together ? 0 : this.fyR * mS)) / den);
        if (this.nR > 4 * this.nStatR + (z > zMax ? 1e5 : 0)) this.nR = 4 * this.nStatR;
        const vref = Math.max(Math.abs(vxR), V0), kap = (this.wR * RrollR - vxR) / vref, tanA = -vyR / vref;
        const rate = Math.min(1, (Math.max(Math.abs(vxR), Math.abs(this.wR * RrollR)) + 2) / this.tyR.sigma * dt);
        this.kR += (kap - this.kR) * rate; this.aR += (tanA - this.aR) * rate;
        AX.Tyre.force(this.tyR, this.spec.mu * this.muScale, this.nR, this.kR + SLIP_DIRECT * (kap - this.kR), this.aR + SLIP_DIRECT * (tanA - this.aR), PM.asin(-dn), this.gR.grip, tf);
        fxR = tf.fx; fyR = tf.fy; this.useR = tf.use;
        this.slideR = Math.abs(fxR * (this.wR * RrollR - vxR)) + Math.abs(fyR * vyR);
        const dfdw = this.tyR.ck * this.nR * SLIP_DIRECT * RrollR / vref;
        const w0 = this.wR; this.wR += dt * (tDrive - fxR * RrollR) / (iR + dt * RrollR * dfdw);
        const tb = this.brakeR * m * pb.brakeR * pb.Rr * dt / iR;
        if (Math.abs(this.wR) <= tb) this.wR = 0; else this.wR -= Math.sign(this.wR) * tb;
        wRdot = (this.wR - w0) / dt;
      } else {
        const w0 = this.wR; this.wR += dt * tDrive / iR;
        const tb = this.brakeR * m * pb.brakeR * pb.Rr * dt / iR;
        if (Math.abs(this.wR) <= tb) this.wR = 0; else this.wR -= Math.sign(this.wR) * tb;
        wRdot = (this.wR - w0) / dt; this.useR = 0; this.slideR = 0;
      }
      this.fxR = fxR; this.fyR = fyR;
      V.scale(c, nrm, this.nR); V.addS(c, c, g, fxR); V.addS(c, c, h, fyR);
      V.add(F, F, c); V.cross(d, a, c); V.add(T, T, d);
      // gyro of the rear wheel and the crank, and their spin-up
      const lSpin = -pb.wheelI[1] * this.wR - pb.crankDir * drive.crankI * this.wR * drive.crankRatio;
      V.scale(c, ez, lSpin); V.cross(d, wW, c); V.sub(T, T, d);
      V.addS(T, T, ez, pb.wheelI[1] * wRdot + pb.crankDir * drive.crankI * drive.crankRatio * wRdot);

      /* ------------------------------------------------ air */
      const sp = Math.sqrt(vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2]);
      if (sp > 0.01) {
        V.scale(c, vel, -this.dragK * this.dragMul * sp * m);       // dragK is an acceleration per (m/s)^2, as in the old physics
        V.set(a, 0.05 - this.cg[0], pb.cpH - this.cg[1], -this.cg[2]); V.rot(a, R, a);
        V.add(F, F, c); V.cross(d, a, c); V.add(T, T, d);
        if (sp > 0.3 && !(this.airF && this.airR)) V.addS(F, F, vel, -this.rollRes * m / sp);
      }

      /* ------------------------------------------------ rider: steering torque and what he does with his body */
      if (this.rider) this.rider.control(this, dt);
      // steering
      const lock = pb.steerLock * DEG;
      let dd = (-mU + gU + this.tauSteer - pb.steerDamp * this.deltaV) / pb.steerI;
      if (this.delta > lock) dd -= (3000 * (this.delta - lock) + 60 * Math.max(0, this.deltaV)) / pb.steerI;
      else if (this.delta < -lock) dd -= (3000 * (this.delta + lock) + 60 * Math.min(0, this.deltaV)) / pb.steerI;
      this.deltaV += dd * dt; this.delta += this.deltaV * dt;

      /* ------------------------------------------------ move the body */
      // The rider's help with tipping the bike (js/phys/rider.js) throws it over far quicker than a real bike rolls. The centre of mass
      // then rises and falls on its arc about the tyres so hard that they would be crushed at the start and leave the road over the top.
      // pushK (0..1) takes exactly that off the tyres: the vertical force the rolling itself asks for, from the roll the bike really makes -
      // so it is never free grip when the bike does not follow.
      if (this.pushK > 0 && !(this.airF && this.airR)) {
        this.rollAcc += ((w[0] - this.w0Prev) / dt - this.rollAcc) * Math.min(1, dt * 400);
        const lim = 1.5 * m * AX.G, pv = this.pushK * m * this.cg[1] * (this.rollAcc * ez[1] - w[0] * w[0] * ey[1]);
        F[1] += pv > lim ? lim : pv < -lim ? -lim : pv;
      } else this.rollAcc = 0;
      this.w0Prev = w[0];
      T[1] += this.tauYawW;                                         // ... and with keeping its heading calm
      V.addS(vel, vel, F, dt / m); V.addS(pos, pos, vel, dt);
      V.rotT(a, R, T);
      a[0] += this.tauRoll; a[1] += this.tauYaw; a[2] += this.tauPitch;
      const I = this.I;
      w[0] += dt * (a[0] - (I[2] - I[1]) * w[1] * w[2]) / I[0];
      w[1] += dt * (a[1] - (I[0] - I[2]) * w[2] * w[0]) / I[1];
      w[2] += dt * (a[2] - (I[1] - I[0]) * w[0] * w[1]) / I[2];
      const q = this.q, hx = 0.5 * dt * w[0], hy = 0.5 * dt * w[1], hz = 0.5 * dt * w[2];
      const q0 = q[0] - q[1] * hx - q[2] * hy - q[3] * hz, q1 = q[1] + q[0] * hx + q[2] * hz - q[3] * hy, q2 = q[2] + q[0] * hy - q[1] * hz + q[3] * hx, q3 = q[3] + q[0] * hz + q[1] * hy - q[2] * hx;
      const ql = Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3);
      q[0] = q0 / ql; q[1] = q1 / ql; q[2] = q2 / ql; q[3] = q3 / ql;
      { let lx = ex[0], lz = ex[2]; const ll = Math.sqrt(lx * lx + lz * lz) || 1; lx /= ll; lz /= ll; this.aLongNow = (F[0] * lx + F[2] * lz) / m; }   // acceleration along the level heading
    }
  }
  AX.Kern = Kern;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
