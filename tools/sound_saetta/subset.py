# pick the parts of the recordings the game ships: greedy cover of (load state x 500 rpm) cells, runs of 1-4 s, within a budget
import numpy as np, importlib.util, os, sys
os.environ['SUF']='_eq'
spec=importlib.util.spec_from_file_location('vs','vs.py'); vs=importlib.util.module_from_spec(spec); spec.loader.exec_module(vs)
BUDGET=float(sys.argv[1]) if len(sys.argv)>1 else 150; NEED=float(sys.argv[2]) if len(sys.argv)>2 else 4.0
S=[vs.Src(*a) for a in vs.SOURCES]
def cell(s,i): return s.st[i]*40+np.clip((s.rpm[i]-1000)//500,0,39).astype(int)
need=np.full(120,NEED*100.)                 # frames wanted per cell
runs=[]
for si,s in enumerate(S):
    g=~s.bad; i=0
    while i<s.n:
        if not g[i]: i+=1; continue
        j=i
        while j<s.n and g[j]: j+=1
        for a in range(i,j,400):
            b=min(j,a+400)
            if b-a>=100: runs.append((si,a,b))
        i=j
cells=[cell(S[si],np.arange(a,b)) for si,a,b in runs]
fw=[np.where(S[si].rpm[a:b]<5000,0.9,0.3) if si==3 else np.ones(b-a) for si,a,b in runs]
keep=[np.zeros(s.n,bool) for s in S]; used=0; chosen=[]
avail=np.zeros(120)
for c in cells: avail+=np.bincount(c,minlength=120)
need=np.minimum(need,avail)
# pulls first: they are the only top-end material
for k,(si,a,b) in enumerate(runs):
    if si in (1,2): keep[si][a:b]=True; used+=(b-a)/100; need-=np.bincount(cells[k],minlength=120); chosen.append(k)
while used<BUDGET:
    best=None
    for k,(si,a,b) in enumerate(runs):
        if k in chosen: continue
        h=np.bincount(cells[k],weights=fw[k],minlength=120); gain=np.minimum(h,np.maximum(need,0)).sum()/(b-a)
        if best is None or gain>best[0]: best=(gain,k)
    if best[0]<0.05: break
    k=best[1]; si,a,b=runs[k]; keep[si][a:b]=True; used+=(b-a)/100; need-=np.bincount(cells[k],minlength=120); chosen.append(k)
print('kept %.0f s in %d runs'%(used,len(chosen)), ' per source s:',[round(k.sum()/100) for k in keep])
cov=np.zeros(120)
for si,s in enumerate(S): cov+=np.bincount(cell(s,np.nonzero(keep[si])[0]),minlength=120)
for st in range(3): print('state',st,' '.join('%2.0f'%(v/100) for v in cov[st*40:st*40+30]))
np.savez('keep.npz',*keep)
