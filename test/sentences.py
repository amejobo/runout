"""Looks through the source for sentences the languages don't have yet. Quick, and needs no browser."""
import html, json, re, sys
from pathlib import Path
R=Path(__file__).resolve().parents[1]; K=json.loads((R/'languages/english.json').read_text('utf-8'))['s']
flat=lambda k:re.sub(r'\{\d+\}','{}',k).strip().rstrip('.'); KN={flat(k) for k in K}
# put together from parts, sent to friends as they are, or names
FINE={flat(x) for x in ('Runout Music','Color {}','The song slowly circles your head, once every 10 seconds','Continue from {}{}','To share it with your phone, use a folder that holds only music for Runout, not your {} library','In the Files app: On My {}, then Runout','For whole albums, copy their folders in Files to On My {}, then Runout',
 'Copy albums into your phone’s {} folder, by USB cable or any file app','Sort by {}','Show albums as {}','Repeat {}','The songs stay on your {}','Edit {}','More for','Last 30 days','Runout counts a song once you’ve heard half of it, or 30 seconds','My last 30 days','No album','Top songs,',
 'To add it in Runout: open Settings, tap Add something from a friend, and paste this whole message','At {} in','Note on','Snell Roundhand','Dancing Script','Apple Chancery','Design {}','Each line needs one, like 3:45','Downloading what it needs, part 1 of 2','Saved in the {} folder inside your music','Looping from {} to {}','Looping {} to {}','Made with low vision in mind: l, I and 1 look different','Runout {}','Runout {} is ready','You have {}','Open Runout','Downloads about {} first, just this once, from PyPI and Hugging Face')}
out=set()
for f in (*(R/'assets').glob('*.js'),R/'assets/index.html',*(R/'desktop').glob('*.js')):
  if f.name in('bergamot.js','look.js'): continue
  s=re.sub(r'/\*.*?\*/','',re.sub(r'(?m)^\s*//.*$|\s// .*$','',f.read_text('utf-8')),flags=re.S)
  for _ in range(6): s=re.sub(r'\$\{[^{}`]*\}','{}',s)
  for t in re.split(r'''[<>`"]|'(?=[\s,)\]:;}+])|(?<=[\s(,\[:+?])\'''',s):
    for u in re.split(r'(?<=[.?!])\s+',t.strip()):
      u=html.unescape(u).strip()
      if re.match(r"^[A-Z][a-z’']*( [\w{}’',:%-]+)+[.?!…]?$",u) and flat(u) not in KN|FINE and flat(re.sub(r'\d+(?:[.,:]\d+)*','{}',u)) not in KN: out.add(f.name+': '+u)
print('\n'.join(sorted(out)) or 'ALL PASSED'); sys.exit(bool(out))
