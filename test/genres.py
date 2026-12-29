"""Genres on every platform, the cassette look and the home screen's forgotten songs."""
import json, os, re, subprocess, sys, tempfile, time
from pathlib import Path
R=Path(__file__).resolve().parents[1]
s=(R/'test/run.py').read_text(); exec(s[:s.index("with sync_playwright() as pw:")].replace("os.path.dirname(__file__)","'%s'"%(R/'test')))
from playwright.sync_api import sync_playwright
fails=0
def ok(n,v,i=''):
  global fails; fails+=not v; print(('ok   ' if v else 'FAIL ')+n,'' if v else i,flush=True)
# ---- what computers read from files
T=Path(tempfile.mkdtemp()); M=T/'m'; M.mkdir(); sys.path[:0]=[str(R/'desktop')]
def mk(n,*a): subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=300:d=1',*a,str(M/n)],check=True)
for n,g in (('a.mp3','Shoegaze'),('b.m4a','Trap Latino'),('c.flac','Jazz'),('d.ogg','Dub'),('e.opus','Ambient')): mk(n,'-metadata','genre='+g,*(['-c:a','libopus'] if n=='e.opus' else []))
mk('n.mp3'); import mutagen; from mutagen.id3 import TCON; f=mutagen.File(str(M/'n.mp3')); f.add_tags() if f.tags is None else 0; f.tags.add(TCON(encoding=3,text=['(17)','Indie'])); f.save()
f=mutagen.File(str(M/'c.flac')); f['genre']=['Jazz','Fusion']; f.save(); mk('z.mp3')
os.environ.update(HOME=str(T),CRATE_DATA=str(T/'d')); import runout; got={p.name:runout.read_song(p,M)['row'][13] for p in sorted(M.iterdir())}
ok('genres in every kind of file',got=={'a.mp3':'Shoegaze','b.m4a':'Trap Latino','c.flac':'Jazz; Fusion','d.ogg':'Dub','e.opus':'Ambient','n.mp3':'Rock; Indie','z.mp3':''},got)
# ---- what Android's index gives, on 11 and up and before
if subprocess.run(['which','javac'],capture_output=True).returncode==0:
  J='/usr/share/java/com.android.json.jar'; S=T/'s'
  def w(c,b): p=S/(c.replace('.','/')+'.java'); p.parent.mkdir(parents=True,exist_ok=True); p.write_text('package %s;\n%s'%(c.rsplit('.',1)[0],b))
  w('android.net.Uri','public class Uri { public String s; public Uri(String s){this.s=s;} }'); w('android.os.Build','public class Build { public static class VERSION { public static int SDK_INT=33; } }')
  w('android.os.Environment','public class Environment { public static String DIRECTORY_MUSIC="Music", DIRECTORY_DOWNLOADS="Download"; public static java.io.File getExternalStorageDirectory(){return new java.io.File("%s");} }'%(T/'sd'))
  w('android.database.Cursor','public class Cursor { public Object[][] r; int i=-1; public Cursor(Object[][] r){this.r=r;} public boolean moveToNext(){return ++i<r.length;} public String getString(int c){Object o=r[i][c];return o==null?null:o.toString();} public long getLong(int c){return Long.parseLong(getString(c));} public int getInt(int c){return (int)getLong(c);} public int getColumnCount(){return r.length==0?0:r[0].length;} public void close(){} }')
  w('android.provider.MediaStore','import android.net.Uri; public class MediaStore { public static class Audio { public static class Media { public static final Uri EXTERNAL_CONTENT_URI=new Uri("songs"); } public static class Genres { public static final Uri EXTERNAL_CONTENT_URI=new Uri("genres"); public static class Members { public static Uri getContentUri(String v,long i){return new Uri("in"+i);} } } } }')
  w('android.content.ContentResolver','''import android.database.Cursor; public class ContentResolver { public static boolean odd; public static StringBuilder log=new StringBuilder();
   public Cursor query(android.net.Uri u,String[] c,String a,String[] b,String d){ log.append(u.s+c.length+" "); String m="%s/Music/";
    if(u.s.equals("genres")) return new Cursor(new Object[][]{{1,"Rock"},{2,null},{3,"Latin"}}); if(u.s.equals("in1")) return new Cursor(new Object[][]{{5}}); if(u.s.equals("in3")) return new Cursor(new Object[][]{{5},{6}});
    if(c.length==13&&odd) throw new IllegalArgumentException("Invalid column genre");
    Object[][] r=new Object[2][]; for(int i=0;i<2;i++){ Object[] x={5+i,"T"+i,"Ar","Al",1,200000,2020,m+"x"+i+".mp3",10,20,3000000,"AA","Dream Pop"}; if(i==1) x[12]=null; r[i]=java.util.Arrays.copyOf(x,c.length);} return new Cursor(r); } }'''%(T/'sd'))
  w('android.content.Context','public class Context { public Context getApplicationContext(){return this;} public ContentResolver getContentResolver(){return new ContentResolver();} public java.io.File getFilesDir(){return new java.io.File("%s");} }'%T)
  w('android.media.MediaScannerConnection','public class MediaScannerConnection { public interface OnScanCompletedListener { void onScanCompleted(String p,android.net.Uri u); } public static void scanFile(android.content.Context c,String[] p,String[] m,OnScanCompletedListener l){} }')
  w('app.crate.Main','class Main { static void js(String s){} }'); w('app.crate.Store','class Store { static class P { P edit(){return this;} P putBoolean(String k,boolean v){return this;} boolean commit(){return true;} } static P prefs(android.content.Context c){return new P();} }')
  w('app.crate.Go','import android.content.*; public class Go { public static void main(String[] a) throws Exception { System.out.println(Library.query(new Context())); ContentResolver.odd=true; System.out.println(Library.query(new Context())); android.os.Build.VERSION.SDK_INT=28; System.out.println(Library.query(new Context())); System.out.println(ContentResolver.log); } }')
  c=subprocess.run(['javac','-nowarn','-d',str(T/'o'),'-cp',J,*map(str,S.rglob('*.java')),str(R/'src/app/crate/Library.java'),str(R/'src/app/crate/Advisory.java')],capture_output=True,text=True); o=subprocess.run(['java','-cp',f"{T/'o'}:{J}",'app.crate.Go'],capture_output=True,text=True); L=o.stdout.splitlines()
  if len(L)<4: ok('Android library runs',False,c.stderr[-900:]+o.stderr[-900:])
  else:
    r=[json.loads(x)['songs'] for x in L[:3]]; ok('Android 11 and up',[x[13] for x in r[0]]==['Dream Pop',''] and r[0][0][5]=='AA' and len(r[0][0])==14,r[0]); ok('a phone that lacks it still lists everything',[x[13] for x in r[1]]==['Rock;Latin','Latin'] and r[1][0][5]=='AA',r[1]); ok('Android before 11',[x[13] for x in r[2]]==['Rock;Latin','Latin'],r[2])
# ---- the screens
now=int(time.time()*1000); D=864e5
RAW=ST['songs']; keys=[x[1] for x in RAW]
G=['Rap/Hip Hop','hip-hop','Hip Hop/Rap','(7)','Latin;Reggaeton','latin music','Other','','Music','Folk, World, & Country','Rock, Indie']
for i,x in enumerate(RAW): del x[12:]; x+=[0]*(13-len(x)); x.append(G[i] if i<len(G) else '')
with sync_playwright() as pw:
  b=pw.chromium.launch(); cx=b.new_context(viewport={'width':412,'height':860},device_scale_factor=2,has_touch=True,is_mobile=True); cx.add_init_script(MOCK); er=[]
  pg=cx.new_page(); pg.on('pageerror',lambda e:er.append(str(e))); pg.goto(f'http://127.0.0.1:{srv.server_port}/'); pg.wait_for_function('booted&&SONGS.length>10'); ev=pg.evaluate; shot=lambda n:(pg.wait_for_timeout(500),pg.screenshot(path=f'/tmp/gen-{n}.png'))
  n=ev('Object.fromEntries([...GENRES.values()].map(g=>[g.name,g.songs.length]))'); ok('spellings come together',n.get('Hip-Hop/Rap')==4 and n.get('Latin')==2 and n.get('Reggaeton')==1 and n.get('Rock')==1 and n.get('Folk World & Country')==1 and not {'Other','Music','Hip-Hop'}&set(n),n)
  # home
  k=keys; ev('([a,b,now,D])=>{DB.plays={x:{[a]:[9,now-40*D],[b]:[3,now-2*D]}};render()}',[k[0],k[1],now,D]); t=ev('ROWS.while.songs.map(s=>s.key)'); ok('forgotten songs first, recent ones never',t[0]==k[0] and k[1] not in t and len(t)==8,t); t1=pg.locator('#view').inner_text(); ok('says when','last played 5 weeks ago' in t1 and 'not played yet' in t1,t1[-900:]); ok('the same all day',ev('(render(),ROWS.while.songs.map(s=>s.key))')==t); pg.locator('text=Haven’t played in a while').scroll_into_view_if_needed(); shot('home')
  # library, a genre, search
  ev('go("library")'); pg.tap('[data-t=genres]'); shot('list'); ok('the chosen tab is in view',ev('(b=>b.left>=0&&b.right<=innerWidth)($(".pills .on").getBoundingClientRect())')); pg.locator('[data-go=genre]').first.tap(); pg.wait_for_timeout(200); ok('a genre has a page',ev('route().go')=='genre' and 'Hip-Hop/Rap' in pg.locator('h1').first.inner_text()); shot('page'); pg.locator('.hero [data-act=play]').tap(); pg.wait_for_timeout(200); ok('and plays',ev('P.q.length')==4)
  ev('go("home")'); ok('and shows up where you left off','Hip-Hop/Rap' in pg.locator('.tiles').inner_text()); ev('(query="latin",go("search"))'); ok('search finds it',pg.locator('#found [data-go=genre]').count()==1)
  # editing
  one=json.dumps(k[7]); ev(f'edit([BYKEY.get({one})])'); pg.fill('[name=genre]','Chamber pop, lo-fi'); shot('edit'); pg.locator('#sheet .btn.main').tap(); ok('typed genres stay as typed',ev(f'BYKEY.get({one}).genres')==['Chamber pop','lo-fi'],ev(f'BYKEY.get({one}).genres'))
  ev(f'edit([BYKEY.get({json.dumps(k[4])})])'); ok('shows what the file says',pg.input_value('[name=genre]')=='Latin, Reggaeton'); pg.fill('[name=genre]',''); pg.locator('#sheet .btn.main').tap(); ok('can be cleared',ev(f'BYKEY.get({json.dumps(k[4])}).genres')==[]); ev(f'edit([BYKEY.get({json.dumps(k[4])})])'); pg.locator('[data-act=unedit]').tap(); ok('and put back',ev(f'BYKEY.get({json.dumps(k[4])}).genres')==['Latin','Reggaeton'])
  ev(f'edit([BYKEY.get({json.dumps(k[0])}),BYKEY.get({json.dumps(k[5])})])'); ok('mixed songs show an empty box',pg.input_value('[name=genre]')==''); pg.locator('#sheet .btn.main').tap(); ok('and keep their own',ev(f'BYKEY.get({json.dumps(k[5])}).genres')==['Latin'] and ev(f'BYKEY.get({json.dumps(k[0])}).genres')==['Hip-Hop/Rap'])
  # found ones
  r=ev('''()=>{const L=SONGS.filter(s=>!s.genres.length),a=L[0],has=SONGS.find(s=>s.genres.length);const n=useGenres([{key:a.key,genre:'Rap/Hip Hop; Pop'},{key:has.key,genre:'Polka'}]);return [n,BYKEY.get(a.key).genres,BYKEY.get(has.key).genres.includes('Polka')]}'''); ok('found genres fill gaps only',r==[1,['Hip-Hop/Rap','Pop'],False],r)
  r=ev('''()=>{const by={};for(const s of SONGS)(by[lead(s)]||=[]).push(s);const L=Object.values(by).find(x=>x.length>3&&x[0].artist!=='Unknown artist');for(const s of L)DB.edits[s.key]={genre:'Cumbia',u:1};delete DB.edits[L[1].key];DB.edits[L[1].key]={genre:'',u:1};build();delete DB.edits[L[1].key];const m=BYKEY.get(L[1].key);useGenres([{key:m.key,genre:''}]);return BYKEY.get(m.key).genres}'''); ok('an unknown song takes its artist’s usual genre',r==['Cumbia'],r)
  # the tape
  ev('setLook({now:"cassette"})'); ev('playSongs(SONGS.slice(0,3),0,null,false)'); pg.wait_for_timeout(200); shot('mini'); ev('openNow()'); shot('tape'); w=lambda:ev('getComputedStyle($("#now .pk")).width+getComputedStyle($("#now .pk+.pk")).width+getComputedStyle($("#now .hb")).animationPlayState')
  a=[float(x) for x in re.findall(r'[\d.]+',w())]; ev('(P.playing=true,P.pos=cur().dur*.8,P.at=performance.now(),playerChanged(true),0)'); pg.wait_for_timeout(300); z=[float(x) for x in re.findall(r'[\d.]+',w())]; ok('the tape winds across',a[0]>z[0] and a[1]<z[1],[a,z]); ok('the hubs turn','running' in w(),w()); shot('tape2'); ev('app.state({...P,i:P.i,playing:false,pos:P.pos,dur:P.dur,repeat:0,sleep:0})'); ok('and stop','paused' in w(),w())
  ev('ACT["look-now"]()'); shot('menu'); ev('closeSheet()'); ev('closeNow()'); ev('(LOOK.lib="cassette",local.set("tab","albums"),go("library"))'); shot('shelf'); ok('tapes on the shelf',pg.locator('.sp-cassette').count()>3)
  ev('setLook({now:"vinyl"})'); ev('openNow()'); ok('records untouched',pg.locator('#now .dk.vinyl').count()==1 and pg.locator('#now .tape').count()==0)
  ev('closeNow()'); ev('go("fix")'); shot('fix'); ok('genres on the finding page','without' in pg.locator('.fix').inner_text())
  print('errors:',er); fails+=len(er); b.close()
print('ALL PASSED' if not fails else f'{fails} FAILED'); sys.exit(bool(fails))
