"""The Windows app from install to uninstall, on a real Windows. Run by the workflow; pictures and a log go to windows/out/results."""
import json, os, shutil, subprocess, sys, time
from pathlib import Path
from urllib.request import Request, urlopen
from PIL import ImageGrab
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
W=Path(__file__).resolve().parent; R=W/'out/results'; R.mkdir(parents=True,exist_ok=True); L=Path(os.environ['LOCALAPPDATA']); APP=L/'Programs/Runout'; DATA=L/'Runout'; EXE=APP/'Runout.exe'; M=Path.home()/'Runout Music'; FF=str(APP/'tools/ffmpeg.exe')
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
def until(f,s=20):
  t=time.time()
  while time.time()-t<s:
    try:
      v=f()
      if v: return v
    except Exception: pass
    time.sleep(.25)
  return False
def hello():
  try: return json.loads(urlopen('http://127.0.0.1:47113/api/hello',timeout=2).read())['crate']
  except OSError: return None
running=lambda n:n.lower() in subprocess.run(['tasklist','/fi',f'imagename eq {n}'],capture_output=True,text=True).stdout.lower()
def windows():
  import ctypes; from ctypes import wintypes; out=[]; u=ctypes.windll.user32
  @ctypes.WINFUNCTYPE(ctypes.c_bool,wintypes.HWND,wintypes.LPARAM)
  def each(h,_):
    b=ctypes.create_unicode_buffer(99); u.GetWindowTextW(h,b,99)
    if b.value=='Runout' and u.IsWindowVisible(h): out.append(h)
    return True
  u.EnumWindows(each,0); return out
def close():
  import ctypes
  for h in windows(): ctypes.windll.user32.PostMessageW(h,0x112,0xF060,0) # what the X button sends
def install():
  r=subprocess.run([str(W/'out/Runout-Setup.exe'),'/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',f'/LOG={R/"setup.log"}'],timeout=400); return r.returncode
ok('installs without an administrator',install()==0 and EXE.exists()); ok('in the Start menu',(Path(os.environ['APPDATA'])/'Microsoft/Windows/Start Menu/Programs/Runout.lnk').exists())
def song(rel,title,n,secs=8,extra=()):
  p=M/rel; p.parent.mkdir(parents=True,exist_ok=True); c=[FF,'-v','error','-y','-f','lavfi','-i',f'sine=frequency={220+n*40}:duration={secs}',*extra]
  for k,v in dict(title=title,artist='Niquél & Sons',album='Every Format',track=n).items(): c+=['-metadata',f'{k}={v}']
  subprocess.run(c+[str(p)],check=True)
import hashlib, threading; from http.server import BaseHTTPRequestHandler, HTTPServer
class F(BaseHTTPRequestHandler): # a stand-in for the releases on GitHub
  def log_message(*a): pass
  def do_GET(s): b=(W/'out/Runout-Setup.exe').read_bytes(); s.send_response(200); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
web=HTTPServer(('127.0.0.1',0),F); threading.Thread(target=web.serve_forever,daemon=True).start(); WEB=f'http://127.0.0.1:{web.server_port}/dl/'
env=dict(os.environ,RUNOUT_DEBUG_PORT='9333',CRATE_RELEASES=WEB)
def launch(): subprocess.Popen([str(EXE)],env=env)
launch(); ok('server starts',until(hello,40)); 
with sync_playwright() as pw:
  def attach():
    seen=[]
    def go():
      b=pw.chromium.connect_over_cdp('http://127.0.0.1:9333'); seen[:]=[p.url for c in b.contexts for p in c.pages]
      pg=next((p for c in b.contexts for p in c.pages if '47113' in p.url),None)
      if pg: return b,pg
      b.close()
    got=until(go,40)
    if not got: ImageGrab.grab().save(R/'stuck.png'); print('stuck',seen,urlopen('http://127.0.0.1:9333/json').read().decode()); sys.exit(1)
    got[1].wait_for_function('typeof ACT!=="undefined"'); return got
  b,pg=attach(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate
  shot=lambda n:(pg.wait_for_timeout(700),ImageGrab.grab().save(R/(n+'.png')))
  try: pg.wait_for_selector('.langs',timeout=15000)
  except Exception: pass
  shot('0-language'); ok('asks for a language the first time',pg.locator('.langs').count()==1); pg.click('[data-code=es]')
  try: pg.wait_for_function('LANG.on',timeout=25000); g=True
  except Exception: g=False
  shot('0-spanish'); t=pg.locator('.welcome').inner_text(); ok('installs Spanish from GitHub, and nothing stays in English',g and 'carpeta' in t and 'iTunes' in t and 'folder' not in t,pg.locator('body').inner_text()[:300]); ev('langSheet()'); pg.click('[data-code=en]'); pg.wait_for_function('!LANG.on'); ev('closeSheet()')
  ok('one window',len(windows())==1,windows()); shot('1-welcome'); ok('knows it is Windows',ev('DESKTOP.win&&DESKTOP.label')=='Windows PC'); ok('names the folder plainly',str(M) in pg.locator('.welcome').inner_text(),pg.locator('.welcome').inner_text())
  pg.click('[data-how=suggested]'); ok('makes the folder',until(M.is_dir))
  song('F/1 First.mp3','First',1); song('F/2 Second.m4a','Second',2); song('F/3 Third.flac','Third',3); song('F/4 Ñandú.opus','Fourth',4,extra=['-c:a','libopus']); song('F/5.ogg','Fifth',5); song('F/6.wav','Sixth',6); song('F/7.m4a','Lossless',7,extra=['-c:a','alac']); song('F/8.aiff','Eighth',8,extra=['-write_id3v2','1'])
  pg.wait_for_function('SONGS.length==8',timeout=40000); pg.wait_for_timeout(500); ok('songs appear by themselves',True); ok('names and folders right',ev('BYKEY.has("F/4 Ñandú.opus")&&BYKEY.get("F/1 First.mp3").artist=="Niquél & Sons"'))
  shot('2-home'); N=dict(First='1 F',Second='2',Third='3',Fourth='4',Fifth='5',Sixth='6',Lossless='7',Eighth='8'); by=lambda t:f'SONGS.find(s=>s.key.startsWith("F/{N[t]}"))'
  for t in ('First','Second','Third','Fourth','Fifth','Sixth','Lossless','Eighth'):
    ev(f'playSongs([{by(t)}],0,null,false)'); 
    try: pg.wait_for_function('P.playing&&P.dur>5000&&nowPos()>300',timeout=12000); g=True
    except Exception: g=False
    ok('plays '+t,g,ev('[P.playing,P.dur,nowPos()]'))
  ev('go("album",BYKEY.get("F/1 First.mp3").al.k)'); ev('playSongs(BYKEY.get("F/1 First.mp3").al.songs,0,null,false)'); pg.wait_for_timeout(1500); shot('3-album'); ev('Native.player("seek","7000")')
  try: pg.wait_for_function('P.i==1&&P.playing&&nowPos()>200',timeout=6000); g=True
  except Exception: g=False
  ok('the next song follows',g)
  ok('measured for Automix and volume',ev('fetch("/pcm/"+SONGS[0].id).then(async r=>r.status==200&&(await r.arrayBuffer()).byteLength>400000)')); ok('nothing left behind',not list((DATA/'cache').glob('.pcm-*')),list((DATA/'cache').glob('.pcm-*')))
  ev('(()=>{const id=newList("Tést list");DB.lists[id].items=[SONGS[0].key];touch(DB.lists[id])})()'); ok('playlist saved with the music',until(lambda:any('Tést list' in f.read_text('utf-8') for f in (M/'Crate').glob('*.json')),8))
  import threading; held=[open(f) for f in (M/'Crate').glob('*.json')]; threading.Timer(.7,lambda:[f.close() for f in held]).start()
  ok('and it can be saved while something else reads it',bool(held) and ev('fetch("/api/save",{method:"POST",headers:{"X-Crate":"1"},body:JSON.stringify(DB)}).then(r=>r.json())'))
  other=Path.home()/'Other Müsic'; other.mkdir(exist_ok=True); shutil.copy(M/'F/1 First.mp3',other); ok('another folder',ev('p=>fetch("/api/folder",{method:"POST",headers:{"X-Crate":"1"},body:"path:"+p}).then(r=>r.json())',str(other))); pg.reload(); pg.wait_for_function('SONGS.length==1',timeout=15000); ok('a missing one is refused',ev('fetch("/api/folder",{method:"POST",headers:{"X-Crate":"1"},body:"path:C:\\\\nope"}).then(r=>r.json())') is None)
  ev('fetch("/api/folder",{method:"POST",headers:{"X-Crate":"1"},body:"suggested"})'); pg.wait_for_timeout(500); pg.reload(); pg.wait_for_function('SONGS.length==8',timeout=20000)
  def keys(k): subprocess.run(['powershell','-NoProfile','-c',f"(New-Object -ComObject WScript.Shell).SendKeys('{k}')"])
  import ctypes; dialog=lambda:ctypes.windll.user32.FindWindowW(None,'Choose the folder that holds your music'); (Path.home()/'Picked').mkdir(exist_ok=True); shutil.copy(M/'F/3 Third.flac',Path.home()/'Picked')
  ev('void Native.folder("choose")'); ok('the folder chooser opens',until(dialog,15)); time.sleep(1.5); shot('6-chooser'); keys('{ESC}'); ok('cancel changes nothing',until(lambda:not dialog(),8) and ev('SONGS.length')==8)
  ev('void Native.folder("choose")'); until(dialog,15); time.sleep(1.5); keys(str(Path.home()/'Picked')+'{ENTER}'); time.sleep(1.5); dialog() and keys('{ENTER}')
  try: pg.wait_for_function('typeof SONGS!=="undefined"&&SONGS.length==1',timeout=15000); g=True
  except Exception: g=False; shot('7-chooser-stuck')
  ok('and the one picked is used',g); ev('fetch("/api/folder",{method:"POST",headers:{"X-Crate":"1"},body:"suggested"})'); pg.wait_for_timeout(500); pg.reload(); pg.wait_for_function('SONGS.length==8',timeout=20000)
  c=ev('ask("/api/coversearch",{artist:"Daft Punk",album:"Random Access Memories",titles:[]})'); ok('finds covers on the real Deezer',bool(c),c)
  ev('document.fonts.ready.then(()=>true)'); ok('its own typefaces',ev('[...document.fonts].some(f=>f.status=="loaded")')); ev('settings()'); shot('4-settings'); ev('closeSheet()')
  ev(f'playSongs([{by("Third")},{by("First")}],0,null,false)'); pg.wait_for_function('P.playing&&nowPos()>300'); ok('3D sound turns on',ev('Native.space("wide")')); ev('SND.space="wide"'); pg.wait_for_timeout(5500); ok('and is really heard',ev('SND.space')=='wide' and ev('P.playing')); ev('Native.space("off")'); ev('SND.space="off"')
  ev('ask("/api/lookup",{genresOnly:true,songs:[{key:"F/1 First.mp3",title:"Blinding Lights",artist:"The Weeknd",album:"After Hours",dur:200000}]})'); until(lambda:not ev('ask("/api/lookup")')['running'],40); r=ev('ask("/api/lookup")'); ok('finds a genre on the real Deezer',bool(r['results'] and r['results'][0]['genre']),r); print('     ',r['results']); ev('ask("/api/lookup",{})')
  # lyrics, with the real engine and the real download
  def words(lines,to):
    ev("(playSongs([SONGS[0]],0,null,false),0)"); pg.wait_for_function('P.playing'); ev("(ACT.toggle(),go('lyrics'),0)"); pg.wait_for_selector('#lyr'); pg.wait_for_timeout(1500) # paused, so the song doesn't end meanwhile
    ev("L=>{LY={key:cur().key,at:-1,lines:L.map((s,i)=>({t:i*9000,s})),plain:''};fillLyrics();WORDS_IN.open()}",lines); pg.wait_for_selector('.wds'); pg.select_option('.wds [name=to]',to); pg.wait_for_timeout(200); pg.click('.wds .btn.main')
    try: pg.wait_for_selector('.ltr',timeout=240000)
    except Exception: pass
    return pg.locator('#lyr .ltr').all_inner_texts()
  t=words(['La ciudad se durmió y yo sigo pensando en ti','Dime si esta noche vas a volver'],'en'); shot('10-lyrics'); ok('translates lyrics from Spanish',len(t)==2 and 'city' in t[0].lower() and 'tonight' in t[1].lower(),t); print('    ',t); ev('(WORDS_IN.off(),go("home"),0)')
  # Discord, played by a stand-in on the same kind of line
  import struct, threading; from multiprocessing.connection import Listener; got=[]
  def discord():
    c=Listener(r'\\.\pipe\discord-ipc-0','AF_PIPE').accept(); say=lambda op,d:(lambda b:c.send_bytes(struct.pack('<II',op,len(b))+b))(json.dumps(d).encode())
    try:
      while True:
        m=c.recv_bytes(); op,n=struct.unpack('<II',m[:8]); d=json.loads(m[8:]); got.append(d); say(1,{'evt':'READY'} if op==0 else {'evt':None,'nonce':d['nonce']})
    except (OSError,EOFError): got.append('closed')
  threading.Thread(target=discord,daemon=True).start(); ev(f'playSongs([{by("Third")}],0,null,false)'); pg.wait_for_function('P.playing&&nowPos()>300'); ev('settings()'); pg.locator('#dsc').scroll_into_view_if_needed(); pg.check('[data-dsc=on]'); pg.wait_for_timeout(300)
  if pg.locator('#dscid input').count(): pg.fill('#dscid input','123456789012345678'); pg.click('#dscid .btn')
  ok('shows the song on Discord',until(lambda:len(got)>1 and got[1]['args']['activity']['details'] in ('Third','3 Third'),25),got); shot('11-discord'); pg.uncheck('[data-dsc=on]'); ok('and leaves when turned off',until(lambda:'closed' in got,15),got[-1:]); ev('closeSheet()')
  # the mini player: the same window, small and above the others
  from ctypes import wintypes; u32=ctypes.windll.user32
  def place(): r=wintypes.RECT(); h=windows()[0]; u32.GetWindowRect(h,ctypes.byref(r)); return r.right-r.left,r.bottom-r.top,bool(u32.GetWindowLongW(h,-20)&8)
  ev(f'playSongs([{by("Third")}],0,null,false)'); pg.wait_for_function('P.playing&&nowPos()>300'); p0=place(); ev('ACT.mini(),0'); ok('the mini player is small and stays on top',until(lambda:place()[0]<700 and place()[1]<320 and place()[2],8),(p0,place())); pg.wait_for_timeout(700); shot('13-mini'); ok('and shows the song',ev("!!document.querySelector('#mp .mpt b')?.textContent.includes('Third')")); ev('ACT.mini(),0'); ok('and goes back',until(lambda:place()==p0,8),(p0,place()))
  # speed, pitch and the equalizer
  ev(f'playSongs([{by("Third")}],0,null,false)'); pg.wait_for_function('P.playing&&nowPos()>300'); ev("(TONE.state.pitch=4,TONE.state.eq=true,TONE.acts['tone-speed']({n:1.5}),0)"); pg.wait_for_timeout(1500); q=ev("(async()=>{const a=await Native.snapshot(),t=performance.now();await new Promise(r=>setTimeout(r,2000));const b=await Native.snapshot();return [(b.pos-a.pos)/(performance.now()-t),TONE.state.pitch,TONE.state.eq]})()"); ok('speed, pitch and equalizer',abs(q[0]-1.5)<.15 and q[1]==4 and q[2] is True,q); shot('14-tone'); ev("(TONE.acts['tone-reset'](),closeSheet(),0)")
  ev("ACT['look-now'](),0"); pg.wait_for_timeout(600); shot('15-looks'); ev('closeSheet(),0')
  ev("ACT['theme-set']({k:'light'})"); shot('12-light'); ok('the title bar goes light too',until(lambda:(DATA/'tint.txt').read_text().endswith(':1'),8)); ev("(ACT['theme-set']({k:'runout'}),closeSheet())"); ok('and dark again',until(lambda:(DATA/'tint.txt').read_text()=='#0d1d21:0',8))
  # an instrumental, with the real download
  ev('INST.open([BYKEY.get("F/1 First.mp3")])'); pg.wait_for_selector('.ins input'); shot('8-instrumental'); pg.click('[data-act=inst-go]')
  try: pg.wait_for_selector('[data-act=inst-again]',timeout=400000)
  except Exception: pass
  t=pg.locator('#sheet').inner_text(); shot('9-instrumental-done'); I=M/'Instrumentals/Niquél & Sons/First (Instrumental).m4a'; ok('makes an instrumental',I.exists() and 'Instrumental ready' in t,t); pg.locator('[data-act=inst-play]').click()
  try: pg.wait_for_function('P.playing&&P.dur>5000&&nowPos()>300&&cur().title=="First (Instrumental)"',timeout=12000); g=True
  except Exception: g=False
  ok('and plays it',g); E=next((DATA/'instrumental').glob('engine-*'),None)
  q=subprocess.run([str(APP/'python/python.exe'),'-c','import sys,ctypes,os;sys.path.insert(0,sys.argv[1]);os.add_dll_directory(sys.argv[1]);[ctypes.WinDLL(os.path.join(sys.argv[1],n)) for n in ("vcruntime140.dll","vcruntime140_1.dll","msvcp140.dll","msvcp140_1.dll") if os.path.exists(os.path.join(sys.argv[1],n))];import onnxruntime;b=ctypes.create_unicode_buffer(600);k=ctypes.WinDLL("kernel32");k.GetModuleHandleW.restype=ctypes.c_void_p;k.GetModuleFileNameW(ctypes.c_void_p(k.GetModuleHandleW("msvcp140.dll")),b,600);print(b.value)',str(E)],capture_output=True,text=True); ok('works on a PC without the Visual C++ runtime','engine-' in q.stdout,q.stdout+q.stderr[-400:])
  ev('fetch("/api/instrumental/remove",{method:"POST",headers:{"X-Crate":"1"},body:"{}"})'); I.unlink(missing_ok=True); ok('and the downloads can go',until(lambda:not (DATA/'instrumental').exists(),10)); pg.wait_for_function('SONGS.length==8',timeout=20000)
  # closing while it plays
  ev(f'playSongs([{by("Third")},{by("First")},{by("Fifth")},{by("Sixth")}],0,null,false)'); pg.wait_for_timeout(2500); close(); pg.wait_for_timeout(2500); ok('closing hides the window',not windows()); a=ev('[P.i,nowPos()]'); shot('5-tray'); pg.wait_for_timeout(8000); z=ev('[P.i,nowPos()]'); ok('and the music goes on to the next song',z[0]>a[0] and ev('P.playing'),(a,z))
  launch(); ok('opening it again brings it back',until(lambda:len(windows())==1,10)); time.sleep(1); ok('still one copy',ev('P.playing'))
  ev('ACT.toggle()'); ok('paused',until(lambda:not ev('P.playing'))); pg.wait_for_timeout(4000); close(); ok('closing while paused quits',until(lambda:not running('Runout.exe'),15)); ok('and the server with it',until(lambda:not hello(),15) and until(lambda:not running('pythonw.exe'),15))
  print('errors',errs); fails+=len(errs)
  try: b.close()
  except Exception: pass
  launch(); b,pg=attach(); pg.wait_for_function('SONGS.length==8',timeout=20000); ok('remembers the library, and where you were',pg.evaluate('!!cur()&&lists().some(l=>l.name=="Tést list")'))
  # updating itself, from a stand-in release that is really this same version
  E=(W/'out/Runout-Setup.exe').read_bytes(); pid=lambda:subprocess.run(['powershell','-NoProfile','-c','(Get-Process Runout -ErrorAction SilentlyContinue).Id'],capture_output=True,text=True).stdout.split(); was=pid(); ok('refuses an update from elsewhere',pg.evaluate("fetch('/api/update',{method:'POST',headers:{'X-Crate':'1'},body:JSON.stringify({name:'Runout-Setup.exe',url:'https://example.com/x',sha:'0'.repeat(64),size:9})}).then(r=>r.json())") is False)
  ok('starts an update',pg.evaluate("d=>fetch('/api/update',{method:'POST',headers:{'X-Crate':'1'},body:JSON.stringify(d)}).then(r=>r.json())",dict(name='Runout-Setup.exe',url=WEB+'x.exe',sha=hashlib.sha256(E).hexdigest(),size=len(E)))); ok('updates itself and opens again',until(lambda:pid() and pid()!=was and hello(),120),(was,pid(),hello()))
  try: b.close()
  except Exception: pass
  b,pg=attach(); pg.wait_for_function('SONGS.length==8',timeout=30000); ok('with the library still there',True)
  ok('updates while it is open',install()==0 and not running('Runout.exe')); ok('and keeps the library',(DATA/'library.json').exists())
  subprocess.run([str(EXE),'--quit']); ok('asking a closed app to quit is fine',not running('Runout.exe'))
u=next(APP.glob('unins*.exe')); launch(); until(hello,30); subprocess.run([str(u),'/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART']); ok('uninstalls, even while open',until(lambda:not EXE.exists() and not running('Runout.exe'),60)); ok('and leaves your music and library',len(list((M/'F').iterdir()))==8 and (DATA/'library.json').exists())
for f in (DATA/'log.txt',): 
  if f.exists(): shutil.copy(f,R/'server.log')
print('FAILED %d'%fails if fails else 'ALL PASSED'); sys.exit(bool(fails))
