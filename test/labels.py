"""Explicit and clean labels: read from files, set by hand, looked up, turned off, and used to make a clean version."""
import json, os, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen
import mutagen
from mutagen.id3 import TXXX
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(__file__).resolve().parents[2]/'runout-mac'; OUT='/tmp/dshots'; os.makedirs(OUT,exist_ok=True)
T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Runout Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-t'}))
def song(rel,title,album='Night Shift',n=0,secs=6,flag=None):
  p=M/rel; p.parent.mkdir(parents=True,exist_ok=True); c=['ffmpeg','-v','error','-y','-f','lavfi','-i',f'sine=frequency={220+n*30}:duration={secs}']
  for k,v in dict(title=title,artist='Odd Harbor',album=album,track=n or '').items(): c+=['-metadata',f'{k}={v}'] if v else []
  subprocess.run(c+[str(p)],check=True)
  if flag:
    f=mutagen.File(str(p))
    if rel.endswith('mp3'): f.tags.add(TXXX(encoding=1 if flag==1 else 3,desc='ITUNESADVISORY',text=[str(flag)]))
    elif rel.endswith('m4a'): f['rtng']=[flag]
    else: f['ITUNESADVISORY']=[str(flag)]
    f.save()
song('N/1.mp3','Rough Water','Night Shift',1,flag=1); song('N/2.m4a','Low Bridge','Night Shift',2,flag=4); song('N/3.flac','Harbor Light','Night Shift',3,flag=2); song('N/4.mp3','Open Door','Night Shift',4); song('N/5.m4a','Tall Grass','Night Shift',5)
song('C/1.mp3','Rough Water (Clean Version)','Night Shift (Clean)',1); song('C/live.mp3','Low Bridge (Live) [Clean]','Shows',1); song('m2.mp3','Last Call','Singles',1,flag=2); song('s1.mp3','Swears','Singles',2); song('s2.mp3','Both Ways','Singles',3); song('s3.mp3','Never Rated','Singles',4); song('s4.mp3','Edited One','Singles',5)
CAT=[('Open Door',False,0),('Tall Grass',True,1),('Swears',False,0),('Both Ways',False,3),('Both Ways',True,1),('Never Rated',False,2),('Edited One',False,3)]; asked=[]
class F(BaseHTTPRequestHandler):
  def log_message(*a): pass
  def do_GET(s):
    u=urlsplit(s.path); q=parse_qs(u.query).get('q',[''])[0].lower(); asked.append(s.path)
    o={'data':[{'id':i,'type':'track','title':t,'duration':6,'artist':{'name':'Odd Harbor'},'album':{'id':i,'title':'Night Shift'},'explicit_lyrics':e,'explicit_content_lyrics':n} for i,(t,e,n) in enumerate(CAT) if t.lower() in q]}
    s.send_response(200); s.end_headers(); s.wfile.write(json.dumps(o).encode())
dz=ThreadingHTTPServer(('127.0.0.1',0),F); base='http://127.0.0.1:%d'%dz.server_port; threading.Thread(target=dz.serve_forever,daemon=True).start()
sys.path.insert(0,str(PK)); import lookup as L
(M/'Crate/lyrics').mkdir(parents=True); (M/'Crate/lyrics'/L.lyrics_name('s1.mp3')).write_text(json.dumps({'synced':'','plain':'well shit\nmade up words','instrumental':False}))
srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27215',CRATE_QUIET='1',CRATE_DEEZER=base,CRATE_LRCLIB=base,no_proxy='127.0.0.1',NO_PROXY='127.0.0.1'),stderr=open(T/'log','w')); U='http://127.0.0.1:27215/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i)
for w,x in {'shitake mushrooms and a scunthorpe pass':0,'puts the class back':0,'what the fuck':1,'hijo de puta':1,'computadora':0}.items(): ok('words: '+w,bool(L.SWEARS.search(w))==bool(x))
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':1280,'height':860}); pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(400),pg.screenshot(path=f'{OUT}/{n}.png'))
  pg.goto(U); pg.wait_for_function('SONGS.length==12',timeout=30000); X=lambda:ev('Object.fromEntries([...BYKEY].map(([k,s])=>[k,s.ex]))'); x=X()
  ok('read from files and names',x=={'N/1.mp3':'E','N/2.m4a':'E','N/3.flac':'C','N/4.mp3':'','N/5.m4a':'','C/1.mp3':'C','C/live.mp3':'C','m2.mp3':'C','s1.mp3':'','s2.mp3':'','s3.mp3':'','s4.mp3':''},x)
  ok('explicit and clean copies aren’t duplicates',ev('duplicates().length')==0,ev('duplicates()'))
  ev('go("album",BYKEY.get("N/1.mp3").al.k)'); A='#view .row[data-id="%s"] .ex'; q=lambda k:pg.locator(A%ev(f'BYKEY.get("{k}").id')); ok('E and C under the songs',q('N/1.mp3').inner_text()=='E' and q('N/3.flac').inner_text()=='C' and q('N/4.mp3').count()==0); shot('lb-album')
  ev('settings()'); shot('lb-settings'); pg.locator('[data-labels]').uncheck(); ok('can be turned off',pg.locator('#view .ex').count()==0); pg.reload(); pg.wait_for_function('SONGS.length==12'); ok('and stays off',ev('exb(SONGS[0])')==''); ev('settings()'); pg.locator('[data-labels]').check(); ev('closeSheet()')
  ev('go("fix")'); shot('lb-fix'); ok('nothing sent before asking',not asked); pg.click('[data-act=ex-go]'); pg.wait_for_function('BYKEY.get("N/5.m4a").ex',timeout=20000); shot('lb-found'); x=X()
  ok('looked up',[x[k] for k in ('N/4.mp3','N/5.m4a','s1.mp3','s2.mp3','s3.mp3','s4.mp3')]==['C','E','E','E','','C'],x); ok('no titles touched',ev('Object.values(DB.edits).every(e=>Object.keys(e).sort().join()=="ex,u")'))
  ev('edit([BYKEY.get("N/4.mp3")])'); ok('no “file’s tags” button for a label alone',pg.locator('[data-act=unedit]').count()==0); ok('editor shows it',pg.locator('[name=ex]:checked').get_attribute('value')=='C'); shot('lb-edit'); pg.locator('.exs label',has_text='None').click(); pg.click('#sheet form .main'); ok('none sticks',X()['N/4.mp3']=='' and ev('DB.edits["N/4.mp3"].ex')=='N')
  ev('go("fix")'); ok('and isn’t looked up again',ev('SONGS.filter(s=>!s.ex&&!DB.edits[s.key]?.ex).length')==1)
  ev('edit(BYKEY.get("N/1.mp3").al.songs)'); ok('mixed album: none picked',pg.locator('[name=ex]:checked').count()==0); pg.click('#sheet form .main'); ok('left alone',X()['N/1.mp3']=='E' and X()['N/3.flac']=='C')
  ev('go("album",BYKEY.get("N/1.mp3").al.k)'); pg.locator('#view [data-act=menu]').first.click(); shot('lb-menu'); pg.get_by_text('Make a clean version').click(); shot('lb-clean'); t=pg.locator('#sheet').inner_text(); ok('says what happens','Rough Water (Clean' in t and 'Low Bridge' in t and 'Tall Grass' in t and 'Open Door' in t,t)
  pg.click('[data-act=clean-go]'); l=ev('DB.lists[route().arg]'); ok('clean playlist',l['name']=='Night Shift (Clean)' and l['items']==['C/1.mp3','N/3.flac'],l); shot('lb-list'); ok('original untouched',ev('BYKEY.get("N/1.mp3").al.songs.length')==5)
  ev('playSongs([BYKEY.get("N/1.mp3")],0,null,false)'); pg.wait_for_timeout(500); ok('on the player',pg.locator('#mini .ex').inner_text()=='E'); shot('lb-mini')
  pg.wait_for_timeout(900); ok('saved for other devices',any('"ex"' in f.read_text() for f in (M/'Crate').glob('*.json')))
  print('errors',errs); fails+=len(errs); b.close()
srv.terminate()
import shutil # Android's own reader, on the same files
if shutil.which('javac'):
  (T/'j').mkdir(); (T/'R.java').write_text('''package app.crate; public class R { public static void main(String[] a){ java.io.File at=new java.io.File("PLACE/adv.txt"); java.util.List<String> l=new java.util.ArrayList<String>(); for(String p:a) l.add("1 "+p); boolean again=at.exists();
 System.out.print(Advisory.of(at,a[0],1)+"|"); if(!again) Advisory.learn(at,l,l); for(String p:a) System.out.print(Advisory.of(at,p,1)); System.out.print("|"+Advisory.of(at,a[0],2)); } }'''.replace('PLACE',str(T)))
  subprocess.run(['javac','-nowarn','-d',str(T/'j'),str(PK.parent/'crate/src/app/crate/Advisory.java'),str(T/'R.java')],check=True,capture_output=True)
  (M/'junk.mp3').write_bytes(b'ID3\x04\x00\x00\x7f\x7f\x7f\x7fTXXX'); (M/'junk.m4a').write_bytes(b'\0\0\0\x10moov'*3); (M/'junk.flac').write_bytes(b'fLaC\x84\0\0\x20'+b'\xff'*32); (M/'empty.mp3').write_bytes(b'')
  J=lambda:subprocess.run(['java','-cp',str(T/'j'),'app.crate.R']+[str(M/k) for k in ('N/1.mp3','N/2.m4a','N/3.flac','N/4.mp3','N/5.m4a','m2.mp3','junk.mp3','junk.m4a','junk.flac','empty.mp3')],capture_output=True,text=True).stdout
  first,second=J(),J(); ok('the phone reads the same',first=='-1|1120020000|-1',first); ok('and remembers it, until the file changes',second=='1|1120020000|-1',second)
print('FAILED' if fails else 'ALL PASSED')
