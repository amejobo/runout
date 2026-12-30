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
  play(0); r=rate(); ok('plays as it is',abs(r[0]-1)<.06,r)
  for s in (1.5,.5): js(f"TONE.acts['tone-speed']({{n:{s}}}),closeSheet(),0"); time.sleep(1); r=rate(); ok(f'speed {s}, and the clock agrees',abs(r[0]-s)<.07*max(1,s) and abs(r[1])<400,r)
  js("ACT.toggle(),0"); time.sleep(1); js("TONE.acts['tone-speed']({n:1.25}),closeSheet(),0"); time.sleep(1.5); a=st(); ok('changing it while paused doesn’t start the song',a[1] is False,a); time.sleep(1); b=st(); ok('really paused',b[0]==a[0],(a,b)); js("ACT.toggle(),0"); time.sleep(1); r=rate(); ok('and it’s used when it goes on',abs(r[0]-1.25)<.08,r)
  js("(()=>{TONE.state.pitch=5;TONE.state.eq=true;TONE.acts['tone-eq']({k:'bass'});TONE.open()})(),0"); time.sleep(1.5); shot('1-tone'); fx=adb('shell','dumpsys','media.audio_flinger'); ok('the equalizer is on in Android',js("TONE.state.eq") is True and ('qualizer' in fx),fx[-600:])
  js("closeSheet(),0"); play(1); t=time.time(); ok('the next song follows by itself at another speed',until("P.i===2&&P.playing",20),st()); ok('at the right moment',8<time.time()-t<13,time.time()-t); time.sleep(1.5); r=rate(3); ok('at the same speed',abs(r[0]-1.25)<.09,r)
  js("TONE.acts['tone-reset'](),closeSheet(),0"); play(1); ok('and follows as before at normal speed',until("P.i===2&&P.playing",20),st()); time.sleep(1.5); r=rate(3); ok('at normal speed',abs(r[0]-1)<.06,r)
  play(0); js('ACT.toggle(),0')
  # the alarm: with Runout gone and the phone asleep
  adb('root'); time.sleep(4); adb('wait-for-device'); connect()
  js("Native.setAlarms(JSON.stringify([{id:7,on:true,h:(d=>d.getHours())(new Date(Date.now()+9e4)),m:(d=>d.getMinutes())(new Date(Date.now()+9e4)),days:[],what:'all',mix:true,rise:true,q:SONGS.slice(0,3).map(s=>wire(s))}])),0"); time.sleep(1); say(js("new Date().toString()"),js("Native.alarms().slice(0,120)")); d=adb('shell','dumpsys','alarm'); ok('Android has it',"app.crate.RING" in d); say(adb('shell','dumpsys','deviceidle','get','deep'))
  W.close(); adb('shell','input','keyevent','KEYCODE_HOME'); time.sleep(2); adb('shell','locksettings','set-pin','1234'); adb('shell','input','keyevent','KEYCODE_SLEEP'); time.sleep(2); old=adb('shell','pidof',pk); adb('shell','am','kill',pk); time.sleep(1)
  if adb('shell','pidof',pk): adb('shell','kill','-9',old)
  time.sleep(1); ok('Runout is closed',adb('shell','pidof',pk)=='',adb('shell','pidof',pk)); wake=lambda:re.search(r'mWakefulness=(\w+)',adb('shell','dumpsys','power'))[1]; import re; ok('and the phone asleep',wake()!='Awake',wake())
  t=time.time()
  while time.time()-t<110 and not adb('shell','pidof',pk): time.sleep(1)
  ok('it wakes up by itself',adb('shell','pidof',pk)!='',time.time()-t); time.sleep(14); ok('lights the screen',wake()=='Awake',wake()); shot('5-ringing'); au=adb('shell','dumpsys','audio'); ok('rings as an alarm',re.search(r'usage=USAGE_ALARM[^\n]*',au) and re.search(r'state:started[^\n]*USAGE_ALARM',au),re.findall(r'[^\n]*(?:USAGE_ALARM|state:started)[^\n]*',au)[:6]); say(adb('shell','date'))
  connect(); ok('the clock is on the screen',until("!$('#alm').hidden",20),js("$('#alm').hidden+' '+Native.ringing().slice(0,80)")); ok('once means once',js("JSON.parse(Native.alarms())[0].on") is False); js("back(),0"); ok('Back doesn’t leave it',js("!$('#alm').hidden")); 
  js("ALARM.acts['alarm-snooze'](),0"); time.sleep(3); a=st(); ok('snooze stops the song',a[1] is False,a); d=adb('shell','dumpsys','alarm'); ok('and books it again',"app.crate.RING" in d); time.sleep(1); shot('6-after'); ok('the lock screen is back in front',js("document.visibilityState")=='hidden' or 'isKeyguardShowing=true' in adb('shell','dumpsys','window') ,js("document.visibilityState"))
  # ring again now, and stop it from the notification
  adb('shell','am','start-foreground-service','-n',pk+'/.Player','-a','ring','--el','id','7'); time.sleep(6); nt=adb('shell','dumpsys','notification','--noredact'); ok('a notification to stop it',nt.count('Snooze')>0 and 'pkg='+pk in nt); ok('playing again',st()[1] is True,st())
  adb('shell','am','startservice','-n',pk+'/.Player','-a','ring-stop'); time.sleep(3); a=st(); ok('stop stops it',a[1] is False and js("$('#alm').hidden"),a)
  # after a restart of the phone
  js("Native.setAlarms(JSON.stringify([{id:8,on:true,h:5,m:0,days:[1,2,3,4,5],what:'all',q:[]}])),0"); time.sleep(1); d=adb('shell','dumpsys','alarm'); ok('weekdays are booked',"app.crate.RING" in d)
  adb('shell','am','start-foreground-service','-n',pk+'/.Player','-a','ring','--el','id','8'); time.sleep(6); au=adb('shell','dumpsys','audio'); ok('no songs: the phone’s own alarm sound',re.search(r'state:started[^\n]*USAGE_ALARM',au),re.findall(r'[^\n]*(?:USAGE_ALARM)[^\n]*',au)[:6]); adb('shell','am','startservice','-n',pk+'/.Player','-a','ring-stop'); time.sleep(2); au=adb('shell','dumpsys','audio'); ok('and it stops too',not re.search(r'state:started[^\n]*USAGE_ALARM',au))
  adb('shell','input','keyevent','KEYCODE_WAKEUP'); adb('shell','locksettings','clear','--old','1234'); adb('shell','wm','dismiss-keyguard'); adb('shell','am','start','-n',pk+'/.Main'); time.sleep(3); connect()
  play(0); js("VIZ.acts['viz-set']({k:'bars'}),closeSheet(),setLook({now:'reel'}),openNow(),0"); ok('the visualizer reads the song',until("VIZ.kept.size>0&&[...VIZ.kept.values()][0].some(x=>x>100)",30)); time.sleep(2); shot('2-now'); js("ACT['viz-full'](),0"); time.sleep(1.5); say('emulator alive',subprocess.run(['pgrep','-fc','qemu-system'],capture_output=True,text=True).stdout.strip(),adb('shell','cat','/proc/meminfo').split('\n')[1:3]); shot('3-full'); say('emulator alive',subprocess.run(['pgrep','-fc','qemu-system'],capture_output=True,text=True).stdout.strip(),adb('shell','cat','/proc/meminfo').split('\n')[1:3]); js("back(),closeNow(),0"); js("ACT['look-now'](),0"); time.sleep(1); say('emulator alive',subprocess.run(['pgrep','-fc','qemu-system'],capture_output=True,text=True).stdout.strip(),adb('shell','cat','/proc/meminfo').split('\n')[1:3]); shot('4-looks'); js("closeSheet(),0")
except Exception as e: import traceback; ok('finished',False,traceback.format_exc()[-900:])
lg=open('live.txt',errors='replace').read(); open('logcat.txt','w').write('\n'.join(l for l in lg.split('\n') if 'Runout' in l or 'AndroidRuntime' in l or 'app.crate' in l)[-60000:]); ok('nothing crashed','FATAL EXCEPTION' not in lg or pk not in lg[lg.index('FATAL EXCEPTION'):][:600]); say('ALL PASSED' if not bad else 'FAILED'); sys.exit(bool(bad))
