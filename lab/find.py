import json,urllib.request as u,urllib.parse as p,re,os
H={'User-Agent':'Mozilla/5.0 runout-lab'}
def get(x,b=False):
    r=u.urlopen(u.Request(x,headers=H),timeout=60); d=r.read(); return d if b else json.loads(d)
out=open('out/find.txt','w')
def P(*a): print(*a); print(*a,file=out)
try:
    d=get('https://archive.org/advancedsearch.php?'+p.urlencode({'q':'creator:"Josh Woodward" AND mediatype:audio','fl[]':'identifier','rows':80,'output':'json'}))['response']['docs']
    for x in d:
        i=x['identifier']
        try: m=get('https://archive.org/metadata/'+i)
        except Exception as e: P(i,e); continue
        f=[q['name'] for q in m.get('files',[]) if q['name'].lower().endswith(('.mp3','.flac'))]; P(i,m['metadata'].get('licenseurl'),len(f),[q for q in f if 'novox' in q.lower() or 'instrumental' in q.lower()][:4],f[:3])
except Exception as e: P('archive',repr(e))
for q in ('https://freemusicarchive.org/music/Josh_Woodward/Breadcrumbs/JoshWoodward-Breadcrumbs-NoVox-06-StarsCollide','https://joshwoodward.com/song/GreySnow','https://www.joshwoodward.com/song/StarsCollide'):
    try: h=get(q,True).decode('utf8','replace'); P(q,len(h),sorted(set(re.findall(r'https?:[^"\'\s<>]+?\.(?:mp3|flac)[^"\'\s<>]*',h.replace('\\/','/'))))[:8],re.findall(r'(?:data-track-info|fileUrl)[^>]{0,300}',h)[:2])
    except Exception as e: P(q,repr(e))
for q in ('https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx','https://huggingface.co/StemSplitio/htdemucs-ft-vocals-onnx/resolve/main/htdemucs_ft_vocals_fp16weights.onnx','https://huggingface.co/adowu/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx','https://huggingface.co/adowu/htdemucs-onnx/raw/main/infer.py','https://huggingface.co/Acapellas/uvr5-models/resolve/main/UVR-MDX-NET-Inst_HQ_3.onnx','https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Inst_HQ_3.onnx','https://raw.githubusercontent.com/TRvlvr/application_data/main/mdx_model_data/model_data_new.json'):
    try: r=u.urlopen(u.Request(q,headers={**H,'Range':'bytes=0-9000'}),timeout=60); b=r.read(9000); P(q,r.status,r.headers.get('Content-Range')); 
    except Exception as e: P(q,repr(e))
    if q.endswith('.py'): open('out/infer.py','wb').write(get(q,True))
