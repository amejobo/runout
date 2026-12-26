"""Automix on drum tracks whose tempo and bar lines are known exactly."""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
import numpy as np
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(__file__).resolve().parents[2]/'runout-mac'; T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Crate Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-t'}))
R=44100
def drums(name,bpm,first,dur,quiet_end=0,kind='house',seed=0,ext='mp3'):
  n=int(dur*R); x=np.zeros(n+6*R); g=np.random.default_rng(seed); b=60/bpm; t=np.arange(int(.25*R))/R
  kick=np.sin(2*np.pi*(50*t+60*.03*(1-np.exp(-t/.03))))*np.exp(-t/.09); snare=(g.normal(size=len(t))*.5+np.sin(2*np.pi*190*t)*.5)*np.exp(-t/.05)*.7; hat=np.diff(g.normal(size=len(t)+1))*np.exp(-t/.012)*.25
  def put(s,at,v=1):
    i=int(at*R)
    if 0<=i<n: x[i:i+len(s)]+=s*v
  k=0
  while first+k*b<dur-quiet_end:
    at=first+k*b
    if kind=='house': put(kick,at,1.25 if k%4==0 else .8); put(hat,at+b/2); k%4 in(1,3) and put(snare,at,.7)
    if kind=='reggaeton': k%4==0 and put(kick,at,1.3); k%4==2 and put(kick,at,.8); [put(snare,at+o*b,.7) for o in ((.75,) if k%2==0 else (.5,))]; put(hat,at,.8)
    if kind=='rock': k%2==0 and put(kick,at,1.3 if k%4==0 else .9); k%2==1 and put(snare,at,1); put(hat,at); put(hat,at+b/2,.7)
    if k%4==0: # a bass note and chord for each bar
      f=[55,65.4,49,58.3][k//4%4]; tt=np.arange(int(b*3.8*R))/R; put(np.sin(2*np.pi*f*tt)*.25*np.minimum(1,tt*30)*np.exp(-tt/1.5)+sum(np.sin(2*np.pi*f*m*tt) for m in(4,5,6))*.04,at)
    k+=1
  x=x[:n]+g.normal(size=n)*.0002; x/=abs(x).max()*1.1; (x*32000).astype('<i2').tofile(T/'r'); subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(R),'-ac','1','-i',str(T/'r'),'-metadata','title='+name,'-metadata','artist=T',str(M/f'{name}.{ext}')],check=True)
K={'A120':(120,.5,50,2,'house'),'B126':(126,1.31,50,0,'house'),'C96':(95.7,.2,55,0,'reggaeton'),'D101':(101.3,.93,55,3,'reggaeton'),'E138':(138.25,.4,50,0,'rock'),'F70':(69.5,.6,60,0,'rock')}
for i,(n,(b,f,d,q,k)) in enumerate(K.items()): drums(n,b,f,d,q,k,i,'m4a' if n=='B126' else 'mp3')
g=np.random.default_rng(9); x=np.cumsum(g.normal(size=50*R)); x-=np.convolve(x,np.ones(2000)/2000,'same'); x*=(1+.5*np.sin(np.arange(len(x))/R*.7)); x/=abs(x).max(); (x*20000).astype('<i2').tofile(T/'r'); subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(R),'-ac','1','-i',str(T/'r'),'-metadata','title=Drone',str(M/'Drone.mp3')],check=True)
srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27206',no_proxy='127.0.0.1'),stderr=open(T/'log','w')); U='http://127.0.0.1:27206/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i)
SPY="const P0=HTMLMediaElement.prototype.play;window.EL=new Set();HTMLMediaElement.prototype.play=function(){EL.add(this);return P0.call(this)};window.ON=()=>[...EL].filter(a=>!a.paused&&!a.ended).map(a=>[SONGS.find(s=>s.id==a.src.match(/audio\\/(\\d+)/)[1]).title,a.volume,a.currentTime,a.playbackRate]);"
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_context(viewport={'width':1280,'height':860}).new_page(); pg.add_init_script(SPY); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate
  pg.goto(U); pg.wait_for_function('SONGS.length==7',timeout=20000); pg.wait_for_timeout(400); t=time.time(); ev('setSound({auto:true})'); pg.wait_for_function('SONGS.every(s=>MIX[s.key])',timeout=90000); print('     measured 7 songs in %.1f s'%(time.time()-t)); X=ev('MIX')
  for n,(bpm,first,d,q,k) in K.items():
    m=next(v for a,v in X.items() if a.startswith(n)); 
    for w,z in (('start',m['i']),('end',m['o'])):
      if not z: ok(f'{n} {w}',False,m); continue
      if abs(z[0]/bpm-2)<.01: bpm2,bar=bpm*2,60/bpm/2 # heard in double time: its beats still have to line up
      else: bpm2,bar=bpm,240/bpm
      ph=((z[1]/1000-first)/bar+.5)%1-.5; ok(f"{n} {w}: {z[0]} bpm, bar line off by {ph*bar*1000:.0f} ms, clear {z[2]}",abs(z[0]/bpm2-1)<.004 and abs(ph*bar)<.03,(bpm,z))
  e=next(v for a,v in X.items() if a.startswith('A120')); ok('silence at the end is noticed',abs(e['e']-48000)<900,e['e']); dr=X['Drone.mp3']; ok('no beat found in a drone',all(not z or z[2]<1.7 for z in (dr['i'],dr['o'])),dr)
  S='(t=>SONGS.find(s=>s.title==t))'; p=ev(f'planMix({S}("A120"),{S}("B126"))'); ok('plans a beat-matched mix',p['beat']==1 and abs(p['rate']-120/126)<.003 and 7000<p['len']<12500 and p['at']+p['len']<=48300,p); ok('slows and speeds only a little',ev(f'planMix({S}("A120"),{S}("C96")).beat')==0); ok('half time counts',ev(f'planMix({S}("E138"),{S}("F70")).beat')==1); ok('a drone just blends',ev(f'planMix({S}("Drone"),{S}("A120")).beat')==0)
  # listen to it happen
  ev(f'playSongs([{S}("A120"),{S}("B126"),{S}("D101")],0,null,false)'); pg.wait_for_timeout(500); ev(f'Native.player("seek","{p["at"]-2500}")'); pg.wait_for_function('ON().length==2',timeout=9000); offs=[]
  t=time.time()
  while time.time()-t<p['len']/1000-1.2:
    pg.wait_for_timeout(250); o=ev('ON()')
    if len(o)==2 and time.time()-t>1.8: a=next(x for x in o if x[0]=='A120'); c=next(x for x in o if x[0]=='B126'); offs.append(((a[2]-.5)%.5/.5-((c[2]-1.31)%(60/126))/(60/126)+.5)%1-.5)
  ms=[abs(x)*500 for x in offs]; ok(f'beats land together: typically {np.median(ms):.0f} ms apart, worst {max(ms):.0f} ms',np.median(ms)<18 and max(ms)<45,ms)
  pg.wait_for_function('ON().length==1',timeout=6000); ok('incoming song takes over',ev('ON()[0][0]')=='B126' and ev('cur().title')=='B126'); pg.wait_for_timeout(8800); ok('and returns to its own tempo',ev('ON()[0][3]')==1); pg.wait_for_timeout(8200) if not list((M/'Crate/mix').glob('*')) else 0; ok('shared with the phone',(M/'Crate/mix/mac-t.json').exists()); print('errors',errs); b.close()
srv.terminate(); print('FAILED' if fails else 'ALL PASSED')
