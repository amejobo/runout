import json,os,subprocess,sys,time,tempfile,zipfile,urllib.request as u,platform,array,math
from pathlib import Path
T=Path(tempfile.mkdtemp()); zipfile.ZipFile('lab/pk.zip').extractall(str(T)); M=T/'music'; M.mkdir(); D=T/'data'; D.mkdir(); os.makedirs('out',exist_ok=True)
(D/'config.json').write_text(json.dumps({'folder':str(M),'device':'lab-0001'})); L=open('out/real.txt','w')
def P(*a): print(*a,flush=True); print(*a,file=L,flush=True)
A='https://archive.org/download/'
def get(x,f): f.write_bytes(u.urlopen(u.Request(x,headers={'User-Agent':'runout-lab'}),timeout=200).read())
get(A+'josh-woodward-sandcastles/JoshWoodward-BetterDays.mp3',M/'BetterDays.mp3'); get(A+'josh-woodward-sandcastles-novox/JoshWoodward-BetterDays-NoVox.mp3',T/'real.mp3')
env=dict(os.environ,CRATE_DATA=str(D),CRATE_PORT='47990'); log=open('out/server.txt','w'); srv=subprocess.Popen([sys.executable,str(T/'runout-mac/runout.py'),'serve'],env=env,stdout=log,stderr=log)
def api(p,b=None): return json.loads(u.urlopen(u.Request('http://127.0.0.1:47990/api/'+p,data=None if b is None else json.dumps(b).encode(),headers={'X-Crate':'1'}),timeout=60).read())
time.sleep(12); P(platform.platform(),sys.version.split()[0],os.cpu_count(),'cores',subprocess.run(['sysctl','-n','machdep.cpu.brand_string'],stdout=subprocess.PIPE).stdout.decode().strip() if sys.platform=='darwin' else '')
def wav(f):
    o=str(T/'x.wav')
    if sys.platform=='darwin': subprocess.run(['afconvert','-f','WAVE','-d','LEI16@44100',str(f),o],check=True)
    else: subprocess.run(['ffmpeg','-v','error','-y','-i',str(f),'-ar','44100','-c:a','pcm_s16le',o],check=True)
    b=open(o,'rb').read(); i=b.index(b'data')+8; return array.array('h',b[i:i+(len(b)-i)//4*4])[::2]
R=wav(T/'real.mp3')
def close(f):
    x=wav(f); best=-99
    for d in range(-2500,2501):  # line up on a short stretch
        e=sum((x[4000000+d+k]-R[4000000+k])**2 for k in range(0,3000,7)); 
        if -e>best or best==-99: best,at=-e,d
    n=min(len(R),len(x))-6000; s=sum(R[i]**2 for i in range(3000,n,5)); e=sum((R[i]-x[i+at])**2 for i in range(3000,n,5)); return round(10*math.log10(s/e),1),at
P('the song itself',close(M/'BetterDays.mp3'))
for k in ('small','big'):
    t=time.time(); P(k,api('instrumental',{'model':k,'songs':[{'key':'BetterDays.mp3','title':'Better Days','artist':'Josh Woodward','album':'Sandcastles','track':2}]})); t1=None; st=''
    while True:
        time.sleep(1); s=api('instrumental')
        if s.get('stage')!=st: P('  ',s.get('stage'),round(time.time()-t)); st=s.get('stage')
        if st=='song' and not t1: t1=time.time()
        if not s['running']: break
    P('  result',{x:s[x] for x in ('made','failed','error','disk')},'seconds for the song',round(time.time()-(t1 or t)))
    if s['made']: f=M/s['made'][0]; P('  closeness',close(f),f.name,f.stat().st_size)
    api('instrumental/clear',{})
srv.kill(); P((D/'cache/instrumental.txt').read_text()[-800:] if (D/'cache/instrumental.txt').exists() else 'no log')
