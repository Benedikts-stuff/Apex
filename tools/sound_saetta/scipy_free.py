import numpy as np
def hp_fast(x, sr, fc):
    """first-order high-pass via the FFT (fast, no scipy): a smooth roll-off below fc"""
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / sr); H = (f / fc) / np.sqrt(1 + (f / fc) ** 2); return np.fft.irfft(X * H, n).astype(np.float32)
