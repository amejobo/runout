"""3D sound (desktop/space.js): does each sound keep the song's tone and loudness, stay free of clicks, and still sound wide? cal writes LEVEL."""
import re,sys,time
from pathlib import Path
from playwright.sync_api import sync_playwright
F=Path(__file__).resolve().parents[1]/'desktop/space.js'
JS='''async([m,sig,secs,amp])=>{const sr=window.SR||44100,N=sr*secs,o=new OfflineAudioContext(2,N,sr),b=o.createBuffer(2,N,sr);let s=9;const r=()=>((s=s*16807%2147483647)/2147483647*2-1);const mk=()=>{const d=new Float32Array(N);let a=0,c=0,e=0;for(let i=0;i<N;i++){const w=r();a=.99765*a+w*.099;c=.963*c+w*.2965;e=.57*e+w*1.0527;d[i]=(a+c+e+w*.1848)*.045*amp}return d};
const L=b.getChannelData(0),R=b.getChannelData(1);if(sig=='sine')for(let i=0;i<N;i++){L[i]=.25*Math.sin(i*2*Math.PI*440/sr);R[i]=.25*Math.sin(i*2*Math.PI*660/sr)}else{const C=mk(),X=mk(),Y=mk();for(let i=0;i<N;i++){L[i]=sig=='left'?X[i]:C[i]+.6*X[i];R[i]=sig=='left'?0:sig=='mid'?L[i]:C[i]+.6*Y[i]}if(sig=='mid')for(let i=0;i<N;i++)R[i]=L[i]}
const x=o.createBufferSource();x.buffer=b;const q=await SPACE(o,x,o.destination);q.set(m,0);for(let t=1;t<secs;t++)o.suspend(t).then(()=>{q.keep(o.currentTime);o.resume()});x.start();const t0=performance.now(),e=await o.startRendering(),ms=performance.now()-t0;
const W=8192,re=new Float64Array(W/2),D=[e.getChannelData(0),e.getChannelData(1)],out=[],rms=[0,0];let pk=0,cl=0;for(let c=0;c<2;c++){const d=D[c];for(let i=sr;i<N-8;i++){rms[c]+=d[i]**2;pk=Math.max(pk,Math.abs(d[i]));cl=Math.max(cl,Math.abs(d[i]-4*d[i+1]+6*d[i+2]-4*d[i+3]+d[i+4]))}for(let p=sr;p+W<N;p+=W){const a=new Float64Array(W),z=new Float64Array(W);for(let i=0;i<W;i++)a[i]=d[p+i]*(.5-.5*Math.cos(2*Math.PI*i/W));fft(a,z);for(let i=0;i<W/2;i++)re[i]+=a[i]**2+z[i]**2}}
for(let f=50;f<17000;f*=1.5874){let n=0;for(let i=Math.round(f/1.26*W/sr);i<f*1.26*W/sr;i++)n+=re[i];out.push(10*Math.log10(n))}const u=[];for(let i=sr;i<N;i+=sr/4|0){let a=1e-9,c=1e-9;for(let j=i;j<Math.min(N,i+2000);j++){a+=D[0][j]**2;c+=D[1][j]**2}u.push(10*Math.log10(a/c))}
return{out,rms:Math.sqrt((rms[0]+rms[1])/N),bal:10*Math.log10((rms[0]+1e-9)/(rms[1]+1e-9)),pk,cl,speed:secs*1000/ms,swing:Math.max(...u)-Math.min(...u)};
function fft(a,b){const n=a.length;for(let i=1,j=0;i<n;i++){let k=n>>1;for(;j&k;k>>=1)j^=k;j^=k;if(i<j){let t=a[i];a[i]=a[j];a[j]=t;t=b[i];b[i]=b[j];b[j]=t}}for(let l=2;l<=n;l<<=1){const w=-2*Math.PI/l;for(let i=0;i<n;i+=l)for(let k=0;k<l/2;k++){const c=Math.cos(w*k),s=Math.sin(w*k),u=i+k,v=u+l/2,x=a[v]*c-b[v]*s,y=a[v]*s+b[v]*c;a[v]=a[u]-x;b[v]=b[u]-y;a[u]+=x;b[u]+=y}}}}'''
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,i if not v else '',flush=True)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome'); g=b.new_page(); g.route('http://localhost/*',lambda r:r.fulfill(body='<p>',content_type='text/html')); g.goto('http://localhost/'); load=lambda:g.evaluate('s=>{window.SPACE=new Function(s+";return SPACE")()}',F.read_text()); load(); go=lambda *a:(lambda t,r:(print("       [%s %.1fs]"%(a,time.time()-t),flush=True) if time.time()-t>4 else 0,r)[1])(time.time(),g.evaluate(JS,list(a)))
  if 'cal' in sys.argv:
    F.write_text(re.sub(r'LEVEL = \{[^}]*\}','LEVEL = {room:1,wide:1,orbit:1}',F.read_text())); load(); o=go('off','song',11,1)['rms']; lv={m:round(o/go(m,'song',11,1)['rms'],3) for m in('room','wide','orbit')}; s=F.read_text(); s=re.sub(r"LEVEL = \{[^}]*\}","LEVEL = {%s}"%','.join(f'{k}:{v}' for k,v in lv.items()),s); F.write_text(s); load(); print(lv,flush=True)
  off=go('off','song',11,1); mid=go('off','mid',11,1); clean=go('off','sine',11,1); print('Hz     '+' '.join('%5d'%(50*1.5874**i) for i in range(len(off['out']))))
  for m in('room','wide','orbit'):
    a=go(m,'song',11,1); d=[x-y for x,y in zip(a['out'],off['out'])]; print(f'{m:6} '+' '.join('%5.1f'%x for x in d)  ,'speed %d'%a['speed']); ok(f'{m}: keeps the tone',max(map(abs,d))<2,d); ok(f'{m}: as loud',abs(a['rms']/off['rms']-1)<.12,a['rms']/off['rms'])
    g.evaluate('SR=48000'); o48=go('off','song',6,1); a48=go(m,'song',6,1); g.evaluate('SR=44100'); d=[x-y for x,y in zip(a48['out'],o48['out'])]; ok(f'{m}: the same at 48,000',max(map(abs,d))<2 and abs(a48['rms']/o48['rms']-1)<.12,[round(x,1) for x in d])
    c=go(m,'mid',11,1); d=[x-y for x,y in zip(c['out'],mid['out'])]; ok(f'{m}: the voice keeps its tone',max(map(abs,d))<3.2,[round(x,1) for x in d])
    l=go(m,'left',11,1); print('       a sound on the left only: %.1f dB more in the left ear, swing over a turn %.1f'%(l['bal'],l['swing'])); s=go(m,'sine',11,1); ok(f'{m}: no clicks',s['cl']<clean['cl']*2+2e-4,(s['cl'],clean['cl'])); h=go(m,'song',6,4.5); ok(f'{m}: a very loud song doesn’t clip',h['pk']<=1.0,h['pk'])
  b.close()
# in the app, with real playback
import json,os,subprocess,tempfile
from urllib.request import urlopen
PK=F.parents[2]/'runout-mac'; T=Path(tempfile.mkdtemp()); M=T/'home/Runout Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-s'}))
for n in(1,2,3): subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i',f'sine=frequency={200*n}:duration=14','-metadata',f'title=S{n}','-metadata','artist=X','-metadata','album=','-ac','2',str(M/f'{n}.mp3')],check=True)
srv=subprocess.Popen([os.environ.get('PY',sys.executable),str(PK/'runout.py'),'serve'],env=dict(os.environ,HOME=str(T/'home'),CRATE_DATA=str(T/'data'),CRATE_PORT='27216',CRATE_QUIET='1'),stderr=subprocess.DEVNULL); U='http://127.0.0.1:27216/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
SPY="const O=AudioContext.prototype.createMediaElementSource;window.WIRED=[];AudioContext.prototype.createMediaElementSource=function(a){window.WIRED.push(a);window.SPYCX=this;if(window.DEAD)return this.createGain();const s=O.call(this,a);const n=this.createAnalyser();s.connect(n);return s};const C=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&!(this.context instanceof OfflineAudioContext)){window.METER||=this.context.createAnalyser();C.call(this,window.METER)}return C.call(this,d,...r)};window.LEVELS=()=>{const d=new Float32Array(2048);METER.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((n,v)=>n+v*v,0)/2048)}"
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':1200,'height':820}); errs=[]
  def page(dead=False):
    p=cx.new_page(); p.on('pageerror',lambda e:errs.append(str(e))); p.add_init_script(('window.DEAD=1;' if dead else '')+SPY); p.goto(U); p.wait_for_function('SONGS.length==3',timeout=20000); return p
  pg=page(); ev=pg.evaluate; ev('setSound({mode:"fade",fade:3000})'); ev('playSongs([...SONGS].sort((a,b)=>a.title<b.title?-1:1),0,null,false)'); pg.wait_for_function('P.playing&&nowPos()>500'); ok('untouched until it is turned on',ev('WIRED.length')==0)
  ev('settings()'); pg.locator('#space').scroll_into_view_if_needed(); pg.click('#space [data-m=room]'); pg.wait_for_function('WIRED.length==2',timeout=8000); pg.wait_for_timeout(900); r=ev('LEVELS()'); ok('plays through it',ev('SPYCX.state')=='running' and r>.02,(ev('SPYCX.state'),r)); pg.screenshot(path='/tmp/space-settings.png')
  L={}
  for m in('off','room','wide','orbit'): pg.click(f'#space [data-m={m}]'); pg.wait_for_timeout(500); L[m]=ev('LEVELS()')
  ok('switching keeps it going',all(v>.02 for v in L.values()) and ev('P.playing'),L); ev('Native.volume(.25)'); pg.wait_for_timeout(300); v=ev('LEVELS()'); ok('volume still works',.12<v/L['orbit']<.45,(v,L)); ev('Native.volume(1)')
  ev('Native.player("seek","10000")'); pg.wait_for_function('P.i==1',timeout=6000); lo=min((pg.wait_for_timeout(100),ev('LEVELS()'))[1] for _ in range(25)); ok('crossfades without a gap',lo>.01,lo); pg.wait_for_timeout(1500); ok('and carries on',ev('P.playing&&nowPos()>2500') and ev('LEVELS()')>.02)
  pg.click('#space [data-m=off]'); ev('Native.player("jump","0")'); pg.wait_for_function('P.i==0&&P.playing&&nowPos()>300'); ok('off: the next song someone picks plays directly',ev('SPYCX.state')=='suspended',ev('SPYCX.state')); pg.click('#space [data-m=orbit]'); pg.wait_for_function('WIRED.length==4&&SPYCX.state=="running"',timeout=8000); pg.wait_for_timeout(900); ok('and it can come back on',ev('LEVELS()')>.02 and ev('P.playing'))
  ev('Native.player("toggle","")'); pg.wait_for_timeout(500); ok('pauses',ev('LEVELS()')<1e-3); pg.close()
  pg=page(); ev=pg.evaluate; ok('remembered next time',ev('SND.space')=='orbit'); ev('Native.player("toggle","")'); pg.wait_for_function('WIRED.length==2&&LEVELS()>.02',timeout=9000); ok('and comes back on',True); pg.close()
  pg=page(True); ev=pg.evaluate; ev('playSongs(SONGS,0,null,false)'); pg.wait_for_function('SND.space=="off"',timeout=20000); pg.wait_for_timeout(1200); ok('a computer that can’t: says so and keeps playing',ev('P.playing&&nowPos()>300') and '3D' in pg.locator('#toast').inner_text(),ev('[P.playing,nowPos()]'))
  print('errors',errs); fails+=len(errs); b.close()
srv.terminate()
print('FAILED' if fails else 'ALL PASSED')
