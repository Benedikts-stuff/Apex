#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <algorithm>

static constexpr double PI = 3.14159265358979323846;
static constexpr double TWO_PI = 6.28318530717958647692;

struct RNG {
    uint32_t s = 0x51A7F31Du;
    inline double uniform() {
        s = s * 1664525u + 1013904223u;
        return (double)s / 4294967296.0;
    }
    inline double bi() { return uniform() * 2.0 - 1.0; }
    inline double gauss() {
        return (uniform() + uniform() + uniform() + uniform() - 2.0);
    }
};

struct Biquad {
    double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    double x1 = 0, x2 = 0, y1 = 0, y2 = 0;

    void reset() { x1 = x2 = y1 = y2 = 0; }

    void setBandpass(double f, double q, double sr) {
        f = std::max(15.0, std::min(f, sr * 0.44));
        double w0 = TWO_PI * f / sr;
        double alpha = std::sin(w0) / (2.0 * q);
        double a0 = 1.0 + alpha;
        b0 = alpha / a0; b1 = 0.0; b2 = -alpha / a0;
        a1 = (-2.0 * std::cos(w0)) / a0; a2 = (1.0 - alpha) / a0;
    }

    void setLowpass(double f, double q, double sr) {
        f = std::max(20.0, std::min(f, sr * 0.44));
        double w0 = TWO_PI * f / sr, cw = std::cos(w0), sw = std::sin(w0);
        double alpha = sw / (2.0 * q), a0 = 1.0 + alpha;
        b0 = ((1.0 - cw) * 0.5) / a0; b1 = (1.0 - cw) / a0; b2 = b0;
        a1 = (-2.0 * cw) / a0; a2 = (1.0 - alpha) / a0;
    }

    void setHighpass(double f, double q, double sr) {
        f = std::max(15.0, std::min(f, sr * 0.44));
        double w0 = TWO_PI * f / sr, cw = std::cos(w0), sw = std::sin(w0);
        double alpha = sw / (2.0 * q), a0 = 1.0 + alpha;
        b0 = ((1.0 + cw) * 0.5) / a0; b1 = -(1.0 + cw) / a0; b2 = b0;
        a1 = (-2.0 * cw) / a0; a2 = (1.0 - alpha) / a0;
    }

    void setPeaking(double f, double q, double gainDb, double sr) {
        f = std::max(20.0, std::min(f, sr * 0.44));
        double A = std::pow(10.0, gainDb / 40.0);
        double w0 = TWO_PI * f / sr, cw = std::cos(w0), sw = std::sin(w0);
        double alpha = sw / (2.0 * q), a0 = 1.0 + alpha / A;
        b0 = (1.0 + alpha * A) / a0; b1 = (-2.0 * cw) / a0; b2 = (1.0 - alpha * A) / a0;
        a1 = b1; a2 = (1.0 - alpha / A) / a0;
    }

    inline double process(double x) {
        double y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        return y;
    }
};

struct DelayLine {
    std::vector<double> buf;
    int mask = 0;
    int w = 0;

    void init(int sizePow2) {
        buf.assign(sizePow2, 0.0);
        mask = sizePow2 - 1;
        w = 0;
    }
    inline void write(double x) {
        buf[w] = x;
        w = (w + 1) & mask;
    }
    inline double read(double delaySamples) const {
        if (delaySamples < 1.0) delaySamples = 1.0;
        if (delaySamples > mask - 2) delaySamples = mask - 2;
        int i0 = (int)delaySamples;
        double frac = delaySamples - i0;
        double s0 = buf[(w - 1 - i0) & mask];
        double s1 = buf[(w - 2 - i0) & mask];
        return s0 + frac * (s1 - s0);
    }
};

// BMW R 1250 GS v2 (1,254cc Flat-Twin Boxer with BMW ShiftCam, Idle 1,100 RPM, Redline 9,000 RPM)
// Deep, warm, organic 627cc-per-cylinder gas-column physics:
// - Broad, rounded exhaust blowdown + piston pumping waves (zero dry "click" / helicopter impulses at idle!)
// - Resonant 2-in-1 header + catalytic chamber + large oval GS muffler waveguide
// - Authentic throaty 115 Hz / 235 Hz / 420 Hz / 860 Hz boxer acoustic body + BMW ShiftCam transition (~4,900 RPM)
// - Clean natural upper-frequency acoustic roll-off (eliminates synthetic sawtooth/razor buzz!)
struct R1250GSSynth {
    double sr = 192000.0;
    double dt = 1.0 / 192000.0;
    RNG rng;

    double redline = 9000.0;
    double idleRpm = 1100.0;

    // Live control state
    double rpm = 1100.0;
    double rpmTarget = 1100.0;
    double thr = 0.0;
    double thrTarget = 0.0;
    double load = 0.16;
    double shiftCam = 0.0;
    double flapOpen = 0.15;
    double exhaustHeat = 0.30;
    double sinceOffThrottle = 5.0;
    double unburntFuel = 0.0;
    bool igCut = false;

    // Crankshaft & 2 opposed boxer cylinders (even 360-deg firing = 0.0 and 0.5 of 720-deg cycle)
    double crankPhase = 0.0;
    uint64_t cycleCount = 0;
    double idleWander = 0.0;
    double idleLopePhase = 0.0;

    double fireOffsets[2] = {0.000, 0.500};
    // Subtle left/right cylinder acoustic asymmetry (creates the authentic 0.5x boxer growl)
    double cylGainWOT[2]  = {1.00, 0.87};
    double cylGainIdle[2] = {1.00, 0.89};
    double headerDelaySec[2] = {0.00042, 0.00078};

    double prevCylPhase[2] = {0, 0};
    int cylStage[2] = {0, 0};
    double cylAmp[2] = {0.28, 0.25};
    double cylFill[2] = {0.16, 0.16};

    // Per-cylinder broad gas-pressure blowdown envelopes
    double e1[2] = {0, 0}, e2[2] = {0, 0};
    double e3[2] = {0, 0}, e4[2] = {0, 0};
    double m1[2] = {0.99, 0.99}, m2[2] = {0.98, 0.98};
    double m3 = 0.97, m4 = 0.90;
    double cA[2] = {0, 0}, cC[2] = {0, 0};
    double jetEnv[2] = {0, 0};

    // 2-in-1 Boxer Header + Pre-Silencer + Large GS Oval Muffler Waveguide
    DelayLine primLine[2];
    DelayLine midF, midB;
    DelayLine silF, silB;

    double vLP = 0, mLP = 0, oLP = 0, dcEx = 0;

    // Characteristic Boxer overrun burble & afterfire pops
    double popTimer = -1.0;
    double popAmp = 0.0;
    double popEnv = 0.0;
    double burbleEnv = 0.0;

    // Subtle mechanical boxer idle presence
    double tickEnv = 0.0;
    double knockEnv = 0.0;

    // Warm, resonant Boxer Acoustic Body Formants
    Biquad fSubChest;      // ~68 Hz deep boxer chest thump
    Biquad fPreSilencer;   // ~122 Hz pre-silencer / cat chamber Helmholtz body
    Biquad fOvalMuff;      // ~235 Hz main oval GS muffler throat
    Biquad fBoxerBark;     // ~440 Hz signature dry flat-twin bark
    Biquad fShiftCamRoar;  // ~920 Hz ShiftCam open-cam growl
    Biquad fUpperBite;     // ~1,620 Hz crisp exhaust edge under full load
    Biquad eqMudTrim;      // ~310 Hz gentle cleanup when revving high
    Biquad hpSubsonic;     // 32 Hz subsonic cleanup

    // Gas turbulence filters
    Biquad fTurbLow;
    Biquad fTurbMid;
    Biquad fTurbHigh;

    // Overrun burble & pop resonators
    Biquad fPopLow;
    Biquad fPopMid;

    // Dual-snorkel GS Airbox resonators (hollow, deep induction gulp!)
    Biquad fAirboxLow;
    Biquad fAirboxMid;
    Biquad fAirboxSnarl;

    // Mechanical layer
    Biquad fValveTick;
    Biquad fBlockThud;

    // 4-pole natural acoustic roll-off (eliminates synthetic >3.5 kHz digital razor-buzz!)
    Biquad lpNatural1, lpNatural2;

    // Anti-aliasing decimation filters
    Biquad aaL1, aaL2, aaR1, aaR2;

    double dcL = 0, dcR = 0;
    double prevDriveX = 0, prevDriveF = 0;
    double pinkB0 = 0, pinkB1 = 0, pinkB2 = 0;

    void init(double internalSr = 192000.0) {
        sr = internalSr;
        dt = 1.0 / sr;

        for (int k = 0; k < 2; k++) primLine[k].init(1024);
        midF.init(4096); midB.init(4096);
        silF.init(4096); silB.init(4096);

        // Rounded, meaty exhaust-valve pressure front with crisp valve-opening bark
        m3 = std::exp(-2400.0 / sr);
        m4 = std::exp(-10500.0 / sr);

        fSubChest.setBandpass(70.0, 0.95, sr);
        fPreSilencer.setBandpass(128.0, 1.15, sr);
        fOvalMuff.setBandpass(255.0, 1.10, sr);
        fBoxerBark.setBandpass(485.0, 1.05, sr);
        fShiftCamRoar.setBandpass(1050.0, 1.00, sr);
        fUpperBite.setBandpass(1920.0, 1.00, sr);
        eqMudTrim.setPeaking(260.0, 1.10, -4.5, sr);
        hpSubsonic.setHighpass(36.0, 0.707, sr);

        fTurbLow.setBandpass(165.0, 0.85, sr);
        fTurbMid.setBandpass(560.0, 0.85, sr);
        fTurbHigh.setBandpass(1450.0, 0.85, sr);

        fPopLow.setBandpass(112.0, 1.20, sr);
        fPopMid.setBandpass(330.0, 1.15, sr);

        fAirboxLow.setBandpass(165.0, 1.15, sr);
        fAirboxMid.setBandpass(430.0, 1.15, sr);
        fAirboxSnarl.setBandpass(980.0, 1.05, sr);

        fValveTick.setBandpass(2100.0, 1.40, sr);
        fBlockThud.setBandpass(420.0, 1.15, sr);

        lpNatural1.setLowpass(2400.0, 0.707, sr);
        lpNatural2.setLowpass(3200.0, 0.707, sr);

        aaL1.setLowpass(14000.0, 0.5412, sr);
        aaL2.setLowpass(14000.0, 1.3066, sr);
        aaR1.setLowpass(14000.0, 0.5412, sr);
        aaR2.setLowpass(14000.0, 1.3066, sr);
    }

    inline double aaTanh(double x) {
        double ax = std::fabs(x);
        double F = ax + std::log(1.0 + std::exp(-2.0 * ax));
        double d = x - prevDriveX;
        double y = (std::fabs(d) > 1e-5) ? ((F - prevDriveF) / d) : std::tanh(0.5 * (x + prevDriveX));
        prevDriveX = x;
        prevDriveF = F;
        return y;
    }

    inline double nextTurbulence() {
        double w = rng.bi();
        pinkB0 = 0.99765 * pinkB0 + w * 0.0990460;
        pinkB1 = 0.96300 * pinkB1 + w * 0.2965164;
        pinkB2 = 0.57000 * pinkB2 + w * 1.0526913;
        return (pinkB0 + pinkB1 + pinkB2 + w * 0.1848) * 0.18;
    }

    void igniteCylinder(int k, double fill, double rn) {
        if (k == 0) {
            double im = 1.0 - (rpm - idleRpm) / (idleRpm * 0.75);
            im = (thr > 0.12 || im < 0.0) ? 0.0 : (im > 1.0 ? 1.0 : im);
            idleWander = idleWander * 0.82 + rng.bi() * 0.020 * im;
        }

        bool atRedline = (rpm >= redline * 0.965);
        bool cutThisCyl = false;
        if (igCut) {
            if (!atRedline) {
                cutThisCyl = true;
            } else {
                cutThisCyl = (((cycleCount + k) % 2) == 0);
            }
        }

        double loadBlend = std::min(1.0, fill * 1.30);
        double cGain = cylGainIdle[k] + (cylGainWOT[k] - cylGainIdle[k]) * loadBlend;

        double A = 0.0;
        if (cutThisCyl) {
            A = 0.07 * cGain;
            unburntFuel = std::min(2.4, unburntFuel + (0.45 + fill) * 0.55);
        } else if (thr < 0.045 && rn > 0.18) {
            double decelScatter = 1.0 + rng.bi() * 0.14;
            A = (0.19 + 0.09 * (1.0 - 0.4 * rn)) * cGain * decelScatter;
            unburntFuel = std::min(1.8, unburntFuel + 0.15);
        } else {
            // Natural cycle-to-cycle combustion scatter gives raw, organic engine texture instead of static buzz!
            double roughScatter = (0.095 + 0.055 * (1.0 - fill));
            A = (0.32 + 0.68 * std::pow(fill, 0.70)) * (1.0 + rng.gauss() * roughScatter) * cGain;

            double im = std::max(0.0, 1.0 - (rpm - idleRpm) / (idleRpm * 0.85));
            if (im > 0.1 && thr < 0.08) {
                A *= (1.0 + 0.08 * im * std::sin(TWO_PI * idleLopePhase + k * PI));
            }

            if (unburntFuel > 0.30) {
                A *= (1.0 + 0.34 * std::min(1.1, unburntFuel));
            }
            unburntFuel *= 0.25;
        }

        cylAmp[k] = std::max(0.05, A);
        cylFill[k] = fill;
        knockEnv += cylAmp[k] * (0.28 + 0.72 * fill) * (0.50 - 0.25 * rn);
    }

    void openExhaustValve(int k, double fracSample, double rn) {
        double A = cylAmp[k];
        double f = cylFill[k];

        double te = std::max(0.0, std::min(1.0, fracSample)) * dt;

        // Broad, meaty 627cc gas-column pulse!
        // At idle: ~7.2 ms decay and ~1.9 ms rise -> deep, connected, warm boxer rumble instead of isolated clicks!
        // At high RPM: tightens proportionally to firing period so pulses remain distinct and punchy!
        double g = 1.0 - f;
        double softFactor = 1.0 + 2.8 * g * g;
        double tau = (0.0072 / (1.0 + 2.85 * rn)) * (0.94 + 0.12 * rng.uniform());
        double idec = 1.0 / (tau * (1.15 - 0.30 * f));
        double irise = 1.0 / ((0.00185 - 0.00110 * std::min(1.0, f * 1.20)) / (1.0 + 1.8 * rn) * softFactor);

        double norm = 0.44;
        cA[k] = A * (1.38 - 0.30 * rn) * norm;
        cC[k] = A * (0.22 + 0.78 * f * f) * (0.68 + 0.58 * flapOpen + 0.38 * shiftCam) * norm;

        m1[k] = std::exp(-idec / sr);
        m2[k] = std::exp(-(idec + irise) / sr);

        e1[k] = e1[k] * 0.20 + std::exp(-te * idec);
        e2[k] = e2[k] * 0.20 + std::exp(-te * (idec + irise));
        e3[k] = std::exp(-te * 2400.0);
        e4[k] = std::exp(-te * 10500.0);

        jetEnv[k] = (0.20 + 0.58 * A) * (0.35 + 0.55 * rn + 0.20 * flapOpen);

        // Classic R 1250 GS deep dry overrun burble & occasional pop
        if ((thr < 0.05 || igCut) && unburntFuel > 0.24) {
            double hot = std::exp(-sinceOffThrottle / 2.2);
            double band = std::max(0.0, std::min(1.0, (rn - 0.14) / 0.22));
            double r = rng.uniform();
            if (r < (0.26 + 0.30 * hot) * band) {
                burbleEnv = std::max(burbleEnv, (0.09 + 0.12 * rng.uniform()) * (0.45 + 0.55 * band));
                unburntFuel *= 0.76;
            }
            if (popTimer < 0.0 && popEnv < 0.03 && r < (0.015 + 0.040 * hot) * band) {
                popAmp = (0.20 + 0.24 * rng.uniform()) * (0.5 + 0.5 * hot);
                popTimer = rng.uniform() * 0.006;
                unburntFuel = 0.0;
            }
        }
    }

    inline void stepSample(double &outL, double &outR) {
        double kRpm = 1.0 - std::exp(-1.0 / (0.0075 * sr));
        double kThr = 1.0 - std::exp(-1.0 / (0.0060 * sr));
        rpm += (rpmTarget - rpm) * kRpm;
        thr += (thrTarget - thr) * kThr;

        double cThr = std::max(0.0, std::min(1.0, thr));
        double cRpm = std::max(450.0, rpm);
        double rn = cRpm / redline;

        if (cThr < 0.06) sinceOffThrottle += dt;
        else if (cThr > 0.30) sinceOffThrottle = 0.0;

        double t15 = cThr * std::sqrt(cThr);
        double fT = t15 / (t15 + 0.22 * rn * (1.0 - t15) + 1e-4);
        double fI = std::min(0.28, 0.21 * idleRpm / cRpm);
        double fill = std::max(fT, fI);

        load += (fill - load) * (1.0 - std::exp(-1.0 / (0.020 * sr)));
        exhaustHeat += (0.5 * fill + 0.5 * rn - exhaustHeat) * (1.0 - std::exp(-1.0 / (0.90 * sr)));

        // BMW ShiftCam cam-profile switch (~4,900 RPM or ~3,900 RPM at full throttle)
        double scTarget = (cRpm > (5050.0 - 1150.0 * cThr)) ? 1.0 : 0.0;
        shiftCam += (scTarget - shiftCam) * (1.0 - std::exp(-1.0 / (0.055 * sr)));

        // Electronic exhaust flap
        double flapTarget = std::min(1.0, 0.14 + 0.76 * std::pow(cThr, 0.70) + 0.35 * rn);
        flapOpen += (flapTarget - flapOpen) * (1.0 - std::exp(-1.0 / (0.040 * sr)));

        double pinkNz = nextTurbulence();
        double turbLow  = fTurbLow.process(pinkNz);
        double turbMid  = fTurbMid.process(pinkNz);
        double turbHigh = fTurbHigh.process(pinkNz);

        idleLopePhase += 1.10 * dt;
        if (idleLopePhase >= 1.0) idleLopePhase -= 1.0;

        double dph = cRpm * (1.0 + idleWander) / (120.0 * sr);
        crankPhase += dph;
        if (crankPhase >= 1.0) {
            crankPhase -= 1.0;
            cycleCount++;
        }

        double intakeFlow = 0.0;
        double u = 0.0;
        double totalJetFlow = 0.0;
        double idleTickMask = std::max(0.0, 1.0 - (cRpm - 1100.0) / 1300.0);

        for (int k = 0; k < 2; k++) {
            double p = crankPhase - fireOffsets[k];
            if (p < 0.0) p += 1.0;
            int st = cylStage[k];

            e1[k] *= m1[k];
            e2[k] *= m2[k];
            e3[k] *= m3;
            e4[k] *= m4;

            if (p < prevCylPhase[k]) {
                cylStage[k] = 0;
                openExhaustValve(k, p / dph, rn);
            } else if (st == 0 && p >= 0.34) {
                cylStage[k] = 1;
                tickEnv += (0.45 + 0.55 * rng.uniform()) * 0.38 * idleTickMask;
            } else if (st == 1 && p >= 0.58) {
                cylStage[k] = 2;
                tickEnv += (0.50 + 0.50 * rng.uniform()) * 0.38 * idleTickMask;
            } else if (st == 2 && p >= 0.82) {
                cylStage[k] = 3;
                igniteCylinder(k, fill, rn);
            }
            prevCylPhase[k] = p;

            // Main rounded blowdown pressure wave
            double cylU = cA[k] * (e1[k] - e2[k]) + cC[k] * (e3[k] - e4[k]);

            // Deep, connected piston exhaust-stroke gas pumping wave (0.00 .. 0.48 of 720-deg cycle)
            // Keeps the exhaust pipe acoustically alive between firings so idle is a warm, meaty boxer rumble!
            if (p < 0.48) {
                double x = p / 0.48;
                double s = std::sin(PI * x);
                double pumpWave = (0.24 + cylAmp[k] * 0.32) * 0.45 * (s * s);
                // Slight second-harmonic chamber oscillation inside the exhaust stroke
                double harm2 = 0.14 * cylAmp[k] * std::sin(TWO_PI * x) * s;
                cylU += pumpWave + harm2;
            }

            jetEnv[k] *= std::exp(-1.0 / (0.0045 * sr));
            double portJet = jetEnv[k] * (turbLow * 0.65 + turbMid * (0.45 + 0.45 * flapOpen) + turbHigh * (0.18 + 0.30 * shiftCam * load));
            totalJetFlow += jetEnv[k];

            // Subtle cycle-modulated gas turbulence (organic combustion roughness)
            cylU = cylU * (1.0 + 0.22 * turbLow + 0.20 * turbMid * load) + portJet * 0.14;

            double heatScale = 1.06 - 0.10 * exhaustHeat;
            primLine[k].write(cylU);
            u += primLine[k].read(headerDelaySec[k] * heatScale * sr);

            // Huge twin intake stroke (0.28 .. 0.68) -> deep hollow GS airbox gulp!
            if (p > 0.28 && p < 0.68) {
                double x = (p - 0.28) / 0.40;
                double s = std::sin(PI * x);
                intakeFlow += (s * s) * cylGainWOT[k];
            }
        }

        // Overrun burble & deep dry pops
        if (burbleEnv > 0.001) {
            double bRaw = burbleEnv * (turbLow * 1.35 + turbMid * 0.55);
            u += fPopLow.process(bRaw) * 0.90;
            burbleEnv *= std::exp(-1.0 / (0.022 * sr));
        }
        if (popTimer >= 0.0) {
            popTimer -= dt;
            if (popTimer < 0.0) popEnv = popAmp;
        }
        if (popEnv > 0.001) {
            double pRaw = popEnv * (0.55 + 0.70 * pinkNz);
            u += fPopLow.process(pRaw) * 0.95 + fPopMid.process(pRaw) * 0.65;
            popEnv *= std::exp(-1.0 / (0.0055 * sr));
        }

        // Realistic BMW R 1250 GS 2-in-1 Header + Pre-Silencer + Large Oval End-Muffler Waveguide
        double heatScale = 1.06 - 0.10 * exhaustHeat;
        double dMid = 0.00215 * heatScale * sr; // ~0.74m primary+collector pipe (~230 Hz half-wave)
        double dSil = 0.00280 * heatScale * sr; // ~0.96m cat+muffler resonance path (~180 Hz)

        double aFo = midF.read(dMid);
        double aBo = midB.read(dMid);
        double bFo = silF.read(dSil);
        double bBo = silB.read(dSil);

        double kV = 1.0 - std::exp(-TWO_PI * (1650.0 + 1150.0 * flapOpen) / sr);
        double kM = 1.0 - std::exp(-TWO_PI * (620.0 + 380.0 * flapOpen) / sr);
        double kO = 1.0 - std::exp(-TWO_PI * 460.0 / sr);

        vLP += (aBo - vLP) * kV;
        double rStep = -0.28;
        double inB = (1.0 + rStep) * aFo - rStep * bBo;
        mLP += (inB - mLP) * kM;
        double packingAbsorb = 0.42 - 0.12 * flapOpen;
        inB = (inB + (mLP - inB) * packingAbsorb) * 0.93;

        oLP += (bFo - oLP) * kO;
        double rTail = 0.48; // Strong warm low-end muffler resonance!
        double backWave = -rTail * oLP;

        double rCollector = 0.42;
        midF.write(u + rCollector * vLP);
        midB.write(rStep * aFo + (1.0 - rStep) * bBo);
        silF.write(inB);
        silB.write(backWave);

        double q = bFo - backWave;
        double kDC = 1.0 - std::exp(-TWO_PI * 18.0 / sr);
        dcEx += (q - dcEx) * kDC;
        double qh = hpSubsonic.process(q - dcEx);

        // Warm, throaty BMW Boxer Acoustic Body Formants with crisp open-flap presence
        double lowTrim = 1.0 / (1.0 + 3.4 * rn * rn);
        double ex = qh * 1.12
                  + fSubChest.process(qh) * (1.55 * lowTrim)
                  + fPreSilencer.process(qh) * (1.75 * (0.35 + 0.65 * lowTrim))
                  + fOvalMuff.process(qh) * (1.70 + 0.40 * load)
                  + fBoxerBark.process(qh) * (1.15 + 1.35 * flapOpen * (0.4 + 0.6 * load))
                  + fShiftCamRoar.process(qh) * (0.65 + 1.35 * (0.45 * shiftCam + 0.55 * rn) * load)
                  + fUpperBite.process(qh) * (0.35 + 1.05 * flapOpen * (0.4 + 0.6 * shiftCam) * load);

        if (rn > 0.28) {
            double mBlend = std::min(1.0, (rn - 0.28) / 0.42);
            ex = (1.0 - mBlend) * ex + mBlend * eqMudTrim.process(ex);
        }

        // Strictly pulse-gated exhaust gas roughness (clean, zero continuous noise floor!)
        double flowEnv = std::fabs(qh) * 1.35 + 0.14 * totalJetFlow;
        double gasRoar = (turbLow * 0.35 * lowTrim + turbMid * 0.52 + turbHigh * (0.32 + 0.42 * shiftCam))
                       * flowEnv * (0.25 + 0.75 * load) * (0.30 + 0.70 * rn);
        ex += gasRoar * 0.18;

        // Smooth, warm exhaust-pressure saturation
        double drive = (1.40 + 0.38 * load + 0.16 * shiftCam);
        ex = (aaTanh(ex * drive + 0.04) - 0.0399);

        // ---- BMW R 1250 GS Dual-Snorkel Airbox Induction Growl ----
        double rawIntake = intakeFlow * (0.42 + 0.70 * turbLow + 0.60 * turbMid) * (0.35 + 0.65 * rn);
        double inn = (fAirboxLow.process(rawIntake) * (1.25 * (0.4 + 0.6 * lowTrim))
                    + fAirboxMid.process(rawIntake) * (1.15 + 0.45 * shiftCam)
                    + fAirboxSnarl.process(rawIntake) * (0.70 + 0.80 * shiftCam * load))
                    * (0.16 + 0.46 * std::pow(cThr, 0.85));

        // ---- Subtle Mechanical Boxer Layer (cam chain / valves mainly at idle) ----
        double me = fValveTick.process(pinkNz * tickEnv) * 0.15
                  + fBlockThud.process(pinkNz * knockEnv) * (0.30 * lowTrim);
        tickEnv *= std::exp(-1.0 / (0.0012 * sr));
        knockEnv *= std::exp(-1.0 / (0.0026 * sr));

        double totalMono = ex * 0.94 + inn * 0.38 + me * 0.14;

        // Clean 4-pole natural acoustic roll-off (2,200 Hz at idle -> 5,300 Hz at full ShiftCam WOT):
        // Open, crisp, present boxer bark without any muffled underwater feel or >6 kHz synthetic buzz!
        double topCut = 2200.0 + 3100.0 * std::min(1.0, 0.62 * load + 0.38 * rn + 0.18 * shiftCam);
        lpNatural1.setLowpass(topCut, 0.707, sr);
        lpNatural2.setLowpass(topCut * 1.25, 0.707, sr);
        double coreOut = lpNatural2.process(lpNatural1.process(totalMono));

        double rawL = coreOut * 0.98 + inn * 0.04;
        double rawR = coreOut * 1.02 + ex * 0.03;

        dcL += (rawL - dcL) * kDC;
        dcR += (rawR - dcR) * kDC;
        rawL -= dcL;
        rawR -= dcR;

        outL = aaL2.process(aaL1.process(rawL));
        outR = aaR2.process(aaR1.process(rawR));
    }
};

static inline double softMasterClip(double x) {
    double a = std::fabs(x);
    if (a <= 0.72) return x;
    double y = 0.72 + 0.26 * std::tanh((a - 0.72) * 3.5);
    return (x < 0.0) ? -y : y;
}

void writeWav(const std::string &path, const std::vector<float> &L, const std::vector<float> &R, int sampleRate = 48000) {
    FILE *f = std::fopen(path.c_str(), "wb");
    if (!f) return;
    uint32_t numSamples = (uint32_t)L.size();
    uint32_t dataBytes = numSamples * 2 * sizeof(int16_t);
    uint32_t riffSize = 36 + dataBytes;
    uint16_t audioFormat = 1, numChannels = 2, bitsPerSample = 16;
    uint32_t sr = (uint32_t)sampleRate, byteRate = sr * 4;
    uint16_t blockAlign = 4;
    uint32_t fmtSize = 16;

    std::fwrite("RIFF", 1, 4, f); std::fwrite(&riffSize, 4, 1, f);
    std::fwrite("WAVEfmt ", 1, 8, f); std::fwrite(&fmtSize, 4, 1, f);
    std::fwrite(&audioFormat, 2, 1, f); std::fwrite(&numChannels, 2, 1, f);
    std::fwrite(&sr, 4, 1, f); std::fwrite(&byteRate, 4, 1, f);
    std::fwrite(&blockAlign, 2, 1, f); std::fwrite(&bitsPerSample, 2, 1, f);
    std::fwrite("data", 1, 4, f); std::fwrite(&dataBytes, 4, 1, f);

    std::vector<int16_t> pcm(numSamples * 2);
    for (uint32_t i = 0; i < numSamples; i++) {
        float cl = std::max(-0.98f, std::min(0.98f, L[i]));
        float cr = std::max(-0.98f, std::min(0.98f, R[i]));
        pcm[i * 2]     = (int16_t)std::lrint(cl * 32767.0f);
        pcm[i * 2 + 1] = (int16_t)std::lrint(cr * 32767.0f);
    }
    std::fwrite(pcm.data(), sizeof(int16_t), pcm.size(), f);
    std::fclose(f);
}

void renderSeamlessLoop(const std::string &path, double targetRpm, double targetThr, bool limiterBounce, double durationSec = 4.0) {
    const int outSr = 48000;
    const int oversample = 4;
    const double intSr = outSr * oversample;

    R1250GSSynth synth;
    synth.init(intSr);
    synth.rpm = synth.rpmTarget = targetRpm;
    synth.thr = synth.thrTarget = targetThr;

    int warmupSamples = (int)(1.2 * outSr);
    int loopSamples   = (int)(durationSec * outSr);
    double cycleSec = 120.0 / targetRpm;
    int cycles = std::max(1, (int)std::lrint(durationSec / cycleSec));
    if (!limiterBounce) {
        loopSamples = (int)std::lrint(cycles * cycleSec * outSr);
    }
    int overlapSamples = std::min((int)(0.45 * outSr), loopSamples / 4);
    int overlapCycles = std::max(1, (int)std::lrint((overlapSamples / (double)outSr) / cycleSec));
    overlapSamples = std::min(loopSamples / 3, (int)std::lrint(overlapCycles * cycleSec * outSr));

    int totalGen = warmupSamples + loopSamples + overlapSamples;
    std::vector<float> rawL(totalGen), rawR(totalGen);

    bool limCut = false;
    double simRpm = targetRpm;
    double dt = 1.0 / outSr;

    for (int i = 0; i < totalGen; i++) {
        if (limiterBounce) {
            if (!limCut && simRpm >= 9000.0) limCut = true;
            else if (limCut && simRpm <= 8720.0) limCut = false;
            simRpm += (limCut ? -8500.0 : 10500.0) * dt;
            synth.igCut = limCut;
            synth.rpmTarget = simRpm;
            synth.thrTarget = 1.0;
        }
        double l = 0, r = 0;
        for (int o = 0; o < oversample; o++) synth.stepSample(l, r);
        rawL[i] = (float)softMasterClip(l * 0.92);
        rawR[i] = (float)softMasterClip(r * 0.92);
    }

    std::vector<float> outL(loopSamples), outR(loopSamples);
    for (int i = 0; i < loopSamples; i++) {
        outL[i] = rawL[warmupSamples + i];
        outR[i] = rawR[warmupSamples + i];
    }
    for (int i = 0; i < overlapSamples; i++) {
        double t = (double)i / (double)overlapSamples;
        double wIn = 0.5 - 0.5 * std::cos(PI * t);
        double wOut = 1.0 - wIn;
        outL[i] = (float)(outL[i] * wIn + rawL[warmupSamples + loopSamples + i] * wOut);
        outR[i] = (float)(outR[i] * wIn + rawR[warmupSamples + loopSamples + i] * wOut);
    }

    writeWav(path, outL, outR, outSr);
}

void renderRpmSweep(const std::string &path, double durationSec = 16.0) {
    const int outSr = 48000;
    const int oversample = 4;
    const double intSr = outSr * oversample;

    R1250GSSynth synth;
    synth.init(intSr);
    synth.rpm = synth.rpmTarget = 1100.0;
    synth.thr = synth.thrTarget = 0.0;

    int warmup = (int)(0.5 * outSr);
    double l = 0, r = 0;
    for (int i = 0; i < warmup * oversample; i++) synth.stepSample(l, r);

    int totalSamples = (int)(durationSec * outSr);
    std::vector<float> outL(totalSamples), outR(totalSamples);

    bool limCut = false;
    double simRpm = 1100.0;
    double dt = 1.0 / outSr;

    for (int i = 0; i < totalSamples; i++) {
        double t = (double)i * dt;
        if (t < 1.2) {
            synth.rpmTarget = 1100.0;
            synth.thrTarget = (t > 0.8) ? ((t - 0.8) / 0.4) * 0.78 : 0.0;
            synth.igCut = false;
        } else if (t < durationSec - 1.6) {
            double u = (t - 1.2) / (durationSec - 2.8);
            double curve = 0.45 * u + 0.55 * u * u;
            simRpm = 1100.0 + (9000.0 - 1100.0) * curve;
            synth.rpmTarget = simRpm;
            synth.thrTarget = 0.78 + 0.22 * u;
            synth.igCut = false;
        } else {
            if (!limCut && simRpm >= 9000.0) limCut = true;
            else if (limCut && simRpm <= 8720.0) limCut = false;
            simRpm += (limCut ? -8500.0 : 10500.0) * dt;
            synth.rpmTarget = simRpm;
            synth.thrTarget = 1.0;
            synth.igCut = limCut;
        }

        for (int o = 0; o < oversample; o++) synth.stepSample(l, r);
        outL[i] = (float)softMasterClip(l * 0.92);
        outR[i] = (float)softMasterClip(r * 0.92);
    }

    writeWav(path, outL, outR, outSr);
}

double gsTorque(double rn) {
    static const double pts[8][2] = {
        {0.00, 0.72}, {0.18, 0.84}, {0.35, 0.91}, {0.52, 0.96},
        {0.69, 1.00}, {0.84, 0.96}, {0.94, 0.88}, {1.00, 0.80}
    };
    if (rn <= 0.0) return pts[0][1];
    for (int i = 1; i < 8; i++) {
        if (rn <= pts[i][0]) {
            double u = (rn - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
            return pts[i - 1][1] + u * (pts[i][1] - pts[i - 1][1]);
        }
    }
    return std::max(0.0, pts[7][1] - (rn - 1.0) * 5.0);
}

void renderFullDemo(const std::string &path) {
    const int outSr = 48000;
    const int oversample = 4;
    const double intSr = outSr * oversample;
    const double durationSec = 32.0;

    R1250GSSynth synth;
    synth.init(intSr);
    synth.rpm = synth.rpmTarget = 1100.0;
    synth.thr = synth.thrTarget = 0.0;

    int warmup = (int)(0.5 * outSr);
    double l = 0, r = 0;
    for (int i = 0; i < warmup * oversample; i++) synth.stepSample(l, r);

    int totalSamples = (int)(durationSec * outSr);
    std::vector<float> outL(totalSamples), outR(totalSamples);

    double gears[6] = {24.0, 34.5, 44.0, 53.0, 61.5, 70.0};
    int gear = -1;
    double speed = 0.0;
    double simRpm = 1100.0;
    double thr = 0.0;
    double shiftCooldown = 0.0;
    double qsCutTimer = 0.0;
    double upshiftGlideTimer = 0.0;
    double upshiftStartRpm = 8800.0;
    double downshiftTimer = 0.0;
    double downshiftStartRpm = 5000.0;
    bool limBounce = false;
    double dt = 1.0 / outSr;

    for (int i = 0; i < totalSamples; i++) {
        double t = (double)i * dt;
        double wantThr = 0.0;
        double brake = 0.0;
        bool inDrive = false;

        if (t < 8.6) {
            inDrive = false;
            if (t >= 1.8 && t < 2.18) wantThr = 0.78;
            else if (t >= 3.1 && t < 3.55) wantThr = 0.94;
            else if (t >= 4.6 && t < 4.86) wantThr = 0.85;
            else if (t >= 5.15 && t < 5.55) wantThr = 0.96;
            else if (t >= 6.2 && t < 7.45) wantThr = 1.00;
            else wantThr = 0.0;
        } else if (t < 19.6) {
            inDrive = true;
            wantThr = 1.0;
            brake = 0.0;
        } else if (t < 24.8) {
            inDrive = true;
            wantThr = 0.0;
            brake = (t > 20.0) ? 0.85 : 0.0;
        } else if (t < 28.4) {
            inDrive = true;
            wantThr = 1.0;
            brake = 0.0;
        } else if (t < 30.3) {
            inDrive = true;
            wantThr = 0.0;
            brake = 1.05;
        } else {
            inDrive = false;
            wantThr = 0.0;
            brake = 0.0;
        }

        if (inDrive && gear < 0) { gear = 0; speed = 2.8; limBounce = false; }
        if (!inDrive && gear >= 0) { gear = -1; speed = 0.0; limBounce = false; }

        if (downshiftTimer > 0.0) {
            double u = 1.0 - (downshiftTimer / 0.13);
            wantThr = std::max(wantThr, 0.42 * std::sin(PI * u));
        }

        double rate = (wantThr > thr) ? 14.0 : 18.0;
        thr += std::max(-rate * dt, std::min(rate * dt, wantThr - thr));

        bool cut = false;

        if (gear < 0) {
            double n = simRpm / 9000.0;
            double dRpm = (thr * 24500.0 * gsTorque(n)
                         - (850.0 + 7200.0 * n) * (1.0 - thr * 0.60)
                         + (simRpm > 1100.0 ? 0.0 : 4500.0)) * dt;
            simRpm += dRpm;
            if (simRpm < 1100.0 && thr < 0.05) {
                simRpm += (1100.0 - simRpm) * 7.0 * dt;
            }
            if (!limBounce && simRpm >= 9000.0 && thr > 0.3) limBounce = true;
            else if (limBounce && (simRpm <= 8720.0 || thr < 0.2)) limBounce = false;

            if (limBounce) {
                cut = true;
                simRpm -= 24000.0 * dt;
            }
            synth.rpmTarget = simRpm;
        } else {
            double n = speed / gears[gear];
            if (shiftCooldown <= 0.0) {
                if (n > 0.978 && gear < 5 && thr > 0.2) {
                    upshiftStartRpm = simRpm;
                    gear++;
                    shiftCooldown = 0.35;
                    qsCutTimer = 0.072;
                    upshiftGlideTimer = 0.105;
                    limBounce = false;
                    n = speed / gears[gear];
                } else if (gear > 0 && (speed / gears[gear - 1]) < (brake > 0.2 ? 0.76 : 0.62)) {
                    downshiftStartRpm = simRpm;
                    gear--;
                    shiftCooldown = 0.62;
                    if (brake > 0.2) downshiftTimer = 0.13;
                    limBounce = false;
                    n = speed / gears[gear];
                }
            }
            shiftCooldown -= dt;
            if (qsCutTimer > 0.0) {
                qsCutTimer -= dt;
                cut = true;
            }

            if (!limBounce && n >= 0.999 && thr > 0.3) limBounce = true;
            else if (limBounce && (n <= 0.984 || thr < 0.2)) limBounce = false;
            if (limBounce) cut = true;

            double K = 320.0;
            double accel = ((limBounce || qsCutTimer > 0.0) ? -7.5 : (thr * K * gsTorque(n) / gears[gear]))
                         - (1.0 - thr) * (1.15 + 2.8 * n)
                         - 0.00145 * speed * speed
                         - brake * 9.5;
            speed = std::max(0.0, speed + accel * dt);
            n = speed / gears[gear];

            double nEff = n;
            if (gear == 0 && n < 0.32) {
                double clutchProgress = n / 0.32;
                double launchSlip = (1100.0 / 9000.0) + thr * (0.14 + 0.18 * clutchProgress);
                nEff = std::max(n, launchSlip);
            }
            nEff = std::max(nEff, 1100.0 / 9000.0);
            double targetGearRpm = nEff * 9000.0;

            if (upshiftGlideTimer > 0.0) {
                upshiftGlideTimer -= dt;
                double u = 1.0 - (upshiftGlideTimer / 0.105);
                double s = u * u * (3.0 - 2.0 * u);
                simRpm = upshiftStartRpm + (targetGearRpm - upshiftStartRpm) * s;
            } else if (downshiftTimer > 0.0) {
                downshiftTimer -= dt;
                double u = 1.0 - (downshiftTimer / 0.13);
                double blipOvershoot = 240.0 * std::sin(PI * u);
                double s = u * u * (3.0 - 2.0 * u);
                simRpm = downshiftStartRpm + (targetGearRpm - downshiftStartRpm) * s + blipOvershoot;
            } else {
                simRpm = targetGearRpm;
            }
            synth.rpmTarget = simRpm;
        }

        synth.thrTarget = thr;
        synth.igCut = cut;

        for (int o = 0; o < oversample; o++) synth.stepSample(l, r);
        outL[i] = (float)softMasterClip(l * 0.92);
        outR[i] = (float)softMasterClip(r * 0.92);
    }

    writeWav(path, outL, outR, outSr);
}

int main(int argc, char **argv) {
    std::string outDir = (argc > 1) ? argv[1] : ".";
    std::printf("Synthesizing BMW R 1250 GS Boxer (1,254cc ShiftCam, 9,000 RPM) v2 audio files into %s ...\n", outDir.c_str());

    renderFullDemo(outDir + "/r1250gs_full_demo.wav");
    renderRpmSweep(outDir + "/r1250gs_rpm_sweep_1100_9000.wav", 16.0);
    renderSeamlessLoop(outDir + "/r1250gs_loop_idle_1100rpm.wav", 1100.0, 0.02, false, 4.0);
    renderSeamlessLoop(outDir + "/r1250gs_loop_low_2500rpm.wav", 2500.0, 0.42, false, 4.0);
    renderSeamlessLoop(outDir + "/r1250gs_loop_mid_5000rpm.wav", 5000.0, 0.72, false, 4.0);
    renderSeamlessLoop(outDir + "/r1250gs_loop_high_7000rpm.wav", 7000.0, 0.90, false, 4.0);
    renderSeamlessLoop(outDir + "/r1250gs_loop_redline_9000rpm.wav", 9000.0, 1.00, false, 4.0);
    renderSeamlessLoop(outDir + "/r1250gs_loop_limiter_9000rpm.wav", 9000.0, 1.00, true, 4.0);

    std::printf("Done!\n");
    return 0;
}
