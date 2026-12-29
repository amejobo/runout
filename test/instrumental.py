"""Making instrumentals, with the real engine from PyPI and stand-in models that do known arithmetic. REAL=1 uses the real models instead."""
import hashlib, json, os, subprocess, sys, tempfile, threading, time, unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen
import numpy as np
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); OUT='/tmp/dshots'; os.makedirs(OUT,exist_ok=True)
T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Runout Music'; M.mkdir(parents=True); port=27260; fails=0; DATA=T/'data'; REAL=bool(os.environ.get('REAL'))
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
env=dict(os.environ,HOME=str(H),CRATE_DATA=str(DATA),CRATE_PORT=str(port)); asked=[]; cut=[1]; bad=[1]; slow=[0]
if not REAL:
  import onnx; from onnx import helper as h, TensorProto as tp
  half=h.make_tensor('k',tp.FLOAT,[],[.5]); q=h.make_tensor('k',tp.FLOAT,[],[.25]); r=h.make_tensor('r',tp.INT64,[4],[1,4,2,343980]); u=h.make_tensor('u',tp.INT64,[4],[1,1,2,343980]); e=h.make_tensor('e',tp.INT64,[4],[1,4,2,343980])
  g1=h.make_graph([h.make_node('Mul',['input','k'],['output'])],'a',[h.make_tensor_value_info('input',tp.FLOAT,[None,4,3072,256])],[h.make_tensor_value_info('output',tp.FLOAT,[None,4,3072,256])],[half])
  g2=h.make_graph([h.make_node('Mul',['mix','k'],['m']),h.make_node('Reshape',['m','u'],['n']),h.make_node('Expand',['n','e'],['stems'])],'b',[h.make_tensor_value_info('mix',tp.FLOAT,[1,2,343980])],[h.make_tensor_value_info('stems',tp.FLOAT,[1,4,2,343980])],[q,u,e])
  B={k:h.make_model(g,opset_imports=[h.make_opsetid('',17)],ir_version=8).SerializeToString() for k,g in (('small',g1),('big',g2))}
  class F(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(*a): pass
    def do_GET(s):
      k=s.path[1:]; b=B[k]; rg=s.headers.get('Range'); asked.append((k,rg)); at=int(rg[6:-1]) if rg else 0; body=b[at:]
      if k=='small' and bad[0]: bad[0]=0; body=b'x'*len(b)
      s.send_response(206 if rg else 200); s.send_header('Content-Length',str(len(body))); s.end_headers()
      if k=='big' and cut[0]: cut[0]=0; s.wfile.write(body[:60]); s.close_connection=True; s.connection.close(); return
      s.wfile.write(body)
  web=ThreadingHTTPServer(('127.0.0.1',0),F); threading.Thread(target=web.serve_forever,daemon=True).start()
  (T/'m.json').write_text(json.dumps({k:{'size':len(b),'sha':hashlib.sha256(b).hexdigest(),'urls':['http://127.0.0.1:%d/%s'%(web.server_port,k)]} for k,b in B.items()})); env['CRATE_MODELS']=str(T/'m.json')
def song(rel,title,artist,album,secs,extra=(),src='anoisesrc=d=%d:c=pink:a=.4:seed=%d,highpass=80,highpass=80,highpass=80,lowpass=9000',**more):
  p=M/rel; p.parent.mkdir(parents=True,exist_ok=True); c=['ffmpeg','-v','error','-y','-f','lavfi','-i',src%(secs,1),'-f','lavfi','-i',src%(secs,2),'-i',str(T/'c.jpg'),'-filter_complex','[0:a][1:a]join=inputs=2:channel_layout=stereo[a]','-map','[a]']+(['-map','2','-c:v','mjpeg','-disposition:v','attached_pic'] if not rel.endswith('opus') else [])+list(extra)
  for k,v in dict(title=title,artist=artist,album=album,track=3,date=2020,**more).items(): c+=['-metadata',f'{k}={v}']
  subprocess.run(c+[str(p)],check=True)
from PIL import Image; Image.new('RGB',(300,300),(200,80,40)).save(T/'c.jpg')
song('A/One.mp3','Paper: Lantern?','Odd/Harbor','Slow Tide',23,['-b:a','320k'],lyrics='[00:01.00]Invented words'); song('A/Two.flac','Second','Odd/Harbor','Slow Tide',9); song('A/Mono.opus','Mono','Solo','',6,['-c:a','libopus','-b:a','160k'])
(M/'A/One.lrc').write_text('[00:01.00]Invented words\n[00:03.00]More of them'); subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=300:d=4','-ac','1',str(M/'A/Four.wav')],check=True)
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','anullsrc=r=8000:cl=mono:d=1300','-b:a','8k',str(M/'A/Long.mp3')],check=True)
before={p:hashlib.md5(p.read_bytes()).hexdigest() for p in (M/'A').iterdir()}
log=open(T/'log','w')
def serve():
  s=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=env,stderr=log,stdout=log)
  for _ in range(80):
    try: urlopen(f'http://127.0.0.1:{port}/api/hello'); break
    except OSError: time.sleep(.1)
  return s
srv=serve(); api=lambda p,b=None:json.loads(urlopen(Request(f'http://127.0.0.1:{port}/api/'+p,data=None if b is None else json.dumps(b).encode(),headers={'X-Crate':'1'})).read())
def pcm(f): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',str(f),'-ac','2','-ar','44100','-f','f32le','-'],stdout=subprocess.PIPE).stdout,'<f4').reshape(-1,2)
def same(a,b,k):
  """How closely b is k times a, in dB, after lining them up."""
  a,b=pcm(a),pcm(b); n=min(len(a),len(b)); m=44100; best=-99
  for d in range(-1200,1201):
    if d%(1 if abs(d)<4 else 1)==0:
      x=a[m+d:m+d+4000,0]; y=b[m:m+4000,0]; c=float((x*y).sum()/np.sqrt((x*x).sum()*(y*y).sum()+1e-12))
      if c>best: best,at=c,d
  s=slice(3000,n-3000); x=a[3000+at:n-3000+at]*k; y=b[3000:n-3000]; l=min(len(x),len(y)); return 10*np.log10((x[:l]**2).mean()/((x[:l]-y[:l])**2).mean()),at,len(b)-len(a)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':1280,'height':800}); er=[]; pg.on('pageerror',lambda e:er.append(str(e))); ev=pg.evaluate; shot=lambda n:pg.screenshot(path=f'{OUT}/inst-{n}.png')
  pg.goto(f'http://127.0.0.1:{port}/'); pg.click('[data-how=suggested]'); pg.wait_for_function('typeof SONGS!="undefined"&&SONGS.length==5',timeout=20000)
  done=lambda s=400:pg.wait_for_function('$("#sheet").dataset.kind=="inst"&&!!$("[data-act=inst-again]")',timeout=s*1000)
  S='SONGS.find(s=>s.title.startsWith("Paper"))'
  ev(f'playSongs([{S}],0,null,false)'); ev(f'songMenu({S})'); pg.wait_for_timeout(200); shot('menu'); pg.get_by_text('Make instrumental',exact=True).click(); pg.wait_for_selector('.ins input'); shot('ask'); t=pg.locator('#sheet').inner_text(); ok('says what it downloads, first',('Downloads about' in t) and 'never leaves' in t and not asked,t)
  pg.click('[data-act=inst-go]'); pg.wait_for_selector('#instp',timeout=20000); pg.wait_for_timeout(600); shot('download'); pg.click('[data-act=close-sheet]'); pg.wait_for_selector('#inst'); shot('side'); pg.click('#inst'); done(); shot('done'); 
  K='Instrumentals/Odd Harbor/Paper Lantern (Instrumental).m4a'; ok('made, with a name every device can hold',(M/K).exists() and ev('k=>BYKEY.has(k)',K),list((M).rglob('*')))
  if not REAL: ok('a damaged download is thrown away and fetched again',[a for a in asked if a[0]=='small']==[('small',None)]*2,asked)
  s=ev('k=>{const s=BYKEY.get(k);return [s.title,s.artist,s.album,s.track,s.year,s.ex||""]}',K); ok('tagged as its own album',s==['Paper: Lantern? (Instrumental)','Odd/Harbor','Slow Tide (Instrumentals)',3,2020,''],s)
  ok('cover goes along',ev('k=>fetch("/art/"+BYKEY.get(k).cover).then(r=>r.status)',K)==200); ok('lyrics too, in time',ev('k=>fetch("/api/lyrics?k="+encodeURIComponent(k)).then(r=>r.json())',K).get('synced','').startswith('[00:01'))
  if not REAL: r=same(M/'A/One.mp3',M/K,.5*1.022); ok('the arithmetic holds from end to end (Standard)',r[0]>15 and abs(r[2])<3000,r)
  ok('album page of the original is untouched',ev(f'{S}.al.songs.length')==2)
  pg.click('[data-act=inst-play]'); pg.wait_for_function('P.playing&&nowPos()>400&&cur().title.includes("Instrumental")',timeout=8000); ok('plays',True)
  ev(f'songMenu(cur())'); ok('not offered on an instrumental',pg.get_by_text('Make instrumental',exact=True).count()==0); ev('closeSheet()')
  # heavy mix, on a whole album
  ev(f'refMenu("album:"+{S}.al.k)') if ev('typeof target("album:"+%s.al.k)'%S)=='object' else None
  ev(f'INST.open({S}.al.songs)'); pg.wait_for_selector('.ins input'); ok('says one will be replaced','already has an instrumental' in pg.locator('#sheet').inner_text(),pg.locator('#sheet').inner_text()); pg.check('[name=instway][value=big]'); pg.wait_for_timeout(100); shot('big'); pg.click('[data-act=inst-go]'); done(900); shot('two')
  if not REAL: ok('a cut-off download carries on',asked[-1]==('big','bytes=60-'),asked)
  K2='Instrumentals/Odd Harbor/Second (Instrumental).flac'; ok('a lossless song stays lossless',(M/K2).exists())
  if not REAL: r=same(M/'A/Two.flac',M/K2,.75); ok('the arithmetic holds from end to end (Heavy mix)',r[0]>60 and r[1]==0 and r[2]==0,r); r=same(M/'A/One.mp3',M/K,.75); ok('and the first one was replaced',r[0]>15,r)
  # odd ones
  ev('INST.open(SONGS.filter(s=>["Mono","Four","Long","Two"].some(n=>s.key.includes(n))))'); pg.wait_for_selector('.ins input'); pg.check('[name=instway][value=small]'); pg.click('[data-act=inst-go]'); done(); t=pg.locator('#sheet').inner_text(); shot('some'); ok('one that is too long is named, the rest are made','longer than 20 minutes' in t and '3 instrumentals ready' in t,t)
  if not REAL: r=same(M/'A/Two.flac',M/K2,.5*1.022); ok('the arithmetic holds exactly (Standard)',r[0]>55 and r[1]==0 and r[2]==0,r)
  ok('no artist, no album, mono',len(list((M/'Instrumentals').rglob('*.*')))==4 and (M/'Instrumentals/Unknown artist/Four (Instrumental).flac').exists(),list((M/'Instrumentals').rglob('*'))); ev('closeSheet()')
  # settings, then remove
  ev('settings()'); ok('settings can remove the downloads',pg.locator('[data-act=inst-remove]').count()==1); shot('settings')
  # stop part way, offline
  if not REAL:
    w=DATA/'instrumental/small.onnx'; ev(f'INST.open([{S}])'); pg.wait_for_selector('.ins input'); ev('(()=>{const a=ask("/api/instrumental",{model:"small",songs:[{key:%s.key,title:"x"}]});return a})()'%S); ok('stops at once',api('instrumental/stop',{})); t0=time.time()
    while api('instrumental')['running'] and time.time()-t0<8: time.sleep(.05)
    st=api('instrumental'); ok('and leaves nothing behind',time.time()-t0<4 and not st['made'] and not list((DATA/'cache').glob('.inst-*')) and not list(M.rglob('.making*')),st); api('instrumental/clear',{}); pg.reload(); pg.wait_for_function('booted&&SONGS.length>5')
    # Runout closed in the middle: the separate program goes too
    api('instrumental',{'model':'small','songs':[{'key':'A/One.mp3','title':'x'}]*9}); time.sleep(1.2); srv.kill(); time.sleep(1.5); ps=subprocess.run(['pgrep','-f',str(T/'data')],capture_output=True,text=True).stdout; ok('closing Runout ends it',not ps.strip(),ps); srv=serve(); pg.reload(); pg.wait_for_function('booted&&SONGS.length>5'); ok('and the leftovers are cleared',not list((DATA/'cache').glob('.inst-*')))
  ev('settings()'); pg.wait_for_selector('[data-act=inst-remove]'); pg.click('[data-act=inst-remove]'); pg.wait_for_timeout(700); ok('removed',not (DATA/'instrumental').exists() and (M/K).exists())
  if not REAL:
    web.shutdown(); web.server_close(); ev(f'INST.open([{S}])'); pg.wait_for_selector('.ins input'); pg.click('[data-act=inst-go]'); done(); t=pg.locator('#sheet').inner_text(); ok('no internet is said plainly','Check your internet' in t,t); shot('offline')
  ok('the original files never changed',all(hashlib.md5(p.read_bytes()).hexdigest()==v for p,v in before.items()))
  print('errors:',er); fails+=len(er); b.close()
srv.kill(); print((T/'log').read_text()[-900:]); print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
