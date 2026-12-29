"""For the tests: no question about languages on the first start. With KEYS=file, every sentence the app shows is also written there,
through an empty language, which shows that nothing breaks when a language is in use and nothing is translated yet."""
import os
try: from playwright.sync_api import Browser, BrowserContext
except Exception: Browser=None
if Browser:
  K=os.environ.get('KEYS'); JS='window.__quiet=1;'
  if K: JS+="try{localStorage.getItem('langPack')||localStorage.setItem('langPack',JSON.stringify({code:'en',s:{},p:{}}))}catch{};window.__had=new Set();window.__key=k=>{if(!__had.has(k)){__had.add(k);console.log('\\u0001'+k)}};"
  def hear(m):
    if m.text[:1]=='\x01':
      with open(K,'a',encoding='utf-8') as f: f.write(m.text[1:].replace('\n',' ')+'\n')
  def ready(c):
    c.add_init_script(JS)
    if K: c.on('console',hear)
    return c
  a,b=Browser.new_page,Browser.new_context
  Browser.new_context=lambda s,*x,**k: ready(b(s,*x,**k)); Browser.new_page=lambda s,*x,**k: ready(a(s,*x,**k))
