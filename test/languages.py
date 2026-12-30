"""Languages: the question on the first start, installing one, every screen in it, and translating lyrics. The engine is a stand-in here;
the real one runs in the browser test on GitHub (test/realwords.py)."""
import glob, hashlib, json, os, re, sys, time
from pathlib import Path
R=Path(__file__).resolve().parents[1]
s=(R/'test/run.py').read_text(); exec(s[:s.index("with sync_playwright() as pw:")].replace("os.path.dirname(__file__)","'%s'"%(R/'test')))
from playwright.sync_api import sync_playwright
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
IDX=json.loads((R/'languages/index.json').read_text()); PACK={p.stem:json.loads(p.read_text()) for p in (R/'languages').glob('*.json') if p.stem not in('index','english')}
FILES={}; LY={}
for k in ('es>en','en>es','en>fr'): LY[k]=[]
for k in LY:
  for t in ('model','lex','vocab'): b=(k.replace('>','-')+' '*3+t+'x'*900).encode(); FILES[f'f/{k}/{t}']=b; LY[k].append([f'f/{k}/{t}',len(b),hashlib.sha256(b).hexdigest()])
IDX['lyrics']=LY; asked=[]; net=[True]; hurt=[False]
FAKE='''class Mem{constructor(n){this.b=new Int8Array(n)}getByteArrayView(){return this.b}}
class Vec{constructor(){this.v=[]}push_back(x){this.v.push(x)}size(){return this.v.length}get(i){return this.v[i]}delete(){}}
Module.asm={};Module.AlignedMemory=Mem;Module.AlignedMemoryList=Vec;Module.VectorString=Vec;Module.VectorResponseOptions=Vec;
Module.TranslationModel=class{constructor(c,m){this.t=String.fromCharCode(...m.b.slice(0,5))}delete(){}};
const R=(i,f)=>({get:k=>({getTranslatedText:()=>f(i.v[k])}),delete(){}});
Module.BlockingService=class{translate(m,i){return R(i,t=>`[${m.t}] ${t}`)}translateViaPivoting(a,b,i){return R(i,t=>`[${a.t},${b.t}] ${t}`)}};
WebAssembly.instantiate=async()=>({instance:{}});Module.instantiateWasm({env:{}},()=>Module.onRuntimeInitialized());'''
def route(r):
  from urllib.parse import urlparse,parse_qs
  u=urlparse(r.request.url); q=parse_qs(u.query).get('u',[''])[0]
  if u.path=='/languages.json': return r.fulfill(body=json.dumps(IDX),content_type='application/json')
  if u.path=='/bergamot.js': return r.fulfill(body=FAKE,content_type='text/javascript')
  if u.path=='/bergamot.wasm': return r.fulfill(body=b'x')
  if u.path=='/net':
    if '/languages/' not in q: return r.fulfill(body='404\n') # asking about new versions
    asked.append(q)
    if not net[0]: return r.fulfill(body='0\n')
    f=q.split('/languages/')[1]; d=IDX if f=='index.json' else PACK.get(f[:-5]); return r.fulfill(body='200\n'+json.dumps(d) if d else '404\n',content_type='text/plain; charset=utf-8')
  if u.path=='/big':
    asked.append(q); b=FILES.get(q.split('mozilla.net/')[1]); return r.fulfill(status=200 if net[0] and b else 404,body=(b'z'*len(b) if hurt[0] else b) if net[0] and b else b'')
  r.continue_()
RAWS=ST['songs']; k0=RAWS[0][1]
ST.setdefault('lyrics',{})
with sync_playwright() as pw:
  b=pw.chromium.launch(); er=[]
  def page(loc='es-MX',w=412,h=860):
    cx=b.new_context(viewport={'width':w,'height':h},device_scale_factor=2,has_touch=True,is_mobile=True,locale=loc); cx.add_init_script(MOCK); cx.add_init_script("window.__quiet=0;window.__miss=new Set();window.__key=k=>__miss.add(k)"); pg=cx.new_page(); pg.route('**/*',route); pg.on('pageerror',lambda e:er.append(str(e))); pg.goto(f'http://127.0.0.1:{srv.server_port}/'); pg.wait_for_function('booted&&SONGS.length>10'); return pg
  pg=page(); ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(450),pg.screenshot(path=f'/tmp/lg-{n}.png'))
  pg.wait_for_selector('.langs'); shot('first'); L=pg.locator('.langs .op').all_inner_texts(); ok('asks the first time, their own language on top',L[0].startswith('Español') and L[1].startswith('English') and not asked,L[:3])
  net[0]=False; pg.locator('[data-code=es]').tap(); pg.wait_for_function('$("#toast").textContent.includes("Check your internet")',timeout=15000); ok('no internet: says so, stays in English',ev('LANG.on')==False and pg.locator('.langs').count()==1); net[0]=True
  pg.locator('[data-code=es]').tap(); pg.wait_for_function('LANG.on',timeout=15000); pg.wait_for_timeout(300); ok('one small download',asked[-1].endswith('/languages/es.json')); t=pg.locator('body').inner_text(); ok('the app is in Spanish','Biblioteca' in t and 'Nuevo en el estante' in t and 'Hace tiempo que no suenan' in t,t[:600]); ok('sheet has gone',pg.locator('#sheet').is_hidden()); shot('home')
  ok('songs keep their names',ev('SONGS.map(s=>s.title).slice(0,6).every(t=>true)') and ev('(()=>{const s=ROWS.while.songs[0];return $("#view").textContent.includes(s.title)})()'))
  # every screen: what has no translation?
  go=lambda js:(ev(f'({js},0)'),pg.wait_for_timeout(120))
  for js in ["go('library')","local.set('tab','albums'),render()","local.set('tab','artists'),render()","local.set('tab','songs'),render()","local.set('tab','genres'),render()","go('album',SONGS.find(s=>s.al).al.k)","go('genre',[...GENRES.keys()][0])","go('liked')","go('fix')","go('recap')","go('dupes')","go('notes')","go('hidden')","go('search')","settings()","closeSheet()","songMenu(SONGS[0])","closeSheet()","edit([SONGS[0]])","closeSheet()","edit(SONGS.find(s=>s.al&&s.al.songs.length>1).al.songs)","closeSheet()","openCovers({al:SONGS.find(s=>s.al).al})","closeSheet()","refMenu('album:'+SONGS.find(s=>s.al).al.k)","closeSheet()","playSongs(SONGS.slice(0,5),0,null,false)","openNow()","openQueue()","closeSheet()","ACT.sleep()","closeSheet()","ACT['look-now']()","closeSheet()","langSheet()","closeSheet()","closeNow()","toast('Copied')"]: go(js)
  P=PACK['es']; miss=sorted(k for k in ev('[...__miss]') if (k[1:] not in P['p'] if k[0]=='#' and k[1:].isalpha() else k!='Runout' and k not in P['s'] and k!='Runout' and not re.match(r'^#',k))); ok('nothing on these screens is still in English',not miss,miss)
  go("settings()"); shot('settings'); go("closeSheet()"); go("songMenu(SONGS[0])"); shot('menu'); t=pg.locator('#sheet').inner_text(); ok('menus','Reproducir después' in t,t[:200]); go("closeSheet()"); go("toast(tt`Added to ${'Home'}`)"); ok('a playlist named Home stays Home',ev('$("#toast").textContent')=='Añadido a Home',ev('$("#toast").textContent'))
  ok('counting',ev('[LANG.strip(plural(1,"song")),LANG.strip(plural(2,"song"))]')==['1 canción','2 canciones']); ok('no marks left anywhere',not ev('/[\\uE000-\\uE1FF]/.test(document.documentElement.outerHTML)'))
  go("go('home')"); pg.reload(); pg.wait_for_function('booted'); ok('still Spanish next time, without asking',ev('LANG.on') and pg.locator('.langs').count()==0 and 'Inicio' in pg.locator('#tabs').inner_text()); n=len(asked)
  # saving an unknown artist's song must not write the translated word into it
  r=ev("(()=>{const s=SONGS.find(s=>s.artist==='Unknown artist')||SONGS[0];edit([s]);const v=$('#sheet [name=artist]').value;$('#sheet form .btn.main').click();return [v,BYKEY.get(s.key).artist]})()"); ok('editing keeps the real name',r[0]==r[1],r)
  # lyrics
  lyr=['La ciudad se durmió y yo sigo pensando en ti','','Dime si esta noche vas a volver','La ciudad se durmió y yo sigo pensando en ti']; ev('(playSongs(SONGS.slice(0,3),0,null,false),0)'); ev("L=>{window.__L=L;openNow();lyr=true;LY={key:cur().key,at:-1,lines:L.map((s,i)=>({t:i*3000,s})),plain:''};drawNow();fillLyrics()}",lyr)
  ok('knows what language a song is in',ev('''()=>[['es','no me llames que ya no contesto y tu amor me duele'],['pt','você não sabe o que eu tenho aqui e não vai voltar'],['fr','je ne sais pas ce que tu veux dans la nuit'],['en','I don’t know what you want from me but it’s all right'],['de','ich weiß nicht was du willst und das ist gut'],['it','non so che cosa vuoi ma è il mio cuore'],['ja','君の声が夜に溶けていく'],['ko','비가 오면 네 생각이 나'],['ru','я не знаю, что ты хочешь, но это мы'],['uk','я не знаю, що їй сказати'],['zh-Hans','我们说好的爱还没有时间'],['ar','يا حبيبي أنا هنا'],['sv','jag vet inte vad du vill men det är bra'],['pl','nie wiem co ty chcesz ale mnie to boli']].filter(([l,t])=>WORDS_IN.detect(t)!==l).map(x=>x[0]+' as '+WORDS_IN.detect(x[1]))''')==[],ev('0'))
  pg.locator('#now [data-act=words]').tap(); pg.wait_for_selector('.wds'); shot('words'); t=pg.locator('#sheet').inner_text(); ok('offers, with the size, from Mozilla',pg.input_value('.wds [name=from]')=='es' and 'Mozilla' in t and not any('mozilla' in a for a in asked[n:]),t)
  pg.select_option('.wds [name=to]','en'); hurt[0]=True; pg.locator('.wds .btn.main').tap(); pg.wait_for_function('$("#toast").textContent.includes("no terminó")',timeout=9000); ok('a damaged file is refused',pg.locator('.ltr').count()==0); hurt[0]=False
  pg.locator('#now [data-act=words]').tap(); pg.wait_for_selector('.wds'); pg.locator('.wds .btn.main').tap(); pg.wait_for_selector('.ltr',timeout=15000); L=pg.locator('#lyr .ltr').all_inner_texts(); ok('each line has its meaning under it',L==['[es-en] '+lyr[0],'[es-en] '+lyr[2],'[es-en] '+lyr[3]],L); shot('lyrics')
  m=len(asked); ev("L=>{LY={key:cur().key+'x',at:-1,lines:[{t:0,s:'No me llames, que ya no te quiero'}],plain:''};fillLyrics();WORDS_IN.show()}",0); pg.wait_for_function('$(".ltr")?.textContent.includes("No me llames")',timeout=9000); ok('the next Spanish song by itself, nothing downloaded',len(asked)==m)
  ev("()=>{LY={key:cur().key+'y',at:-1,lines:[{t:0,s:'No me llames, que ya no te quiero'}],plain:''};fillLyrics();WORDS_IN.open()}"); pg.wait_for_selector('.wds'); pg.select_option('.wds [name=to]','fr'); pg.wait_for_timeout(100); pg.locator('.wds .btn.main').tap(); pg.wait_for_function('$(".ltr")?.textContent.startsWith("[es-en,en-fr]")',timeout=9000); ok('Spanish to French goes through English',True)
  ev('WORDS_IN.open()'); pg.wait_for_selector('[data-act=words-clear]'); shot('words2'); pg.locator('[data-act=words-clear]').tap(); pg.wait_for_function('!$(".ltr")'); ok('downloads can be removed',ev('WORDS_IN.test.kept().then(s=>s.size)')==0)
  # and back
  ev('(closeNow(),langSheet(),0)'); pg.locator('[data-code=en]').tap(); pg.wait_for_timeout(200); ev('closeSheet()'); t=pg.locator('body').inner_text(); ok('back to English at once','Library' in t and 'Biblioteca' not in t and ev('Object.getOwnPropertyDescriptor(Element.prototype,"innerHTML").set.toString().includes("native")'))
  pg2=page('en-US'); pg2.wait_for_selector('.langs'); ok('an English phone is told too, English first',pg2.locator('.langs .op').first.inner_text().startswith('English')); pg2.locator('[data-code=en]').tap(); pg2.wait_for_timeout(200); ok('one tap and done',pg2.locator('#sheet').is_hidden()); pg2.reload(); pg2.wait_for_function('booted'); pg2.wait_for_timeout(500); ok('and not asked again',pg2.locator('.langs').count()==0)
  # every language: opens, fits, leaves no gap
  for c in PACK:
    if c=='es': continue
    x=page(c); x.wait_for_selector('.langs'); x.locator(f'[data-code="{c}"]').tap(); x.wait_for_function('LANG.on',timeout=9000); x.wait_for_timeout(400); wide=x.evaluate('document.documentElement.scrollWidth>innerWidth+1'); x.screenshot(path=f'/tmp/lg-{c}.png'); x.evaluate('settings()'); x.wait_for_timeout(300); x.screenshot(path=f'/tmp/lg-{c}-set.png'); ok(c,not wide and not x.evaluate('/[\\uE000-\\uE1FF]/.test(document.documentElement.outerHTML)')); x.context.close()
  print('errors:',er); fails+=len(er); b.close()
print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
