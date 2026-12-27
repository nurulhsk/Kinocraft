"""Sequence-level editorial intent for documentary compositions.

Pure planning: source rows and media evidence are read, never rewritten.
The renderer may realize these intents only with validated local assets and
existing native diagram geometry. No artificial footage, face/object guesses,
arbitrary crop windows, or mandatory movement to imitate a style.
"""
from __future__ import annotations
import math
import re
import unicodedata

_REAL = re.compile(r'\b(?:archival|archive footage|actual footage|real footage|news(?:paper|reel)|document(?:ary evidence)?|photograph(?:ed|s)?|filmed|recorded|headline|court record|official report|historical footage|original (?:image|photo|record))\b|সংবাদপত্র|খবরের কাগজ|আসল ফুটেজ|বাস্তব ছবি|নথি|দলিল|पुराना फुटेज|अखबार|दस्तावेज',re.I)
_VIDEO = re.compile(r'\b(?:footage|video|film(?:ed)?|recorded)\b|ফুটেজ|ভিডিও|फुटेज',re.I)
_ILLUSTRATIVE = re.compile(r'\b(?:diagram|illustrat(?:e|ion)|mechanism|cross.section|cutaway|how (?:it|this|the .{1,40}) works|data flow|hypothetic(?:al|ally)|imagine|compare)\b|চিত্র|কল্পনা|প্রক্রিয়া|তুলনা|चित्र|कल्पना|प्रक्रिया',re.I)
_DETAIL = re.compile(r'\b(?:close.up|detail(?:ed)?|zoom in|look close(?:r|ly)|look at|notice|focus on|the (?:headline|wording|passage|signature|date|label) (?:says|reads|shows))\b|কাছ থেকে|খেয়াল কর|शब्दों पर|गौर करें',re.I)
_CONTEXT = re.compile(r'\b(?:at the time|in (?:the )?(?:early|late) |back in|years? earlier|before that|meanwhile|the wider|the surrounding|across the|the setting|from a distance|aerial view|wide shot)\b|সেই সময়|আগে|चारों ओर|उस समय',re.I)
_PROCESS = re.compile(r'\b(?:caus(?:e[sd]?|ing)|leads? to|flows?|passes? through|moves?|turns?|rotates?|rises?|falls?|transfers?|travels?|produces?|changes? into|converts?|results? in|step by step|first .{1,90} then)\b|প্রবাহ|ঘোরে|ফলে|बहता|घूमता|कारण',re.I)
_REFLECTION = re.compile(r'^(?:but )?(?:why (?:does|did|is|was|should)|what does (?:it|this|that) mean|what remains|the question is|it is worth remembering|think about (?:it|that)|in the end|কেন |এর মানে কী|क्यों )',re.I)
_RECAP = re.compile(r'^(?:in short|to sum up|in conclusion|so (?:what|why|the)|this is why|that is why|সব মিলিয়ে|संक्षेप में)',re.I)
_REF = re.compile(r'\b(?:this|that|these|those|the same|it|they|its|their|there|again|still|now)\b|এটি|এই|সেটি|वही|यह|उस',re.I)
_STOP=set('a an the and of in on is was were are be it to for at by from as with this that these those or but also has have had will can could would should show image photo video footage newspaper document article headline says reads about there here then now'.split())


def _text(value):
    return value if isinstance(value,str) else ''


def _words(text):
    return set(re.findall(r'[^\W_]+',unicodedata.normalize('NFKC',text).casefold()))-_STOP


def _finite(value):
    return isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)


def requires_real_media(cue, requests=None):
    """Explicit evidence request, not every object or named location."""
    text=_text(cue)
    if _REAL.search(text): return True
    # A native object request is not equivalent to authentic media.
    return bool(isinstance(requests,list) and any(isinstance(r,dict) and
                r.get('kind') in ('image','video') and r.get('explicit') is True
                for r in requests))


def _valid_region(region):
    if not isinstance(region,dict):return False
    x,y,w,h=[region.get(k) for k in ('x','y','width','height')]
    return all(_finite(v) for v in (x,y,w,h)) and x>=0 and y>=0 and w>0 and h>0 and x+w<=1.000001 and y+h<=1.000001


def _verified_still(match):
    e=match.get('evidence')
    return match.get('kind')=='image' and isinstance(e,dict) and e.get('type')=='exact-ocr' and e.get('verified') is True and bool(_text(e.get('text'))) and _valid_region(match.get('region'))


def _same_footage(match,prior):
    if not prior or prior.get('assetId')!=match.get('assetId'):return False
    if match.get('kind')=='image':return True
    a=prior.get('sourceEnd');b=match.get('sourceStart')
    return _finite(a) and _finite(b) and abs(a-b)<=.045 and not match.get('crossesEstimatedCut',False)


def _related_text(text,prior):
    if not prior:return False
    last=_text(prior.get('sourceText'))
    terms=_words(text); prev=_words(last)
    overlap=len(terms&prev)
    return overlap>=2 and overlap/max(1,min(len(terms),len(prev)))>=.4


def direct_documentary_shot(cue,match=None,previous=None,next_cue=None):
    """Plan one source cue; caller supplies actual selection and native capability.

    cue: caption/text, startSec/start, duration (or end), optional requests,
    hasNativeVisual (bool), hasMetric, phase. previous is returned decision.
    """
    if not isinstance(cue,dict):raise ValueError('Invalid documentary cue')
    text=_text(cue.get('caption') or cue.get('text'))
    start=cue.get('startSec',cue.get('start',0));duration=cue.get('duration')
    if not _finite(duration):
        end=cue.get('end')
        duration=end-start if _finite(end) and _finite(start) else 0
    if not _finite(start) or start<0 or not _finite(duration) or not 0<duration<=120:
        raise ValueError('Invalid documentary cue time')
    match=match if isinstance(match,dict) else {}
    prev=previous if isinstance(previous,dict) else {}
    requests=cue.get('requests')
    evidence=cue.get('requiresRealMedia') is True or requires_real_media(text,requests)
    illustrative=bool(_ILLUSTRATIVE.search(text))
    detail=bool(_DETAIL.search(text))
    process=bool(_PROCESS.search(text))
    reflection=bool(_REFLECTION.search(text.strip()) or _RECAP.search(text.strip()))
    linked=_related_text(text,prev)
    context=bool(_CONTEXT.search(text))
    same_asset=bool(match.get('assetId') and match.get('assetId')==prev.get('assetId'))
    matched=match.get('status')=='matched' and match.get('kind') in ('image','video') and bool(match.get('assetId'))
    verified=_verified_still(match)
    e=match.get('evidence')
    verified_ocr=isinstance(e,dict) and e.get('type')=='exact-ocr' and e.get('verified') is True and _valid_region(match.get('region'))
    native=bool(cue.get('hasNativeVisual') or cue.get('hasMetric') or cue.get('phase') or requests)
    # Establish context at changes, then maintain supported visual continuity.
    # Narration-granularity cuts remain intact; no arbitrary crossfade.
    plan={'sourceText':text,'startSec':start,'duration':duration,
          'shot':'context','composition':'diagram','transition':'cut','motion':'hold',
          'reason':'Native context when relevant geometry is available','continuityKey':None,
          'requiresRealMedia':evidence,'useMedia':False,'mediaKind':None,
          'timing':{'settleBy':duration,'actionStart':0,'actionEnd':duration}}
    if matched and (evidence or not illustrative or verified_ocr):
        plan.update(useMedia=True,mediaKind=match['kind'],assetId=match['assetId'],
                    sourceStart=match.get('sourceStart',0),sourceEnd=match.get('sourceEnd',0),
                    continuityKey='asset:'+str(match['assetId']))
        continuous=_same_footage(match,prev)
        if continuous:plan['transition']='match'
        if _finite(match.get('sourceEnd')) and _finite(match.get('sourceStart')):
            plan['sourceDuration']=match['sourceEnd']-match['sourceStart']
        if verified:
            # For a new record, first establish the original source page.
            # If the prior cue visibly introduced exactly the same record,
            # go straight to the real crop. No invented close-up.
            plan.update(shot='evidence',composition='verified-document-cutout',
                        motion='reveal' if duration>=1.5 else 'hold',
                        reason='Exact OCR passage in the original local still',
                        evidence=match.get('evidence'),region=match['region'],
                        crop=match.get('crop'),showOriginalFirst=not same_asset)
            if same_asset:plan['shot']='detail'
        elif match['kind']=='video':
            plan.update(shot='context' if continuous else 'establish',
                        composition='media-wide',motion='hold',
                        reason='Actual local footage; retain original motion and selected source interval')
            # No artificial push/pan over a real video, and no inferred tracked
            # subject from a filename or single OCR time sample.
        else:
            plan.update(shot='context' if same_asset else 'establish',
                        composition='media-wide',motion='hold',
                        reason='Local still association; retain the full image without inventing a detail region')
            if detail:
                plan['shot']='detail'
                plan['reason']='Detail requested but no verified detail region; show original still'
        return plan
    if evidence:
        plan.update(shot='evidence',composition='missing',reason='Authentic media required but no sufficiently supported local source',
                    mediaKind='video' if _VIDEO.search(text) else 'image')
        return plan
    if native:
        if process or cue.get('phase'):
            plan.update(shot='process',motion='path',reason='Narration describes a process; native source-grounded action only')
        elif detail or cue.get('hasMetric'):
            plan.update(shot='detail',motion='reveal' if duration>=1 else 'hold',reason='Narrated detail or measure; use existing precise native visual')
        elif context or not prev or not linked:
            plan.update(shot='establish',reason='New source context; establish a coherent subject layout')
        elif linked:
            plan.update(shot='context',transition='soft-continuity',reason='Adjacent narration shares actual source terms; preserve native subject identity only when composer verifies it')
        # A reflection does not automatically erase a relevant native visual.
        return plan
    plan.update(shot='quiet',composition='quiet',reason='Reflective beat without supported visual' if reflection else 'No source-supported media or native geometry; avoid filler')
    return plan


def direct_documentary_sequence(cues):
    if not isinstance(cues,list) or not 0<len(cues)<=240:raise ValueError('Invalid documentary sequence')
    plans=[]
    for i,cue in enumerate(cues):
        plan=direct_documentary_shot(cue,cue.get('match') if isinstance(cue,dict) else None,
                                    plans[-1] if plans else None,cues[i+1] if i+1<len(cues) else None)
        plans.append(plan)
    return plans

def plan_shots(cues,matches):
    """Two-pass router convenience: each match paired with the original cue."""
    if not isinstance(cues,list) or not isinstance(matches,list) or len(cues)!=len(matches):
        raise ValueError('Documentary matches must align with source cues')
    return direct_documentary_sequence([{**cue,'match':match} if isinstance(cue,dict) else cue
                                         for cue,match in zip(cues,matches)])


def bridge_for(previous,current,previous_scene,scene):
    """Contextual editorial bridges on the receiving scene only.
    Native cue times remain immutable. A true contiguous video match is a
    seamless splice; a missing placeholder or very short cue is never made
    into a fake camera effect. Distinct subjects use a soft visual handoff,
    while detail/source reveals use a gentle optical transition.
    """
    if not previous or not previous_scene or not current:return ("cut",0)
    if current.get("composition") in ("missing","quiet") or previous.get("composition") in ("missing","quiet"):return ("cut",0)
    duration=float(scene["duration"])
    prior_duration=float(previous_scene["duration"])
    cap=min(duration*.35,prior_duration*.34,1.15)
    if cap<.24:return ("cut",0)
    p_asset=next((e.get("documentaryMedia") for e in previous_scene["elements"] if e.get("documentaryMedia")),None)
    c_asset=next((e.get("documentaryMedia") for e in scene["elements"] if e.get("documentaryMedia")),None)
    if current.get("transition")=="match" and p_asset and c_asset and p_asset["kind"]==c_asset["kind"]=="video" and p_asset["assetId"]==c_asset["assetId"] and p_asset["crop"]==c_asset["crop"]:
        return ("cut",0)
    # Repeated identical evidence frame may remain the very same source plane.
    if p_asset and c_asset and p_asset["assetId"]==c_asset["assetId"] and p_asset["crop"]==c_asset["crop"] and p_asset["kind"]=="image":
        return ("dissolve",round(min(cap,.50),2))
    is_detail=current.get("shot") in ("detail","evidence") or current.get("motion")=="reveal"
    is_record=current.get("composition")=="verified-document-cutout"
    # Source→excerpt and contextual close-ups share an optical push. The
    # record→chart transition is a soft handoff (not a second abrupt slide).
    if c_asset and is_record:
        return ("wipe",round(min(cap,1.05),2))
    if c_asset and is_detail:
        return ("zoom",round(min(cap,.82),2))
    return ("dissolve",round(min(cap,.78),2))
