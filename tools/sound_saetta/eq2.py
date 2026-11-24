# second pass: above ~8000 rpm give the pass recording the tonal shape of the two 0-300 pulls (fuller), band by band
import numpy as np, wave, importlib.util, sys, os
spec=importlib.util.spec_from_file_location('vs','vs.py'); vs=importlib.util.module_from_spec(spec); spec.loader.exec_module(vs)
SR=44100; N=2048; H=512; STR=float(sys.argv[1]) if len(sys.argv)>1 else 1.0
edges=np.geomspace(60,16000,25); f=np.fft.rfftfreq(N,1/SR); cen=np.sqrt(edges[:-1]*edges[1:]); bi=[(f>=edges[i])&(f<edges[i+1]) for i in range(24)]
win=np.sqrt(np.hanning(N+1)[:N]); RB=np.arange(7000,16001,1000)
def stft(x): n=(len(x)-N)//H+1; return np.array([np.fft.rfft(x[i*H:i*H+N]*win) for i in range(n)])
os.environ['SUF']=''; S=[vs.Src(fn.replace('.wav','_eq.wav').replace('_eq_eq','_eq'),t,p) for fn,t,p in [('eq0/pC44.wav','pC_track.npz',0),('eq0/pA44.wav','pA_track.npz',0),('eq0/pB44.wav','pB_track.npz',0)]]
X=[stft(s.x) for s in S]; shapes=[]
for s,x in zip(S,X):
    E=10*np.log10(np.stack([(np.abs(x[:,b])**2).sum(1) for b in bi],1)+1e-10); sh=E-E.mean(1,keepdims=True)
    tf=(np.arange(len(E))*H+N/2)/SR; fi=np.clip((tf*100).astype(int),0,s.n-1); r=s.rpm[fi]; m=~s.bad[fi]&(s.st[fi]==1)
    shapes.append((sh,r,m))
def binned(idx):
    out=np.full((len(RB),24),np.nan)
    for j,r0 in enumerate(RB):
        rows=[sh[m&(np.abs(r-r0)<700)] for k,(sh,r,m) in enumerate(shapes) if k in idx]; rows=np.concatenate(rows)
        if len(rows)>=40: out[j]=np.median(rows,0)
    return out
P=binned([1,2]); C=binned([0])
for j,r0 in enumerate(RB): print(r0,'pulls n/a' if np.isnan(P[j,0]) else '', 'pass n/a' if np.isnan(C[j,0]) else '')
D=P-C
# fill gaps by nearest valid bin, smooth across bands, ramp in from 7000 to 8500 rpm
ok=~np.isnan(D[:,0]); D=np.array([D[np.nonzero(ok)[0][np.argmin(np.abs(np.nonzero(ok)[0]-j))]] for j in range(len(RB))])
D=np.apply_along_axis(lambda c: np.convolve(np.pad(c,1,mode='edge'),[.25,.5,.25],'valid'),1,D); D=np.clip(D,-9,9)
ramp=np.clip((RB-7000)/1500,0,1)[:,None]; D*=ramp*STR
print('correction (dB) at 10000 rpm, bands 60 Hz..16 kHz:', ' '.join('%.0f'%v for v in D[3]))
s=S[0]; x=X[0]; tf=(np.arange(len(x))*H+N/2)/SR; fi=np.clip((tf*100).astype(int),0,s.n-1); r=s.rpm[fi]
g=np.stack([np.interp(r,RB,D[:,b]) for b in range(24)],1)
G=10**(np.stack([np.interp(np.log(np.maximum(f,1)),np.log(cen),gi) for gi in g])/20); Y=x*G; y=np.zeros(len(s.x))
for i,fr in enumerate(Y): y[i*H:i*H+N]+=np.fft.irfft(fr)*win
y/=np.sqrt(np.mean(y**2))*10
w=wave.open('pC44_eq.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y,-1,1)*32767).astype(np.int16).tobytes()); w.close(); print('pC44_eq.wav written')
