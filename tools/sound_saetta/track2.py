# firing-frequency track: the fundamental is the lowest strong line; score = its peak + its 2nd and 3rd harmonics, a smooth path through time
import numpy as np, wave, sys
fn, out = sys.argv[1], sys.argv[2]
w = wave.open(fn); sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
N, H = 8192, 512; win = np.hanning(N); nfr = (len(x) - N) // H; df = sr / N
F0 = np.exp(np.linspace(np.log(40), np.log(560), 500)); lf = np.log(F0)
def peak(lm, f):
    c = np.round(f / df).astype(int); l = np.round(f * 0.85 / df).astype(int); r = np.round(f * 1.15 / df).astype(int)
    # the line against the floor beside it (the larger of the two sides' medians, so a slope does not count)
    return lm[c] - np.maximum(lm[l], lm[r])
S = np.zeros((nfr, len(F0)), np.float32); rms = np.zeros(nfr, np.float32); P = np.zeros((nfr, 3), np.float32)
for i in range(nfr):
    seg = x[i * H:i * H + N]; rms[i] = np.sqrt(np.mean(seg ** 2))
    m = np.abs(np.fft.rfft(seg * win)); lm = np.log(np.maximum(m, 1e-6))
    lm = np.maximum(lm, np.maximum(np.roll(lm, 1), np.roll(lm, -1)))      # a line that falls between two bins still counts
    S[i] = peak(lm, F0) + 0.7 * peak(lm, 2 * F0) + 0.5 * peak(lm, 3 * F0) - 0.3 * np.maximum(0, peak(lm, 0.5 * F0))
acc = S[0].copy(); back = np.zeros((nfr, len(F0)), np.int32)
jump = np.abs(lf[:, None] - lf[None, :]); pen = np.where(jump < 0.08, jump * 10, 1e3)
for i in range(1, nfr):
    tot = acc[None, :] - pen; j = tot.argmax(1); back[i] = j; acc = tot[np.arange(len(F0)), j] + S[i]
path = np.zeros(nfr, int); path[-1] = acc.argmax()
for i in range(nfr - 1, 0, -1): path[i - 1] = back[i, path[i]]
f0 = F0[path]; conf = S[np.arange(nfr), path]
np.savez(out, t=np.arange(nfr) * H / sr + N / 2 / sr, f0=f0, conf=conf, rms=rms)
