"""The computer version in WebKit, the engine family behind the Mac app's window."""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
PY=os.environ.get('PY',sys.executable); PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Crate Music'; M.mkdir(parents=True); (T/'data').mkdir(); (T/'data/config.json').write_text(json.dumps({'folder':str(M),'device':'mac-w'}))
from PIL import Image; Image.new('RGB',(400,400),(200,90,60)).save(T/'c.jpg')
def song(n,ext,*x):
  p=M/f'Album/{n}.{ext}'; p.parent.mkdir(exist_ok=True); subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',f'sine=frequency={200+n*50}:duration=5',*x,'-metadata',f'title=Track {n}','-metadata','artist=Tester','-metadata','album=Album','-metadata',f'track={n}',str(p)],check=True)
song(1,'mp3'); song(2,'flac'); song(3,'m4a'); song(4,'m4a','-c:a','alac'); song(5,'opus'); song(6,'wav'); import shutil; shutil.copy(T/'c.jpg',M/'Album/cover.jpg'); (M/'Album/1.lrc').write_text('\n'.join(f'[00:0{i}.00]Invented line {i}' for i in range(5)))
os.environ.update(no_proxy='127.0.0.1,localhost',NO_PROXY='127.0.0.1,localhost')
env=dict(os.environ,HOME=str(H),CRATE_DATA=str(T/'data'),CRATE_PORT='27202'); lg=open(T/'log','w'); app=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=env,stderr=lg); U='http://127.0.0.1:27202/'
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i)
o=Options(); o.binary_location='/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'; o.add_argument('--automation'); d=webdriver.WebKitGTK(options=o,service=Service('/usr/bin/WebKitWebDriver')); d.set_window_size(1240,830)
js=lambda s:d.execute_script('return '+s)
def until(s,t=9):
  e=time.time()+t
  while time.time()<e:
    if js(s): return True
    time.sleep(.1)
  return False
try:
  d.get(U); ok('page starts in WebKit',until('typeof SONGS!="undefined"&&SONGS.length==6',20)); print(js('navigator.userAgent'))
  js('(window.ERR=[],addEventListener("error",e=>ERR.push(e.message)),1)'); until('!!document.querySelector("#view .tile,#view .spine")',15); ok('asks for a language',until('!!document.querySelector(".langs")')); d.find_element(By.CSS_SELECTOR,'[data-code=en]').click(); time.sleep(.5); d.find_element(By.CSS_SELECTOR,'#view .tile,#view .spine').click(); until('!!document.querySelector("#view .go")',8); d.find_element(By.CSS_SELECTOR,'#view .go').click()
  ok('MP3 plays',until('P.playing&&nowPos()>800&&P.dur>4500')); d.save_screenshot('/tmp/dshots/wk1.png')
  d.find_element(By.CSS_SELECTOR,'#mini [data-act=lyrics]').click(); ok('lyrics follow',until('/line [1-4]/.test($("#lyr .on")?.textContent)')); d.save_screenshot('/tmp/dshots/wk2.png')
  ok('next song starts by itself',until('P.i==1&&P.playing&&nowPos()>500',12),js('JSON.stringify([P.i,P.playing,nowPos()])'))
  for n,k in ((3,'AAC'),(4,'Apple Lossless'),(5,'Opus'),(6,'WAV')): js(f'ACT.row({{l:"x",i:0}},ROWS.x={{songs:[SONGS.find(s=>s.key.includes("/{n}."))]}})'); ok(k+' plays',until(f'cur().key.includes("/{n}.")&&P.playing&&nowPos()>400&&P.dur>4000'),js('JSON.stringify([P.playing,nowPos(),P.dur])'))
  js('Native.player("seek","3000")'); ok('seeking',until('nowPos()>=3000&&nowPos()<4900')); js('ACT.toggle()'); time.sleep(.3); a=js('nowPos()'); time.sleep(.4); ok('pausing',js('nowPos()')==a)
  # a format the browser refuses is asked for again as FLAC
  js('(window.OLD=HTMLMediaElement.prototype.load,1)'); (M/'Album/7.mka').write_bytes(b''); subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=duration=5','-c:a','ac3','-metadata','title=Odd','-f','matroska',str(T/'x.mka')],check=True)
  r=urlopen(U+'audio/%d?convert'%js('SONGS.find(s=>s.track==5).id')); ok('conversion on request',r.read(4)==b'fLaC')
  # the cassette, winding and turning
  js('(playSongs([SONGS.find(s=>s.key.includes("/1."))],0,null,false),setLook({now:"cassette",spin:true}),go("lyrics"),1)'); time.sleep(1); H2='(()=>{const m=new DOMMatrix(getComputedStyle(document.querySelector(".lyart .hb")).transform);return Math.atan2(m.b,m.a)})()'; W2='[...document.querySelectorAll(".lyart .pk")].map(e=>parseFloat(getComputedStyle(e).width))'; h0,w0=js(H2),js(W2); d.save_screenshot('/tmp/dshots/wk-tape.png'); time.sleep(1.4); h1,w1=js(H2),js(W2); ok('the tape turns and winds',h0!=h1 and w1[0]<w0[0] and w1[1]>w0[1],[h0,h1,w0,w1])
  js('(LOOK.lib="cassette",local.set("tab","albums"),go("library"),1)'); time.sleep(.6); d.save_screenshot('/tmp/dshots/wk-shelf.png'); js('(LOOK.lib="covers",1)')
  # the disc beside the lyrics, spinning, in this engine too
  js('(playSongs([SONGS.find(s=>s.key.includes("/1."))],0,null,false),setLook({now:"vinyl",spin:true}),go("lyrics"),1)'); time.sleep(1.6); A='(()=>{const m=new DOMMatrix(getComputedStyle(document.querySelector(".lyart .rot")).transform);return Math.atan2(m.b,m.a)})()'; x=js(A); time.sleep(.3); ok('record spins beside the lyrics',abs(js(A)-x)>.03); d.save_screenshot('/tmp/dshots/wk-vinyl.png')
  js('(setSound({auto:true}),1)'); ok('songs can be measured in this engine',until('SONGS.every(s=>MIX[s.key])',25),js('Object.keys(MIX).length')); js('(setLook({now:"covers"}),1)')
  for p in ('home','library'): js(f'go("{p}")'); time.sleep(.6); d.save_screenshot(f'/tmp/dshots/wk-{p}.png')
  js('(newDesign([...ALBUMS.values()][0]),1)'); ok('vinyl design draws',until('!!$("#vdc")',5)); time.sleep(.8); d.save_screenshot('/tmp/dshots/wk-design.png'); js('(saveDesign(),1)'); ok('and saves',until('designs().length==1',8)); js('(setLook({now:"vinyl",spin:true}),playSongs([[...ALBUMS.values()][0].songs[0]],0,null,false),go("lyrics"),1)'); time.sleep(1.2); d.save_screenshot('/tmp/dshots/wk-vinyl.png')
  js('(window.G=0,pack("n",{of:tag(SONGS[0]),x:"hello",m:5,by:"Jo"}).then(takeText).then(v=>{window.G=v}),1)'); ok('a friend’s note opens',until('window.G===true',6)); js('(noteCard(loose()[0].id),1)'); time.sleep(1); d.save_screenshot('/tmp/dshots/wk-card.png')
  # 3D sound, judged by a recording of what reaches the speakers
  import numpy as np
  def heard(secs=1.6):
    r=subprocess.run(['timeout',str(secs),'parec','-d','v.monitor','--format=float32le','--rate=44100','--channels=2'],capture_output=True).stdout; x=np.frombuffer(r[:len(r)//8*8],'<f4').reshape(-1,2)[8000:]; return float(np.sqrt((x**2).mean())) if len(x) else 0, (lambda y:len(np.split(y,np.where(np.diff(y)>500)[0]+1)) if len(y) else 0)(np.where(np.abs(np.diff(x,4,axis=0)).max(1)>.003)[0]), [round(float(v),3) for v in np.sqrt((x**2).mean(0))] if len(x) else [0,0]
  subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=frequency=330:duration=60','-af','pan=stereo|c0=c0|c1=0*c0','-metadata','title=Long','-metadata','album=Z','-metadata','artist=T',str(M/'Album/8.mp3')],check=True); js('(ACT.rescan&&ACT.rescan({}),1)'); until('SONGS.some(s=>s.title=="Long")',15)
  js('(setSound({mode:"off"}),playSongs([SONGS.find(s=>s.title=="Long")],0,null,false),1)'); until('P.playing&&nowPos()>800'); L={'before':heard(4)}
  until('!measuring',40); js('(settings(),1)'); time.sleep(.5)
  for m in ('room','wide','orbit','off'): d.find_element(By.CSS_SELECTOR,f'#space [data-m={m}]').click(); time.sleep(3); L[m]=heard(4)
  print({k:(round(v[0],3),round(v[1],4),v[2]) for k,v in L.items()}); ok('and it really is 3D: the other ear hears it too',L['off'][2][1]<.002 and all(L[m][2][1]>.004 for m in('room','wide','orbit')),L); ok('3D sound is heard, and as loud',L['before'][0]>.02 and all(.6<v[0]/L['before'][0]<1.7 for v in L.values()),L); ok('without clicks or gaps',all(v[1]<=1 for v in L.values()),L); js('(Native.volume(.25),1)'); time.sleep(.4); v=heard()[0]; ok('volume works through it',.15<v/L['off'][0]<.4,v/L['off'][0]); js('(Native.volume(1),closeSheet(),1)')
  # pitch and the equalizer, by the note that reaches the speakers: 330 at first
  def note():
    r=subprocess.run(['timeout','1.6','parec','-d','v.monitor','--format=float32le','--rate=44100','--channels=2'],capture_output=True).stdout; x=np.frombuffer(r[:len(r)//8*8],'<f4').reshape(-1,2)[8000:].mean(1); x=x[-44100:]; X=np.abs(np.fft.rfft(x*np.hanning(len(x)))); return float(np.argmax(X[40:3000])+40)*44100/len(x),float(np.sqrt((x**2).mean()))
  def tone(o,secs=1.5): js('(Native.player("seek","0"),closeSheet(),Object.assign(TONE.state,%s),TONE.acts["tone-speed"]({n:%s}),closeSheet(),1)'%(json.dumps(o),o.get('speed',1))); time.sleep(secs); return note()
  N={k:tone(o) for k,o in {'as it is':dict(pitch=0),'+5':dict(pitch=5),'-7':dict(pitch=-7),'eq':dict(pitch=0,eq=True,g=[0,0,0,0,0]),'cut':dict(pitch=0,eq=True,g=[-12,-12,-12,0,0]),'fast':dict(pitch=0,eq=False,speed=1.5),'record':dict(link=True,speed=1.5)}.items()}; print({k:[round(v[0],1),round(v[1],3)] for k,v in N.items()})
  want={'as it is':330,'+5':330*2**(5/12),'-7':330*2**(-7/12),'eq':330,'fast':330,'record':495}; ok('pitch, speed and the equalizer in this engine',all(abs(N[k][0]/w-1)<.02 for k,w in want.items()) and N['cut'][1]<N['eq'][1]*.5,N); js('(TONE.acts["tone-reset"](),closeSheet(),1)')
  # the lyric translator: its engine starts, and downloads can be kept
  js('''(async()=>{const T=WORDS_IN.test;window.WI=[];try{const b=await(await fetch("bergamot.wasm")).arrayBuffer(),h=await T.sha(new TextEncoder().encode("abc").buffer);WI.push(h==="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");WI.push((await T.onSide({sha:new TextEncoder().encode("abc").buffer}))===h);await T.onSide({wasm:b},[b]);WI.push((await T.onSide({has:1}))[0]);await new Promise((ok,no)=>{const r=indexedDB.open("try",1);r.onupgradeneeded=()=>r.result.createObjectStore("f");r.onerror=no;r.onsuccess=()=>{const t=r.result.transaction("f","readwrite");t.objectStore("f").put(new ArrayBuffer(2e7),"k");t.oncomplete=ok;t.onerror=no}});WI.push(true)}catch(e){WI.push(String(e))}})(),1'''); until('WI.length>=4||WI.some(x=>x!==true)',30); ok('the lyric translator starts',js('WI')==[True]*4,js('WI'))
  print('errors',js('ERR'))
finally: d.quit(); app.terminate()
print(open(T/'log').read()[-400:]); print('FAILED' if fails else 'ALL PASSED')
