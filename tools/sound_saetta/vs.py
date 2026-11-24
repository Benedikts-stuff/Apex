# corpus playback: long stretches of the recordings, played slightly faster or slower so their revs follow the target's (varispeed),
# a new stretch only when revs, load or the recording itself no longer fit - joined with a phase-aligned 40 ms crossfade
import numpy as np, wave, json, sys, os
from scipy_free import hp_fast
SR = 44100; FR = 441                                                         # analysis frames of 10 ms
SOURCES = [('pC44.wav', 'pC_track.npz', 0.0), ('pA44.wav', 'pA_track.npz', 0.0), ('pB44.wav', 'pB_track.npz', 0.0), ('rec44.wav', 'track2.npz', 0.6)]   # last: a penalty (wind)
class Src:
    def __init__(self, fn, trk, pen):
        w = wave.open(fn.replace('.wav', os.environ.get('SUF', '') + '.wav')); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
        x = hp_fast(x, SR, 90.0); self.x = x / (np.sqrt(np.mean(x ** 2)) + 1e-9) * 0.1; self.pen = pen
        d = np.load(trk); tt, f0, conf = d['t'], d['f0'], d['conf']; n = len(self.x) // FR; tf = (np.arange(n) + 0.5) * FR / SR
        self.rpm = np.interp(tf, tt, f0 * 30); lr = np.log(self.rpm)
        sm = np.convolve(lr, np.ones(41) / 41, mode='same'); self.rate = np.gradient(sm, 0.01)                  # d ln(rpm)/dt, smoothed over 0.4 s
        fast = np.gradient(np.convolve(lr, np.ones(5) / 5, mode='same'), 0.01)
        rms = np.sqrt((self.x[:n * FR].reshape(n, FR) ** 2).mean(1)); med = np.array([np.median(rms[max(0, i - 50):i + 50]) for i in range(n)])
        good = (rms > 0.5 * med) & (rms < 2.0 * med) & (np.interp(tf, tt, conf) > np.percentile(conf, 20))
        bad = ~good
        for i in np.nonzero(fast < -1.2)[0]: bad[max(0, i - 15):i + 15] = True                                     # gear shifts
        self.st = np.where(self.rate > 0.06, 1, np.where(self.rate < -0.04, 0, 2)); self.bad = bad; self.n = n
        if os.environ.get('KEEP'):
            kk = np.load('keep.npz')['arr_%d' % [q[0] for q in SOURCES].index(fn)]; self.bad = bad = bad | ~kk[:n]
        # a place to start a stretch: good for the next 0.3 s and in one state
        run = np.convolve(bad.astype(float), np.ones(30), mode='full')[29:29 + n] == 0
        same = np.zeros(n, bool)
        for q in range(3):
            c = np.convolve((self.st == q).astype(float), np.ones(30), mode='full')[29:29 + n] > 29.5; same |= c & (self.st == q)
        self.start_ok = run & same
    def rpm_at(self, p): return np.interp(p / FR - 0.5, np.arange(self.n), self.rpm)
    def frame(self, p): return min(self.n - 1, max(0, int(p / FR)))
def target(segs):
    b = np.cumsum([0] + [s[3] for s in segs]); n = int(b[-1] * SR / 64)
    t = np.arange(n) * 64 / SR; k = np.clip(np.searchsorted(b, t, side='right') - 1, 0, len(segs) - 1)
    S = np.array(segs); r = S[k, 0] + (S[k, 1] - S[k, 0]) * (t - b[k]) / S[k, 3]; thr = S[k, 2]
    lr = np.log(r); rate = np.gradient(np.convolve(lr, np.ones(31) / 31, mode='same'), 64 / SR)
    st = np.where(thr >= 0.6, 1, np.where(thr <= 0.05, 0, 2)); return r, rate, st
LOG = []; KLOG = []; WHY = []; SEEKS = []; LOC = float(os.environ.get('LOC', '0.015')); SPLIT = int(os.environ.get('SPLIT', '63')); NC = int(os.environ.get('NC', '6')); TRAJ = int(os.environ.get('TRAJ', '1')); W = 50
SHELF = float(os.environ.get('SHELF', '0')); SHR = [7500, 8500, 9500, 10500, 11500, 12500, 13500, 14500, 15500]; SHG = [0, 5.5, 7.5, 8.5, 8.5, 7, 6, 5.5, 6.5]
BODY = None; BODY_R = np.arange(7500, 16000, 1000)
def render(segs, S, seed=1, XF=0.04):
    rng = np.random.default_rng(seed); rt, ratet, stt = target(segs); nb = len(rt); out = np.zeros(nb * 64 + SR, np.float32)
    C = []                                                                     # candidates: (source, frame) to start a stretch, per state
    for si, s in enumerate(S):
        f = np.nonzero(s.start_ok)[0]; C.append((si, f))
    def pick(r, rate, st, avoid=None):
        best = []
        for si, f in C:
            s = S[si]; f2 = f[s.st[f] == st]
            if not len(f2): continue
            sc = np.abs(np.log(s.rpm[f2] / r)) * 30 + np.abs(s.rate[f2] - rate) * 2.5 + s.pen
            j = np.argsort(sc)[:6]
            for q in j: best.append((sc[q] + rng.random() * 0.15, si, f2[q]))
        best.sort(); return best[0][1], best[0][2] * FR
    def picks(r, rate, st, n=6):
        best = []
        for si, f in C:
            s = S[si]; f2 = f[s.st[f] == st]
            if not len(f2): continue
            sc = np.abs(np.log(s.rpm[f2] / r)) * 30 + np.abs(s.rate[f2] - rate) * 2.5 + s.pen
            for q in np.argsort(sc)[:n]: best.append((sc[q] + rng.random() * 0.15, si, f2[q] * FR))
        best.sort(); return [b for b in best[:n] if b[0] < best[0][0] + 0.4]
    lrt_all = np.log(rt); stt_all = stt
    def picks_traj(o, n=6):
        # match the next half second: the recording's rev curve must run parallel to the target's (a constant offset is fine, varispeed absorbs it)
        bi = np.clip((o + np.arange(W) * FR) // 64, 0, nb - 1); lt = lrt_all[bi]; stw = stt_all[bi]; best = []
        for si, f in C:
            s = S[si]; f = f[f + W < s.n]
            if not len(f): continue
            win = f[:, None] + np.arange(W); d = np.log(s.rpm[win]) - lt; off = d.mean(1); dev = np.abs(d - off[:, None]).max(1)
            sc = 10 * np.abs(off) + 40 * dev + 2 * (s.st[win] != stw).mean(1) + 50 * s.bad[win].any(1) + 50 * (np.abs(off) > 0.07) + s.pen
            for q in np.argsort(sc)[:n]: best.append((sc[q] + rng.random() * 0.05, si, f[q] * FR))
        best.sort(); return [b for b in best[:n] if b[0] < best[0][0] + 0.3]
    def chunk(si, p, k, n):                                                    # n samples from source si from p at speed k
        x = S[si].x; idx = p + k * np.arange(n); idx = np.clip(idx, 0, len(x) - 2); i0 = idx.astype(int); fr = idx - i0
        return x[i0] * (1 - fr) + x[i0 + 1] * fr
    si, p = pick(rt[0], ratet[0], stt[0]); last_jump = -999; o = 0; jumps = 0; k0 = rt[0] / S[si].rpm_at(p); wrong_n = 0
    while o // 64 < nb:
        b = o // 64; s = S[si]; rs = s.rpm_at(p); k = rt[b] / rs; fi = s.frame(p)
        mism = abs(np.log(k)); wrong = s.st[fi] != stt[b] or s.bad[fi]; end = p + 64 * 2 * k + XF * SR * 2 >= len(s.x)
        drop = b > 0 and rt[b] < rt[b - 1] * 0.97 and b - last_jump > 4                                # a gear shift in the target: jump at once, short fade
        if TRAJ:
            wrong_n = wrong_n + 1 if wrong else 0
            go = (abs(np.log(k / k0)) > 0.045 and b - last_jump > 0.12 * SR / 64) or mism > 0.12 or wrong_n > 0.12 * SR / 64 or s.bad[fi] or end or drop
        else:
            go = (mism > 0.06 and b - last_jump > 0.12 * SR / 64) or mism > 0.14 or (wrong and b - last_jump > 0.08 * SR / 64) or end or drop
        if TRAJ and LOC and (abs(np.log(k / k0)) > LOC or wrong_n > 0.06 * SR / 64 or s.bad[min(s.n - 1, fi + 8)]) and not end and not drop:
            # small seek inside the same ride: a few cycles forward or back to where its revs match again, so the place and microphone stay the same
            want = rt[b] / k0; f0 = fi; lo = max(0, f0 - 300); hi = min(s.n - 30, f0 + 300); cand = np.arange(lo, hi)
            okc = (np.abs(np.log(s.rpm[cand] / want)) < 0.009) & (s.st[cand] == stt[b]) & ~s.bad[cand]
            okc &= np.array([not s.bad[c:c + 20].any() for c in cand])
            if okc.any():
                c = cand[okc][np.argmin(np.abs(cand[okc] - f0 - 3))]; pn = c * FR + (p - f0 * FR); kn = rt[b] / s.rpm_at(pn)
                Pc = int(SR * 120 / rt[b] * kn); Lx = min(2 * Pc, int(0.03 * SR)); cur = chunk(si, p, k, Lx); bc = -2
                for off in range(-Pc // 2, Pc // 2, max(1, Pc // 64)):
                    v = chunk(si, pn + off, kn, Lx); cc = np.dot(cur, v) / (np.linalg.norm(cur) * np.linalg.norm(v) + 1e-9)
                    if cc > bc: bc, bo = cc, off
                new = chunk(si, pn + bo, kn, Lx); w = np.sin(np.linspace(0, np.pi / 2, Lx)) ** 2
                out[o:o + Lx] += cur * (1 - w) + new * w; p = pn + bo + kn * Lx; o += Lx; SEEKS.append((o / SR, bc)); wrong_n = 0; continue
        if go: WHY.append('drift' if abs(np.log(k / k0)) > 0.045 else 'mism' if mism > 0.12 else 'state' if wrong_n > 0.12 * SR / 64 else 'bad' if s.bad[fi] else 'end' if end else 'drop' if drop else '?')
        if go:
            L = int((0.012 if drop else XF) * SR); cur = chunk(si, p, k, L); bestc = -2
            # among the few best-matching places, take the one whose waveform lines up best with what is playing
            for _, cs, cp in (picks_traj(o, NC) if TRAJ else picks(rt[b], ratet[b], stt[b], NC)):
                ck = rt[b] / S[cs].rpm_at(cp); P2 = int(SR * 120 / S[cs].rpm_at(cp))
                for off in range(-P2 // 2, P2 // 2, max(1, P2 // 48)):
                    v = chunk(cs, cp + off, ck, L); c = np.dot(cur, v) / (np.linalg.norm(cur) * np.linalg.norm(v) + 1e-9)
                    if c > bestc: bestc, si2, p2, bo, k2 = c, cs, cp, off, ck
            new = chunk(si2, p2 + bo, k2, L); u = np.linspace(0, 1, L)
            if SPLIT:
                # lows line up in phase: plain crossfade; highs never line up: equal-power crossfade, so they do not thin out midway
                hw = np.hanning(SPLIT); hw /= hw.sum(); cl = np.convolve(cur, hw, 'same'); nl = np.convolve(new, hw, 'same')
                w = np.sin(u * np.pi / 2) ** 2; out[o:o + L] += cl * (1 - w) + nl * w + (cur - cl) * np.cos(u * np.pi / 2) + (new - nl) * np.sin(u * np.pi / 2)
            else:
                w = np.sin(u * np.pi / 2) ** 2; out[o:o + L] += cur * (1 - w) + new * w
            si, p = si2, p2 + bo + k2 * L; o += L; last_jump = b; jumps += 1; LOG.append((o / SR, si, p / SR, bestc)); k0 = k2; wrong_n = 0
            continue
        KLOG.append((o / SR, k)); y = chunk(si, p, k, 64); out[o:o + 64] += y; p += 64 * k; o += 64
    out = out[:o]
    if BODY is not None:
        # rev-driven tone: five bands (60-250, 250-600, 600-1.5k, 1.5-4k, 4-10k Hz), gains in dB per 1000 rpm step from BODY_R
        N = 2048; H = 512; win = np.sqrt(np.hanning(N + 1)[:N]); f = np.fft.rfftfreq(N, 1 / SR); lf = np.log(np.maximum(f, 20))
        cb = np.log([130, 390, 950, 2450, 6300]); y = np.zeros(len(out) + N); x = np.concatenate([out, np.zeros(N)])
        for i in range(0, len(out), H):
            rr = rt[min(nb - 1, (i + N // 2) // 64)]; gb = [np.interp(rr, BODY_R, BODY[:, j]) for j in range(5)]
            y[i:i + N] += np.fft.irfft(np.fft.rfft(x[i:i + N] * win) * 10 ** (np.interp(lf, cb, gb) / 20)) * win
        out = y[:len(out)].astype(np.float32)
    if SHELF:
        # body above 8000 rpm: a bass shelf (below ~300 Hz) that rises with the revs, so the scream keeps the fuller tone it has lower down
        N = 2048; H = 512; win = np.sqrt(np.hanning(N + 1)[:N]); f = np.fft.rfftfreq(N, 1 / SR)
        sh = np.clip((420 - f) / 220, 0, 1); sh = np.sin(sh * np.pi / 2) ** 2
        y = np.zeros(len(out) + N); x = np.concatenate([out, np.zeros(N)])
        for i in range(0, len(out), H):
            rr = rt[min(nb - 1, (i + N // 2) // 64)]; gd = SHELF * np.interp(rr, SHR, SHG)
            y[i:i + N] += np.fft.irfft(np.fft.rfft(x[i:i + N] * win) * 10 ** (gd * sh / 20)) * win
        out = y[:len(out)].astype(np.float32)
    return out / (np.abs(out).max() + 1e-9) * 0.9, jumps
if __name__ == '__main__':
    S = [Src(*a) for a in SOURCES]
    for a in range(1, len(sys.argv), 2):
        segs = json.load(open(sys.argv[a]))['segs']; y, j = render(segs, S)
        print(sys.argv[a + 1], 'stretch changes: %.1f a second' % (j / (len(y) / SR)))
        w = wave.open(sys.argv[a + 1], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype(np.int16).tobytes()); w.close()
