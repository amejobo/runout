"""Crossfade, even volume, lyric search, color order, pulling a record and hand-off, on the real server with real audio."""
import hashlib, json, os, re, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from PIL import Image
PY=os.environ.get('PY',sys.executable); PK=Path(__file__).resolve().parents[2]/'runout-mac'; OUT='/tmp/dshots'; os.makedirs(OUT,exist_ok=True)
T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Crate Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-t'}))
def song(rel,src,title,album,n,cover=None,artist='Tester'):
  p=M/rel; p.parent.mkdir(parents=True,exist_ok=True); cmd=['ffmpeg','-v','error','-y','-f','lavfi','-i',src]
  if cover: Image.new('RGB',(300,300),cover).save(T/'c.jpg'); cmd+=['-i',str(T/'c.jpg'),'-map','0','-map','1','-c:v','mjpeg','-disposition:v','attached_pic']
  subprocess.run(cmd+['-metadata','title='+title,'-metadata','artist='+artist,'-metadata','album='+album,'-metadata',f'track={n}',str(p)],check=True)
S={'loud':'anoisesrc=d=9:c=pink:a=0.9:r=44100:seed=1','mid':'sine=frequency=1000:duration=9:sample_rate=48000,volume=0.8','soft':'anoisesrc=d=9:c=brown:a=0.08:r=44100:seed=2','speechy':'aevalsrc=0.6*sin(500*t*2*PI)*gt(sin(t*3)\\,0)|0.3*sin(3000*t*2*PI):d=9:s=44100'}
for i,(k,v) in enumerate(S.items(),1): song(f'Mix/{k}.mp3',v,k,'Mix',i,(200,30,30))
for i,(n,c) in enumerate({'Green':(30,180,60),'Blue':(40,60,210),'Grey':(120,120,120),'Yellow':(240,210,30),'Pink':(240,60,160)}.items()): song(f'{n}/1.mp3','sine=duration=9',f'{n} one',n,1,c); song(f'{n}/2.mp3','sine=duration=9',f'{n} two',n,2,c); song(f'{n}/3.mp3','sine=duration=9',f'{n} three',n,3,c)
L=M/'Crate/lyrics'; L.mkdir(parents=True); ly=lambda k,o:(L/(hashlib.sha1(k.encode()).hexdigest()[:16]+'.json')).write_text(json.dumps(o))
ly('Blue/2.mp3',{'synced':"[00:01.00]Invented opening\n[00:04.50]Paper boats don't sink in\n[00:06.00]the kitchen of the moon",'plain':''}); ly('Green/1.mp3',{'plain':'Una línea inventada\nmoon and paper here','synced':''})
env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27205',no_proxy='127.0.0.1'); srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=env,stderr=open(T/'log','w')); U='http://127.0.0.1:27205/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i)
SPY="const P0=HTMLMediaElement.prototype.play;window.EL=new Set();HTMLMediaElement.prototype.play=function(){EL.add(this);return P0.call(this)};window.ON=()=>[...EL].filter(a=>!a.paused&&!a.ended).map(a=>[+a.src.match(/\\d{5,}/)[0],a.volume,a.currentTime]);"
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_context(viewport={'width':1280,'height':860}).new_page(); pg.add_init_script(SPY); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(400),pg.screenshot(path=f'{OUT}/{n}.png'))
  pg.goto(U); pg.wait_for_function('SONGS.length==19',timeout=20000)
  # loudness against ffmpeg's meter
  pg.click('[data-act=settings]'); shot('30-sound'); pg.check('[data-snd=even]'); pg.wait_for_function('SONGS.every(s=>LOUD[s.key]!=null)',timeout=60000); ok('measuring is reported',pg.locator('#evn').inner_text().startswith('Loud songs')); pg.keyboard.press('Escape')
  for k in S:
    r=subprocess.run(['ffmpeg','-nostats','-i',str(M/f'Mix/{k}.mp3'),'-map','0:a','-af','ebur128=dualmono=true','-f','null','-'],capture_output=True,text=True).stderr; ref=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',r)[-1]); got=ev(f'LOUD["Mix/{k}.mp3"]'); ok(f'loudness of "{k}": {got} vs ffmpeg {ref}',abs(ref-got)<.6)
  G=ev('Object.fromEntries(SONGS.map(s=>[s.title,gainFor(s.key)]))'); ok('loud turned down, soft left alone',G['speechy']<.5 and G['loud']<.9 and G['soft']==1,G)
  ev('playSongs([SONGS.find(s=>s.title=="loud")],0,null,false)'); pg.wait_for_function('ON().length==1'); pg.wait_for_timeout(200); ok('applied to playback',abs(ev('ON()[0][1]')-G['loud'])<.01)
  # crossfade
  ev('setSound({even:false,fade:3000});playSongs(["Green one","Blue two","Pink one"].map(t=>SONGS.find(s=>s.title==t)),0,null,false)'); pg.wait_for_function('ON().length==2',timeout=12000); t0=time.time(); pg.wait_for_timeout(1500); m=ev('ON()'); ok('two songs blend',len(m)==2 and abs(sum(x[1]**2 for x in m)-1)<.12,m); ok('player shows the incoming song',ev('cur().title')=='Blue two')
  pg.wait_for_function('ON().length==1',timeout=5000); pg.wait_for_timeout(150); ok('blend lasts about 3 seconds',2<time.time()-t0<4.2,time.time()-t0); ok('full volume after',ev('ON()[0][1]')==1); ev('Native.player("seek","6300")'); pg.wait_for_function('ON().length==2',timeout=9000); ev('ACT.toggle()'); pg.wait_for_timeout(200); ok('pause stops both',ev('ON().length')==0); ev('ACT.toggle()'); pg.wait_for_timeout(400); ok('resume plays the new song',ev('ON().length')==1 and ev('cur().title')=='Pink one')
  ev('playSongs(SONGS.filter(s=>s.album=="Grey").sort((a,b)=>a.track-b.track),0,null,false)'); pg.wait_for_timeout(7600); ok('album runs straight through',ev('ON().length')==1 and ev('cur().title')=='Grey one'); pg.wait_for_function('cur().title=="Grey two"&&ON().length==1',timeout=5000); ev('setSound({fade:0})')
  # play dates
  pg.wait_for_timeout(500); h=list((M/'Crate/history').glob('mac-t-*.tsv')); ok('play dates saved',h and re.match(r'\d{13}\t.+\.mp3\n',h[0].read_text()),h)
  # lyric search
  ev('go("search")'); q=lambda s:(pg.fill('#q',s),pg.wait_for_timeout(500),pg.locator('#found [data-act=lyric-hit]').all_inner_texts())[2]
  a=q("paper boats dont sink"); ok('finds a lyric line',len(a)==1 and 'Blue two' in a[0],a); shot('31-lyric'); ok('across a line break',len(q('sink in the kitchen'))==1); ok('without accents',len(q('una linea inventada'))==1); ok('any order',len(q('moon paper'))>=1); ok('titles still come first',ev('(document.querySelector("#q").value="green one",query="green one",found().indexOf("Green one"))')>0)
  q("paper boats"); pg.click('[data-act=lyric-hit]'); pg.wait_for_function('P.playing&&nowPos()>4050'); ok('plays from that line',ev('cur().title')=='Blue two' and ev('nowPos()')<6000)
  # color, pull
  ev('local.set("tab","albums");local.set("sort-albums","color");LOOK.lib="books";go("library")'); pg.wait_for_timeout(900); o=ev('[...document.querySelectorAll("#view .spine b")].map(b=>b.textContent)'); shot('32-color'); ok('rainbow order',o==['Mix','Yellow','Green','Blue','Pink','Grey'],o)
  ev('go("home")'); pg.click('.sec [data-act=pull]'); pg.wait_for_timeout(400); shot('33a-pull'); pg.wait_for_timeout(600); shot('33-pull'); seen=[pg.locator('.pull h2').inner_text()]
  for _ in range(2): pg.click('.pull [data-act=pull]'); pg.wait_for_timeout(100); seen.append(pg.locator('.pull h2').inner_text())
  ok('no repeats while pulling',len(set(seen))==3,seen); pg.click('[data-act=pull-play]'); pg.wait_for_timeout(300); ok('plays the pulled record',ev('cur().album')==seen[-1])
  # hand-off
  ev('ACT.toggle()'); pg.wait_for_timeout(500); n=json.loads((M/'Crate/now/mac-t.json').read_text()); ok('leaves a note when paused',not n['playing'] and n['q'][0]==ev('cur().key') and n['label'],n)
  (M/'Crate/now/pixel-ab12.json').write_text(json.dumps({'v':1,'t':int(time.time()*1000),'label':'Pixel 8 Pro','pos':4000,'playing':False,'q':['Pink/2.mp3','gone.mp3','Pink/3.mp3']})); ev('go("home")'); pg.wait_for_selector('.offer',timeout=12000); shot('34-offer'); ok('offer appears by itself','Pixel 8 Pro' in pg.locator('.offer').inner_text())
  pg.click('.offer .tx'); pg.wait_for_function('P.playing&&nowPos()>4100'); ok('continues at the same spot with the queue',ev('P.q.map(s=>s.title).join()')=='Pink two,Pink three' and ev('nowPos()')<6500); ev('ACT.toggle()'); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(1200); ok('not offered twice',pg.locator('.offer').count()==0); ok('settings kept',ev('SND.fade')==0 and ev('SND.seam')); print('errors',errs); b.close()
srv.terminate(); print('FAILED' if fails else 'ALL PASSED')
