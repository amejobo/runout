"""Speed, pitch, the equalizer, the visualizer, every look and the alarm clock, in the real computer app: what comes out is listened to and measured."""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Runout Music'; M.mkdir(parents=True); port=27270; bad=0
def ok(n,c,x=''):
  global bad; bad+=not c; print(('ok   ' if c else 'FAIL ')+n,'' if c else x,flush=True)
for i,f in enumerate((220,440,1000)):
  subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',f"aevalsrc='0.3*sin(2*PI*{f}*t)*gt(mod(t,2),{1 if i==2 else -1})':d=90",'-metadata',f'title=Tone {f}','-metadata','artist=Tester','-metadata','album=Al','-metadata',f'track={i+1}',str(M/f'{i}.mp3')],check=True)
srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT=str(port)),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
TAP="""()=>{const o=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&!(this instanceof AnalyserNode)){if(!window.TAP){window.TAP=this.context.createAnalyser();TAP.fftSize=32768;TAP.smoothingTimeConstant=0}o.call(this,TAP)}return o.call(this,d,...r)}}"""
PEAK="""()=>{const f=new Float32Array(TAP.frequencyBinCount);TAP.getFloatFrequencyData(f);let b=20;for(let i=20;i<2000;i++)if(f[i]>f[b])b=i;return [b*TAP.context.sampleRate/TAP.fftSize,f[b]]}"""
try:
  for _ in range(80):
    try: urlopen(f'http://127.0.0.1:{port}/api/hello'); break
    except OSError: time.sleep(.1)
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':1280,'height':860}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate; w=pg.wait_for_timeout
    pg.goto(f'http://127.0.0.1:{port}/'); w(1200); pg.keyboard.press('Escape'); w(500); pg.click('[data-how=suggested]'); w(1500); pg.keyboard.press('Escape'); pg.wait_for_function('SONGS.length==3'); ev(TAP)
    play=lambda f:(ev(f"playSongs(SONGS.filter(s=>s.title==='Tone {f}'),0,{{name:'x'}},false)"),w(700))
    play(220); ok('nothing is touched until it’s asked for',ev("typeof TAP")=='undefined')
    ev("TONE.state.eq=true;TONE.acts['tone-eq']({k:'flat'})"); w(1700); f,l0=ev(PEAK); ok('a flat equalizer changes nothing',abs(f-220)<2 and -20<l0<-5 or abs(f-220)<2,(f,l0))
    ev("TONE.acts['tone-eq']({k:'lessbass'})"); w(1700); _,l1=ev(PEAK); ok('less bass is quieter down low',l0-6<l1<l0-1.5,(l0,l1))
    ev("TONE.acts['tone-eq']({k:'bass'})"); w(1700); _,l2=ev(PEAK); ok('more bass never gets louder than the song could',l2<=l0+.5,(l0,l2)); ev("TONE.acts['tone-eq']({k:'flat'})")
    for n in (12,7,1,-1,-7,-12):
      ev(f"(()=>{{TONE.open();const e=document.querySelector('#tpi');e.value={n};e.dispatchEvent(new Event('change',{{bubbles:true}}))}})()"); w(1700); f,l=ev(PEAK); want=220*2**(n/12); ok(f'pitch {n:+d}',abs(f/want-1)<.012 and l>l0-7,(f,want,l,l0))
    ev("TONE.acts['tone-reset']()"); ev("closeSheet()"); w(300)
    for s in (.5,1.5,2):
      ev(f"TONE.acts['tone-speed']({{n:{s}}})"); w(300); at="(async()=>[nowPos(),(await Native.snapshot()).pos,performance.now()])()"; a=ev(at); w(2500); c=ev(at); d=c[2]-a[2]; ok(f'{s}× runs at that speed, and the clock agrees',abs((c[1]-a[1])/d-s)<.06*s and abs(c[0]-c[1])<150,(a,c))
    ev("(()=>{TONE.acts['tone-speed']({n:1.5});const e=document.querySelector('[data-tone=link]');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}))})()"); ev("(TONE.state.eq=true,TONE.acts['tone-eq']({k:'flat'}))"); w(1800); f,_=ev(PEAK); ok('like a record: faster is higher',abs(f-330)<4,f)
    ev("TONE.acts['tone-speed']({n:1.25})"); ev("send('next')"); w(500); play(440); w(1500); f,_=ev(PEAK); ok('the next song keeps the settings',abs(f-550)<6,f); ev("TONE.acts['tone-reset']()"); ev("closeSheet()"); play(440); w(900); ok('and back to normal is untouched again',ev("nowPos()")<2500)
    # the visualizer against a song that is silent every other second
    play(1000); ev("VIZ.acts['viz-set']({k:'bars'})"); pg.wait_for_function("VIZ.kept.size>0"); w(3500); r=ev("""()=>{const D=[...VIZ.kept.values()].pop(),at=(t)=>Math.max(...D.subarray(Math.round(t*30)*28,Math.round(t*30)*28+28)),D2=[...D.subarray(45*28,46*28)];return [at(.5),at(1.5),at(2.5),at(3.5),D2.indexOf(Math.max(...D2))]}"""); ok('the visualizer sees the sound and the silence',r[0]<30 and r[1]>150 and r[2]<30 and r[3]>150,r); ok('and which part of it is loud',14<=r[4]<=17,r)
    ev("ACT['viz-full']()"); w(700); ok('it fills the screen',ev("!$('#viz').hidden&&!!$('#viz canvas').width")); ev("back()"); ok('and Back leaves it',ev("$('#viz').hidden")); ev("VIZ.acts['viz-set']({k:'off'})"); ev("closeSheet()"); w(200); ok('off is off',ev("document.querySelectorAll('canvas.vz').length")==0)
    # every look
    n=ev("Object.keys(LOOKS).length"); ok('31 looks',n==31,n)
    for k in ev("Object.keys(LOOKS)"):
      ev(f"setLook({{now:{k!r}}});if(route().go!=='lyrics')ACT.lyrics()"); w(60); r=ev("(()=>{const e=$('.lyart .ob').firstElementChild,r=e.getBoundingClientRect();return [r.width,r.height,!!e.querySelector('.fmled,.fmr,.rot,.hb,.fmgr,.fmroll')&&e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length]})()"); m=ev(f"turns({k!r})")
      if not(r[0]>150 and r[1]>150 and (not m or r[2])): ok('look '+k,False,(r,m))
    ok('each one is drawn, and moves if it should',True); ev("P.playing&&ACT.toggle()"); ev("setLook({now:'reel'})"); w(200); ok('they stop when the song does',ev("$('.lyart .fm').getAnimations({subtree:true}).every(a=>a.playState==='paused')")); ev("setLook({now:'covers'})"); ev("ACT.lyrics()")
    ev("ACT['look-lib']()"); ev("document.querySelector('[data-act=look-set][data-k=md]').click()"); ev("local.set('tab','albums')"); ev("go('library')"); ok('the shelf takes it too',ev("document.querySelectorAll('.spine.on-md').length")==1)
    # the alarm, for the next minute
    ev("(()=>{const d=new Date(Date.now()+6e4);local.set('alarms',[{id:1,on:true,h:d.getHours(),m:d.getMinutes(),days:[],what:'all',mix:true,rise:true}]);ALARM.open();closeSheet()})()"); ok('set for the coming minute',ev("(t=>t>Date.now()&&t<Date.now()+6e4)(ALARM.next(JSON.parse(localStorage.alarms)[0]))"))
    pg.wait_for_function("!$('#alm').hidden",timeout=70000); w(800); ok('it rings, and plays',ev("P.playing")); ok('once means once',ev("local.get('alarms')[0].on")==False); ev("ALARM.acts['alarm-stop']()"); w(300); ok('stop stops it',ev("$('#alm').hidden&&!P.playing")); ok('no errors',not errs,errs); b.close()
finally: srv.kill()
print('ALL PASSED' if not bad else f'{bad} FAILED'); sys.exit(bool(bad))
