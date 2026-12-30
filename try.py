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
  until("!!document.querySelector('.langs')",40); js("document.querySelector('[data-code=en]').click()"); time.sleep(1); js("closeSheet()"); pos=lambda:js("fetch('/api/player').then(r=>r.json()).then(o=>o.pos)")
  js("playSongs([SONGS[0]],0,null,false),0"); until('P.playing',15); time.sleep(1); js("LOOP.set({id:cur().id,a:3000,b:4500}),0"); P=[]; t=time.time()
  while time.time()-t<12: P.append(pos()); time.sleep(.05)
  P=P[len(P)//4:]; n=sum(P[i]<P[i-1]-700 for i in range(1,len(P))); ok('loops a section',n>=3 and min(P)>2600 and max(P)<5000,(n,min(P),max(P))); js("openNow(),0"); time.sleep(2); ok('the player opens while looping',js("!$('#now').hidden&&!!$('#now .lchip')"),js("openNow(),$('#now').hidden")); shot('1-loop'); js("LOOP.set(null),closeNow(),0"); time.sleep(4); ok('and goes on afterward',(pos() or 0)>4600,pos()); js("ACT.toggle(),0")
  js("ACT['read-size']({v:'1.3'}),ACT['read-font']({v:'dys'}),0"); shot('2-reading'); js("ACT['read-size']({v:'1'}),ACT['read-font']({v:''}),closeSheet(),SMART.open(),0"); shot('3-smart'); js("closeSheet(),0")
  adb('shell','appops','set',pk,'REQUEST_INSTALL_PACKAGES','allow'); js("UPDATE.test('2.0'),0"); say(js("UPDATE.acts['up-check']().then(()=>JSON.stringify([UPDATE.state.v,UPDATE.state.file]))")); shot('4-new'); ok('finds the real 2.9 release',js("document.querySelector('#sheet').innerText.includes('Runout 2.9')")); js("document.querySelector('[data-act=up-go]').click()"); time.sleep(14); shot('5-asks')
  import re
  def tap(words):
    adb('shell','uiautomator','dump','/sdcard/u.xml'); x=adb('shell','cat','/sdcard/u.xml')
    for m in re.finditer(r'text="([^"]*)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x):
      if m[1].lower() in words: adb('shell','input','tap',str((int(m[2])+int(m[4]))//2),str((int(m[3])+int(m[5]))//2)); return m[1]
    return re.findall(r'text="([^"]+)"',x)[:20]
  say('tapped',tap(('update','install'))); time.sleep(12); shot('6-after'); v=adb('shell','dumpsys','package',pk); v=re.search(r'versionName=(\S+)',v)[1]; ok('Android installs it over the old one',v=='2.9',v); W.close(); adb('shell','monkey','-p',pk,'-c','android.intent.category.LAUNCHER','1'); time.sleep(6); shot('7-opened')
except Exception as e: ok('finished',False,repr(e))
open('logcat.txt','w').write(adb('logcat','-d')[-60000:]); say('ALL PASSED' if not bad else 'FAILED'); sys.exit(bool(bad))
