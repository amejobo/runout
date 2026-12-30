"""Drives the interface in a phone-sized browser with a stand-in for the phone side."""
import json, os, random, threading, http.server, sys, io
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
A=os.path.join(os.path.dirname(__file__),'..','assets'); OUT=os.environ.get('OUT','/tmp/shots'); os.makedirs(OUT,exist_ok=True)
random.seed(4)
W1="Copper Glass Northern Paper Violet Hollow Electric Salt Lunar Velvet Static Golden Harbor Winter Neon Cedar".split()
W2="Rooms Weather Letters Machine Garden Avenue Season Signal Theory Coastline Mirrors Parade Motel Atlas".split()
ART=["The Lamplighters","Marisol Vega","Níquel","Odd Harbor","June Okafor","DJ Páramo","Tall Grass Radio","Saint Cloud","Ravi & the Tides","The Understudies"]
songs=[];sid=100;album=0
for a in ART:
  for n in range(random.randint(1,4)):
    al=random.choice(W1)+' '+random.choice(W2); album+=1; yr=random.randint(1974,2026); add=1.7e9+random.randint(0,60000000)
    for t in range(random.choice([5,8,10,11,14,22])):
      sid+=1; ar=a+(f' (feat. {random.choice(ART)})' if random.random()<.1 else '')
      songs.append([sid,f"{a}/{al}/{t+1:02d}.mp3",random.choice(W1)+' '+random.choice(W2),ar,al,a if album%3 else '',1001+t if album==2 and t<4 else (2001+t if album==2 else t+1),random.randint(110,420)*1000,yr,int(add),1700000000+album])
songs.append([9001,"../Download/Los Rios - Tarde (live).mp3","Los Rios - Tarde (live)","","Download","",0,200000,0,1750000000,1])
songs.append([9002,"<img src=x onerror=window.pwn=1>/a.mp3","<img src=x onerror=window.pwn=1>","A\"'<b>","Q\"<i>'x","",1,200000,0,1750000001,2])
hasart={}
for s in songs: hasart[s[10]]=(s[10]%3!=0) and s[0]<9000
def art(name):
  if name[0]=='c': b=io.BytesIO(); Image.new('RGB',(400,200),(9,200,90)).save(b,'JPEG'); return b.getvalue()
  i,m=map(int,name.split('-'))
  if not hasart.get(m): return None
  r=random.Random(m); im=Image.new('RGB',(400,400),tuple(r.randint(20,235) for _ in range(3))); d=ImageDraw.Draw(im)
  for _ in range(4):
    x,y,q=r.randint(-50,350),r.randint(-50,350),r.randint(60,240); c=tuple(r.randint(10,245) for _ in range(3))
    (d.ellipse if r.random()<.5 else d.rectangle)((x,y,x+q,y+q),fill=c)
  b=io.BytesIO(); im.save(b,'JPEG'); return b.getvalue()
ST={'data':[], 'songs':songs, 'denied':False}
class H(http.server.BaseHTTPRequestHandler):
  def log_message(*a): pass
  def do_GET(s):
    p=s.path; code=200; t='application/json'
    if p.startswith('/only/'): ST['only']=p[-1]=='1'; b=b''
    elif p.startswith('/api/shared/'): b=json.dumps(ST.get(p[12:],[])).encode()
    elif p.startswith('/api/lyrics'): b=json.dumps({'synced':'\n'.join('[00:%02d.00] Made-up line number %d'%(i*3,i) for i in range(18))}).encode()
    elif p.startswith('/art/'):
      b=art(p[5:]); t='image/jpeg'
      if b is None: code,b=404,b''
    elif p=='/api/library': b=json.dumps({'denied':True} if ST['denied'] else {'only':bool(ST.get('only')),'songs':[x for x in ST['songs'] if not ST.get('only') or x[1].startswith('Marisol')]}).encode()
    elif p=='/api/data': b=json.dumps(ST['data']).encode()
    elif p=='/api/player': b=b'{"q":[],"i":-1}'
    else:
      f=os.path.join(A,p.strip('/') or 'index.html')
      if not os.path.exists(f): code,b=404,b''
      else: b=open(f,'rb').read(); t={'html':'text/html','css':'text/css','js':'text/javascript','woff2':'font/woff2'}.get(f.split('.')[-1],'')
    s.send_response(code); s.send_header('Content-Type',t); s.end_headers(); s.wfile.write(b)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
MOCK="""window.LOG=[];window.E={q:[],i:-1,playing:false,pos:0,repeat:0,sleep:0};
const S=()=>setTimeout(()=>app.state({...E,dur:E.q[E.i]?.d||0}),15);
window.OWN={};window.Native={widget:j=>{window.WG=j},takeIncoming:()=>{const t=window.IN||'';window.IN='';return t},own:(n,t,m)=>{OWN[n]=(m?(OWN[n]||''):'')+t},device:()=>'test-1',addCover:b=>(window.UP=b,'c0123456789abcdef'),takePlays:()=>{const p=window.PL||'[]';window.PL='[]';return p},save:j=>{window.SAVED=j;setTimeout(()=>app.saved(true))},rescan:()=>setTimeout(()=>app.rescanned(),20),askPermission(){LOG.push('perm')},openSettings(){},only(b){fetch('/only/'+(b?1:0)).then(()=>app.switched(true))},
player(c,a){LOG.push(c);if(c=='play'||c=='queue'){const o=JSON.parse(a);E.q=o.q;E.i=o.i;if(c=='play'){E.playing=true;E.pos=o.at||0}}
else if(c=='toggle')E.playing=!E.playing;else if(c=='next'){if(E.i+1<E.q.length)E.i++;E.pos=0}else if(c=='prev'){E.i=Math.max(0,E.i-1);E.pos=0}else if(c=='jump'){E.i=+a;E.pos=0;E.playing=true}else if(c=='seek')E.pos=+a;else if(c=='repeat')E.repeat=+a;S()}};"""
with sync_playwright() as pw:
  b=pw.chromium.launch(); 
  cx=b.new_context(viewport={'width':412,'height':860},device_scale_factor=1.5,has_touch=True,is_mobile=True); cx.add_init_script(MOCK)
  pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:m.type=='error' and '404' not in m.text and errs.append(m.text))
  U=f'http://127.0.0.1:{srv.server_port}/'
  shot=lambda n:(pg.wait_for_timeout(450),pg.screenshot(path=f'{OUT}/{n}.png'))
  ok=lambda n,c,i='':print(('ok   ' if c else 'FAIL ')+n,'' if c else i)
  T=lambda s:pg.locator(s).first.click()
  ev=pg.evaluate
  ST['denied']=True; pg.goto(U); shot('00-welcome'); T('[data-act=allow]'); ok('asks permission',ev('LOG.includes("perm")'))
  ST['denied']=False; ev('app.permission()'); pg.wait_for_timeout(1500); shot('01-first')
  ok('no html injection',ev('!window.pwn')); ok('untagged file parsed',ev('BYID.get(9001).artist+"|"+BYID.get(9001).title+"|"+BYID.get(9001).album')=='Los Rios|Tarde (live)|')
  ok('album count',ev('ALBUMS.size')==album+1)
  T('#tabs [data-go=library]'); pg.wait_for_timeout(700); shot('02-spines')
  T('[data-act=look-lib]'); pg.locator('#sheet').get_by_text('Covers').click(); shot('03-grid'); pg.locator('.grid .al').nth(1).click(); shot('04-album')
  T('#view .go'); pg.wait_for_timeout(100); ok('plays album in order',ev('E.i==0&&E.q.length==BYID.get(E.q[0].i).al.songs.length&&E.playing'))
  T('#mini .tx'); shot('05-now')
  T('#now [data-act=lyrics]'); pg.wait_for_timeout(150); ev('E.pos=13000,app.state({...E,dur:192000})'); shot('20-lyrics'); ok('lyrics follow the song',ev('document.querySelector("#lyr .on").textContent')=='Made-up line number 4'); T('#lyr button:nth-child(8)'); pg.wait_for_timeout(60); ok('tap a line to jump',ev('E.pos')==21000); T('#now [data-act=lyrics]'); ok('cover comes back',ev('!!document.querySelector("#now .big .ob")')); ev('E.pos=0,app.state({...E,dur:192000})')
  T('#now [data-act=like]'); T('#now [data-act=shuffle-mode]'); pg.wait_for_timeout(80)
  ok('shuffle keeps current',ev('cur().track==1&&P.i==0&&E.q[0].i==cur().id&&E.q.length==P.base.length')); T('#now [data-act=next]'); pg.wait_for_timeout(80); a=ev('cur().id'); T('#now [data-act=shuffle-mode]'); pg.wait_for_timeout(60)
  ok('unshuffle finds song',ev('cur().id')==a and ev('P.q.every((s,i)=>s==s.al.songs[i])&&E.i==P.i'))
  ev('P.i=0,sendQueue()'); T('#now [data-act=repeat]'); T('#now [data-act=queue]'); shot('06-queue')
  def drag(sel,i,rows):
    g=pg.locator(sel).nth(i).bounding_box(); x,y=g['x']+20,g['y']+20; pg.mouse.move(x,y); pg.mouse.down(); pg.mouse.move(x,y+rows*31,steps=4); pg.mouse.move(x,y+rows*62,steps=4); pg.wait_for_timeout(50); shot('07-drag') if rows==2 else 0; pg.mouse.up(); pg.wait_for_timeout(60)
  q=ev('P.q.map(s=>s.id)'); drag('#sheet [data-grip]',0,2); q2=ev('P.q.map(s=>s.id)'); ok('queue drag',q2==[q[0],q[2],q[3],q[1]]+q[4:] and ev('E.q.map(s=>s.i)')==q2)
  T('#sheet [data-act=unqueue]'); ok('queue remove',ev('P.q.length')==len(q)-1); ok('back closes sheet then player',ev('app.back()') and ev('document.querySelector("#sheet").hidden&&!document.querySelector("#now").hidden') and ev('app.back()') and ev('document.querySelector("#now").hidden'))
  # playlist
  T('#view .row [data-act=song]'); shot('08-menu'); pg.get_by_text('Add to playlist').click(); pg.get_by_text('New playlist').click(); pg.fill('#sheet input','Tub “prep” <3'); shot('09-name'); pg.keyboard.press('Enter'); pg.wait_for_timeout(80)
  ev('addTo(lists()[0].id,SONGS.filter(s=>s.id%17==0))'); T('#tabs [data-go=library]'); pg.get_by_role('button',name='Playlists').click(); shot('10-playlists'); pg.locator('#view .row[data-go=list]').click(); shot('11-playlist')
  ev('DB.lists[route().arg].items.splice(1,0,"missing/x.mp3"),render()'); L=ev('DB.lists[route().arg].items'); pg.locator('#view').evaluate('e=>e.scrollTop=200'); drag('#view [data-grip]',0,1); L2=ev('DB.lists[route().arg].items'); ok('playlist drag with missing song',L2==['missing/x.mp3',L[2],L[0]]+L[3:]); 
  # edit: merge two albums
  n=ev('ALBUMS.size'); ev('window.X=[...ALBUMS.values()].filter(a=>a.artist=="Marisol Vega"||a.artist=="Saint Cloud").slice(0,2);go("album",X[0].k),refMenu("album:"+X[0].k)'); pg.get_by_text('Edit details').click(); shot('12-edit'); pg.fill('[name=album]','Joined'); pg.fill('[name=aa]','Someone'); pg.get_by_role('button',name='Save').click()
  ev('go("album",X[1].k),refMenu("album:"+X[1].k)'); pg.get_by_text('Edit details').click(); pg.fill('[name=album]','Joined'); pg.fill('[name=aa]','Someone'); pg.get_by_role('button',name='Save').click(); pg.wait_for_timeout(50)
  ok('albums join',ev('ALBUMS.size')==n-1 and ev('ALBUMS.get("joined|someone").songs.length==X[0].songs.length+X[1].songs.length&&route().arg=="joined|someone"'))
  T('.hero [data-act=menu]'); pg.get_by_text('Edit details').click(); pg.get_by_text('Use file’s tags').click(); pg.wait_for_timeout(50); ok('edits undo',ev('ALBUMS.size')==n)
  T('#tabs [data-go=search]'); pg.fill('#q','niquel'); pg.wait_for_timeout(100); shot('13-search'); ok('accent-free search',pg.locator('#found .row').count()>1)
  ev('[...ARTISTS.values()][1]&&go("artist",[...ARTISTS.keys()][1])'); shot('14-artist')
  ev('window.PL=JSON.stringify(SONGS.filter(s=>s.id%23==0).map((s,i)=>[s.key,i])),app.resumed(),playSongs(refSongs("album:"+[...ALBUMS.keys()][5]),0,{name:"x",go:"album:"+[...ALBUMS.keys()][5]},false)'); T('#tabs [data-go=home]'); shot('15-home'); T('[data-act=settings]'); shot('16-settings'); ev('closeSheet()')
  # hiding, order, details and covers
  ev('window.AL=[...ALBUMS.values()].find(a=>a.songs.length>8&&a.songs.every(s=>s.disc==1));go("album",AL.k)'); ks=ev('AL.songs.map(s=>s.key)'); tot=ev('SONGS.length')
  ev('playSongs(AL.songs,0,{name:"x",go:"album:"+AL.k},false)'); pg.wait_for_timeout(60); pg.locator('#view .row [data-act=song]').nth(1).click(); pg.locator('#sheet').get_by_text('Hide',exact=True).click(); pg.wait_for_timeout(80)
  ok('hidden song leaves library and queue',ev('SONGS.length')==tot-1 and ev(f'!P.q.some(s=>s.key=={json.dumps(ks[1])})&&E.q.length==P.q.length&&cur().key=={json.dumps(ks[0])}')); ok('still dimmed in its album',pg.locator('#view .row.hid').count()==1); shot('21-hidden')
  ev(f'hide([BYKEY.get({json.dumps(ks[0])})],true)'); pg.wait_for_timeout(60); ok('hiding the playing song moves on',ev('cur().key')==ks[2] and ev('E.playing&&E.q[E.i].k')==ks[2])
  ev('playSongs(refSongs("album:"+AL.k),null,null,true)'); ok('shuffle skips hidden',ev('P.q.length')==len(ks)-2 and ev('!P.q.some(s=>s.hid)'))
  T('#view .row.hid .tx'); ok('tapping a hidden song offers to unhide',pg.locator('#sheet').get_by_text('Unhide').count()==1); ev('closeSheet()')
  ev('go("hidden")'); shot('22-hiddenpage'); ok('hidden page lists them',pg.locator('#view .row').count()==2); T('[data-act=unhide-all]'); ok('unhide all',ev('SONGS.length')==tot)
  ev('go("album",AL.k);hide(AL.songs,true)'); ok('hidden album leaves the shelf',ev('!shownAlbums().some(a=>a.k==AL.k)&&route().go')!='album'); ev('hide(ALBUMS.get(AL.k).songs,false),0')
  ev('refMenu("album:"+AL.k)'); pg.locator('#sheet').get_by_text('Change song order').click(); pg.wait_for_timeout(100); pg.locator('#view').evaluate('e=>e.scrollTop=330'); pg.wait_for_timeout(80); shot('23-order'); drag('#view [data-grip]',0,2)
  ok('album order changes',ev('ALBUMS.get(AL.k).songs.map(s=>s.key)')==[ks[1],ks[2],ks[0]]+ks[3:] and ev('ALBUMS.get(AL.k).songs.map(s=>s.track)')==list(range(1,len(ks)+1))); T('[data-act=order-done]'); ok('plays in the new order',ev('(playSongs(refSongs("album:"+AL.k),0,null,false),P.q[0].key)')==ks[1])
  ev('refMenu("album:"+AL.k)'); pg.locator('#sheet').get_by_text('Use original song order').click(); ok('order undone',ev('ALBUMS.get(AL.k).songs.map(s=>s.key)')==ks)
  D=ev('[...ALBUMS.values()].find(a=>new Set(a.songs.map(s=>s.disc)).size>1)?.k'); ev(f'go("album",{json.dumps(D)}),ordering={json.dumps(D)},render(),0'); n1=ev(f'ALBUMS.get({json.dumps(D)}).songs.filter(s=>s.disc==1).length'); mv=ev(f'(reorder("album",0,{n1}),ALBUMS.get({json.dumps(D)}).songs.map(s=>s.disc+"."+s.track))'); ok('discs stay separate',len(set(mv))==len(mv) and mv==sorted(mv,key=lambda x:tuple(map(int,x.split('.')))))
  ev('go("album",AL.k),edit([AL.songs[4]])'); shot('24-edit'); pg.fill('[name=track]','1'); pg.fill('[name=year]','1987'); pg.fill('[name=album]',''); pg.get_by_role('button',name='Save').click(); ok('track, year and leaving an album',ev(f'(s=>s.track==1&&s.year==1987&&!s.al)(BYKEY.get({json.dumps(ks[4])}))')); ev(f'editing=[BYKEY.get({json.dumps(ks[4])})],ACT.unedit()')
  ev('go("album",AL.k),openCovers({al:ALBUMS.get(AL.k)})'); pg.wait_for_timeout(600); Image.new('RGBA',(3000,1500),(9,200,90,255)).save('/tmp/up.png'); pg.set_input_files('#cvfile','/tmp/up.png'); pg.wait_for_timeout(600)
  import base64; im=Image.open(io.BytesIO(base64.b64decode(ev('UP')))); ok('own picture used, shrunk',ev('ALBUMS.get(AL.k).cover')=='c0123456789abcdef' and im.size==(2000,1000),im.size); shot('25-covers')
  pg.locator('.cvt button').first.click(); ok('switch back to automatic',ev('ALBUMS.get(AL.k).cover==ALBUMS.get(AL.k).auto')); T('.cvx'); ok('remove a saved cover',ev('cvSaved().length')==0); ev('closeSheet()')
  # pulling from a shelf of tiny albums, spine colors, looks
  ok('pull uses the whole shelf',ev('(()=>{const S=shownAlbums;const keep=lists;pulled=[];const c={};const n=S().length;for(let i=0;i<n;i++){pull();c[document.querySelector(".pull h2").textContent]=1}closeSheet();return Object.keys(c).length>=new Set(S().map(a=>a.name)).size})()'))
  ev('go("album",AL.k),refMenu("album:"+AL.k)'); pg.locator('#sheet').get_by_text('Spine color').click(); pg.wait_for_timeout(400); shot('30-color'); pg.locator('.sw').last.click(); v=ev('CO.c'); T('[data-act=color-save]'); ok('spine color saved',ev('ALBUMS.get(AL.k).color')==v and ev('albumPaint(ALBUMS.get(AL.k))[0]')==v)
  ok('sorted by the new color',ev('rainbow(ALBUMS.get(AL.k))==rainbow({color:"%s",cover:"x",name:"x"})'%v)); ok('color math round trips',ev('["#c94f7c","#101010","#7fae62","#3e5fa8"].every(c=>{const d=rgb(fromHsl(toHsl(c)));return rgb(c).every((x,i)=>Math.abs(x-d[i])<5)})')); ev('openColor(ALBUMS.get(AL.k))'); pg.wait_for_timeout(200); T('[data-act=color-auto]'); ok('back to the cover color',ev('ALBUMS.get(AL.k).color')=='')
  for k in ('vinyl','cd','books','covers'): ev(f'LOOK.lib="{k}",local.set("tab","albums"),go("library")'); shot('31-lib-'+k)
  ev('playSongs(AL.songs,0,{name:"x"},false),setLook({now:"vinyl",spin:true}),openNow()'); shot('32-now-vinyl'); ang=lambda:ev('(()=>{const m=new DOMMatrix(getComputedStyle(document.querySelector("#now .rot")).transform);return Math.atan2(m.b,m.a)*180/Math.PI})()'); a=ang(); pg.wait_for_timeout(300); b2=ang(); ok('record spins',abs(a-b2)>3); T('#now [data-act=toggle]'); pg.wait_for_timeout(120); a=ang(); pg.wait_for_timeout(300); ok('stops when paused',abs(ang()-a)<.5)
  T('#now [data-act=like]'); pg.wait_for_timeout(150); ok('redrawing does not jump',abs(ang()-a)<3,(ang(),a)); T('#now [data-act=toggle]'); ev('setLook({now:"cd"})'); shot('33-now-cd'); ev('setLook({now:"books"})'); shot('34-now-book'); T('#now .ob'); ok('tap the art to change it',pg.locator('#sheet .cvt').count()==31); pg.locator('#sheet').get_by_text('Covers',exact=True).click(); ok('plain cover again',ev('!document.querySelector("#now .dk")')); ev('closeNow()')
  # only the shared folder
  ev('local.set("foldersOff",["Music"]),settings()'); shot('18-where'); pg.get_by_text('Only the Runout Music folder').click(); pg.wait_for_timeout(500)
  ok('only shared folder',ev('ONLY&&SONGS.length>0&&SONGS.every(s=>s.key.startsWith("Marisol"))&&P.i==-1&&E.q.length==0&&document.querySelector("#mini").hidden')); ev('settings()'); shot('19-only')
  ev('local.set("foldersOff",[]),closeSheet(),settings()'); pg.get_by_text('All music on this phone').click(); pg.wait_for_timeout(400); ok('back to everything',ev('!ONLY&&SONGS.length')==len(songs))
  # merge from another device
  pg.wait_for_timeout(500); saved=json.loads(ev('SAVED')); other=json.loads(json.dumps(saved)); k=songs[3][1]; other['likes'][k]={'on':1,'u':9e12}; other['plays']={'laptop':{k:[7,5]}}; lid=list(other['lists'])[0]; other['lists'][lid].update(name='From laptop',u=9e12)
  ST['data']=[saved,other]; ev('app.resumed()'); pg.wait_for_timeout(300); ok('merges another device',ev(f'liked({json.dumps(k)})&&plays({json.dumps(k)})>=7&&lists()[0].name=="From laptop"'))
  pg.reload(); pg.wait_for_timeout(500); ok('data survives restart',ev('lists()[0].name')=='From laptop')
  # big library
  big=[[i,f"A{i//120}/B{i//12}/{i}.mp3",f"Song {i}",f"Artist {i//120}",f"Album {i//12}","",i%12+1,200000,2000,i,i//12*3] for i in range(1,8001)]
  ST['songs']=big; ST['data']=[]; pg.reload(); pg.wait_for_timeout(1500); print('8000 songs: render ms',ev('(()=>{const o={};for(const t of ["albums","artists","songs"]){local.set("tab",t);local.set("spines",true);const a=performance.now();go("library");document.body.offsetHeight;o[t]=Math.round(performance.now()-a)}return JSON.stringify(o)})()'))
  ST['songs']=[]; pg.reload(); shot('17-empty')
  print('errors:',errs)
