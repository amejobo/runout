"""Rebuilds index.json (the list of languages) and the copy that ships with the app. Run after adding or changing a language.
   python3 make.py [folder with Mozilla's translations-models.json, to refresh the lyric models too]"""
import json, re, sys
from pathlib import Path
H=Path(__file__).resolve().parent; I=H/'index.json'; old=json.loads(I.read_text('utf-8')) if I.exists() else {'list':[],'lyrics':{}}
was={l['code']:l for l in old['list']}; out=[]
keys=json.loads((H/'english.json').read_text('utf-8')) if (H/'english.json').exists() else {'s':[],'p':[]}
for f in sorted(H.glob('*.json')):
  if f.name in('index.json','english.json'): continue
  d=json.loads(f.read_text('utf-8')); assert d['code']==f.stem,f
  for k,v in d['s'].items():
    assert sorted(set(re.findall(r'\{\d+\}',k)))>=sorted(set(re.findall(r'\{\d+\}',v))) or set(re.findall(r'\{\d+\}',v))<=set(re.findall(r'\{\d+\}',k)),(f.name,k,v)
  gone=[k for k in keys['s'] if k not in d['s']]+['#'+k for k in keys['p'] if k not in d['p']]; print(f.stem,len(d['s']),'sentences,',len(gone),'still in English',gone[:5])
  text=json.dumps([d['s'],d['p']],ensure_ascii=False,sort_keys=True); import hashlib; h=hashlib.sha256(text.encode()).hexdigest()[:10]; w=was.get(d['code'],{})
  out.append({'code':d['code'],'name':d['name'],'en':d['en'],'v':w.get('v',0)+(w.get('h')!=h),'h':h})
ly=old['lyrics']
if len(sys.argv)>1:
  R=json.loads((Path(sys.argv[1])/'translations-models.json').read_text()); V={}
  for r in R: V.setdefault((r['fromLang'],r['toLang']),{}).setdefault(r['version'],{})[r['fileType']]=r['attachment']
  ly={}
  for (a,b),vs in sorted(V.items()):
    good=[v for v in vs if re.fullmatch(r'\d+\.\d+',v) and 'model' in vs[v] and 'lex' in vs[v]]
    if good:
      f=vs[max(good,key=lambda v:[int(x) for x in v.split('.')])]; ly[a+'>'+b]=[[f[k]['location'],f[k]['size'],f[k]['hash']] for k in ('model','lex','vocab','srcvocab','trgvocab') if k in f]
t=json.dumps({'list':out,'lyrics':ly},ensure_ascii=False,separators=(',',':')); I.write_text(t,'utf-8'); (H.parent/'assets/languages.json').write_text(t,'utf-8'); print(len(out),'languages,',len(ly),'lyric pairs,',len(t),'bytes')
