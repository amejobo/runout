"""Runs the real desktop server on generated audio and drives it in Chrome."""
import json, os, shutil, subprocess, sys, time, tempfile
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); OUT='/tmp/dshots'; os.makedirs(OUT,exist_ok=True)
T=Path(tempfile.mkdtemp()); H=T/'home'; H.mkdir(); M=H/'Runout Music'; port=27200
env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT=str(port))
def song(rel,title,artist,album,n,secs=6,ext='mp3',extra=(),cover=None):
  p=M/rel; p.parent.mkdir(parents=True,exist_ok=True)
  cmd=['ffmpeg','-v','error','-y','-f','lavfi','-i',f'sine=frequency={200+n*40}:duration={secs}']
  if cover: cmd+=['-i',cover,'-map','0','-map','1','-c:v','mjpeg','-disposition:v','attached_pic']
  cmd+=list(extra)
  for k,v in dict(title=title,artist=artist,album=album,track=n,date=2019).items():
    if v: cmd+=['-metadata',f'{k}={v}']
  tmp=p.with_name('.tmp-'+p.name); subprocess.run(cmd+[str(tmp)],check=True); tmp.rename(p)
W1="Copper Glass Northern Paper Violet Hollow Electric Salt Lunar Velvet Static Golden Harbor Winter".split(); W2="Rooms Weather Letters Machine Garden Avenue Season Signal Theory Coastline Mirrors Parade".split()
ART=["The Lamplighters","Marisol Vega","Níquel","Odd Harbor","June Okafor"]
import random; from PIL import Image,ImageDraw
random.seed(3)
srvlog=open(T/'log','w'); srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=env,stderr=srvlog,stdout=srvlog)
U=f'http://127.0.0.1:{port}/'
for _ in range(50):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
fails=0
def ok(n,c):
  global fails; fails+=not c; print(('ok   ' if c else 'FAIL ')+n)
def code(path,h={},data=None):
  try: return urlopen(Request(U+path,data=data,headers=h)).status
  except HTTPError as e: return e.code
ok('other sites refused',code('api/data',{'Host':'evil.test'})==403 and code('api/save',{},b'{}')==403 and code('../runout.py')==404 and code('%2e%2e/runout.py')==404)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=user-gesture-required']); cx=b.new_context(viewport={'width':1280,'height':800}); pg=cx.new_page(); errs=[]
  pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:m.type=='error' and '404' not in m.text and errs.append(m.text))
  ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(400),pg.screenshot(path=f'{OUT}/{n}.png'))
  pg.goto(U); shot('0-welcome'); pg.click('[data-how=suggested]'); pg.wait_for_selector('.empty'); shot('1-empty'); ok('suggested folder made',M.is_dir())
  i=0
  for a in ART:
    for k in range(3 if a!='Níquel' else 2):
      al=random.choice(W1)+' '+random.choice(W2); i+=1; cv=None
      if i%3:
        im=Image.new('RGB',(500,500),tuple(random.randint(20,230) for _ in range(3))); d=ImageDraw.Draw(im)
        for _ in range(4): x,y,q=random.randint(-50,400),random.randint(-50,400),random.randint(80,300); d.ellipse((x,y,x+q,y+q),fill=tuple(random.randint(10,245) for _ in range(3)))
        cv=str(T/'c.jpg'); im.save(cv)
      for n in range(1,6): song(f'{a}/{al}/{n:02d}.mp3',random.choice(W1)+' '+random.choice(W2),a,al,n,cover=cv)
  song('Fmt/x/1.m4a','Apple lossless','Formats','Every Format',1,ext='m4a',extra=['-c:a','alac']); song('Fmt/x/2.flac','Flac','Formats','Every Format',2); song('Fmt/x/3.opus','Opus','Formats','Every Format',3); song('Fmt/x/4.ogg','Vorbis','Formats','Every Format',4,extra=['-c:a','libvorbis']); song('Fmt/x/5.m4a','AAC','Formats','Every Format',5); song('Fmt/x/6.wav','','','',6); song('Fmt/x/7.aiff','','','',7)
  (M/'broken.mp3').write_bytes(b'not audio'*500); (M/'.stversions').mkdir(); shutil.copy(M/'Fmt/x/2.flac',M/'.stversions/old.flac')
  want=14*5+7; pg.wait_for_function(f'SONGS.length=={want}',timeout=30000); ok('new files appear by themselves',True); pg.wait_for_timeout(500)
  shot('2-home'); ok('tags read',ev('(()=>{const s=SONGS.find(s=>s.title=="Flac");return [s.artist,s.album,s.track,s.year,s.dur].join()})()')=='Formats,Every Format,2,2019,6000'); ok('embedded cover served',ev('ALBUMS.size')==16)
  pg.click('#tabs [data-go=library]'); shot('3-spines'); pg.click('[data-act=look-lib]'); pg.locator('#sheet').get_by_text('Covers').click(); pg.wait_for_timeout(300); shot('4-grid')
  ev('go("album",[...ALBUMS.values()].find(a=>a.artist=="Níquel").k)'); pg.wait_for_timeout(100); pg.click('#view .go'); pg.wait_for_timeout(1500); ok('audio really advances',ev('P.playing&&nowPos()>600&&P.dur>5000')); shot('5-album')
  first=ev('cur().id'); ev('Native.player("seek","5200")'); pg.wait_for_function(f'cur().id!={first}&&P.playing',timeout=4000); pg.wait_for_timeout(300); ok('next song follows',ev('P.i')==1 and ev('P.pos')<1200)
  pg.wait_for_timeout(3300); ok('play counted',ev('Object.keys(DB.plays[ME]||{}).length')>=1)
  pg.keyboard.press('Space'); pg.wait_for_timeout(200); p1=ev('nowPos()'); pg.wait_for_timeout(400); ok('space pauses',ev('!P.playing') and abs(ev('nowPos()')-p1)<5)
  bx=pg.locator('#seek').bounding_box(); pg.mouse.click(bx['x']+bx['width']/2,bx['y']+bx['height']/2); pg.wait_for_timeout(300); ok('seek bar',2500<ev('nowPos()')<3500)
  pg.click('#mini [data-act=like]'); pg.wait_for_timeout(700); f=list((M/'Crate').glob('*.json')); ok('like saved in the music folder',len(f)==1 and any(v['on'] for v in json.loads(f[0].read_text())['likes'].values()))
  for t in ('Apple lossless','Opus','Vorbis','AAC'):
    ev(f'playSongs([SONGS.find(s=>s.title=="{t}")],0,null,false)')
    try: pg.wait_for_function('P.playing&&P.dur>5000&&nowPos()>300',timeout=6000); r=True
    except Exception: r=False
    ok('plays '+t,r)
  ev('playSongs([SONGS.find(s=>s.key.endsWith("aiff"))],0,null,false)'); pg.wait_for_timeout(1500); ok('plays AIFF',ev('P.playing&&P.dur>5000'))
  # the phone's file arrives through sync
  k=ev('SONGS[3].key'); (M/'Crate'/'pixel-8-pro-ab12.json').write_text(json.dumps({'v':1,'likes':{k:{'on':1,'u':9e12}},'lists':{'zz':{'name':'From the phone','items':[ev('SONGS[%d].key'%n) for n in range(0,40,6)],'u':9e12}},'edits':{},'plays':{'pixel-8-pro-ab12':{k:[12,5]}}}))
  pg.wait_for_function('lists().some(l=>l.name=="From the phone")',timeout=12000); ok('phone playlist and like arrive',ev(f'liked({json.dumps(k)})&&plays({json.dumps(k)})>=12'))
  pg.locator('#sidelists [data-list=zz]').click(); shot('6-playlist'); pg.locator('#view .row').nth(1).click(button='right'); shot('7-menu'); pg.keyboard.press('Escape'); ok('escape closes menu',ev('$("#sheet").hidden'))
  ev('playSongs(SONGS,4,{name:"All songs"},false)'); pg.click('#mini [data-act=queue]'); shot('8-queue'); pg.keyboard.press('Escape')
  ev('local.set("tab","songs");go("library")'); shot('9-songs')
  pg.keyboard.press('Control+k'); pg.keyboard.type('niquel'); pg.wait_for_timeout(200); shot('10-search'); pg.click('#tabs [data-go=home]'); pg.click('[data-act=settings]'); shot('11-settings'); pg.keyboard.press('Escape')
  (M/'Fmt/x/2.flac').unlink(); pg.wait_for_function(f'SONGS.length=={want-1}',timeout=12000); ok('deleted file leaves',True)
  q=ev('cur().id'); pg.reload(); pg.wait_for_timeout(800); ok('reopens where you left off',ev('cur().id')==q and ev('!P.playing&&P.q.length')>10)
  pg.set_viewport_size({'width':760,'height':640}); shot('12-narrow')
  pg.set_viewport_size({'width':1280,'height':800}); ev('playSongs(SONGS,4,{name:"All songs"},false)'); pg.click('#tabs [data-go=home]'); shot('13-home')
  print('errors:',errs); b.close()
srv.terminate(); print('server log:',open(T/'log').read()[-600:])
# install, as Linux and as a pretend Mac
r=subprocess.run([PY,'-c',f'''
import sys,runpy,os
sys.argv=["runout.py","none"];sys.path.insert(0,{str(PK)!r})
import runout as crate;from pathlib import Path
crate.MAC=True;os.execv=lambda *a:print("then:",a[1][1:]);crate.install()
'''],env=env,capture_output=True,text=True); print(r.stdout,r.stderr[-800:])
A=H/'Applications/Runout.app/Contents'; ok('mac app made',(A/'MacOS/Runout').stat().st_mode&0o111 and (A/'Resources/icon.icns').exists()); print((A/'MacOS/Runout').read_text())
print('FAILED' if fails else 'ALL PASSED')
