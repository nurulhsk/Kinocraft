"""Bounded source-timed editorial sequence continuity.
Compile an explicit multi-edge fluid/energy world across successive cues
or multiple clauses in one cue. Identity/ports/medium are validated; only
a prior destination connected to the next source is allowed to persist.
No guessed future subjects, no general repetition from a shared noun.
"""
from copy import deepcopy
import re,math
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
_spec=spec_from_file_location("pulse_sequence_layout",Path(__file__).with_name("pulse_sequence_layout.py"))
layout_solver=module_from_spec(_spec);_spec.loader.exec_module(layout_solver)
def canon(s):return ' '.join(re.sub(r'^(?:a|an|the|this|that)\s+','',s.casefold()).split())
def exact(text,span):
    raw=text.encode('utf-16-le')
    try:return raw[span['start']*2:span['end']*2].decode('utf-16-le')==span['text']
    except (KeyError,UnicodeError,TypeError):return False
def describe(node,scene,index,components,art,catalog,world):
    if not node or not exact(scene['caption'],node['span']):return None
    data=components.asset(node,art,catalog,scene['caption'],world)
    if not data or not data.get('art') or not data.get('component'):return None
    obj={'phrase':node['span']['text'],'identity':data['kind'],'typed':data,'art':data['art'],'scene':index,'span':node['span']}
    ports=components.flow_ports(obj)
    if not ports:return None
    return obj
def eligible(scene,index,ir,components,art,catalog,world):
    if not isinstance(scene.get('sourceGraph'),dict):return None
    if re.search(r'[?？]|\b(?:if|would|could|might|imagine|not|never|without|neither|nor|another|different)\b',scene['caption'],re.I):return None
    plan=ir.compile_ir(scene['caption'])
    if plan.get('status')!='compiled' or not plan.get('events'):return None
    edges=[]
    for ev in plan['events']:
        if ev['frame']!='transport' or not exact(scene['caption'],ev['clause']) or not exact(scene['caption'],ev['verb']):return None
        a=components.arguments(ev);payload=a.get('payload') or ev.get('actor')
        med=components.class_of(payload)
        color=components.MEDIUM.get(med)
        if not color:return None
        orig=a.get('origin') or ev.get('actor');dest=a.get('destination') or a.get('container')
        nodes=[orig]+[x for x in ev['arguments'] if x['role']=='via']+[dest]
        objects=[describe(n,scene,index,components,art,catalog,world) for n in nodes]
        if any(not x for x in objects) or len({x['identity'] for x in objects})!=len(objects):return None
        for i,x in enumerate(objects):
            authored=x['typed'].get('rig')
            if not authored:continue
            for direction in (['out'] if i==0 else ['in'] if i==len(objects)-1 else ['in','out']):
                p=components.rig.port_by(authored,'flow-in' if direction=='in' else 'flow-out')
                if not p:return None
                allowed=p.get('medium')
                if allowed and allowed!=med and not (allowed=='liquid' and med in ('water','oil','milk','liquid','blood')):return None
        for j,(x,y) in enumerate(zip(objects,objects[1:])):
            edges.append({'from':x,'to':y,'event':ev,'scene':index,'medium':med,'color':color,'hop':j,'hops':len(objects)-1})
    if not edges:return None
    # A multi-clause scene is admitted only for one explicit connecting
    # chain. Two unrelated complete assertions retain ordinary treatment.
    for x,y in zip(edges,edges[1:]):
        if x['to']['identity']!=y['from']['identity'] or x['medium']!=y['medium']:return None
        if x['event']['clause']['start']!=y['event']['clause']['start'] and not links(x,y):return None
    return edges
def links(a,b):
    if a['medium']!=b['medium'] or a['to']['identity']!=b['from']['identity']:return False
    # Across cues a repeated class is not sufficient by itself. Maintain
    # only definite/anaphoric ownership of the same explicitly named
    # participant, or a possessive-free exact name already identical.
    old=canon(a['to']['phrase']);new=canon(b['from']['phrase'])
    definite=bool(re.match(r'^(?:the|this|that)\s+',b['from']['phrase'],re.I))
    return old==new and (definite or not re.match(r'^(?:a|an)\s+',b['from']['phrase'],re.I))
def plan(source,ir,components,art,catalog,world):
    scenes=[eligible(s,i,ir,components,art,catalog,world) for i,s in enumerate(source)]
    groups=[];run=[]
    for i,edges in enumerate(scenes):
        # Plain standalone scenes and topic changes close the world.
        if not edges:
            if run:groups.append(run);run=[]
            continue
        if run and (i!=run[-1]['scene']+1 or not links(run[-1],edges[0]) or len({x['identity'] for e in run+edges for x in (e['from'],e['to'])})>5):
            groups.append(run);run=[]
        run.extend(edges)
    if run:groups.append(run)
    result={}
    for run in groups:
        # Single event with multiple explicit via hops already has V87
        # port-network rendering. This stage must demonstrate continuity
        # across cues or distinct fully parsed clauses instead.
        eventkeys={(e['scene'],e['event']['clause']['start']) for e in run}
        if len(eventkeys)<2:continue
        nodes={}
        for e in run:
            for obj in (e['from'],e['to']):
                nodes.setdefault(obj['identity'],obj)
        if not 2<=len(nodes)<=5:continue
        worlds=[e['scene'] for e in run];first=min(worlds);layout_cache={}
        for scene_idx in sorted(set(worlds)):
            active=[e for e in run if e['scene']==scene_idx]
            history=[e for e in run if e['scene']<scene_idx]
            existing={x['identity'] for e in history+active for x in (e['from'],e['to'])}
            result[scene_idx]={'id':f'flow-world-{first}','first':first,'nodes':list(nodes.values()),'edges':run,'active':active,'history':history,'visible':existing,'medium':run[0]['medium'],'layoutCache':layout_cache}
        # Explicit immediate recap retains the previously narrated world.
        next_index=max(worlds)+1
        if next_index<len(source) and scenes[next_index] is None and recap_reference(source[next_index]):
            result[next_index]={'id':f'flow-world-{first}','first':first,'nodes':list(nodes.values()),'edges':run,'active':[],'history':run,'visible':set(nodes),'medium':run[0]['medium'],'recap':True,'layoutCache':layout_cache}
    return result
def layer_trace(seq,obj,role):
    return {'worldId':seq['id'],'assetId':obj['identity'],'sourceScene':obj['scene'],'sourceText':obj['phrase'],'sourceSpan':obj['span'],'role':role}
def lanes(comp,n):
    # Aspect-adaptive shared stage, not scene-index or cue-dependent.
    if comp.wide:
        lane=96/n
        return [(2+i*lane,12,lane-3,56) for i in range(n)],[(2+i*lane,70,lane-3,12) for i in range(n)]
    if n==2:return [(5,5,90,29),(5,48,90,29)],[(6,34,88,6),(6,78,88,6)]
    return ([(4,4,43,29),(53,4,43,29),(4,46,43,29),(53,46,43,29)][:n],[(4,34,43,6),(53,34,43,6),(4,76,43,6),(53,76,43,6)][:n])
def P(d,f,s='none',w=0,o=1):return (d,f,s,w,o)
def render(comp,seq,components,world,timing):
    if not seq:return None
    old=list(comp.layers);prev=comp.layout;prev_static=set(getattr(comp,'director_static',set()))
    comp.director_static=set(prev_static)
    try:
        cache=seq['layoutCache']
        if comp.aspect not in cache:cache[comp.aspect]=layout_solver.choose(comp,seq,components,world)
        solved=cache[comp.aspect]
        if not solved:raise ValueError('no safe joint object/label/route layout')
        framed=layout_solver.frame(comp,seq,solved)
        if not framed:raise ValueError('no safe visible camera frame')
        boxes,labels,paths=framed['boxes'],framed['labels'],framed['paths']
        objects={x['identity']:x for x in seq['nodes']}
        comp.layout='sequence_flow';painted=set()
        activekeys={(e['from']['identity'],e['to']['identity']) for e in seq['active']}
        current={}
        for e in seq['active']:
            for obj in (e['from'],e['to']):current.setdefault(obj['identity'],obj)
        # One clock for each explicit active path, shared by the
        # existing editable tracer and the native stroke reveal.
        active_clocks={}
        for e in seq['active']:
            ak,bk=e['from']['identity'],e['to']['identity'];pp=paths[(ak,bk)];ev=e['event']
            meta,a,b=timing(comp.s,ev['clause']['text'],'action')
            c=ev['clause'];v=ev['verb'];frac=max(0,min(.9,(v['start']-c['start'])/max(1,c['end']-c['start'])))
            a=a+(b-a)*frac;span=max(.12,b-a);hop=e['hop'];hops=e['hops']
            aa=a+span*hop/hops;bb=min(comp.d,a+span*(hop+1)/hops)
            if bb<=aa:bb=min(comp.d,aa+.08)
            lens=[math.hypot((v[0]-u[0])*comp.w,(v[1]-u[1])*comp.h) for u,v in zip(pp,pp[1:])];total=sum(lens)
            times=[aa];cur=aa
            for length in lens:cur+=(bb-aa)*length/max(.001,total);times.append(cur)
            # Match the native motionComposer's quantization exactly.
            point_times=[math.floor(comp.key(t,0)['at']*10000+.5)/10000 for t in times]
            active_clocks[id(e)]={'meta':meta,'aa':aa,'bb':bb,'times':times,'pointTimes':point_times}
        # Paint remembered links only when already narrated. Current
        # relation receives its source-timed trace and endpoint reveal.
        for e in seq['history']+seq['active']:
            ak,bk=e['from']['identity'],e['to']['identity'];key=(ak,bk)
            if key in painted:continue
            painted.add(key);is_current=key in activekeys
            pp=paths[key];d='M '+' L '.join(f'{x:.4f} {y:.4f}' for x,y in pp)
            link=world.flat_plane(comp,'Context scenery · Persistent world path',0,0,100,100,[P(d,'none','#233C47',2.25 if is_current else 1.4,.9),P(d,'none',e['color'],.9 if is_current else .55,.92 if is_current else .35)])
            link['sequenceContext']={'worldId':seq['id'],'from':ak,'to':bk,'sourceScene':e['scene'],'sourceClause':e['event']['clause'],'role':'source path'}
            if is_current and not any((a['from']['identity'],a['to']['identity'])==key for a in seq['history']):
                edge=next(a for a in seq['active'] if (a['from']['identity'],a['to']['identity'])==key)
                clock=active_clocks[id(edge)]
                ev=edge['event'];meta,a,b=timing(comp.s,ev['clause']['text'],'action')
                link.update(meta)
                # Newly narrated links draw along their *actual* solved
                # route, exactly matching the tracer's keyframe clock.
                # Previously narrated links stay intact; tiny/degenerate
                # tracks keep the original safe fade rather than inventing
                # duration or changing the path.
                pts=clock['pointTimes']
                if len(pts)==len(pp) and len(pts)>=2 and all(0<=x<y<=1 for x,y in zip(pts,pts[1:])) and clock['bb']-clock['aa']>=.12:
                    link['routeReveal']={'pointTimes':pts}
                    link['sequenceContext']['routeRevealBasis']='existing-solved-route-and-tracer-clock'
                else:
                    link['motionTracks']={'opacity':comp.track([(0,0,'hold'),(a,0,'smooth'),(min(comp.d,a+.14),1,'hold'),(comp.d,1,'hold')])}
            # Otherwise prior path remains visible immediately, never blank.
        for e in seq['active']:
            ak,bk=e['from']['identity'],e['to']['identity'];pp=paths[(ak,bk)];ev=e['event']
            clock=active_clocks[id(e)]
            meta,aa,bb,times=clock['meta'],clock['aa'],clock['bb'],clock['times']
            rw=1.7 if comp.wide else 2.4;rh=rw*comp.w/comp.h
            dot=comp.vector('Context scenery · Current source flow tracer',pp[0][0]-rw/2,pp[0][1]-rh/2,rw,rh,[P('M 50 0 A 50 50 0 1 1 50 100 A 50 50 0 1 1 50 0 Z','#F5DF9F')])
            dot.update(meta);dot['sequenceContext']={'worldId':seq['id'],'from':ak,'to':bk,'sourceScene':e['scene'],'sourceClause':ev['clause'],'role':'active source movement'}
            dot['motionTracks']={'opacity':comp.track([(0,0,'hold'),(aa,1,'hold'),(bb,1,'smooth'),(min(comp.d,bb+.1),0,'hold')]),'x':comp.track([(0,pp[0][0]-rw/2,'hold')]+[(t,p[0]-rw/2,'linear') for p,t in zip(pp,times)]+[(comp.d,pp[-1][0]-rw/2,'hold')]),'y':comp.track([(0,pp[0][1]-rh/2,'hold')]+[(t,p[1]-rh/2,'linear') for p,t in zip(pp,times)]+[(comp.d,pp[-1][1]-rh/2,'hold')])}
        for obj in seq['nodes']:
            key=obj['identity']
            if key not in seq['visible']:continue
            o=current.get(key) or obj;prior=obj['scene']<comp.index
            is_current=key in current
            name,view,art=obj['art'];c=obj['typed']['component']
            if obj['typed']['kind'] in components.VESSELS and seq['medium'] in ('water','milk','oil','blood','liquid'):
                # Qualitative, equal fill treatment; no invented volumes.
                art=c['back']+components.fill_paths(c,.33,components.MEDIUM[seq['medium']])+c['front']
            # Exact present source slot when mentioned; remembered art
            # remains an ordinary editable vector with prior provenance.
            media={'reservedMedia':{'kind':'image','subject':key,'sourceText':o['phrase']}} if is_current else {}
            el=comp.vector('Context scenery · Persistent world object · '+key,*boxes[key],art,view=view,**media)
            el['sequenceContext']=layer_trace(seq,o,'current participant' if is_current else 'prior participant')
            if obj['typed'].get('rig') and is_current:components.rig.bind_flat(el,obj['typed']['rig'],o['phrase'])
            if prior or not is_current:
                el['motionTracks']={'opacity':comp.track([(0,1 if is_current else .68,'hold'),(comp.d,1 if is_current else .68,'hold')])}
            else:
                # First source actor established immediately to avoid a
                # blank scene; later new objects enter at their exact cue.
                if key==seq['nodes'][0]['identity']:components.stable(comp,el,o['phrase'])
                else:comp.enter(el,o['phrase'],dy=0,scale=1)
            comp.director_static.add(o['phrase'].casefold())
            label=comp.text('Persistent world label · '+key,layout_solver.display(o['phrase']),*labels[key],round((54 if comp.wide else 48)*min(1.12,framed['camera']['scale'])),False,anchor=o['phrase'],maxlines=2)
            if label:
                label['textAlign']='center';label['sequenceContext']=layer_trace(seq,o,'participant label')
                # The actual solved label rectangle remains fixed: no
                # unvalidated typography slide/scale through a routed line.
                # Its reveal still uses the original source clock.
                label.pop('typeMotion',None)
                if prior or not is_current:label['motionTracks']={'opacity':comp.track([(0,1 if is_current else .65,'hold'),(comp.d,1 if is_current else .65,'hold')])}
                else:
                    meta,aa,bb=comp.onset(o['phrase']);label.update(meta);label['motionTracks']={'opacity':comp.track([(0,0,'hold'),(aa,0,'smooth'),(min(comp.d,max(aa+.1,bb)),1,'hold'),(comp.d,1,'hold')])}
        comp.verify_media_layout()
        return {'id':seq['id'],'medium':seq['medium'],'recap':bool(seq.get('recap')),'active':[{'from':e['from']['identity'],'to':e['to']['identity'],'clause':e['event']['clause'],'verb':e['event']['verb']} for e in seq['active']],'visible':sorted(seq['visible']),'retained':sorted({o['identity'] for e in seq['history'] for o in (e['from'],e['to'])}),'layout':{k:list(v) for k,v in solved['boxes'].items()},'labelLayout':{k:list(v) for k,v in solved['labels'].items()},'screenLayout':{k:list(boxes[k]) for k in seq['visible']},'screenLabels':{k:list(labels[k]) for k in seq['visible']},'screenRoutes':[{'from':k[0],'to':k[1],'points':paths[k]} for k in painted],'camera':framed['camera']}
    except (ValueError,KeyError,TypeError,AttributeError,ZeroDivisionError):
        comp.layers=old;comp.layout=prev;comp.director_static=prev_static;return None
def recap_reference(scene):
    text=scene['caption'].strip()
    # Explicit whole-world reference, not recurrence of a common noun.
    return bool(re.match(r'^(?:this|that)\s+(?:(?:shorter|longer|same|simplified|earlier|previous|complete)\s+)?(?:route|circuit|process|system|sequence|arrangement|path|flow)\b',text,re.I) or re.match(r'^this\s+is\s+(?:a\s+)?(?:simplified|schematic)\s+(?:view|diagram)\s+of\s+(?:the\s+)?(?:[\w-]+\s+){0,2}(?:circuit|route|process|system)\b',text,re.I))
def guard_unowned_fragments(comp,record):
    """A legacy fallback can contain an exact text span that still isn't
    an actual noun participant. Reject subordinate/relational fragments
    instead of treating the source substring as permission to draw people
    or generic objects. No asset keywords, no inference of new meaning.
    """
    if not record or record.get('type') not in ('fallback','predicate','process'):return []
    bad=[]
    # Grammar boundary only: a clause introducer or comparative
    # preposition cannot be an independent replaceable visual subject.
    fragment=re.compile(r'^(?:especially|when|while|because|although|if|unless|rather|however|whereas|which|who|that is|than|greater than|less than|as a result|such as|for example)\b|\b(?:than|because|although|when|whereas|through|from|toward|to|with|by|of)$',re.I)
    for e in comp.layers:
        q=e.get('reservedMedia')
        if q and fragment.search(q.get('sourceText','').strip()):
            bad.append((e['id'],q['sourceText']))
    if not bad:return []
    ids={x[0] for x in bad};phrases={x[1].casefold() for x in bad}
    comp.layers=[e for e in comp.layers if e['id'] not in ids and e.get('text','').casefold() not in phrases]
    # A malformed fragment left no real owned subject; use the text beat
    # rather than decorative stand-ins. Preserve legitimate source art
    # in mixed cases (e.g. cloud remains when "especially when people"
    # was mistakenly rendered as a separate human illustration).
    if not any(e.get('reservedMedia') for e in comp.layers):
        # Don't leave a malformed clipped header after its false visual
        # is removed. Retain a complete literal source clause including
        # its conditional qualifier, rather than asserting its premise.
        comp.layers=[e for e in comp.layers if e['label'].startswith(('Editorial ','Background','Quiet continuity','Grid '))]
        clause=re.split(r'[,;]',comp.s['caption'],maxsplit=1)[0].strip()
        if clause and len(clause.split())<=14:
            comp.text('Source-qualified editorial statement',clause,6,22,88,35,96 if comp.wide else 90,False,anchor=clause,maxlines=3)
        else:comp.editorial_focus()
    return [x[1] for x in bad]
