"""The page with the iPhone's side of the bridge, in Chrome: what's handed over, what's hidden, long presses."""
import json
s=open('/home/claude/crate/test/run.py').read(); exec(s[:s.index("with sync_playwright() as pw:")].replace("os.path.dirname(__file__)","'/home/claude/crate/test'"))
from playwright.sync_api import sync_playwright
JS=open('/home/claude/crate/ios/ios.js').read(); fails=0
def ok(n,c,x=''):
    global fails; fails+=not c; print('ok  ' if c else 'FAIL',n,'' if c else x)
def fake(info): return "window.SENT=[];window.webkit={messageHandlers:{runout:{postMessage:async a=>{if(a[0]!=='tint')SENT.push(a);return a[0]==='addCover'?'c0123456789abcdef':true}}}};window.IOS="+json.dumps(info)+";\n"+JS
with sync_playwright() as pw:
  b=pw.chromium.launch(); I={'device':'iphone-ab12','plays':[[7,songs[0][1],1760000000000],[8,songs[1][1],1760000100000]],'folder':'Runout','own':True,'ipad':False}
  def page(info):
    cx=b.new_context(viewport={'width':393,'height':800},device_scale_factor=2,is_mobile=True,has_touch=True); cx.add_init_script(fake(info)); pg=cx.new_page(); pg.on('pageerror',lambda e:E.append(str(e))); pg.goto('http://127.0.0.1:%d/'%srv.server_port); pg.wait_for_timeout(1200); return cx,pg
  E=[]; cx,pg=page(I); ev=pg.evaluate; k=songs[0][1]
  ok('named',ev('ME')=='iphone-ab12'); ok('plays from while the page slept',ev('DB.plays["iphone-ab12"]?.[%s]?.[0]'%json.dumps(k))==1); ok('and told which were taken',ev('SENT.find(a=>a[0]=="tookPlays")?.[1]')=='8')
  ev('IOS.add([[8,%s,1],[9,%s,1760000200000]]),app.resumed()'%(json.dumps(k),json.dumps(k))); pg.wait_for_timeout(300); ok('none counted twice',ev('DB.plays["iphone-ab12"][%s][0]'%json.dumps(k))==2,ev('DB.plays'))
  ev('settings()'); t=pg.locator('#sheet').inner_text(); ok('folder settings fit an iPhone','On My iPhone' in t and 'All music on this phone' not in t and 'Use a folder from another app' in t,t); pg.screenshot(path='/tmp/i-set.png'); pg.tap('[data-act=add-music]'); ok('add music',ev('SENT.at(-1)[0]')=='add')
  ev('IOS.folder="Synced",IOS.own=false,settings()'); ok('another app’s folder','Use Runout’s own folder' in pg.locator('#sheet').inner_text()); pg.tap('[data-act=apple-own]'); ok('and back',ev('JSON.stringify(SENT.at(-1))')=='["folder","own"]')
  ev('ACT.take()'); ok('no share-to-app tip','straight from' not in pg.locator('#sheet').inner_text()); ev('closeSheet(),editNote("s:"+SONGS[0].key)'); pg.fill('#sheet textarea','x'); pg.tap('#sheet form .btn'); ev('editNote("s:"+SONGS[0].key)'); ok('no widget button',pg.locator('[data-act=note-pin]').count()==0); ev('closeSheet()')
  ev('local.set("tab","songs"),go("library")'); pg.wait_for_timeout(300)
  press='''async()=>{const r=document.querySelectorAll('.row[data-id]')[2],b=r.getBoundingClientRect(),o=new Touch({identifier:1,target:r,clientX:b.x+90,clientY:b.y+20}),f=(t,l)=>r.dispatchEvent(new TouchEvent(t,{bubbles:true,cancelable:true,touches:l?[o]:[],changedTouches:[o]}));f('touchstart',1);await new Promise(r=>setTimeout(r,%d));return f('touchend',0)}'''
  ok('a tap stays a tap',ev(press%100) is True and pg.locator('#sheet').is_hidden()); ok('long press: menu, no tap after',ev(press%600) is False and pg.locator('#sheet').is_visible()); ev('closeSheet()')
  ev('navigator.clipboard.writeText("hey")'); ok('copy goes through the phone',ev('JSON.stringify(SENT.at(-1))')=='["copy","hey"]'); cx.close()
  songs[:]=[]; cx,pg=page({**I,'plays':[]}); ok('empty: how to add music','Add music' in pg.locator('#view').inner_text() and 'USB' not in pg.locator('#view').inner_text()); pg.screenshot(path='/tmp/i-empty.png')
  print('errors',E); fails+=len(E); b.close()
print('FAILED' if fails else 'ALL PASSED')
