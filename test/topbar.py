"""The "Top bar" part of Settings, in the real app with GNOME's real settings."""
import ast, json, os, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
PK=Path(os.environ.get('PK',Path(__file__).resolve().parents[2]/'runout-mac')); T=Path(tempfile.mkdtemp()); H=T/'home'; M=H/'Runout Music'; M.mkdir(parents=True); port=27260
env=dict(os.environ,HOME=str(H),XDG_DATA_HOME=str(H/'.local/share'),XDG_CONFIG_HOME=str(H/'.config'),CRATE_DATA=str(T/'data'),CRATE_PORT=str(port),XDG_CURRENT_DESKTOP='GNOME',GSETTINGS_BACKEND='keyfile')
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=frequency=300:duration=20','-metadata','title=Rock & <Roll>','-metadata','artist=Odd Harbor',str(M/'a.mp3')],check=True)
ID='runout@amejobo.github.io'; EXT=H/'.local/share/gnome-shell/extensions'/ID; bad=0
def ok(n,c,x=''):
  global bad; bad+=not c; print(('ok   ' if c else 'FAIL ')+n,'' if c else x)
def names(): return ast.literal_eval(subprocess.run(['gsettings','get','org.gnome.shell','enabled-extensions'],env=env,stdout=subprocess.PIPE,universal_newlines=True).stdout.replace('@as ',''))
subprocess.run(['gsettings','set','org.gnome.shell','enabled-extensions',"['other@one']"],env=env,check=True)
py=os.environ.get('PY',sys.executable); srv=subprocess.Popen([py,str(PK/'runout.py'),'serve'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
  for _ in range(60):
    try: urlopen(f'http://127.0.0.1:{port}/api/hello'); break
    except OSError: time.sleep(.1)
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(f'http://127.0.0.1:{port}/'); pg.wait_for_timeout(1500); pg.click('#sheet >> text=English') if pg.locator('#sheet >> text=English').count() else pg.keyboard.press('Escape'); pg.wait_for_timeout(700); pg.click('[data-how=suggested]',timeout=4000); pg.wait_for_timeout(500)
    pg.wait_for_timeout(1200); pg.keyboard.press('Escape'); pg.wait_for_timeout(600); pg.evaluate('settings()'); pg.wait_for_timeout(500); r=pg.locator('[data-act=topbar]'); ok('Settings offers the top bar',r.count()==1 and 'Show the song' in r.inner_text()); r.scroll_into_view_if_needed(); pg.screenshot(path='/tmp/topbar1.png')
    r.click(); pg.wait_for_selector('text=Added to the top bar'); pg.wait_for_timeout(400); pg.screenshot(path='/tmp/topbar2.png')
    ok('it is added, next to the others',names()==['other@one',ID] and (EXT/'extension.js').is_file(),names()); run=json.loads((EXT/'run.json').read_text())['run']; ok('with the command to run',Path(run[1]).is_file(),run)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(700); pg.evaluate('settings()'); pg.wait_for_timeout(500); r=pg.locator('[data-act=topbar]'); ok('then offers to remove it','Remove Runout' in r.inner_text(),r.inner_text()); r.click(); pg.wait_for_timeout(700); ok('and it is gone, the others stay',names()==['other@one'] and not EXT.exists(),names()); ok('no errors',not errs,errs); b.close()
finally:
  srv.kill()
print('ALL PASSED' if not bad else f'{bad} FAILED'); sys.exit(bool(bad))
