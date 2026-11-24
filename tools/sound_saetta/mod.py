# periodic swelling and fading: how strongly each band's level moves at 1-4 times a second (the rhythm the ear calls "pumping")
import numpy as np, wave, sys
def rd(f):
    w=wave.open(f); return np.frombuffer(w.readframes(w.getnframes()),np.int16)/32768.
bands=[(80,400),(400,1500),(1500,4000),(4000,10000)]
for f in sys.argv[1:]:
    x=rd(f); N=2048; H=441; fr=np.fft.rfftfreq(N,1/44100); w=np.hanning(N); E=[]
    for i in range(0,len(x)-N,H):
        X=np.abs(np.fft.rfft(x[i:i+N]*w))**2; E.append([10*np.log10(X[(fr>=a)&(fr<b)].sum()+1e-12) for a,b in bands])
    E=np.array(E); sm=lambda v,k: np.apply_along_axis(lambda c: np.convolve(c,np.ones(k)/k,'same'),0,v)
    M=sm(E,12)-sm(E,100); M=M[100:-100]                                         # 0.12 s smoothing minus 1 s trend
    print('%-26s band level swing (dB std):  bass %.1f  low-mid %.1f  high-mid %.1f  treble %.1f'%((f,)+tuple(M.std(0))))
