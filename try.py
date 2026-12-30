import json,subprocess,sys,time,urllib.request,websocket
L=open('log.txt','w')
def say(*a): print(*a,flush=True); print(*a,file=L,flush=True)
def adb(*a): r=subprocess.run(['adb',*a],capture_output=True,text=True); return (r.stdout+r.stderr).strip()
bad=0
def ok(n,v,i=''):
  global bad; bad+=not v; say(('ok   ' if v else 'FAIL ')+n,'' if v else i)
def shot(n): time.sleep(.8); open(n+'.png','wb').write(subprocess.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout)
say(adb('install','-g','Runout.apk')); adb('push','1.mp3','/sdcard/Music/1.mp3'); adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file:///sdcard/Music/1.mp3'); time.sleep(3)
pk=[l.split(':')[1] for l in adb('shell','pm','list','packages').split() if 'crate' in l][0]; say(pk,adb('shell','monkey','-p',pk,'-c','android.intent.category.LAUNCHER','1')[-60:])
W=None
for i in range(60):
  try:
    pid=adb('shell','pidof',pk); adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid); p=json.load(urllib.request.urlopen('http://127.0.0.1:9222/json',timeout=5)); W=websocket.create_connection(p[0]['webSocketDebuggerUrl'],suppress_origin=True,timeout=400); break
  except Exception as e: last=repr(e); time.sleep(2)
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
  say(js('navigator.userAgent')); ok('asks for a language the first time',until("!!document.querySelector('.langs')",40),js('document.body.innerText.slice(0,300)')); shot('1-language')
  js("document.querySelector('[data-code=\"pt-BR\"]').click()"); ok('installs Portuguese',until("LANG.on&&document.querySelector('#tabs').textContent.includes('Biblioteca')",30),js("document.querySelector('#toast').textContent")); shot('2-portuguese'); say(js('SONGS.length'),'songs')
  js("langSheet()"); time.sleep(.5); js("document.querySelector('[data-code=en]').click()"); time.sleep(.5); js('closeSheet()'); ok('back to English',js("!LANG.on"))
  js("playSongs([SONGS[0]],0,null,false),0"); until('P.playing',15); js("ACT.toggle(),openNow(),lyr=true,drawNow(),0"); time.sleep(2)
  js("LY={key:cur().key,at:-1,lines:['La ciudad se durmió y yo sigo pensando en ti','Dime si esta noche vas a volver'].map((s,i)=>({t:i*9000,s})),plain:''};fillLyrics();WORDS_IN.open();0"); ok('offers',until("!!document.querySelector('.wds')"),''); shot('3-offer')
  js("(()=>{const f=document.querySelector('.wds [name=to]');f.value='en';f.dispatchEvent(new Event('change',{bubbles:true}))})()"); time.sleep(.5); t=time.time(); js("document.querySelector('.wds .btn.main').click()")
  g=until("!!document.querySelector('.ltr')||/Couldn|didn/.test(document.querySelector('#toast').textContent)",240); r=js("[...document.querySelectorAll('.ltr')].map(x=>x.textContent).join(' / ')"); say(r,round(time.time()-t,1),'s'); ok('translates lyrics','city' in str(r) and 'tonight' in str(r),js("document.querySelector('#toast').textContent")); shot('4-translated')
  ok('nothing from elsewhere',js("fetch('/big?u='+encodeURIComponent('https://example.com/')).then(r=>r.status)")!=200); say(js('performance.memory?.usedJSHeapSize'))
  js("(WORDS_IN.off(),closeNow(),go('home'),0)"); bars=lambda:adb('shell','dumpsys','window').count('LIGHT_STATUS_BAR'); d=bars()
  js("(ACT['theme-set']({k:'light'}),0)"); shot('5-light-sheet'); js("(closeSheet(),0)"); shot('6-light'); ok('light theme',js("getComputedStyle(document.body).backgroundColor")=='rgb(238, 243, 241)'); js("(openNow(),0)"); shot('7-light-player'); js("(closeNow(),0)"); time.sleep(1)
  W.close(); adb('shell','am','force-stop',pk); adb('shell','monkey','-p',pk,'-c','android.intent.category.LAUNCHER','1'); time.sleep(6); shot('8-reopened')
except Exception as e: ok('finished',False,repr(e))
open('logcat.txt','w').write(adb('logcat','-d')[-60000:]); say('ALL PASSED' if not bad else 'FAILED'); sys.exit(bool(bad))
