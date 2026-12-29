"""Shelf looks, choosing a transition, long files, liner notes, records with sides, lyric cards, the year, duplicates and swapping playlists."""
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
song('dl/Song 1-1 (Official Video).mp3','Song 1-1 (Official Video)','Artist 1',secs=7,br='64k'); song('dl/live.mp3','Song 1-1 (Live)','Artist 1'); song('dl/longer.mp3','Song 2-2','Artist 2',secs=20); song('Lossless/x.flac','Song 3-1','Artist 3','Album 3 Deluxe',1); song('whole/full.mp3','Whole album in one file','Artist 1',secs=700,br='32k')
L=M/'Crate/lyrics'; L.mkdir(parents=True); (L/(hashlib.sha1('A1/Album 1/2.mp3'.encode()).hexdigest()[:16]+'.json')).write_text(json.dumps({'synced':'\n'.join(f'[00:0{i}.50]{x}' for i,x in enumerate(['An invented line about the harbor','and a longer invented line that has to wrap somewhere in the middle','short one','the fourth made-up line','the fifth'])),'plain':''}))
hd=M/'Crate/history'; hd.mkdir(); now=datetime.now(); rows=[]
for i in range(400): a=int(abs(random.gauss(0,3.2)))%10; rows.append((now-timedelta(days=random.randint(0,min(now.timetuple().tm_yday-1,200)),hours=random.choice([0,1,2,3,3,4,14]),minutes=random.randint(0,50)),f'A{a}/Album {a}/{random.randint(1,4)}.mp3'))
(hd/'mac-t-2026-01.tsv').write_text(''.join(f'{int(t.timestamp()*1000)}\t{k}\n' for t,k in rows[:250])); (hd/'pixel-1-2026-02.tsv').write_text(''.join(f'{int(t.timestamp()*1000)}\t{k}\n' for t,k in rows[250:])+'garbage line\n')
srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27208',CRATE_QUIET='1',no_proxy='127.0.0.1'),stderr=open(T/'log','w')); U='http://127.0.0.1:27208/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':1280,'height':860}); pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(450),pg.screenshot(path=f'{OUT}/{n}.png'))
  N=6+9*4+5; pg.goto(U); pg.wait_for_function(f'SONGS.length=={N}',timeout=30000); K=lambda t:f'SONGS.find(s=>s.title=={json.dumps(t)})'
  for k in ('vinyl','cd'): ev(f'LOOK.lib="{k}",local.set("tab","albums"),go("library")'); shot('p2-'+k); ok(k+' stands on a shelf',pg.locator(f'#view .shelf .sp-{k}').count()==ev('shownAlbums().length') and pg.locator('#view .grid').count()==0)
  ev('LOOK.lib="books"')
  # choosing
  pg.click('#tabs [data-go=home]'); pg.click('[data-act=settings]'); pg.locator('#sheet').get_by_text('Crossfade',exact=True).click(); ok('crossfade is its own choice',ev('SND.mode')=='fade' and pg.locator('#fade').is_visible()); ev('(e=>{e.value=8;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))})(document.querySelector("#fade"))')
  pg.locator('#sheet').get_by_text('Automix',exact=True).click(); ok('automix is another',ev('SND.auto') and not pg.locator('#fade').count()); ok('the long file is left out','1 song' in pg.locator('#longn').inner_text(),pg.locator('#longn').inner_text()); shot('p2-settings'); pg.wait_for_function(f'tr(autoNote()).includes("All {N-1} songs learned")',timeout=90000); ok('the count reaches the end',True)
  pg.locator('#sheet').get_by_text('Crossfade',exact=True).click(); ok('crossfade length remembered',ev('SND.fade')==8000); ev('setSound({long:12})'); ok('the limit can be raised',ev(f'!tooLong({K("Whole album in one file")})')); ev('setSound({long:10,mode:"fade",fade:3000})'); pg.keyboard.press('Escape')
  ev(f'playSongs([{K("Whole album in one file")},{K("Song 2-1")}],0,null,false)'); pg.wait_for_timeout(500); ev('Native.player("seek","697500")'); pg.wait_for_timeout(1500); ok('long files are not mixed',ev('cur().title')=='Whole album in one file'); pg.wait_for_function('cur().title=="Song 2-1"',timeout=5000); ev('ACT.toggle(),setSound({mode:"off"})')
  # notes
  ev('go("album",[...ALBUMS.values()].find(a=>a.name=="Album 1").k)'); pg.click('.hero [data-act=menu]'); pg.get_by_text('Write liner notes').click(); pg.fill('#sheet textarea','Found this in a bin in <St. Paul>.\nPlayed it all winter.'); pg.click('#sheet form .btn'); shot('p2-note'); ok('note on the album page','<St. Paul>' in pg.locator('.note').inner_text())
  A1='[...ALBUMS.values()].find(a=>a.name=="Album 1")'; ev(f'edit({A1}.songs)'); pg.fill('[name=album]','Album One'); pg.fill('[name=aa]','Artist 1'); pg.get_by_role('button',name='Save').click(); pg.wait_for_timeout(100); ok('notes follow a rename',pg.locator('.note').count()==1); ev(f'editing=BYKEY.get("A1/Album 1/1.mp3").al.songs,ACT.unedit()')
  ev(f'editNote("s:A2/Album 2/1.mp3")'); pg.fill('#sheet textarea','for the drive'); pg.click('#sheet form .btn'); ev('go("notes")'); ok('all notes in one place',pg.locator('.nrow').count()==2)
  # record
  ev(f'openRecord([...ALBUMS.values()].find(a=>a.name=="Album 0"))'); pg.wait_for_timeout(1500); shot('p2-record'); ok('sides split evenly',ev('RC.sides.map(s=>s.length).join()')=='3,3'); arm=lambda:ev('new DOMMatrix(getComputedStyle(document.querySelector("#rec .arm g")).transform).b'); a0=arm(); pg.wait_for_timeout(3500); ok('the arm moves in',arm()>a0+.02); pg.wait_for_function('RC.over',timeout=15000); pg.wait_for_timeout(900); shot('p2-flip'); ok('side A stops at its end',ev('!P.playing') and 'Flip to Side B' in pg.locator('.rin').inner_text()); pg.click('[data-act=rec-flip]'); pg.wait_for_timeout(900); ok('side B plays',ev('cur().title')=='Song 0-4' and ev('P.playing') and pg.locator('.rin h1').inner_text()=='Side B')
  pg.click('[data-act=rec-flip]'); pg.wait_for_timeout(700); pg.check('#autoflip'); ok('flip by itself queues the rest',ev('P.q.length')==6); ev('send("jump",3)'); pg.wait_for_timeout(900); ok('and turns over on its own',pg.locator('.rin h1').inner_text()=='Side B'); pg.keyboard.press('Escape'); ev('app.back()') if not ev('$("#rec").hidden') else 0; ok('closes',ev('$("#rec").hidden'))
  # cards
  ev('playSongs([BYKEY.get("A1/Album 1/2.mp3")],0,null,false),go("lyrics")'); pg.wait_for_function('LY.lines?.length==5&&LY.at>=1',timeout=6000); ev('ACT.toggle()'); pg.click('.lyart [data-act=card]'); pg.wait_for_timeout(300); ev('(CD.a=CD.b=1,drawCardSheet())'); pg.locator('.cln button').nth(0).click(); pg.locator('.cln button').nth(2).click(); ok('lines in a row',ev('[CD.a,CD.b].join()')=='0,2')
  for s in ('Color','Cover','Paper'): pg.locator('#sheet .pill',has_text=s).click(); pg.wait_for_timeout(500); shot('p2-card-'+s)
  pg.click('[data-act=card-save]'); pg.wait_for_timeout(900); f=list((H/'Pictures/Runout').glob('*.png')); ok('card saved as a picture',len(f)==1 and Image.open(f[0]).size==(1080,1350),f); pg.keyboard.press('Escape')
  # recap
  ev('go("recap")'); pg.wait_for_selector('.big1'); shot('p2-recap'); r=ev('(r=>[r.n,r.ms,r.albums.length,r.songs[0][1],r.hours.reduce((a,b)=>a+b)])(recap("all"))'); ok('counts every device, skips junk',r[0]>=400 and r[0]<=406 and r[4]==r[0],r); ev('$("#view").scrollTop=520'); shot('p2-recap2'); pg.click('[data-act=recap-card]'); pg.wait_for_timeout(1200); g=[x for x in (H/'Pictures/Runout').glob('My*.png')]; ok('year saved as a picture',len(g)==1); g and __import__('shutil').copy(g[0],OUT+'/p2-recapcard.png'); pg.click('[data-act=recap-list]'); ok('top songs playlist',ev('target("list:"+route().arg).songs.length')>=20)
  # duplicates
  ev('DB.likes["dl/Song 1-1 (Official Video).mp3"]={on:1,u:1},go("dupes")'); shot('p2-dupes'); d=ev('DP.map(d=>d.L.map(s=>s.key))'); ok('finds real duplicates only',sorted(map(tuple,d))==[('A1/Album 1/1.mp3','dl/Song 1-1 (Official Video).mp3'),('Lossless/x.flac','A3/Album 3/1.mp3')],d); i=ev('DB.lists[newList("L")].items.push("dl/Song 1-1 (Official Video).mp3"),lists().find(l=>l.name=="L").id'); pg.click('[data-act=dupe-all]'); ok('others hidden, like and playlist moved',ev('isHidden("dl/Song 1-1 (Official Video).mp3")&&liked("A1/Album 1/1.mp3")') and ev(f'DB.lists["{i}"].items.join()')=='A1/Album 1/1.mp3'); ok('list is clear',ev('duplicates().length')==0)
  # swapping
  ev('hide(hiddenSongs(),false)'); code=ev('packList("Winter <mix>",[BYKEY.get("A2/Album 2/2.mp3"),BYKEY.get("A4/Album 4/1.mp3"),{title:"Not here yet",artist:"Someone",album:"X",dur:9000}])'); ev('go("library"),local.set("tab","playlists"),render()'); pg.click("[data-act=take]"); pg.fill('#sheet textarea','hello this is not one'); pg.click('#sheet form .btn'); pg.wait_for_timeout(200); ok('nonsense is refused',ev('!$("#sheet").hidden')); pg.fill('#sheet textarea','hey check this out\n'+code[:40]+'\n'+code[40:]+'\n'); pg.click('#sheet form .btn'); pg.wait_for_timeout(500); shot('p2-friend')
  ok('playlist arrives',ev('DB.lists[route().arg].name')=='Winter <mix>' and ev('DB.lists[route().arg].items.join()')=='A2/Album 2/2.mp3,A4/Album 4/1.mp3'); ok('missing songs are listed',pg.locator('.want').count()==1); song('new/n.mp3','Not Here Yet (Official Audio)','Someone',secs=9); pg.wait_for_function('DB.lists[route().arg].items.length==3',timeout=15000); ok('a missing song joins when it arrives',ev('!DB.lists[route().arg].want.length')); ev('sendList(target("list:"+route().arg))'); pg.wait_for_selector('#ptxt'); shot('p2-send'); t=pg.input_value('#ptxt'); ok('message is short and readable',len(t)<700 and 'Song 2-2 by Artist 2' in t,len(t)); ok('round trip',ev(f'unpackList({json.dumps(t)}).then(o=>o.songs.length+o.name)')=='3Winter <mix>')
  print('errors',errs); b.close()
srv.terminate(); print('FAILED' if fails else 'ALL PASSED')
