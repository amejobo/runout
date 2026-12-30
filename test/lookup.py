"""Song-info lookup against stand-ins for Deezer and LRCLIB, through the real server and window."""
import io, json, os, re, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen
from PIL import Image
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); OUT='/tmp/dshots'; os.makedirs(OUT,exist_ok=True)
CAT=[]  # id,title,artist,album,dur,track,disc,year
def c(*a): CAT.append(dict(zip('title artist album dur track disc year'.split(),a),id=len(CAT)+1))
c('Tití Me Preguntó','Bad Bunny','Un Verano Sin Ti',7,3,1,2022); c('Tití Me Preguntó (Live)','Bad Bunny','En Vivo',7,9,1,2023); c('Moscow Mule','Bad Bunny','Un Verano Sin Ti',6,1,1,2022)
c('Blinding Lights','The Weeknd','After Hours',8,9,1,2020); c('Blinding Lights','The Weeknd','Greatest Hits 2020',8,4,1,2021); c('Blinding Lights (Remix)','The Weeknd','Remixes',8,1,1,2020); c('Save Your Tears','The Weeknd','After Hours',6,11,1,2020)
c('Paper Lantern (feat. June Okafor)','Odd Harbor','Slow Tide',6,2,1,2018); c('Completely Different','Somebody Else','Nope',6,1,1,2001)
c('COLMILLO','Tainy','COLMILLO',6,1,1,2023); c('SCI-FI','Tainy','SCI-FI',6,1,1,2023); c('LO SIENTO BB:/','Tainy','LO SIENTO BB:/',6,1,1,2021); c('COLMILLO','Tainy','DATA',6,5,1,2023); c('Colmillo','Other Guy','Colmillo cover band',6,1,1,2020)
down=[False]; asked=[]; GEN=[0]
fl=lambda s:re.sub(r'[^a-z0-9 ]','',s.lower().translate(str.maketrans('íóéáú','ioeau')))
def tr(x): return {'id':x['id'],'type':'track','title':x['title'],'duration':x['dur'],'artist':{'id':1,'name':x['artist']},'album':{'id':x['id'],'title':x['album'],'cover_xl':base+'/cover/%d.jpg'%(sum(map(ord,x['album'])))}}
class F(BaseHTTPRequestHandler):
  def log_message(*a): pass
  def do_GET(s):
    u=urlsplit(s.path); q={k:v[0] for k,v in parse_qs(u.query).items()}; asked.append(s.path); code=200; t='application/json'
    if down[0]: s.send_response(503); s.end_headers(); return
    m=re.match(r'/(track|album)/(\d+)',u.path)
    if u.path=='/search': ws=[w for w in fl(q['q']).split() if len(w)>2]; o={'data':[tr(x) for x in CAT if ws and sum(w in fl(x['title']+' '+x['artist']) for w in ws)>=max(1,len(ws)*.6)]}
    elif u.path=='/search/album' and 'slow tide' in q['q'].lower(): o={'data':[{'id':902,'title':'Slow Tide Deluxe'},{'id':901,'title':'Slow Tide'}]}
    elif u.path=='/search/album': o={'data':[dict(tr(x)['album'],type='album',artist={'name':x['artist']}) for x in {y['album']:y for y in CAT}.values() if all(w in fl(x['artist']+' '+x['album']) for w in fl(q['q']).split())]}
    elif u.path=='/search/artist': o={'data':[{'id':1,'name':'Tainy','nb_fan':5,'picture_xl':'https://cdn-images.dzcdn.net/images/artist//1000x1000.jpg'},{'id':2,'name':'Tainy','nb_fan':9000,'picture_xl':base+'/cover/61.jpg'},{'id':3,'name':'Tainy','nb_fan':10,'picture_xl':base+'/cover/62.jpg'},{'id':4,'name':'Tainyy','nb_fan':99999,'picture_xl':base+'/cover/63.jpg'},{'id':5,'name':'Somebody Else','nb_fan':9,'picture_xl':base+'/cover/64.jpg'}] if 'tainy' in q['q'].lower() else []}
    elif u.path=='/album/901': o={'title':'Slow Tide','tracks':{'data':[{'title':'One <i>','duration':200},{'title':'Two','duration':250},{'title':'Three','duration':160}]}}
    elif u.path=='/album/902': o={'title':'Slow Tide Deluxe','tracks':{'data':[{'title':'x','duration':900},{'title':'y','duration':900}]}}
    elif m: x=CAT[int(m[2])-1]; o={'track_position':x['track'],'disk_number':x['disc'],'release_date':'%d-01-02'%x['year']} if m[1]=='track' else dict({'artist':{'name':x['artist']},'release_date':'%d-01-02'%x['year']},**({'genres':{'data':[{'id':1,'name':'Rap/Hip Hop' if x['artist']=='Bad Bunny' else 'Pop'}]}} if GEN[0] else {}))
    elif u.path.startswith('/cover/'): n=int(u.path[7:-4]); b=io.BytesIO(); Image.new('RGB',(300,300),(n*7%200+30,n*13%200+30,n*29%200+30)).save(b,'JPEG'); o=None; t='image/jpeg'
    elif u.path=='/api/get':
      if fl(q['track_name']).startswith('titi') and abs(int(q['duration'])-7)<=2: o={'syncedLyrics':'\n'.join('[00:%02d.00]Invented line %d'%(i,i) for i in range(7)),'plainLyrics':'x','instrumental':False}
      else: code=404; o={'code':404}
    elif u.path=='/api/search': o=[{'trackName':'Blinding Lights','artistName':'The Weeknd','duration':300,'syncedLyrics':'[00:01.00]Wrong timing','plainLyrics':'Invented words\nfor testing'}] if 'linding' in q['track_name'] else []
    s.send_response(code); s.send_header('Content-Type',t); s.end_headers(); s.wfile.write(b.getvalue() if o is None else json.dumps(o).encode())
srv=ThreadingHTTPServer(('127.0.0.1',0),F); base='http://127.0.0.1:%d'%srv.server_port; threading.Thread(target=srv.serve_forever,daemon=True).start()
fails=0
def ok(n,v,info=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else info)
sys.path.insert(0,str(PK)); import lookup as L
for a,b in {'01 - Bad Bunny - Tití Me Preguntó (Official Video) [Cr8K88UcO5s]':'Bad Bunny - Tití Me Preguntó','Blinding Lights (Official Audio) | After Hours':'Blinding Lights','some_song_name':'some song name','Song (Live at Wembley) (HD)':'Song (Live at Wembley)','Song (feat. X) [Lyrics]':'Song (feat. X)','7 rings':'7 rings','99 Problems':'99 Problems','1999':'1999','Video Killed The Radio Star':'Video Killed The Radio Star','One Dance Official Music Video':'One Dance','24K Magic':'24K Magic','Song (Interlude)':'Song (Interlude)','Untitled (Goodnight Moon)':'Untitled (Goodnight Moon)','Song [Instrumental]':'Song [Instrumental]'}.items(): ok('tidy '+a,L.tidy(a)==b,L.tidy(a))
T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Crate Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-t'}))
def song(rel,secs,extra=(),**tags):
  p=M/rel; p.parent.mkdir(parents=True,exist_ok=True); cmd=['ffmpeg','-v','error','-y','-f','lavfi','-i',f'sine=duration={secs}',*extra]
  for k,v in tags.items(): cmd+=['-metadata',f'{k}={v}']
  subprocess.run(cmd+[str(p)],check=True)
song('Bad Bunny - Tití Me Preguntó (Official Video) [Cr8K88UcO5s].mp3',7); song('rip2.mp3',8,title='The Weeknd - Blinding Lights (Official Audio)',artist='TheWeekndVEVO'); song('rip3.mp3',30,title='Save Your Tears (Official Video)',artist='The Weeknd - Topic')
[song(f'Tainy/DATA/{i}.mp3',6,title=t,artist='Tainy',album='DATA',track=str(i)) for i,t in enumerate(('COLMILLO','SCI-FI','LO SIENTO BB:/'),1)]; song('live.mp3',7,title='Tití Me Preguntó (Live)',artist='Bad Bunny'); song('Odd Harbor/Slow Tide/2.mp3',6,title='Paper Lantern',artist='Odd Harbor',album='Slow Tide',track='2',date='2018'); song('mystery voice memo.mp3',6)
env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27201',CRATE_DEEZER=base,CRATE_LRCLIB=base,no_proxy='127.0.0.1',NO_PROXY='127.0.0.1')
lg=open(T/'log','w'); app=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=env,stderr=lg); U='http://127.0.0.1:27201/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_context(viewport={'width':1280,'height':860}).new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
  ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(350),pg.screenshot(path=f'{OUT}/{n}.png'))
  pg.goto(U); pg.wait_for_function('SONGS.length==9'); before={p:p.read_bytes() for p in M.rglob('*.mp3')}
  ok('nothing sent before asking',not asked); pg.click('[data-act=go][data-go=fix]'); shot('20-fix'); pg.click('[data-act=fix-go]'); pg.wait_for_function('FX.mode=="review"',timeout=40000); shot('21-review')
  R={r['key']:r for r in ev('FX.rs')}; g=lambda s:next(r for k,r in R.items() if s in k)
  a=g('[Cr8K'); ok('YouTube file name',a['sure'] and a['set'].get('album')=='Un Verano Sin Ti' and a['set'].get('track')==3 and a['set'].get('year')==2022 and 'cover' in a['set'],a)
  a=g('rip2'); ok('prefers the album over a hits compilation',a['sure'] and a['set'].get('album')=='After Hours' and a['set'].get('artist')=='The Weeknd' and a['set'].get('title')=='Blinding Lights',a)
  a=g('rip3'); ok('wrong length is left for checking',a['found'] and not a['sure'],a); a=g('live'); ok('live stays live',a['set'].get('album')=='En Vivo',a)
  a=g('Slow Tide'); ok('good tags left alone, missing cover found',list(a['set'])==['cover'],a); ok('unknown stays unknown',not g('mystery')['found'],g('mystery'))
  ok('lyrics kept words only when timing differs',ev('fetch("/api/lyrics?k=rip2.mp3").then(r=>r.json())')=={'synced':'','plain':'Invented words\nfor testing','instrumental':False})
  ok('nothing changed before approval',ev('Object.keys(DB.edits).length')==0 and not (M/'Crate/covers').exists())
  n=pg.locator('#fxapply').inner_text(); pg.locator('.fr',has_text='Blinding').locator('input').uncheck(); ok('unticking counts',pg.locator('#fxapply').inner_text()!=n)
  pg.locator('.fr',has_text='Blinding').locator('input').check(); pg.click('#fxapply'); pg.wait_for_timeout(700); shot('22-after')
  ok('applied',ev('ALBUMS.has("un verano sin ti|bad bunny")&&BYKEY.get("rip2.mp3").track==9&&BYKEY.get("rip3.mp3").title.includes("Official")'))
  cs=list((M/'Crate/covers').glob('c*.jpg')); ok('covers and lyrics in the shared folder',len(cs)>=3 and len(list((M/'Crate/lyrics').glob('*.json')))==3 and (M/'Crate/.nomedia').exists(),(cs,list((M/'Crate/lyrics').glob('*'))))
  ok('cover shows',ev('fetch("/art/"+BYKEY.get("rip2.mp3").cover).then(r=>r.status)')==200); ok('audio files untouched',all(p.read_bytes()==d for p,d in before.items()))
  ev('playSongs([SONGS.find(s=>s.key.includes("Cr8K"))],0,null,false)'); pg.wait_for_function('nowPos()>300'); pg.click('#mini [data-act=lyrics]'); pg.wait_for_timeout(1500); on=pg.locator('#lyr .on').inner_text(); shot('23-lyrics'); ok('lyrics follow on the computer',re.match('Invented line [1-4]',on),on)
  pg.click('#mini [data-act=lyrics]'); ev('playSongs([BYKEY.get("mystery voice memo.mp3")],0,null,false)'); pg.click('#mini [data-act=lyrics]'); pg.wait_for_selector('.nolyr'); pg.click('[data-act=get-lyrics]'); pg.wait_for_timeout(1500); ok('single lyrics search ends cleanly',pg.locator('.nolyr').count()==1)
  # genres alone
  GEN[0]=1; ev('go("fix"),0'); pg.click('[data-act=genre-go]'); pg.wait_for_function('FX.mode=="idle"',timeout=40000); r=ev('Object.fromEntries(SONGS.map(s=>[s.key,s.genres.join()]))'); ok('genres looked up by themselves',r['rip2.mp3']=='Pop' and next(v for k,v in r.items() if 'Cr8K' in k)=='Hip-Hop/Rap' and r['mystery voice memo.mp3']=='',r); pg.wait_for_timeout(500)
  ok('genres are saved to share',any('Hip-Hop/Rap' in p.read_text('utf-8') for p in (M/'Crate').glob('**/*.json')))
  # every album at once
  ev('go("fix"),0'); shot('27-start'); cov=ev('[...ALBUMS.values()].map(a=>a.cover)'); pg.click('[data-act=alt-go]'); pg.wait_for_function('FX.mode=="albums"',timeout=60000); shot('28-found'); N=ev('Object.values(DB.albums["data|dir:Tainy/DATA"]?.names||{})')
  ok('finds single covers across the library',{'COLMILLO','SCI-FI','LO SIENTO BB:/'}<=set(N) and 'Colmillo cover band' not in N,(N,ev('Object.keys(DB.albums)'))); ok('covers in use are left alone',ev('[...ALBUMS.values()].map(a=>a.cover)')==cov)
  pg.locator('.alt',has_text='DATA').locator('.cvt',has_text='SCI-FI').locator('button').click(); pg.wait_for_timeout(500); ok('one click switches',ev('ALBUMS.get("data|dir:Tainy/DATA").cover')!=ev('ALBUMS.get("data|dir:Tainy/DATA").auto')); ok('no sheet pops up',ev('$("#sheet").hidden')); n=ev('DB.albums["data|dir:Tainy/DATA"].covers.length')
  pg.click('[data-act=fix-done]'); pg.click('[data-act=alt-go]'); pg.wait_for_function('FX.mode=="albums"',timeout=60000); ok('searching again adds no doubles',ev('DB.albums["data|dir:Tainy/DATA"].covers.length')==n); pg.click('[data-act=fix-done]')
  ev('DB.albums={},build(),render(),0')
  # the covers of an album's singles
  ev('go("album",[...ALBUMS.values()].find(a=>a.name=="DATA").k)'); pg.locator('.hero [data-act=menu]').click(); pg.get_by_text('Choose cover').click(); pg.wait_for_timeout(400); pg.click('[data-act=cover-find]'); pg.wait_for_function('CV.online&&!CV.busy',timeout=20000); shot('25-covers'); lab=ev('CV.online.map(o=>o.label)')
  ok('finds single covers, not the one in use or another artist',{'COLMILLO','SCI-FI','LO SIENTO BB:/'}==set(lab) and 'Colmillo cover band' not in lab,lab)
  pg.locator('.cvt',has_text='SCI-FI').locator('button').first.click(); pg.wait_for_timeout(500); A='[...ALBUMS.values()].find(a=>a.name=="DATA")'; c1=ev(A+'.cover'); ok('picking one uses and keeps it',c1[0]=='c' and (M/f'Crate/covers/{c1}.jpg').exists())
  pg.locator('.cvt',has_text='COLMILLO').locator('button').first.click(); pg.wait_for_timeout(500); c2=ev(A+'.cover'); ok('saved covers are named',{'SCI-FI','COLMILLO'}<=set(pg.locator('.cvs').first.locator('small').all_inner_texts()),pg.locator('.cvs').first.inner_text()); ok('one disc stays one disc',ev(A+'.songs.every(s=>s.disc==1)')); ok('both stay to switch between',c2!=c1 and {c1,c2}<=set(ev('cvSaved()'))); shot('26-switch')
  pg.fill('.cvq input','lo siento'); pg.keyboard.press('Enter'); pg.wait_for_function('CV.online?.length==1&&!CV.busy',timeout=9000); ok('search by hand',True); pg.keyboard.press('Escape')
  ev(f'openCovers({{s:{A}.songs[1]}})'); pg.wait_for_timeout(300); pg.locator(f'.cvt [data-v={c1}]').first.click(); pg.wait_for_timeout(400); ok('one song can have its own cover',ev(f'coverOf({A}.songs[1])')==c1 and ev(f'coverOf({A}.songs[0])')==c2)
  Image.new('RGB',(500,500),(1,2,200)).save(T/'mine.png'); pg.set_input_files('#cvfile',str(T/'mine.png')); pg.wait_for_timeout(700); c3=ev(f'coverOf({A}.songs[1])'); ok('own picture saved on the computer',c3 not in (c1,c2) and (M/f'Crate/covers/{c3}.jpg').exists()); pg.keyboard.press('Escape')
  pg.wait_for_timeout(600); pg.reload(); pg.wait_for_function('SONGS.length==9'); ok('choices survive a restart',ev(A+'.cover')==c2 and ev(f'coverOf({A}.songs[1])')==c3)
  # artist photos
  ev('go("artist","tainy")'); auto=ev('ARTISTS.get("tainy").cover'); pg.click('.hero [data-act=photos]'); pg.click('[data-act=photo-find]'); pg.wait_for_function('PH.online?.length',timeout=9000); P=ev('PH.online'); ok('photos: best known first, no blanks, no strangers',[(x['label'],x['same']) for x in P]==[('Tainy',True),('Tainy',True),('Tainyy',False)],P); shot('25-photos')
  pg.locator('#sheet [data-act=photo]').nth(1).click(); pg.wait_for_timeout(500); ok('photo in use and synced',ev('ARTISTS.get("tainy").cover')==P[0]['c'] and (M/f"Crate/covers/{P[0]['c']}.jpg").exists() and ev('ALBUMS.values().next().value.cover')!=P[0]['c']); pg.set_input_files('#phfile',str(T/'mine.png')); pg.wait_for_function('shot("tainy").saved.length==2',timeout=5000); ok('own picture as photo',ev('ARTISTS.get("tainy").cover')==ev('shot("tainy").saved[1]')); shot('26-artist-sheet'); pg.keyboard.press('Escape'); shot('27-artist')
  ev('openPhotos(ARTISTS.get("tainy"))'); pg.locator('#sheet [data-act=photo][data-v=""]').click(); ok('back to the album cover',ev('ARTISTS.get("tainy").cover')==auto); pg.keyboard.press('Escape'); ev('DB.artists={},build(),relink(),local.set("tab","artists"),go("library"),render()'); pg.click('[data-act=photos-all]'); pg.wait_for_function('!PHR',timeout=30000); ok('photos for everyone, exact names only',ev('Object.keys(DB.artists).join()')=='tainy' and ev('ARTISTS.get("tainy").cover')==P[0]['c'],ev('DB.artists')); shot('28-artists')
  # track lists for long files
  tl=ev("""fetch('/api/tracklist',{method:'POST',headers:{'X-Crate':'1'},body:JSON.stringify({artist:'Odd Harbor',album:'',title:'Slow Tide (Full Album)',dur:612000})}).then(r=>r.json())"""); ok('track list of the edition that fits',tl==[[0,'One <i>'],[200000,'Two'],[450000,'Three']],tl); ok('nothing when no length fits',ev("""fetch('/api/tracklist',{method:'POST',headers:{'X-Crate':'1'},body:JSON.stringify({artist:'Odd Harbor',album:'',title:'Slow Tide',dur:1200000})}).then(r=>r.json())""")==[])
  down[0]=True; ok('photos offline',ev('askPhotos("Tainy")') is None); ev('findInfo(SONGS)'); pg.wait_for_function('FX.mode=="review"',timeout=60000); shot('24-offline'); ok('offline is explained',ev('FX.error')=='offline' and 'internet' in pg.locator('.fix').inner_text()); print('errors',errs); b.close()
app.terminate(); print(open(T/'log').read()[-500:])
# updating replaces a running older version
import shutil; O=T/'old'; shutil.copytree(PK,O); s=(O/'runout.py').read_text(); (O/'runout.py').write_text(s.replace('VERSION = "3.0.1"','VERSION = "1.1"').replace('/api/quit','/api/nope'))
old=subprocess.Popen([PY,str(O/'runout.py'),'serve'],env=env,stderr=lg); time.sleep(1.5); (T/'bin').mkdir(); (T/'bin/google-chrome').write_text('#!/bin/sh\n'); (T/'bin/google-chrome').chmod(0o755)
if not shutil.which('lsof'): (T/'bin/lsof').write_text('#!/bin/sh\necho %d\n'%old.pid); (T/'bin/lsof').chmod(0o755)
threading.Thread(target=old.wait,daemon=True).start(); r=subprocess.run([PY,str(PK/'runout.py'),'open'],env=dict(env,PATH=str(T/'bin')+':'+env['PATH']),capture_output=True,text=True); v=json.loads(urlopen(U+'api/hello').read())['crate']; ok('update replaces the running version',v=='3.0.1',(v,r.stderr))
from urllib.request import Request; urlopen(Request(U+'api/quit',data=b'',headers={'X-Crate':'1'}))
print('FAILED' if fails else 'ALL PASSED')
