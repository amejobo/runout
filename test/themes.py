"""Themes: every choice, that any two colors give readable text, that a cover's theme follows the song, and that the app opens in the right one."""
import json, sys
from pathlib import Path
R=Path(__file__).resolve().parents[1]
s=(R/'test/run.py').read_text(); exec(s[:s.index("with sync_playwright() as pw:")].replace("os.path.dirname(__file__)","'%s'"%(R/'test')))
from playwright.sync_api import sync_playwright
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
with sync_playwright() as pw:
  b=pw.chromium.launch(); er=[]; cx=b.new_context(viewport={'width':412,'height':860},has_touch=True,is_mobile=True); cx.add_init_script(MOCK); cx.add_init_script("window.TOLD=[];(window.Native||={}).tint=(...a)=>TOLD.push(a)"); pg=cx.new_page(); pg.on('pageerror',lambda e:er.append(str(e))); ev=pg.evaluate
  def load(): pg.goto(f'http://127.0.0.1:{srv.server_port}/'); pg.wait_for_function('booted&&SONGS.length>10')
  load(); V=lambda n:ev(f"getComputedStyle(document.documentElement).getPropertyValue('--{n}').trim()")
  ok('starts as it always looked',V('bg')=='#12262b' and V('sun')=='#f7c948' and not ev("document.documentElement.classList.contains('th')"))
  bad=ev("""()=>{const out=[],A=THEME.apart,h=()=>'#'+Math.floor(Math.random()*16777216).toString(16).padStart(6,'0'),L=['#000000','#ffffff','#808080','#7f7f00','#ff0000','#00ff00','#0000ff','#ffff00'],P=[];for(const a of L)for(const b of L)P.push([a,b]);for(let i=0;i<1500;i++)P.push([h(),h()]);
    for(const [a,b] of P){const v=THEME.make(a,b);for(const [x,y,n] of [['ink','bg',4.5],['ink','card',4.5],['ink','lift',4.5],['mute','bg',4.4],['mute','card',4.4],['acc','bg',4.4],['acc','card',4.4],['onsun','sun',3.95],['fieldt','field',4.5],['fieldm','field',4.4],['mute','deep',4]])if(A(v[x],v[y])<n)out.push([a,b,x,y,A(v[x],v[y]).toFixed(2)])}return out.slice(0,8)}"""); ok('any two colors leave text readable (1,564 pairs)',not bad,bad)
  ev('settings()'); pg.locator('[data-act=themes]').tap(); pg.wait_for_selector('.ths'); ok('four to choose from',pg.locator('.thc').count()==4); pg.locator('[data-k=light]').tap(); pg.wait_for_timeout(200)
  ok('light',V('bg')=='#eef3f1' and ev("getComputedStyle(document.documentElement).colorScheme")=='light'); ok('the phone’s bars follow',ev('TOLD.at(-1)')[2] is True and ev('TOLD.at(-1)')[0]=='#eef3f1',ev('TOLD')); ev('closeSheet()'); ev('(playSongs(SONGS.filter(s=>s.al).slice(3,9),0,null,false),openNow(),0)'); pg.wait_for_timeout(300)
  ok('the player keeps its look, with white text',ev("getComputedStyle($('#now')).color")=='rgb(255, 255, 255)' and ev('TOLD.at(-1)')[2] is False,ev('TOLD.at(-1)')); ev('closeNow()'); pg.wait_for_timeout(100); ok('and back',ev('TOLD.at(-1)')[2] is True)
  pg.add_init_script("addEventListener('DOMContentLoaded',()=>window.EARLY=getComputedStyle(document.body).backgroundColor)"); load(); ok('opens light, from the first moment',ev('EARLY')=='rgb(238, 243, 241)',ev('EARLY'))
  ev("(playSongs(SONGS.filter(s=>s.al),0,null,false),ACT.themes(),0)"); pg.locator('[data-k=cover]').tap(); pg.wait_for_function("THEME.kind==='cover'&&!THEME.light"); pg.wait_for_timeout(400); a=V('bg'); n=ev("(()=>{const L=SONGS.filter(s=>s.al),c=coverOf(cur());return L.findIndex(s=>coverOf(s)!==c&&!bad.has(coverOf(s)))})()"); ev(f"playSongs(SONGS.filter(s=>s.al),{n},null,false)"); pg.wait_for_function(f"getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()!=='{a}'",timeout=5000); ok('a cover’s colors, changing with the song',True)
  pg.locator('[data-act=theme-pick]').tap(); pg.wait_for_selector('#sheet .op'); pg.locator('#sheet .op').nth(2).tap(); pg.wait_for_timeout(500); x=V('bg'); ev("playSongs(SONGS.filter(s=>s.al),0,null,false)"); pg.wait_for_timeout(500); ok('or staying with one album',V('bg')==x and 'al' in json.loads(ev('localStorage.theme')),x); pg.locator('[data-act=theme-light][data-v="1"]').tap(); pg.wait_for_timeout(300); ok('in a light version too',ev('THEME.light')); load(); pg.wait_for_timeout(300); ok('kept',ev('THEME.light') and ev('THEME.kind')=='cover')
  ev('ACT.themes()'); pg.locator('[data-k=own]').tap(); pg.locator('[data-act=theme-color][data-f=bg][data-c="#e9dcc0"]').tap(); pg.locator('[data-act=theme-color][data-f=ac][data-c="#d9503f"]').tap(); ok('your own two colors',V('bg')=='#e9dcc0' and V('sun')=='#d9503f',[V('bg'),V('sun')]); ev("(()=>{const i=$('[data-thc=ac]');i.value='#3355ff';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))})()"); ok('or any color at all',V('sun')=='#3355ff' and pg.locator('[data-act=theme-color][data-c="#3355ff"].on').count()==1,V('sun'))
  pg.locator('[data-k=runout]').tap(); ok('and back to Runout’s own',V('bg')=='#12262b' and not ev("document.documentElement.getAttribute('style')?.includes('--bg')")); print('errors',er); fails+=len(er); b.close()
print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
