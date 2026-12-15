/**
 * @fileoverview APEX sound: engines synthesised sample by sample in an
 * AudioWorklet, with tyres, kerbs, wind, gravel and crashes layered on top.
 *
 * Every cylinder fires its own exhaust pulse (with slight cycle-to-cycle
 * variation), the pulses ring through a pipe resonator, intake roar rides on
 * the throttle, overrun misfires and pops, and the rev limiter /
 * quick-shifter really cut ignition. Engine voices: Voice (the original,
 * crank-angle pulses), Thumper (single cylinder), Multi (two to four
 * cylinders on the Thumper model), TwoStroke and Boxer; core.js picks one
 * per bike (engine.kind).
 */
(function(root) {
'use strict';
const AX = root.AX;
const {clamp, damp} = AX;

/**
 * Builds the engine voice classes and returns EngineSynth, the mixer that
 * runs them. This function is stringified into the worklet, so it must
 * stay self-contained.
 * @return {function(new:!Object, number, number=)} The EngineSynth class.
 */
function makeEngineSynthClass() {
  // Traction control leaves out, at random, the share of sparks it is
  // given (game.js: what it cuts past a light cut): a rough, crackling
  // engine, not a limiter's rhythm.
  const TC_SKIP = 1;
  /**
   * The original engine voice: one exhaust pulse per cylinder at its crank
   * angle, ringing through a pipe resonator. Bikes without an
   * engine.kind use it.
   */
  class Voice {
    /** @param {number} sr Sample rate [Hz]. */
    constructor(sr) {
      this.sr = sr;
      this.ph = 0;
      this.rpm = 1500;
      this.rpmT = 1500;
      this.thr = 0;
      this.thrT = 0;
      this.vol = 0;
      this.volT = 0;
      this.pan = 0;
      this.panT = 0;
      this.fire = [0, 0.25, 0.5, 0.75];
      this.amp = [1, 1, 1, 1];
      this.rough = 0.05;
      this.redline = 14000;
      this.bright = 1;
      this.body = 1;
      this.dl = new Float32Array(2048);
      this.di = 0;
      this.D1 = 150;
      this.D2 = 93;
      this.lp1 = 0;
      this.lp2 = 0;
      this.lpA = 0;
      this.lpB = 0;
      this.hp = 0;
      this.dc = 0;
      this.seed = 1234567 + Math.floor(Math.random() * 1e6);
      this.cut = 0;
      this.pop = 0;
      this.popE = 0;
      this.cycle = 0;
      this.sinceOff = 9;
      this.popT = 0;
    }
    /** @return {number} The next value of the voice's own LCG, 0..1. */
    rnd() {
      this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
      return this.seed / 4294967296;
    }
    /**
     * Applies a bike's engine spec.
     * @param {!Object} c The spec: fire (cylinder phases, 0..1 of the
     *     cycle), rough, redline [rpm], bright, body, pipe (resonator
     *     delay [s]).
     */
    config(c) {
      this.fire = c.fire.slice();
      this.amp = c.fire.map(() => 1);
      this.rough = c.rough;
      this.redline = c.redline;
      this.bright = c.bright;
      this.body = c.body;
      this.D1 = Math.max(8, Math.min(2000, Math.round(c.pipe * this.sr)));
      this.D2 = Math.max(5, Math.round(this.D1 * 0.618));
    }
    /** @return {number} The next output sample. */
    sample() {
      const sr = this.sr;
      this.rpm += (this.rpmT - this.rpm) * 0.0028;
      this.thr += (this.thrT - this.thr) * 0.004;
      const thr = this.thr;
      const rn = this.rpm / this.redline;
      const fire = this.fire;
      const amp = this.amp;
      const n = fire.length;
      this.ph += this.rpm / (120 * sr);
      if (this.ph >= 1) {
        this.ph -= 1;
        this.cycle++;
        const overrun = thr < 0.07 && rn > 0.32;
        for (let k = 0; k < n; k++) {
          let a = 1 + (this.rnd() - 0.5) * 2 * this.rough;
          // Lean misfires off the throttle.
          if (overrun && this.rnd() < 0.3) a *= 0.3;
          // Limiter / quick-shifter ignition cut; else traction control
          // leaves out single sparks, the more the harder it works.
          if (this.cut > 0.5 && ((this.cycle + k) & 1)) {
            a = 0;
          } else if (this.tc > 0 && this.rnd() < this.tc * TC_SKIP) {
            a = 0;
          }
          amp[k] = a;
        }
        // Overrun burble.
        if (overrun && this.sinceOff < 1.1 && this.rnd() < 0.05 + rn * 0.09) {
          this.popE = 0.35 + this.rnd() * 0.45;
        }
      }
      if (thr < 0.07) {
        this.sinceOff += 1 / sr;
      } else if (thr > 0.5) {
        this.sinceOff = 0;
      }
      let ex = 0;
      let inn = 0;
      const w = 0.3;
      for (let k = 0; k < n; k++) {
        let p = this.ph - fire[k];
        if (p < 0) p += 1;
        if (p < w) {
          const x = p / w;
          ex += amp[k] * Math.sin(6.2832 * x) * Math.exp(-4.2 * x);
        }
        let q = p - 0.5;
        if (q < 0) q += 1;
        if (q < 0.25) inn += Math.sin(12.566 * q);
      }
      const nz = this.rnd() * 2 - 1;
      const load = 0.5 + 0.5 * thr;
      let x = ex * load * (1 + nz * 0.16 * thr) * (4 / (n + 2));
      if (this.pop > 0) {
        this.popE = Math.max(this.popE, this.pop);
        this.pop = 0;
      }
      if (this.popE > 0.002) {
        x += nz * this.popE * 1.5;
        this.popE *= 0.9972;
      }
      const dl = this.dl;
      const m = 2047;
      const d1 = dl[(this.di - this.D1) & m];
      const d2 = dl[(this.di - this.D2) & m];
      this.lp1 += (d1 - this.lp1) * 0.42;
      this.lp2 += (d2 - this.lp2) * 0.6;
      let y = x - 0.54 * this.lp1 - 0.28 * this.lp2;
      dl[this.di] = y;
      this.di = (this.di + 1) & m;
      y = Math.tanh(y * (1.6 + 1.1 * thr) * this.body);
      // Induction roar.
      y += nz * inn * thr * thr * (0.2 + rn * 0.8) * 0.12;
      const fc = 1100 + (7000 * Math.pow(thr, 0.8) + rn * 3400) * this.bright;
      const a = 1 - Math.exp(-6.2832 * fc / sr);
      this.lpA += (y - this.lpA) * a;
      this.lpB += (this.lpA - this.lpB) * a;
      let out = this.lpB;
      // Valve train / chain.
      this.hp += (nz - this.hp) * 0.35;
      out += (nz - this.hp) * 0.018 * rn * (0.4 + thr * 0.6);
      this.dc += (out - this.dc) * 0.0006;
      out -= this.dc;
      return out * (0.72 + 0.28 * thr) * (0.7 + 0.3 * rn) * 0.85;
    }
  }
  /**
   * Band-pass biquad with unity gain at its centre frequency (used by the
   * single below).
   */
  class BP {
    constructor() {
      this.b = 0;
      this.a1 = 0;
      this.a2 = 0;
      this.x1 = 0;
      this.x2 = 0;
      this.y1 = 0;
      this.y2 = 0;
    }
    /**
     * Sets the band.
     * @param {number} f Centre frequency [Hz], capped at 0.45 × sr.
     * @param {number} q Quality factor.
     * @param {number} sr Sample rate [Hz].
     */
    set(f, q, sr) {
      const w = 6.2832 * Math.min(f, sr * 0.45) / sr;
      const al = Math.sin(w) / (2 * q);
      const a0 = 1 + al;
      this.b = al / a0;
      this.a1 = -2 * Math.cos(w) / a0;
      this.a2 = (1 - al) / a0;
    }
    /**
     * @param {number} x Input sample.
     * @return {number} The filtered sample.
     */
    run(x) {
      const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
      this.x2 = this.x1;
      this.x1 = x;
      this.y2 = this.y1;
      this.y1 = y;
      return y;
    }
  }

  /**
   * Single-cylinder four-stroke ("thumper"), used by bikes with
   * engine.kind === 'single'.
   *
   * One bang every 720 degrees, so every exhaust pulse is heard on its own.
   * Each pulse has a fixed length in time (it does not stretch with the
   * revs: the same bang, only closer together), travels through a header +
   * silencer waveguide and leaves at the tailpipe. Airbox, valve train,
   * primary gears, overrun pops and the ignition cut are separate layers on
   * top. Crank phase runs 0..1 over the 720 degrees; 0 is the exhaust valve
   * opening, the spark sits at 0.80.
   */
  class Thumper {
    /** @param {number} sr Sample rate [Hz]. */
    constructor(sr) {
      this.sr = sr;
      this.dt = 1 / sr;
      this.kind = 'single';
      this.rpm = 1900;
      this.rpmT = 1900;
      this.thr = 0;
      this.thrT = 0;
      this.vol = 0;
      this.volT = 0;
      this.pan = 0;
      this.panT = 0;
      this.cut = 0;
      this.pop = 0;
      this.seed = 7654321 + Math.floor(Math.random() * 1e6);
      this.ph = 0.4;
      this.stage = 1;
      this.cycle = 0;
      this.sinceOff = 9;
      this.unburnt = 0;
      this.wv = 0;
      this.heat = 0.2;
      this.ld = 0.15;
      this.rv = 0.94;
      this.A = 0;
      this.Am = 0.08;
      this.nA = 0;
      this.nF = 0.15;
      this.tEx = 1;
      this.irise = 5000;
      this.idec = 1000;
      this.crk = 0;
      this.popT = -1;
      this.popA = 0;
      this.popE = 0;
      this.tkE = 0;
      this.knE = 0;
      this.g1 = 0;
      this.g2 = 0;
      const N = 1024;
      this.m = N - 1;
      this.wi = 0;
      this.aF = new Float32Array(N);
      this.aB = new Float32Array(N);
      this.bF = new Float32Array(N);
      this.bB = new Float32Array(N);
      this.vLP = 0;
      this.mLP = 0;
      this.oLP = 0;
      this.dcE = 0;
      this.sLP = 0;
      this.dc = 0;
      this.lpO = 0;
      this.hpM = 0;
      this.boomF = new BP();
      this.midF = new BP();
      this.f1 = new BP();
      this.f2 = new BP();
      this.raspF = new BP();
      this.boxF = new BP();
      this.runF = new BP();
      this.thF = new BP();
      this.tkF = new BP();
      this.knF = new BP();
      this.config({});
    }
    /** @return {number} The next value of the voice's own LCG, 0..1. */
    rnd() {
      this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
      return this.seed / 4294967296;
    }
    /**
     * Applies a bike's engine spec.
     * @param {!Object} c The spec: redline [rpm], idle [rpm], rough, tune
     *     (overrides of the defaults below, by name).
     */
    config(c) {
      const sr = this.sr;
      const t = c.tune || {};
      const g = (k, d) => (t[k] == null ? d : t[k]);
      const k1 = (f) => 1 - Math.exp(-6.2832 * f / sr);
      this.redline = c.redline || 11500;
      this.idle = c.idle || 1900;
      this.rough = c.rough == null ? 0.14 : c.rough;
      // header / silencer: one-way travel times [s].
      this.dA = Math.min(480, g('header', 0.00128) * sr);
      this.dB = Math.min(480, g('silencer', 0.00105) * sr);
      // step: area step into the silencer; tail: tailpipe reflection;
      // pack: packing.
      this.rj = -g('step', 0.34);
      this.ro = g('tail', 0.85);
      this.pack = g('pack', 0.4);
      // pulse: blow-down length [s]; crack: how hard the pressure front gets
      // under load; jitter: pulse-to-pulse timing scatter [s].
      this.tau = g('pulse', 0.001);
      this.crack = g('crack', 0.6);
      this.jit = g('jitter', 0.00011);
      // boom: low thump; bark: mid-range bark; rasp: tailpipe hiss; low: how
      // much below 450 Hz stays.
      this.boom = g('boom', 0.7);
      this.bark = g('bark', 1.4);
      this.rasp = g('rasp', 0.45);
      this.flat = g('low', 0.35);
      this.intake = g('intake', 0.7);
      this.mech = g('mech', 0.7);
      this.whine = g('whine', 0.012);
      this.pops = g('pops', 1);
      this.lump = g('lump', 1);
      this.drive = g('drive', 1.9);
      this.exh = g('exhaust', 1);
      this.gain = g('gain', 0.8);
      // The pipe is weakest at fv/2 and fv, between its own resonances: the
      // thump and a mid fill sit there.
      const fv = sr / (this.dA + this.dB);
      this.boomF.set(g('boomHz', fv * 0.5), 1.3, sr);
      this.midF.set(fv, 2.5, sr);
      this.fill = g('fill', 1.6);
      this.f1.set(g('barkHz', 720), 1.8 * g('barkQ', 1), sr);
      this.f2.set(g('barkHz', 720) * 1.75, 2.2 * g('barkQ', 1), sr);
      this.raspF.set(1700, 0.6, sr);
      this.boxF.set(g('boxHz', 165), 2.2, sr);
      this.runF.set(g('runnerHz', 560), 2.6, sr);
      this.thF.set(1500, 0.9, sr);
      this.tkF.set(3300, 3.5, sr);
      this.knF.set(1250, 2.5, sr);
      this.kR = 1 - Math.exp(-1 / (0.0074 * sr));
      this.kT = 1 - Math.exp(-1 / (0.0052 * sr));
      this.kL = 1 - Math.exp(-1 / (0.02 * sr));
      this.kH = 1 - Math.exp(-1 / (1.3 * sr));
      this.kV = k1(5200);
      this.kM = k1(1500);
      this.kO = k1(900);
      this.kS = k1(g('tiltHz', 450));
      this.kDC = k1(22);
      this.kOut = k1(g('top', 6000));
      this.kPop = Math.exp(-1 / (0.0017 * sr));
      this.kTk = Math.exp(-1 / (0.0011 * sr));
      this.kKn = Math.exp(-1 / (0.0026 * sr));
      // Primary gear mesh (29 teeth on the crank) and cam chain.
      this.kG1 = 29 / (60 * sr);
      this.kG2 = 16.5 / (60 * sr);
    }
    /**
     * Spark: decides what this cycle burns. Closed throttle at speed leaves
     * too little charge to fire; the mixture goes into the pipe instead.
     * @param {number} fill Cylinder filling, 0..1.
     * @param {number} rn Revs as a share of the redline.
     */
    ignite(fill, rn) {
      let im = 1 - (this.rpm - this.idle) / (this.idle * 0.7);
      im = this.thr > 0.1 || im < 0 ? 0 : im > 1 ? 1 : im;
      // Idle hunts a little.
      this.wv = this.wv * 0.75 + (this.rnd() - 0.5) * 0.06 * this.lump * im;
      let A = 0;
      // Limiter / quick-shifter kills the spark; traction control leaves
      // single ones out.
      if ((this.cut > 0.5 && (this.cycle & 1) === 0) ||
          (this.tc > 0 && this.rnd() < this.tc * TC_SKIP)) {
        this.unburnt = Math.min(2, this.unburnt + 0.4 + fill);
      } else if (fill >= 0.12 || this.rnd() * 0.035 < fill - 0.085) {
        A = (0.3 + 0.7 * Math.pow(fill, 0.8)) *
            (1 + (this.rnd() - 0.5) * 2 * this.rough * (1.5 - fill));
        // The odd weak beat at idle.
        if (im > 0.5 && this.rnd() < 0.07 * this.lump) A *= 0.55;
        // First bang after a cut is a fat one.
        if (this.unburnt > 0.3) A *= 1 + 0.3 * Math.min(1, this.unburnt);
        this.unburnt = 0;
      } else {
        this.unburnt = Math.min(2, this.unburnt + 0.15 + fill);
      }
      this.nA = A;
      this.nF = fill;
      // Combustion knock and piston slap through the cases.
      this.knE += A * (0.2 + 0.8 * fill);
    }
    /**
     * Exhaust valve opens: launches the pulse; on the overrun unburnt
     * mixture may light up in the pipe.
     * @param {number} frac How long ago in this sample the valve opened, in
     *     samples (0..1).
     * @param {number} rn Revs as a share of the redline.
     */
    evo(frac, rn) {
      const A = this.nA;
      const f = this.nF;
      this.tEx = frac * this.dt - this.rnd() * this.jit;
      // The harder the bang, the steeper its front.
      this.A = A;
      this.idec = 1 / (this.tau * (1.25 - 0.45 * f));
      this.irise = 1 / (0.00042 - 0.00032 * Math.min(1, f * 1.2));
      this.crk = A * f * f * this.crack * 1.6;
      this.Am = 0.07 + 0.05 * rn + A * 0.16;
      if (A === 0 && this.unburnt > 0.3 && this.popT < 0 && this.popE < 0.05) {
        const hot = Math.exp(-this.sinceOff / 0.7);
        const b = (rn - 0.2) / 0.22;
        const band = b < 0 ? 0 : b > 1 ? 1 : b;
        const r = this.rnd();
        // A bang, else a burble.
        if (r < (0.012 + 0.07 * hot) * band * this.pops) {
          this.popA = 0.7 + this.rnd() * 0.7;
          this.popT = this.rnd() * 0.004;
          this.unburnt = 0;
        } else if (r < (0.1 + 0.22 * hot) * band * this.pops) {
          this.popA = 0.1 + this.rnd() * 0.28;
          this.popT = this.rnd() * 0.004;
          this.unburnt *= 0.3;
        }
      }
      if (this.pop > 0) {
        this.popA = Math.max(this.popA, this.pop * 1.2);
        this.popT = 0;
        this.pop = 0;
      }
    }
    /** @return {number} The next output sample. */
    sample() {
      const dt = this.dt;
      const sr = this.sr;
      this.rpm += (this.rpmT - this.rpm) * this.kR;
      this.thr += (this.thrT - this.thr) * this.kT;
      const thr = this.thr < 0 ? 0 : this.thr > 1 ? 1 : this.thr;
      const rpm = this.rpm < 300 ? 300 : this.rpm;
      const rn = rpm / this.redline;
      if (thr < 0.06) {
        this.sinceOff += dt;
      } else if (thr > 0.4) {
        this.sinceOff = 0;
      }
      // Cylinder filling: a small throttle opening fills the cylinder at low
      // revs but not at high revs; idle air is a fixed flow.
      const t15 = thr * Math.sqrt(thr);
      const fT = t15 / (t15 + 0.28 * rn * (1 - t15) + 1e-4);
      const fI = Math.min(0.2, 0.13 * this.idle / rpm);
      const fill = fT > fI ? fT : fI;
      this.ld += (fill - this.ld) * this.kL;
      this.heat += (fill - this.heat) * this.kH;
      const ld = this.ld;
      const nz = this.rnd() * 2 - 1;
      const nz2 = this.rnd() * 2 - 1;

      // ---- Crank
      const dph = rpm * (1 + this.wv) / (120 * sr);
      let ph = this.ph + dph;
      // Exhaust valve seats at 0.3, intake valve seats at 0.56, spark at 0.8.
      if (this.stage === 0 && ph >= 0.3) {
        this.stage = 1;
        this.tkE += 0.5 + this.rnd() * 0.5;
      } else if (this.stage === 1 && ph >= 0.56) {
        this.stage = 2;
        this.tkE += 0.6 + this.rnd() * 0.6;
      } else if (this.stage === 2 && ph >= 0.8) {
        this.stage = 3;
        this.ignite(fill, rn);
      }
      if (ph >= 1) {
        ph -= 1;
        this.stage = 0;
        this.cycle++;
        this.evo(ph / dph, rn);
      }
      this.ph = ph;

      // ---- Exhaust: blow-down pulse (fixed in time) + the piston pushing
      // the rest out (fixed in crank angle) + afterfire
      let u = 0;
      const te = this.tEx;
      if (te > 0) {
        const x = te * this.idec;
        if (x < 14) {
          u = this.A * (1 - Math.exp(-te * this.irise)) * Math.exp(-x) * 1.25;
        }
        // Shock front: only a hard bang has one.
        const x2 = te * 7500;
        if (x2 < 12) {
          u += this.crk * (1 - Math.exp(-te * 40000)) * Math.exp(-x2);
        }
      }
      this.tEx = te + dt;
      if (ph > 0.02 && ph < 0.3) {
        const s = Math.sin(11.22 * (ph - 0.02));
        u += this.Am * s * s;
      }
      u *= 1 + nz * 0.8 * this.rasp * ld;
      if (this.popT >= 0) {
        this.popT -= dt;
        if (this.popT < 0) this.popE = this.popA;
      }
      if (this.popE > 0.003) {
        u += this.popE * (0.6 + 0.9 * nz2);
        this.popE *= this.kPop;
      }

      // ---- Header + silencer as two waveguide sections (hot gas under load
      // shortens the travel times)
      const m = this.m;
      const wi = this.wi;
      const hs = 1.07 - 0.12 * this.heat;
      const dA = this.dA * hs;
      const dB = this.dB * hs;
      const iA = dA | 0;
      const fA = dA - iA;
      const iB = dB | 0;
      const fB = dB - iB;
      const aF = this.aF;
      const aB = this.aB;
      const bF = this.bF;
      const bB = this.bB;
      const aFo = aF[(wi - iA) & m] * (1 - fA) + aF[(wi - iA - 1) & m] * fA;
      const aBo = aB[(wi - iA) & m] * (1 - fA) + aB[(wi - iA - 1) & m] * fA;
      const bFo = bF[(wi - iB) & m] * (1 - fB) + bF[(wi - iB - 1) & m] * fB;
      const bBo = bB[(wi - iB) & m] * (1 - fB) + bB[(wi - iB - 1) & m] * fB;
      // An open valve leaks back into the cylinder.
      this.rv += ((ph < 0.32 ? 0.6 : 0.94) - this.rv) * 0.02;
      this.vLP += (aBo - this.vLP) * this.kV;
      const r = this.rj;
      let inB = (1 + r) * aFo - r * bBo;
      // Packing soaks up the top end.
      this.mLP += (inB - this.mLP) * this.kM;
      inB = (inB + (this.mLP - inB) * this.pack) * 0.94;
      this.oLP += (bFo - this.oLP) * this.kO;
      const back = -this.ro * this.oLP;
      aF[wi] = u + this.rv * this.vLP;
      aB[wi] = r * aFo + (1 - r) * bBo;
      bF[wi] = inB;
      bB[wi] = back;
      this.wi = (wi + 1) & m;

      // ---- Tailpipe: radiated pressure leans towards the rate of change of
      // the flow; jet hiss rides on the flow
      const q = bFo - back;
      this.dcE += (q - this.dcE) * this.kDC;
      const qh = q - this.dcE;
      this.sLP += (qh - this.sLP) * this.kS;
      let ex = qh - this.sLP * (1 - this.flat) +
          this.boomF.run(qh) * this.boom + this.midF.run(qh) * this.fill +
          (this.f1.run(qh) + this.f2.run(qh) * 1.2) * this.bark;
      ex += this.raspF.run(nz) * (q > 0 ? q : -0.3 * q) * this.rasp *
          (0.5 + 1.5 * ld);
      ex = (Math.tanh(ex * this.drive + 0.12) - 0.1194) * this.exh;

      // ---- Intake: the piston gulps once per cycle through runner and
      // airbox; the open throttle lets the roar out
      let inn = 0;
      if (ph > 0.27 && ph < 0.53) {
        const iq = Math.sin(12.083 * (ph - 0.27));
        inn = iq * (nz2 * thr * (0.3 + 0.7 * rn) * 0.8 - 0.25 - 0.75 * ld);
      }
      inn = (this.boxF.run(inn) + this.runF.run(inn) * 1.3 +
             this.thF.run(inn) * 0.9) *
          this.intake * (0.3 + 0.7 * thr);

      // ---- Mechanics: valve ticks, knock, gear whine, clatter
      let me = this.tkF.run(nz * this.tkE) * 0.5 +
          this.knF.run(nz2 * this.knE) * 0.6;
      this.tkE *= this.kTk;
      this.knE *= this.kKn;
      this.g1 += rpm * this.kG1;
      if (this.g1 >= 1) this.g1 -= 1;
      this.g2 += rpm * this.kG2;
      if (this.g2 >= 1) this.g2 -= 1;
      const wh = (Math.sin(6.2832 * this.g1) *
                      (0.65 + 0.35 * Math.sin(12.566 * ph + 1)) +
                  0.5 * Math.sin(6.2832 * this.g2)) *
          this.whine * rn * (0.35 + 0.65 * ld);
      this.hpM += (nz - this.hpM) * 0.3;
      me += (nz - this.hpM) * 0.1 * rn;

      let out = ex + inn + me * this.mech + wh;
      this.dc += (out - this.dc) * this.kDC;
      out -= this.dc;
      this.lpO += (out - this.lpO) * this.kOut;
      return this.lpO * this.gain;
    }
  }

  /**
   * Two to four cylinders on the same model as the single
   * (engine.kind === 'multi').
   *
   * Every cylinder fires its own fixed-length pulse into a shared header +
   * silencer, so firing order and uneven intervals are heard as they are.
   * Cylinders can differ a little in level (tune.cg) and header length
   * (tune.hd, seconds), which is what makes a V engine sound like two
   * banks. The quick-shifter kills the spark completely for a clean gap; at
   * the redline the limiter drops every other cylinder.
   */
  class Multi extends Thumper {
    /** @param {number} sr Sample rate [Hz]. */
    constructor(sr) {
      super(sr);
      this.kind = 'multi';
    }
    /**
     * Applies a bike's engine spec (see Thumper#config); the tune fields
     * this voice adds are described below.
     * @param {!Object} c The spec: fire (cylinder phases, 0..1 of the
     *     720-degree cycle, default [0, 0.5]), redline [rpm], idle [rpm],
     *     rough, tune.
     */
    config(c) {
      super.config(c);
      const t = c.tune || {};
      const fire = c.fire && c.fire.length ? c.fire : [0, 0.5];
      const n = fire.length;
      const sr = this.sr;
      const F = () => new Float64Array(n);
      if (this.n !== n) {
        this.n = n;
        this.pp = F();
        this.st = new Uint8Array(n);
        this.te = F().fill(1);
        this.e1 = F();
        this.e2 = F();
        this.e3 = F();
        this.e4 = F();
        this.m1 = F();
        this.m2 = F();
        this.cA = F();
        this.cC = F();
        this.cM = F().fill(0.05);
        this.cN = F();
        this.cF = F().fill(0.15);
      }
      this.fire = fire.slice();
      this.cg = fire.map((_, k) => (t.cg && t.cg[k] != null ? t.cg[k] : 1));
      this.hd = fire.map((_, k) => (t.hd && t.hd[k] != null ? t.hd[k] : 0));
      this.rv = t.valve == null ? 0.8 : t.valve;
      this.norm = t.norm == null ? 1.7 / (n + 0.7) : t.norm;
      this.rise = t.rise == null ? 1 : t.rise;
      this.m3 = Math.exp(-7500 / sr);
      this.sq = 1 / Math.sqrt(n);
      if (this.im == null) this.im = 0;
      this.kG1 = (t.gearN == null ? 29 : t.gearN) / (60 * sr);
      // tune.vnoise / inoise / hiss: noise on the valve flow, in the intake,
      // from the mechanics.
      this.vn = t.vnoise == null ? 0.8 * this.rasp : t.vnoise;
      this.inz = t.inoise == null ? 0.8 : t.inoise;
      this.mh = t.hiss == null ? 0.1 : t.hiss;
      if (t.tickQ != null) this.tkF.set(3300, t.tickQ, sr);
      this.popN = t.popNoise == null ? 0.9 : t.popNoise;
      this.lim = !!t.ceil;
      this.pkC = t.peak || 0;
      // tune.lf: per-cylinder amount of an extra slow, round pulse. Real
      // cylinders differ in their low orders (header lengths, wave tuning),
      // not in the sharp edge of the bang, so the uneven beat lives below
      // ~600 Hz and the top stays clean. tune.lfLoad: like cgLoad, the
      // difference only shows under load.
      this.lf = fire.map((_, k) => (t.lf && t.lf[k] != null ? t.lf[k] : 0));
      this.hasLf = this.lf.some((v) => v !== 0);
      this.lfLoad = !!t.lfLoad;
      if (this.hasLf && (!this.e5 || this.e5.length !== n)) {
        this.e5 = F();
        this.e6 = F();
        this.cL = F();
      }
      const lfD = 1 / (t.lfTau == null ? 0.0012 : t.lfTau);
      const lfR = 1 / (t.lfRise == null ? 0.0006 : t.lfRise);
      this.l5 = lfD;
      this.l6 = lfD + lfR;
      this.w5 = 1;
      this.w6 = 1;
      // tune.lfBand: [fromHz, toHz] makes that extra pulse a band-limited one
      // (no net flow): the cylinders then differ mostly inside that band.
      if (t.lfBand) {
        this.l5 = 6.2832 * t.lfBand[0];
        this.l6 = 6.2832 * t.lfBand[1];
        this.w5 = this.l5 / (this.l6 - this.l5);
        this.w6 = this.l6 / (this.l6 - this.l5);
      }
      this.m5 = Math.exp(-this.l5 / sr);
      this.m6 = Math.exp(-this.l6 / sr);
      // tune.cliff: [HzLowRevs, HzHighRevs, Q] a resonant low-pass that
      // follows the edgeRev ramp: little above ~1.5 kHz at mid revs, wide
      // open near the redline.
      this.cliff = t.cliff || null;
      if (this.k0 == null) {
        this.k0 = 1;
        this.k1 = 0;
        this.k2 = 0;
        this.ka1 = 0;
        this.ka2 = 0;
        this.kx1 = 0;
        this.kx2 = 0;
        this.ky1 = 0;
        this.ky2 = 0;
      }
      // tune.eq: [[Hz, dB, Q], ...] peaking bands after the soft clip: the
      // fixed colour of pipe, bodywork and listening position.
      // tune.eqRev: [from, to, floor] fades those bands in over that rev span
      // (fractions of the redline), so the idle keeps its own voice.
      const old = this.eq || [];
      this.eqRev = t.eqRev || null;
      this.eq = (t.eq || []).map(([f, db, q], n) => {
        const o = old[n] || {};
        const b = {
          f,
          db,
          q,
          b0: 1,
          b1: 0,
          b2: 0,
          a2: 0,
          x1: o.x1 || 0,
          x2: o.x2 || 0,
          y1: o.y1 || 0,
          y2: o.y2 || 0,
        };
        this.eqSet(b, 1);
        return b;
      });
      // tune.cgRev / tune.edgeRev: [from, to, floor] as fractions of the
      // redline. Cylinder differences and top-end bite grow from `floor` at
      // `from` to full at `to`: a four gets rougher and sharper the harder it
      // revs.
      // tune.midDip: [Hz, dB, Q] a peaking band that is fully applied below
      // the edgeRev range and fades out towards its top: mellow in the mid
      // revs, wide open near the redline.
      this.dip = t.midDip || null;
      if (this.dp == null) {
        this.dp = {b0: 1, b1: 0, b2: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0};
      }
      // tune.riseRev: how much rounder the pulse front is below the edgeRev
      // range.
      this.cgRev = t.cgRev || null;
      this.edgeRev = t.edgeRev || null;
      this.rw = 1;
      this.ew = 1;
      this.riseRev = t.riseRev == null ? 0 : t.riseRev;
      // tune.bang: every afterfire also gets a dry crack that skips the
      // off-throttle muffling: a sharp broadband snap with a short tail.
      // tune.bangBig / bangSmall scale how often a real bang or a small
      // burble happens (on top of tune.pops).
      // tune.cutPop / limPop: share of the afterfire chance that applies
      // while the spark is cut for a shift / at the limiter.
      this.cutPop = t.cutPop == null ? 1 : t.cutPop;
      this.limPop = t.limPop == null ? this.cutPop : t.limPop;
      this.bang = t.bang == null ? 0 : t.bang;
      this.bigP = t.bangBig == null ? 1 : t.bangBig;
      this.smallP = t.bangSmall == null ? 1 : t.bangSmall;
      this.kB1 =
          Math.exp(-1 / ((t.bangMs == null ? 2.2 : t.bangMs) * 0.001 * sr));
      this.kB2 = Math.exp(-1 / (0.016 * sr));
      if (this.b1 == null) {
        this.b1 = 0;
        this.b2 = 0;
        this.bhp = 0;
        this.blp = 0;
      }
      // tune.bangTone: 1 = bright snap, 0 = dull thud below bangHz.
      this.bTone = t.bangTone == null ? 1 : t.bangTone;
      this.kBl =
          1 - Math.exp(-6.2832 * (t.bangHz == null ? 900 : t.bangHz) / sr);
      // tune.popMs: length of the pressure step into the pipe (longer =
      // deeper); tune.popBig: its size for a real bang.
      if (t.popMs != null) this.kPop = Math.exp(-1 / (t.popMs * 0.001 * sr));
      this.popBig = t.popBig == null ? 1 : t.popBig;
      // tune.dullHz: muffled off the throttle, opening up with load.
      this.dull = t.dullHz == null ? 0 : t.dullHz;
      this.topHz = t.top == null ? 6000 : t.top;
      if (this.d1 == null) {
        this.d1 = 0;
        this.d2 = 0;
      }
      if (t.raspHz != null) this.raspF.set(t.raspHz, 0.6, sr);
      this.thW = t.throat == null ? 0.9 : t.throat;
      // tune.soft: longer, rounder pulses at light load (a hum at idle);
      // tune.cgLoad: cylinder differences only under load.
      this.soft = t.soft == null ? 0 : t.soft;
      this.softRev = t.softRev == null ? 0 : t.softRev;
      this.motor = t.motor == null ? 0 : t.motor;
      this.motorF = t.motorF == null ? 0 : t.motorF;
      this.cgLoad = !!t.cgLoad;
      // tune.lope / lopeHz: an idle that rises and falls in a steady rhythm
      // (hot cam).
      this.lope = t.lope == null ? 0 : t.lope;
      this.kLope = (t.lopeHz == null ? 1.5 : t.lopeHz) / sr;
      if (this.lph == null) {
        this.lph = 0;
        this.wl = 0;
      }
      this.aa = !!t.aa;
      this.c4 = t.crackRise == null ? 47500 : 7500 + t.crackRise;
      this.m4 = Math.exp(-this.c4 / sr);
      if (this.x1 == null) {
        this.x1 = 0;
        this.F1 = 0;
        this.o1 = 0;
        this.G1 = 0;
      }
      // tune.edge / edgeHz: lifts the upper harmonics of the pulses
      // themselves: bite without hiss.
      this.edge = t.edge == null ? 0 : t.edge;
      this.kE =
          1 - Math.exp(-6.2832 * (t.edgeHz == null ? 1800 : t.edgeHz) / sr);
      if (this.eLP == null) this.eLP = 0;
      // tune.thrMs / rpmMs / loadMs: how fast the voice follows the throttle,
      // the revs and the load (the single's 5.2 / 7.4 / 20 ms): shorter =
      // sharper on the throttle.
      if (t.thrMs != null) this.kT = 1 - Math.exp(-1 / (t.thrMs * 0.001 * sr));
      if (t.rpmMs != null) this.kR = 1 - Math.exp(-1 / (t.rpmMs * 0.001 * sr));
      if (t.loadMs != null) {
        this.kL = 1 - Math.exp(-1 / (t.loadMs * 0.001 * sr));
      }
      // tune.limHz / limDuty / limDrop: a hard race limiter. On the limiter
      // every cylinder is cut for limDuty of each 1 / limHz s (not every
      // other one), and the revs sag by limDrop while it cuts: a staccato
      // bounce. Unset: the soft limiter (every other cylinder).
      this.limHz = t.limHz || 0;
      this.limDuty = t.limDuty == null ? 0.45 : t.limDuty;
      this.limDrop = t.limDrop || 0;
      if (this.lfo == null) {
        this.lfo = 0;
        this.lcut = 0;
      }
      // tune.blip: a downshift with the throttle shut (the revs jump while it
      // is closed: the auto-blipper) sets off a bang and a volley of
      // crackles for blipMs; blip scales how much more often the pipe pops
      // in that time.
      // tune.revTop: the crank of the voice turns this much faster than the
      // revs it is given at the redline, eased in from 35 % of the revs: a
      // higher ceiling for the sound alone (the physics, the rev counter and
      // the limiter keep the bike's own redline); idle and mid revs as they
      // are.
      this.revTop = t.revTop || 0;
      this.blip = t.blip || 0;
      this.blipS = (t.blipMs == null ? 350 : t.blipMs) * 0.001;
      if (this.blipT == null) {
        this.blipT = 0;
        this.rPrev = this.rpm;
      }
      this.kUp = Math.exp(-1 / (0.04 * sr));
    }
    /**
     * Spark of cylinder k (see Thumper#ignite). Cylinder 0 also updates the
     * rev-dependent weights and filters once per cycle.
     * @param {number} k Cylinder index.
     * @param {number} fill Cylinder filling, 0..1.
     * @param {number} rn Revs as a share of the redline.
     */
    ignite(k, fill, rn) {
      if (k === 0) {
        const ramp = (r) => {
          const x = (rn - r[0]) / (r[1] - r[0]);
          return r[2] +
              (1 - r[2]) *
              (x < 0     ? 0 :
                   x > 1 ? 1 :
                           x * x * (3 - 2 * x));
        };
        if (this.cgRev) this.rw = ramp(this.cgRev);
        if (this.edgeRev) this.ew = ramp(this.edgeRev);
        if (this.eqRev) {
          const wt = ramp(this.eqRev);
          for (let b = 0; b < this.eq.length; b++) {
            this.eqSet(this.eq[b], wt);
          }
        }
        if (this.dip) {
          const d = this.dip;
          const A = Math.pow(10, d[1] * (1 - this.ew) / 40);
          const w = 6.2832 * Math.min(d[0], this.sr * 0.45) / this.sr;
          const al = Math.sin(w) / (2 * d[2]);
          const a0 = 1 + al / A;
          const q = this.dp;
          q.b0 = (1 + al * A) / a0;
          q.b1 = -2 * Math.cos(w) / a0;
          q.b2 = (1 - al * A) / a0;
          q.a2 = (1 - al / A) / a0;
        }
        if (this.cliff) {
          const c = this.cliff;
          const fc = c[0] * Math.pow(c[1] / c[0], this.ew);
          const w = 6.2832 * Math.min(fc, this.sr * 0.45) / this.sr;
          const cs = Math.cos(w);
          const al = Math.sin(w) / (2 * c[2]);
          const a0 = 1 + al;
          this.k0 = (1 - cs) / 2 / a0;
          this.k1 = (1 - cs) / a0;
          this.k2 = this.k0;
          this.ka1 = -2 * cs / a0;
          this.ka2 = (1 - al) / a0;
        }
      }
      if (k === 0) {
        let im = 1 - (this.rpm - this.idle) / (this.idle * 0.7);
        im = this.thr > 0.1 || im < 0 ? 0 : im > 1 ? 1 : im;
        this.im = im;
        this.wv = this.wv * 0.75 + (this.rnd() - 0.5) * 0.06 * this.lump * im;
      }
      if (this.lope > 0) {
        this.wl = this.lope * this.im * Math.sin(6.2832 * this.lph);
      }
      // The hard limiter takes over a little lower: the game's own limiter
      // wobble then no longer cuts in between.
      let A = 0;
      const lim = this.rpmT >= this.redline * (this.limHz > 0 ? 0.96 : 0.985);
      if ((this.cut > 0.5 &&
           (!lim ||
            (this.limHz > 0 ? this.lfo < this.limDuty :
                              ((this.cycle + k) & 1) === 0))) ||
          (this.tc > 0 && this.rnd() < this.tc * TC_SKIP)) {
        this.unburnt = Math.min(2, this.unburnt + (0.4 + fill) * this.sq);
      } else if (fill >= 0.12 || this.rnd() * 0.035 < fill - 0.085) {
        A = (0.3 + 0.7 * Math.pow(fill, 0.8)) *
            (1 + (this.rnd() - 0.5) * 2 * this.rough * (1.5 - fill)) *
            (this.cgLoad ?
                 1 - (1 - this.cg[k]) * Math.min(1, fill * 1.3) * this.rw :
                 this.cg[k]);
        if (this.lope > 0) A *= 1 + 4 * this.wl;
        if (this.im > 0.5 && this.rnd() < 0.07 * this.lump) A *= 0.55;
        if (this.unburnt > 0.3) A *= 1 + 0.3 * Math.min(1, this.unburnt);
        this.unburnt = 0;
      } else {
        this.unburnt = Math.min(2, this.unburnt + (0.15 + fill) * this.sq);
      }
      this.cN[k] = A;
      this.cF[k] = fill;
      this.knE += A * (0.2 + 0.8 * fill) * this.sq;
    }
    /**
     * Exhaust valve of cylinder k opens (see Thumper#evo).
     * @param {number} k Cylinder index.
     * @param {number} frac How long ago in this sample the valve opened, in
     *     samples (0..1).
     * @param {number} rn Revs as a share of the redline.
     */
    evo(k, frac, rn) {
      // tune.motorF: how sharp an unfired pulse is (0 = soft, 1 = like a
      // full-load bang).
      const A0 = this.cN[k];
      const sr = this.sr;
      const f = A0 === 0 && this.motorF > this.cF[k] ? this.motorF : this.cF[k];
      const te = frac * this.dt - this.rnd() * this.jit - this.hd[k];
      // tune.motor: an unfired cylinder still blows its compressed air out
      // (engine-braking howl).
      const A = A0 === 0 && this.motor > 0 ? this.motor * (0.4 + 0.6 * rn) : A0;
      // tune.softRev: the long idle pulses shorten again over this rev span.
      let sw = 1;
      if (this.softRev > 0) {
        sw = 1 - (rn - this.idle / this.redline) / this.softRev;
        sw = sw < 0 ? 0 : sw > 1 ? 1 : sw;
      }
      const g = 1 - f;
      const sf = 1 + this.soft * g * g * g * sw;
      const idec = 1 / (this.tau * (1.25 - 0.45 * f) * sf);
      const irise = 1 /
          ((0.00042 - 0.00032 * Math.min(1, f * 1.2)) * this.rise * sf *
           (1 + this.riseRev * (1 - this.ew)));
      if (this.hasLf) {
        this.cL[k] = A * this.lf[k] * this.norm * this.rw *
            (this.lfLoad ? Math.min(1, f * 1.3) : 1);
      }
      this.cA[k] = A * 1.25 * this.norm;
      this.cC[k] = A * f * f * this.crack * 1.6 * this.norm * this.ew;
      this.cM[k] = (0.07 + 0.05 * rn + A * 0.16) * this.norm;
      this.m1[k] = Math.exp(-idec / sr);
      this.m2[k] = Math.exp(-(idec + irise) / sr);
      // A later start (scatter, longer header) is picked up in sample().
      this.te[k] = te;
      if (te >= 0) this.fireUp(k, te, idec, irise);
      if (A0 === 0 && this.unburnt > 0.3 && this.popT < 0 && this.popE < 0.05) {
        const hot = Math.exp(-this.sinceOff / 0.7);
        const b = (rn - 0.2) / 0.22;
        const band = (b < 0     ? 0 :
                          b > 1 ? 1 :
                                  b) *
            this.pops * this.sq *
            (this.cut > 0.5 || this.tc > 0.2 ?
                 (this.rpmT >= this.redline * 0.985 ? this.limPop :
                                                      this.cutPop) :
                 1) *
            (this.blipT > 0 ? 1 + this.blip : 1);
        const r = this.rnd();
        if (r < (0.012 + 0.07 * hot) * band * this.bigP) {
          this.popA = (0.7 + this.rnd() * 0.7) * this.popBig;
          this.popT = this.rnd() * 0.004;
          this.unburnt = 0;
        } else if (
            r < ((0.012 + 0.07 * hot) * this.bigP +
                 (0.088 + 0.15 * hot) * this.smallP) *
                band) {
          this.popA = 0.1 + this.rnd() * 0.28;
          this.popT = this.rnd() * 0.004;
          this.unburnt *= 0.3;
        }
      }
      if (this.pop > 0) {
        this.popA = Math.max(this.popA, this.pop * 1.2);
        this.popT = 0;
        this.pop = 0;
      }
    }
    /**
     * Sets the coefficients of a peaking band.
     * @param {!Object} b The band: f [Hz], db, q, its coefficients and
     *     state.
     * @param {number} wt Share of its gain to apply, 0..1.
     */
    eqSet(b, wt) {
      const A = Math.pow(10, b.db * wt / 40);
      const w = 6.2832 * Math.min(b.f, this.sr * 0.45) / this.sr;
      const al = Math.sin(w) / (2 * b.q);
      const a0 = 1 + al / A;
      b.b0 = (1 + al * A) / a0;
      b.b1 = -2 * Math.cos(w) / a0;
      b.b2 = (1 - al * A) / a0;
      b.a2 = (1 - al / A) / a0;
    }
    /**
     * Starts the pulse envelopes of cylinder k, te seconds into the pulse.
     * @param {number} k Cylinder index.
     * @param {number} te Time since the pulse began [s].
     * @param {number} idec Decay rate of the pulse [1/s].
     * @param {number} irise Rise rate of the pulse [1/s].
     */
    fireUp(k, te, idec, irise) {
      if (this.hasLf) {
        this.e5[k] = Math.exp(-te * this.l5);
        this.e6[k] = Math.exp(-te * this.l6);
      }
      this.e1[k] = Math.exp(-te * idec);
      this.e2[k] = Math.exp(-te * (idec + irise));
      this.e3[k] = Math.exp(-te * 7500);
      this.e4[k] = Math.exp(-te * this.c4);
    }
    /** @return {number} The next output sample. */
    sample() {
      const dt = this.dt;
      const sr = this.sr;
      const n = this.n;
      this.rpm += (this.rpmT - this.rpm) * this.kR;
      this.thr += (this.thrT - this.thr) * this.kT;
      const thr = this.thr < 0 ? 0 : this.thr > 1 ? 1 : this.thr;
      const rpm = this.rpm < 300 ? 300 : this.rpm;
      const rn = rpm / this.redline;
      if (thr < 0.06) {
        this.sinceOff += dt;
      } else if (thr > 0.4) {
        this.sinceOff = 0;
      }
      const t15 = thr * Math.sqrt(thr);
      const fT = t15 / (t15 + 0.28 * rn * (1 - t15) + 1e-4);
      const fI = Math.min(0.2, 0.13 * this.idle / rpm);
      const fill = fT > fI ? fT : fI;
      this.ld += (fill - this.ld) * this.kL;
      this.heat += (fill - this.heat) * this.kH;
      const ld = this.ld;
      const nz = this.rnd() * 2 - 1;
      const nz2 = this.rnd() * 2 - 1;
      // tune.limHz: the hard limiter's clock.
      if (this.limHz > 0) {
        this.lfo += this.limHz * dt;
        if (this.lfo >= 1) this.lfo -= 1;
        this.lcut += ((this.cut > 0.5 && this.rpmT >= this.redline * 0.96 &&
                               this.lfo < this.limDuty ?
                           1 :
                           0) -
                      this.lcut) *
            0.004;
      }
      // tune.blip: the revs climbing fast with the throttle shut mean a
      // downshift.
      if (this.blip > 0) {
        // A downshift lifts the revs by 1.5 - 4 redlines a second; a jump (a
        // new voice, another rider in this slot) is far faster for a moment
        // (upMax: the fastest in the last 40 ms or so), not a gear.
        const up = (rpm - this.rPrev) * sr / this.redline;
        this.rPrev = rpm;
        this.upMax = Math.max(up, (this.upMax || 0) * this.kUp);
        if (this.blipT > 0) {
          this.blipT -= dt;
        } else if (up > 1.5 && this.upMax < 15 && thr < 0.1) {
          this.blipT = this.blipS;
          if (this.popT < 0) {
            this.popA = (0.8 + this.rnd() * 0.5) * this.popBig;
            this.popT = this.rnd() * 0.003;
          }
        }
      }

      // ---- Crank: every cylinder runs the same cycle, shifted by its place
      // in the firing order
      this.lph += this.kLope;
      if (this.lph >= 1) this.lph -= 1;
      let dph = rpm * (1 + this.wv + this.wl) / (120 * sr);
      if (this.limDrop > 0) dph *= 1 - this.limDrop * this.lcut;
      // tune.revTop: the voice revs higher than the rev counter at the top.
      if (this.revTop > 0) {
        const x = (rn - 0.35) / 0.65;
        const w = x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
        dph *= 1 + this.revTop * w;
      }
      const aa = this.aa;
      const lfOn = this.hasLf && aa;
      const fire = this.fire;
      const pp = this.pp;
      const stg = this.st;
      const tes = this.te;
      const e1 = this.e1;
      const e2 = this.e2;
      const e3 = this.e3;
      const e4 = this.e4;
      let ph = this.ph + dph;
      if (ph >= 1) {
        ph -= 1;
        this.cycle++;
      }
      this.ph = ph;
      let u = 0;
      let iq = 0;
      for (let k = 0; k < n; k++) {
        let p = ph - fire[k];
        if (p < 0) p += 1;
        const st = stg[k];
        // tune.aa: bring the running pulse to this sample before a new one
        // may start, so every pulse begins exactly on its curve.
        if (aa) {
          if (tes[k] >= 0) {
            e1[k] *= this.m1[k];
            e2[k] *= this.m2[k];
            e3[k] *= this.m3;
            e4[k] *= this.m4;
            if (lfOn) {
              this.e5[k] *= this.m5;
              this.e6[k] *= this.m6;
            }
          } else {
            const te = tes[k] + dt;
            tes[k] = te;
            if (te >= 0) {
              this.fireUp(
                  k, te, -Math.log(this.m1[k]) * sr,
                  -Math.log(this.m2[k] / this.m1[k]) * sr);
            }
          }
        }
        if (p < pp[k]) {
          stg[k] = 0;
          this.evo(k, p / dph, rn);
        } else if (st === 0 && p >= 0.3) {
          stg[k] = 1;
          this.tkE += (0.5 + this.rnd() * 0.5) * this.sq;
        } else if (st === 1 && p >= 0.56) {
          stg[k] = 2;
          this.tkE += (0.6 + this.rnd() * 0.6) * this.sq;
        } else if (st === 2 && p >= 0.8) {
          stg[k] = 3;
          this.ignite(k, fill, rn);
        }
        pp[k] = p;
        if (!aa) {
          if (tes[k] < 0) {
            const te = tes[k] + dt;
            tes[k] = te;
            if (te >= 0) {
              this.fireUp(
                  k, te, -Math.log(this.m1[k]) * sr,
                  -Math.log(this.m2[k] / this.m1[k]) * sr);
            }
          } else {
            e1[k] *= this.m1[k];
            e2[k] *= this.m2[k];
            e3[k] *= this.m3;
            e4[k] *= this.m4;
          }
        }
        if (tes[k] >= 0) {
          u += this.cA[k] * (e1[k] - e2[k]) + this.cC[k] * (e3[k] - e4[k]);
          if (lfOn) {
            u += this.cL[k] * (this.w5 * this.e5[k] - this.w6 * this.e6[k]);
          }
        }
        if (p > 0.02 && p < 0.3) {
          const x = (p - 0.02) * 3.5714;
          const s = 4 * x * (1 - x);
          u += this.cM[k] * s * s;
        }
        if (p > 0.27 && p < 0.53) {
          const x = (p - 0.27) * 3.8462;
          iq += 4 * x * (1 - x);
        }
      }
      u *= 1 + nz * this.vn * ld;
      if (this.popT >= 0) {
        this.popT -= dt;
        if (this.popT < 0) {
          this.popE = this.popA;
          if (this.bang > 0) {
            const a = this.popA * this.bang;
            this.b1 += a;
            this.b2 += a * 0.22;
          }
        }
      }
      if (this.popE > 0.003) {
        u += this.popE * (0.6 + this.popN * nz2);
        this.popE *= this.kPop;
      }

      // ---- From here on the same path as the single: waveguide, tailpipe,
      // intake, mechanics
      const m = this.m;
      const wi = this.wi;
      const hs = 1.07 - 0.12 * this.heat;
      const dA = this.dA * hs;
      const dB = this.dB * hs;
      const iA = dA | 0;
      const fA = dA - iA;
      const iB = dB | 0;
      const fB = dB - iB;
      const aF = this.aF;
      const aB = this.aB;
      const bF = this.bF;
      const bB = this.bB;
      const aFo = aF[(wi - iA) & m] * (1 - fA) + aF[(wi - iA - 1) & m] * fA;
      const aBo = aB[(wi - iA) & m] * (1 - fA) + aB[(wi - iA - 1) & m] * fA;
      const bFo = bF[(wi - iB) & m] * (1 - fB) + bF[(wi - iB - 1) & m] * fB;
      const bBo = bB[(wi - iB) & m] * (1 - fB) + bB[(wi - iB - 1) & m] * fB;
      this.vLP += (aBo - this.vLP) * this.kV;
      const r = this.rj;
      let inB = (1 + r) * aFo - r * bBo;
      this.mLP += (inB - this.mLP) * this.kM;
      inB = (inB + (this.mLP - inB) * this.pack) * 0.94;
      this.oLP += (bFo - this.oLP) * this.kO;
      const back = -this.ro * this.oLP;
      aF[wi] = u + this.rv * this.vLP;
      aB[wi] = r * aFo + (1 - r) * bBo;
      bF[wi] = inB;
      bB[wi] = back;
      this.wi = (wi + 1) & m;

      const q = bFo - back;
      this.dcE += (q - this.dcE) * this.kDC;
      const qh = q - this.dcE;
      this.sLP += (qh - this.sLP) * this.kS;
      let ex = qh - this.sLP * (1 - this.flat) +
          this.boomF.run(qh) * this.boom + this.midF.run(qh) * this.fill +
          (this.f1.run(qh) + this.f2.run(qh) * 1.2) * this.bark;
      ex += this.raspF.run(nz) * (q > 0 ? q : -0.3 * q) * this.rasp *
          (0.5 + 1.5 * ld);
      // tune.aa: the same soft clip, averaged between two samples: its
      // overtones no longer fold back as false tones.
      if (this.aa) {
        const x = ex * this.drive + 0.12;
        const ax = x < 0 ? -x : x;
        const F = ax + Math.log(1 + Math.exp(-2 * ax));
        const d = x - this.x1;
        ex = ((d > 1e-5 || d < -1e-5 ? (F - this.F1) / d :
                                       Math.tanh(0.5 * (x + this.x1))) -
              0.1194) *
            this.exh;
        this.x1 = x;
        this.F1 = F;
      } else {
        ex = (Math.tanh(ex * this.drive + 0.12) - 0.1194) * this.exh;
      }
      this.eLP += (ex - this.eLP) * this.kE;
      ex += (ex - this.eLP) * this.edge * this.ew;

      let inn = iq * this.norm *
          (nz2 * thr * (0.3 + 0.7 * rn) * this.inz - 0.25 - 0.75 * ld);
      inn = (this.boxF.run(inn) + this.runF.run(inn) * 1.3 +
             this.thF.run(inn) * this.thW) *
          this.intake * (0.3 + 0.7 * thr);

      let me = this.tkF.run(nz * this.tkE) * 0.5 +
          this.knF.run(nz2 * this.knE) * 0.6;
      this.tkE *= this.kTk;
      this.knE *= this.kKn;
      this.g1 += rpm * this.kG1;
      if (this.g1 >= 1) this.g1 -= 1;
      this.g2 += rpm * this.kG2;
      if (this.g2 >= 1) this.g2 -= 1;
      const wh = (Math.sin(6.2832 * this.g1) *
                      (0.65 + 0.35 * Math.sin(12.566 * ph + 1)) +
                  0.5 * Math.sin(6.2832 * this.g2)) *
          this.whine * rn * (0.35 + 0.65 * ld);
      this.hpM += (nz - this.hpM) * 0.3;
      me += (nz - this.hpM) * this.mh * rn;

      let out = ex + inn + me * this.mech + wh;
      this.dc += (out - this.dc) * this.kDC;
      out -= this.dc;
      if (this.cliff) {
        const v = this.k0 * out + this.k1 * this.kx1 + this.k2 * this.kx2 -
            this.ka1 * this.ky1 - this.ka2 * this.ky2;
        this.kx2 = this.kx1;
        this.kx1 = out;
        this.ky2 = this.ky1;
        this.ky1 = v;
        out = v;
      }
      if (this.dull > 0) {
        const x = 6.2832 *
            (this.dull +
             (this.topHz - this.dull) *
                 Math.min(1, 0.85 * ld * Math.sqrt(ld) + 0.15 * rn)) /
            sr;
        const a = x / (1 + x);
        this.d1 += (out - this.d1) * a;
        this.d2 += (this.d1 - this.d2) * a;
        out = this.d2;
      }
      if (this.b2 > 0.0005) {
        this.bhp += (nz2 - this.bhp) * 0.25;
        this.blp += (nz2 - this.blp) * this.kBl;
        out += (this.b1 + this.b2) *
            (this.bTone * (0.45 * nz2 + 0.9 * (nz2 - this.bhp)) +
             (1 - this.bTone) * 3 * this.blp);
        this.b1 *= this.kB1;
        this.b2 *= this.kB2;
      }
      this.lpO += (out - this.lpO) * this.kOut;
      let y0 = this.lpO;
      const eq = this.eq;
      for (let b = 0; b < eq.length; b++) {
        const q = eq[b];
        const v =
            q.b0 * y0 + q.b1 * q.x1 + q.b2 * q.x2 - q.b1 * q.y1 - q.a2 * q.y2;
        q.x2 = q.x1;
        q.x1 = y0;
        q.y2 = q.y1;
        q.y1 = v;
        y0 = v;
      }
      if (this.dip) {
        const q = this.dp;
        const v =
            q.b0 * y0 + q.b1 * q.x1 + q.b2 * q.x2 - q.b1 * q.y1 - q.a2 * q.y2;
        q.x2 = q.x1;
        q.x1 = y0;
        q.y2 = q.y1;
        q.y1 = v;
        y0 = v;
      }
      // tune.ceil: soft ceiling for pops and the sharpest edges.
      const o = y0 * this.gain;
      const a = o < 0 ? -o : o;
      // tune.peak: a soft ceiling for the loudest bangs alone, at that level;
      // the rest passes as it is.
      if (!this.lim) {
        if (!(this.pkC > 0) || a <= 0.75 * this.pkC) return o;
        const P = this.pkC;
        const y = 0.75 * P + 0.25 * P * Math.tanh((a - 0.75 * P) * 4 / P);
        return o < 0 ? -y : y;
      }
      if (!this.aa) {
        if (a <= 0.7) return o;
        const y = 0.7 + 0.25 * Math.tanh((a - 0.7) * 4);
        return o < 0 ? -y : y;
      }
      let G;
      if (a <= 0.7) {
        G = 0.5 * a * a;
      } else {
        const v = 4 * (a - 0.7);
        G = 0.245 + 0.7 * (a - 0.7) +
            0.0625 * (v + Math.log(1 + Math.exp(-2 * v)) - 0.6931472);
      }
      const d = o - this.o1;
      const mid = 0.5 * (o + this.o1);
      const am = mid < 0 ? -mid : mid;
      const y = d > 1e-5 || d < -1e-5 ?
          (G - this.G1) / d :
          am <= 0.7 ?
          mid :
          (mid < 0 ? -1 : 1) * (0.7 + 0.25 * Math.tanh((am - 0.7) * 4));
      this.o1 = o;
      this.G1 = G;
      return y;
    }
  }

  /**
   * Two-stroke multi-cylinder GP engine (engine.kind === 'twostroke', e.g. a
   * Honda NSR500 "Screamer" V4). Every cylinder fires once per 360 degree
   * crankshaft revolution (rpm / 60, twice the firing rate of a
   * four-stroke).
   *
   * Models: irregular "ring-ding-ding" misfiring at idle and on the
   * off-throttle overrun, sharp exhaust-port blowdown impulses, a short
   * high-reflection expansion chamber waveguide, thin-walled steel chamber
   * ring resonators, the RC-valve / powerband surge ("on the pipe" above
   * ~8,200 rpm), reed-valve intake snarl, and dry-clutch / straight-cut
   * primary gear mechanics.
   */
  class TwoStroke {
    /**
     * @param {number} sr Sample rate [Hz].
     */
    constructor(sr) {
      this.sr = sr;
      this.dt = 1 / sr;
      this.kind = 'twostroke';
      this.rpm = 2600;
      this.rpmT = 2600;
      this.thr = 0;
      this.thrT = 0;
      this.vol = 0;
      this.volT = 0;
      this.pan = 0;
      this.panT = 0;
      this.cut = 0;
      this.pop = 0;
      this.tc = 0;
      this.seed = 4915231 + Math.floor(Math.random() * 1e6);
      this.ph = 0;
      this.cycle = 0;
      this.sinceOff = 9;
      this.wv = 0;
      this.heat = 0.25;
      this.ld = 0.1;
      this.im = 1;
      this.g1 = 0;
      this.g2 = 0;
      this.clE = 0;
      this.knE = 0;
      const N = 1024;
      this.m = N - 1;
      this.wi = 0;
      this.aF = new Float32Array(N);
      this.aB = new Float32Array(N);
      this.bF = new Float32Array(N);
      this.bB = new Float32Array(N);
      this.vLP = 0;
      this.mLP = 0;
      this.oLP = 0;
      this.dcE = 0;
      this.hp1 = 0;
      this.hp2 = 0;
      this.dc = 0;
      this.lpO = 0;
      this.d1 = 0;
      this.d2 = 0;
      this.x1 = 0;
      this.F1 = 0;
      this.o1 = 0;
      this.G1 = 0;
      this.eLP = 0;
      this.hpM = 0;
      this.ring1 = new BP();
      this.ring2 = new BP();
      this.ring3 = new BP();
      this.bodyF = new BP();
      this.raspF = new BP();
      this.reedF = new BP();
      this.boxF = new BP();
      this.clF = new BP();
      this.config({});
    }
    /**
     * The voice's own random generator (an LCG).
     * @return {number} Uniform in 0..1.
     */
    rnd() {
      this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
      return this.seed / 4294967296;
    }
    /**
     * Applies an engine config: firing offsets (c.fire, fractions of a
     * revolution, default an even four), redline, idle, roughness and the
     * sound tune (c.tune; every tune value has a default).
     * @param {!Object} c The engine config.
     */
    config(c) {
      // g: a tune value or its default; k1: one-pole coefficient for f [Hz].
      const sr = this.sr;
      const t = c.tune || {};
      const g = (k, d) => (t[k] == null ? d : t[k]);
      const k1 = (f) => 1 - Math.exp(-6.2832 * f / sr);
      const fire = c.fire && c.fire.length ? c.fire : [0, 0.25, 0.5, 0.75];
      const n = fire.length;
      const F = () => new Float64Array(n);
      if (this.n !== n) {
        this.n = n;
        this.pp = F();
        this.te = F().fill(1);
        this.e1 = F();
        this.e2 = F();
        this.e3 = F();
        this.e4 = F();
        this.m1 = F();
        this.m2 = F();
        this.cA = F();
        this.cC = F();
        this.unb = F();
        this.skip = new Uint8Array(n);
      }
      this.fire = fire.slice();
      this.cg = fire.map((_, k) => (t.cg && t.cg[k] != null ? t.cg[k] : 1));
      this.hd = fire.map((_, k) => (t.hd && t.hd[k] != null ? t.hd[k] : 0));
      this.redline = c.redline || 13000;
      this.idle = c.idle || 2600;
      this.rough = c.rough == null ? 0.14 : c.rough;
      this.norm = g('norm', 1.8 / (n + 0.6));
      this.sq = 1 / Math.sqrt(n);
      // Expansion chamber waveguide: short header -> divergent / baffle belly
      // -> stinger.
      this.dA = Math.min(480, g('header', 0.00066) * sr);
      this.dB = Math.min(480, g('chamber', 0.00078) * sr);
      this.rj = -g('step', 0.44);
      this.ro = g('tail', 0.87);
      this.rv = g('portRef', 0.78);
      this.pack = g('pack', 0.22);
      this.tau = g('pulse', 0.00042);
      this.crack = g('crack', 1.15);
      this.jit = g('jitter', 0.000045);
      this.pbStart = g('pbStart', 0.56);
      this.pbEnd = g('pbEnd', 0.80);
      this.ringAmt = g('ring', 1.15);
      this.bodyAmt = g('body', 0.85);
      this.rasp = g('rasp', 0.42);
      this.intake = g('intake', 0.65);
      this.mech = g('mech', 0.28);
      this.whine = g('whine', 0.022);
      this.clutch = g('clutch', 0.22);
      this.drive = g('drive', 2.4);
      this.edge = g('edge', 1.35);
      this.gain = g('gain', 0.85);
      this.dull = g('dullHz', 2200);
      this.topHz = g('top', 11500);
      // Thin-walled steel chamber resonators (the metallic "ring-ding" and
      // the screaming upper mids).
      this.ring1.set(g('ring1Hz', 1160), g('ring1Q', 5.0), sr);
      this.ring2.set(g('ring2Hz', 2240), g('ring2Q', 5.6), sr);
      this.ring3.set(g('ring3Hz', 3550), g('ring3Q', 4.6), sr);
      this.bodyF.set(g('bodyHz', 680), g('bodyQ', 1.8), sr);
      this.raspF.set(g('raspHz', 2600), 0.7, sr);
      this.reedF.set(g('reedHz', 840), 2.1, sr);
      this.boxF.set(g('boxHz', 340), 1.9, sr);
      this.clF.set(2900, 3.2, sr);
      this.kR = 1 - Math.exp(-1 / (0.0045 * sr));
      this.kT = 1 - Math.exp(-1 / (0.0042 * sr));
      this.kL = 1 - Math.exp(-1 / (0.014 * sr));
      this.kH = 1 - Math.exp(-1 / (1.1 * sr));
      this.kV = k1(6800);
      this.kM = k1(3200);
      this.kO = k1(2600);
      this.kHP = k1(g('hpHz', 225));
      this.kDC = k1(25);
      this.kOut = k1(this.topHz);
      this.kE = k1(g('edgeHz', 2400));
      this.m3 = Math.exp(-9500 / sr);
      this.m4 = Math.exp(-52000 / sr);
      this.kCl = Math.exp(-1 / (0.0018 * sr));
      this.kKn = Math.exp(-1 / (0.0014 * sr));
      this.kG1 = g('gearN', 34) / (60 * sr);
      this.kG2 = 19 / (60 * sr);
    }
    /**
     * Starts cylinder k's blowdown envelopes te seconds into its pulse.
     * @param {number} k Cylinder index.
     * @param {number} te Time since the pulse began [s].
     * @param {number} idec Decay rate [1/s].
     * @param {number} irise Rise rate [1/s].
     */
    fireUp(k, te, idec, irise) {
      this.e1[k] = Math.exp(-te * idec);
      this.e2[k] = Math.exp(-te * (idec + irise));
      this.e3[k] = Math.exp(-te * 9500);
      this.e4[k] = Math.exp(-te * 52000);
    }
    /**
     * Cylinder k's exhaust port opens: decides whether it fired (ignition
     * cut, traction control, misfires at idle and on the overrun) and sets
     * up its blowdown pulse.
     * @param {number} k Cylinder index.
     * @param {number} frac Where in the current sample the port opened
     *     (0..1 of a sample).
     * @param {number} fill Cylinder fill, 0..1.
     * @param {number} rn Revs as a share of the redline.
     * @param {number} pb Powerband ("on the pipe"), 0..1.
     * @param {number} thr Throttle, 0..1.
     */
    evo(k, frac, fill, rn, pb, thr) {
      const sr = this.sr;
      // Two-stroke irregular firing at idle and on the off-throttle overrun
      // ("four-stroking", an aggressive ring-ding-bap-ding).
      const lim = this.rpmT >= this.redline * 0.985;
      const off = thr < 0.08 ? 1 : thr < 0.22 ? 1 - (thr - 0.08) / 0.14 : 0;
      // Off throttle at speed / revs.
      const ovr = off * Math.max(0, Math.min(1, (rn - 0.22) / 0.45));
      const hot = Math.exp(-this.sinceOff / 2.2);
      let A = 0;
      let snap = 0;
      if ((this.cut > 0.5 && (!lim || ((this.cycle + k) & 1) === 0)) ||
          (this.tc > 0 && this.rnd() < this.tc * TC_SKIP)) {
        this.unb[k] = Math.min(2, this.unb[k] + 0.5 + fill);
      } else {
        // Chance that a cylinder fires: ~100 % under throttle, irregular
        // staccato clusters at idle and on the hot overrun.
        const fireP = off > 0 ?
            (0.28 + 0.22 * this.im + 0.34 * Math.min(1, this.unb[k])) *
                (1 - 0.32 * ovr) :
            1;
        if (off === 0 || this.rnd() < fireP || this.skip[k] >= 4) {
          const loaded = 0.28 + 0.72 * Math.pow(fill, 0.72);
          const bonus =
              this.unb[k] > 0.2 ? 1 + 0.52 * Math.min(1.4, this.unb[k]) : 1;
          // Hot overrun pings: sporadic, sharp, metallic detonations /
          // after-fires into the hot expansion chambers.
          const ovrHit = ovr > 0 ?
              (0.45 + 0.75 * hot + (this.rnd() < 0.28 * hot ? 0.65 : 0)) * ovr :
              0;
          const ringBoost = off > 0.5 ? 1.25 : 1;
          A = (loaded * bonus * ringBoost + ovrHit) *
              (1 + (this.rnd() - 0.5) * 2 * this.rough * (1.45 - 0.7 * fill)) *
              this.cg[k];
          A *= 1 + 0.38 * pb;
          snap = ovrHit * (0.9 + 0.7 * this.rnd());
          this.unb[k] = 0;
          this.skip[k] = 0;
        } else {
          // Even on a skipped cycle at high rpm the piston still pumps a
          // hollow pressure wave through the open chamber.
          if (ovr > 0.05) A = (0.16 + 0.22 * rn) * ovr * this.cg[k];
          this.unb[k] =
              Math.min(2.2, this.unb[k] + 0.38 + 0.25 * fill + 0.22 * ovr);
          this.skip[k]++;
        }
      }
      const f = fill;
      const te = frac * this.dt - this.rnd() * this.jit - this.hd[k];
      // Sharper, shorter blowdown pulse in the powerband and on hot overrun
      // pings.
      const tauK = this.tau * (1.16 - 0.36 * f - 0.18 * pb - 0.24 * ovr);
      const idec = 1 / Math.max(0.00016, tauK);
      const irise = 1 /
          (0.00017 - 0.00010 * Math.min(1, f * 1.1 + 0.35 * pb + 0.45 * ovr));
      this.cA[k] = A * 1.3 * this.norm;
      this.cC[k] = (A * (0.28 + 0.72 * f) * (0.45 + 1.15 * pb) + snap * 1.35) *
          this.crack * this.norm;
      this.m1[k] = Math.exp(-idec / sr);
      this.m2[k] = Math.exp(-(idec + irise) / sr);
      this.te[k] = te;
      if (te >= 0) this.fireUp(k, te, idec, irise);
      this.knE += A * (0.15 + 0.5 * f + 0.35 * ovr) * this.sq;
    }
    /**
     * Renders the next sample.
     * @return {number} The engine's output sample (mono).
     */
    sample() {
      const dt = this.dt;
      const sr = this.sr;
      const n = this.n;
      this.rpm += (this.rpmT - this.rpm) * this.kR;
      this.thr += (this.thrT - this.thr) * this.kT;
      const thr = this.thr < 0 ? 0 : this.thr > 1 ? 1 : this.thr;
      const rpm = this.rpm < 600 ? 600 : this.rpm;
      const rn = rpm / this.redline;
      if (thr < 0.06) {
        this.sinceOff += dt;
      } else if (thr > 0.35) {
        this.sinceOff = 0;
      }
      const t13 = thr * Math.pow(thr, 0.35);
      const fT = t13 / (t13 + 0.22 * rn * (1 - t13) + 1e-4);
      const fI = Math.min(0.24, 0.17 * this.idle / rpm);
      const fill = fT > fI ? fT : fI;
      this.ld += (fill - this.ld) * this.kL;
      this.heat += (fill - this.heat) * this.kH;
      const ld = this.ld;
      const nz = this.rnd() * 2 - 1;
      const nz2 = this.rnd() * 2 - 1;
      const ovr = (thr < 0.08     ? 1 :
                       thr < 0.22 ? 1 - (thr - 0.08) / 0.14 :
                                    0) *
          Math.max(0, Math.min(1, (rn - 0.22) / 0.45));
      // Powerband ("on the pipe"): the RC valve opens and the expansion
      // chamber hits acoustic resonance.
      const pbX =
          (rn - this.pbStart) / Math.max(0.05, this.pbEnd - this.pbStart);
      const pbR = pbX < 0 ? 0 : pbX > 1 ? 1 : pbX * pbX * (3 - 2 * pbX);
      const pb = pbR * Math.min(1, thr * 2.2);

      // ---- 360 degree two-stroke crank cycle (every cylinder fires once per
      // revolution).
      const dph = rpm * (1 + this.wv) / (60 * sr);
      let ph = this.ph + dph;
      if (ph >= 1) {
        ph -= 1;
        this.cycle++;
        let im = 1 - (rpm - this.idle) / (this.idle * 0.65);
        im = thr > 0.1 || im < 0 ? 0 : im > 1 ? 1 : im;
        this.im = im;
        this.wv = this.wv * 0.72 + (this.rnd() - 0.5) * 0.055 * im;
        // Dry clutch chatter at idle.
        if (im > 0.3 && this.rnd() < 0.45) {
          this.clE += (0.4 + 0.6 * this.rnd()) * im;
        }
      }
      this.ph = ph;

      let u = 0;
      let iq = 0;
      const fire = this.fire;
      const pp = this.pp;
      const tes = this.te;
      const e1 = this.e1;
      const e2 = this.e2;
      const e3 = this.e3;
      const e4 = this.e4;
      for (let k = 0; k < n; k++) {
        let p = ph - fire[k];
        if (p < 0) p += 1;
        if (tes[k] >= 0) {
          e1[k] *= this.m1[k];
          e2[k] *= this.m2[k];
          e3[k] *= this.m3;
          e4[k] *= this.m4;
        } else {
          const te = tes[k] + dt;
          tes[k] = te;
          if (te >= 0) {
            this.fireUp(
                k, te, -Math.log(this.m1[k]) * sr,
                -Math.log(this.m2[k] / this.m1[k]) * sr);
          }
        }
        if (p < pp[k]) this.evo(k, p / dph, fill, rn, pb, thr);
        pp[k] = p;
        if (tes[k] >= 0) {
          u += this.cA[k] * (e1[k] - e2[k]) + this.cC[k] * (e3[k] - e4[k]);
        }
        // Scavenging flow while the exhaust port is uncovered, plus the
        // crankcase reed-valve intake pulse.
        if (p > 0.03 && p < 0.28) {
          const x = (p - 0.03) * 4.0;
          const s = 4 * x * (1 - x);
          u += (0.04 + 0.09 * ld + 0.07 * pb + 0.07 * ovr) * this.norm * s * s;
        }
        if (p > 0.45 && p < 0.82) {
          const x = (p - 0.45) * 2.7027;
          iq += 4 * x * (1 - x);
        }
      }
      u *= 1 + nz * (0.14 + 0.34 * ld + 0.25 * pb + 0.28 * ovr);

      // ---- Expansion chamber waveguide. Hotter gas in the powerband
      // shortens the effective pipe length -> higher resonance.
      const m = this.m;
      const wi = this.wi;
      const hs = 1.08 - 0.16 * this.heat - 0.06 * pb;
      const dA = this.dA * hs;
      const dB = this.dB * hs;
      const iA = dA | 0;
      const fA = dA - iA;
      const iB = dB | 0;
      const fB = dB - iB;
      const aF = this.aF;
      const aB = this.aB;
      const bF = this.bF;
      const bB = this.bB;
      const aFo = aF[(wi - iA) & m] * (1 - fA) + aF[(wi - iA - 1) & m] * fA;
      const aBo = aB[(wi - iA) & m] * (1 - fA) + aB[(wi - iA - 1) & m] * fA;
      const bFo = bF[(wi - iB) & m] * (1 - fB) + bF[(wi - iB - 1) & m] * fB;
      const bBo = bB[(wi - iB) & m] * (1 - fB) + bB[(wi - iB - 1) & m] * fB;
      this.vLP += (aBo - this.vLP) * this.kV;
      const r = this.rj;
      let inB = (1 + r) * aFo - r * bBo;
      this.mLP += (inB - this.mLP) * this.kM;
      inB = (inB + (this.mLP - inB) * this.pack) * 0.96;
      this.oLP += (bFo - this.oLP) * this.kO;
      const back = -this.ro * this.oLP;
      aF[wi] = u + this.rv * this.vLP;
      aB[wi] = r * aFo + (1 - r) * bBo;
      bF[wi] = inB;
      bB[wi] = back;
      this.wi = (wi + 1) & m;

      // ---- Stinger radiation: 2nd-order high-pass (lean low end) plus the
      // thin-wall steel chamber ring resonators.
      const q = bFo - back;
      this.dcE += (q - this.dcE) * this.kDC;
      const q0 = q - this.dcE;
      this.hp1 += (q0 - this.hp1) * this.kHP;
      const q1 = q0 - this.hp1 * 0.86;
      this.hp2 += (q1 - this.hp2) * this.kHP;
      const qh = q1 - this.hp2 * 0.55;
      const rMix = this.ring1.run(qh) * (1.05 + 0.45 * (1 - thr) + 0.45 * ovr) +
          this.ring2.run(qh) * (0.95 + 0.55 * pb + 0.55 * ovr) +
          this.ring3.run(qh) * (0.55 + 0.85 * pb + 0.45 * ovr);
      let ex = qh * (0.9 + 0.4 * pb + 0.35 * ovr) +
          this.bodyF.run(qh) * this.bodyAmt * (0.65 + 0.5 * ld + 0.35 * ovr) +
          rMix * this.ringAmt;
      ex += this.raspF.run(nz) * (q > 0 ? q : -0.4 * q) * this.rasp *
          (0.4 + 1.2 * ld + 0.9 * pb + 0.75 * ovr);

      // Anti-aliased asymmetric soft clip: the searing two-stroke scream in
      // the powerband and a crisp overrun snap, without aliasing.
      const drv = this.drive * (0.72 + 0.65 * ld + 0.55 * pb + 0.48 * ovr);
      const x = ex * drv + 0.16;
      const ax = x < 0 ? -x : x;
      const Fv = ax + Math.log(1 + Math.exp(-2 * ax));
      const dx = x - this.x1;
      ex = (dx > 1e-5 || dx < -1e-5 ? (Fv - this.F1) / dx :
                                      Math.tanh(0.5 * (x + this.x1))) -
          0.1586;
      this.x1 = x;
      this.F1 = Fv;
      this.eLP += (ex - this.eLP) * this.kE;
      ex += (ex - this.eLP) * this.edge * (0.45 + 0.85 * pb + 0.55 * ovr);

      // ---- Reed-valve intake snarl.
      let inn = iq * this.norm *
          (nz2 * thr * (0.35 + 0.65 * rn) * 0.7 - 0.25 - 0.65 * ld);
      inn = (this.boxF.run(inn) * 0.8 + this.reedF.run(inn) * 1.2) *
          this.intake * (0.2 + 0.8 * thr);

      // ---- Mechanics: dry clutch chatter at idle plus straight-cut primary
      // gear whine.
      let me =
          this.clF.run(nz * this.clE) * this.clutch + nz2 * this.knE * 0.12;
      this.clE *= this.kCl;
      this.knE *= this.kKn;
      this.g1 += rpm * this.kG1;
      if (this.g1 >= 1) this.g1 -= 1;
      this.g2 += rpm * this.kG2;
      if (this.g2 >= 1) this.g2 -= 1;
      const wh = (Math.sin(6.2832 * this.g1) * 0.7 +
                  Math.sin(6.2832 * this.g2) * 0.4) *
          this.whine * rn * (0.35 + 0.65 * ld + 0.45 * ovr);
      this.hpM += (nz - this.hpM) * 0.3;
      me += (nz - this.hpM) * 0.04 * rn;

      let out = ex + inn + me * this.mech + wh;
      this.dc += (out - this.dc) * this.kDC;
      out -= this.dc;
      if (this.dull > 0) {
        const fc = this.dull +
            (this.topHz - this.dull) *
                Math.min(1, 0.55 * ld + 0.45 * pb + 0.58 * ovr + 0.2 * rn);
        const w = 6.2832 * fc / sr;
        const a = w / (1 + w);
        this.d1 += (out - this.d1) * a;
        this.d2 += (this.d1 - this.d2) * a;
        out = this.d2;
      }
      this.lpO += (out - this.lpO) * this.kOut;
      const o = this.lpO * this.gain * (0.76 + 0.24 * ld + 0.16 * pb);
      const ao = o < 0 ? -o : o;
      let Gv;
      if (ao <= 0.72) {
        Gv = 0.5 * ao * ao;
      } else {
        const v = 4 * (ao - 0.72);
        Gv = 0.2592 + 0.72 * (ao - 0.72) +
            0.0625 * (v + Math.log(1 + Math.exp(-2 * v)) - 0.6931472);
      }
      const d0 = o - this.o1;
      const mid = 0.5 * (o + this.o1);
      const am = mid < 0 ? -mid : mid;
      const y = d0 > 1e-5 || d0 < -1e-5 ?
          (Gv - this.G1) / d0 :
          am <= 0.72 ?
          mid :
          (mid < 0 ? -1 : 1) * (0.72 + 0.25 * Math.tanh((am - 0.72) * 4));
      this.o1 = o;
      this.G1 = Gv;
      return y;
    }
  }

  // Biquad filters (state in the object, RBJ cookbook coefficients) and
  // fractional delay lines for the Boxer, as in its C++ original.
  const BQ = () =>
      ({b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0});
  const bqRun = (q, x) => {
    const y = q.b0 * x + q.b1 * q.x1 + q.b2 * q.x2 - q.a1 * q.y1 - q.a2 * q.y2;
    q.x2 = q.x1;
    q.x1 = x;
    q.y2 = q.y1;
    q.y1 = y;
    return y;
  };
  const bqBand = (q, f, Q, sr) => {
    f = Math.max(15, Math.min(f, sr * 0.44));
    const w0 = 6.283185307179586 * f / sr;
    const al = Math.sin(w0) / (2 * Q);
    const a0 = 1 + al;
    q.b0 = al / a0;
    q.b1 = 0;
    q.b2 = -al / a0;
    q.a1 = (-2 * Math.cos(w0)) / a0;
    q.a2 = (1 - al) / a0;
  };
  const bqLow = (q, f, Q, sr) => {
    f = Math.max(20, Math.min(f, sr * 0.44));
    const w0 = 6.283185307179586 * f / sr;
    const cw = Math.cos(w0);
    const sw = Math.sin(w0);
    const al = sw / (2 * Q);
    const a0 = 1 + al;
    q.b0 = ((1 - cw) * 0.5) / a0;
    q.b1 = (1 - cw) / a0;
    q.b2 = q.b0;
    q.a1 = (-2 * cw) / a0;
    q.a2 = (1 - al) / a0;
  };
  const bqHigh = (q, f, Q, sr) => {
    f = Math.max(15, Math.min(f, sr * 0.44));
    const w0 = 6.283185307179586 * f / sr;
    const cw = Math.cos(w0);
    const sw = Math.sin(w0);
    const al = sw / (2 * Q);
    const a0 = 1 + al;
    q.b0 = ((1 + cw) * 0.5) / a0;
    q.b1 = -(1 + cw) / a0;
    q.b2 = q.b0;
    q.a1 = (-2 * cw) / a0;
    q.a2 = (1 - al) / a0;
  };
  const bqPeak = (q, f, Q, db, sr) => {
    f = Math.max(20, Math.min(f, sr * 0.44));
    const A = Math.pow(10, db / 40);
    const w0 = 6.283185307179586 * f / sr;
    const cw = Math.cos(w0);
    const sw = Math.sin(w0);
    const al = sw / (2 * Q);
    const a0 = 1 + al / A;
    q.b0 = (1 + al * A) / a0;
    q.b1 = (-2 * cw) / a0;
    q.b2 = (1 - al * A) / a0;
    q.a1 = q.b1;
    q.a2 = (1 - al / A) / a0;
  };
  const DL = (n) => ({b: new Float64Array(n), m: n - 1, w: 0});
  const dlW = (d, x) => {
    d.b[d.w] = x;
    d.w = (d.w + 1) & d.m;
  };
  const dlR = (d, ds) => {
    if (ds < 1) ds = 1;
    if (ds > d.m - 2) ds = d.m - 2;
    const i0 = ds | 0;
    const fr = ds - i0;
    const s0 = d.b[(d.w - 1 - i0) & d.m];
    const s1 = d.b[(d.w - 2 - i0) & d.m];
    return s0 + fr * (s1 - s0);
  };
  /**
   * Boxer twin (engine.kind === 'boxer'): the R 1250 GS synth
   * (tools/sound/r1250gs/gen_r1250gs.cpp, R1250GSSynth), ported line by
   * line: the same filters, noise, envelopes and waveguide in the same
   * order, so at the C++'s rate and seed it gives the C++'s reference
   * output back sample for sample (tools/sound/terra.check.js).
   *
   * Two cylinders fire 360 degrees apart (0 and 0.5 of the 720 degree
   * cycle), a little different left and right; broad blowdown pulses plus
   * the piston's pumping wave, a 2-in-1 header, pre-silencer and oval
   * muffler waveguide, formants at 70 / 128 / 255 / 485 / 1050 / 1920 Hz,
   * the ShiftCam switch near 4900 rpm, the exhaust flap, the airbox, a
   * little valve train, overrun burble and pops, and a natural roll-off that
   * opens with load. It runs at the voice's own rate times tune.os (the C++
   * runs at 4 x 48 kHz; os 1 at 48 kHz is close and a quarter of the work,
   * terra.check.js measures how close).
   *
   * The game drives it like the others: rpmT / thrT each block, cut
   * (quick-shifter, limiter: every other cylinder at the redline), tc
   * (single sparks left out), pop (an afterfire). Output: the C++'s left and
   * right summed to mono, its master soft clip, times tune.gain.
   */
  class Boxer {
    /**
     * @param {number} sr Output sample rate [Hz].
     */
    constructor(sr) {
      this.outSr = sr;
      this.kind = 'boxer';
      this.rpm = 1100;
      this.rpmT = 1100;
      this.thr = 0;
      this.thrT = 0;
      this.vol = 0;
      this.volT = 0;
      this.pan = 0;
      this.panT = 0;
      this.cut = 0;
      this.pop = 0;
      this.tc = 0;
      // Each voice has its own noise: four TERRAs in a race are four engines,
      // not one. tools/sound/terra.check.js passes the reference seed
      // (tune.seed).
      this.seed = (0x51A7F31D + Math.floor(Math.random() * 1e6)) >>> 0;
      this.os = 0;
      this.config({});
    }
    /**
     * The voice's own random generator (an LCG, as in the C++).
     * @return {number} Uniform in 0..1.
     */
    rnd() {
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      return this.seed / 4294967296;
    }
    /**
     * @return {number} Uniform in -1..1.
     */
    bi() {
      return this.rnd() * 2 - 1;
    }
    /**
     * @return {number} Roughly Gaussian noise (sum of four uniforms), mean 0.
     */
    gauss() {
      return this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2;
    }
    /**
     * Applies redline, idle and the tune (gain, seed, os: the oversampling
     * factor).
     * @param {!Object} c The engine config.
     */
    config(c) {
      const t = c.tune || {};
      const os = Math.max(1, Math.round(t.os || 1));
      this.redline = c.redline || 9000;
      this.idleRpm = c.idle || 1100;
      this.gain = t.gain == null ? 1 : t.gain;
      if (t.seed != null) this.seed = t.seed >>> 0;
      // The state is built once per rate: a new config keeps the running
      // engine.
      if (os === this.os) return;
      this.os = os;
      const sr = this.sr = this.outSr * os;
      this.dt = 1 / sr;
      // Live control state (R1250GSSynth's members, same names where they
      // fit).
      this.cRpm = this.rpm;
      this.cThr = 0;
      this.load = 0.16;
      this.shiftCam = 0;
      this.flapOpen = 0.15;
      this.exhaustHeat = 0.30;
      this.sinceOff = 5;
      this.unburnt = 0;
      this.crank = 0;
      this.cycle = 0;
      this.idleWander = 0;
      this.lope = 0;
      this.fireOff = [0, 0.5];
      this.cgWOT = [1.00, 0.87];
      this.cgIdle = [1.00, 0.89];
      this.hdSec = [0.00042, 0.00078];
      this.pph = [0, 0];
      this.stage = [0, 0];
      this.cAmp = [0.28, 0.25];
      this.cFill = [0.16, 0.16];
      this.e1 = [0, 0];
      this.e2 = [0, 0];
      this.e3 = [0, 0];
      this.e4 = [0, 0];
      this.m1 = [0.99, 0.99];
      this.m2 = [0.98, 0.98];
      this.cA = [0, 0];
      this.cC = [0, 0];
      this.jet = [0, 0];
      this.prim = [DL(1024 * os), DL(1024 * os)];
      this.midF = DL(4096 * os);
      this.midB = DL(4096 * os);
      this.silF = DL(4096 * os);
      this.silB = DL(4096 * os);
      this.vLP = 0;
      this.mLP = 0;
      this.oLP = 0;
      this.dcEx = 0;
      this.popTimer = -1;
      this.popAmp = 0;
      this.popEnv = 0;
      this.burble = 0;
      this.tickEnv = 0;
      this.knockEnv = 0;
      this.m3 = Math.exp(-2400 / sr);
      this.m4 = Math.exp(-10500 / sr);
      const F = {};
      for (const k
               of ['sub', 'pre', 'oval', 'bark', 'cam', 'bite', 'mud', 'hp',
                   'tL', 'tM', 'tH', 'pL', 'pM', 'aL', 'aM', 'aS', 'tick',
                   'thud', 'lp1', 'lp2', 'aa1', 'aa2']) {
        F[k] = BQ();
      }
      this.f = F;
      bqBand(F.sub, 70, 0.95, sr);
      bqBand(F.pre, 128, 1.15, sr);
      bqBand(F.oval, 255, 1.10, sr);
      bqBand(F.bark, 485, 1.05, sr);
      bqBand(F.cam, 1050, 1.00, sr);
      bqBand(F.bite, 1920, 1.00, sr);
      bqPeak(F.mud, 260, 1.10, -4.5, sr);
      bqHigh(F.hp, 36, 0.707, sr);
      bqBand(F.tL, 165, 0.85, sr);
      bqBand(F.tM, 560, 0.85, sr);
      bqBand(F.tH, 1450, 0.85, sr);
      bqBand(F.pL, 112, 1.20, sr);
      bqBand(F.pM, 330, 1.15, sr);
      bqBand(F.aL, 165, 1.15, sr);
      bqBand(F.aM, 430, 1.15, sr);
      bqBand(F.aS, 980, 1.05, sr);
      bqBand(F.tick, 2100, 1.40, sr);
      bqBand(F.thud, 420, 1.15, sr);
      bqLow(F.lp1, 2400, 0.707, sr);
      bqLow(F.lp2, 3200, 0.707, sr);
      // The C++'s anti-alias pair per ear at 14 kHz, before it keeps every
      // os-th sample.
      bqLow(F.aa1, 14000, 0.5412, sr);
      bqLow(F.aa2, 14000, 1.3066, sr);
      this.aaR1 = BQ();
      this.aaR2 = BQ();
      bqLow(this.aaR1, 14000, 0.5412, sr);
      bqLow(this.aaR2, 14000, 1.3066, sr);
      this.dcL = 0;
      this.dcR = 0;
      this.pdX = 0;
      this.pdF = 0;
      this.pk0 = 0;
      this.pk1 = 0;
      this.pk2 = 0;
      this.kRpm = 1 - Math.exp(-1 / (0.0075 * sr));
      this.kThr = 1 - Math.exp(-1 / (0.0060 * sr));
      this.kLoad = 1 - Math.exp(-1 / (0.020 * sr));
      this.kHeat = 1 - Math.exp(-1 / (0.90 * sr));
      this.kCam = 1 - Math.exp(-1 / (0.055 * sr));
      this.kFlap = 1 - Math.exp(-1 / (0.040 * sr));
      this.kJet = Math.exp(-1 / (0.0045 * sr));
      this.kBurb = Math.exp(-1 / (0.022 * sr));
      this.kPop = Math.exp(-1 / (0.0055 * sr));
      this.kTick = Math.exp(-1 / (0.0012 * sr));
      this.kKnock = Math.exp(-1 / (0.0026 * sr));
      this.kDC = 1 - Math.exp(-6.283185307179586 * 18 / sr);
      this.kO = 1 - Math.exp(-6.283185307179586 * 460 / sr);
      this.lpN = 0;
      this.L = 0;
      this.R = 0;
    }
    /**
     * Anti-aliased tanh soft clip (first-order antiderivative form).
     * @param {number} x Input sample.
     * @return {number} Clipped sample.
     */
    aaTanh(x) {
      const ax = x < 0 ? -x : x;
      const F = ax + Math.log(1 + Math.exp(-2 * ax));
      const d = x - this.pdX;
      const y = (d > 1e-5 || d < -1e-5) ? (F - this.pdF) / d :
                                          Math.tanh(0.5 * (x + this.pdX));
      this.pdX = x;
      this.pdF = F;
      return y;
    }
    /**
     * Turbulence noise: white noise through three one-pole stages (pinkish).
     * @return {number} The next noise sample.
     */
    turb() {
      const w = this.bi();
      this.pk0 = 0.99765 * this.pk0 + w * 0.0990460;
      this.pk1 = 0.96300 * this.pk1 + w * 0.2965164;
      this.pk2 = 0.57000 * this.pk2 + w * 1.0526913;
      return (this.pk0 + this.pk1 + this.pk2 + w * 0.1848) * 0.18;
    }
    /**
     * Cylinder k's ignition: an ignition cut, a traction-control skip, an
     * overrun misfire or a normal burn; sets the strength of its charge.
     * @param {number} k Cylinder index.
     * @param {number} fill Cylinder fill, 0..1.
     * @param {number} rn Revs as a share of the redline.
     */
    ignite(k, fill, rn) {
      const rpm = this.cRpm;
      const thr = this.cThr;
      const idle = this.idleRpm;
      if (k === 0) {
        let im = 1 - (rpm - idle) / (idle * 0.75);
        im = (thr > 0.12 || im < 0) ? 0 : (im > 1 ? 1 : im);
        this.idleWander = this.idleWander * 0.82 + this.bi() * 0.020 * im;
      }
      const atRedline = rpm >= this.redline * 0.965;
      let cutThis = false;
      if (this.igCut) {
        cutThis = !atRedline ? true : ((this.cycle + k) % 2) === 0;
      }
      if (!cutThis && this.tc > 0 && this.tcRnd < this.tc * TC_SKIP) {
        cutThis = true;
      }
      const lb = Math.min(1, fill * 1.30);
      const cG = this.cgIdle[k] + (this.cgWOT[k] - this.cgIdle[k]) * lb;
      let A = 0;
      if (cutThis) {
        A = 0.07 * cG;
        this.unburnt = Math.min(2.4, this.unburnt + (0.45 + fill) * 0.55);
      } else if (thr < 0.045 && rn > 0.18) {
        const sc = 1 + this.bi() * 0.14;
        A = (0.19 + 0.09 * (1 - 0.4 * rn)) * cG * sc;
        this.unburnt = Math.min(1.8, this.unburnt + 0.15);
      } else {
        const rs = 0.095 + 0.055 * (1 - fill);
        A = (0.32 + 0.68 * Math.pow(fill, 0.70)) * (1 + this.gauss() * rs) * cG;
        const im = Math.max(0, 1 - (rpm - idle) / (idle * 0.85));
        if (im > 0.1 && thr < 0.08) {
          A *= 1 +
              0.08 * im *
                  Math.sin(
                      6.283185307179586 * this.lope + k * 3.141592653589793);
        }
        if (this.unburnt > 0.30) A *= 1 + 0.34 * Math.min(1.1, this.unburnt);
        this.unburnt *= 0.25;
      }
      this.cAmp[k] = Math.max(0.05, A);
      this.cFill[k] = fill;
      this.knockEnv += this.cAmp[k] * (0.28 + 0.72 * fill) * (0.50 - 0.25 * rn);
    }
    /**
     * Cylinder k's exhaust valve opens: sets up its blowdown pulse and port
     * jet and, on the overrun, burble and pops.
     * @param {number} k Cylinder index.
     * @param {number} frac Where in the current step the valve opened (0..1
     *     of a step).
     * @param {number} rn Revs as a share of the redline.
     */
    openEx(k, frac, rn) {
      const sr = this.sr;
      const A = this.cAmp[k];
      const f = this.cFill[k];
      const te = Math.max(0, Math.min(1, frac)) * this.dt;
      const g = 1 - f;
      const soft = 1 + 2.8 * g * g;
      const tau = (0.0072 / (1 + 2.85 * rn)) * (0.94 + 0.12 * this.rnd());
      const idec = 1 / (tau * (1.15 - 0.30 * f));
      const irise = 1 /
          ((0.00185 - 0.00110 * Math.min(1, f * 1.20)) / (1 + 1.8 * rn) * soft);
      const norm = 0.44;
      this.cA[k] = A * (1.38 - 0.30 * rn) * norm;
      this.cC[k] = A * (0.22 + 0.78 * f * f) *
          (0.68 + 0.58 * this.flapOpen + 0.38 * this.shiftCam) * norm;
      this.m1[k] = Math.exp(-idec / sr);
      this.m2[k] = Math.exp(-(idec + irise) / sr);
      this.e1[k] = this.e1[k] * 0.20 + Math.exp(-te * idec);
      this.e2[k] = this.e2[k] * 0.20 + Math.exp(-te * (idec + irise));
      this.e3[k] = Math.exp(-te * 2400);
      this.e4[k] = Math.exp(-te * 10500);
      this.jet[k] =
          (0.20 + 0.58 * A) * (0.35 + 0.55 * rn + 0.20 * this.flapOpen);
      if ((this.cThr < 0.05 || this.igCut) && this.unburnt > 0.24) {
        const hot = Math.exp(-this.sinceOff / 2.2);
        const band = Math.max(0, Math.min(1, (rn - 0.14) / 0.22));
        const r = this.rnd();
        if (r < (0.26 + 0.30 * hot) * band) {
          this.burble = Math.max(
              this.burble, (0.09 + 0.12 * this.rnd()) * (0.45 + 0.55 * band));
          this.unburnt *= 0.76;
        }
        if (this.popTimer < 0 && this.popEnv < 0.03 &&
            r < (0.015 + 0.040 * hot) * band) {
          this.popAmp = (0.20 + 0.24 * this.rnd()) * (0.5 + 0.5 * hot);
          this.popTimer = this.rnd() * 0.006;
          this.unburnt = 0;
        }
      }
    }
    /**
     * One step at the internal (oversampled) rate; leaves the stereo result
     * in this.L / this.R.
     */
    step() {
      const sr = this.sr;
      const dt = this.dt;
      const F = this.f;
      this.cRpm += (this.rpmT - this.cRpm) * this.kRpm;
      this.cThr += (this.thrT - this.cThr) * this.kThr;
      const cThr = Math.max(0, Math.min(1, this.cThr));
      const cRpm = Math.max(450, this.cRpm);
      const rn = cRpm / this.redline;
      this.rpm = cRpm;
      if (cThr < 0.06) {
        this.sinceOff += dt;
      } else if (cThr > 0.30) {
        this.sinceOff = 0;
      }
      const t15 = cThr * Math.sqrt(cThr);
      const fT = t15 / (t15 + 0.22 * rn * (1 - t15) + 1e-4);
      const fI = Math.min(0.28, 0.21 * this.idleRpm / cRpm);
      const fill = Math.max(fT, fI);
      this.load += (fill - this.load) * this.kLoad;
      this.exhaustHeat +=
          (0.5 * fill + 0.5 * rn - this.exhaustHeat) * this.kHeat;
      const scT = cRpm > (5050 - 1150 * cThr) ? 1 : 0;
      this.shiftCam += (scT - this.shiftCam) * this.kCam;
      const flT = Math.min(1, 0.14 + 0.76 * Math.pow(cThr, 0.70) + 0.35 * rn);
      this.flapOpen += (flT - this.flapOpen) * this.kFlap;
      const pinkNz = this.turb();
      const turbLow = bqRun(F.tL, pinkNz);
      const turbMid = bqRun(F.tM, pinkNz);
      const turbHigh = bqRun(F.tH, pinkNz);
      this.lope += 1.10 * dt;
      if (this.lope >= 1) this.lope -= 1;
      const dph = cRpm * (1 + this.idleWander) / (120 * sr);
      this.crank += dph;
      if (this.crank >= 1) {
        this.crank -= 1;
        this.cycle++;
      }
      let intakeFlow = 0;
      let u = 0;
      let totalJet = 0;
      const idleTick = Math.max(0, 1 - (cRpm - 1100) / 1300);
      const load = this.load;
      const flap = this.flapOpen;
      const cam = this.shiftCam;
      for (let k = 0; k < 2; k++) {
        let p = this.crank - this.fireOff[k];
        if (p < 0) p += 1;
        const st = this.stage[k];
        this.e1[k] *= this.m1[k];
        this.e2[k] *= this.m2[k];
        this.e3[k] *= this.m3;
        this.e4[k] *= this.m4;
        if (p < this.pph[k]) {
          this.stage[k] = 0;
          this.openEx(k, p / dph, rn);
        } else if (st === 0 && p >= 0.34) {
          this.stage[k] = 1;
          this.tickEnv += (0.45 + 0.55 * this.rnd()) * 0.38 * idleTick;
        } else if (st === 1 && p >= 0.58) {
          this.stage[k] = 2;
          this.tickEnv += (0.50 + 0.50 * this.rnd()) * 0.38 * idleTick;
        } else if (st === 2 && p >= 0.82) {
          this.stage[k] = 3;
          this.ignite(k, fill, rn);
        }
        this.pph[k] = p;
        let cylU = this.cA[k] * (this.e1[k] - this.e2[k]) +
            this.cC[k] * (this.e3[k] - this.e4[k]);
        if (p < 0.48) {
          const x = p / 0.48;
          const s = Math.sin(3.141592653589793 * x);
          cylU += (0.24 + this.cAmp[k] * 0.32) * 0.45 * (s * s) +
              0.14 * this.cAmp[k] * Math.sin(6.283185307179586 * x) * s;
        }
        this.jet[k] *= this.kJet;
        const portJet = this.jet[k] *
            (turbLow * 0.65 + turbMid * (0.45 + 0.45 * flap) +
             turbHigh * (0.18 + 0.30 * cam * load));
        totalJet += this.jet[k];
        cylU = cylU * (1 + 0.22 * turbLow + 0.20 * turbMid * load) +
            portJet * 0.14;
        const hs = 1.06 - 0.10 * this.exhaustHeat;
        dlW(this.prim[k], cylU);
        u += dlR(this.prim[k], this.hdSec[k] * hs * sr);
        if (p > 0.28 && p < 0.68) {
          const x = (p - 0.28) / 0.40;
          const s = Math.sin(3.141592653589793 * x);
          intakeFlow += (s * s) * this.cgWOT[k];
        }
      }
      if (this.burble > 0.001) {
        const bRaw = this.burble * (turbLow * 1.35 + turbMid * 0.55);
        u += bqRun(F.pL, bRaw) * 0.90;
        this.burble *= this.kBurb;
      }
      if (this.popTimer >= 0) {
        this.popTimer -= dt;
        if (this.popTimer < 0) this.popEnv = this.popAmp;
      }
      if (this.popEnv > 0.001) {
        const pRaw = this.popEnv * (0.55 + 0.70 * pinkNz);
        u += bqRun(F.pL, pRaw) * 0.95 + bqRun(F.pM, pRaw) * 0.65;
        this.popEnv *= this.kPop;
      }
      const hs = 1.06 - 0.10 * this.exhaustHeat;
      const dMid = 0.00215 * hs * sr;
      const dSil = 0.00280 * hs * sr;
      const aFo = dlR(this.midF, dMid);
      const aBo = dlR(this.midB, dMid);
      const bFo = dlR(this.silF, dSil);
      const bBo = dlR(this.silB, dSil);
      const kV = 1 - Math.exp(-6.283185307179586 * (1650 + 1150 * flap) / sr);
      const kM = 1 - Math.exp(-6.283185307179586 * (620 + 380 * flap) / sr);
      this.vLP += (aBo - this.vLP) * kV;
      const rStep = -0.28;
      let inB = (1 + rStep) * aFo - rStep * bBo;
      this.mLP += (inB - this.mLP) * kM;
      inB = (inB + (this.mLP - inB) * (0.42 - 0.12 * flap)) * 0.93;
      this.oLP += (bFo - this.oLP) * this.kO;
      const back = -0.48 * this.oLP;
      dlW(this.midF, u + 0.42 * this.vLP);
      dlW(this.midB, rStep * aFo + (1 - rStep) * bBo);
      dlW(this.silF, inB);
      dlW(this.silB, back);
      const q = bFo - back;
      this.dcEx += (q - this.dcEx) * this.kDC;
      const qh = bqRun(F.hp, q - this.dcEx);
      const lowTrim = 1 / (1 + 3.4 * rn * rn);
      let ex = qh * 1.12 + bqRun(F.sub, qh) * (1.55 * lowTrim) +
          bqRun(F.pre, qh) * (1.75 * (0.35 + 0.65 * lowTrim)) +
          bqRun(F.oval, qh) * (1.70 + 0.40 * load) +
          bqRun(F.bark, qh) * (1.15 + 1.35 * flap * (0.4 + 0.6 * load)) +
          bqRun(F.cam, qh) * (0.65 + 1.35 * (0.45 * cam + 0.55 * rn) * load) +
          bqRun(F.bite, qh) * (0.35 + 1.05 * flap * (0.4 + 0.6 * cam) * load);
      if (rn > 0.28) {
        const mb = Math.min(1, (rn - 0.28) / 0.42);
        ex = (1 - mb) * ex + mb * bqRun(F.mud, ex);
      }
      const flowEnv = Math.abs(qh) * 1.35 + 0.14 * totalJet;
      ex += (turbLow * 0.35 * lowTrim + turbMid * 0.52 +
             turbHigh * (0.32 + 0.42 * cam)) *
          flowEnv * (0.25 + 0.75 * load) * (0.30 + 0.70 * rn) * 0.18;
      const drive = 1.40 + 0.38 * load + 0.16 * cam;
      ex = this.aaTanh(ex * drive + 0.04) - 0.0399;
      const rawIn = intakeFlow * (0.42 + 0.70 * turbLow + 0.60 * turbMid) *
          (0.35 + 0.65 * rn);
      const inn = (bqRun(F.aL, rawIn) * (1.25 * (0.4 + 0.6 * lowTrim)) +
                   bqRun(F.aM, rawIn) * (1.15 + 0.45 * cam) +
                   bqRun(F.aS, rawIn) * (0.70 + 0.80 * cam * load)) *
          (0.16 + 0.46 * Math.pow(cThr, 0.85));
      const me = bqRun(F.tick, pinkNz * this.tickEnv) * 0.15 +
          bqRun(F.thud, pinkNz * this.knockEnv) * (0.30 * lowTrim);
      this.tickEnv *= this.kTick;
      this.knockEnv *= this.kKnock;
      const mono = ex * 0.94 + inn * 0.38 + me * 0.14;
      const topCut =
          2200 + 3100 * Math.min(1, 0.62 * load + 0.38 * rn + 0.18 * cam);
      if (topCut !== this.lpN) {
        this.lpN = topCut;
        bqLow(F.lp1, topCut, 0.707, sr);
        bqLow(F.lp2, topCut * 1.25, 0.707, sr);
      }
      const core = bqRun(F.lp2, bqRun(F.lp1, mono));
      let rawL = core * 0.98 + inn * 0.04;
      let rawR = core * 1.02 + ex * 0.03;
      this.dcL += (rawL - this.dcL) * this.kDC;
      this.dcR += (rawR - this.dcR) * this.kDC;
      rawL -= this.dcL;
      rawR -= this.dcR;
      this.L = bqRun(F.aa2, bqRun(F.aa1, rawL));
      this.R = bqRun(this.aaR2, bqRun(this.aaR1, rawR));
    }
    /**
     * Renders the next output sample (tune.os internal steps).
     * @return {number} The engine's output sample (mono).
     */
    sample() {
      // The game's ignition cut, a traction-control spark left out (decided
      // once per output sample) and an afterfire the game asks for.
      this.igCut = this.cut > 0.5;
      this.tcRnd = this.tc > 0 ? Math.random() : 1;
      if (this.pop > 0) {
        if (this.popTimer < 0 && this.popEnv < 0.03) {
          this.popAmp = (0.20 + 0.24 * Math.min(1, this.pop)) * 0.8;
          this.popTimer = 0;
        }
        this.pop = 0;
      }
      for (let i = 0; i < this.os; i++) {
        this.step();
      }
      const sc = (x) => {
        const a = x < 0 ? -x : x;
        if (a <= 0.72) return x;
        const y = 0.72 + 0.26 * Math.tanh((a - 0.72) * 3.5);
        return x < 0 ? -y : y;
      };
      return 0.5 * (sc(this.L * 0.92) + sc(this.R * 0.92)) * this.gain;
    }
  }

  /**
   * All engine voices of the game, mixed to stereo. Runs in the AudioWorklet
   * (or, without one, a ScriptProcessor on the main thread).
   */
  class EngineSynth {
    /**
     * @param {number} sr Sample rate [Hz].
     * @param {number=} nVoices Number of voices (default 4).
     */
    constructor(sr, nVoices) {
      this.sr = sr;
      this.v = [];
      for (let i = 0; i < (nVoices || 4); i++) {
        this.v.push(new Voice(sr));
      }
    }
    /**
     * Handles a message from the game. 'cfg' configures voice m.i; when its
     * engine kind changes the voice is replaced by one of the right class,
     * keeping its level, pan and revs. 'set' sets every voice from m.v:
     * [rpmT, thrT, volT, panT, cut, pop, tc] each.
     * @param {!Object} m The message ({t: 'cfg' | 'set', ...}).
     */
    message(m) {
      if (m.t === 'cfg') {
        const kind = m.kind || '';
        const old = this.v[m.i];
        if (kind !== (old.kind || '')) {
          const v = this.v[m.i] = kind === 'boxer' ? new Boxer(this.sr) :
              kind === 'twostroke'                 ? new TwoStroke(this.sr) :
              kind === 'single'                    ? new Thumper(this.sr) :
              kind === 'multi'                     ? new Multi(this.sr) :
                                                     new Voice(this.sr);
          v.vol = old.vol;
          v.volT = old.volT;
          v.pan = old.pan;
          v.panT = old.panT;
          v.rpm = v.rpmT = old.rpmT;
        }
        this.v[m.i].config(m);
      } else if (m.t === 'set') {
        for (let i = 0; i < this.v.length && i < m.v.length; i++) {
          const s = m.v[i];
          const v = this.v[i];
          v.rpmT = s[0];
          v.thrT = s[1];
          v.volT = s[2];
          v.panT = s[3];
          v.cut = s[4];
          if (s[5] > 0) v.pop = s[5];
          v.tc = s[6] || 0;
        }
      }
    }
    /**
     * Renders n samples of all voices into the two channels.
     * @param {!Float32Array} L Left channel.
     * @param {!Float32Array} R Right channel.
     * @param {number} n Number of samples.
     */
    render(L, R, n) {
      const vs = this.v;
      for (let i = 0; i < n; i++) {
        let l = 0;
        let r = 0;
        for (let k = 0; k < vs.length; k++) {
          const v = vs[k];
          v.vol += (v.volT - v.vol) * 0.0015;
          v.pan += (v.panT - v.pan) * 0.0015;
          if (v.vol < 0.0005 && v.volT < 0.0005) continue;
          const s = v.sample() * v.vol;
          l += s * (1 - Math.max(0, v.pan));
          r += s * (1 + Math.min(0, v.pan));
        }
        L[i] = l;
        R[i] = r;
      }
    }
  }
  return EngineSynth;
}
AX.makeEngineSynthClass = makeEngineSynthClass;

// The TEMPESTA's own voice, a V4 that bangs harder than the Strada's: the
// Strada's V4 on the per-cylinder voice, made a MotoGP engine.
// - An uneven firing order, 0-90-270-450 degrees (gaps of 90, 180, 180 and
//   270): a harder beat than the Strada's twin pulse. Not 0-70-290-360: its
//   close pairs sounded like the Duetto's twin.
// - Two banks that differ more.
// - A higher ceiling than the rev counter (revTop: at the redline the voice
//   sounds some 15 % higher, about 20 700 rpm).
// - Short open headers and no silencer: little packing, a tailpipe that
//   rings, more rasp and flow noise, more drive into the clip (rawer and
//   louder).
// - Straight-cut primary gears that whine.
// - A hard limiter that cuts every cylinder (limHz).
// - Bangs and crackles on the overrun and a volley of them on every
//   downshift (blip), each as loud; about half as many as a first tune that
//   had too many on the overrun (pops 2.2, bangSmall 0.3, blip 5).
// - It follows the throttle, the revs and the load faster (thrMs / rpmMs /
//   loadMs).
// The top-level values are the Strada's: its original voice (Sound.classic).
//
// It lives here and not in js/core.js with the other engines: core.js is
// part of the physics fingerprint (api/_lib.js PHYSICS, js/physv.js), and a
// new voice must not make every time on the boards one of another physics.
// So the TEMPESTA in core.js still names the Strada's engine, and it is
// swapped for this one as soon as the sound is loaded (only js/audio.js
// reads `engine`).
AX.ENGINES = AX.ENGINES || {};
AX.ENGINES.gpV4 = {
  cyl: 4,
  fire: [0, 0.125, 0.5, 0.625],
  rough: 0.09,
  pipe: 0.0034,
  bright: 1.0,
  body: 1.15,
  multi: {
    fire: [0, 0.125, 0.375, 0.625],
    rough: 0.11,
    tune: {
      cg: [1, 0.86, 1, 0.86],
      hd: [0, 0.0003, 0, 0.0003],
      pulse: 0.00055,
      header: 0.0008,
      silencer: 0.0005,
      boom: 1.8,
      bark: 1.6,
      barkHz: 950,
      crack: 1.5,
      rasp: 1.1,
      low: 0.55,
      intake: 1.1,
      boxHz: 280,
      runnerHz: 760,
      mech: 0.9,
      whine: 0.02,
      gearN: 31,
      pops: 0.79,
      lump: 1.0,
      jitter: 0.00007,
      fill: 1,
      tiltHz: 300,
      tail: 0.7,
      valve: 0.6,
      step: 0.12,
      pack: 0.05,
      gain: 1.05,
      drive: 1.8,
      vnoise: 1.0,
      hiss: 0.14,
      top: 14000,
      edge: 1.0,
      edgeHz: 2600,
      aa: 1,
      peak: 1.2,
      bang: 1.3,
      bangBig: 3.0,
      bangSmall: 0.176,
      bangTone: 0.6,
      bangHz: 1100,
      popBig: 2.0,
      popMs: 3,
      cutPop: 1.2,
      limPop: 0.6,
      popNoise: 1.1,
      dullHz: 1800,
      revTop: 0.15,
      thrMs: 2,
      rpmMs: 4,
      loadMs: 9,
      limHz: 13,
      limDuty: 0.55,
      limDrop: 0.03,
      blip: 2.2,
      blipMs: 380,
    },
  },
};
if (AX.BIKES && AX.BIKES.tempesta) AX.BIKES.tempesta.engine = AX.ENGINES.gpV4;

// The worklet's source: the synth classes above plus the processor around
// them.
const WORKLET = 'const EngineSynth = (' + makeEngineSynthClass.toString() +
    ')();\n' +
    'class ApexEngine extends AudioWorkletProcessor { constructor(){ super(); this.s = new EngineSynth(sampleRate, 4); this.port.onmessage = (e) => this.s.message(e.data); }\n' +
    ' process(i, o){ const out = o[0]; this.s.render(out[0], out[1] || out[0], out[0].length); return true; } }\nregisterProcessor("apex-engine", ApexEngine);';

/**
 * Wind: what a rider hears at speed. Four parts, each on noise of its own
 * (pink and brown, a different take in each ear, six seconds long: wide,
 * and it never repeats within a breath):
 *     body    the rush of air: soft, low-passed pink noise; it grows with
 *             the speed squared and opens up (brighter) as it does
 *     air     the fine hiss over the helmet, quiet and high
 *     buffet  the low thump of turbulent air on helmet and shoulders:
 *             sitting up it grows, tucked in behind the screen it all but
 *             goes
 *     tone    a faint whistle over the screen that wanders slowly, only
 *             fast
 * All of it breathes with slow gusts: sums of slow sines, smooth, never
 * random from one frame to the next.
 * @param {!BaseAudioContext} ctx The audio context.
 * @param {!AudioNode} dest Where the wind plays into.
 * @return {{update: function(number, !Function, !Object), out: !GainNode}}
 *     update(t, set, w) once a frame, and the wind's output node.
 */
function makeWind(ctx, dest) {
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * 6);
  const xf = Math.floor(sr * 0.3);
  const len = n - xf;
  const pinkB = ctx.createBuffer(2, len, sr);
  const brownB = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const P = new Float32Array(n);
    const B = new Float32Array(n);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let br = 0;
    let pk = 1e-9;
    let bk = 1e-9;
    for (let i = 0; i < n; i++) {
      // Pink: Paul Kellet's filter; brown: a leaky integral.
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      br = (br + 0.02 * w) / 1.02;
      P[i] = v;
      B[i] = br;
      if (Math.abs(v) > pk) pk = Math.abs(v);
      if (Math.abs(br) > bk) bk = Math.abs(br);
    }
    // A seamless loop: the tail is laid over the start, so the last sample
    // runs straight on into the first.
    const p = pinkB.getChannelData(c);
    const b = brownB.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const k = i < xf ? i / xf : 1;
      const j = n - xf + i;
      p[i] = (i < xf ? P[i] * k + P[j] * (1 - k) : P[i]) / pk;
      b[i] = (i < xf ? B[i] * k + B[j] * (1 - k) : B[i]) / bk;
    }
  }
  const out = ctx.createGain();
  out.gain.value = 1;
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (pan) {
    out.connect(pan);
    pan.connect(dest);
  } else {
    out.connect(dest);
  }
  const src = (buf, rate) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(0, Math.random() * buf.duration * 0.9);
    return s;
  };
  const filt = (type, f, q) => {
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    return fl;
  };
  const chain = (s, ...nodes) => {
    let a = s;
    for (const nd of nodes) {
      a.connect(nd);
      a = nd;
    }
    const g = ctx.createGain();
    g.gain.value = 0;
    a.connect(g);
    g.connect(out);
    return g;
  };
  const body = {lp: filt('lowpass', 600, 0.55), hp: filt('highpass', 70, 0.7)};
  body.g = chain(src(pinkB, 1), body.hp, body.lp);
  const air = {bp: filt('bandpass', 4200, 0.6)};
  air.g = chain(src(pinkB, 1.13), air.bp);
  // Buffeting: a soft, irregular thump (3 - 7 Hz). Three slow oscillators
  // on the level, in the audio itself (smooth at any frame rate).
  const buf = {lp: filt('lowpass', 150, 0.9), fl: ctx.createGain()};
  buf.fl.gain.value = 1;
  buf.g = chain(src(brownB, 1), buf.lp, buf.fl);
  for (const [hz, d] of [[3.1, 0.16], [4.7, 0.1], [6.9, 0.06]]) {
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.value = hz;
    og.gain.value = d;
    o.connect(og);
    og.connect(buf.fl.gain);
    o.start(ctx.currentTime + Math.random());
  }
  const tone = {bp: filt('bandpass', 1400, 11)};
  tone.g = chain(src(pinkB, 0.91), tone.bp);
  const sm = AX.smoothstep;
  return {
    /**
     * Sets the wind for this frame.
     * @param {number} t The audio context's current time [s].
     * @param {function(!AudioParam, number, number=)} set Eases a parameter
     *     to a value (optional time constant [s]).
     * @param {!Object} w The rider: speed [m/s], fb (-1 back .. 1 forward),
     *     hang (-1 .. 1), lean [rad], brake (0 .. 1), inside (helmet or
     *     chest cam: the rider's own ears, more buffeting).
     */
    update(t, set, w) {
      const v = Math.max(0, w.speed || 0);
      const sp = Math.min(1.3, v / 70);
      const v2 = sp * sp;
      const lean = Math.abs(w.lean || 0);
      const fb = w.fb || 0;
      const tuck = sm(0.15, 0.8, fb) * (1 - sm(0.12, 0.45, lean));
      const up = sm(0.15, 0.8, -fb);
      const head = Math.abs(w.hang || 0) * sm(0.2, 0.6, lean);
      const ins = w.inside ? 1 : 0;
      // Gusts: a slow swell and ebb (periods of 3 to 20 s), a few per cent of
      // level and of brightness.
      const gust = 1 +
          0.09 * Math.sin(t * 0.31 + 0.4) * Math.sin(t * 0.137 + 1.1) +
          0.05 * Math.sin(t * 0.83 + 2.2) + 0.03 * Math.sin(t * 1.37 + 0.7);
      set(body.g.gain,
          0.3 * v2 * (1 - 0.35 * tuck + 0.3 * up + 0.12 * head) * gust *
              (ins ? 1 : 0.85),
          0.09);
      set(body.lp.frequency,
          (330 + 1350 * sp) * (1 - 0.38 * tuck + 0.14 * up) *
              (1 + 0.6 * (gust - 1)),
          0.12);
      set(air.g.gain,
          0.05 * v2 * Math.min(1, sp) *
              (1 - 0.6 * tuck + 0.35 * up + 0.3 * head) * gust,
          0.12);
      // Buffeting: strongest sitting up, and most of all sitting up on the
      // brakes.
      const bAmt = (0.3 + 0.9 * up * (1 + 0.6 * (w.brake || 0)) + 0.5 * head) *
          (1 - 0.7 * tuck) * (ins ? 1 : 0.5);
      set(buf.g.gain, 0.34 * v2 * bAmt, 0.08);
      // The whistle over the screen: only fast, faint, slowly wandering in
      // pitch; a little stronger tucked right in behind it.
      set(tone.g.gain,
          0.05 * sm(0.5, 1.05, sp) * (0.55 + 0.45 * Math.sin(t * 0.11 + 0.5)) *
              (1 + 0.5 * tuck) * (ins ? 1 : 0.7),
          0.25);
      set(tone.bp.frequency, 1150 + 260 * sp + 180 * Math.sin(t * 0.071 + 1.9),
          0.3);
      // Hanging off, the head comes out of the bubble on that side: that ear
      // hears a little more.
      if (pan) {
        set(pan.pan,
            AX.clamp((w.hang || 0) * 0.28 * sm(0.1, 0.5, lean), -0.3, 0.3),
            0.2);
      }
    },
    out,
  };
}
AX.makeWind = makeWind;

/**
 * The game's sound: engine voices (AudioWorklet, or a ScriptProcessor where
 * that fails), wind, tyres, surfaces, crowd, sea, birds and the UI tones.
 * Nothing plays until init() has run from a user gesture.
 */
class Sound {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.classic = false;
    this.volume = 0.8;
    this.voiceSpec = [null, null, null, null];
    this.pending = [];
    this.popCool = 0;
    this.duck = 1;
  }

  /**
   * Creates the audio context and the whole graph once; later calls only
   * resume a suspended context. Call it from a user gesture.
   */
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC({latencyHint: 'interactive'});
    // Everything meets in master, goes through the compressor, and only then
    // through the volume (out): the setting turns the finished mix down as
    // it is, instead of feeding the compressor less. The setting is squared,
    // the way loudness is heard: 10 % is -40 dB, 50 % -12 dB, 80 % -4 dB.
    this.master = ctx.createGain();
    this.master.gain.value = 1;
    this.out = ctx.createGain();
    this.out.gain.value = this._gain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    this.master.connect(comp);
    comp.connect(this.out);
    this.out.connect(ctx.destination);
    // Short outdoor reverb.
    const len = Math.floor(ctx.sampleRate * 0.9);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) *
            (i < 600 ? i / 600 : 1);
      }
    }
    this.rev = ctx.createConvolver();
    this.rev.buffer = ir;
    const rg = ctx.createGain();
    rg.gain.value = 0.14;
    this.rev.connect(rg);
    rg.connect(this.master);
    this.engBus = ctx.createGain();
    this.engBus.gain.value = 0.9;
    this.engBus.connect(this.master);
    this.engBus.connect(this.rev);
    this.fxBus = ctx.createGain();
    this.fxBus.gain.value = 1;
    this.fxBus.connect(this.master);
    // Looping noise source shared by all noise layers.
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) {
      nd[i] = Math.random() * 2 - 1;
    }
    const layer = (type, f, q, dest) => {
      const s = ctx.createBufferSource();
      s.buffer = nb;
      s.loop = true;
      s.playbackRate.value = 0.9 + Math.random() * 0.2;
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      s.connect(fl);
      fl.connect(g);
      g.connect(dest || this.fxBus);
      s.start();
      return {f: fl, g};
    };
    this.wind = makeWind(ctx, this.fxBus);
    this.squeal = layer('bandpass', 1900, 7);
    this.squeal2 = layer('bandpass', 2850, 9);
    this.scrub = layer('lowpass', 520, 0.7);
    // The crowd's band is narrow: a broad one (800 Hz, Q 0.5) of white noise
    // read as hiss.
    this.dirt = layer('bandpass', 900, 0.8);
    this.scrape = layer('bandpass', 2600, 1.6);
    this.crowd = layer('bandpass', 560, 0.8);
    // Tyre roar on asphalt and an echo send for rock walls / retaining
    // walls. No steady wind bed: standing still there is no wind to hear;
    // the wind comes with the speed (makeWind).
    this.roll = layer('lowpass', 260, 0.9);
    this.crowd2 = layer('bandpass', 1900, 0.9);
    this.water = layer('bandpass', 1100, 0.35);
    this.water2 = layer('lowpass', 380, 0.6);
    // The sea at a coast circuit: surf in slow waves - a deep surge as a wave
    // breaks, the wash after it (both low-passed twice: no hiss), and gentle
    // gusts off the water. Each one's level is a slow swell (seaEnv), never
    // a steady bed.
    const lp2 = (L, f, q) => {
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = f;
      fl.Q.value = q;
      L.f.disconnect();
      L.f.connect(fl);
      fl.connect(L.g);
      L.f2 = fl;
      return L;
    };
    this.surf = lp2(layer('lowpass', 170, 0.7), 260, 0.5);
    this.wash = lp2(layer('lowpass', 420, 0.5), 700, 0.5);
    this.gust = lp2(layer('lowpass', 380, 0.5), 600, 0.5);
    // The swells' phases (0..1), each its own start.
    this.swell = {
      a: Math.random(),
      c: Math.random(),
      g: Math.random(),
      cr: Math.random(),
      t: null,
    };
    this.echo = ctx.createDelay(0.5);
    this.echo.delayTime.value = 0.075;
    this.echoFb = ctx.createGain();
    this.echoFb.gain.value = 0.28;
    this.echoWet = ctx.createGain();
    this.echoWet.gain.value = 0;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 2400;
    this.engBus.connect(this.echo);
    this.echo.connect(echoLp);
    echoLp.connect(this.echoFb);
    this.echoFb.connect(this.echo);
    echoLp.connect(this.echoWet);
    this.echoWet.connect(this.master);
    this.birdT = 2 + Math.random() * 3;
    this.bellT = 6 + Math.random() * 8;
    this.cheerT = 0;
    // Kerb rumble: low noise chopped by the kerb teeth.
    this.kerb = layer('lowpass', 210, 1.2);
    this.kerbChop = ctx.createGain();
    this.kerbChop.gain.value = 0;
    this.kerb.g.disconnect();
    this.kerb.g.connect(this.kerbChop);
    this.kerbChop.connect(this.fxBus);
    this.kerb.g.gain.value = 1;
    this.kerbOsc = ctx.createOscillator();
    this.kerbOsc.type = 'square';
    this.kerbOsc.frequency.value = 12;
    this.kerbDepth = ctx.createGain();
    this.kerbDepth.gain.value = 0;
    this.kerbOsc.connect(this.kerbDepth);
    this.kerbDepth.connect(this.kerbChop.gain);
    this.kerbOsc.start();
    const startEngine = (node) => {
      this.eng = node;
      node.connect(this.engBus);
      this.ready = true;
      this.pending.forEach((m) => this.post(m));
      this.pending.length = 0;
    };
    const fallback = () => {
      const Synth = makeEngineSynthClass();
      const synth = new Synth(ctx.sampleRate, 4);
      const sp = ctx.createScriptProcessor(1024, 0, 2);
      sp.onaudioprocess = (e) => synth.render(
          e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1),
          1024);
      sp.port = {postMessage: (m) => synth.message(m)};
      startEngine(sp);
    };
    try {
      const url = URL.createObjectURL(
          new Blob([WORKLET], {type: 'application/javascript'}));
      ctx.audioWorklet.addModule(url)
          .then(() => startEngine(new AudioWorkletNode(ctx, 'apex-engine', {
                  numberOfInputs: 0,
                  numberOfOutputs: 1,
                  outputChannelCount: [2],
                })))
          .catch(fallback);
    } catch (e) {
      fallback();
    }
  }
  /**
   * Sends a message to the engine voices. Before the engine is up only the
   * voice set-ups ('cfg') are kept, to be sent when it starts.
   * @param {!Object} m The message ({t: 'cfg' | 'set', ...}).
   */
  post(m) {
    if (!this.ready) {
      if (m.t === 'cfg') this.pending.push(m);
      return;
    }
    this.eng.port.postMessage(m);
  }
  // The output gain: volume squared (heard loudness), times duck; 0 muted.
  _gain() {
    const v = Math.max(0, Math.min(1, this.volume || 0));
    return this.muted ? 0 : v * v * (this.duck == null ? 1 : this.duck);
  }
  /**
   * @param {number} v The volume setting, 0..1 (squared on the way out).
   */
  setVolume(v) {
    this.volume = v;
    if (this.out) {
      this.out.gain.setTargetAtTime(this._gain(), this.ctx.currentTime, 0.05);
    }
  }
  /** @param {boolean} m Whether all sound is muted. */
  setMuted(m) {
    this.muted = m;
    this.setVolume(this.volume);
  }
  /** @param {number} d A factor on the volume, 0..1 (ducking). */
  setDuck(d) {
    this.duck = d;
    this.setVolume(this.volume);
  }
  /**
   * Sets an engine voice to a bike's sound, only when it changes.
   * this.classic = true plays every bike with its original voice (not its
   * engine.multi one).
   * @param {number} i The voice: 0 the player, 1..3 the others.
   * @param {!Object} spec The bike spec (AX.BIKES entry).
   */
  configVoice(i, spec) {
    const key = spec.id + (this.classic ? '|classic' : '');
    if (this.voiceSpec[i] === key) return;
    this.voiceSpec[i] = key;
    const e = spec.engine;
    const m = e.multi && !this.classic ? e.multi : null;
    this.post({
      t: 'cfg',
      i,
      fire: m ? m.fire : e.fire,
      rough: m ? m.rough : e.rough,
      pipe: e.pipe,
      bright: e.bright,
      body: e.body,
      redline: spec.redline,
      kind: m ? (m.kind || 'multi') : e.kind,
      tune: m ? m.tune : e.tune,
      idle: spec.idle,
    });
  }

  /**
   * Sets every level for this frame.
   * @param {number} dt The frame time [s].
   * @param {!Object} s The state: {player: {rpm, thr, cut, pop, tc, vol,
   *     spec}, others: [{rpm, thr, cut, spec, dist, pan, doppler}], speed,
   *     vmax, wind (see makeWind), squeal, skid, kerb, surf, scrape, crowd,
   *     water, wall, ambient, forest, meadow, sea (0..1: a coast circuit's
   *     surf), mute}.
   */
  update(dt, s) {
    if (!this.ctx || !this.ready) return;
    const t = this.ctx.currentTime;
    const set = (p, v, k) => p.setTargetAtTime(v, t, k || 0.05);
    const v = [];
    if (s.player) {
      this.configVoice(0, s.player.spec);
      v.push([
        s.player.rpm,
        s.player.thr,
        s.player.vol == null ? 0.8 : s.player.vol,
        0,
        s.player.cut ? 1 : 0,
        s.player.pop || 0,
        s.player.tc || 0,
      ]);
    } else {
      v.push([1500, 0, 0, 0, 0, 0]);
    }
    for (let k = 0; k < 3; k++) {
      const o = s.others && s.others[k];
      if (o) {
        this.configVoice(k + 1, o.spec);
        const vol = 0.62 / (1 + (o.dist / 11) * (o.dist / 11));
        v.push([
          o.rpm * (o.doppler || 1),
          o.thr,
          vol,
          o.pan || 0,
          o.cut ? 1 : 0,
          0,
        ]);
      } else {
        v.push([1500, 0, 0, 0, 0, 0]);
      }
    }
    // The levels below are set as setTargetAtTime at the context's clock.
    // While that clock stands still (a context not yet allowed to play, or
    // one with no output) each frame's ~30 events land at the same time and
    // none ever passes: the timelines only grow, and inserting into them
    // cost from 0.04 ms to 1.3 ms per frame over an Oberjoch run (measured).
    // Nothing plays then, so nothing is lost by not sending them (the
    // engine's levels neither: nothing renders them). Only a clock still
    // for 0.1 s counts: a running one moves on with every buffer the device
    // plays (a few ms, at most some 20), so then every frame sets them. The
    // voices' set-up messages above still go out: the engine needs them
    // when it starts.
    if (t !== this._tSet) {
      this._tSet = t;
      this._still = 0;
    } else if ((this._still = (this._still || 0) + (dt || 0)) > 0.1) {
      return;
    }
    this.post({t: 'set', v});
    const sp = clamp((s.speed || 0) / (s.vmax || 70), 0, 1.2);
    this.wind.update(t, set, Object.assign({speed: s.speed || 0}, s.wind));
    const sq = clamp(s.squeal || 0, 0, 1);
    set(this.squeal.g.gain, sq * sq * 0.085, 0.04);
    set(this.squeal2.g.gain, sq * sq * 0.04, 0.04);
    set(this.squeal.f.frequency, 1700 + sq * 500 + sp * 300);
    set(this.squeal2.f.frequency, 2600 + sq * 700);
    set(this.scrub.g.gain, clamp(s.skid || 0, 0, 1) * 0.3, 0.04);
    const off = s.surf === AX.SURF.GRAVEL ? 1 :
        s.surf === AX.SURF.GRASS          ? 0.55 :
        s.surf === AX.SURF.DIRT           ? 0.5 :
                                            0;
    set(this.dirt.g.gain, off * clamp(sp * 3, 0, 1) * 0.42);
    set(this.dirt.f.frequency,
        s.surf === AX.SURF.GRAVEL   ? 1500 :
            s.surf === AX.SURF.DIRT ? 820 :
                                      480);
    set(this.scrape.g.gain, clamp(s.scrape || 0, 0, 1) * 0.3, 0.03);
    const kb = clamp(s.kerb || 0, 0, 1);
    set(this.kerbChop.gain, kb * 0.35, 0.02);
    set(this.kerbDepth.gain, kb * 0.35, 0.02);
    this.kerbOsc.frequency.setTargetAtTime(
        clamp((s.speed || 0) / 2.2, 4, 60), t, 0.03);
    // The background: the crowd bed is quiet (a loud steady one read as
    // hiss), falls off fast away from the people (cr squared) and comes and
    // goes in slow swells; at a coast circuit the sea takes its place
    // (seaEnv).
    const W = this.swell;
    const dA = W.t == null ? 0 : clamp(t - W.t, 0, 0.1);
    W.t = t;
    const sea = clamp(s.sea || 0, 0, 1);
    // A period that wanders between 6 and 11 s.
    W.cr = (W.cr + dA / (8.5 + 2.5 * Math.sin(t * 0.047 + 0.9))) % 1;
    const crSw = 0.2 + 0.8 * Math.pow(0.5 - 0.5 * Math.cos(6.2832 * W.cr), 1.5);
    const cr = clamp(s.crowd || 0, 0, 1);
    const crB = cr * cr * (1 - sea);
    set(this.crowd.g.gain, crB * (0.012 + 0.025 * sp) * crSw, 0.4);
    set(this.crowd2.g.gain, cr * cr * sp * 0.025 * crSw, 0.3);
    this.seaEnv(t, dA, set, sea);
    // Rolling tyres (the run-off rolls as the road), echo off nearby walls.
    set(this.roll.g.gain,
        clamp(sp * 1.4, 0, 1) * 0.0825 *
            (s.surf && s.surf !== AX.SURF.RUNOFF ? 0.4 : 1));
    set(this.roll.f.frequency, 160 + sp * 380);
    // A stream by the road: quiet, swelling and ebbing a little with the
    // crowd's swell.
    const wv = clamp(s.water || 0, 0, 1);
    const wSw = 0.75 + 0.25 * crSw;
    set(this.water.g.gain, wv * wv * 0.054 * wSw, 0.3);
    set(this.water2.g.gain, wv * wv * 0.042 * wSw, 0.3);
    set(this.water.f.frequency,
        900 + 300 * Math.sin(t * 2.3) * Math.sin(t * 0.7), 0.1);
    const env = s.ambient == null ? 0 : s.ambient;
    set(this.echoWet.gain, clamp(s.wall || 0, 0, 1) * 0.42, 0.12);
    set(this.echo.delayTime, 0.045 + (1 - clamp(s.wall || 0, 0, 1)) * 0.06,
        0.2);
    // Occasional birds (in the forest) and cowbells (on the meadows), quiet
    // so the engine stays in front.
    if (env > 0) {
      this.birdT -= dt;
      this.bellT -= dt;
      if (this.birdT < 0) {
        this.birdT = 1.5 + Math.random() * 5;
        if ((s.forest || 0) > Math.random()) this.bird(env);
      }
      if (this.bellT < 0) {
        this.bellT = 4 + Math.random() * 9;
        if ((s.meadow || 0) > Math.random()) this.cowbell(env);
      }
    }
    // Cheer when the player flashes past a crowd.
    this.cheerT -= dt;
    if (cr > 0.45 && sp > 0.35 && this.cheerT < 0) {
      this.cheerT = 2.5 + Math.random() * 2;
      this.burst(1.4, 1300, 2200, 0.05 * cr, 0.7);
      this.burst(1.1, 900, 1600, 0.04 * cr, 0.9);
    }
  }
  /**
   * The sea: waves breaking every 6 - 10 s. A wave's level over its phase f
   * (0..1): a slow rise to the break at 0.3, then a long fall to nothing -
   * smoothstep on both sides, so it is smooth through the break and at the
   * seam from one wave to the next. The periods and the waves' heights
   * wander with slow sines: no random number from one frame to the next.
   * Two trains (the near surf and a smaller one further along the coast),
   * the wash a beat behind the surge and brighter while it runs up; gusts
   * on a swell of their own.
   * @param {number} t The audio clock [s].
   * @param {number} dA The audio clock's step [s].
   * @param {function(!AudioParam, number, number=)} set Sets a level
   *     (setTargetAtTime with a time constant).
   * @param {number} sea 0..1 (1 at a coast circuit).
   */
  seaEnv(t, dA, set, sea) {
    const W = this.swell;
    const sm = AX.smoothstep;
    const wave = (f) =>
        f < 0.3 ? sm(0, 0.3, f) : Math.pow(1 - sm(0.3, 1, f), 1.6);
    if (!(sea > 0)) {
      set(this.surf.g.gain, 0, 0.5);
      set(this.wash.g.gain, 0, 0.5);
      set(this.gust.g.gain, 0, 0.5);
      return;
    }
    // Periods: the near train 5.8 - 10.2 s, the far train 8.9 - 11.9 s,
    // gusts 9 - 13 s.
    W.a = (W.a +
           dA / (8 + 1.6 * Math.sin(t * 0.05) + 0.6 * Math.sin(t * 0.13 + 1))) %
        1;
    W.c = (W.c + dA / (10.4 + 1.5 * Math.sin(t * 0.037 + 2.1))) % 1;
    W.g = (W.g + dA / (11 + 2 * Math.sin(t * 0.029 + 0.3))) % 1;
    const hA =
        0.72 + 0.28 * Math.sin(t * 0.071 + 0.4) * Math.sin(t * 0.043 + 2);
    const eA = wave(W.a) * hA;
    const eC = 0.45 * wave(W.c);
    const eW = wave((W.a + 0.92) % 1) * hA;
    const eG = Math.pow(0.5 - 0.5 * Math.cos(6.2832 * W.g), 2) *
        (0.6 + 0.4 * Math.sin(t * 0.061 + 1.3));
    set(this.surf.g.gain, sea * 0.03 * (eA + eC), 0.12);
    set(this.surf.f.frequency, 140 + 120 * (eA + eC), 0.2);
    set(this.surf.f2.frequency, 200 + 150 * (eA + eC), 0.2);
    set(this.wash.g.gain, sea * 0.02 * eW, 0.12);
    set(this.wash.f.frequency, 380 + 520 * eW, 0.2);
    set(this.wash.f2.frequency, 380 + 520 * eW, 0.2);
    set(this.gust.g.gain, sea * 0.012 * eG, 0.2);
    set(this.gust.f.frequency, 260 + 200 * eG, 0.3);
  }
  /**
   * A bird's short chirps, panned at random.
   * @param {number} k Loudness, 0..1 (the ambient level).
   */
  bird(k) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2600 + Math.random() * 1800;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.fxBus);
    pan.connect(this.rev);
    for (let i = 0; i < n; i++) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const ts = t0 + i * (0.09 + Math.random() * 0.05);
      const d = 0.05 + Math.random() * 0.05;
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (1 + Math.random() * 0.15), ts);
      o.frequency.exponentialRampToValueAtTime(
          base * (0.75 + Math.random() * 0.5), ts + d);
      g.gain.setValueAtTime(0, ts);
      g.gain.linearRampToValueAtTime(0.012 * k, ts + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, ts + d);
      o.connect(g);
      g.connect(pan);
      o.start(ts);
      o.stop(ts + d + 0.02);
    }
  }
  /**
   * One to three cowbell hits, panned at random.
   * @param {number} k Loudness, 0..1 (the ambient level).
   */
  cowbell(k) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    pan.connect(this.fxBus);
    pan.connect(this.rev);
    const hits = 1 + Math.floor(Math.random() * 3);
    const f = 520 + Math.random() * 180;
    for (let h = 0; h < hits; h++) {
      const ts = t0 + h * (0.35 + Math.random() * 0.3);
      // Inharmonic partials of a bell.
      for (const [mul, amp] of [[1, 1], [2.4, 0.55], [3.9, 0.3], [5.3, 0.15]]) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f * mul;
        g.gain.setValueAtTime(0, ts);
        g.gain.linearRampToValueAtTime(0.009 * amp * k, ts + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, ts + 0.9 / mul + 0.25);
        o.connect(g);
        g.connect(pan);
        o.start(ts);
        o.stop(ts + 1.3);
      }
    }
  }

  /**
   * A plain tone with short fades.
   * @param {number} freq [Hz].
   * @param {number} dur [s].
   * @param {number=} vol Gain (default 0.12).
   * @param {string=} type Oscillator type (default 'sine').
   */
  tone(freq, dur, vol, type) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.12, t + 0.012);
    g.gain.setValueAtTime(vol || 0.12, t + dur - 0.04);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  /**
   * A burst of decaying noise through a band-pass swept from f0 to f1.
   * @param {number} dur [s].
   * @param {number} f0 Start frequency [Hz].
   * @param {number} f1 End frequency [Hz].
   * @param {number} vol Gain.
   * @param {number=} q Filter Q (default 0.8).
   */
  burst(dur, f0, f1, vol, q) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const n = Math.floor(c.sampleRate * dur);
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
    }
    const s = c.createBufferSource();
    s.buffer = b;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q || 0.8;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain();
    g.gain.value = vol;
    s.connect(f);
    f.connect(g);
    g.connect(this.master);
    g.connect(this.rev);
    s.start(t);
  }
  /**
   * A thump: a sine swept down from f0 to f1, fading out.
   * @param {number} f0 Start frequency [Hz].
   * @param {number} f1 End frequency [Hz].
   * @param {number} dur [s].
   * @param {number} vol Gain.
   */
  thump(f0, f1, dur, vol) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  /** @param {number=} k Crash strength, 0.2..1 (default 0.7). */
  crash(k) {
    k = clamp(k || 0.7, 0.2, 1);
    this.burst(0.5, 2400, 300, 0.55 * k, 0.6);
    this.thump(120, 38, 0.32, 0.7 * k);
    this.burst(0.12, 5200, 2500, 0.3 * k, 1.2);
  }
  /**
   * A tyre letting go for a moment.
   * @param {number} k Strength, 0.2..1.
   */
  slip(k) {
    k = clamp(k, 0.2, 1);
    this.burst(0.16, 2600, 1500, 0.16 * k, 2.5);
    this.thump(110, 60, 0.1, 0.25 * k);
  }
  /** @param {number} k Wall hit strength, 0.2..1. */
  wall(k) {
    this.thump(150, 50, 0.16, 0.45 * clamp(k, 0.2, 1));
    this.burst(0.18, 1800, 500, 0.3 * clamp(k, 0.2, 1), 0.7);
  }
  /** @param {boolean} up A gear change up (else down). */
  shift(up) {
    this.burst(0.03, up ? 2600 : 1800, 900, 0.07, 1.5);
  }
  /** A UI click. */
  click() {
    this.tone(880, 0.05, 0.05, 'triangle');
  }
  /**
   * @param {boolean} go The go beep as the lights go out (else the beep of
   *     a start light coming on).
   */
  lightBeep(go) {
    if (go) {
      this.tone(880, 0.55, 0.14, 'square');
      this.tone(1320, 0.55, 0.05, 'sine');
    } else {
      this.tone(440, 0.16, 0.12, 'square');
    }
  }
  /** A two-note chime. */
  chime() {
    this.tone(660, 0.12, 0.08, 'triangle');
    setTimeout(() => this.tone(990, 0.2, 0.08, 'triangle'), 110);
  }
}
AX.Sound = Sound;
})(typeof globalThis !== 'undefined' ? globalThis : window);
