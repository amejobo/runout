import json,subprocess,sys,time,urllib.request,websocket
L=open('log.txt','w'); LC=subprocess.Popen('sleep 5; adb logcat -v time > live.txt 2>&1',shell=True)
def say(*a): print(*a,flush=True); print(*a,file=L,flush=True)
def adb(*a): r=subprocess.run(['adb',*a],capture_output=True,text=True); return (r.stdout+r.stderr).strip()
bad=0
def ok(n,v,i=''):
  global bad; bad+=not v; say(('ok   ' if v else 'FAIL ')+n,'' if v else i)
def shot(n): time.sleep(.8); open(n+'.png','wb').write(subprocess.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout)
time.sleep(150); say(adb('install','-g','Runout.apk')); # a new phone's Google services restart themselves at first
[(adb('push',f'{k}.mp3',f'/sdcard/Music/{k}.mp3'),adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d',f'file:///sdcard/Music/{k}.mp3')) for k in (1,2,3)]; time.sleep(3)
pk=[l.split(':')[1] for l in adb('shell','pm','list','packages').split() if 'crate' in l][0]; say(pk,adb('shell','monkey','-p',pk,'-c','android.intent.category.LAUNCHER','1')[-60:])
def connect():
  global W,last
  W=None
  for i in range(60):
    try:
      pid=adb('shell','pidof',pk); adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid); p=json.load(urllib.request.urlopen('http://127.0.0.1:9222/json',timeout=5)); W=websocket.create_connection(p[0]['webSocketDebuggerUrl'],suppress_origin=True,timeout=60); break
    except Exception as e: last=repr(e); time.sleep(2)
connect()
if not W: say('no way in',last); shot('stuck'); open('logcat.txt','w').write(adb('logcat','-d')[-60000:]); sys.exit(1)
n=0
def js(e):
  global n; n+=1; W.send(json.dumps({'id':n,'method':'Runtime.evaluate','params':{'expression':e,'awaitPromise':True,'returnByValue':True}}))
  while True:
    r=json.loads(W.recv())
    if r.get('id')==n: r=r['result']; return r['result'].get('value') if 'exceptionDetails' not in r else 'ERR '+json.dumps(r['exceptionDetails'])[:400]
def until(e,s=30):
  t=time.time()
  while time.time()-t<s:
    if js(e) is True: return True
    time.sleep(.4)
  return False

try:
  until("!!document.querySelector('.langs')",40); js("document.querySelector('[data-code=en]').click()"); time.sleep(1); js("closeSheet()"); ok('three songs',until("SONGS.length>=3",30),js("SONGS.length"))
  st=lambda:js("fetch('/api/player').then(r=>r.json()).then(o=>[o.pos,o.playing,o.i,nowPos(),performance.now()])")
  play=lambda k:(js(f"playSongs([1,2,3].map(n=>SONGS.find(s=>s.title==='Tone '+n)),{k},null,false),0"),until('P.playing',15),time.sleep(1.2))
  def rate(s=4): a=st(); time.sleep(s); b=st(); return round((b[0]-a[0])/(b[4]-a[4]),3),round(b[3]-b[0])
  play(0); js("setLook({now:'reel'}),0"); time.sleep(1)
  js("window.F=[];(()=>{let l=performance.now();const f=n=>{F.push(n-l);l=n;requestAnimationFrame(f)};requestAnimationFrame(f)})(),0")
  for k in range(10):
    look=['reel','vinyl','md','pianoroll','cassette'][k%5]; js(f"setLook({{now:'{look}'}}),VIZ.acts['viz-set']({{k:'{['bars','mirror','curve'][k%3]}'}}),closeSheet(),ACT['viz-full'](),0"); js("F.length=0,0"); time.sleep(6); f=js("[F.length,Math.round(F.slice().sort((a,b)=>a-b)[Math.floor(F.length*.95)])]"); ok(f'full screen {k+1}, {look}: {f}',js("!$('#viz').hidden") is True and isinstance(f,list)); 
    if k in(0,1,3): shot(f'v{k}')
    js("back(),0"); js("ACT['look-now'](),0"); time.sleep(1); ok('  and the looks after it',js("!$('#sheet').hidden") is True); js("closeSheet(),0"); time.sleep(.5)
except Exception as e: import traceback; ok('finished',False,traceback.format_exc()[-900:])
lg=open('live.txt',errors='replace').read(); open('logcat.txt','w').write('\n'.join(l for l in lg.split('\n') if 'Runout' in l or 'AndroidRuntime' in l or 'app.crate' in l)[-60000:]); ok('nothing crashed','FATAL EXCEPTION' not in lg or pk not in lg[lg.index('FATAL EXCEPTION'):][:600]); say('ALL PASSED' if not bad else 'FAILED'); sys.exit(bool(bad))
