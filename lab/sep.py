import sys,os,json,time,subprocess,urllib.request as u,urllib.parse as p,numpy as np,onnxruntime as ort,re,resource
H={'User-Agent':'Mozilla/5.0 runout-lab'}; SR=44100
speed='speed' in sys.argv
os.makedirs('out',exist_ok=True); os.makedirs('w',exist_ok=True)
log=open('out/scores.txt','w')
def P(*a): print(*a,flush=True); print(*a,file=log,flush=True)
def get(url,f):
    if not os.path.exists(f):
        with u.urlopen(u.Request(url,headers=H),timeout=300) as r,open(f,'wb') as o:
            while b:=r.read(1<<20): o.write(b)
    return f
def ia(i,rx):
    m=json.load(u.urlopen(u.Request('https://archive.org/metadata/'+i,headers=H),timeout=60)); n=[q['name'] for q in m['files'] if re.search(rx,q['name'],re.I) and q['name'].lower().endswith(('.mp3','.flac'))]
    n.sort(key=lambda s:not s.endswith('flac')); P('  using',i,n[:3]); return get('https://archive.org/download/'+i+'/'+p.quote(n[0]),'w/'+re.sub(r'\W','_',i+n[0])[-80:]+n[0][-5:])
def load(f): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-f','f32le','-ac','2','-ar',str(SR),'-'],stdout=subprocess.PIPE,check=True).stdout,np.float32).reshape(-1,2).T.copy()
def save(x,f): subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ac','2','-ar',str(SR),'-i','-','-sample_fmt','s16',f],input=np.clip(x,-1,1).T.astype('<f4').tobytes(),check=True)
def sess(f):
    o=ort.SessionOptions(); o.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_ALL; return ort.InferenceSession(f,o,providers=['CPUExecutionProvider'])
def demucs(s,x):
    N=343980; ov=N//4; st=N-ov; T=x.shape[1]; W=np.minimum(1,np.minimum(np.arange(1,N+1),np.arange(N,0,-1))/ov).astype('f'); o=np.zeros_like(x); w=np.zeros(T,'f')
    for a in range(0,max(1,T-ov),st):
        c=x[:,a:a+N]; n=c.shape[1]; c=np.pad(c,((0,0),(0,N-n))); v=s.run(None,{s.get_inputs()[0].name:c[None]})[0][0][3]; o[:,a:a+n]+=v[:,:n]*W[:n]; w[a:a+n]+=W[:n]
    return x-o/w
def mdx(s,x,nfft,dimf,comp,inst):
    hop=1024; dt=256; N=hop*(dt-1); trim=nfft//2; gen=N-2*trim; T=x.shape[1]; win=np.hanning(nfft+1)[:-1].astype('f'); out=np.zeros((2,0),'f')
    X=np.pad(x,((0,0),(trim,gen+trim))); R=[]
    for a in range(0,T,gen):
        c=X[:,a:a+N]; c=np.pad(c,((0,0),(0,N-c.shape[1]))); c=np.pad(c,((0,0),(trim,trim)),mode='reflect')
        F=np.stack([np.fft.rfft(np.stack([ch[k*hop:k*hop+nfft] for k in range(dt)])*win,axis=1).T for ch in c])[:, :dimf]
        t=np.stack([F[0].real,F[0].imag,F[1].real,F[1].imag])[None].astype('f'); t[:,:,:3]=0
        y=s.run(None,{s.get_inputs()[0].name:t})[0][0]; Y=np.zeros((2,nfft//2+1,dt),complex); Y[0,:dimf]=y[0]+1j*y[1]; Y[1,:dimf]=y[2]+1j*y[3]
        z=np.zeros((2,N+2*trim)); g=np.zeros(N+2*trim)
        for k in range(dt): z[:,k*hop:k*hop+nfft]+=np.fft.irfft(Y[:,:,k],axis=1)*win; g[k*hop:k*hop+nfft]+=win**2
        R.append((z/np.maximum(g,1e-8))[:,trim+trim:trim+trim+gen])
    y=np.concatenate(R,1)[:,:T].astype('f')*comp; return y if inst else x-y
M={}
HF='https://huggingface.co/'
get(HF+'StemSplitio/htdemucs-ft-vocals-onnx/resolve/main/htdemucs_ft_vocals_fp16weights.onnx','w/ft.onnx'); get(HF+'StemSplitio/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx','w/ht.onnx'); get(HF+'Acapellas/uvr5-models/resolve/main/UVR-MDX-NET-Inst_HQ_3.onnx','w/hq3.onnx')
import hashlib; b=open('w/hq3.onnx','rb').read()[-10000*1024:]; h=hashlib.md5(b).hexdigest(); par=json.load(u.urlopen('https://raw.githubusercontent.com/TRvlvr/application_data/main/mdx_model_data/model_data_new.json')).get(h); P('hq3 params',h,par)
par=par or dict(mdx_n_fft_scale_set=6144,mdx_dim_f_set=3072,compensate=1.022)
def run(k,x):
    s=M.setdefault(k,None) or M.__setitem__(k,sess('w/%s.onnx'%k)) or M[k]
    return mdx(s,x,par['mdx_n_fft_scale_set'],par['mdx_dim_f_set'],par['compensate'],True) if k=='hq3' else demucs(s,x)
def lag(a,b):
    n=1<<21; A=np.fft.rfft(a.mean(0)[:n],2*n); B=np.fft.rfft(b.mean(0)[:n],2*n); c=np.fft.irfft(A*np.conj(B)); k=int(np.argmax(np.abs(c))); return k-2*n if k>n else k
SONGS=[('Release','pandacd-706-addressed-to-the-stars','- Release','cover_Josh_Woodward_-_Addressed_to_the_Stars','01-Release-NoVox'),
('Knock','pandacd-706-addressed-to-the-stars','- Knock','cover_Josh_Woodward_-_Addressed_to_the_Stars','02-Knock-NoVox'),
('Cherry','Crawford_Street-17897',r'Cherry\.mp3','Crawford_Street-17897','Cherry_Instr'),
('BigDiscoBall','Crawford_Street-17897',r'Big_Disco_Ball\.mp3','Crawford_Street-17897','Big_Disco_Ball_Instr'),
('Bully','JoshWoodward-TheShadeFromOurTrees','03-Bully','JoshWoodward-TheShadeFromOurTrees-NoVox','Bully-NoVox'),
('BetterDays','josh-woodward-sandcastles','BetterDays','josh-woodward-sandcastles-novox','BetterDays')]
if speed:
    n,a,b,*_=SONGS[2]; x=load(ia(a,b)); P('song seconds',x.shape[1]/SR,'cores',os.cpu_count())
    for k in ('hq3','ht','ft'):
        t=time.time(); run(k,x); P(k,'seconds',round(time.time()-t,1),'peak MB so far',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss>>(20 if sys.platform=='darwin' else 10))
    sys.exit()
def db(r): return 10*np.log10(r+1e-12)
for n,a,b,c,d in SONGS:
    try:
        P('\n==',n); x=load(ia(a,b)); y=load(ia(c,d)); L=lag(x,y); y=y[:,-L:] if L<0 else np.pad(y,((0,0),(L,0))); T=min(x.shape[1],y.shape[1]); x=x[:,:T]; y=y[:,:T]
        # level match from the 10% of moments where the two are most alike
        B=SR//2; m=T//B; X=x[:,:m*B].reshape(2,m,B); Y=y[:,:m*B].reshape(2,m,B); g=(X*Y).sum((0,2))/((Y*Y).sum((0,2))+1e-9); r=((X-g[None,:,None]*Y)**2).sum((0,2))/((X*X).sum((0,2))+1e-9); ok=(X*X).mean((0,2))>1e-5; q=np.argsort(np.where(ok,r,9))[:max(4,m//10)]; G=float(np.median(g[q])); y*=G
        P('  shift',L,'level',round(G,3),'best match dB',[round(float(-db(v)),1) for v in np.sort(r[ok])[:4]],'length',round(T/SR))
        V=np.array([((x[:,i*B:i*B+B]-y[:,i*B:i*B+B])**2).mean() for i in range(m)]); E=np.array([(y[:,i*B:i*B+B]**2).mean() for i in range(m)]); w=70
        s=np.convolve(np.sqrt(V),np.ones(w),'valid'); st=int(np.argmax(s))*B; en=st+w*B
        R={'original':x}
        for k in ('hq3','ht','ft'):
            t=time.time(); R[k]=run(k,x); t=time.time()-t; e=[]
            for i in range(m):
                Q=slice(i*B,i*B+B)
                if V[i]>1e-5 and E[i]>1e-5: e.append(db(E[i]/((R[k][:,Q]-y[:,Q])**2).mean()))
            P('  %-4s %.0f s  closeness to the real instrumental: median %.1f dB (before: %.1f)'%(k,t,np.median(e),np.median([db(E[i]/V[i]) for i in range(m) if V[i]>1e-5 and E[i]>1e-5])))
        R['real']=y
        for k,z in R.items(): save(z[:,st:en],'out/%s-%s.flac'%(n,k))
        P('  cut from',st/SR)
    except Exception as e:
        import traceback; P('failed',n,traceback.format_exc()[-600:])
