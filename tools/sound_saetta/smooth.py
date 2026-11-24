# smoothness: how alike each engine cycle is to the one before it (correlation, both brought to one length), along a known rev curve or a rev track
import numpy as np, wave, json, sys
def load(fn):
    w = wave.open(fn); sr = w.getframerate(); return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768, sr
def cycles_from_curve(segs, sr):
    b = np.cumsum([0] + [s[3] for s in segs]); t = 0.05; out = []
    while t < b[-1] - 0.05:
        k = min(np.searchsorted(b, t, side='right') - 1, len(segs) - 1); r0, r1, thr, sec = segs[k]; r = r0 + (r1 - r0) * (t - b[k]) / sec
        P = 120.0 / r; out.append((int(t * sr), int(P * sr))); t += P
    return out
def cycles_from_track(trk, sr, t0, t1):
    d = np.load(trk); tt, f0 = d['t'], d['f0']; t = t0; out = []
    while t < t1:
        r = np.interp(t, tt, f0 * 30); P = 120.0 / r; out.append((int(t * sr), int(P * sr))); t += P
    return out
def score(x, cyc):
    c = []
    for (a0, P0), (a1, P1) in zip(cyc, cyc[1:]):
        if a1 + P1 > len(x) or a0 < 0: break
        u = x[a0:a0 + P0]; v = np.interp(np.linspace(0, P1 - 1, P0), np.arange(P1), x[a1:a1 + P1])
        # the best match within a tenth of a cycle (the cycle marks are not exact)
        best = max(np.dot(u, np.roll(v, s)) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-12) for s in range(-P0 // 10, P0 // 10 + 1, max(1, P0 // 60)))
        c.append(best)
    c = np.array(c); return np.median(c), np.mean(c < 0.6)
if __name__ == '__main__':
    x, sr = load(sys.argv[1])
    cyc = cycles_from_curve(json.load(open(sys.argv[2]))['segs'], sr) if sys.argv[2].endswith('.json') else cycles_from_track(sys.argv[2], sr, float(sys.argv[3]), float(sys.argv[4]))
    m, bad = score(x, cyc); print('%s: median cycle-to-cycle likeness %.2f, cycles below 0.6: %.0f %%' % (sys.argv[1], m, bad * 100))
