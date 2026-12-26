"""Whole albums in one file: track lists, moving between tracks, search. Messages from before the rename."""
import hashlib, json, os, random, subprocess, sys, tempfile, time
from datetime import datetime, timedelta
from pathlib import Path
from urllib.request import urlopen
from PIL import Image
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(__file__).resolve().parents[2]/'runout-mac'; OUT='/tmp/dshots'; os.makedirs(OUT,exist_ok=True); random.seed(5)
T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Crate Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-t'}))
def song(rel,title,artist='Tester',album='',n=0,secs=6,col=None,br='128k'):
  p=M/rel; p.parent.mkdir(parents=True,exist_ok=True); c=['ffmpeg','-v','error','-y','-f','lavfi','-i',f'sine=frequency={220+n*30}:duration={secs}']
  if col: Image.new('RGB',(300,300),col).save(T/'c.jpg'); c+=['-i',str(T/'c.jpg'),'-map','0','-map','1','-c:v','mjpeg','-disposition:v','attached_pic']
  if rel.endswith('mp3'): c+=['-b:a',br]
  for k,v in dict(title=title,artist=artist,album=album,track=n or '').items(): c+=['-metadata',f'{k}={v}'] if v else []
  subprocess.run(c+[str(p)],check=True)
COL=[(200,60,50),(240,200,70),(40,120,130),(120,70,150),(240,140,90),(60,95,170),(125,175,95),(200,80,125),(30,30,34),(230,220,195)]
for a in range(10):
  for t in range(1,5 if a else 7): song(f'A{a}/Album {a}/{t}.mp3',f'Song {a}-{t}',f'Artist {a%4}',f'Album {a}',t,3 if a==0 else 6,COL[a])
song('Full/full.mp3','Slow Tide (Full Album)','Odd Harbor','Slow Tide',1,1200,(40,90,120),'32k')
srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27210',CRATE_QUIET='1',no_proxy='127.0.0.1'),stderr=open(T/'log','w')); U='http://127.0.0.1:27210/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':1280,'height':860}); pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(450),pg.screenshot(path=f'{OUT}/{n}.png'))

  pg.goto(U); pg.wait_for_function('SONGS.length==43',timeout=30000); K='BYKEY.get("Full/full.mp3")'; R=lambda t:ev('readParts('+json.dumps(t)+',1200000)')
  ok('starting times',R('0:00 One\n[3:20] - Two\n03. Three (7:30)\nno time here\n10:00 - 12:00 Four')==[[0,'One'],[200000,'Two'],[450000,'Three'],[600000,'Four']],R('0:00 One\n[3:20] - Two\n03. Three (7:30)\nno time here\n10:00 - 12:00 Four'))
  ok('lengths add up',R('1. One 3:20\n2. Two 4:10\n3. 99 Problems 2:40')==[[0,'One'],[200000,'Two'],[450000,'99 Problems']],R('1. One 3:20\n2. Two 4:10\n3. 99 Problems 2:40')); ok('hours, and past the end',R('0:00 A\n0:15:00 B\n1:02:03 C')==[[0,'A'],[900000,'B']],R('0:00 A\n0:15:00 B\n1:02:03 C'))
  ev(f'go("album",{K}.al.k)'); pg.get_by_text('List the tracks in').click(); pg.fill('#sheet textarea','0:00 One <i>\n3:20 Two\n7:30 Three'); shot('p4-edit'); pg.click('#sheet form .btn'); ok('listed on the album',pg.locator('#view [data-act=part]').count()==3); ok('names stay text','One <i>' in pg.locator('#view').text_content(),repr(pg.locator('#view').text_content()[-200:]))
  pg.locator('#view [data-act=part]').nth(1).click(); pg.wait_for_timeout(900); p=ev('nowPos()'); ok('plays from there',ev('P.playing') and 200000<=p<203000,p); ok('player names the track','Two' in pg.locator('#mini .tx').inner_text(),pg.locator('#mini .tx').inner_text()); ok('and marks it',ev('document.querySelector("#view [data-act=part].cur")?.dataset.i')=='1'); shot('p4-album')
  ev('ACT.next()'); pg.wait_for_timeout(700); ok('next goes to the next track',ev('cur().key')=='Full/full.mp3' and 450000<=ev('nowPos()')<453000 and 'Three' in pg.locator('#mini .tx').inner_text()); ev('ACT.prev()'); pg.wait_for_timeout(500); ok('previous goes back one',200000<=ev('nowPos()')<203000); ev('seekTo(449000)'); pg.wait_for_function('ttl(cur())=="Three"',timeout=4000); pg.wait_for_timeout(300); ok('the name changes by itself','Three' in pg.locator('#mini .tx').inner_text()); ev('seekTo(460000),ACT.prev()'); pg.wait_for_timeout(300); ok('previous restarts a track first',450000<=ev('nowPos()')<452000)
  ev('enqueue([BYKEY.get("A1/Album 1/1.mp3")])'); ev('ACT.next()'); pg.wait_for_timeout(700); ok('after the last one, the next song',ev('cur().key')=='A1/Album 1/1.mp3',ev('cur().key')); ev('ACT.toggle()')
  ev('go("search")'); pg.fill('#q','two odd'); pg.wait_for_timeout(200); ok('search finds them',pg.locator('#found [data-act=part]').count()==1); shot('p4-search'); pg.locator('#found [data-act=part]').click(); pg.wait_for_timeout(700); ok('and plays them',200000<=ev('nowPos()')<203000); ev('ACT.toggle()')
  pg.wait_for_timeout(800); ok('saved for other devices',any('"Two"' in f.read_text() for f in (M/'Crate').glob('*.json'))); ev(f'editParts({K})'); pg.fill('#sheet textarea',''); pg.click('#sheet form .btn'); ok('can be removed',ev(f'!partsOf({K}.key)') and pg.locator('#view [data-act=part]').count()==0)
  old=ev('packList("Old one",[BYKEY.get("A2/Album 2/2.mp3")])').replace('runout1','crate1'); ok('messages from the old name still work',ev('takeText('+json.dumps(old)+')') and ev('DB.lists[route().arg].name')=='Old one'); ok('the new name shows',pg.locator('#side h1').inner_text()=='Runout')
  print('errors',errs); fails+=len(errs); b.close()
srv.terminate(); print('FAILED' if fails else 'ALL PASSED')
