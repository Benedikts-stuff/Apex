# the game's sample pack for the Saetta: the chosen parts of the evened recordings, one after another (short silent gaps between),
# with the revs (10 ms frames) and a flag byte per frame: bits 0-1 load state (0 off, 1 on, 2 steady), bit 2 do-not-play, bit 3 road-test (windy)
import numpy as np, wave, importlib.util, os, subprocess, base64, sys
os.environ['SUF']='_eq'; os.environ['KEEP']='1'
spec=importlib.util.spec_from_file_location('vs','vs.py'); vs=importlib.util.module_from_spec(spec); spec.loader.exec_module(vs)
S=[vs.Src(*a) for a in vs.SOURCES]; FR=441; GAP=5
X=[np.zeros(GAP*FR,np.float32)]; RPM=[np.zeros(GAP)]; FL=[np.full(GAP,4,np.uint8)]
for si,s in enumerate(S):
    ok=~s.bad; i=0
    while i<s.n:
        if not ok[i]: i+=1; continue
        j=i
        while j<s.n and ok[j]: j+=1
        if j-i>=60:
            X.append(s.x[i*FR:j*FR].astype(np.float32)); RPM.append(s.rpm[i:j]); f=s.st[i:j].astype(np.uint8)
            if si==3: f|=8
            f[-4:]|=4; FL.append(f)
            X.append(np.zeros(GAP*FR,np.float32)); RPM.append(np.zeros(GAP)); FL.append(np.full(GAP,4,np.uint8))
        i=j
x=np.concatenate(X); rpm=np.concatenate(RPM); fl=np.concatenate(FL)
pk=np.abs(x).max(); x=x/pk*0.95; print('corpus %.1f s, %d frames, peak scale %.3f'%(len(x)/44100,len(rpm),0.95/pk))
w=wave.open('corpus.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(44100); w.writeframes((x*32767).astype(np.int16).tobytes()); w.close()
np.savez('corpus_meta.npz',rpm=rpm,fl=fl)
subprocess.run(['ffmpeg','-loglevel','error','-y','-i','corpus.wav','-c:a','libmp3lame','-b:a','112k','corpus.mp3'],check=True)
FP=int(0.3*44100)+GAP*FR; fp=(x[FP:FP+2048]*32767).astype(np.int16)
b=lambda a: base64.b64encode(a.tobytes()).decode()
js=('/* APEX - Saetta 1000 engine samples (tools/sound_saetta/export.py). Parts of real S 1000 RR recordings, evened in tone, one after another.\n'
    '   rpm: revs per 10 ms frame (Uint16); fl: per frame, bits 0-1 load (0 off, 1 on, 2 steady), bit 2 do not play, bit 3 windy road test;\n'
    '   fp/fpAt: 2048 samples from fpAt (44.1 kHz) to find where the decoded mp3 starts. */\n'
    '(window.APEX_SND = window.APEX_SND || {}).saetta = { sr: 44100, fps: 100, fpAt: %d, rpm: "%s", fl: "%s", fp: "%s", mp3: "%s" };\n'
    %(FP,b(np.round(rpm).astype(np.uint16)),b(fl),b(fp),base64.b64encode(open('corpus.mp3','rb').read()).decode()))
out=sys.argv[1]; open(out,'w').write(js); print(out, '%.2f MB'%(len(js)/1e6))
