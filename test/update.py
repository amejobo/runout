"""Updating the Linux app from a stand-in release, with its real window, then the Waybar module and shortcuts. Run inside dbus-run-session and xvfb-run."""
import hashlib, json, os, re, shutil, subprocess, sys, tempfile, threading, time, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright
PY=os.environ.get('SYSPY','/usr/bin/python3.12'); SRC=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-linux.zip')); T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Runout Music'; M.mkdir(parents=True); X=H/'.local/share'; port=27377; fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
def until(f,s=30):
  e=time.time()+s
  while time.time()<e:
    try:
      if f(): return True
    except Exception: pass
    time.sleep(.25)
  return False
for i in (1,2): subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i',f'sine={i*300}:d=60','-metadata',f'title=Song {i} <&>','-metadata','artist=Tester','-metadata','album=Al','-metadata',f'track={i}',str(M/f'{i}.mp3')],check=True)
(M/'1.lrc').write_text('[00:01.00]One made-up line\n[00:04.00]And <another>\n[00:08.00]The last\n')
zipfile.ZipFile(SRC).extractall(T/'a'); shutil.copytree(T/'a',T/'b'); f=next((T/'b').glob('*/runout.py')); f.write_text(f.read_text().replace('VERSION = "3.0.1"','VERSION = "9.9"')); f=f.parent/'web/update.js'; f.write_text(f.read_text().replace("VERSION = '3.0.1'","VERSION = '9.9'")); Z=T/'runout-linux.zip'
with zipfile.ZipFile(Z,'w',zipfile.ZIP_DEFLATED) as z:
  for p in (T/'b').rglob('*'): z.write(p,p.relative_to(T/'b'))
zb=Z.read_bytes(); sha=hashlib.sha256(zb).hexdigest(); hurt=[0]
class F(BaseHTTPRequestHandler):
  def log_message(*a): pass
  def do_GET(s):
    if s.path=='/latest': b=json.dumps({'tag_name':'v9.9','body':'**New since 3.0**\n- **Bigger:** it’s <b>bigger</b>. See [this](https://x.y).\n- Faster\n\n**Which file to get**\n- Linux: x','assets':[{'name':n,'browser_download_url':W+'dl/v9.9/'+n,'size':len(zb),'digest':'sha256:'+sha} for n in ('runout-linux.zip','Runout.apk')]}).encode()
    else: b=b'z'*len(zb) if hurt[0] else zb
    s.send_response(200); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
web=ThreadingHTTPServer(('127.0.0.1',0),F); W=f'http://127.0.0.1:{web.server_port}/'; threading.Thread(target=web.serve_forever,daemon=True).start()
env=dict(os.environ,HOME=str(H),XDG_DATA_HOME=str(X),CRATE_PORT=str(port),CRATE_RELEASES=W+'dl/',CRATE_LANGS=W,no_proxy='127.0.0.1',GSK_RENDERER='cairo'); [env.pop(k,0) for k in ('http_proxy','https_proxy','HTTP_PROXY','HTTPS_PROXY','PYTHONPATH')]
(X/'crate').mkdir(parents=True); (X/'crate/config.json').write_text(json.dumps({'folder':str(M),'device':'t'}))
get=lambda p:json.loads(urlopen(f'http://127.0.0.1:{port}{p}',timeout=9).read()); post=lambda p,b:json.loads(urlopen(Request(f'http://127.0.0.1:{port}{p}',data=b.encode(),headers={'X-Crate':'1'}),timeout=9).read()); RUN=str(X/'crate/app/runout.py'); windows=lambda:subprocess.run(['pgrep','-f',f'window.py {port} '],capture_output=True,text=True).stdout.split()
old=next((T/'a').glob('*/runout.py')); subprocess.Popen([PY,str(old),'install'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); ok('installs',until(lambda:get('/api/hello')['crate']=='3.0.1' and windows())); w0=windows(); time.sleep(3)
with sync_playwright() as pw: # the page's side, in a second window
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':1200,'height':820}); er=[]; pg.on('pageerror',lambda e:er.append(str(e))); ev=pg.evaluate; pg.add_init_script(f"window.RELEASE_AT='{W}latest'"); pg.goto(f'http://127.0.0.1:{port}/'); pg.wait_for_function('typeof SONGS!="undefined"&&SONGS.length==2',timeout=30000)

  ok('nothing said until asked, in tests',pg.locator('.upc').count()==0); ev('settings()'); pg.click('[data-act=up-check]'); pg.wait_for_selector('.upn'); t=pg.inner_text('#sheet'); ok('says what’s new, as plain text','Runout 9.9' in t and 'Faster' in t and '<b>bigger</b>' in t and 'Which file' not in t and 'https' not in t,t); ev('closeSheet(),render()'); ok('and on the home page','9.9 is ready' in pg.inner_text('.upc')); pg.screenshot(path='/tmp/up1.png'); pg.click('[data-act=up-later]'); ok('later means later',pg.locator('.upc').count()==0)
  ok('knows newer from older',ev("[UPDATE.newer('3.1','3.0'),UPDATE.newer('3.0','3.0'),UPDATE.newer('3.10','3.9'),UPDATE.newer('2.9','3.0'),UPDATE.newer('3.0.1','3.0')].join()")=='true,false,true,false,true')
  # shortcuts and the bar
  do=lambda *a:subprocess.run([PY,RUN,*a],env=env,capture_output=True,text=True,timeout=20); bar=subprocess.Popen([PY,RUN,'waybar'],env=env,stdout=subprocess.PIPE,text=True); ly=subprocess.Popen([PY,RUN,'waybar','--lyrics'],env=env,stdout=subprocess.PIPE,text=True); B,Y=[],[]
  for p,L in ((bar,B),(ly,Y)): threading.Thread(target=lambda p=p,L=L:[L.append(json.loads(x)) for x in p.stdout],daemon=True).start()
  subprocess.run(['pkill','-f',f'window.py {port} ']); time.sleep(1); ev("playSongs(SONGS.slice().sort((a,b)=>a.track-b.track),0,null,false)"); ok('the bar shows the song',until(lambda:B[-1]['alt']=='playing' and B[-1]['text']=='Song 1 &lt;&amp;&gt; – Tester',9),B[-3:]); ok('the words as they’re sung',until(lambda:[x['text'] for x in Y if 'lyrics' in x['class']][-2:]==['One made-up line','And &lt;another&gt;'],9),Y[-4:])
  do('do','toggle'); ok('a shortcut pauses',until(lambda:not ev('P.playing'),5)); ok('and the bar says so',until(lambda:B[-1]['alt']=='paused',5),B[-1]); do('do','like'); ok('likes',until(lambda:'liked' in B[-1]['class'],5),B[-1]); do('do','next'); ok('skips',until(lambda:B[-1]['text'].startswith('Song 2'),5),B[-1]); r=post('/api/do','quit'); ok('and nothing else',r is False)
  s=do('waybar','--setup').stdout; m=json.loads('{'+re.search(r'"custom/runout": \{.*?\n\}',s,re.S)[0]+'}'); ok('gives a config that reads back',m['custom/runout']['exec'].endswith('runout.py waybar') and '#custom-runout' in s,s[:200]); ev('settings()'); pg.click('[data-act=waybar]'); pg.wait_for_selector('#wb-config'); ok('also in Settings','custom/runout' in pg.input_value('#wb-config')); pg.screenshot(path='/tmp/up2.png'); ev('closeSheet()')
  # refused
  ok('only from its own releases',post('/api/update',json.dumps({'name':'runout-linux.zip','url':W+'other/x','sha':sha,'size':9})) is False and post('/api/update',json.dumps({'name':'x.zip','url':W+'dl/x','sha':sha,'size':9})) is False)
  hurt[0]=1; ev("UPDATE.acts['up-check']()"); pg.wait_for_selector('[data-act=up-go]'); pg.click('[data-act=up-go]'); ok('a damaged file is refused',until(lambda:'didn’t work' in pg.inner_text('#toast'),40) and get('/api/hello')['crate']=='3.0.1'); hurt[0]=0; print('errors',er); fails+=len(er); b.close()
for p in (bar,ly): p.kill()
subprocess.Popen([PY,RUN,'open'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); until(windows); time.sleep(3); w1=windows()
ok('asked for the real one',post('/api/update',json.dumps({'name':'runout-linux.zip','url':W+'dl/v9.9/runout-linux.zip','sha':sha,'size':len(zb)})) is True); ok('updates itself',until(lambda:get('/api/hello')['crate']=='9.9',40),(X/'crate/update.txt').read_text() if (X/'crate/update.txt').exists() else ''); ok('and opens again, once',until(lambda:len(windows())==1 and windows()!=w1,20),(w1,windows())); ok('settings kept',json.loads((X/'crate/config.json').read_text())['folder']==str(M))
time.sleep(4); subprocess.run(['import','-window','root','/tmp/up3.png']); subprocess.run(['pkill','-f',f'window.py {port} ']); 
try: post('/api/quit','')
except Exception: pass
print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
