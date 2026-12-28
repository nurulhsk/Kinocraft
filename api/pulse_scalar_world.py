"""Source-bound scalar passage compiler and editable scene-world grammar.
A passage shares a physical coordinate frame, source-observed state, and
editorial focal plane. Unknown quantities/relationships are not invented.
The background represents the named environment, not a topic-specific script.
"""
import re,math
from pathlib import Path
from importlib.util import spec_from_file_location,module_from_spec
_artist_spec=spec_from_file_location("pulse_vector_artist",Path(__file__).with_name("pulse_vector_artist.py"));artist=module_from_spec(_artist_spec);_artist_spec.loader.exec_module(artist)
COLOURS={'red':'#F07C72','green':'#75D3A2','blue':'#72BCEE'}
def clauses(t):
    return [(m.start(),m.end(),m.group().strip()) for m in re.finditer(r'[^.;!?]+(?:[.;!?]|$)',t) if m.group().strip()]
def optical(t):
    out=[]
    for a,b,c in clauses(t):
        col=re.search(r'\b(red|green|blue)\b',c,re.I)
        if not col:continue
        ckey=col.group(1).lower()
        light=bool(re.search(r'\b(?:light|wavelength|beam)\b',c,re.I))
        loss=re.search(r'\b(?:gone|disappears?|absorbed|attenuates?|fades?|goes out|no longer visible)\b',c,re.I)
        emerge=re.search(r'\b(?:shines?|lights? up|switches? on|turns? on|is visible)\b',c,re.I)
        if light and loss and not re.search(r'\b(?:if|could|might|may|not gone)\b',c,re.I):
            out.append({'kind':'attenuation','colour':ckey,'source':c,'anchor':loss.group(0),'start':a,'end':b})
        elif light and emerge and not re.search(r'\b(?:if|could|might|may|not visible)\b',c,re.I):
            out.append({'kind':'emergence','colour':ckey,'source':c,'anchor':emerge.group(0),'start':a,'end':b})
        elif re.search(r'\b(?:blood|bleed|appears?|looks?)\b',c,re.I):
            anchor=re.search(r'\b(?:blood|bleed|appears?|looks?)\b[^,.;!?]*',c,re.I)
            out.append({'kind':'appearance','colour':ckey,'source':c,'anchor':anchor.group(0).strip(),'start':a,'end':b,'conditional':bool(re.search(r'\b(?:if|would|could)\b',c,re.I))})
    return out
def domain(text):
    if re.search(r'\b(?:ocean|underwater|undersea|seafloor|water column|sea floor)\b',text,re.I):return 'water'
    if re.search(r'\b(?:altitude|above sea level|weather balloon|atmosphere|mountain ascent|air pressure)\b',text,re.I) and re.search(r'\b(?:rises?|ascending|ascends?|climbs?|altitude|above)\b',text,re.I):return 'air'
    if re.search(r'\b(?:tunnel|railway|rail track|road|corridor)\b',text,re.I) and re.search(r'\b(?:travels?|moves?|journey|route|along|distance|exit)\b',text,re.I):return 'route'
    return None
def qualitative(t):
    for kind,nouns in [('pressure',r'pressure'),('temperature',r'temperature|air|water')]:
        for a,b,c in clauses(t):
            if not re.search(r'\b(?:'+nouns+r')\b',c,re.I) or re.search(r'\b(?:if|would|could|may|might)\b',c,re.I):continue
            m=re.search(r'\b(?:falls?|drops?|decreases?|lower|less|colder|cooler|freezing|rises?|increases?|higher|warmer|hotter)\b',c,re.I)
            if m:
                w=m.group(0).lower();dr='down' if re.match(r'(fall|drop|decreas|low|less|cold|cool|freez)',w) else 'up'
                return {'kind':kind,'direction':dr,'source':c,'change':m.group(0)}
    return None
def moving_actor(source,index,domain):
    # A prior asserted actor/action/context relation authorizes a
    # persistent rig; mere keyword adjacency never does. The first
    # observed metric starts its numeric progression, not the intro.
    if index<1:return None
    q=source[index-1];text=q['caption'];g=q.get('sourceGraph') or {}
    if not g.get('asserted') or re.search(r'\b(?:if|would|could|may|not|never)\b',text,re.I):return None
    nodes={n.get('id'):n for n in g.get('nodes',[]) if n.get('id')}
    allowed={'air':('balloon',{'rise','ascend','climb','move','travel'}),'route':('train',{'travel','move','drive','roll','advance'})}
    if domain not in allowed:return None
    fam,verbs=allowed[domain];hits=[]
    for act in g.get('actions',[]):
        n=nodes.get(act.get('actorId'))
        if not n or not act.get('asserted') or act.get('lemma') not in verbs:continue
        phrase=n.get('text','');anchor=act.get('text','')
        if artist.family(phrase)!=fam or phrase not in text or anchor not in text:continue
        edge=next((e for e in g.get('edges',[]) if e.get('from')==n['id'] and e.get('asserted') and e.get('relation') in ('through','along','inside','into','across')),None)
        if edge and edge.get('to') in nodes:hits.append({'family':fam,'sourceText':phrase,'action':anchor,'context':nodes[edge['to']]['text'],'sourceScene':index-1})
    return hits[0] if len(hits)==1 else None
def plan(source,series):
    out={};runs=[]
    for i in sorted(series):
        if not runs or i!=runs[-1][-1]+1:runs.append([])
        runs[-1].append(i)
    for run in runs:
        # Admission requires a compatible explicit environment and a
        # monotonic trajectory. No generic nearby-number pairing.
        text=' '.join(s['caption'] for s in source[max(0,run[0]-2):run[-1]+1])
        d=domain(text)
        if not d:continue
        vals=[series[i]['value'] for i in run if not series[i].get('carry')]
        if len(vals)<2 or any(a>b for a,b in zip(vals,vals[1:])):continue
        endrx={'water':r'\b(?:touch(?:es)?|reach(?:es)?|arriv(?:e|es) at)\s+(?:the\s+)?(?:bottom|seafloor|sea floor)\b','air':r'\b(?:reach(?:es)?|arriv(?:e|es) at)\s+(?:its\s+|the\s+)?(?:top altitude|maximum altitude|summit)\b','route':r'\b(?:reach(?:es)?|arriv(?:e|es) at)\s+(?:the\s+)?(?:exit|end)\b'}[d]
        # The largest observation is not inherently the physical end of
        # an environment. Only an asserted terminal with a following
        # stated endpoint lets us map it to the geometric edge. Otherwise
        # a visibly open range reserves unnumbered staging space.
        explicit_terminal=any(series[j].get('carry') and re.search(endrx,source[j]['caption'],re.I) and j+1 in series and not series[j+1].get('carry') and series[j+1]['value']==series[j]['max'] for j in run)
        moving=moving_actor(source,run[0],d)
        lost=set();held={};illumination=True;properties={}
        if moving:
            j=run[0]-1;z=dict(series[run[0]],carry=True,noNumber=True)
            out[j]={'domain':d,'axis':'horizontal' if d=='route' else 'vertical_up','source':source[j]['caption'],'series':z,'events':[],'priorAttenuated':[],'afterAttenuated':[],'qualitative':None,'priorIllumination':True,'afterIllumination':True,'illuminationAnchor':None,'terminal':None,'extentBasis':'intro qualitative','ratioFrom':0.,'ratioTo':0.,'movingActor':moving}
        for i in run:
            s=source[i];z=series[i];t=s['caption'];events=optical(t);change=qualitative(t)
            before=sorted(lost);priorIllumination=illumination
            sunloss=re.search(r'\b(?:sunlight|sunshine|external light|ambient light)\b[^.!?;]{0,45}\b(?:gone|disappears?|fades?|no longer visible)\b',t,re.I)
            if sunloss and not re.search(r'\b(?:if|would|could|may|might)\b',sunloss.group(0),re.I):illumination=False
            if change:
                beforeLevel=properties.get(change['kind'],2);afterLevel=max(0,min(3,beforeLevel+(-1 if change['direction']=='down' else 1)))
                change['fromOrdinal']=beforeLevel;change['toOrdinal']=afterLevel;properties[change['kind']]=afterLevel
            for e in events:
                if e['kind']=='attenuation':lost.add(e['colour'])
                elif e['kind']=='emergence':lost.discard(e['colour'])
            # Endpoint is a relation, not a new numerical measurement.
            # Admit only an explicit arrival at the named terminal and
            # immediate continuation with the measured endpoint.
            terminal=re.search(endrx,t,re.I) if z.get('carry') else None
            final=bool(terminal and i+1 in series and not series[i+1].get('carry') and series[i+1]['value']==z['max'])
            out[i]={'domain':d,'axis':'horizontal' if d=='route' else 'vertical_up' if d=='air' else 'vertical_down','source':t,'series':dict(z),'events':events,'priorAttenuated':before,'afterAttenuated':sorted(lost),'qualitative':change,'priorIllumination':priorIllumination,'afterIllumination':illumination,'illuminationAnchor':sunloss.group(0) if sunloss else None,'terminal':terminal.group(0) if final else None,'movingActor':moving,'extentBasis':'asserted terminal' if explicit_terminal else 'open observed range','ratioFrom':z['previous']/(z['max'] if explicit_terminal else z['max']*1.25),'ratioTo':1.0 if final else z['value']/(z['max'] if explicit_terminal else z['max']*1.25)}
            if final:
                # The next spoken quantity is numerically revealed then,
                # but its physical marker begins at the already-asserted end.
                if i+1 in series:held[i+1]=True
            if i in held:out[i]['ratioFrom']=out[i]['ratioTo']
    return out
def P(d,f,s='none',w=0,o=1):return (d,f,s,w,o)
def stage(comp,d,x,y,w,h):
    comp.bg={'water':'#0C1925','air':'#172A3A','route':'#17282C'}[d]
    label,view,paths=artist.environment(d,w*comp.w/(h*comp.h))
    return comp.vector(label,x,y,w,h,paths,view=view)
def stable(comp,e,source=None):
    if source:
        meta,_,_=comp.onset(source);e.update(meta)
    return e
def move(comp,e,axis,p0,p1,a,b):
    e['motionTracks']={axis:comp.track([(0,p0,'hold'),(a,p0,'smooth'),(max(b,.001),p1,'hold'),(comp.d,p1,'hold')])}
def opacity(comp,e,source,start,end,lo=0,hi=1):
    e.update(comp.onset(source)[0]);e['motionTracks']={'opacity':comp.track([(0,lo,'hold'),(start,lo,'smooth'),(end,hi,'hold'),(comp.d,hi,'hold')])}
def optical_render(comp,z,x,y,w,h):
    # Separate editable optical field and interpreted appearance. A colour
    # disappears only on its explicit loss clause; “bleed green” is not
    # green-wavelength attenuation.
    events=z['events'];losses=[e for e in events if e['kind']=='attenuation'];appearance=next((e for e in events if e['kind']=='appearance'),None)
    # Persist an explicit external spectrum only while that source
    # remains present. “Make its own light” after ambient extinction
    # requires the local-emission focal illustration, never residual
    # sunlight cones.
    if not events and (not z['priorIllumination'] or not z['afterIllumination']):return False
    if not events and not (z['priorAttenuated'] and re.search(r'\b(?:light|wavelength|beam)\b',z['source'],re.I)):return False
    if z['domain']=='route':
        ev=next((e for e in events if e['kind'] in ('attenuation','emergence')),None)
        if not ev:return False
        c=COLOURS[ev['colour']];base=[P('M 34 4 H 66 V 70 H 34 Z','#23383C','#98B1AD',1.5),P('M 43 70 H 57 V 94 H 43 Z','#748987'),P('M 32 94 H 68 V 99 H 32 Z','#A1AEA7'),P('M 38 13 Q 50 6 62 13 V 52 Q 50 59 38 52 Z','#15292D','#586E70',.9)]
        comp.vector('Source signal fixture',x+w*.2,y,w*.6,h,base)
        lit=comp.vector('Signal light · '+ev['colour'],x+w*.2,y,w*.6,h,[P('M 50 20 C 67 20 67 48 50 48 C 33 48 33 20 50 20 Z',c),P('M 47 23 Q 38 26 41 33','none','#F0F4D6',1,.8)])
        _,a,b=comp.onset(ev['anchor']);opacity(comp,lit,ev['anchor'],a,b,1 if ev['kind']=='attenuation' else .12,.12 if ev['kind']=='attenuation' else 1)
        return True
    # Full-size vector cones, independent state tracks. No quantitative
    # penetration depth or wavelength number inferred.
    for j,(col,c) in enumerate(COLOURS.items()):
        a=17+j*27;bw=w*(.62 if appearance else 1);ar=bw*comp.w/(h*comp.h)
        beam=comp.vector('Optical field · '+col,x,y,bw,h,[P(f'M {a*ar} 6 L {(a-7)*ar} 87 Q {a*ar} 94 {(a+7)*ar} 87 Z',c,'none',0,.38),P(f'M {a*ar} 5 L {a*ar} 92','none',c,1.2,.85)],view=(0,0,100*ar,100))
        loss=next((e for e in losses if e['colour']==col),None)
        if loss:
            _,st,en=comp.onset(loss['anchor']);opacity(comp,beam,loss['anchor'],st,en,.13 if col in z['priorAttenuated'] else 1,.10)
        elif col in z['priorAttenuated']:beam['opacity']=.10
        # For the actual conditional appearance shot, retain the optical
        # state as context, not as a flickering unrelated clip.
    if appearance:
        _,a,b=comp.onset(appearance['anchor'])
        c=COLOURS[appearance['colour']]
        # A native biological droplet appears only for blood/bleed;
        # generic described appearance stays a coloured sample.
        isblood=bool(re.search(r'\b(?:blood|bleed)\b',appearance['source'],re.I))
        ps=[P('M 50 4 C 41 23 24 44 24 63 C 24 82 35 94 50 94 C 65 94 76 82 76 63 C 76 44 59 23 50 4 Z',c,'#C5E8CA',.6),P('M 35 42 Q 28 63 38 76','none','#DAF4DF',2.5,.7),P('M 60 73 Q 58 84 49 87','none','#28575B',1.6,.45)] if isblood else [P('M 18 18 H 82 V 82 H 18 Z',c,'#E2EEE2',1.5)]
        e=comp.vector('Optical appearance · '+appearance['colour'],x+w*.58,y+h*.20,w*.42,h*.70,ps)
        opacity(comp,e,appearance['anchor'],a,b)
    return True
def qualitative_render(comp,z,x,y,w,h):
    q=z['qualitative']
    if not q:return False
    col='#B5E2E0';warm='#E8A87F';cool='#8BD5DE'
    if q['kind']=='temperature':
        tx=x+w*.27;tw=w*.44
        ps=[P('M 43 9 Q 50 4 57 9 V 67 Q 72 76 64 89 Q 50 102 36 89 Q 28 76 43 67 Z','#284C59','#BDD6D6',1.3),P('M 50 15 V 77','none','#5C9EAD',2),P('M 50 78 C 62 78 62 94 50 94 C 38 94 38 78 50 78 Z',cool if q['direction']=='down' else warm),P('M 62 25 H 73 M 62 40 H 69 M 62 55 H 73','none','#B5CFD0',1)]
        comp.vector('Qualitative thermal instrument',tx,y,tw,h,ps)
        _,a,b=comp.onset(q['change'])
        for j in range(4):
            yy=70-j*15;seg=comp.vector('Thermal qualitative column',tx,y,tw,h,[P(f'M 47 {yy-14} H 53 V {yy} H 47 Z',cool if q['direction']=='down' else warm)])
            lo=1 if j<=q['fromOrdinal'] else .05;hi=1 if j<=q['toOrdinal'] else .05
            opacity(comp,seg,q['change'],a,b,lo,hi)
    elif q['kind']=='pressure':
        # Qualitative forces around a sensing membrane, no fake measured
        # readings or absolute pressure scale.
        vessel=[P('M 34 28 Q 50 16 66 28 V 76 Q 50 90 34 76 Z','#4F7780','#C4D5D4',1.2),P('M 40 33 Q 50 25 60 33 V 71 Q 50 79 40 71 Z','#254953','#9EC3C4',.7),P('M 43 51 Q 50 43 57 51','none','#D4E1D8',1.3)]
        comp.vector('Qualitative pressure membrane',x+w*.2,y,w*.6,h,vessel)
        arrows=[P('M 6 43 H 24 V 36 L 34 50 24 64 V 57 H 6 Z',col),P('M 94 43 H 76 V 36 L 66 50 76 64 V 57 H 94 Z',col),P('M 44 5 H 56 V 16 H 62 L 50 28 38 16 H 44 Z',col),P('M 44 96 H 56 V 86 H 62 L 50 74 38 86 H 44 Z',col)]
        e=comp.vector('Qualitative pressure force',x+w*.2,y,w*.6,h,arrows)
        _,a,b=comp.onset(q['change']);opacity(comp,e,q['change'],a,b,.25+.23*q['fromOrdinal'],.25+.23*q['toOrdinal'])
    return True
def detail(comp,f,source,request,x,y,w,h):
    native=artist.artwork(f,source)
    if not native:return False
    name,view,paths=native
    # Native actors fit intrinsically; only transparent scene environment
    # is transformed to the physical stage aspect. Keep a margin for drift.
    dx=x+w*(.10 if f=='snailfish' else .03);dw=w*(.86 if f=='snailfish' else .94)
    e=comp.vector(name,dx,y,dw,h,paths,view=view,**({'reservedMedia':{k:v for k,v in request.items() if not k.startswith('_editorial')}} if request else {}))
    anchor=request['sourceText'] if request else (re.search(r'\b(?:deepest dive|diver|dive|diving|scuba|tank)\b',source,re.I).group(0) if re.search(r'\b(?:deepest dive|diver|dive|diving|scuba|tank)\b',source,re.I) else source)
    comp.enter(e,anchor,dy=0,scale=.98)
    # Literal drift owns a bounded travel motion. Stationary named objects
    # remain still; no randomly moving wreck or guessed physical direction.
    if f=='snailfish':
        drift=re.search(r'\b(?:drifts?|drifting|swims?|swimming|glides?|gliding)\b',source,re.I)
        if drift:
            _,a,b=comp.onset(drift.group(0));start=e['x'];finish=max(0,x-w*.06)
            e['motionTracks']['x']=comp.track([(0,start,'hold'),(a,start,'smooth'),(max(b,comp.d*.94),finish,'hold'),(comp.d,finish,'hold')])
    return True
def actor_on_axis(comp,z,x,y,w,h,pos,a,b):
    q=z.get('movingActor')
    if not q:return
    native=artist.artwork(q['family'],z['source'])
    if not native:return
    name,view,paths=native
    u0=pos(z['ratioFrom']);u1=pos(z['ratioTo'])
    if z['axis']=='horizontal':
        aw=w*(.20 if comp.wide else .28);ah=h*.17
        x0=max(0,min(100-aw,u0-aw/2));x1=max(0,min(100-aw,u1-aw/2));yy=y+h*.73
        e=comp.vector('Persistent source actor · '+name,x1,yy,aw,ah,paths,view=view)
        move(comp,e,'x',x0,x1,a,b)
    else:
        ah=h*.24;aw=ah*comp.h/comp.w*view[2]/view[3]
        xx=x+w*.53-aw/2;y0=max(y,min(y+h-ah,u0-ah/2));y1=max(y,min(y+h-ah,u1-ah/2))
        e=comp.vector('Persistent source actor · '+name,xx,y1,aw,ah,paths,view=view)
        move(comp,e,'y',y0,y1,a,b)
    # Exact evidence for an intro actor can anchor metadata locally.
    # Later scenes use the locally stated metric/terminal, not fabricated
    # word timestamps for a subject only named in an earlier cue.
    anchor=q['action'] if z['series'].get('noNumber') else z['terminal'] or z['series']['literal']
    e.update(comp.onset(anchor)[0])
def render(comp,z,requests,state,short_label,art):
    if not z:return False
    text=z['source'];s=z['series'];wide=comp.wide;d=z['domain'];terminal=z['terminal']
    comp.layout='scalar_world';comp.bg='#0C1925' if d=='water' else '#172A3A' if d=='air' else '#17282C';comp.fg='#F1F5EF';comp.mute='#9AB7BC';comp.accent='#D0EDAA'
    # A fixed world coordinate frame within each ratio. Title and object
    # planes are editorial, not a claim that object is physically to scale.
    x,y,w,h=(0,0,100,82) if wide else (0,25,100,54)
    stage(comp,d,x,y,w,h)
    if d=='water' and (not z['priorIllumination'] or not z['afterIllumination']):
        # A local luminous object does not restore the ambient field.
        # Darkening begins on the actual absence claim, not arbitrary depth.
        ambient=comp.shape('Scalar world · ambient darkness',x,y,w,h,'#051320',opacity=.62)
        if z['priorIllumination'] and not z['afterIllumination']:
            _,a,b=comp.onset(z['illuminationAnchor']);opacity(comp,ambient,z['illuminationAnchor'],a,b,0,.62)
            ambient['opacity']=1
    if wide:
        # Full-frame environment softly darkens into the information lane;
        # never a pasted rectangular picture beside a blank panel.
        ar=100*comp.w/(82*comp.h)
        shade=comp.vector('Scalar world · information-lane shading',0,0,100,82,[
            P(f'M 0 0 H {41*ar} Q {34*ar} 38 {44*ar} 100 H 0 Z',comp.bg,'none',0,.20),
            P(f'M 0 0 H {34*ar} Q {29*ar} 40 {39*ar} 100 H 0 Z',comp.bg,'none',0,.32),
            P(f'M 0 0 H {28*ar} Q {22*ar} 42 {30*ar} 100 H 0 Z',comp.bg,'none',0,.51)],view=(0,0,100*ar,100))
    named=None
    if not s.get('carry'):
        named=next((r['subject'] for r in requests if r.get('subject','')[:1].isupper() and artist.family(r['subject'])=='liner'),None)
        tail=re.search(re.escape(s['literal'])+r'\s*[.!?]\s*(?:The\s+)?([A-Za-z]+(?:\s+[A-Za-z]+){1,2})[.!?]?$',text,re.I)
        if not named and tail:named=short_label(comp.s,[tail.group(1)])
        parts=s['literal'].split(maxsplit=1)
        if len(parts)==2:comp.metric_pair(parts[0],parts[1],s['literal'],5,5,30 if wide else 90,20 if wide else 12 if z['qualitative'] else 13 if named else 16)
        else:comp.text('Literal narrated figure',s['literal'],5,6,30 if wide else 90,17,130,False,comp.accent,True,s['literal'],maxlines=1)
        if named:comp.text('Named source location or object',named.title() if named.islower() else named,5,29 if wide else 19,29 if wide else 90,10 if wide else 5.5,57,False,comp.fg,True,named,maxlines=1)
    elif not terminal and not s.get('noNumber'):
        comp.text('Previous stated measurement',s['literal'],5,8,29 if wide else 85,9,64,False,comp.mute,False,maxlines=1)
    if terminal:comp.text('Source terminal relation',terminal,5,7,29 if wide else 92,13,68,False,comp.fg,True,terminal,maxlines=2)
    if z['qualitative'] and not z['events']:
        q=z['qualitative'];f=q['change']
        comp.text('Source state change',f,5,32 if wide else 18,29 if wide else 91,9,58,False,comp.fg,True,f,maxlines=1)
    ratio0=z['ratioFrom'];ratio1=z['ratioTo'];anchor=terminal or (z.get('movingActor',{}).get('action') if s.get('noNumber') else s['literal']);_,a,b=comp.onset(anchor or text)
    if s.get('carry') and not terminal:a=b=0
    col='#F1CC85'
    # Fixed native coordinate track, leader and marker use identical
    # normalized state. Future measured labels are never rendered.
    if z['axis']=='horizontal':
        xx=x+w*(.38 if wide else .14);span=w*(.51 if wide else .72);yy=y+h*.88
        pos=lambda r:xx+span*r
        comp.line('Scalar axis rail',xx,yy,span,.20,comp.mute,.9)
        for i in range(11):comp.line('Scalar axis tick',xx+span*i/10,yy-1.4 if i%5==0 else yy-.6,.18,1.4 if i%5==0 else .6,comp.mute,.75)
        guide=comp.shape('Scalar joined position guide',pos(ratio1)-.13,y+h*.70,.26,h*.18,col)
        marker=comp.shape('Scalar source position',pos(ratio1)-.75,yy-.75,1.5,1.5*comp.w/comp.h,col,'circle')
        move(comp,guide,'x',pos(ratio0)-.13,pos(ratio1)-.13,a,b);move(comp,marker,'x',pos(ratio0)-.75,pos(ratio1)-.75,a,b)
    else:
        xx=x+w*(.40 if wide else .10);top=y+h*(.14 if d=='air' else .08);span=h*(.72 if d=='air' else .84)
        pos=lambda r:top+span*(1-r if z['axis']=='vertical_up' else r)
        comp.line('Scalar axis rail',xx,top,.20,span,comp.mute,.88)
        for i in range(11):comp.line('Scalar axis tick',xx-1.4 if i%5==0 else xx-.65,top+span*i/10,1.4 if i%5==0 else .65,.18,comp.mute,.75)
        leader=w*(.13 if wide else .43)
        guide=comp.shape('Scalar joined position guide',xx,pos(ratio1)-.12,leader,.24,col)
        marker=comp.shape('Scalar source position',xx+leader-.75,pos(ratio1)-.75*comp.w/comp.h,1.5,1.5*comp.w/comp.h,col,'circle')
        move(comp,guide,'y',pos(ratio0)-.12,pos(ratio1)-.12,a,b);move(comp,marker,'y',pos(ratio0)-.75*comp.w/comp.h,pos(ratio1)-.75*comp.w/comp.h,a,b)
    marker.update(comp.onset(anchor or text)[0])
    actor_on_axis(comp,z,x,y,w,h,pos,a,b)
    # Render the explicitly narrated focal detail, with a stable world
    # behind it. Detail remains an editorial magnification, not scale art.
    fx,fy,fw,fh=(x+w*.53,y+h*.13,w*.43,h*.70) if wide else (x+w*.28,y+h*.12,w*.67,h*.68)
    if z.get('movingActor') and d=='route':fy=y+h*.10;fh=h*.55
    if z.get('movingActor') and d=='air':fx=x+w*(.65 if wide else .61);fw=w*(.31 if wide else .35)
    if optical_render(comp,z,fx,fy,fw,fh):pass
    elif qualitative_render(comp,z,fx,fy,fw,fh):pass
    elif requests:
        def persistent_reference(r):
            q=z.get('movingActor')
            if not q:return False
            if artist.family(r['subject'])==q['family']:return True
            # Source explicitly names the same terminal participant by
            # its head (“the balloon” after “weather balloon”). That is
            # an anaphoric short name, not a second balloon illustration.
            if not z.get('terminal'):return False
            strip=lambda t:re.sub(r'^(?:a|an|the)\s+','',t.strip().casefold())
            short=strip(r['subject']);full=strip(q['sourceText'])
            return bool(short and (full==short or full.endswith(' '+short)))
        supported=[r for r in requests if art(r,text) and not persistent_reference(r)]
        if supported:
            for i,r in enumerate(supported[:2]):
                gap=3;part=(fw-gap*(len(supported[:2])-1))/len(supported[:2]);fam=artist.family(r['subject'])
                if not detail(comp,fam,text,r,fx+i*(part+gap),fy,part,fh):comp.slot(r,fx+i*(part+gap),fy,part,fh)
    elif state:
        comp.state_visual(state,fx+fw/2,fy+fh*.45,fw*.83,fh*.70,domain='depth' if d=='water' else None)
    elif re.search(r'\b(?:diver|dive|diving|scuba|tank)\b',text,re.I) and d=='water':
        detail(comp,'diver',text,None,fx,fy,fw,fh)
    elif re.search(r'\b(?:pressure|crush)\b',text,re.I):
        comp.concept_lane(text,fx,fy,fw,fh)
    return True
