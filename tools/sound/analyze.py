"""Measure engine recordings (or rendered voices) the same way: per frame the firing frequency (a screamer V4 two-stroke fires four times a
revolution: rpm = f * 15), then the sound's colour - levels in third-octave bands from 100 Hz to 12 kHz, relative to the frame's total - averaged
per band of revs over the loud frames (on the throttle). Needs numpy: run it with Blender's Python, isolated:
  /Applications/Blender.app/Contents/Resources/<ver>/python/bin/python3.13 -I tools/sound/analyze.py out.json a.wav [b.wav ...] [--fixed=6000]
--fixed=RPM: the file is a steady render at that rpm (no frequency search)."""
import sys, json, wave, numpy as np

BANDS = [100 * 2 ** (k / 3) for k in range(0, 22)]           # 100 Hz .. ~12.7 kHz
BINS = [(3000, 5500), (5500, 8000), (8000, 10500), (10500, 13500)]

def load(fn):
    w = wave.open(fn, 'rb'); n, ch, sr, sw = w.getnframes(), w.getnchannels(), w.getframerate(), w.getsampwidth()
    x = np.frombuffer(w.readframes(n), dtype=np.int16 if sw == 2 else np.int32).astype(np.float64)
    if ch > 1: x = x.reshape(-1, ch).mean(1)
    return x / (32768.0 if sw == 2 else 2 ** 31), sr

def frames(x, sr, N=8192, hop=2048):
    win = np.hanning(N); f = np.fft.rfftfreq(N, 1 / sr)
    for i in range(0, len(x) - N, hop):
        seg = x[i:i + N]; rms = np.sqrt(np.mean(seg ** 2))
        if rms < 1e-4: continue
        yield np.abs(np.fft.rfft(seg * win)), f, rms

def f_fire(mag, f):
    """the firing frequency 140..900 Hz: the candidate whose first six harmonics carry the most (log) energy"""
    lm = np.log(mag + 1e-9); best, at = -1e9, 0
    for c in np.arange(140, 900, 1.5):
        idx = np.clip(np.round(np.arange(1, 7) * c / (f[1] - f[0])).astype(int), 0, len(f) - 1); s = lm[idx].sum()
        if s > best: best, at = s, c
    return at

def colour(mag, f):
    p = mag ** 2; tot = p.sum() + 1e-18; out = []
    for b in BANDS:
        lo, hi = b / 2 ** (1 / 6), b * 2 ** (1 / 6); out.append(10 * np.log10(p[(f >= lo) & (f < hi)].sum() / tot + 1e-12))
    return np.array(out)

def measure(files, fixed=None):
    rows = []
    for fn in files:
        x, sr = load(fn)
        for mag, f, rms in frames(x, sr): rows.append((fixed if fixed else f_fire(mag, f) * 15, rms, colour(mag, f)))
    res = {}
    for lo, hi in BINS:
        sel = [r for r in rows if lo <= r[0] < hi]
        if len(sel) < 3: continue
        cut = np.median([r[1] for r in sel]); loud = [r[2] for r in sel if r[1] >= cut]      # the louder half: on the throttle
        res['%d-%d' % (lo, hi)] = dict(n=len(loud), bands=[round(float(v), 2) for v in np.mean(loud, 0)])
    return res

if __name__ == '__main__':
    a = sys.argv[1:]; out = a[0]; fx = [s for s in a if s.startswith('--fixed=')]; files = [s for s in a[1:] if not s.startswith('--')]
    r = measure(files, float(fx[0].split('=')[1]) if fx else None); json.dump(dict(bands=[round(b) for b in BANDS], bins=r), open(out, 'w'), indent=1)
    print(json.dumps({k: v['n'] for k, v in r.items()}))
