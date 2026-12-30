"""Runout in GNOME's top bar, in a real GNOME Shell with no screen. Run as: dbus-run-session -- python3 test/gnome.py"""
import ast, json, os, subprocess, sys, tempfile, time
from pathlib import Path
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
APP=Path(os.environ.get('PK',Path(__file__).resolve().parents[1]/'desktop')); T=Path(tempfile.mkdtemp()); (T/'run').mkdir(mode=0o700)
os.environ.update(HOME=str(T/'home'),XDG_DATA_HOME=str(T/'home/.local/share'),XDG_CONFIG_HOME=str(T/'home/.config'),XDG_RUNTIME_DIR=str(T/'run'),XDG_CURRENT_DESKTOP='ubuntu:GNOME',XDG_SESSION_TYPE='wayland',GSETTINGS_BACKEND='keyfile',LIBGL_ALWAYS_SOFTWARE='1',NO_AT_BRIDGE='1'); (T/'home/.local/share/crate').mkdir(parents=True)
gs=lambda k:ast.literal_eval(subprocess.run(['gsettings','get','org.gnome.shell',k],capture_output=True,text=True).stdout.strip().replace('@as ',''))
subprocess.run(['gsettings','set','org.gnome.shell','enabled-extensions',"['someone@else']"]); subprocess.run(['gsettings','set','org.gnome.shell','welcome-dialog-last-shown-version','999'])
if not os.environ.get('NOAPP'):
  r=subprocess.run([sys.executable,str(APP/'runout.py'),'gnome'],capture_output=True,text=True); ok('the command adds it',r.returncode==0 and 'Log out' in r.stdout,r)
else:
  sys.path.insert(0,str(APP)); import topbar; topbar.add(sys.executable,APP)
E=T/'home/.local/share/gnome-shell/extensions/runout@amejobo.github.io'; ok('other extensions stay on',gs('enabled-extensions')==['someone@else','runout@amejobo.github.io'],gs('enabled-extensions')); ok('it knows where Runout is',json.loads((E/'run.json').read_text())['run'][1].endswith('runout.py'))
# a stand-in for the command, so the test decides what's playing
say=T/'say'; did=T/'did'; say.write_text(''); did.write_text(''); fake=T/'fake.py'
fake.write_text(f'''import sys,time
open({str(did)!r},"a").write(" ".join(sys.argv[1:])+"\\n")
if sys.argv[1]!="waybar": sys.exit()
n=0
while True:
  L=open({str(say)!r}).read().split("\\n")[:-1]
  for l in L[n:]:
    if l=="die": open({str(say)!r},"w").write(""); sys.exit()
    print(l,flush=True)
  n=len(L); time.sleep(.05)
'''); (E/'run.json').write_text(json.dumps({'run':[sys.executable,str(fake)]}))
# the system's side, which a container doesn't have
sb=subprocess.Popen(['dbus-daemon','--session','--nofork','--print-address'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True); os.environ['DBUS_SYSTEM_BUS_ADDRESS']=sb.stdout.readline().strip()
mocks=[subprocess.Popen([sys.executable,'-m','dbusmock','--system','--template',t],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) for t in ('logind','upower')]; time.sleep(2)
log=open(T/'log','w'); sh=subprocess.Popen(['gnome-shell','--headless','--wayland','--no-x11','--unsafe-mode','--virtual-monitor','1280x720'],stdout=log,stderr=log)
def ev(js):
  r=subprocess.run(['gdbus','call','--session','-d','org.gnome.Shell','-o','/org/gnome/Shell','-m','org.gnome.Shell.Eval',js],capture_output=True,text=True).stdout.strip()
  if not r.startswith('(true'): return 'ERR '+r
  v=ast.literal_eval('('+r[len('(true, '):-1]+')'); 
  try: v=json.loads(v)
  except ValueError: return v
  return json.loads(v) if isinstance(v,str) and v[:1]=='[' else v
def until(f,s=15):
  e=time.time()+s
  while time.time()<e:
    try:
      if f(): return True
    except Exception: pass
    time.sleep(.2)
  return False
B="Main.panel.statusArea['runout@amejobo.github.io']"; ID='runout@amejobo.github.io'
started=until(lambda:ev('1+1')==2,60); ok('GNOME starts',started,(T/'log').read_text()[-1500:]); started or sys.exit([p.terminate() for p in (sh,*mocks,sb)] and 1); print('    ',subprocess.run(['gnome-shell','--version'],capture_output=True,text=True).stdout.strip())
try:
  st=ev(f"(()=>{{const e=Main.extensionManager.lookup('{ID}');return JSON.stringify([e?.state,e?.error?.message||''])}})()"); print('    ',ev(f"(()=>{{const e=Main.extensionManager.lookup('{ID}');return String(e?.error)+' | '+String(e?.error?.stack)}})()"),ev('JSON.stringify(Object.keys(imports.gi.Clutter).filter(k=>/Gesture|Controller/.test(k)))')); ok('the extension is on, with no error',st in([1,''],['1','']) or (isinstance(st,list) and st[0]==1),st); ok('out of sight with nothing playing',ev(f'{B}.visible')==False,ev(f'{B}.visible'))
  put=lambda **d:open(say,'a').write(json.dumps(d,ensure_ascii=False)+'\n') and time.sleep(.6); text=lambda:ev(f"{B}.get_first_child().get_children()[1].text")
  put(text='Perpetual &lt;Descent&gt; – tokyona &amp; co',alt='playing',**{'class':['playing']}); ok('shows the song',ev(f'{B}.visible')==True and text()=='Perpetual <Descent> – tokyona & co',text()); ev("Main.overview.hide()"); time.sleep(1.5)
  subprocess.run(['gdbus','call','--session','-d','org.gnome.Shell.Screenshot','-o','/org/gnome/Shell/Screenshot','-m','org.gnome.Shell.Screenshot.Screenshot','false','false',str(T/'1.png')],capture_output=True)
  put(text='x'*200,alt='playing',**{'class':['playing']}); w=ev(f'{B}.width'); ok('a long title is cut short',w<460,w)
  ev("globalThis.V=imports.gi.Clutter.get_default_backend().get_default_seat().create_virtual_device(imports.gi.Clutter.InputDeviceType.POINTER_DEVICE);1")
  def over(): p=ev(f"(()=>{{const [x,y]={B}.get_transformed_position();return JSON.stringify([x+{B}.width/2,y+{B}.height/2])}})()"); ev(f"V.notify_absolute_motion(global.get_current_time()*1000,{p[0]},{p[1]});1"); time.sleep(.3)
  def click(b): over(); did.write_text(''); ev(f"V.notify_button(global.get_current_time()*1000,{b},imports.gi.Clutter.ButtonState.PRESSED);1"); time.sleep(.1); ev(f"V.notify_button(global.get_current_time()*1000,{b},imports.gi.Clutter.ButtonState.RELEASED);1"); time.sleep(.8); return did.read_text().split('\n')[:-1]
  print('info',subprocess.run(['gnome-extensions','info',ID],capture_output=True,text=True).stdout)
  over(); print('hist',ev(f"globalThis.LG=[];for(const s of ['event','captured-event','button-press-event','enter-event','scroll-event'])try{{{B}.connect(s,(a,e)=>{{LG.push(s+':'+(e?.type?e.type():'?'));return false}})}}catch(x){{LG.push('no '+s)}};1"))
  for how in ("V.notify_button(global.get_current_time()*1000,1,imports.gi.Clutter.ButtonState.PRESSED);1","V.notify_button(global.get_current_time()*1000,1,imports.gi.Clutter.ButtonState.RELEASED);1","V.notify_button(global.get_current_time()*1000,272,imports.gi.Clutter.ButtonState.PRESSED);1","V.notify_button(global.get_current_time()*1000,272,imports.gi.Clutter.ButtonState.RELEASED);1","JSON.stringify(global.get_pointer())","String(global.stage.get_actor_at_pos(0,...global.get_pointer().slice(0,2)))","String(V.notify_button)+Object.getOwnPropertyNames(Object.getPrototypeOf(V)).join()"): print(how[:60],'->',ev(how)); time.sleep(.4)
  print(ev('JSON.stringify(LG)'),did.read_text())
  a=click(1); ok('a click plays or pauses, once',a==['do toggle'],a); a=click(2); ok('the middle button likes',a==['do like'],a)
  did.write_text(''); ev("V.notify_discrete_scroll(global.get_current_time()*1000,imports.gi.Clutter.ScrollDirection.DOWN,imports.gi.Clutter.ScrollSource?.WHEEL??0);1"); time.sleep(.9); a=did.read_text().split(); did.write_text(''); ev("V.notify_discrete_scroll(global.get_current_time()*1000,imports.gi.Clutter.ScrollDirection.UP,imports.gi.Clutter.ScrollSource?.WHEEL??0);1"); time.sleep(.9); b=did.read_text().split(); ok('scrolling changes the song, one at a time',(a,b)==(['do','next'],['do','prev']),(a,b))
  over(); did.write_text('')
  for _ in range(14): ev("V.notify_scroll_continuous(global.get_current_time()*1000,0,4,imports.gi.Clutter.ScrollSource.FINGER,imports.gi.Clutter.ScrollFinishFlags.NONE);1"); time.sleep(.02)
  time.sleep(.9); a=did.read_text().split('\n')[:-1]; ok('one swipe on a touchpad is one song',a==['do next'],a)
  put(text='Liked one',alt='paused',**{'class':['paused','liked']}); ok('a heart when it’s liked, faint when paused',ev(f"{B}.get_first_child().get_children()[2].visible")==True and ev(f'{B}.opacity')<200)
  a=click(3); X=f"Main.extensionManager.lookup('{ID}').stateObj"; ok('the right button opens the menu',a==[] and ev(f'{X}._menu.isOpen')==True,(a,ev(f'{X}._menu.isOpen'))); time.sleep(.5); subprocess.run(['gdbus','call','--session','-d','org.gnome.Shell.Screenshot','-o','/org/gnome/Shell/Screenshot','-m','org.gnome.Shell.Screenshot.Screenshot','false','false',str(T/'2.png')],capture_output=True)
  items=ev(f"JSON.stringify({X}._menu._getMenuItems().map(i=>i.label?.text))"); ok('with these in it',[i for i in items if i]==['Open Runout','Remove from liked songs','Next song','Previous song','Show lyrics'],items); did.write_text(''); ev(f"{X}._menu._getMenuItems().at(-1).toggle();1"); ok('lyrics on',until(lambda:did.read_text()=='waybar --lyrics\n',5),did.read_text()); ok('and remembered',json.loads((T/'home/.local/share/crate/topbar.json').read_text())=={'lyrics':True}); ev(f"{X}._menu.close();1")
  put(text='La la la',alt='playing',**{'class':['playing','lyrics']}); ok('the words',text()=='La la la',text()); did.write_text(''); open(say,'a').write('die\n'); ok('hides when Runout goes away',until(lambda:ev(f'{B}.visible')==False,5)); ok('and comes back with it',until(lambda:'waybar' in did.read_text(),9)); put(text='Back',alt='playing',**{'class':['playing']}); ok('showing the song again',until(lambda:text()=='Back' and ev(f'{B}.visible')==True,4),text())
  n=lambda:len(subprocess.run(['pgrep','-f',str(fake)],capture_output=True,text=True).stdout.split()); ok('one helper at a time',n()==1,n()); ev(f"Main.extensionManager.disableExtension('{ID}');1"); ok('switched off, it’s all gone',until(lambda:n()==0 and ev(f'typeof {B}')=='undefined',6),(n(),ev(f'typeof {B}'))); ev(f"Main.extensionManager.enableExtension('{ID}');1"); ok('and on again',until(lambda:n()==1 and ev(f'{B}.visible')==True,8))
  L=[l for l in (T/'log').read_text().split('\n') if 'Runout: ' in l or 'JS ERROR' in l and 'runout' in l.lower()]; ok('nothing in GNOME’s log',not L,L[:6])
finally: [p.terminate() for p in (sh,*mocks,sb)]
if not os.environ.get('NOAPP'):
  r=subprocess.run([sys.executable,str(APP/'runout.py'),'gnome','--remove'],capture_output=True,text=True); ok('the command removes it',not E.exists() and gs('enabled-extensions')==['someone@else'],(r,gs('enabled-extensions')))
for i in (1,2): (T/f'{i}.png').exists() and os.replace(T/f'{i}.png',f'{os.environ.get("OUT","/tmp")}/gnome{i}.png')
fails and os.replace(T/'log','/tmp/o/gnome.log'); print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
