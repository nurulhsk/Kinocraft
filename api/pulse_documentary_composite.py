"""Native documentary evidence treatment. No media bytes or URLs leave the client.
Consumes only an approved local asset selection; coordinates are in the
original media's normalized pixel space. All marks are editable native paths.
"""
import math
import re

ACCENT="#F5C56C"
OUTLINE="#11161C"
PAPER="#E9E3D4"


def _number(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)


def _box(value):
    if not isinstance(value,dict):return None
    a=tuple(value.get(k) for k in ("x","y","width","height"))
    if not all(_number(v) for v in a):return None
    x,y,w,h=a
    if x<0 or y<0 or w<=0 or h<=0 or x+w>1.000001 or y+h>1.000001:return None
    return tuple(float(v) for v in a)


def _dict(b):
    return dict(zip(("x","y","width","height"),b))


def _contains(a,b):
    return b and b[0]>=a[0]-1e-6 and b[1]>=a[1]-1e-6 and b[0]+b[2]<=a[0]+a[2]+1e-6 and b[1]+b[3]<=a[1]+a[3]+1e-6


def _relative(region,crop):
    x,y,w,h=region;cx,cy,cw,ch=crop
    return ((x-cx)/cw,(y-cy)/ch,w/cw,h/ch)


def _literal(comp,value,fallback=None):
    cue=comp.s["caption"]
    if isinstance(value,str) and value.strip():
        found=re.search(re.escape(value.strip()),cue,re.I)
        if found:return found.group(0)
    if isinstance(fallback,str) and fallback.strip():
        found=re.search(re.escape(fallback.strip()),cue,re.I)
        if found:return found.group(0)
    return cue


def _fit(comp,ratio,margin=5.0):
    # Preserve the original or evidence-crop aspect in actual screen pixels.
    # 82% high is reserved for authored visuals; captions remain separate.
    stage=comp.w/comp.h
    maxw=100-2*margin;maxh=82-2*margin
    h=min(maxh,maxw*stage/ratio);w=h*ratio/stage
    return ((100-w)/2,(82-h)/2,w,h)


def _path_box(x,y,w,h):
    return f"M {x:.6f} {y:.6f} H {x+w:.6f} V {y+h:.6f} H {x:.6f} Z"


def _linked(child,parent):
    # The native app already implements link transforms for preview and
    # export. OCR markup remains spatially attached during user moves.
    child["layerLink"]={"parentId":parent["id"],"anchorX":round(parent["x"]+parent["width"]/2,4),"anchorY":round(parent["y"]+parent["height"]/2,4),"anchorRotation":0}
    if parent.get("documentaryMedia") and not child.get("documentaryMedia"):
        label=child["label"]
        child["documentaryAnnotation"]={"assetId":parent["documentaryMedia"]["assetId"],"carrierId":parent["id"],"kind":"tracked" if "tracked" in label else "rim" if "rim" in label else "ocr"}
    return child


def _fade(comp,anchor,*,immediate=False):
    _,a,b=comp.onset(anchor)
    if immediate:a=0;b=min(comp.d,.18)
    return {"opacity":comp.track([(0,0,"hold"),(a,0,"smooth"),(b,1,"hold"),(comp.d,1,"hold")])}


def _tracked_mark(comp,carrier,tracking,crop,anchor):
    # Only externally verified actual timed observations are supported.
    # No single-frame OCR region is propagated across moving footage.
    if not isinstance(tracking,dict) or tracking.get("verified") is not True:return
    samples=tracking.get("samples")
    if not isinstance(samples,list) or not 2<=len(samples)<=120:return
    mapped=[];metadata=carrier["documentaryMedia"];start=metadata["sourceStart"];end=metadata["sourceEnd"]
    for item in samples:
        if not isinstance(item,dict):return
        t=item.get("sourceSec");region=_box(item.get("region"))
        if not _number(t) or t<start or t>end or not _contains(crop,region):return
        local=t-start
        if local>comp.d or mapped and local<=mapped[-1][0]:return
        mapped.append((local,_relative(region,crop)))
    # Reject variable-aspect tracks which cannot be represented exactly
    # by native uniform scale. No extrapolation before/after observations.
    first=mapped[0][1];fx,fy,fw,fh=first
    if any(abs(b[2]/fw-b[3]/fh)>.008 for _,b in mapped):return
    bx=carrier["x"]+fx*carrier["width"];by=carrier["y"]+fy*carrier["height"]
    bw=fw*carrier["width"];bh=fh*carrier["height"];ratio=bw*comp.w/(bh*comp.h)
    if min(bw,bh)<.25:return
    paths=[(_path_box(.6,.6,max(.001,100*ratio-1.2),98.8),"none",OUTLINE,1.8,.86),(_path_box(.6,.6,max(.001,100*ratio-1.2),98.8),"none",ACCENT,.8,1)]
    layer=comp.vector("Editorial evidence · verified tracked region",bx,by,bw,bh,paths,view=(0,0,100*ratio,100))
    xkeys=[];ykeys=[];skeys=[]
    for t,(x,y,w,h) in mapped:
        scale=w/fw
        # Native scale is centred; motion x/y compensate to preserve bbox.
        xkeys.append((t,carrier["x"]+x*carrier["width"]+(scale-1)*bw/2,"linear"))
        ykeys.append((t,carrier["y"]+y*carrier["height"]+(scale-1)*bh/2,"linear"))
        skeys.append((t,scale,"linear"))
    a=mapped[0][0];b=mapped[-1][0]
    alpha=[(0,0,"hold"),(a,1,"hold"),(b,1,"hold")]
    if b<comp.d:alpha.append((min(comp.d,b+.001),0,"hold"))
    layer["motionTracks"]={"x":comp.track(xkeys),"y":comp.track(ykeys),"scale":comp.track(skeys),"opacity":comp.track(alpha)}
    meta,_,_=comp.onset(anchor);layer.update(meta)
    return _linked(layer,carrier)


def _stage_light(comp):
    # One native, low-contrast photographic pool on the archival stage.
    # No fake document texture or overlaid labels; the original is the hero.
    W=100.0*comp.w/comp.h;H=82.0
    paths=[]
    for radius in (68,55,43,31,20):
        rx=radius*W/100;ry=radius*.72
        cx=W*.46;cy=H*.43
        d=f"M {cx-rx:.4f} {cy:.4f} A {rx:.4f} {ry:.4f} 0 1 1 {cx+rx:.4f} {cy:.4f} A {rx:.4f} {ry:.4f} 0 1 1 {cx-rx:.4f} {cy:.4f} Z"
        paths.append((d,"#E4D5B9","none",0,.018))
    return comp.vector("Editorial atmosphere · archival light",0,0,100,82,paths,view=(0,0,W,H))


def _safe_matte(comp):
    # Fixed stage-coordinate mask, after the moving media and marks.
    # Native preview and export both draw this as one ordinary shape.
    return comp.shape("Editorial evidence · caption-safe matte",0,82,100,18,comp.bg)


def _excerpt_crop(region,iw,ih,stage):
    """Contextual wide extraction from authentic source pixels, not a stretch.
    Include the entire verified phrase and neighbouring words. When feasible
    align crop boundaries between OCR text lines rather than fabricating text.
    A long/multiline region can force a taller cutout so no verified word is cut.
    """
    x,y,w,h=region
    target=max(1.55,min(3.15,stage*1.50))
    cw=min(1,max(w*1.9,w+.20,min(.74,w+.52)))
    ch=max(h*4.4,h+.018,cw*iw/(ih*target))
    if ch>1:ch=1
    # Aspect bounded on both canvas dimensions, while preserving the source.
    cw=min(1,max(cw,ch*ih*min(target,2.1)/iw))
    # Keep enough surrounding context in the same column as the phrase.
    cx=max(0,min(1-cw,x+w*.46-cw*.42))
    cy=max(0,min(1-ch,y+h*.5-ch*.5))
    return (cx,cy,cw,ch)


def _document_composition(comp,asset,iw,ih,region,anchor,info,previous,decision=None):
    crop=_excerpt_crop(region,iw,ih,comp.w/comp.h)
    if not _contains(crop,region):crop=(0,0,1,1)
    ratio=iw*crop[2]/(ih*crop[3])
    x,y,w,h=_fit(comp,ratio,margin=7.5 if comp.wide else 5.2)
    # Authentic image excerpt; no second copy or retyped source text.
    info={**info,"crop":_dict(crop),"role":"original"}
    page=None
    _stage_light(comp)
    # Quiet, connected source plane: subtle two-step native shadow follows
    # the actual clip, not a stack of cards, and remains editable.
    shadows=[]
    for inset,dy,opacity in ((.6,1.0,.12),(.28,.42,.23)):
        if x-inset>=0 and x+w+inset<=100 and y+dy+h<=82:
            shadows.append(comp.shape("Editorial evidence · excerpt shadow",x-inset,y+dy,w+2*inset,h,"#111315",opacity=opacity))
    page=comp.add("image","Documentary evidence · authentic contextual excerpt",x,y,w,h,reservedMedia={"kind":"image","sourceText":anchor,"subject":anchor[:70]},documentaryMedia=info)
    for shadow in shadows:_linked(shadow,page)
    meta,a,b=comp.onset(anchor);page.update(meta)
    rx,ry,rw,rh=_relative(region,crop)
    # Precisely map the verified source region into the cropped carrier.
    mx=x+rx*w;my=y+ry*h;mw=rw*w;mh=rh*h
    W=100*mw*comp.w/(mh*comp.h)
    path=_path_box(.55,.65,max(.005,W-1.1),98.7)
    lower=f"M .7 97.6 H {max(.7,W-.7):.5f}"
    # A single luminous wash and fine underline, with true original words
    # visible through the ink. No separate callout panel or double outline.
    mark=comp.vector("Editorial evidence · verified OCR sweep",mx,my,mw,mh,[(path,"#F3CC62","none",0,.23),(lower,"none","#E9B849",1.2,1)],view=(0,0,W,100))
    _linked(mark,page);mark.update(meta)
    # Initial clip is large enough to read, then the camera settles towards
    # the phrase. Both phases fit the screen with the paper still coherent.
    start_z=.94
    z=max(1.0,min(1.20,95/w,77/h))
    # Verified region bounds are kept in the safe visual area during zoom.
    cx=(rx+rw/2-.5)*w*z
    cy=(ry+rh/2-.5)*h*z
    ex=x-max(-2.3,min(2.3,cx*.18))
    ey=y-max(-2.1,min(2.1,cy*.24))
    hold=min(.42,comp.d*.13)
    move_start=max(hold,min(a-.18,comp.d*.34))
    move_end=min(comp.d-.22,max(move_start+.2,move_start+min(1.4,comp.d*.35)))
    if move_end<=move_start:move_start=0;move_end=comp.d
    prior=previous and isinstance(previous,dict) and previous.get("assetId")==asset
    # A repeated identical source region continues its already settled pose.
    earlier=next((e for e in (getattr(comp,"previous_scene",None) or {}).get("elements",[]) if e.get("documentaryMedia",{}).get("assetId")==asset and e.get("documentaryMedia",{}).get("crop")==_dict(crop)),None) if prior else None
    if earlier:
        def last(prop,fallback):
            keys=earlier.get("motionTracks",{}).get(prop,[])
            return keys[-1]["value"] if keys else fallback
        sx,sy,start_z=last("x",x),last("y",y),last("scale",1)
    else:sx,sy=x,y+min(2.8,comp.d*.55)
    page["motionTracks"]={
        "x":comp.track([(0,sx,"smooth"),(move_end,ex,"hold"),(comp.d,ex,"hold")]),
        "y":comp.track([(0,sy,"smooth"),(hold,y,"smooth"),(move_end,ey,"hold"),(comp.d,ey,"hold")]),
        "scale":comp.track([(0,start_z,"smooth"),(hold,1 if not earlier else start_z,"smooth"),(move_end,z,"hold"),(comp.d,z,"hold")])
    }
    sweep_start=min(max(.20,a,move_start+.08),max(0,comp.d-.34))
    sweep_end=min(comp.d-.18,max(sweep_start+.12,min(sweep_start+.55,b+.24)))
    if sweep_end<=sweep_start:sweep_end=min(comp.d,sweep_start+.09)
    direction="rtl" if re.search(r"[\u0590-\u08FF]",anchor) else "ltr"
    mark["documentaryAnnotation"]["reveal"]={"startSec":round(sweep_start,4),"endSec":round(sweep_end,4),"direction":direction}
    _safe_matte(comp)
    return page


def compose_missing(comp,source_text,kind="image"):
    """A manual media replacement lane only when director requests evidence."""
    anchor=_literal(comp,source_text)
    kind="video" if kind=="video" else "image"
    comp.layout="documentary";comp.bg="#161B20";comp.fg="#F3EEE3"
    # An empty native slot deliberately paints nothing in export.
    x,y,w,h=_fit(comp,16/9 if comp.wide else 4/5,margin=5)
    return comp.add("image","Documentary evidence · add "+kind,x,y,w,h,reservedMedia={"kind":kind,"sourceText":anchor,"subject":anchor[:70]},motionTracks={"opacity":comp.track([(0,1,"hold"),(comp.d,1,"hold")])})


def compose_evidence(comp,match,source_text=None,previous=None,decision=None):
    """Return the native carrier on a valid selected local media asset.
    Invalid/incomplete metadata returns None; the router may reserve a slot.
    """
    decision=decision or getattr(comp,"documentary_intent",None) or {}
    if not isinstance(match,dict) or match.get("status")!="matched":return None
    kind=match.get("kind");asset=match.get("assetId");iw=match.get("width");ih=match.get("height")
    if kind not in ("image","video") or not isinstance(asset,str) or not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}",asset):return None
    if not _number(iw) or not _number(ih) or not 1<=iw<=32768 or not 1<=ih<=32768:return None
    start=match.get("sourceStart",0);end=match.get("sourceEnd",0)
    if not _number(start) or not _number(end) or start<0 or end<start or end>24*60*60:return None
    if kind=="video" and end<=start:return None
    if kind=="image":start=end=0
    evidence=match.get("evidence") if isinstance(match.get("evidence"),dict) else {}
    et=evidence.get("type");txt=evidence.get("text")
    exact=et=="exact-ocr" and evidence.get("verified") is True and isinstance(txt,str) and bool(txt.strip()) and len(txt)<=300 and re.search(re.escape(txt.strip()),comp.s["caption"],re.I)
    anchor=_literal(comp,txt if exact else None,source_text)
    region=_box(match.get("region")) if exact else None
    crop=_box(match.get("crop")) if (exact or match.get("cropVerified") is True) else None
    if not crop or (region and not _contains(crop,region)):crop=(0,0,1,1)
    # Unverified video region cannot justify an arbitrarily cropped moving
    # frame; only verified temporal track or explicit validated crop.
    if kind=="video" and not isinstance(match.get("regionTrack"),dict) and match.get("cropVerified") is not True:crop=(0,0,1,1)
    document=bool(exact and kind=="image" and region)
    ratio=iw*crop[2]/(ih*crop[3]);x,y,w,h=_fit(comp,ratio)
    comp.layout="documentary";comp.fg="#F3EEE3"
    # Palette only dresses the stage; evidence pixels remain unaltered.
    tone=(comp.s["caption"]+" "+str(txt or "")).casefold()
    if document:comp.bg="#28231F"
    elif re.search(r"\b(?:water|ocean|sea|river|harbor|glacier|rain|lake)\b|সমুদ্র|নদী|জল|पानी|समुद्र",tone):comp.bg="#10232B"
    elif re.search(r"\b(?:forest|tree|field|soil|earth|wildlife|village|farm)\b|গাছ|মাটি|গ্রাম|जंगल|गाँव",tone):comp.bg="#24291F"
    elif re.search(r"\b(?:engine|railway|machine|motor|station|factory|steel|technology)\b|যন্ত্র|मशीन",tone):comp.bg="#25272B"
    elif re.search(r"\b(?:archive|historic|historical|old photograph|newspaper|document)\b|ইতিহাস|इतिहास",tone):comp.bg="#2C2520"
    else:comp.bg="#151B20"
    color=match.get("dominantColor")
    channels=None
    if isinstance(color,str) and re.fullmatch(r"#[0-9A-Fa-f]{6}",color):channels=[int(color[i:i+2],16) for i in (1,3,5)]
    elif isinstance(color,(tuple,list)) and len(color)==3 and all(_number(v) and 0<=v<=255 for v in color):channels=list(color)
    if not document and channels:
        # A small measured-media tint blended into the topic palette.
        mean=sum(channels)/3
        base=[int(comp.bg[i:i+2],16) for i in (1,3,5)]
        comp.bg="#"+''.join(f"{int(max(12,min(55,b+(v-mean)*.065))):02x}" for b,v in zip(base,channels))
    prior=previous and isinstance(previous,dict) and previous.get("assetId")==asset
    info={"assetId":asset,"kind":kind,"width":int(iw),"height":int(ih),"sourceStart":round(start,6),"sourceEnd":round(end,6),"crop":_dict(crop),"role":"asset"}
    if isinstance(txt,str) and 0<len(txt)<=300 and et in ("exact-ocr","declared-description","declared-name"):
        info["evidence"]={"type":et,"text":txt,"verified":bool(exact)}
        stamp=evidence.get("sourceTime")
        if _number(stamp) and stamp>=0:info["evidence"]["sourceTime"]=round(stamp,6)
    if document:return _document_composition(comp,asset,iw,ih,region,anchor,info,previous,decision)
    # A media-first cinematic hero uses the entire safe viewport when
    # its aspect can cover without losing too much of the original.
    # Very tall/wide incompatible assets stay in an intentional contained
    # composition rather than cropping away unknown real people/subjects.
    target_aspect=100*comp.w/(82*comp.h)
    coverage=min(ratio/target_aspect,target_aspect/ratio)
    detail=kind=="image" and (bool(decision.get("shot")=="detail") or bool(re.search(r"\b(?:look closely|look closer|close[- ]?up|detail|zoom in|focus on)\b|কাছে দেখ|খেয়াল|करीब|गौर करें",comp.s["caption"],re.I)))
    # Explicit editorial detail requests permit a centred, aspect-correct
    # close reframe of the original still (no object-coordinate claim).
    # An ordinary establish/context shot still protects all real imagery.
    wide_shot=coverage>=.78 or detail
    if wide_shot:x,y,w,h=0,0,100,82
    else:
        _stage_light(comp)
        x,y,w,h=_fit(comp,ratio,margin=2.8)
    carrier=comp.add("image","Documentary evidence · "+("verified source" if exact else "uploaded "+kind),x,y,w,h,reservedMedia={"kind":kind,"sourceText":anchor,"subject":anchor[:70]},documentaryMedia=info)
    # Native shared x/y/scale tracks (not whole-frame camera). A static
    # image merits restrained optical movement; footage already moves.
    # Explicit emphasis/zoom words permit slightly stronger framing.
    focus=bool(re.search(r"\b(?:look closer|close[- ]?up|zoom|focus on|highlight|detail|look at)\b|কাছে দেখ|খেয়াল|নজর|ध्यान|करीब",comp.s["caption"],re.I))
    # Never add a fabricated pan to moving footage: the source action is
    # the movement. Stills may receive a restrained optical push with
    # a longer settle, determined by cue focus and duration.
    scale=1.055 if kind=="image" and focus else 1.025 if kind=="image" and comp.d>=2.6 else 1
    if decision and decision.get("motion")=="hold":scale=1
    if not wide_shot:scale=min(scale,(100-2)/w,(82-2)/h)
    if scale>1.0001:
        # Use verified region centre to choose a bounded pan. Keep image
        # inside frame/caption safe band. No random movement.
        if document:
            rx,ry,rw,rh=_relative(region,crop);tx=(.5-rx-rw*.5)*w*.16;ty=(.5-ry-rh*.5)*h*.16
        else:tx=ty=0
        slackx=max(0,(100-w*scale)/2);slacky=max(0,(82-h*scale)/2)
        tx=max(-slackx,min(slackx,tx));ty=max(-slacky,min(slacky,ty))
        _,a,_=comp.onset(anchor);a=max(0,min(a,comp.d*.35));b=max(a+.08,comp.d-min(.35,comp.d*.12))
        carrier["motionTracks"]={"scale":comp.track([(0,1,"hold"),(a,1,"smooth"),(b,scale,"hold"),(comp.d,scale,"hold")]),"x":comp.track([(0,x,"hold"),(a,x,"smooth"),(b,x+tx,"hold"),(comp.d,x+tx,"hold")]),"y":comp.track([(0,y,"hold"),(a,y,"smooth"),(b,y+ty,"hold"),(comp.d,y+ty,"hold")])}
    else:carrier["motionTracks"]={}
    if not prior and comp.index==0:carrier["motionTracks"].update(_fade(comp,anchor,immediate=True))
    meta,_,_=comp.onset(anchor);carrier.update(meta)
    if kind=="video":_tracked_mark(comp,carrier,match.get("regionTrack"),crop,anchor)
    _safe_matte(comp)
    return carrier
