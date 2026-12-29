"""Showing music on Discord, with a stand-in for the Discord app that speaks its protocol."""
import json, os, socket, struct, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Runout Music'; (M/'A').mkdir(parents=True); D=T/'data'; D.mkdir(); (D/'config.json').write_text(json.dumps({'folder':str(M),'device':'t'})); fails=0; port=27280
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
for n,t in (('1','First & last'),('2','二')): subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=300:d=60','-metadata','title='+t,'-metadata','artist=Odd Harbor','-metadata','album=Tide','-metadata','track='+n,str(M/'A'/(n+'.mp3'))],check=True)
asked=[]
class F(BaseHTTPRequestHandler):
  def log_message(*a): pass
  def do_GET(s): asked.append(s.path); b=json.dumps({'data':[{'title':'First & last','artist':{'name':'Odd Harbor'},'album':{'title':'Tide','cover_big':'https://cdn-images.dzcdn.net/x.jpg'}},{'title':'First & last','artist':{'name':'Somebody'},'album':{'title':'Tide','cover_big':'https://no'}}]}).encode(); s.send_response(200); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
web=ThreadingHTTPServer(('127.0.0.1',0),F); threading.Thread(target=web.serve_forever,daemon=True).start()
got=[]; shook=[]; live=[]; at=T/'run/app/com.discordapp.Discord'; at.mkdir(parents=True)
def discord():
  s=socket.socket(socket.AF_UNIX); s.bind(str(at/'discord-ipc-0')); s.listen()
  def talk(c):
    live.append(c)
    def rd(n):
      b=b''
      while len(b)<n:
        x=c.recv(n-len(b))
        if not x: raise OSError
        b+=x
      return b
    def say(op,d): b=json.dumps(d).encode(); c.sendall(struct.pack('<II',op,len(b))+b)
    try:
      while True:
        op,n=struct.unpack('<II',rd(8)); d=json.loads(rd(n))
        if op==0:
          shook.append(d['client_id'])
          if d['client_id']!='123456789012345678': say(2,{'code':4000,'message':'Invalid Client ID'}); c.close(); return
          say(1,{'cmd':'DISPATCH','evt':'READY','data':{}})
        elif op==1: say(3,{'x':1}); got.append(d); say(1,{'cmd':'SET_ACTIVITY','evt':None,'nonce':d['nonce']})
    except OSError: got.append('closed')
  def run():
    while True:
      try: c,_=s.accept()
      except OSError: return
      threading.Thread(target=talk,args=(c,),daemon=True).start()
  threading.Thread(target=run,daemon=True).start(); return s
log=open(T/'log','w'); srv=subprocess.Popen([PY,str(PK/'runout.py'),'serve'],env=dict(os.environ,HOME=str(H),CRATE_DATA=str(D),CRATE_PORT=str(port),XDG_RUNTIME_DIR=str(T/'run'),CRATE_DISCORD_WAIT='0.3',CRATE_DISCORD_ID=os.environ.get('OWN',''),CRATE_DEEZER=f'http://127.0.0.1:{web.server_port}'),stderr=log,stdout=log)
def until(f,t=15):
  e=time.time()+t
  while time.time()<e:
    if f(): return True
    time.sleep(.1)
  return False
last=lambda:[g for g in got if g!='closed'][-1]['args']['activity'] if [g for g in got if g!='closed'] else 0
time.sleep(1.5)
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':1280,'height':900}); er=[]; pg.on('pageerror',lambda e:er.append(str(e))); ev=pg.evaluate
  pg.goto(f'http://127.0.0.1:{port}/'); pg.wait_for_function('typeof SONGS!="undefined"&&SONGS.length==2',timeout=20000); ev('playSongs(SONGS.slice().sort((a,b)=>a.track-b.track),0,null,false)'); pg.wait_for_function('P.playing&&nowPos()>300'); s=discord(); time.sleep(2.5); ok('off until someone turns it on',not shook and not got)
  ev('settings()'); pg.locator('#dsc').scroll_into_view_if_needed(); pg.check('[data-dsc=on]'); pg.wait_for_selector('#dscid'); ok('says what it needs','application ID' in pg.locator('#dsc').inner_text()); pg.fill('#dscid input','999'); pg.click('#dscid .btn'); ok('a wrong number is said plainly',until(lambda:'doesn’t know' in pg.locator('#dsc').inner_text()),pg.locator('#dsc').inner_text()); pg.fill('#dscid input','123456789012345678'); pg.click('#dscid .btn')
  ok('connects',until(lambda:bool(last())),[shook,got]); a=last(); now=time.time()*1000; ok('the song, as listening',a and a['type']==2 and a['details']=='First & last' and a['state']=='Odd Harbor' and a['assets']['large_text']=='Tide' and 'logo.png' in a['assets']['large_image'],a); ok('with its time',a and a['timestamps']['start']<now<a['timestamps']['end'] and abs(a['timestamps']['end']-a['timestamps']['start']-60000)<300,a); ok('no lookup without being asked',not asked); ok('says so',until(lambda:'Connected' in pg.locator('#dsc').inner_text())); pg.screenshot(path='/tmp/dshots/discord.png')
  pg.check('[data-dsc=cover]'); ok('the cover, when asked',until(lambda:last() and 'dzcdn' in last()['assets']['large_image']),last()); ev('send("seek","30000")'); ok('follows a jump',until(lambda:last()['timestamps']['start']<time.time()*1000-28000),last())
  ev('send("next")'); ok('the next song, even with one letter',until(lambda:last()['details'].startswith('二') and len(last()['details'])==2),last()); ev('ACT.toggle()'); ok('gone while paused',until(lambda:last() is None),last()); ev('ACT.toggle()'); ok('and back',until(lambda:bool(last())))
  s.close(); os.unlink(at/'discord-ipc-0'); [c.close() for c in live]; [c.shutdown(2) for c in live if c.fileno()>0]; n=len(shook); time.sleep(1); s=discord(); ev('send("prev")'); ok('finds Discord again after it restarts',until(lambda:len(shook)>n),shook)
  n=got.count('closed'); pg.uncheck('[data-dsc=on]'); ok('turning it off leaves',until(lambda:got.count('closed')>n),got[-2:]); print('errors:',er); fails+=len(er); b.close()
srv.kill(); print((T/'log').read_text()[-500:]); print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
