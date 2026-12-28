"""Conservative, source-owned world staging for Default Explainer.

Consume exact source grammar + validated syntax graph, never assume a
domain-specific story. A transfer is a topology with distinct origin,
destination and moving payload, not a pair of independent nouns. Physical
contact is staged in one visual plane. Unclear/negative/measurement inputs
abstain, preserving the existing engine. All geometry remains editable.
"""
import re, math
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
from unicodedata import normalize

ARTICLE=r'(?:a|an|the|this|that|their|its|your|our|his|her|some|several)'
WORD=r"[A-Za-z][A-Za-z'-]*"
# Explicit argument boundary; there is no inference from a clause containing
# e.g. "the controller directs the battery" without the actual relation.
END=r'(?=\s*(?:[,;.!?]|$)|\s+(?:which|that|where|while|when|before|after|and|but|because|during|until|so)\b)'
NOMINAL=rf'(?:(?:{ARTICLE})\s+)?{WORD}(?:\s+{WORD}){{0,3}}?'
TRANSFER=re.compile(rf'(?P<action>carr(?:y|ies|ied|ying)|send(?:s|ing|t)?|deliver(?:s|ed|ing)?|transfer(?:s|red|ring)?|transport(?:s|ed|ing)?|conduct(?:s|ed|ing)?|channel(?:s|ed|ing)?|direct(?:s|ed|ing)?|pump(?:s|ed|ing)?|flow(?:s|ed|ing)?|travel(?:s|led|ing)?|move(?:s|d|ing)?|run(?:s|ning)?|circulat(?:es?|ed|ing))\s+(?:(?P<payload>{NOMINAL})\s+)?from\s+(?P<origin>{NOMINAL})\s+(?:to|towards?|into)\s+(?P<destination>{NOMINAL}){END}',re.I)
CHAIN=re.compile(rf'^\s*[,;]?\s*(?:which|that|it|there it)\s+(?P<action>directs?|sends?|transfers?|carries|pumps?|conducts?|channels?|moves?)\s+(?:it|them|this|that)\s+(?:to|towards?|into)\s+(?P<destination>{NOMINAL}){END}',re.I)
TRAVERSE=re.compile(rf'(?P<actor>{ARTICLE}\s+{WORD}(?:\s+{WORD}){{0,3}}?)\s+(?P<action>cross(?:es|ed|ing)?|travers(?:es?|ed|ing)|(?:roll|walk|travel|drive|move|slide|float|sail|swim)(?:s|ed|ing)?\s+(?:across|along|over))\s+(?P<target>{NOMINAL}){END}',re.I)
# Direct source-owned transport from actor itself toward a destination.
DIRECT=re.compile(rf'(?:^|[;,]|\band\b|\bwhile\b|\bwhen\b)\s*(?P<actor>{NOMINAL})\s+(?P<action>pumps?|sends?|carries|supplies|feeds?|directs?|conducts?|transfers?|reaches|flows?)\s+(?:(?P<payload>{NOMINAL})\s+(?:to|towards?|into)\s+|(?:to|towards?|into)\s+)?(?P<destination>{NOMINAL}){END}',re.I)
CONTACT=re.compile(rf'(?P<actor>{ARTICLE}\s+{WORD}(?:\s+{WORD}){{0,3}}?)\s+(?P<action>rest(?:s|ed|ing)?|sit(?:s|ting)?|stand(?:s|ing)?|lies?|is placed|is resting|is sitting|is standing)\s+(?:on|atop|on top of)\s+(?P<target>{NOMINAL}){END}',re.I)
UNSAFE=re.compile(r'\b(?:if|would|could|might|imagine|no|not|never|without|neither|nor)\b|[?？]',re.I)
# Noun text cannot contain a recognized syntactic action/coordination or
# pronoun subject. A bounded grammatical extraction complements broad
# malformed sourceGraph spans without treating them as arbitrary keywords.
BAD_NOUN=re.compile(r'\b(?:and|but|or|which|then|when|where|with|from|through|toward|to|into|that|this|can|will|is|are|was|were|has|have|does|do|goes|moves|carries|converts|stores|the)\b',re.I)
STOP={'i','you','it','them','they','he','she','we','there','here','which','that','this','someone','something','power','current','charge','controller'}
AMBIGUOUS={'panel','controller','power','current','charge','cell','bank','port','key','light','mouse','terminal','board'}
# Named transport media are factual source concepts that can be staged
# as schematic flow even when the exact endpoint drawings are absent.
# We never invent a pipe, tank shape or literal molecule.
FLOW_MEDIUM={'water','liquid','air','gas','electricity','blood','heat','energy','signal','signals','steam','oil','fuel'}
def norm(s):
    return ' '.join(re.findall(r"[\w'-]+",s.casefold()))
def strip_article(s):
    return re.sub(rf'^{ARTICLE}\s+','',s,flags=re.I).strip()
def phrase_ok(s):
    n=strip_article(norm(s))
    return bool(n and 1<=len(n.split())<=4 and n not in STOP-{'controller','power','current','charge'} and not BAD_NOUN.search(n))
def exact_match(text,phrase):
    return bool(re.search(r'(?<!\w)'+re.escape(phrase)+r'(?!\w)',text,re.I))
def graph_support(g,phrase):
    """Exact whole-word ownership of the noun phrase/its nominal head.
    Even a broad malformed node may contain the actual explicit source span.
    The explicit directional clause, not the broad graph edge, defines order."""
    head=strip_article(phrase).split()[-1]
    return any(exact_match(n['text'],phrase) or exact_match(n['text'],head) for n in g['nodes'].values())
def class_vehicle(name):
    # Correct the old common vehicle renderer that depicted all trucks
    # and buses as passenger cars. These are generic literal vehicle
    # class drawings, not a scene template or identifiable make/model.
    if re.search(r'\btrucks?\b',name,re.I):
        p=[('M 8 28 H 99 V 70 H 8 Z','#789EAC','#243943',1.2,1),
           ('M 13 35 H 94 V 63 H 13 Z','#ABC5C5','none',0,1),
           ('M 98 35 H 128 L 151 54 V 70 H 98 Z','#5D8499','#243943',1.2,1),
           ('M 105 41 H 126 L 138 54 H 105 Z','#203B4C','none',0,1),
           ('M 7 68 H 153 V 77 H 7 Z','#2D434E','none',0,1),
           ('M 21 77 A 12 12 0 1 1 45 77 A 12 12 0 1 1 21 77 M 112 77 A 12 12 0 1 1 136 77 A 12 12 0 1 1 112 77 Z','#15242D','none',0,1),
           ('M 28 77 A 5 5 0 1 1 38 77 A 5 5 0 1 1 28 77 M 119 77 A 5 5 0 1 1 129 77 A 5 5 0 1 1 119 77 Z','#B7C4C3','none',0,1)]
        return 'Truck vehicle illustration',(0,0,160,100),p
    if re.search(r'\bbus(?:es)?\b',name,re.I):
        p=[('M 8 26 H 136 Q 151 26 151 42 V 72 H 8 Z','#7696AA','#243943',1.6,1),
           ('M 8 58 H 151 V 70 H 8 Z','#435E70','none',0,1),
           ('M 16 33 H 38 V 52 H 16 Z M 43 33 H 65 V 52 H 43 Z M 70 33 H 92 V 52 H 70 Z M 97 33 H 120 V 52 H 97 Z M 126 33 H 138 L 147 48 H 126 Z','#D4E2DF','none',0,1),
           ('M 26 74 A 13 13 0 1 1 52 74 A 13 13 0 1 1 26 74 M 109 74 A 13 13 0 1 1 135 74 A 13 13 0 1 1 109 74 Z','#15242D','none',0,1),
           ('M 33 74 A 6 6 0 1 1 45 74 A 6 6 0 1 1 33 74 M 116 74 A 6 6 0 1 1 128 74 A 6 6 0 1 1 116 74 Z','#B7C4C3','none',0,1)]
        return 'Bus vehicle illustration',(0,0,160,100),p
    return None

def resolve(phrase,caption,requests,art,catalog,prior_scene):
    if not phrase_ok(phrase) or not exact_match(caption,phrase):return None
    name=strip_article(phrase);key=norm(name);words=key.split()
    vehicle=class_vehicle(name)
    if vehicle:
        return {'phrase':phrase,'name':name,'identity':key,'request':{'kind':'image','subject':phrase,'sourceText':phrase,'_contextArt':vehicle},'art':vehicle,'continued':False}
    # Recover an unambiguous literal repeated entity from the prior actual
    # scene. "the panel" can preserve "solar panel"; no unrelated topic carry.
    if re.match(r'^(?:the|this|that)\s+',phrase,re.I) and prior_scene:
        matches=[]
        for e in prior_scene.get('elements',[]):
            q=e.get('reservedMedia',{})
            subject=q.get('subject','')
            if not subject or not e.get('vectorForge'):continue
            if norm(strip_article(subject))==key or (len(words)==1 and norm(strip_article(subject)).split()[-1:]==words):
                matches.append((norm(strip_article(subject)),subject,e))
        distinct={m[0] for m in matches}
        if len(distinct)==1:
            _,subject,e=matches[0]
            d=e['vectorForge'];owned=(e['label'].split(' · ')[0],tuple(d['viewBox']),[(p['d'],p['fill'],p['stroke'],p['strokeWidth'],p['opacity']) for p in d['paths']])
            return {'phrase':phrase,'name':name,'identity':subject,'request':{'kind':'image','subject':subject,'sourceText':phrase,'_contextArt':owned},'art':owned,'continued':True}
    q={'kind':'image','subject':phrase,'sourceText':phrase,'_editorialMaterial':True}
    # Exact existing editorial ownership restores e.g. anatomical heart,
    # lungs or a solar array when the old factual family catalogue alone
    # lacks it. Never choose a broader neighboring noun.
    for old in requests:
        source=norm(strip_article(old.get('sourceText','')))
        subject=norm(strip_article(old.get('subject','')))
        if (key in {source,subject} or source and key.endswith(' '+source) and len(source.split())>=2) and source and subject:
            owned=art(old,caption)
            if owned:
                q={'kind':'image','subject':old['subject'],'sourceText':phrase,'_contextArt':owned}
                return {'phrase':phrase,'name':name,'identity':subject,'request':q,'art':owned,'continued':False}
    # Never treat ambiguous homonyms as physical shapes; label exactly.
    if key not in AMBIGUOUS:
        a=art(q,caption)
        if not a:
            keys=catalog.keys(phrase)
            if keys:
                q['_catalogKey']=keys[0];a=art(q,caption)
        if a:
            return {'phrase':phrase,'name':name,'identity':key,'request':q,'art':a,'continued':False}
    # Exact label is meaningful even if shape unavailable; no guessed
    # drawing of unknown device, destination, molecule or entity.
    return {'phrase':phrase,'name':name,'identity':key,'request':q,'art':None,'continued':False}


def plan(scene,g,requests,art,catalog,prior_scene):
    if not g or not g.get('asserted'):return
    text=scene['caption']
    # Reject uncertain/negated whole proposition rather than show a false
    # process. Independent unequivocal clauses are handled by legacy reader.
    # Reject actual conditional/negative language across the full source to
    # stay conservative. "instead of" in a later independent clause does
    # not negate a preceding explicit carriage event.
    if UNSAFE.search(text):return
    for m in TRANSFER.finditer(text):
        origin=m['origin'];dst=m['destination']
        if not (graph_support(g,origin) and graph_support(g,dst)):continue
        a=resolve(origin,text,requests,art,catalog,prior_scene);b=resolve(dst,text,requests,art,catalog,prior_scene)
        if not a or not b or a['identity']==b['identity']:continue
        # Both labels only would duplicate V81. At least one genuine
        # source-owned artwork must anchor the render.
        nodes=[a,b];links=[{'action':m['action'],'sourceText':m['action'],'from':a['phrase'],'to':b['phrase']}]
        c=CHAIN.match(text[m.end():])
        if c:
            target=resolve(c['destination'],text,requests,art,catalog,prior_scene)
            # Relative "which directs it" is exact continuation of the
            # previous destination; no inference for an independent actor.
            if target and graph_support(g,c['destination']) and target['identity'] not in {x['identity'] for x in nodes}:
                nodes.append(target);links.append({'action':c['action'],'sourceText':c['action'],'from':b['phrase'],'to':target['phrase']})
        payload=m['payload']
        if payload and not graph_support(g,payload):payload=None
        # Intransitive verbs have the actor as the actual moving payload.
        if not payload:
            before=text[:m.start()]
            mm=re.search(rf'(?P<actor>{ARTICLE}\s+{WORD}(?:\s+{WORD}){{0,2}}?)\s*$',before,re.I)
            if mm and graph_support(g,mm['actor']):payload=mm['actor']
            else:
                # Bare mass noun subject ("Water flows ...") is a
                # validated graph actor and explicit preceding source.
                matches=[n['text'] for n in g['nodes'].values() if n['role'] in ('actor','subject') and before.rstrip().casefold().endswith(n['text'].casefold()) and phrase_ok(n['text'])]
                if len(set(matches))==1:payload=matches[0]
        carried=resolve(payload,text,requests,art,catalog,prior_scene) if payload else None
        if not any(n['art'] for n in nodes) and not (carried and (carried['art'] or norm(strip_article(carried['phrase'])) in FLOW_MEDIUM)):continue
        # In "a truck carries boxes", actual carrier travels along the
        # conduit instead of a decorative dot. A stationary cable/pipe
        # does not travel: require a known moving vehicle/animal/person.
        before=text[:m.start()]
        mm=re.search(rf'(?P<actor>{ARTICLE}\s+{WORD}(?:\s+{WORD}){{0,2}}?)\s*$',before,re.I)
        carrier=resolve(mm['actor'],text,requests,art,catalog,prior_scene) if mm and graph_support(g,mm['actor']) else None
        if carrier and not mobile(carrier):carrier=None
        return {'kind':'world_transfer','nodes':nodes,'links':links,'payload':carried,'carrier':carrier,'sourceSpan':m.group(0)}
    # Direct flow differs from a general verb/argument diagram: the
    # actual transport verb and grammatical subject establish direction.
    for m in DIRECT.finditer(text):
        # Do not reinterpret the explicit origin as part of payload.
        # A failed from/to route must abstain; it cannot be silently
        # converted into "actor → destination" and lose the true origin.
        if re.search(r'\bfrom\b',m.group(0),re.I):continue
        actor=re.sub(r'^(?:when|while|after|before|so)\s+','',m['actor'],flags=re.I);dst=m['destination'];payload=m['payload']
        if not graph_support(g,dst):continue
        # Only source-local complete nominal phrases. An explicit noun
        # plus active verb is stronger evidence than a broad ASR graph;
        # permit a source actor omitted from graph only if its actual
        # phrase has a real supported drawing.
        if len(strip_article(actor).split())>3 or len(strip_article(dst).split())>3:continue
        a=resolve(actor,text,requests,art,catalog,prior_scene);b=resolve(dst,text,requests,art,catalog,prior_scene)
        if not a or not b or a['identity']==b['identity'] or not (a['art'] or b['art']):continue
        if not graph_support(g,actor) and not a['art']:continue
        carried=resolve(payload,text,requests,art,catalog,prior_scene) if payload and phrase_ok(payload) else None
        return {'kind':'world_transfer','nodes':[a,b],'links':[{'action':m['action'],'sourceText':m['action'],'from':actor,'to':dst}],'payload':carried,'sourceSpan':m.group(0)}
    for regex,kind in [(TRAVERSE,'world_traverse'),(CONTACT,'world_contact')]:
        for m in regex.finditer(text):
            # Multi-noun ASR phrase (e.g. "the river bank well trains")
            # is not a trustworthy nominal actor even if graph contains it.
            if len(strip_article(m['actor']).split())>2 or len(strip_article(m['target']).split())>3:continue
            if not graph_support(g,m['actor']) or not graph_support(g,m['target']):continue
            a=resolve(m['actor'],text,requests,art,catalog,prior_scene);b=resolve(m['target'],text,requests,art,catalog,prior_scene)
            if not a or not b or not a['art'] or not b['art']:continue
            # Only surfaces with a designed editable contact port.
            surface=surface_kind(b)
            if not surface:continue
            return {'kind':kind,'nodes':[a,b],'links':[{'from':a['phrase'],'to':b['phrase'],'action':m['action'],'sourceText':m['action']}],'sourceSpan':m.group(0),'surface':surface}

def mobile(a):
    if not a or not a['art']:return False
    label=a['art'][0].casefold()
    return any(k in label for k in ('vehicle','rail vehicle','vessel','bicycle','ship','aircraft','helicopter','human figure','bird illustration','animal','pet illustration','car illustration','train illustration'))

def surface_kind(b):
    label=b['art'][0].casefold()
    name=norm(strip_article(b['phrase'])).split()[-1]
    # Per-asset contact metadata describes existing vector geometry, not
    # a sentence/caption-specific template. Prefer explicit nouns.
    if name in {'bridge','bridges','viaduct','viaducts'}:return 'bridge'
    if name in {'table','tables','desk','desks'}:return 'table'
    if name in {'river','rivers','lake','lakes','sea','seas','water'}:return 'water'
    if name in {'road','roads','street','streets','highway','highways'}:return 'road'
    return None

def fit(comp,a,box,base=False):
    x,y,w,h=box
    if not a['art']:return box
    _,v,_=a['art'];ratio=max(.2,min(5,v[2]/v[3]))
    wa=w*comp.w/(h*comp.h)
    if wa>ratio:
        nw=h*comp.h*ratio/comp.w;x+=(w-nw)/2;w=nw
    else:
        nh=w*comp.w/ratio/comp.h;y+=h-nh if base else (h-nh)/2;h=nh
    return x,y,w,h

def text(comp,label,value,box,anchor,body=False):
    e=comp.text(label,value,*box,44 if body else 62,body,anchor=anchor,maxlines=2)
    if e:e['textAlign']='center'
    return e

def stable(comp,e,phrase):
    if e:
        e.pop('typeMotion',None)
        meta,_,_=comp.onset(phrase);e.update(meta)
        e['motionTracks']={'opacity':comp.track([(0,1,'hold'),(comp.d,1,'hold')])}
    return e

def draw_art(comp,a,box,label=None):
    x,y,w,h=fit(comp,a,box)
    if a['art']:
        # Native path remains a standalone replaceable media layer. For
        # explicitly integrated backgrounds the existing context-plane
        # semantics are used; the regular overlap validator remains active.
        name,view,paths=a['art']
        e=comp.vector(label or name+' · '+a['identity'],x,y,w,h,paths,view=view,reservedMedia={'kind':'image','subject':a['identity'],'sourceText':a['phrase']})
        comp.director_static.add(a['phrase'].casefold())
        return e
    return None

def flat_plane(comp,label,x,y,w,h,paths,bleed_bottom=False):
    # Expand absolute normalized geometry to the actual physical
    # rectangular viewBox. For an authored full-width ground/material
    # plane, continue its filled bottom edge under the independent
    # caption overlay without moving the existing contact/contour lines.
    bleed=bleed_bottom and getattr(comp,"explainer_full_background",False) and x==0 and w==100
    view_h=100-y if bleed else h
    ar=w*comp.w/(view_h*comp.h)
    def transform(d,filled):
        out=[]
        for m in re.finditer(r'([MLHVCSQTZ])([^MLHVCSQTZ]*)',d):
            op=m.group(1);nums=re.findall(r'[-+]?\d+(?:\.\d+)?',m.group(2))
            def coord(v,i):
                v=float(v)
                if op=='H' or op not in ('V','Z') and i%2==0:return round(v*ar,4)
                if not bleed:return v
                if filled and v==100:return 100
                return round(v*h/view_h,4)
            vals=[coord(v,i) for i,v in enumerate(nums)]
            out.append(op+(' '+' '.join(str(v) for v in vals) if vals else ''))
        return ' '.join(out)
    return comp.vector(label,x,y,w,view_h,[(transform(d,f!='none'),f,c,sw,o) for d,f,c,sw,o in paths],view=(0,0,round(100*ar,4),100))

def physical_surface(comp,surface,target,artwork_view):
    # A shared environmental ground plane, not a second icon rectangle.
    # It never implies a named location or unsupported surrounding objects.
    if surface=='table':
        flat_plane(comp,'Context scenery · Grounded table plane',0,65,100,19,[
            ('M 0 20 Q 24 10 49 20 T 100 20 V 100 H 0 Z','#203039','none',0,.8),
            ('M 0 20 Q 24 10 49 20 T 100 20','none','#496065',.65,.65)
        ],bleed_bottom=True)
    else:
        flat_plane(comp,'Context scenery · Shared environmental plane',0,45,100,37,[
            ('M 0 55 Q 24 43 49 55 T 100 55 V 100 H 0 Z', '#355B56','none',0,.88),
            ('M 0 68 Q 30 60 55 68 T 100 68 V 100 H 0 Z', '#294541','none',0,.95),
            ('M 0 83 Q 28 75 50 84 T 100 81 V 100 H 0 Z','#203635','none',0,.88),
            ('M 0 55 Q 24 43 49 55 T 100 55','none','#77928A',.8,.48)
        ],bleed_bottom=True)
    if surface=='road':
        base=flat_plane(comp,'Context scenery · '+target['phrase'],0,45,100,28,[
            ('M 0 32 H 100 V 100 H 0 Z','#3D4B56','none',0,1),
            ('M 0 33 H 100 M 0 97 H 100','none','#C7CDC6',1,.8),
            ('M 0 65 H 8 M 14 65 H 22 M 28 65 H 36 M 42 65 H 50 M 56 65 H 64 M 70 65 H 78 M 84 65 H 92 M 98 65 H 100','none','#E0B84F',1.5,1)
        ])
        base['reservedMedia']={'kind':'image','subject':target['identity'],'sourceText':target['phrase']}
        return base,53.8,8,92
    if surface=='water':
        base=flat_plane(comp,'Context scenery · '+target['phrase'],0,43,100,36,[
            ('M 0 7 Q 15 2 30 7 T 62 7 T 100 7 L 100 100 H 0 Z','#47798C','none',0,1),
            ('M 0 7 Q 15 2 30 7 T 62 7 T 100 7 V 29 Q 62 24 30 29 T 0 29 Z','#719AA2','none',0,.75),
            ('M 0 49 Q 27 38 56 49 T 100 48 V 76 Q 55 67 0 76 Z','#366A7B','none',0,.8),
            ('M 0 79 Q 29 69 58 78 T 100 77 V 100 H 0 Z','#294E64','none',0,.88),
            ('M 0 7 Q 15 2 30 7 T 62 7 T 100 7','none','#B9D3CD',1.1,.85),
            ('M 2 23 Q 19 19 37 23 T 72 24 T 98 23 M 0 40 Q 18 35 35 40 T 70 40 T 100 40','none','#B5D3D0',.62,.68),
            ('M 4 56 Q 20 51 34 55 M 49 55 Q 68 52 86 55 M 0 69 Q 23 63 47 69 T 100 69','none','#8CBAC3',.9,.78),
            ('M 2 86 Q 18 81 31 85 M 49 85 Q 67 79 89 85','none','#7EA3AE',.65,.64)
        ],bleed_bottom=True)
        base['reservedMedia']={'kind':'image','subject':target['identity'],'sourceText':target['phrase']}
        return base,45.5,8,92
    label,original,paths=target['art']
    view=artwork_view(paths,original)
    crop={**target,'art':(label,view,paths)}
    box=(2,33,96,45) if surface=='bridge' else (5,42,90,36)
    x,y,w,h=fit(comp,crop,box)
    base=comp.vector('Context scenery · '+target['phrase'],x,y,w,h,paths,view=view,reservedMedia={'kind':'image','subject':target['identity'],'sourceText':target['phrase']})
    # Explicit contact coordinates are authored against the original
    # asset view, converted into the cropped view for correct resting.
    port=65 if surface=='bridge' else 57
    lo,hi=(5,155) if surface=='bridge' else (22,98)
    yy=y+h*(port-view[1])/view[3]
    return base,yy,max(3,x+w*(lo-view[0])/view[2]),min(97,x+w*(hi-view[0])/view[2])

def render_physical(comp,p,timing,artwork_view):
    actor,target=p['nodes'];link=p['links'][0];surface=p['surface']
    base,ground,left,right=physical_surface(comp,surface,target,artwork_view);stable(comp,base,target['phrase'])
    label,view,paths=actor['art']
    view=artwork_view(paths,view)
    crop={**actor,'art':(label,view,paths)}
    box=(0,0,25 if comp.wide else 35,26 if comp.wide else 19)
    _,_,w,h=fit(comp,crop,box)
    if right-left<w+5:return False
    x=left if p['kind']=='world_traverse' else (left+right-w)/2;y=ground-h
    if y<3:return False
    # Use direct native paths, not artwork_view cropping: contact port is
    # relative to asset bounds and must remain geometrically stable.
    e=comp.vector('World actor · '+actor['phrase'],x,y,w,h,paths,view=view,reservedMedia={'kind':'image','subject':actor['identity'],'sourceText':actor['phrase']})
    stable(comp,e,actor['phrase']);comp.director_static.add(actor['phrase'].casefold())
    if p['kind']=='world_traverse':
        meta,a,b=timing(comp.s,link['sourceText'],'action');e.update(meta)
        end=min(comp.d,max(b,a+.55,comp.d-.2))
        e['motionTracks']['x']=comp.track([(0,x,'hold'),(a,x,'smooth'),(end,right-w,'hold'),(comp.d,right-w,'hold')])
        if re.search(r'\broll(?:s|ed|ing)?\b',link['action'],re.I) and re.search(r'\b(?:ball|sphere)\b',actor['phrase'],re.I):
            # Rolling rotation relates translation to actual drawn radius;
            # no unsupported spin of an entire train or bicycle.
            radius=max(1,w*comp.w/200);dist=(right-w-x)*comp.w/100
            angle=dist/radius*180/math.pi
            e['motionTracks']['rotation']=comp.track([(0,0,'hold'),(a,0,'smooth'),(end,angle,'hold'),(comp.d,angle,'hold')])
        # Existing generic choreography skips bespoke world animation
        # through a dedicated owned-ID guard in the composer.
        comp.world_owned.add(actor['phrase'].casefold())
    return True

def path_art(comp,pts):
    # use physical viewBox matching stage aspect. Coordinates are
    # converted from normalized stage to preserve line width and curves.
    sx=comp.w/comp.h*100
    x=lambda v:round(v*sx/100,4)
    a,b=pts
    if abs(a[1]-b[1])<.01:path=f'M {x(a[0])} {a[1]} H {x(b[0])}'
    else:path=f'M {x(a[0])} {a[1]} V {b[1]}'
    return path,(0,0,sx,100)

def render_transfer(comp,p,timing):
    nodes=p['nodes'];count=len(nodes);wide=comp.wide
    # A single integrated process surface. Endpoints align to a shared
    # route, rather than separate icon tiles. The route connects adjacent
    # source-owned ports, with an animated tracer moving on each leg.
    if wide:
        width=90/count
        lanes=[(5+i*width,13,width,35) for i in range(count)]
        hubs=[(x+w/2,56) for x,_,w,_ in lanes]
        horizon=flat_plane(comp,'Context scenery · Shared process plane',0,47,100,28,[
            ('M 0 8 H 100 V 100 H 0 Z','#203039','none',0,.9),
            ('M 0 8 H 100','none','#526D73',.55,.9),
            ('M 0 89 H 100','none','#18262F',.65,.9)
        ],bleed_bottom=True)
    else:
        h=66/count
        lanes=[(9,7+i*h,56,h-3) for i in range(count)]
        hubs=[(77,y+hh/2) for _,y,_,hh in lanes]
        horizon=flat_plane(comp,'Context scenery · Shared process plane',66,3,27,78,[
            ('M 10 0 H 98 V 100 H 10 Q 2 85 2 65 V 23 Q 2 7 10 0 Z','#203039','none',0,.9),
            ('M 12 2 V 98','none','#526D73',1,.8)
        ])
    # Main conduit and node connectors are background context because
    # they intentionally meet actual endpoint ports.
    moving_art=[]
    for i,(a,b) in enumerate(zip(hubs,hubs[1:])):
        d,v=path_art(comp,(a,b))
        col='#81C6C4'
        e=comp.vector('Context scenery · Source-linked conduit '+str(i+1),0,0,100,100,[(d,'none','#263940',2.4,1),(d,'none',col,1.15,.95)],view=v)
        link=p['links'][i];meta,start,end=timing(comp.s,link['sourceText'],'action')
        # The route is explanatory geometry; the tracer begins only with
        # the narrated verb and completes within the actual cue/scene.
        radius=1.2 if wide else 2.1
        x0,y0=a;x1,y1=b
        ph=radius*comp.w/comp.h
        dot=comp.vector('Context scenery · Traversing source payload '+str(i+1),x0-radius/2,y0-ph/2,radius,ph,[('M 50 0 A 50 50 0 1 1 50 100 A 50 50 0 1 1 50 0 Z','#E8D9A1','none',0,1)])
        dot.update(meta)
        _,destination_begin,destination_end=timing(comp.s,link['to'],'evidence')
        arrival=max(start+.55,end,destination_end)
        if i+1<len(p['links']):
            _,next_start,_=timing(comp.s,p['links'][i+1]['sourceText'],'action')
            if next_start>start+.4:arrival=min(arrival,next_start-.04)
        arrival=min(comp.d-.04,max(.04,arrival))
        if arrival<=start:arrival=min(comp.d,max(start+.05,comp.d))
        dot['motionTracks']={'opacity':comp.track([(0,0,'hold'),(start,1,'hold'),(arrival,1,'smooth'),(min(comp.d,arrival+.22),0,'hold')]),'x':comp.track([(0,x0-radius/2,'hold'),(start,x0-radius/2,'smooth'),(arrival,x1-radius/2,'hold'),(comp.d,x1-radius/2,'hold')]),'y':comp.track([(0,y0-ph/2,'hold'),(start,y0-ph/2,'smooth'),(arrival,y1-ph/2,'hold'),(comp.d,y1-ph/2,'hold')])}
        # Actual editable moving object when source names a drawable
        # transported item or mobile carrier; tracer only when literal art
        # is unknown or represents electricity/abstract flow.
        mover=p.get('carrier') or p.get('payload')
        if mover and mover.get('art') and i==0:
            _,v,paths=mover['art']
            _,_,mw,mh=fit(comp,mover,(0,0,15 if wide else 19,14 if wide else 11))
            mx0,my0=x0-mw/2,y0-mh/2;mx1,my1=x1-mw/2,y1-mh/2
            move=comp.vector('World transported object · '+mover['phrase'],mx0,my0,mw,mh,paths,view=v,reservedMedia={'kind':'image','subject':mover['identity'],'sourceText':mover['phrase']})
            move.update(meta)
            move['motionTracks']={'opacity':comp.track([(0,0,'hold'),(start,1,'hold'),(arrival,1,'hold'),(comp.d,1,'hold')]),'x':comp.track([(0,mx0,'hold'),(start,mx0,'smooth'),(arrival,mx1,'hold'),(comp.d,mx1,'hold')]),'y':comp.track([(0,my0,'hold'),(start,my0,'smooth'),(arrival,my1,'hold'),(comp.d,my1,'hold')])}
            comp.world_owned.add(mover['phrase'].casefold())
            # No tracer underneath the literal moving object.
            comp.layers.remove(dot);comp.layers.remove(move);moving_art.append(move)
    for i,(n,box,hub) in enumerate(zip(nodes,lanes,hubs)):
        x,y,w,h=box;hx,hy=hub
        # Real source ports on the shared conduit.
        if wide:
            d,v=path_art(comp,((hx,48),(hx,hy)))
        else:d,v=path_art(comp,((65,hy),(hx,hy)))
        e=comp.vector('Context scenery · Endpoint port '+str(i+1),0,0,100,100,[(d,'none','#779899',.8,.95)],view=v)
        marker=comp.shape('Context scenery · Endpoint '+str(i+1),hx-1.3,hy-1.3*comp.w/comp.h,2.6,2.6*comp.w/comp.h,'#C6DBCB',kind='circle')
    comp.layers.extend(moving_art)
    for i,(n,box,hub) in enumerate(zip(nodes,lanes,hubs)):
        x,y,w,h=box;hx,hy=hub
        if n['art']:
            if wide:artbox=(x+2,y,w-4,h-5);labelbox=(x+1,72,w-2,9)
            else:artbox=(x,y,w,h*.78);labelbox=(x,y+h*.78,w,h*.22)
            art=draw_art(comp,n,artbox)
            if art:stable(comp,art,n['phrase'])
            label=text(comp,'World endpoint · '+n['phrase'],n['name'],labelbox,n['phrase'])
            stable(comp,label,n['phrase'])
        else:
            # Unknown shape represented by exact, concise node label with
            # a simple geometric locator; not a fabricated hardware image.
            cx=x+w*.5;cy=y+h*.46
            ww=w*.75;hh=h*.48
            e=flat_plane(comp,'World named endpoint · '+n['phrase'],cx-ww/2,cy-hh/2,ww,hh,[('M 12 80 H 88','none','#80ABC0',1,.9),('M 17 12 H 83','none','#516F78',.7,.5)])
            stable(comp,e,n['phrase'])
            label=text(comp,'World endpoint · '+n['phrase'],n['name'],(cx-ww/2+2,cy-hh/2+1,ww-4,hh-2),n['phrase'])
            stable(comp,label,n['phrase'])
    if p['payload']:
        q=p['payload'];phrase=q['phrase']
        # Give the tracer an exact semantic identity; never create an
        # unrelated physical object or invented numeric value.
        if wide:box=(18,64,64,7)
        else:box=(6,75,88,7)
        e=text(comp,'Transported source · '+phrase,q['name'],box,phrase,False)
        if e:stable(comp,e,phrase)
    return True

def render(comp,p,timing,artwork_view):
    base=list(comp.layers);layout=comp.layout
    static=set(getattr(comp,'director_static',set()));actions=dict(getattr(comp,'director_actions',{}))
    comp.director_static=set(static);comp.director_actions=dict(actions);comp.world_owned=set()
    try:
        comp.layout=p['kind']
        ok=render_transfer(comp,p,timing) if p['kind']=='world_transfer' else render_physical(comp,p,timing,artwork_view)
        if not ok:raise ValueError('world geometry rejected')
        comp.verify_media_layout()
        return True
    except (ValueError,TypeError,KeyError,AttributeError):
        comp.layers=base;comp.layout=layout;comp.director_static=static;comp.director_actions=actions;comp.world_owned=set()
        return False
