"""Bounded compositional editorial shot planner atop existing semantic IR.

Partitions original source evidence only at explicit finite clause/discourse
boundaries. Distinguishes a physical event from a qualitative relation and
conditional/negative/unknown scope. Each accepted shot owns exact character
spans and original cue/word clock, and renders with existing procedural
modules. No new topic vocabulary, new assets, language-model dependency or
arbitrary open-domain inference.
"""
import re,copy,math
CONDITIONAL={'if','unless','suppose','imagine','might','could','would','may','perhaps','whether'}
CONNECT={'and':'coordinate','then':'sequence','but':'contrast','whereas':'comparison','while':'concurrent','because':'cause','so':'cause','however':'contrast','although':'qualifier'}
# Do not create independent shots for relative clause heads.
UNSPLIT={'which','who','that','when','before','after','or'}
def u16(s,i):return len(s[:i].encode('utf-16-le'))//2
def span(s,start,end):
    return {'text':s[start:end],'start':u16(s,start),'end':u16(s,end),'charStart':start,'charEnd':end}
def exact(s,v):
    try:return s.encode('utf-16-le')[2*v['start']:2*v['end']].decode('utf-16-le')==v['text']
    except (UnicodeError,TypeError,KeyError):return False
def finite(ts,ir):
    # Existing finite lexical grammar and auxiliaries, not a guessed list
    # of subjects/topics. Refuse standalone noun groups/coordination.
    return len(ts)>=3 and any(t.low in ir.EN_FORMS or t.low in ir.AUX for t in ts[1:])
def sentence_groups(s,ts):
    groups=[];a=0
    for i,t in enumerate(ts):
        if i and re.search(r'[.;!?]',s[ts[i-1].end:t.start]):
            groups.append((a,i));a=i
    if a<len(ts):groups.append((a,len(ts)))
    return groups
def classify(text,ir,repre,relation,scope=None):
    if scope:return {'kind':'protected','reason':scope}
    if ir.NEG.search(text):
        return {'kind':'protected','reason':'Negated or uncertain proposition; no asserted physical motion'}
    typed=ir.compile_ir(text)
    if typed.get('status')=='compiled' and len(typed['events'])==1:return {'kind':'physical','ir':typed}
    rp=repre.compile(text)
    if rp:return {'kind':'qualitative' if rp['type']=='change' else 'mechanism','representation':rp}
    rel=relation(text)
    if rel and rel[0] in ('comparison','contrast','cause'):
        return {'kind':'relation','relation':{'kind':rel[0],'terms':[rel[1],rel[3]],'connective':rel[2]},'reason':'Explicit source relationship; no physical mechanism asserted'}
    return {'kind':'literal','reason':'Unsupported/ambiguous proposition; exact source text only'}
def nominal_sequence(source,ir,clock):
    """A bounded, punctuated rhetorical list, not a finite-clause split.

    Each item owns its exact original phrase and source token clock. The
    independent visual callback may render any supported item as actual art.
    """
    text=source['caption']
    if re.search(r'[?？]|\b(?:not|never|no|if|unless|would|might|could|should|may|perhaps)\b',text,re.I):return None
    items=[]
    for m in re.finditer(r'[^,.;!?]+',text):
        raw=m.group();a=m.start()+len(raw)-len(raw.lstrip());b=m.end()-len(raw)+len(raw.rstrip())
        if a>=b:continue
        ts=ir.tokenize(text[a:b])
        if not ts:return None
        lows=[t.low for t in ts]
        if lows[0] in ('and','or'):
            a+=ts[0].end
            while a<b and text[a].isspace():a+=1
            ts=ir.tokenize(text[a:b]);lows=[t.low for t in ts]
        if not lows or len(lows)>6 or any(w in ir.AUX or w in ir.EN_FORMS or w in CONNECT or w in UNSPLIT for w in lows):return None
        core=lows[1:] if lows[0] in ('a','an','the') else lows
        if not core or any(w in ('of','with','for','from','at','by','to','into','onto','beside','under','above','near') for w in core):return None
        items.append((span(text,a,b),core))
    if not 3<=len(items)<=5:return None
    # High-confidence parallel form: repeated lexical opening (including a
    # one-word first emphasis), OR distinct complete nominal phrases each
    # containing at least two tokens. Bare unrelated words remain ambiguous.
    common=len({w[0] for _,w in items})==1
    if not common and any(len(w)<2 for _,w in items):return None
    if not any(len(w)>1 for _,w in items):return None
    units=[]
    for sp,_ in items:
        c=clock(source,sp)
        if not c:return None
        units.append({'span':sp,'kind':'rhetorical','discourse':'sentence','connector':None,'reason':'Parallel source nominal emphasis','clock':c})
    cuts=[0.]+[u['clock']['startSec']-source['startSec'] for u in units[1:]]+[source['duration']]
    if any(b-a<.4 for a,b in zip(cuts,cuts[1:])):return None
    for u,a,b in zip(units,cuts,cuts[1:]):u['window']=[round(a,5),round(b,5)]
    return {'version':1,'mode':'sequence','units':units,'sourceText':text}

def build(source,ir,repre,relation,clock):
    text=source['caption'];ts=ir.tokenize(text)
    if ir.language(ts)!='en' or len(ts)<5:return None # prototype scope explicit
    nominal=nominal_sequence(source,ir,clock)
    if nominal:return nominal
    groups=sentence_groups(text,ts);units=[];has_complex=len(groups)>1
    for begin,end in groups:
        g=ts[begin:end];raw=text[g[0].start:g[-1].end]
        # Whole conditional/qualifier is protected, including dependent
        # consequence. Do not split "if X, Y" and assert Y.
        has_cond=bool(any(t.low in CONDITIONAL for t in g) or g[0].low in ('although','when','before','after') or re.search(r'\?',text[g[-1].end:(ts[end].start if end<len(ts) else len(text))]))
        if has_cond:
            has_complex=has_complex or len(g)>6
            units.append({'span':span(text,g[0].start,g[-1].end),'discourse':'qualified','connector':None,**classify(raw,ir,repre,relation,'Conditional, modal or dependent scope is not an asserted event')});continue
        # Candidate explicit discourse boundaries. Every emitted piece
        # must be finite under existing grammar. No splitting noun lists.
        candidates=[i for i,t in enumerate(g) if 0<i<len(g)-1 and t.low in CONNECT]
        selected=None
        # Small exhaustive partition over explicit connectors; choose
        # maximum validated complete finite pieces; abstain on ambiguous
        # equally ranked boundaries. Bound to four per scene.
        if len(candidates)>0 and len(candidates)<=5:
            from itertools import combinations
            picks=[]
            for k in range(1,min(3,len(candidates))+1):
                for cuts in combinations(candidates,k):
                    chunks=[];start=0
                    for cut in cuts:chunks.append((start,cut));start=cut+1
                    chunks.append((start,len(g)))
                    if any(not finite(g[a:b],ir) and not repre.compile(text[g[a].start:g[b-1].end]) for a,b in chunks):continue
                    if any(any(t.low in UNSPLIT for t in g[a+1:b]) and not (ir.compile_ir(text[g[a].start:g[b-1].end]).get('status')=='compiled') for a,b in chunks):
                        # Relative/dependent structure not understood;
                        # allow as literal only if no artificial split.
                        continue
                    vals=[classify(text[g[a].start:g[b-1].end],ir,repre,relation) for a,b in chunks]
                    known=sum(v['kind'] in ('physical','mechanism','qualitative') for v in vals)
                    if known: picks.append((known,len(chunks),chunks,cuts,vals))
            if picks:
                best=max((x[0],x[1]) for x in picks);top=[x for x in picks if (x[0],x[1])==best]
                if len(top)==1:selected=top[0]
        if not selected:
            v=classify(raw,ir,repre,relation)
            if v['kind']=='relation' and any(t.low in ('because','whereas','while','but','however') for t in g):has_complex=True
            units.append({'span':span(text,g[0].start,g[-1].end),'discourse':'sentence','connector':None,**v})
        else:
            has_complex=True;_,_,chunks,cuts,vals=selected
            for i,(a,b) in enumerate(chunks):
                connector=None if i==0 else span(text,g[cuts[i-1]].start,g[cuts[i-1]].end)
                units.append({'span':span(text,g[a].start,g[b-1].end),'discourse':'sentence' if i==0 else CONNECT[g[cuts[i-1]].low],'connector':connector,**vals[i]})
    if not has_complex or len(units)>5:return None
    # V88 explicit linked flow stage has priority in caller. A complex
    # unknown may not get extra visuals merely because split succeeded.
    if len(units)==1 and units[0]['kind'] not in ('protected','relation'):return None
    if not any(u['kind'] in ('physical','mechanism','qualitative','protected','relation') for u in units):return None
    # Clock is resolved from original source rows and token ordinal,
    # not derived from equal-duration arbitrary cuts.
    for u in units:
        c=clock(source,u['span'])
        if not c:return None
        u['clock']=c
    cuts=[0.]
    for i in range(1,len(units)):
        t=units[i]['clock']['startSec']-source['startSec']
        if units[i]['connector']:
            cc=clock(source,units[i]['connector'])
            if cc:t=cc['startSec']-source['startSec']
        cuts.append(t)
    cuts.append(source['duration'])
    # Do not make unreadably tiny subshots.
    if any(b-a<.55 for a,b in zip(cuts,cuts[1:])):return None
    for u,a,b in zip(units,cuts,cuts[1:]):u['window']=[round(a,5),round(b,5)]
    # Explicit causality/concurrency/contrast relations are kept in
    # evidence trace. Two supported physical clauses in 'while' or
    # 'whereas' get a concurrent comparison view rather than falsely
    # asserting consecutive physical actions.
    mode='parallel' if len(units)==2 and units[1]['discourse'] in ('concurrent','comparison') and all(u['kind']=='physical' for u in units) else 'sequence'
    if any(u['discourse'] in ('concurrent','qualifier') for u in units) and mode!='parallel':
        # Avoid representing simultaneous/dependent events in a made-up
        # order when one clause is unsupported. Preserve entire relation.
        u={'span':span(text,0,len(text)),'kind':'protected','reason':'Concurrent/dependent clause relation not fully grounded','discourse':'qualified','connector':None,'window':[0,source['duration']]}
        c=clock(source,u['span'])
        if not c:return None
        u['clock']=c;units=[u];mode='sequence'
    return {'version':1,'mode':mode,'units':units,'sourceText':text}

def meta_window(source,u,start,end,aspect=None):
    # Native subcomposition source wrapper: exact clause text; original
    # source clock accessed by timing() with bounded token ordinal.
    s=copy.deepcopy(source);s['id']=source['id']+'-shot-'+str(u['span']['start']);s['caption']=u['span']['text'];s['duration']=end-start;s['startSec']=source['startSec']+start
    s['rows']=[{'text':s['caption'],'startSec':0,'endSec':s['duration']}]
    s['beats']=[x-start for x in source.get('beats',[]) if start<=x<=end]
    s['pauses']=[];s['claims']=[];s['_shotSource']={'original':source,'span':u['span'],'offset':start}
    return s
def neutral_text(comp,u):
    # Protected/unknown clause text exactly as spoken. No generic
    # placeholder card, no fabricated pictogram. Text-only is deliberate.
    val=u['span']['text']
    if u.get('connector') and u['discourse'] not in ('coordinate','sentence'):val=u['connector']['text']+' '+val
    e=comp.text('Source clause text',val,7,22,86,56,96 if comp.wide else 86,False,anchor=val,maxlines=4,animated=False)
    if e:e['textAlign']='center';e.pop('typeMotion',None);e['motionTracks']={'opacity':comp.track([(0,1,'hold'),(comp.d,1,'hold')])}
    return bool(e)
def render_unit(comp,u,source,timing,modules,previous=None):
    typ=u['kind'];ok=False;trace=None;ir=u.get('ir')
    if typ=='physical' and ir:
        g=modules['grammar'].plan(comp,ir)
        if g:trace=modules['grammar'].emit(comp,g,timing);ok=bool(trace)
        if not ok:
            trace=modules['mechanism'].retained_liquid(comp,ir,previous,modules['components'],modules['world'],modules['art'],modules['catalog'],timing) or modules['mechanism'].liquid_transfer(comp,ir,modules['components'],modules['world'],modules['art'],modules['catalog'],timing);ok=bool(trace)
        if not ok:
            ok=modules['components'].render(comp,ir,modules['art'],modules['catalog'],modules['world'],timing,modules['artwork_view'])
    elif typ in ('mechanism','qualitative'):
        p=u['representation']
        trace=modules['mechanism'].separation(comp,p,modules['components'],modules['world'],modules['art'],modules['catalog'],timing)
        ok=bool(trace)
        if not ok:ok=modules['representation'].render(comp,p,modules['components'],modules['world'],modules['art'],modules['catalog'],timing)
    if typ=='rhetorical' and modules.get('nominal_visual'):
        ok=bool(modules['nominal_visual'](comp,u))
    rendered_kind='native physical or qualitative' if ok else 'literal text'
    if not ok:
        comp.layers=[];comp.layout='shot_text';neutral_text(comp,u)
    else:
        # Use existing V92 design system in place; no new art asset.
        if comp.layout=='grammar_surface':pass
        elif typ!='rhetorical':
            rec={'type':'mechanism_'+trace['kind'],'rendered':True,'mechanism':trace} if trace and trace.get('kind') else {'type':'semantic_'+ir['events'][0]['frame'] if ir else 'representation_'+u['representation']['type'],'rendered':True,'semanticIR':ir}
            applied=modules['stage'].apply(comp,rec)
            if not applied:modules['visual'].apply(comp,rec)
    # A full opaque local background is necessary because subshot
    # background color cannot itself be keyframed by the existing editor.
    back=comp.shape('Editorial shot background',0,0,100,100,comp.bg);comp.layers.remove(back);comp.layers.insert(0,back)
    return rendered_kind,trace
def transform(e,local,master,window,box,shot_id,seq,hold_panel=False):
    e=copy.deepcopy(e);a,b=window;d=master.d
    # Projection preserves aspect. In split view local square canvas fits
    # its physical panel; full-frame sequence needs no scaling.
    x,y,w,h=box
    for k,off,scale in [('x',x,w),('y',y,h),('width',0,w),('height',0,h)]:
        e[k]=round(off+e[k]*scale/100,6)
    tracks=e.get('motionTracks',{})
    def map_t(t):return (a+t*local.d)/d
    for channel,keys in list(tracks.items()):
        if channel=='opacity':continue
        out=[]
        for k in keys:
            val=k['value']
            if channel=='x':val=x+val*w/100
            if channel=='y':val=y+val*h/100
            out.append({**k,'at':round(max(0,min(1,map_t(k['at']))),6),'value':round(val,6)})
        tracks[channel]=out
    # Text size in native canvas units scales with projected physical
    # width; no arbitrary rasterization.
    factor=w*master.w/(100*local.w)
    if e.get('text'):e['fontSize']=max(14,round(e['fontSize']*factor));e.pop('typeMotion',None)
    op=tracks.get('opacity') or [{'at':0,'value':e.get('opacity',1),'easing':'hold'},{'at':1,'value':e.get('opacity',1),'easing':'hold'}]
    first=op[0]['value'] if op else 1
    keys=[]
    if a>0:keys.append({'at':0,'value':0,'easing':'hold'})
    for k in op:keys.append({**k,'at':round(max(0,min(1,map_t(k['at']))),6)})
    if seq and b<d-.000001:
        # Hold through the final rendered frame of the old shot then cut.
        last=op[-1]['value'];edge=max(a/d,(b-.001)/d)
        if keys and keys[-1]['at']>=edge:keys[-1]['at']=round(edge,6)
        keys.append({'at':round(b/d,6),'value':0,'easing':'hold'})
        keys.append({'at':1,'value':0,'easing':'hold'})
    else:
        keys.append({'at':1,'value':op[-1]['value'],'easing':'hold'})
    # Stable duplicate-timestamp resolution.
    tracks['opacity']=list({k['at']:k for k in keys}.values());tracks['opacity'].sort(key=lambda k:k['at'])
    e['motionTracks']=tracks;e['opacity']=1;e['animation']='none';e.pop('typeMotion',None)
    e['shotWindow']={'planId':master.s['id']+'-shot-plan','shotId':shot_id,'startSec':a,'endSec':b,'mode':'sequence' if seq else 'parallel','panel':list(box)}
    if e.get('nativeRig'):e['nativeRig']['instanceId']=shot_id+'-'+e['nativeRig']['instanceId']
    return e
def execute(master,plan,Composition,timing,modules):
    old=list(master.layers);made=[];results=[]
    try:
        parallel=plan['mode']=='parallel';source=master.s
        if parallel:
            # Two source-owned views, no generic boxes. Square local
            # staging in physical square panels, aspect preserved.
            if master.wide:
                cellw=46;cellh=cellw*master.w/master.h
                boxes=[(2,(82-cellh)/2,cellw,cellh),(52,(82-cellh)/2,cellw,cellh)]
            else:
                cellh=39;cellw=cellh*master.h/master.w
                boxes=[((100-cellw)/2,2,cellw,cellh),((100-cellw)/2,43,cellw,cellh)]
        else:boxes=[(0,0,100,100)]*len(plan['units'])
        previous=None
        for i,(u,box) in enumerate(zip(plan['units'],boxes)):
            if parallel:a,b=0,master.d
            else:a,b=u['window']
            sub=meta_window(source,u,a,b);local=Composition(sub,i,'1:1' if parallel else master.aspect)
            rendered,trace=render_unit(local,u,source,timing,modules,previous if not parallel else None)
            previous=trace if trace and trace.get("kind")=="liquid-transfer" else None
            # Local validation before independent temporal projection.
            local.verify_media_layout()
            sid=source['id']+'-shot-'+str(i)
            for e in local.layers:made.append(transform(e,local,master,(a,b),box,sid,not parallel))
            results.append({'source':u['span'],'kind':u['kind'],'discourse':u['discourse'],'connector':u['connector'],'clock':u['clock'],'window':[a,b],'panel':box,'rendered':rendered,'nativeParts':sum(bool(e.get('vectorForge')) for e in local.layers),'program':trace})
        # A protected/unknown whole-text is genuine abstention. Require
        # at least one native shot for ordinary composition; otherwise
        # only protect explicit uncertain scope.
        if all(u['rendered']=='literal text' for u in results) and not any(u['kind'] in ('protected','relation','rhetorical') for u in results):return None
        # The actual caption contains the discourse connective. The
        # explicit comparison geometry supplies the visual distinction;
        # avoid an illegible duplicate glyph over the narrow panel gutter.
        master.layers=old+made;master.layout='compositional_shot_plan'
        master.verify_media_layout()
        return {'version':1,'mode':plan['mode'],'sourceText':plan['sourceText'],'shots':results}
    except (ValueError,TypeError,KeyError,AttributeError,AssertionError,ZeroDivisionError):
        master.layers=old;return None
