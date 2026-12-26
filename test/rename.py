"""The music folder gets renamed, and the folder picker."""
import os,json,time,shutil,subprocess,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
PY=os.environ.get('PY',sys.executable); PK=Path('/home/claude/runout-mac'); T=Path(tempfile.mkdtemp()); H=T/'home'; A=H/'Crate Music'; B=H/'Runout Music'; (A/'Al').mkdir(parents=True); (T/'bin').mkdir(); fails=0
def ok(n,c,x=''):
    global fails; fails+=not c; print('ok  ' if c else 'FAIL',n,'' if c else x)
for i in range(3): subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=300:duration=3','-metadata',f'title=Song {i}','-metadata','artist=Ann','-metadata','album=Al',str(A/f'Al/{i}.mp3')],check=True)
D=T/'data'; D.mkdir(); (D/'config.json').write_text(json.dumps({'folder':str(A),'device':'mac-1'}))
# like the real one: an error if told to begin somewhere that isn't there, 1 and -128 for Cancel
(T/'bin/osascript').write_text(f'#!/bin/sh\nfor a; do l=$a; done\n[ -d "$l" ] || {{ echo "execution error: File not found. (-43)" >&2; exit 1; }}\n[ -f {T}/cancel ] && {{ echo "User canceled. (-128)" >&2; exit 1; }}\n[ -f {T}/broken ] && {{ echo "no window server" >&2; exit 1; }}\necho "{H}/Other/"\n'); (T/'bin/osascript').chmod(0o755)
env=dict(os.environ,HOME=str(H),CRATE_DATA=str(D),CRATE_PORT='27230',CRATE_QUIET='1',PATH=str(T/'bin')+':'+os.environ['PATH'])
def serve():
    p=subprocess.Popen([PY,'-c',f'import sys;sys.argv=["runout.py","serve"];sys.path.insert(0,{str(PK)!r});import runout;runout.MAC=True;runout.serve()'],env=env,stdout=open(T/'log','a'),stderr=subprocess.STDOUT); time.sleep(1.5); return p
srv=serve(); U='http://127.0.0.1:27230/'
with sync_playwright() as pw:
  b=pw.chromium.launch(); pg=b.new_page(viewport={'width':1280,'height':800}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); ev=pg.evaluate
  pg.goto(U); pg.wait_for_function('SONGS.length==3',timeout=9000); ev('DB.likes[SONGS[0].key]={on:1,u:Date.now()},DB.notes["s:"+SONGS[0].key]={text:"hi",made:1,u:Date.now()},save(true)'); pg.wait_for_timeout(1200); ok('data in the folder',any((A/'Crate').glob('*.json')))
  A.rename(B); ev('Native.rescan()'); pg.wait_for_timeout(1500); pg.goto(U); pg.wait_for_function('SONGS.length==3',timeout=9000); ok('follows the rename while running',ev('DESK.folder')==str(B),ev('DESK.folder')); ok('notes stay',ev('noteOf("s:"+SONGS[0].key)')=='hi'); ok('remembered',json.loads((D/'config.json').read_text())['folder']==str(B)); ok('no stray old folder',not A.exists())
  srv.terminate(); srv.wait(); (D/'config.json').write_text(json.dumps({'folder':str(A),'device':'mac-1'})); srv=serve(); pg.goto(U); pg.wait_for_function('SONGS.length==3',timeout=9000); ok('and from a fresh start',ev('DESK.folder')==str(B))
  # a folder that's gone, with nothing to follow
  srv.terminate(); srv.wait(); (D/'config.json').write_text(json.dumps({'folder':str(H/'Gone'),'device':'mac-1'})); (H/'Other').mkdir(); srv=serve(); pg.goto(U); pg.wait_for_selector('.empty'); pg.screenshot(path='/tmp/dshots/gone.png'); ok('offers the usual folder',pg.locator('.empty').get_by_text('Use ~/Runout Music').count()==1)
  (T/'cancel').touch(); pg.locator('.empty').get_by_text('Choose another folder').click(); pg.wait_for_timeout(600); ok('Cancel changes nothing, quietly',ev('DESK.folder')==str(H/'Gone') and 'picker' not in pg.locator('#toast').inner_text()); (T/'cancel').unlink()
  (T/'broken').touch(); pg.locator('.empty').get_by_text('Choose another folder').click(); pg.wait_for_timeout(600); ok('a broken picker says so','picker' in pg.locator('#toast').inner_text()); (T/'broken').unlink()
  pg.locator('.empty').get_by_text('Choose another folder').click(); pg.wait_for_timeout(1500); ok('the picker works with the old folder gone',ev('DESK.folder')==str(H/'Other'),ev('DESK.folder'))
  ev('settings()'); pg.screenshot(path='/tmp/dshots/setf.png'); pg.locator('#sheet').get_by_text('Use ~/Runout Music').click(); pg.wait_for_function('typeof SONGS!="undefined"&&SONGS.length==3',timeout=9000); ok('or one click in Settings',ev('DESK.folder')==str(B)); ev('settings()'); ok('which then goes away',pg.locator('#sheet').get_by_text('Use ~/Runout Music').count()==0)
  print('errors',errs); fails+=len(errs); b.close()
srv.terminate(); print('FAILED' if fails else 'ALL PASSED')
