"""Learning a library of full-length songs must not freeze the window, lose its place, or get stuck. In Chrome and in WebKit."""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
PY=os.environ.get('PY',sys.executable); PK=Path(__file__).resolve().parents[2]/'runout-mac'; T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Crate Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-t'}))
N=int(os.environ.get('N',10)); src="aevalsrc='0.5*sin(2*PI*60*t)*exp(-12*mod(t\\,0.5))+0.2*(random(0)-0.5)*exp(-40*mod(t+0.25\\,0.5))|0.5*sin(2*PI*60*t)*exp(-12*mod(t\\,0.5))':s=44100:d=235"
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',src,'-b:a','192k','-metadata','artist=T',str(T/'a.mp3')],check=True); subprocess.run(['ffmpeg','-v','error','-y','-i',str(T/'a.mp3'),'-b:a','192k',str(T/'a.m4a')],check=True)
import shutil
for i in range(N): e='m4a' if i%3==2 else 'mp3'; subprocess.run(['ffmpeg','-v','error','-y','-i',str(T/f'a.{e}'),'-c','copy','-metadata',f'title=Song {i}',str(M/f'{i:02d}.{e}')],check=True)
if os.environ.get('BAD','1')=='1': d=(M/'03.mp3').read_bytes(); (M/'03.mp3').write_bytes(d[:200000]+b'\\0'*3000000) # damaged partway
env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27207',no_proxy='127.0.0.1,localhost',NO_PROXY='127.0.0.1,localhost'); srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=env,stderr=open(T/'log','w')); U='http://127.0.0.1:27207/'
for _ in range(60):
  try: urlopen(U+'api/hello'); break
  except OSError: time.sleep(.1)
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
WATCH="window.GAP=0;window.GAPS=[];{let l=performance.now();setInterval(()=>{const n=performance.now();if(n-l>150)GAPS.push(Math.round(n-l));GAP=Math.max(GAP,n-l);l=n},20)}"
def go(name,js,goto,wait,click):
  goto(U); wait(f'typeof SONGS!="undefined"&&SONGS.length>={N-1}&&booted',40); time.sleep(1); js('('+'function(){'+WATCH+'}'+')()'); click('[data-act=shuffle-all]'); js('(setSound({auto:true}),1)'); t=time.time()
  done=wait('SONGS.every(s=>MIX[s.key])',float(os.environ.get('LIMIT',150))); el=time.time()-t; gap=js('GAP'); print(f'     {name}: {js("SONGS.filter(s=>MIX[s.key]).length")} of {js("SONGS.length")} in {el:.0f} s, longest freeze {gap:.0f} ms, over 150 ms: {js("GAPS.length")}',flush=True)
  ok(name+': finishes',done); ok(name+': never freezes noticeably',gap<250,js('JSON.stringify(GAPS)')); ok(name+': keeps playing',js('P.playing&&nowPos()>2000')); return el
which=os.environ.get('ENGINES','chrome,webkit').split(',')
if 'chrome' in which:
  from playwright.sync_api import sync_playwright
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page()
    def wait(s,t):
      e=time.time()+t
      while time.time()<e:
        if pg.evaluate(s): return True
        time.sleep(.1)
      return False
    go('chrome',pg.evaluate,pg.goto,wait,pg.click)
    if os.environ.get('RESUME','1')=='1':
      # interrupted halfway: carries on from there, and a song that brought it down is not tried forever
      pg.wait_for_timeout(500); pg.evaluate('(localStorage.clear(),1)'); [p.unlink() for d in ('mix','loudness') for p in (M/'Crate'/d).glob('*')]; pg.goto(U); wait('booted&&SONGS.length>1',20); pg.evaluate('(setSound({auto:true}),1)'); wait('SONGS.filter(s=>MIX[s.key]).length>=4',90); time.sleep(float(os.environ.get('SAVE',3.2))); k=pg.evaluate('SONGS.filter(s=>MIX[s.key]).length'); b.close(); b=pw.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(); pg.goto(U); wait('booted&&SONGS.length>1',20); time.sleep(.3); n=pg.evaluate('SONGS.filter(s=>MIX[s.key]).length'); ok(f'after a crash: {n} of {k} kept',n>=k-2)
      a=pg.evaluate('(s=>(localStorage.setItem("trying",JSON.stringify(s.key)),s.key))(SONGS.find(s=>!MIX[s.key])||SONGS[0])'); pg.evaluate(f'(delete MIX[{json.dumps(a)}],1)'); pg.evaluate('(typeof skipCrashed=="function"&&skipCrashed(),1)'); ok('the song that crashed it is skipped',pg.evaluate(f'!unread(BYKEY.get({json.dumps(a)}))'))
    b.close()
if 'webkit' in which:
  from selenium import webdriver
  from selenium.webdriver.webkitgtk.options import Options
  from selenium.webdriver.webkitgtk.service import Service
  [p.unlink() for d in ('mix','loudness') for p in (M/'Crate'/d).glob('*')]
  o=Options(); o.binary_location='/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'; o.add_argument('--automation'); d=webdriver.WebKitGTK(options=o,service=Service('/usr/bin/WebKitWebDriver')); d.set_script_timeout(60); js=lambda s:d.execute_script('return '+s)
  def wait(s,t):
    e=time.time()+t
    while time.time()<e:
      if js(s): return True
      time.sleep(.2)
    return False
  try: go('webkit',js,d.get,wait,lambda c:d.find_element('css selector',c).click())
  finally: d.quit()
srv.terminate(); print(open(T/'log').read()[-300:]); print('FAILED' if fails else 'ALL PASSED')
