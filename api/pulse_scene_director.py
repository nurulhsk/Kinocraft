"""Source-owned, narration-level scene director for Default Explainer.

This intentionally is not an LLM or an artwork generator. It accepts the
existing local syntax graph, validates exact source spans and relation IDs,
plans coherent graph-based spatial/process shots, and abstains when it lacks
source evidence. The existing vector library and timeline remain the renderer.
"""
import math,re

ROLES={'actor','patient','instrument','context','destination','subject'}
RELATIONS={'above','below','left','right','beside','toward','away','on','inside','through','from','with','at','using'}
SPATIAL={'above','below','left','right','beside','on'}
TRANSFER={'toward','away','through','from','inside','using','with'}

def source_slice(text,start,end):
    # Javascript offsets are UTF-16 code units. Reject split surrogate pairs.
    if not isinstance(start,int) or not isinstance(end,int) or start<0 or end<=start:return None
    raw=text.encode('utf-16-le')
    if end*2>len(raw):return None
    try:return raw[start*2:end*2].decode('utf-16-le')
    except UnicodeDecodeError:return None

def canonical(t):return ' '.join(re.findall(r'[^\W_]+',t.casefold()))

def validated_graph(scene):
    g=scene.get('sourceGraph');text=scene['caption']
    if not isinstance(g,dict):return None
    if not isinstance(g.get('nodes'),list) or not isinstance(g.get('actions'),list) or not isinstance(g.get('edges'),list) or len(g['nodes'])>24 or len(g['actions'])>16 or len(g['edges'])>32:return None
    nodes={}
    for n in g['nodes']:
        if not isinstance(n,dict) or not isinstance(n.get('id'),str) or n['id'] in nodes or n.get('role') not in ROLES or n.get('confidence') not in ('syntax','tentative'):continue
        span=source_slice(text,n.get('start'),n.get('end'))
        head=source_slice(text,n.get('headStart'),n.get('headEnd'))
        if span is None or head is None or span!=n.get('text') or not n['start']<=n['headStart']<n['headEnd']<=n['end'] or not canonical(head):continue
        nodes[n['id']]={**n,'head':head}
    actions=[];edges=[]
    for a in g['actions']:
        if not isinstance(a,dict) or a.get('asserted') is not True or a.get('actorId') not in nodes or not isinstance(a.get('lemma'),str):continue
        if source_slice(text,a.get('start'),a.get('end'))!=a.get('text'):continue
        if a.get('patientId') is not None and a['patientId'] not in nodes:continue
        actions.append(a)
    for e in g['edges']:
        if not isinstance(e,dict) or e.get('asserted') is not True or e.get('from') not in nodes or e.get('to') not in nodes or e['from']==e['to'] or e.get('relation') not in RELATIONS:continue
        if source_slice(text,e.get('start'),e.get('end'))!=e.get('sourceText'):continue
        edges.append(e)
    return {'nodes':nodes,'actions':actions,'edges':edges,'language':g.get('language'),'asserted':g.get('asserted') is True}

def match_request(node,requests):
    n=canonical(node['text']);h=canonical(node['head']);out=[]
    for q in requests:
        a=canonical(q['sourceText']);sub=canonical(q['subject'])
        if not a or not h:continue
        if a==n:rank=4
        elif a==h:rank=3
        elif (a in n or n in a) and h in a:rank=2
        else:continue
        out.append((rank,-len(a),q))
    return max(out,key=lambda v:(v[0],v[1]))[2] if out else None

def source_owns(scene,phrase):return bool(phrase and phrase.casefold() in scene['caption'].casefold())

class NarrationDirector:
    def __init__(self,source):
        self.source=source
        self.graphs=[validated_graph(s) for s in source]
        # Whole-narration identity ledger: explicit same heads with the
        # same source modifiers only. No guessed pronoun or topic swapping.
        self.history=[];known={}
        for i,g in enumerate(self.graphs):
            seen={}
            if g:
                for nid,n in g['nodes'].items():
                    phrase=canonical(n['text']);head=canonical(n['head'])
                    words=phrase.split();key=' '.join(words[1:] if words and words[0] in ('the','a','an','this','that') else words)
                    if not key or len(key.split())>5 or n['confidence']!='syntax':continue
                    prior=known.get((head,key));seen[nid]=prior if prior is not None else -1
                    known[(head,key)]=i
            self.history.append(seen)
        self.trace=[];self.entity_art={}
    def make_plan(self,index,requests,art,has_quantity=False,has_explicit_media=False):
        scene=self.source[index];g=self.graphs[index]
        result={'scene':index,'type':'fallback','reason':'No validated source graph','participants':[],'relations':[],'continuation':[]}
        if not g or not g['asserted'] or has_quantity or has_explicit_media:
            result['reason']='Measurement / explicit media / unasserted source retains dedicated treatment' if g else result['reason'];self.trace.append(result);return result,None
        nodes=g['nodes'];resolved={}
        for nid,n in nodes.items():
            q=match_request(n,requests)
            if q is None and canonical(n['text']).startswith(('the ','this ','that ')):
                # Whole-narration continuity: a definite repeated head
                # can refer to one recent explicit painted entity. Never
                # guess among multiple compatible prior owners.
                owned=[v for v in self.entity_art.get(canonical(n['head']),[]) if 0<index-v['scene']<=2]
                distinct={canonical(v['subject']) for v in owned}
                if len(distinct)==1 and len(canonical(n['text']).split())<=3:
                    q={'kind':'image','subject':owned[-1]['subject'],'sourceText':n['text'],'_editorialMaterial':True}
            # Use the exact graph head when a broad claim does not supply
            # a narrow owner. Preserve modifiers from exact short spans.
            if q is None:
                phrase=n['text'] if len(canonical(n['text']).split())<=5 and n['text'].casefold().endswith(n['head'].casefold()) else n['head']
                q={'kind':'image','subject':phrase,'sourceText':phrase,'_editorialMaterial':True}
            if not source_owns(scene,q['sourceText']):continue
            painted=art(q,scene['caption'])
            resolved[nid]={'id':nid,'role':n['role'],'source':n['text'],'head':n['head'],'request':q,'art':painted,'confidence':n['confidence'],'start':n['start']}
        # Register only exact, explicitly source-owned drawn requests.
        # This is full-script state, not a local keyword replacement.
        for q in requests:
            if source_owns(scene,q['sourceText']) and art(q,scene['caption']):
                ws=canonical(q['subject']).split()
                if ws and len(ws)<=5:self.entity_art.setdefault(ws[-1],[]).append({'scene':index,'subject':q['subject']})
        result['participants']=[{k:p[k] for k in ('id','role','source','head','confidence')}|{'drawable':bool(p['art'])} for p in resolved.values()]
        result['relations']=[{'from':e['from'],'to':e['to'],'relation':e['relation'],'sourceText':e['sourceText']} for e in g['edges']]
        result['continuation']=[{'id':nid,'priorScene':prior} for nid,prior in self.history[index].items() if prior==index-1]
        # Spatial edges describe shared world composition; only render
        # when both endpoints have valid artwork. No fake inside cutaway.
        ranked=[]
        for e in g['edges']:
            a,b=resolved.get(e['from']),resolved.get(e['to'])
            if not a or not b or a['request']['sourceText'].casefold()==b['request']['sourceText'].casefold():continue
            if a['confidence']!='syntax' or b['confidence']!='syntax':continue
            if e['relation'] in SPATIAL and a['art'] and b['art']:
                ranked.append((6 if e['relation']=='on' else 5,e,a,b,'spatial'))
            elif e['relation'] in TRANSFER and (a['art'] or b['art']) and len(canonical(a['source']).split())<=8 and len(canonical(b['source']).split())<=8:
                action=next((x for x in g['actions'] if (x['actorId']==a['id'] or x.get('patientId')==a['id'])),None)
                if action:ranked.append((3,e,a,b,'process'))
        # Exact actor → patient links also define a valid labeled
        # predicate composition even without a spatial preposition. No
        # directional motion is implied by an arbitrary action verb.
        for action in g['actions']:
            a,b=resolved.get(action['actorId']),resolved.get(action.get('patientId'))
            if not a or not b or a['id']==b['id'] or a['confidence']!='syntax' or b['confidence']!='syntax' or not (a['art'] or b['art']):continue
            if len(canonical(a['source']).split())>10 or len(canonical(b['source']).split())>10:continue
            # A broad coordinated *unknown* parser span cannot establish
            # a clean participant. Abstain instead of making a misleading
            # label such as 'forest catches flow' from a misparsed clause.
            if any(not p['art'] and re.search(r'[,;]|\b(?:and|but|while|because)\b',p['source'],re.I) for p in (a,b)):continue
            if canonical(a['request']['sourceText'])==canonical(b['request']['sourceText']):continue
            edge={'relation':'predicate','sourceText':action['text'],'from':a['id'],'to':b['id'],'start':action['start']}
            ranked.append((2,edge,a,b,'predicate'))
        if ranked:
            _,edge,a,b,kind=max(ranked,key=lambda x:(x[0],-x[1]['start']))
            # Do not discard a third already grounded independent visual
            # owner merely to force a pair; legacy multipart remains safer.
            owned={canonical(a['request']['sourceText']),canonical(b['request']['sourceText'])}
            independent=[q for q in requests if canonical(q['sourceText']) not in owned and not any(canonical(q['sourceText']) in canonical(p['request']['sourceText']) or canonical(p['request']['sourceText']) in canonical(q['sourceText']) for p in (a,b)) and art(q,scene['caption'])]
            # A multi-part action graph gets source-owned process staging
            # only when one graph edge genuinely connects the participants.
            if not independent:
                action=next((x for x in g['actions'] if (x['actorId']==a['id'] or x.get('patientId')==a['id'])),None)
                result.update(type=kind,reason='Validated spatial edge' if kind=='spatial' else 'Validated actor/patient action' if kind=='predicate' else 'Validated transfer edge and action',selected=[a['id'],b['id']],edge=edge['relation'],action=action['text'] if action else None)
                self.trace.append(result);return result,{'kind':kind,'a':a,'b':b,'edge':edge,'action':action}
        result['reason']='No sufficiently grounded drawable pair; retain honest existing metric, concept, literal or unsupported treatment'
        self.trace.append(result);return result,None

def render_plan(comp,plan,timing):
    """Render an accepted graph plan with native editable vectors.

    Position is determined by the edge, and the action owns the reveal.
    A process symbol is explicitly diagrammatic, not fabricated footage.
    """
    a,b=plan['a'],plan['b'];edge=plan['edge'];action=plan.get('action');kind=plan['kind'];rel=edge['relation']
    # Use the existing painted view and aspect-preserving artwork fit. A
    # shared baseline is more coherent than the previous vertical icon stack.
    def fit(p,box,align='center'):
        x,y,w,h=box
        if not p['art']:return box
        _,view,_=p['art'];ratio=max(.25,min(4,view[2]/max(.01,view[3])))
        actual=w*comp.w/(h*comp.h)
        if actual>ratio:
            ww=h*comp.h*ratio/comp.w;x+=(w-ww)/2;w=ww
        else:
            hh=w*comp.w/(ratio*comp.h)
            y+=h-hh if align=='base' else (h-hh)/2;h=hh
        return x,y,w,h
    initial_count=len(comp.layers);original_layout=comp.layout
    old_actions=getattr(comp,'director_actions',{});old_static=getattr(comp,'director_static',set())
    comp.director_actions=dict(old_actions);comp.director_static=set(old_static)
    try:
        comp.layout='evidence'
        if kind=='spatial':
            # Explicit relation drives placement in a single visual world.
            if rel in ('left','right','beside'):
                left,right=(b,a) if rel=='right' else (a,b)
                la=(4,18,43,51);rb=(53,18,43,51)
                for p,box in ((left,la),(right,rb)):
                    comp.slot(p['request'],*fit(p,box,'base'))
            elif rel in ('above','below'):
                upper,lower=(b,a) if rel=='below' else (a,b)
                # Same physical axis, with breathing room for asserted action.
                comp.slot(lower['request'],*fit(lower,(10,46,80,33)))
                comp.slot(upper['request'],*fit(upper,(20,5,60,32)))
            elif rel=='on':
                # Source explicitly says contact. Keep the support behind
                # the foreground object, rather than floating a second icon.
                comp.support_anchors={a['request']['sourceText'].casefold(),b['request']['sourceText'].casefold()}
                support_box=fit(b,(8,39,84,39),'base')
                target=comp.slot(b['request'],*support_box)
                target['label']='Context scenery · '+b['request']['subject']
                top=support_box[1];actor_box=fit(a,(24,max(3,top-32),52,min(32,top-3)),'base')
                if actor_box[3]<=0:raise ValueError('Cannot establish support safely')
                comp.slot(a['request'],*actor_box)
            else:return False
            comp.director_static.add(b['request']['sourceText'].casefold())
            if action:comp.director_actions[a['request']['sourceText'].casefold()]=action['text']
            comp.layout='directed_spatial'
        else:
            # Explicit transfer / destination: use actual source-owned
            # objects, a connector and a synchronized visual flow pulse.
            # Unknown endpoint stays a concise labeled diagram node.
            if comp.wide:
                boxes=[(3,12,32,58),(65,12,32,58)];lane=(37,32,26,16);label=(37,51,26,10)
            else:
                boxes=[(12,4,76,25),(12,55,76,25)];lane=(43,34,14,17);label=(7,42,35,9)
            # From is explicitly an origin edge (target → actor); all
            # other graph transfer edges use source → destination.
            p0,p1=(b,a) if rel=='from' else (a,b)
            for p,box in ((p0,boxes[0]),(p1,boxes[1])):
                if p['art']:
                    comp.slot(p['request'],*fit(p,box))
                else:
                    value=p['source'] if len(canonical(p['source']).split())<=5 else p['head']
                    e=comp.text('Source-owned process participant',value,box[0]+3,box[1]+box[3]*.26,box[2]-6,box[3]*.47,65,False,anchor=value,maxlines=2)
                    if e:e['textAlign']='center'
            anchor=action['text'] if action else edge['sourceText']
            path=('M 5 50 H 95' if comp.wide else 'M 50 5 V 95') if kind=='predicate' else ('M 5 50 H 89 M 75 28 L 95 50 75 72' if comp.wide else 'M 50 5 V 89 M 28 75 L 50 95 72 75')
            v=comp.vector('Director process route',*lane,[(path,'none',comp.accent,3.5,.88)])
            comp.enter(v,anchor,dy=0,scale=.98)
            if kind!='predicate':
                tx,ty,tw,th=lane
                # A small trace communicates flow, not a physical particle or
                # a new sound event. Motion follows the asserted action timing.
                marker_size=2.0 if comp.wide else 2.8
                marker=comp.shape('Director source-timed transfer pulse',tx if comp.wide else tx+tw*.5-marker_size/2,ty+th*.5-marker_size/2 if comp.wide else ty,marker_size,marker_size*comp.w/comp.h,comp.accent,kind='circle')
                meta,begin,end=timing(comp.s,anchor,'action');marker.update(meta)
                begin=max(0,min(comp.d-.10,begin));end=min(comp.d,max(end,begin+.55))
                channel='x' if comp.wide else 'y';origin=marker[channel];distance=tw-marker['width'] if comp.wide else th-marker['height']
                marker['motionTracks']={'opacity':comp.track([(0,0,'hold'),(begin,1,'hold'),(end,1,'smooth'),(comp.d,0,'hold')]),channel:comp.track([(0,origin,'hold'),(begin,origin,'smooth'),(end,origin+distance,'hold'),(comp.d,origin+distance,'hold')])}
            # Keep label out of the route/actor bounds; exact verb or
            # relation, never a retyped caption sentence.
            txt=comp.text('Director narrated link',anchor,*label,40,True,comp.fg,True,anchor=anchor,maxlines=1)
            if txt:txt['textAlign']='center'
            comp.director_static.update([p0['request']['sourceText'].casefold(),p1['request']['sourceText'].casefold()])
            comp.layout='directed_predicate' if kind=='predicate' else 'directed_process'
        comp.verify_media_layout()
        return True
    except (ValueError,TypeError,KeyError):
        # Collision/unsupported geometry cannot corrupt the existing
        # authored fallback. Roll back only this provisional shot.
        comp.layers=comp.layers[:initial_count];comp.layout=original_layout;comp.director_actions=old_actions;comp.director_static=old_static
        return False

def draw_concept(comp,left,right,link,kind,establish,timing):
    """Semantic information design, not identical text panels. Each
    relation uses a different *meaningful* topology: one-way flow,
    reverse causality, branched allocation, contrast or parallel change.
    Source labels remain exact and no metric magnitudes are invented.
    """
    if comp.wide:
        lhs=(4,9,34,63);rhs=(62,9,34,63);route=(38,29,24,22);annotation=(40,54,20,11)
    else:
        lhs=(6,5,88,28);rhs=(6,53,88,28);route=(32,35,36,15);annotation=(10,47,80,6)
    # A label is a source-owned concept, not a fabricated asset. A
    # small node marker and underline connect it to the diagram topology.
    def term(index,value,box,initial=False):
        x,y,w,h=box;accent=comp.accent if index==1 else comp.mute
        sym=comp.explainer_concept_symbol(value)
        if sym:
            view,paths=sym
            # A sizeable centered editorial illustration with a concise source
            # label directly below. Respect the physical square of the symbol.
            sh=h*.69; sw=min(w*.9,sh*comp.h/comp.w)
            sh=min(sh,sw*comp.w/comp.h)
            ix=x+(w-sw)/2;iy=y
            # Coherent editorial lighting tied to actual source symbol.
            # Concentric light planes and an underlay use the same
            # visual boundary; no unrelated decorative illustration.
            halo=comp.vector('Editorial concept light '+str(index),ix-sw*.085,iy-sh*.065,sw*1.17,sh*1.13,[
                ('M 50 1 C 77 1 99 23 99 50 C 99 77 77 99 50 99 C 23 99 1 77 1 50 C 1 23 23 1 50 1 Z','#82B7B5','none',0,.075),
                ('M 50 9 C 73 9 91 27 91 50 C 91 73 73 91 50 91 C 27 91 9 73 9 50 C 9 27 27 9 50 9 Z','#B3D2C8','none',0,.075)])
            # Native silhouette underlay: subtle depth, identical art
            # paths, not a second source concept. Respect actual reveal.
            shade=[(p,'#0A1822' if f!='none' else 'none','#0A1822' if c!='none' else 'none',w,o*.26) for p,f,c,w,o in paths]
            shadow=comp.vector('Editorial concept symbol depth '+str(index),ix+.7,iy+.6,sw,sh,shade,view=view)
            dot=comp.vector('Pictorial concept '+str(index)+' · '+value,ix,iy,sw,sh,paths,view=view)
            for layer in (halo,shadow):comp.enter(layer,value,dy=0,scale=1)
            t=comp.text('Concept term '+str(index),value,x,y+h*.7,w,h*.3,78,False,anchor=value,maxlines=2)
        else:
            # Unknown concepts remain language, not invented iconography.
            # Ground the exact term at the connection port of this diagram.
            # The node label and its own native field share the same
            # measured rectangular lane. A square SVG viewBox previously
            # fitted to the shorter side, leaving long text protruding.
            # Use stage-space native rectangle geometry, not a false icon.
            dot=comp.shape('Concept node '+str(index),x+w*.055,y+h*.22,w*.89,h*.49,'#37545A')
            dot['opacity']=.40
            # Cap typography by the real label lane rather than the
            # length of a neighboring illustration.
            ex=min(comp.w,comp.h)/comp.w/1080*100
            size=min(72,max(26,int(w*.78/(max(1,len(value))*.67*ex))))
            t=comp.text('Concept term '+str(index),value,x+w*.09,y+h*.33,w*.82,h*.28,size,False,anchor=value,maxlines=2)
        comp.enter(dot,value,dy=0,scale=1)
        if t:t['textAlign']='center'
        if initial:
            related=[halo,shadow] if sym else []
            for e in (dot,t,*related):
                if not e:continue
                e.pop('typeMotion',None);e['motionTracks']={'opacity':comp.track([(0,.92,'smooth'),(min(.22,comp.d),1,'hold'),(comp.d,1,'hold')])}
        return dot,t
    term(1,left,lhs,establish)
    branches=[]
    if kind=='allocation':
        parts=[v.strip() for v in re.split(r'\s+and\s+',right,flags=re.I) if v.strip()]
        if len(parts)==2 and all(v.casefold() in comp.s['caption'].casefold() for v in parts):branches=parts
    if branches:
        if comp.wide:
            term(2,branches[0],(67,6,29,25));term(3,branches[1],(67,53,29,25));route=(38,14,24,51);annotation=(34,68,31,8)
            paths=[('M 4 50 H 41 Q 52 50 58 26 L 94 15','none',comp.accent,2.8,1),('M 41 50 Q 52 50 58 74 L 94 85','none',comp.mute,2.8,1),('M 84 11 L 97 14 88 24 M 84 89 L 97 86 88 76','none',comp.accent,2.4,1)]
        else:
            term(2,branches[0],(3,59,44,20));term(3,branches[1],(53,59,44,20));route=(17,31,66,23);annotation=(8,54,84,5)
            paths=[('M 50 3 V 37 Q 50 46 29 50 L 10 94','none',comp.accent,2.8,1),('M 50 37 Q 50 46 71 50 L 90 94','none',comp.mute,2.8,1),('M 2 83 L 9 97 22 89 M 78 89 L 91 97 98 83','none',comp.accent,2.4,1)]
    else:
        term(2,right,rhs)
        if kind=='parallel':
            paths=[('M 10 28 C 30 28 70 28 90 28','none',comp.accent,3,1),('M 10 72 C 30 72 70 72 90 72','none',comp.mute,3,1),('M 42 43 L 58 57 M 42 57 L 58 43','none',comp.fg,1.8,.8)]
        elif kind=='contrast':
            paths=[('M 7 22 H 35 Q 50 22 50 45 V 55 Q 50 78 65 78 H 93','none',comp.accent,2.6,1),('M 7 78 H 35 Q 50 78 50 55 V 45 Q 50 22 65 22 H 93','none',comp.mute,2.6,.8)]
        elif comp.wide:
            paths=[(('M 94 50 H 6 M 22 26 L 4 50 22 74' if kind=='reverse' else 'M 6 50 H 94 M 78 26 L 96 50 78 74'),'none',comp.accent,3.2,1)]
        else:
            paths=[(('M 50 94 V 6 M 26 22 L 50 4 74 22' if kind=='reverse' else 'M 50 6 V 94 M 26 78 L 50 96 74 78'),'none',comp.accent,3.2,1)]
    # The relation line is a coherent native diagram with visible
    # contour depth; only the same narrated topology is duplicated.
    routed=[(d,'none','#102932',sw+1.7,o*.55) for d,f,c,sw,o in paths if c!='none']+paths
    e=comp.vector('Director concept topology '+kind,*route,routed);comp.enter(e,link,dy=0,scale=1)
    t=comp.text('Narrated relationship',link,*annotation,45,True,comp.fg,True,anchor=link,maxlines=2)
    if t:t['textAlign']='center'
    # Explicit directional relations acquire source-timed moving trace.
    # Contrast/parallel diagrams deliberately avoid invented trend motion.
    if kind in ('forward','reverse','allocation') and not branches:
        x,y,w,h=route;size=2.1 if comp.wide else 3.1
        dot=comp.shape('Director concept flow trace',x+w*.05 if comp.wide else x+w*.5-size/2,y+h*.5-size*comp.w/comp.h/2 if comp.wide else y+h*.05,size,size*comp.w/comp.h,comp.accent,kind='circle')
        meta,a,b=timing(comp.s,link,'action');dot.update(meta);a=max(0,min(comp.d-.12,a));b=min(comp.d,max(b,a+.5));channel='x' if comp.wide else 'y';start=dot[channel];distance=(w-dot['width'] if comp.wide else h-dot['height'])*.85
        if kind=='reverse':start+=distance;distance=-distance
        dot[channel]=start;dot['motionTracks']={'opacity':comp.track([(0,0,'hold'),(a,1,'hold'),(b,1,'smooth'),(comp.d,0,'hold')]),channel:comp.track([(0,start,'hold'),(a,start,'smooth'),(b,start+distance,'hold'),(comp.d,start+distance,'hold')])}
    return True
