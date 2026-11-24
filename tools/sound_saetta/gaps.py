# dropouts: 10 ms level against the level around it (300 ms median); a dip of more than 6 dB counts, as does a jump up of more than 6 dB
import numpy as np, wave, sys
w = wave.open(sys.argv[1]); sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
h = int(0.01 * sr); n = len(x) // h; L = 10 * np.log10((x[:n * h].reshape(n, h) ** 2).mean(1) + 1e-10)
med = np.array([np.median(L[max(0, i - 15):i + 15]) for i in range(n)])
d = L - med; sec = n * 0.01
dips = np.sum((d[1:-1] < -6) & (d[1:-1] <= d[:-2]) & (d[1:-1] <= d[2:])); jumps = np.sum((d[1:-1] > 6) & (d[1:-1] >= d[:-2]) & (d[1:-1] >= d[2:]))
print('%s: %.1f s  dips %.1f/s  jumps %.1f/s  level spread (std of 10 ms vs local) %.1f dB' % (sys.argv[1], sec, dips / sec, jumps / sec, np.std(d)))
