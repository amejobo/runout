"""Smart playlists, song radio, looping and the reading settings, on the computer's own player."""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); T=Path(tempfile.mkdtemp()); M=T/'m'; D=T/'d'; D.mkdir(); M.mkdir(); (D/'config.json').write_text(json.dumps({'folder':str(M),'device':'t'})); port=27355
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
n=0
def song(t,a,al,g,y,d=40):
  global n; n+=1; p=M/al; p.mkdir(exist_ok=True); subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',f'sine={200+n*12}:d={d}']+sum((['-metadata',f'{k}={v}'] for k,v in dict(title=t,artist=a,album=al,genre=g,date=y,track=n).items()),[])+['-b:a','48k',str(p/f'{n}.mp3')],check=True)
for i in range(8): song(f'Dream {i}',f'Haze {i%4}',f'Fog {i%4}','Dream Pop',2018+i%3,70)
for i in range(8): song(f'Trap {i}',f'Boss {i%4}',f'Block {i%4}','Trap Latino',2023,70)
for i in range(6): song(f'Swing {i}',f'Trio {i%3}',f'Club {i%3}','Jazz',1961,70)
(M/'Fog 0/1.lrc').write_text('[00:02.00]A first made-up line\n[00:06.00]A second one\n[00:09.00]And a third\n')
log=open(T/'log','w'); srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=dict(os.environ,CRATE_DATA=str(D),CRATE_PORT=str(port)),stderr=log); time.sleep(2)
import atexit; atexit.register(srv.terminate)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':1280,'height':900}); er=[]; pg.on('pageerror',lambda e:er.append(str(e))); ev=pg.evaluate
  def load(): pg.goto(f'http://127.0.0.1:{port}/'); pg.wait_for_function('typeof SONGS!="undefined"&&booted&&SONGS.length==22',timeout=45000)
  try: load()
  except Exception: print('BOOT',er,ev('typeof SONGS!="undefined"&&[SONGS.length,typeof booted]')); srv.terminate(); sys.exit(1)
  pg.wait_for_timeout(300)
  # smart playlists
  ev("local.set('tab','playlists'),go('library')"); pg.click('#view [data-act=new-smart]'); pg.wait_for_selector('.sm'); pg.fill('.sm [name=name]','Hazy'); pg.select_option('[data-sm=f]','genre'); pg.select_option('.smr [data-sm=v]','dreampop'); ok('counts as you go','8 songs' in pg.inner_text('#smn'),pg.inner_text('#smn'))
  pg.click('[data-act=sm-add]'); pg.locator('[data-sm=f]').nth(1).select_option('year'); pg.locator('.smr').nth(1).locator('input').fill('2019'); pg.wait_for_timeout(100); t=pg.inner_text('#smn'); ok('two rules together','5 songs' in t,t); pg.select_option('[data-sm=any]','1'); t=pg.inner_text('#smn'); ok('or any of them','16 songs' in t,t); pg.select_option('[data-sm=any]',''); pg.screenshot(path='/tmp/pl-smart.png'); pg.click('.sm .btn.main'); pg.wait_for_timeout(300)
  id_=ev('route().arg'); ok('opens as a playlist',ev("$('#view h1').textContent")=='Hazy' and pg.locator('#view .rows .row').count()==5 and 'Smart playlist' in pg.inner_text('.hero'),pg.inner_text('.hero')); ok('can’t be reordered or added to by hand',pg.locator('#view .grip').count()==0); ev("songMenu(ROWS.list.songs[0],'list',0)"); ok('no “Remove from this playlist”','Remove from this' not in pg.inner_text('#sheet')); ev("closeSheet(),pickList([SONGS[0]])"); ok('not offered when adding songs','Hazy' not in pg.inner_text('#sheet')); ev('closeSheet()')
  ev(f"refMenu('list:{id_}')"); pg.click('text=Edit rules'); pg.wait_for_selector('.sm'); pg.locator('.smr').nth(1).locator('[data-act=sm-drop]').click(); pg.select_option('[data-sm=max]','10'); pg.click('.sm .btn.main'); pg.wait_for_timeout(200); ok('rules can change',pg.locator('#view .rows .row').count()==8)
  ev("(()=>{const l=newList('Likes');DB.lists[l].smart={r:[['liked','yes']],by:'added'};window.LK=l;go('list',l)})()"); ok('empty for now',pg.locator('#view .rows .row').count()==0); ev("like(SONGS[0]);like(SONGS[3])"); ok('fills itself',pg.locator('#view .rows .row').count()==2)
  R=lambda r,**k:ev("q=>SMART.pick(q).length",dict(r=r,**k)); ev("(()=>{const m=DB.plays[ME]||={};m[SONGS[1].key]=[7,Date.now()-864e5];m[SONGS[2].key]=[2,Date.now()-864e5*100];save()})()")
  got=[R([['plays','more',5]]),R([['plays','less',0]]),R([['played','in',30]]),R([['played','not',30]]),R([['artist','is','haze 1']]),R([['year','to',1970]]),R([['len','more',1]]),R([['added','in',2]]),R([['label','is','N']]),R([['title','is','']]),R([['plays','less',0]],max=5)]; ok('every kind of rule',got==[1,20,1,21,2,6,22,22,22,22,5],got)
  a=ev("SMART.pick({r:[],by:'random'}).map(s=>s.key).join()"); ok('shuffled the same all day',a==ev("SMART.pick({r:[],by:'random'}).map(s=>s.key).join()") and a!=ev("SMART.pick({r:[]}).map(s=>s.key).join()"))
  load(); ok('kept',ev(f"!!DB.lists['{id_}'].smart&&listSongs(DB.lists['{id_}']).length==8"))
  # radio
  ev("RADIO.start([SONGS.find(s=>s.title=='Dream 0')],'Dream 0')"); pg.wait_for_function('P.playing'); q=ev('P.q.map(s=>[s.title,s.artist])'); ok('radio starts with the song',q[0][0]=='Dream 0' and len(q)>15,q); near=sum(x[0].startswith('Dream') for x in q[1:7]); ok('what goes with it comes first',near>=4,q[:8]); ok('nobody twice in a row',sum(q[i][1]==q[i+1][1] for i in range(12))<=1,q); ok('says so',ev('P.from.name')=='Dream 0 radio'); ok('nothing repeats',len({x[0] for x in q})==len(q))
  pg.wait_for_timeout(300); ev('openQueue()'); pg.click('[data-act=queue-save]'); pg.click('#sheet form .btn.main'); pg.wait_for_timeout(200); ok('can be kept as a playlist',ev("route().go")=='list' and pg.locator('#view .rows .row').count()==len(q))
  # looping
  ev("playSongs([SONGS.find(s=>s.title=='Dream 0'),SONGS.find(s=>s.title=='Dream 1')],0,null,false)"); pg.wait_for_function('P.playing&&nowPos()>200'); sid=ev('cur().id')
  ev("LOOP.set({id:cur().id,a:3000,b:4200})"); P=[]; t0=time.time()
  while time.time()-t0<5: P.append(ev('nowPos()')); time.sleep(.05)
  back=sum(P[i]<P[i-1]-600 for i in range(1,len(P))); ok('goes round and round',back>=3 and max(P[8:])<4500 and min(P[8:])>2700,(back,max(P[8:]),min(P[8:]))); ok('and shows it',pg.locator('.lchip').count()==1 and '0:03' in pg.inner_text('.lchip')); pg.screenshot(path='/tmp/pl-loop0.png')
  ev('ACT.toggle()'); pg.wait_for_timeout(200); ev('ACT.toggle()'); pg.wait_for_timeout(2500); ok('survives a pause',2700<ev('nowPos()')<4500 and ev('!!LOOP.on')); dur=ev('P.dur'); ev(f"LOOP.set({{id:cur().id,a:{dur-1500},b:{dur}}})"); pg.wait_for_timeout(4200); ok('to the very end of a song too',ev('cur().id')==sid and ev('nowPos()')>dur-1800,[ev('cur().id'),ev('nowPos()')])
  ev('send("next")'); pg.wait_for_timeout(500); ok('ends with the song',ev('LOOP.on')==None and ev('cur().title')=='Dream 1' and pg.locator('.lchip').count()==0); pg.wait_for_timeout(4500); ok('the next plays on',ev('nowPos()')>4300)
  ev("go('lyrics'),playSongs([SONGS.find(s=>s.title=='Dream 0')],0,null,false,6500)"); pg.wait_for_function('LY.lines?.length==3'); pg.wait_for_function('nowPos()>6600'); ev('LOOP.open()'); pg.click('[data-act=loop-line]'); pg.screenshot(path='/tmp/pl-loop.png'); pg.click('[data-act=loop-go]'); L=ev('LOOP.on'); ok('one line of the lyrics',5800<=L['a']<=6000 and L['b']==9000,L); ev("LOOP.open()"); a0=L['a']; pg.locator('[data-act=loop-nudge][data-k=a]').first.click(); ok('nudged while it plays',ev('LOOP.on.a')==a0-500); pg.click('[data-act=loop-off]'); ok('and off',ev('LOOP.on')==None)
  # reading
  ev('ACT.reading()'); pg.click('[data-act=read-size][data-v="1.3"]'); f=ev("parseFloat(getComputedStyle($('.op')||document.body).fontSize)"); ok('larger text',f>18,f); pg.click('[data-act=read-font][data-v=dys]'); ok('letters for dyslexia',ev("getComputedStyle(document.body).fontFamily").startswith('Dyslexic')); pg.check('[data-read=hc]'); ok('high contrast',ev("THEME.apart(getComputedStyle(document.documentElement).getPropertyValue('--mute').trim(),getComputedStyle(document.documentElement).getPropertyValue('--card').trim())")>=7.4); pg.add_init_script("addEventListener('DOMContentLoaded',()=>window.E0=getComputedStyle(document.body).fontFamily)"); load(); ok('from the first moment next time',ev('E0').startswith('Dyslexic')); ev("ACT.reading()"); pg.uncheck('[data-read=hc]'); pg.click('[data-act=read-size][data-v="1"]'); pg.click('[data-act=read-font][data-v=""]'); ok('and back',ev("getComputedStyle(document.body).backgroundColor")=='rgb(18, 38, 43)' and ev("getComputedStyle(document.body).fontFamily").startswith('Text'))
  print('errors',er); fails+=len(er); b.close()
srv.terminate(); print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
