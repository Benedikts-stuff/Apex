# tone by revs: share of energy per band (dB vs total), in rev bins, and which recording plays there
import numpy as np, json, sys, collections, importlib.util
spec=importlib.util.spec_from_file_location('vs','vs.py'); vs=importlib.util.module_from_spec(spec); spec.loader.exec_module(vs)
S=[vs.Src(*a) for a in vs.SOURCES]; SR=44100
bands=[(60,250),(250,600),(600,1500),(1500,4000),(4000,10000)]
rows=collections.defaultdict(list)
for cf in sys.argv[1:]:
    vs.LOG.clear(); segs=json.load(open(cf))['segs']; y,_=vs.render(segs,S); r,_,stt=vs.target(segs)
    ends=np.array([l[0] for l in vs.LOG]+[1e9]); srcs=[S and 0]+[l[1] for l in vs.LOG]
    N=4096; H=2205; fr=np.fft.rfftfreq(N,1/SR); w=np.hanning(N)
    for i in range(0,len(y)-N,H):
        tc=(i+N/2)/SR; rr=r[min(len(r)-1,int(tc*SR/64))]; st=stt[min(len(r)-1,int(tc*SR/64))]
        if st!=1: continue
        X=np.abs(np.fft.rfft(y[i:i+N]*w))**2; tot=X[(fr>60)&(fr<10000)].sum()
        e=[10*np.log10(X[(fr>=a)&(fr<b)].sum()/tot) for a,b in bands]
        rows[int(rr//1000)].append((e,srcs[np.searchsorted(ends,tc)]))
print('on the throttle; band share of total (dB):    60-250  250-600  600-1.5k  1.5-4k  4-10k   recordings used')
for k in sorted(rows):
    E=np.array([a for a,_ in rows[k]]); c=collections.Counter(b for _,b in rows[k])
    print('%5d-%5d rpm  n=%3d   '%(k*1000,k*1000+1000,len(E))+'  '.join('%6.1f'%v for v in E.mean(0)),'  ',dict(c))
