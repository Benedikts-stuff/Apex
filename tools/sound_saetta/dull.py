# how often per second the sound turns dull: 50 ms stretches whose treble/bass balance falls 3+ dB below the surrounding 0.6 s
import numpy as np, wave, sys
def rd(f):
    w=wave.open(f); return np.frombuffer(w.readframes(w.getnframes()),np.int16)/32768.
for f in sys.argv[1:]:
    x=rd(f); a,b=(0,len(x)) if ':' not in f else (0,0)
    N=2048; H=441; fr=np.fft.rfftfreq(N,1/44100); w=np.hanning(N); B=[]
    for i in range(0,len(x)-N,H):
        X=np.abs(np.fft.rfft(x[i:i+N]*w))**2; B.append(10*np.log10(X[(fr>1500)&(fr<7000)].sum()/X[(fr>80)&(fr<600)].sum()+1e-12))
    B=np.convolve(np.array(B),np.ones(5)/5,'same'); ref=np.array([np.median(B[max(0,i-30):i+30]) for i in range(len(B))]); d=ref-B
    ev=np.diff((d>3).astype(int))==1; ev2=np.diff((d>5).astype(int))==1; T=len(x)/44100
    print('%-22s dull moments per second: >3 dB %.2f   >5 dB %.2f   (time spent >3 dB dull: %.0f%%)'%(f,ev.sum()/T,ev2.sum()/T,(d>3).mean()*100))
