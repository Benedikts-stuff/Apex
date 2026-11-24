# even out tone and level: every recording, every moment, gets the band levels a reference (the pass recording) has at the same revs and load
import numpy as np, wave, importlib.util, sys
spec=importlib.util.spec_from_file_location('vs','vs.py'); vs=importlib.util.module_from_spec(spec); spec.loader.exec_module(vs)
SR=44100; N=2048; H=512; ALPHA=float(sys.argv[1]) if len(sys.argv)>1 else 0.9
edges=np.geomspace(60,16000,25); f=np.fft.rfftfreq(N,1/SR); cen=np.sqrt(edges[:-1]*edges[1:])
bi=[(f>=edges[i])&(f<edges[i+1]) for i in range(24)]
win=np.sqrt(np.hanning(N+1)[:N])
def stft(x):
    n=(len(x)-N)//H+1; return np.array([np.fft.rfft(x[i*H:i*H+N]*win) for i in range(n)])
def feat(Xs, s):
    P=np.abs(Xs)**2; E=10*np.log10(np.stack([P[:,b].sum(1) for b in bi],1)+1e-10)
    k=int(0.4*SR/H); Es=np.apply_along_axis(lambda c: np.convolve(c,np.ones(k)/k,'same'),0,E)
    tf=(np.arange(len(E))*H+N/2)/SR; fi=np.clip((tf*100).astype(int),0,s.n-1)
    lr=np.log(s.rpm[fi]); ra=np.clip(s.rate[fi],-0.5,0.8); ov=(s.rate[fi]<-0.04).astype(float); bad=s.bad[fi]
    A=np.stack([np.ones_like(lr),lr-np.log(9000),ra,ov],1); return Es,A,bad
S=[vs.Src(*a) for a in vs.SOURCES]; X=[stft(s.x) for s in S]; F=[feat(x,s) for x,s in zip(X,S)]
Es,A,bad=F[0]; m=~bad; coef=np.linalg.lstsq(A[m],Es[m],rcond=None)[0]         # the reference model, fitted on the pass recording
res=Es[m]-A[m]@coef; print('reference model: spread left per band (dB) %.1f'%res.std(0).mean())
for (a,_,_),s,x,(Es,A,bad) in zip(vs.SOURCES,S,X,F):
    T=A@coef
    HOLD=float(sys.argv[3]) if len(sys.argv)>3 else 0
    cap=np.full(24,float(sys.argv[2]) if len(sys.argv)>2 else 15.)
    if HOLD:
        # above HOLD rpm keep the bass body the reference has at HOLD rpm (relative to the whole sound), instead of letting it thin out
        Ar=A.copy(); Ar[:,1]=np.minimum(Ar[:,1],np.log(HOLD/9000)); Tr=Ar@coef
        bass=cen<320; d=(Tr-Tr.mean(1,keepdims=True))-(T-T.mean(1,keepdims=True))
        T[:,bass]+=np.clip(d[:,bass],0,12); cap[bass]=14
    al=np.full(24,ALPHA); al[cen<320]=1.0 if HOLD else ALPHA
    g=np.clip(al*(T-Es),-15,cap)                                  # dB per band and frame
    G=10**(np.stack([np.interp(np.log(f),np.log(cen),gi) for gi in g])/20)
    Y=x*G; y=np.zeros(len(s.x)); 
    for i,fr in enumerate(Y): y[i*H:i*H+N]+=np.fft.irfft(fr)*win
    y/=np.sqrt(np.mean(y**2))*10; out=a.replace('.wav','_eq.wav')
    w=wave.open(out,'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y,-1,1)*32767).astype(np.int16).tobytes()); w.close()
    print(out,'mean |correction| %.1f dB'%np.abs(g[~bad]).mean())
