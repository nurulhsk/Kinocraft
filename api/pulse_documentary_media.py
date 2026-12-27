"""Bounded local documentary evidence extraction and deterministic media selection.

No remote calls, invented footage, semantic image-recognition claim or automatic
filesystem access from request metadata. `analyze_asset` is an optional trusted
local-file utility; production requests pass JSON descriptors to `select_media`.
"""
from __future__ import annotations
import csv
import io
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unicodedata

MAX_ASSETS = 100
MAX_WORDS = 1000
MAX_FRAMES = 12
MAX_CUTS = 1000
MAX_FILE_BYTES = 250 * 1024 * 1024
MAX_PIXELS = 40_000_000
_STOP = set('a an the and of in on is was were are be it to for at by from as with this that these those or but also has have had will can could would should show image photo video footage newspaper document article headline says reads about there here'.split())


def _number(v, lo=0., hi=86400.):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v): return None
    return float(v) if lo <= v <= hi else None


def _text(v, limit=8000):
    return v[:limit].strip() if isinstance(v, str) else ''


def _tokens(text):
    # Preserve numbers; never use stemming, fuzzy or approximate OCR matching.
    return re.findall(r'[^\W_]+', unicodedata.normalize('NFKC', text).casefold(), re.UNICODE)


def _region(v):
    if not isinstance(v, dict): return None
    x,y,w,h = (_number(v.get(k), 0, 1) for k in ('x','y','width','height'))
    if None in (x,y,w,h) or not w or not h or x+w>1.000001 or y+h>1.000001: return None
    return {'x':x,'y':y,'width':min(w,1-x),'height':min(h,1-y)}


def _ocr_frames(asset, duration):
    frames = asset.get('ocrFrames', [])
    if not isinstance(frames, list): return []
    result=[]
    for frame in frames[:MAX_FRAMES]:
        if not isinstance(frame, dict): continue
        time = _number(frame.get('time', 0), 0, duration)
        words = frame.get('words')
        if time is None or not isinstance(words,list): continue
        parsed=[]
        for word in words[:MAX_WORDS]:
            if not isinstance(word,dict): continue
            phrase=_text(word.get('text'), 128)
            region=_region(word.get('region') or word.get('bbox'))
            conf=_number(word.get('confidence'),0,1)
            # Do not bridge over discarded/low-confidence text.
            if not phrase or not region or conf is None or conf < .8:
                parsed.append(None); continue
            tokens=_tokens(phrase)
            if not tokens: continue
            line=_text(word.get('lineId'), 100) or '0'
            for index,token in enumerate(tokens):
                parsed.append((token,phrase,region,conf,line,index,len(tokens)))
        result.append((time,parsed))
    return result


def _union(regions):
    x=min(r['x'] for r in regions); y=min(r['y'] for r in regions)
    right=max(r['x']+r['width'] for r in regions); bottom=max(r['y']+r['height'] for r in regions)
    return {'x':x,'y':y,'width':right-x,'height':bottom-y}


def _padded(region):
    # A moderate margin preserves surrounding documentary context.
    x=max(0,region['x']-.035); y=max(0,region['y']-.025)
    right=min(1,region['x']+region['width']+.035); bottom=min(1,region['y']+region['height']+.025)
    return {'x':x,'y':y,'width':right-x,'height':bottom-y}


def _source_phrases(cue):
    # Explicit quoted strings demand their complete exact phrase. Otherwise
    # consider actual contiguous source phrases, not unordered keyword overlap.
    quotes=[_tokens(q) for q in re.findall(r'[“"]([^”"\n]+)[”"]',cue)]
    if quotes: return [q for q in quotes if q and any(t not in _STOP for t in q)],True
    tokens=_tokens(cue)[:160]
    phrases=[]
    for n in range(min(12,len(tokens)),2,-1):
        for i in range(len(tokens)-n+1):
            chunk=tokens[i:i+n]
            if chunk[0] in _STOP or chunk[-1] in _STOP: continue
            if sum(t not in _STOP for t in chunk)<3: continue
            phrases.append(chunk)
    return phrases,False


def _ocr_match(cue, asset, duration):
    phrases,explicit=_source_phrases(cue)
    if not phrases: return None
    # Index by first token; longest source spans considered first.
    starts={}
    for p in phrases: starts.setdefault(p[0],[]).append(p)
    best=None
    for time, words in _ocr_frames(asset,duration):
        for j,word in enumerate(words):
            if word is None: continue
            for p in starts.get(word[0],[]):
                seq=words[j:j+len(p)]
                if len(seq)!=len(p) or any(w is None for w in seq): continue
                # Do not join unrelated text across columns/lines. A phrase
                # wrapping across lines requires a separate verified region.
                if len({w[4] for w in seq})!=1 or [w[0] for w in seq]!=p: continue
                # Line/block OCR boxes are indivisible: never highlight a
                # substring using the larger unrelated item bounding box.
                if seq[0][5]!=0 or seq[-1][5]!=seq[-1][6]-1: continue
                bbox=_union([w[2] for w in seq]); conf=min(w[3] for w in seq)
                # Very broad region is not an exact highlight of a text line.
                if bbox['height']>.18: continue
                score=(len(p),conf,-time)
                if best is None or score>best[0]:
                    best=(score,{'text':' '.join(w[1] for w in seq if w[5]==0), 'region':bbox,'confidence':round(conf,4),'time':time})
    return best[1] if best else None


def _declared_match(cue,asset):
    # Explicit author-supplied descriptions/tags are evidence of intended
    # association, not a verified analysis of depicted objects. Filenames are
    # not evidence (e.g. IMG_1234 or deceptively named files).
    c=set(t for t in _tokens(cue) if t not in _STOP)
    fields=[(asset.get('description'),'declared-description'),(asset.get('title'),'declared-description')]
    tags=asset.get('tags',[])
    if isinstance(tags,list): fields.extend((tag,'declared-description') for tag in tags[:30])
    name=_text(asset.get('originalName'),512)
    # A descriptive filename is a user-declared association, not recognition.
    stem=re.sub(r'[-_]+',' ',Path(name).stem)
    nt=_tokens(stem)
    if len(nt)>=3 and not re.match(r'^(img|vid|dsc|dji|pxl|mov|camera|screen(?:shot)?|recording|image|video)\b',stem,re.I) and not re.fullmatch(r'[0-9a-f-]{20,}',Path(name).stem,re.I):
        fields.append((stem,'declared-name'))
    best=None
    for field,typ in fields:
        phrase=_text(field,1000)
        f=set(t for t in _tokens(phrase) if t not in _STOP)
        overlap=c&f
        if len(overlap)<2 or len(overlap)/max(1,len(f))<.65: continue
        if typ=='declared-name':
            # Require at least three distinct substantive terms AND all
            # filename terms in source, preventing generic camera names.
            if len(f)<3 or overlap!=f: continue
            score=.66
        else: score=min(.79, .58+.06*len(overlap)+.08*len(overlap)/len(f))
        if best is None or score>best[0]: best=(score,phrase,typ)
    return best


def _clip_interval(asset, duration, span, ocr=None, previous=None):
    """Choose a continuous source span when estimated cut points permit it.

    Cut samples are coarse visual discontinuity estimates, not guaranteed
    exact frame boundaries. Preserve the OCR evidence time even when no
    cut-free interval exists; never move the evidence outside the excerpt.
    """
    cuts = asset.get('cuts', [])
    clean = sorted({v for v in (_number(t, 0, duration) for t in
                    (cuts[:MAX_CUTS] if isinstance(cuts, list) else []))
                    if v is not None and 0 < v < duration})
    preferred=0.
    evidence = ocr['time'] if ocr else None
    if evidence is not None:
        preferred=evidence-span*.35
    if isinstance(previous, dict) and previous.get('status')=='matched' and previous.get('assetId')==asset.get('assetId'):
        end=_number(previous.get('sourceEnd'),0,duration)
        if end is not None: preferred=end
    # A video excerpt may start only where its requested span fits source and
    # includes the recognized evidence (if any).
    lo=max(0.,evidence-span) if evidence is not None else 0.
    hi=min(duration-span,evidence) if evidence is not None else duration-span
    preferred=min(max(preferred,lo),hi)
    # Clip at a detected boundary is allowed; boundary strictly INSIDE isn't.
    options=[]
    bounds=[0.]+clean+[duration]
    for a,b in zip(bounds,bounds[1:]):
        left=max(lo,a); right=min(hi,b-span)
        if right+1e-8>=left:
            start=min(max(preferred,left),right)
            options.append((abs(start-preferred),start))
    if options:
        start=min(options)[1]
    else:
        start=preferred
    crosses=any(start+1e-7<c<start+span-1e-7 for c in clean)
    return start,start+span,crosses,len(clean)


def _dominant_color(hist):
    index=max(range(64),key=lambda i:hist[i])
    return [(index//16)*64+32,((index//4)%4)*64+32,(index%4)*64+32]


def _histogram(image):
    """64-bin joint RGB histogram, scale-invariant, coarse only."""
    im=image.convert('RGB').resize((64,36))
    bins=[0]*64
    for r,g,b in im.getdata(): bins[(r//64)*16+(g//64)*4+b//64]+=1
    total=64*36
    return [v/total for v in bins]


def select_media(cue_text, duration, analyzed_assets, previous=None, source_start=0):
    cue=_text(cue_text); span=_number(duration,.05,600)
    miss={'status':'missing','reason':'No sufficiently relevant local source media','confidence':0.0}
    if not cue or span is None or not isinstance(analyzed_assets,list): return miss
    candidates=[]
    _,quoted=_source_phrases(cue)
    for asset in analyzed_assets[:MAX_ASSETS]:
        if not isinstance(asset,dict): continue
        ident=_text(asset.get('assetId'),256); kind=asset.get('kind')
        w=_number(asset.get('width'),1,16384); h=_number(asset.get('height'),1,16384)
        dur=_number(asset.get('duration',0),0,86400)
        if not ident or kind not in ('image','video') or not w or not h or w*h>MAX_PIXELS or dur is None: continue
        if kind=='video' and dur<span: continue # no fake looping or freeze-frame
        ocr=_ocr_match(cue,asset,dur)
        declared=_declared_match(cue,asset) if not quoted else None
        if not ocr and not declared: continue
        confidence=ocr['confidence'] if ocr else declared[0]
        start=0.; end=0.; crosses=False; cut_count=0
        if kind=='video':
            start,end,crosses,cut_count=_clip_interval(asset,dur,span,ocr,previous)
        item={'status':'matched','assetId':ident,'kind':kind,'width':int(w),'height':int(h),'sourceStart':round(start,6),'sourceEnd':round(end,6),'confidence':round(confidence,4),'reason':'Exact OCR source text' if ocr else ('Descriptive filename association' if declared[2]=='declared-name' else 'Explicit source description match'),'evidence':{'type':'exact-ocr' if ocr else declared[2],'text':ocr['text'] if ocr else declared[1], 'verified':bool(ocr)}}
        color=asset.get('dominantColor')
        if isinstance(color,(list,tuple)) and len(color)==3 and all(type(v) is int and 0<=v<=255 for v in color): item['dominantColor']=list(color)
        if kind=='video':
            item['crossesEstimatedCut']=crosses; item['estimatedCutCount']=cut_count
        if ocr:
            item['region']=ocr['region']; item['crop']=_padded(ocr['region']); item['evidence']['sourceTime']=ocr['time']
        # For OCR competing sources, confidence first. For equally relevant
        # declared items, preserve source continuity, then stable asset id.
        continuity=isinstance(previous,dict) and previous.get('assetId')==ident
        candidates.append(((bool(ocr),confidence,continuity), ident,item))
    if not candidates: return miss
    candidates.sort(key=lambda v:(-int(v[0][0]),-v[0][1],-int(v[0][2]),v[1]))
    if len(candidates)>1 and candidates[0][0]==candidates[1][0]:
        return {**miss,'reason':'Multiple equally supported local sources; select one manually'}
    return candidates[0][2]


def _run(argv, timeout=20):
    # No shell invocation. Call only on a trusted local file, not request URLs.
    return subprocess.run(argv,check=True,capture_output=True,timeout=timeout)


def _read_tesseract(path,width,height):
    exe=shutil.which('tesseract')
    if not exe: return []
    try: content=_run([exe,str(path),'stdout','--psm','11','tsv']).stdout.decode('utf-8','replace')
    except (OSError,subprocess.SubprocessError): return []
    words=[]
    for row in csv.DictReader(io.StringIO(content),delimiter='\t'):
        if row.get('level')!='5' or not row.get('text','').strip(): continue
        try:
            x,y,w,h=(int(row[k]) for k in ('left','top','width','height')); confidence=float(row['conf'])/100
            box={'x':x/width,'y':y/height,'width':w/width,'height':h/height}
            if not _region(box): continue
            words.append({'text':row['text'],'confidence':max(0.,min(1.,confidence)), 'region':box,'lineId':'.'.join(row[k] for k in ('page_num','block_num','par_num','line_num'))})
        except (ValueError,KeyError,ZeroDivisionError): continue
        if len(words)>=MAX_WORDS: break
    return words


def analyze_asset(path,asset_id,original_name='',description='',title='',tags=None):
    """Read an authorized local file. Not a remote endpoint; no path from a browser request."""
    p=Path(path)
    if not p.is_file() or p.stat().st_size>MAX_FILE_BYTES: raise ValueError('Unsupported local media or file size')
    if not _text(asset_id,256): raise ValueError('Missing asset id')
    result={'assetId':_text(asset_id,256),'originalName':_text(original_name or p.name,512),'description':_text(description,1000),'title':_text(title,1000),'tags':tags if isinstance(tags,list) else [],'ocrFrames':[]}
    try:
        from PIL import Image, ImageOps
        with Image.open(p) as image:
            if image.width*image.height>MAX_PIXELS: raise ValueError('Image exceeds pixel limit')
            # OCR coordinate space matches actual oriented decoded media.
            image=ImageOps.exif_transpose(image).convert('RGB')
            w,h=image.size; result.update(kind='image',width=w,height=h,duration=0,dominantColor=_dominant_color(_histogram(image)))
            with tempfile.TemporaryDirectory() as td:
                tmp=Path(td)/'frame.png'; image.save(tmp)
                words=_read_tesseract(tmp,w,h)
                if words: result['ocrFrames']=[{'time':0,'words':words}]
            return result
    except (ImportError,OSError): pass
    probe=shutil.which('ffprobe'); ffmpeg=shutil.which('ffmpeg')
    if not probe or not ffmpeg: raise ValueError('Video analyzer unavailable')
    data=json.loads(_run([probe,'-v','error','-select_streams','v:0','-show_entries','stream=width,height:format=duration','-of','json',str(p)]).stdout)
    s=data.get('streams',[{}])[0]; w=int(s.get('width',0)); h=int(s.get('height',0)); duration=float(data.get('format',{}).get('duration',0))
    if not 0<w*h<=MAX_PIXELS or _number(duration,.05,86400) is None: raise ValueError('Unsupported video dimensions or duration')
    result.update(kind='video',width=w,height=h,duration=duration)
    result['cuts']=[]
    if ffmpeg:
        # Sparse deterministic sampling; never claim a sampled bbox is a
        # tracking trajectory. Bound CPU to at most twelve decoded frames.
        count=min(MAX_FRAMES,max(1,math.ceil(duration/3)))
        previous_hist=None; previous_time=None; aggregate=[0.]*64
        with tempfile.TemporaryDirectory() as td:
            for n in range(count):
                time=duration*(n+.5)/count; tmp=Path(td)/'frame.png'
                try:
                    _run([ffmpeg,'-v','error','-y','-ss',str(time),'-i',str(p),'-frames:v','1','-vf','scale=1600:1600:force_original_aspect_ratio=decrease','-threads','1',str(tmp)])
                    from PIL import Image
                    with Image.open(tmp) as frame:
                        hist=_histogram(frame); words=_read_tesseract(tmp,*frame.size)
                    if previous_hist is not None:
                        delta=.5*sum(abs(a-b) for a,b in zip(hist,previous_hist))
                        if delta>=.65: result['cuts'].append((previous_time+time)/2)
                    aggregate=[a+b for a,b in zip(aggregate,hist)]
                    previous_hist,previous_time=hist,time
                    if words: result['ocrFrames'].append({'time':time,'words':words})
                except (ImportError,OSError,subprocess.SubprocessError): continue
        if sum(aggregate)>0: result['dominantColor']=_dominant_color(aggregate)
    return result
