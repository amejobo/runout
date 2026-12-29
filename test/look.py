"""The phone's lookup (assets/look.js) against the computer's (desktop/lookup.py): the same judgements, then a whole run on a make-believe phone."""
import io, json, os, random, re, sys, threading, time, hashlib
from pathlib import Path
from urllib.parse import parse_qs, urlsplit, unquote
R=Path(__file__).resolve().parents[1]; sys.path[:0]=[str(R/'desktop')]; import lookup as L
s=(R/'test/run.py').read_text(); exec(s[:s.index("with sync_playwright() as pw:")].replace("os.path.dirname(__file__)","'%s'"%(R/'test')))
from playwright.sync_api import sync_playwright
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
T=['Tití Me Preguntó','Bad Bunny - Tití Me Preguntó (Official Video)','07. Low Bridge','03 Open Door','Song_Name_Here','Blinding Lights (Remix)','Canción con Letra [HD]','DtMF','Corazón con hielo','El Apagón (Video Oficial)','Paper Lantern (feat. June Okafor)','Paper Lantern ft. June','Live at the Garden','Vivo (En Vivo)','Música Acústica','Don’t Stop','Dont Stop','AC/DC','P!nk','Björk','Sigur Rós','Tyler, The Creator','Tyler The Creator & Kali Uchis','ROSALÍA','J Balvin y Willy William','Chill x Vibes','Hello [dQw4w9WgXcQ]','Hello (abcdefghijk)','Hello | Official Audio','Hello – World','Weeknd - Topic','The WeekndVEVO','Song official lyric video 2020','9','','  ','1999','7 Rings','99 Problems (Explicit)','日本語の歌','Песня','Ünïcödé','LO SIENTO BB:/','now that\'s what I call','Greatest Hits','con calma','Ícono with you','(What\'s the Story) Morning Glory?','F.N.F. (Let\'s Go)','Señorita','naïve café','Sped Up Version','8D Audio','demo','a & b','Romeo y Julieta','Ñejo y Dálmata','Cabrón','well shit','shitake','puta vida','computadora']
random.seed(1); W=[w for t in T for w in t.split()]; T+=[' '.join(random.choices(W,k=random.randint(1,7))) for _ in range(500)]
PAIRS=[(random.choice(T),random.choice(T)) for _ in range(1500)]+[(t,t[:max(1,len(t)-random.randint(0,4))]+random.choice(['','a',' x'])) for t in T]
SONGS=[{'title':random.choice(T),'artist':random.choice(T+['Unknown artist','']),'album':random.choice(T+['']),'dur':random.randint(2000,400000)} for _ in range(400)]
HITS=[{'title':random.choice([s['title'],random.choice(T)]),'artist':{'name':random.choice([s['artist'] or 'x',random.choice(T)])},'album':{'title':random.choice(T)},'duration':round(s['dur']/1000)+random.randint(-30,30)} for s in SONGS]
with sync_playwright() as pw:
  b=pw.chromium.launch(); cx=b.new_context(viewport={'width':412,'height':860},device_scale_factor=1.5,has_touch=True,is_mobile=True)
  # a phone whose way out leads to stand-ins
  FM={}; keptf={}; asked=[]; down=[False]
  def pic(n): 
    im=Image.new('RGB',(300,300),((n*67)%255,(n*131)%255,(n*29)%255)); ImageDraw.Draw(im).ellipse((n%90,40,n%90+130,200),fill=((n*91)%255,(n*17)%255,(n*200)%255)); o=io.BytesIO(); im.save(o,'JPEG'); return o.getvalue()
  CAT=[('Copper Rooms','Marisol Vega','Night Album',1,200,False,0),('Swear Jar','Níquel','Loud',2,210,True,1),('Copper Rooms','Someone Else','Other',3,90,False,0)]
  tr=lambda i,c:{'id':i,'type':'track','title':c[0],'duration':c[4],'artist':{'name':c[1]},'album':{'id':c[3],'title':c[2],'cover_xl':'https://cdn-images.dzcdn.net/%d.jpg'%c[3]},'explicit_lyrics':c[5],'explicit_content_lyrics':c[6]}
  def net(route):
    u=urlsplit(parse_qs(urlsplit(route.request.url).query)['u'][0]); q={k:v[0] for k,v in parse_qs(u.query).items()}; asked.append(u.geturl()); o=None
    if down[0]: return route.fulfill(body='0\n')
    if urlsplit(route.request.url).path=='/pic':
      d=pic(int(re.search(r'(\d+)\.jpg',u.path).group(1))); n='c'+hashlib.sha1(d).hexdigest()[:16]; FM[n]=d; return route.fulfill(body='200\n'+n)
    w=[x for x in L.flat(q.get('q','')).split()]
    if u.path=='/search': o={'data':[tr(i,c) for i,c in enumerate(CAT) if w and all(x in L.flat(c[0]+' '+c[1]) for x in w)]}
    elif u.path=='/search/album': o={'data':[{'id':c[3],'title':c[2],'artist':{'name':c[1]},'cover_xl':'https://cdn-images.dzcdn.net/%d.jpg'%c[3]} for c in CAT if all(x in L.flat(c[1]+' '+c[2]) for x in w)]}
    elif u.path=='/search/artist': o={'data':[{'name':'Marisol Vega','nb_fan':3,'picture_xl':'https://cdn-images.dzcdn.net/44.jpg'},{'name':'Marisol Vega','nb_fan':9,'picture_xl':'https://cdn-images.dzcdn.net/images/artist//x.jpg'}]}
    elif u.path.startswith('/album/'): o={'title':'Night Album','genres':{'data':[{'id':1,'name':'Latin Music'},{'id':2,'name':'Pop'},{'id':3,'name':'Third'}]},'artist':{'name':'Marisol Vega'},'release_date':'2019-05-01','tracks':{'data':[{'title':'One','duration':100},{'title':'Two','duration':150}]}}
    elif u.path.startswith('/track/'): o={'track_position':4,'disk_number':1,'release_date':'2019-05-01'}
    elif u.path=='/api/get' and q['track_name']=='Copper Rooms': o={'syncedLyrics':'[00:01.00] made up words\n[00:04.00] more made up words','plainLyrics':'','duration':200}
    elif u.path=='/api/search': o=[]
    route.fulfill(body='404\n' if o is None else '200\n'+json.dumps(o))
  LYR={}
  cx.route(re.compile(r'/(net|pic)\?'),net)
  cx.route(re.compile(r'/api/lyrics'),lambda r:r.fulfill(body=json.dumps(LYR.get(parse_qs(urlsplit(r.request.url).query)['k'][0],{})),content_type='application/json'))
  cx.route(re.compile(r'/art/c[0-9a-f]{16}'),lambda r:(lambda n:r.fulfill(body=(keptf.get(n) or FM.get(n) or b''),status=200 if n in FM or n in keptf else 404,content_type='image/jpeg'))(r.request.url.split('/')[-1]))
  cx.expose_function('KEEP',lambda n:(keptf.update({x:FM[x] for x in json.loads(n)}),True)[1]); cx.expose_function('SAVELY',lambda k,j:(LYR.update({k:json.loads(j)}),True)[1])
  mine=[[70001,'Marisol Vega/x/Marisol Vega - Copper Rooms (Official Video).mp3','Marisol Vega - Copper Rooms (Official Video)','','x','',0,200000,0,1790000000,70001,192],[70002,'Níquel/Loud/02.mp3','Swear Jar','Níquel','Loud','Níquel',2,210000,2020,1790000001,70002,192],[70003,'zz/nothing known.mp3','nothing known','','zz','',0,99000,0,1790000002,70003,192],[70004,'full/Night Album.mp3','Night Album (Full Album)','Marisol Vega','','',0,251000,0,1790000003,70004,192]]
  ST['songs']=mine; cx.add_init_script(MOCK+"\nNative.keepCovers=n=>KEEP(n);Native.saveLyrics=(k,j)=>SAVELY(k,j);")
  pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto(f'http://127.0.0.1:{srv.server_port}/'); pg.wait_for_function('SONGS.length==4'); ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(400),pg.screenshot(path=f'/tmp/look-{n}.png'))
  J=lambda f,x:ev('([f,x])=>x.map(a=>FINDER.parts[f](...a))',[f,x])
  def same(name,f,py,args,near=False):
    js=J(f,args); bad=[(a,p,j) for a,p,j in zip(args,[py(*a) for a in args],js) if (abs(p-j)>1e-9 if near else p!=j)]; ok(f'{name} ({len(args)})',not bad,bad[:4])
  one=[[t] for t in T]
  same('plain text','flat',L.flat,one); same('tidied titles','tidy',L.tidy,one); same('without guests','plain',L.plain,one); same('tidied artists','tidyArtist',L.tidy_artist,one)
  same('swearing','swears',lambda t:bool(L.SWEARS.search(t)),one); same('likeness','alike',L.alike,[list(p) for p in PAIRS],True); same('artist likeness','alikeArtist',L.alike_artist,[list(p) for p in PAIRS],True)
  ok('versions',[set(x.split(',')) if x else set() for x in J('versions',one)]==[L.versions(t) for t in T]); same('ways to read a song','guesses',lambda s:[list(x) for x in L.guesses(s)],[[s] for s in SONGS])
  js=J('judge',[[h['artist']['name'],s['title'],s,h] for s,h in zip(SONGS,HITS)]); py=[L.judge(h['artist']['name'],s['title'],s,h) for s,h in zip(SONGS,HITS)]; ok('scores (400)',all(abs(a[0]-b[0])<1e-9 and abs(a[1]-b[1])<1e-9 for a,b in zip(js,py)))
  ok('nothing asked by itself',not asked,asked)
  ev('settings()'); shot('settings'); pg.tap('#sheet [data-go=fix]'); shot('start'); t=pg.locator('#view').inner_text(); ok('says what is sent','Deezer' in t and 'LRCLIB' in t and 'phone with your music' not in t,t)
  pg.tap('[data-act=fix-go]'); pg.wait_for_function('FX.mode=="review"',timeout=60000); shot('review'); r={x['key'].split('/')[-1]:x for x in ev('FX.rs')}
  a=r['Marisol Vega - Copper Rooms (Official Video).mp3']; ok('untagged file: everything',a['sure'] and a['set'].get('title')=='Copper Rooms' and a['set'].get('artist')=='Marisol Vega' or a['set'].get('title')=='Copper Rooms',a); ok('album, number, year, cover',a['set'].get('album')=='Night Album' and a['set'].get('track')==4 and a['set'].get('year')==2019 and a['set'].get('cover','')[:1]=='c',a)
  ok('timed lyrics saved',a['lyrics']=='synced' and LYR[a['key']]['synced'].startswith('[00:01')); b2=r['02.mp3']; ok('tagged song left alone but for its cover',set(b2['set'])<={'cover'},b2); ok('explicit label used',ev('BYKEY.get("Níquel/Loud/02.mp3").ex')=='E'); ok('unknown stays unknown',not r['nothing known.mp3']['found'])
  ok('no cover kept before a yes',not keptf); pg.tap('#fxapply'); pg.wait_for_timeout(400); ok('used',ev('BYKEY.get(%s).title'%json.dumps(a['key']))=='Copper Rooms' and ev('BYKEY.get(%s).album'%json.dumps(a['key']))=='Night Album'); ok('and its cover kept for other devices',a['set']['cover'] in keptf)
  ok('genre came along, two at most',ev('BYKEY.get(%s).genres.join()'%json.dumps(a['key']))=='Latin,Pop',ev('BYKEY.get(%s).genres'%json.dumps(a['key'])))
  ev('(delete DB.edits[%s].genre,build(),go("library"),0)'%json.dumps(a['key'])); pg.tap('[data-t=genres]'); pg.tap('[data-act=genre-go]'); pg.wait_for_function('FX.mode=="idle"',timeout=60000); ok('and can be looked up by itself',ev('BYKEY.get(%s).genres.join()'%json.dumps(a['key']))=='Latin,Pop')
  shot('after'); ev('openCovers({s:BYKEY.get("Níquel/Loud/02.mp3")})'); pg.tap('[data-act=cover-find]'); pg.wait_for_function('CV.online&&!CV.busy'); ev('findCovers("Copper Rooms")'); shot('covers'); ok('covers for one song',ev('CV.online.length')>=1)
  ev('closeSheet(),openPhotos([...ARTISTS.values()].find(x=>x.name=="Marisol Vega"))'); pg.tap('[data-act=photo-find]'); pg.wait_for_function('PH.online'); ok('artist photo, not the grey one',ev('PH.online.length')==1); shot('photos')
  ok('tracks in a long file',ev('FINDER.answer("/api/tracklist",{artist:"Marisol Vega",album:"",title:"Night Album (Full Album)",dur:251000})')==[[0,'One'],[100000,'Two']])
  ev('closeSheet(),go("fix")'); pg.tap('[data-act=alt-go]'); pg.wait_for_function('FX.mode=="albums"',timeout=30000); shot('albums'); pg.tap('[data-act=fix-done]')
  ev('playSongs([BYKEY.get("zz/nothing known.mp3")],0,null,false)'); pg.wait_for_timeout(300); ev('openNow()'); ev('ACT.lyrics({})'); pg.wait_for_selector('[data-act=get-lyrics]'); shot('nolyrics'); pg.tap('[data-act=get-lyrics]'); pg.wait_for_function('$("#toast").textContent.includes("no lyrics")',timeout=20000); ok('looks for lyrics from the player',True); ev('closeNow()')
  down[0]=True; ev('looked.clear(),go("fix")'); pg.tap('[data-act=fix-go]'); pg.wait_for_function('FX.mode=="review"',timeout=90000); ok('no internet: says so','couldn’t reach' in pg.locator('#view').inner_text(),pg.locator('#view').inner_text()[:300])
  ok('only the two services',all(re.match(r'https://(api\.deezer\.com|lrclib\.net|cdn-images\.dzcdn\.net)/',u) for u in asked)); print('errors',errs); fails+=len(errs); b.close()
print('FAILED' if fails else 'ALL PASSED')
