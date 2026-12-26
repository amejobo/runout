"""The Mac installer with stand-ins for Apple's tools: builds the app, and falls back when it can't."""
import os, plistlib, subprocess, sys, tempfile
from pathlib import Path
PY=os.environ.get('PY',sys.executable); PK=str(Path(__file__).resolve().parents[2]/'runout-mac'); bad=0
for good in (True,False):
  T=Path(tempfile.mkdtemp()); (T/'bin').mkdir(); log=T/'calls'
  for n,body in {'xcode-select':'exit 0','xcrun':'while [ "$1" != -o ]; do shift; done; printf "#!/bin/sh\\n" > "$2"; chmod +x "$2"' if good else 'echo "Runout.m:1: error: pretend" ; exit 1','codesign':'','open':'','pkill':''}.items():
    (T/'bin'/n).write_text(f'#!/bin/sh\necho {n} "$@" >> "{log}"\n{body}\n'); (T/'bin'/n).chmod(0o755)
  env=dict(os.environ,HOME=str(T),CRATE_DATA=str(T/'data dir'),CRATE_PORT='27203',PATH=str(T/'bin')+':'+os.environ['PATH'])
  code=f'import sys,os;sys.path.insert(0,{PK!r});import runout as crate;crate.MAC=True\nif not {good}: os.execv=lambda *a:print("then",a[1][-1])\ncrate.install()'
  old=T/'Applications/Crate.app/Contents'; (old/'MacOS').mkdir(parents=True); (old/'Info.plist').write_text('<string>app.crate.desktop</string>')
  r=subprocess.run([PY,'-c',code],env=env,capture_output=True,text=True); A=T/'Applications/Runout.app/Contents'; P=plistlib.loads((A/'Info.plist').read_bytes()); calls=log.read_text()
  for n,v in ({'the old Crate app is gone':not old.exists(),'app opened':'open '+str(A.parent) in calls,'signed':'codesign' in calls,'dock icon':P['LSUIElement'] is False,'paths':Path(P['CrateScript']).exists() and Path(P['CratePython']).exists() and P['CratePort']=='27203'} if good else {'fallback explained':'default browser' in r.stdout,'fallback launcher':'open' in (A/'MacOS/Runout').read_text() and P['LSUIElement'],'reason kept':'pretend' in (T/'data dir/build.txt').read_text()}).items(): bad+=not v; print('ok  ' if v else 'FAIL',n,'' if v else (r.stdout,r.stderr[-400:],calls))
  if good: # what the app itself runs
    e=dict(env); s=subprocess.run([P['CratePython'],P['CrateScript'],'start'],env=e); from urllib.request import urlopen,Request; v=urlopen('http://127.0.0.1:27203/api/hello').read(); print('ok   server starts for the app',v); urlopen(Request('http://127.0.0.1:27203/api/quit',data=b'',headers={'X-Crate':'1'}))
print('FAILED' if bad else 'ALL PASSED')
