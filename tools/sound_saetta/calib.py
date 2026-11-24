import numpy as np, json, importlib.util, os
spec=importlib.util.spec_from_file_location('vs','vs.py'); vs=importlib.util.module_from_spec(spec); spec.loader.exec_module(vs)
S=[vs.Src(*a) for a in vs.SOURCES]; SR=44100; bands=[(60,250),(250,600),(600,1500),(1500,4000),(4000,10000)]
def table():
    rows={r:[] for r in vs.BODY_R}
    for cf in ('ride.json','r_new.json'):
        segs=json.load(open(cf))['segs']; y,_=vs.render(segs,S); r,_,stt=vs.target(segs)
        N=4096; H=2205; fr=np.fft.rfftfreq(N,1/SR); w=np.hanning(N)
        for i in range(0,len(y)-N,H):
            j=min(len(r)-1,int((i+N/2)/64)); 
            if stt[j]!=1: continue
            X=np.abs(np.fft.rfft(y[i:i+N]*w))**2; tot=X[(fr>60)&(fr<10000)].sum()
            k=vs.BODY_R[np.argmin(np.abs(vs.BODY_R-r[j]))]; rows[k].append([10*np.log10(X[(fr>=a)&(fr<b)].sum()/tot) for a,b in bands])
    return np.array([np.mean(rows[k],0) for k in vs.BODY_R])
vs.BODY=np.zeros((len(vs.BODY_R),5)); M=table(); ref=M[0].copy()
want=M.copy(); want[:,0]=ref[0]; want[:,1]=np.maximum(M[:,1],ref[1]); want[:,3]=M[:,3]-0.5*(M[:,3]-ref[3]); want[:,4]=M[:,4]-0.5*(M[:,4]-ref[4])
want[0]=M[0]
for it in range(3):
    g=want-M; vs.BODY=np.clip(vs.BODY+g,-8,12); vs.BODY-=vs.BODY[:,2:3]       # keep 600-1.5k as the anchor
    vs.BODY[0]=0; M=table()
    print('iteration',it,'largest miss %.1f dB'%np.abs(want-M)[1:].max())
np.set_printoptions(precision=1,suppress=True)
print('gains per rpm (rows 7500..15500), bands 60-250/250-600/600-1.5k/1.5-4k/4-10k:\n',vs.BODY)
print('shares now:\n',M); np.save('body.npy',vs.BODY)
