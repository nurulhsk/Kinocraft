"""Source-bound editorial emphasis on top of the native composition engine.
An opening, reveal or conclusion is a decision about pictorial emphasis,
not a keyword-selected animation preset. Native source evidence remains
editable, and timing follows the supplied caption clock.
"""
import math,re
from pathlib import Path
from importlib.util import spec_from_file_location,module_from_spec
_s=spec_from_file_location('pulse_vector_artist',Path(__file__).with_name('pulse_vector_artist.py'));artist=module_from_spec(_s);_s.loader.exec_module(artist)
_rs=spec_from_file_location('pulse_asset_rig',Path(__file__).with_name('pulse_asset_rig.py'));rig=module_from_spec(_rs);_rs.loader.exec_module(rig)
_cs=spec_from_file_location('pulse_components',Path(__file__).with_name('pulse_components.py'));components=module_from_spec(_cs);_cs.loader.exec_module(components)
def P(d,f,s='none',w=0,o=1):return d,f,s,w,o
def clean_name(t):return re.sub(r'^(?:a|an|the)\s+','',t.strip(),flags=re.I)
def valid_art(req,text,art):
    return artist.artwork(artist.family(req.get('subject','')),text) or art(req,text)
def typed_source_art(phrase,text,art):
    # Exact registry or already-authored typed component. A sentence
    # fragment with an unrecognized head is never guessed into an icon.
    a=rig.lookup(phrase)
    if a:return rig.art(a),a['id']
    node={'span':{'text':phrase}};kind=components.class_of(node)
    if kind in components.VESSELS or kind in ('filter','pipe','shelf','table','ball'):
        c=components.asset(node,art,None,text,None)
        if c and c.get('art'):return c['art'],kind
    return None,None
def u16_sub(s,a,b):
    try:return s.encode('utf-16-le')[2*a:2*b].decode('utf-16-le')
    except (TypeError,UnicodeError,ValueError):return ''
def editorial_candidates(scene):
    # SourceGraph exact head spans may be validated separately from a
    # malformed larger noun phrase only for static editorial artwork.
    # This never asserts the graph's unsupported action or relationship.
    text=scene['caption'];g=scene.get('sourceGraph') or {};out=[]
    for n in g.get('nodes',[]):
        if n.get('confidence')!='syntax' or n.get('role') not in ('actor','patient','subject','context','destination'):continue
        a,b=n.get('start'),n.get('end');ha,hb=n.get('headStart'),n.get('headEnd')
        if isinstance(a,int) and isinstance(b,int) and u16_sub(text,a,b)==n.get('text'):
            out.append(n['text'])
            if isinstance(ha,int) and isinstance(hb,int) and a<=ha<hb<=b:out.append(u16_sub(text,ha,hb))
    # Bounded explicit static editorial syntax: no heuristic substring
    # selection. A copular summary names its exact predicate noun phrase.
    for rx in [r'\b(?:look closely at|look at|close-up of|close up of|zoom in on)\s+([^.!?;]{1,45})[.!?]?$',r'^\s*(?:so|therefore|in short|in other words)\s+(?:this|that|the result|it)\s+is\s+([^.!?;]{1,45})[.!?]?$']:
        m=re.search(rx,text,re.I)
        if m:out.append(m.group(1))
    return out
def owned_drawables(requests,text,art,scene):
    out=[];seen=set()
    for q in requests:
        phrase=q.get('sourceText','');subject=q.get('subject','')
        if not phrase or phrase.casefold() not in text.casefold() or not subject:continue
        a=valid_art(q,text,art)
        if a and phrase.casefold() not in seen:
            seen.add(phrase.casefold());out.append({'request':q,'art':a,'start':text.casefold().find(phrase.casefold())})
    ids=set()
    for q in out:
        r=q['request'];ids.add((r.get('subject') or '').casefold())
        _,kind=typed_source_art(r['sourceText'],text,art)
        if kind:ids.add(kind)
    for phrase in editorial_candidates(scene):
        if not phrase or phrase.casefold() not in text.casefold():continue
        a,kind=typed_source_art(phrase,text,art)
        if a and kind not in ids:
            ids.add(kind)
            out.append({'request':{'kind':'image','subject':kind.replace('-',' '),'sourceText':phrase},'art':a,'start':text.casefold().find(phrase.casefold())})
    return sorted(out,key=lambda q:q['start'])
def map_subject(phrase):
    # Bounded visual terrain categories, not a claim to own actual map
    # coverage or a name-specific narration. Unknown geographies abstain.
    p=phrase.strip();lo=p.casefold()
    if re.fullmatch(r'(?:the\s+)?mars',lo):return {'kind':'mars','label':'Mars'}
    if re.fullmatch(r'(?:the\s+)?moon',lo):return {'kind':'moon','label':'Moon'}
    if re.search(r'\b(?:ocean floor|seafloor|sea floor|seabed|bottom of (?:our own |the )?(?:ocean|sea))\b',lo):return {'kind':'ocean','label':'Ocean floor'}
    if re.search(r'\b(?:mountain|valley|terrain|land surface)\b',lo):return {'kind':'land','label':clean_name(p)}
    return None
def plan(source,i,requests,quantities,art,scalar=None):
    t=source[i]['caption'];opening=i==0 or i==1 and bool(re.search(r'[?？]',t));closing=i==len(source)-1
    # Source asserts a relative location for a hypothetical visual
    # comparison. Only quote the provided peak submergence, never the
    # ocean's future stated total or a fabricated mountain height.
    if opening and len(quantities)==1:
        q=quantities[0]
        mountain=re.search(r'\b(?:Mount [A-Z][a-z]+|mountain|summit)\b',t)
        below=re.search(r'\b(?:peak|summit)\b[^.!?;]{0,55}\b(?:underwater|below (?:the )?(?:water|surface)|submerged)\b',t,re.I)
        if mountain and below and q['kind']=='length' and q['start']>=below.start() and q['end']<=below.end():
            return {'kind':'relative_submersion_opening','mountain':mountain.group(0),'quantity':q,'relation':below.group(0),'hypothetical':bool(re.search(r'\b(?:if|would|could)\b',t,re.I))}
    # A question leading into an already-admitted scalar environment is
    # a qualitative reveal of that same space, not a numeric preview.
    if opening and re.search(r'[?？]',t) and scalar and scalar.get('domain')=='water' and re.search(r'\b(?:sink|descend|go down|deep)\b',t,re.I):
        return {'kind':'environment_question_reveal','domain':'water','source':t}
    # Explicit mapping comparison: two different source objects, no
    # numerical map accuracy measurements or real-map claim.
    if closing:
        m=re.search(r'\b(?P<quality>better|more detailed|clearer|less detailed)\s+maps?\s+of\s+(?P<left>[^,.!?;]{1,55}?)\s+(?P<rightPhrase>than\s+(?:maps?\s+)?of\s+(?P<right>[^,.!?;]{1,70}))(?=[,.!?;]|$)',t,re.I)
        if m:
            a=map_subject(m['left']);b=map_subject(m['right'])
            if a and b and a!=b:
                return {'kind':'map_comparison_conclusion','left':m['left'],'rightPhrase':m['rightPhrase'],'mapSubjects':[a,b],'leftDetailed':m['quality'].casefold()!='less detailed','source':t}
    draw=owned_drawables(requests,t,art,source[i])
    # Not a generic heading slide. A question with one/two supported
    # literal objects is a pictorial invitation; unsupported questions
    # remain the old abstaining text path.
    if opening and re.search(r'[?？]',t) and 1<=len(draw)<=2 and not quantities:
        return {'kind':'question_focus','drawables':draw,'source':t}
    # Explicit relational comparison of two admitted concrete subjects.
    # Exact evidence before/after the connective. Qualitative only;
    # never infer numeric difference or draw unsupported mechanism.
    m=re.search(r'\bthan\b',t,re.I)
    if m and re.search(r'\b(?:more|less|larger|smaller|bigger|higher|lower|better|worse|heavier|lighter)\b',t[:m.start()],re.I) and not quantities and closing:
        left=[a for a in draw if a['start']<m.start()];right=[a for a in draw if a['start']>m.end()]
        if len(left)==len(right)==1:
            return {'kind':'supported_comparison_conclusion','drawables':[left[0],right[0]],'connective':m.group(0),'source':t}
    # An explicit editorial look/close-up requests framing rather
    # than a fabricated action. Only a single admitted subject; preserve
    # all typed physical/compound compositions unchanged.
    reveal=re.search(r'\b(?:look closely at|look at|close-up of|close up of|zoom in on)\b',t,re.I)
    if not opening and not closing and reveal and len(draw)==1 and not quantities and not re.search(r'\b(?:flows?|pours?|pushes?|pulls?|falls?|rises?|travels?|moves?|enters?|grows?|develops?)\b',t,re.I):
        return {'kind':'reveal_focus','drawables':draw,'source':t,'reveal':reveal.group(0)}
    # A final summary asserting the identity of one drawable subject
    # may be shown as a large closing visual rather than duplicate text.
    # Multi-object physical relationships stay with their typed composer.
    if closing and len(draw)==1 and not quantities and re.match(r'^\s*(?:so|therefore|in short|in other words|finally)\b',t,re.I) and not re.search(r'\b(?:flows?|pours?|pushes?|pulls?|falls?|rises?|travels?|moves?|enters?|leaves?|becomes?|grows?)\b',t,re.I):
        return {'kind':'summary_focus','drawables':draw,'source':t}
    return None
def transformed(paths,ratio):
    out=[]
    for d,f,s,w,o in paths:
        parts=[]
        for m in re.finditer(r'([MLHVCSQTZ])([^MLHVCSQTZ]*)',d):
            op=m[1];nums=[float(v) for v in re.findall(r'[-+]?\d+(?:\.\d+)?',m[2])]
            parts.append(op+' '+' '.join(str(round(v*ratio,4) if op=='H' or op not in ('V','Z') and j%2==0 else round(v,4)) for j,v in enumerate(nums)))
        out.append((' '.join(parts),f,s,w,o))
    return out
def world(comp,domain,x,y,w,h):
    comp.bg={'water':'#0C1925','air':'#172A3A','route':'#17282C'}[domain]
    label,view,paths=artist.environment(domain,w*comp.w/(h*comp.h))
    return comp.vector(label,x,y,w,h,paths,view=view)
def submersion(comp,z):
    wide=comp.wide;comp.bg='#0C1925';comp.fg='#F1F5EF';comp.accent='#D0EDAA';comp.mute='#A9C1C2'
    # Full-height conceptual transect. A single mountain silhouette
    # physically touches the seabed and its peak lies below the visible
    # surface. The drawn extent is illustrative, not an inferred scale.
    x,y,w,h=(0,0,100,82) if wide else (0,24,100,55)
    world(comp,'water',x,y,w,h)
    ratio=w*comp.w/(h*comp.h)
    # Source landform: organic snow ridge, multiple rock face planes,
    # weathered ridge/valley lines; no unrelated mountain icons.
    paths=[
       P('M 15 92 L 27 83 34 72 42 60 49 45 55 27 60 40 62 51 70 62 75 73 86 86 94 92 Z','#778F99'),
       P('M 15 92 L 27 83 34 72 42 60 49 45 55 27 52 49 49 61 44 71 37 81 34 92 Z','#8FAAB0'),
       P('M 55 27 L 60 40 62 51 70 62 75 73 86 86 94 92 H 56 L 62 76 57 64 62 50 Z','#435F72'),
       P('M 49 45 L 55 27 60 40 62 51 58 47 54 49 52 42 50 49 Z','#A8C1C5'),
       P('M 44 60 L 49 45 50 49 54 49 52 58 55 64 49 61 47 66 Z','#A2B7B9'),
       P('M 15 92 L 34 72 42 60 37 78 27 86 29 92 Z','#5F7D8C'),
       P('M 55 92 L 62 76 70 62 65 81 76 91 Z','#354F62'),
       P('M 27 83 L 35 75 43 69 M 34 92 L 40 84 47 78 51 66 M 49 45 L 47 54 43 60 M 61 51 L 67 63 70 67 M 72 69 L 76 79 84 86 M 57 64 L 61 76 56 85','none','#C4D1CD',.48,.55),
       P('M 22 91 L 42 88 48 92 68 89 91 92 V 96 H 15 Z','#294958','none',0,.62)]
    mountain=comp.vector('Opening · submerged mountain illustration',x,y,w,h,transformed(paths,ratio),view=(0,0,100*ratio,100))
    comp.enter(mountain,z['mountain'],dy=0,scale=1)
    # Exactly the spoken peak-to-surface relation. Use the source literal
    # to reveal both the leader and value, not the upcoming maximum.
    tx=x+w*.55;surface=y+h*.045;peak=y+h*.27
    gx=x+w*.67;guide=comp.vector('Opening · quoted peak submergence guide',x,y,w,h,transformed([
        P('M 67 4.5 V 27 M 64 4.5 H 70 M 64 27 H 70 M 55 27 H 67','none','#F1D08C',.76,.95),
        P('M 66 6 L 67 4.5 68 6 M 66 25.5 L 67 27 68 25.5','none','#F1D08C',.65,.9)
    ],ratio),view=(0,0,100*ratio,100))
    lit=z['quantity']['literal'];comp.enter(guide,lit,dy=0,scale=1)
    comp.text('Named opening subject',z['mountain'],5,7 if wide else 3,35 if wide else 88,13 if wide else 7,82,False,comp.fg,True,z['mountain'],maxlines=1)
    parts=lit.split(maxsplit=1)
    if len(parts)==2 and not wide and len(parts[0])<=3 and len(parts[1])<=6:
        comp.text('Narrated numeral',parts[0],5,11,21,10,132,False,comp.accent,True,lit,maxlines=1)
        comp.text('Narrated unit',parts[1],28,14,34,6,62,False,comp.fg,True,lit,maxlines=1)
    elif len(parts)==2:comp.metric_pair(parts[0],parts[1],lit,70 if wide else 5,8 if wide else 11,27 if wide else 88,16 if wide else 11)
    else:comp.text('Literal narrated figure',lit,5,26 if wide else 13,31 if wide else 88,11,96,False,comp.accent,True,lit,maxlines=1)
    return True
def question_world(comp,z):
    wide=comp.wide;x,y,w,h=(0,0,100,82)
    full=world(comp,z['domain'],x,y,w,h)
    t=z['source'];hit=re.search(r'\b(?:sink|descend|go down)\b',t,re.I)
    # Portrait opens the whole world, rather than holding an empty numeric
    # title lane before there is a number. Reframe into the next scalar
    # shot only at the source invitation, with no invented distance.
    if not wide and hit:
        lead=re.search(r"\b(?:let(?:'s| us)\s+)(?:sink|descend|go down)\b",t,re.I);anchor=lead.group(0) if lead else hit.group(0)
        _,a,b=comp.onset(anchor);settle=max(a,min(comp.d,b))
        framed=world(comp,z['domain'],0,25,100,54)
        full['motionTracks']={'opacity':comp.track([(0,1,'hold'),(a,1,'smooth'),(settle,0,'hold'),(comp.d,0,'hold')])}
        framed['motionTracks']={'opacity':comp.track([(0,0,'hold'),(a,0,'smooth'),(settle,1,'hold'),(comp.d,1,'hold')])}
    # Opening reveal with no artificial numeric object. A soft spotlight
    # moves down on the source's directional invitation. The first actual
    # metric remains in the next scene.

    if hit:
        lead=re.search(r"\b(?:let(?:'s| us)\s+)(?:sink|descend|go down)\b",t,re.I);anchor=lead.group(0) if lead else hit.group(0);meta,a,b=comp.onset(anchor)
        # Material focus, not an actual depth marker. Three concentric
        # low-opacity native ellipses in the open environment.
        aw=24 if wide else 36;ah=16
        e=comp.vector('Opening · qualitative descent focus',50-aw/2,y+h*.10-aw*.0,aw,ah,[
            P('M 50 7 C 77 7 94 23 94 50 C 94 77 77 93 50 93 C 23 93 6 77 6 50 C 6 23 23 7 50 7 Z','#C1E8D6','none',0,.08),
            P('M 50 20 C 70 20 80 30 80 50 C 80 70 70 80 50 80 C 30 80 20 70 20 50 C 20 30 30 20 50 20 Z','#A6D5D1','none',0,.14),
            P('M 50 40 C 64 40 64 60 50 60 C 36 60 36 40 50 40 Z','#F0D8A4','none',0,.7)])
        e.update(meta);yy=e['y'];end=min(y+h-ah,yy+h*.31)
        e['motionTracks']={'y':comp.track([(0,yy,'hold'),(a,yy,'smooth'),(comp.d,end,'hold')]),'opacity':comp.track([(0,0,'hold'),(a,0,'smooth'),(b,1,'hold'),(comp.d,1,'hold')])}
    return True
def cartographic_art(kind,dense=True):
    # Qualitative original map studies. Deliberately not actual geographic
    # surveillance maps or invented map-coverage numbers.
    a=artist.Art(160,112,'#B88564','#EAD5AB','#694941')
    if kind in ('mars','moon'):
        a.e(80,56,49,49,'#A36D56');a.e(80,56,47,47,'#C68B6A')
        a.p('M 36 46 Q 46 19 73 13 Q 83 23 101 19 L 118 32 107 46 122 51 111 65 92 72 90 87 74 98 61 83 42 77 33 60 Z','#D7A27D',.85)
        a.p('M 41 67 Q 59 78 73 76 L 91 84 85 99 Q 63 101 47 84 Z','#996048',.79)
        a.p('M 51 22 Q 65 13 91 15 L 107 22 88 27 76 24 67 29 Z','#E7D2AA',.85)
        a.p('M 100 34 L 119 41 123 55 112 60 104 55 95 58 88 44 Z','#A9765C')
        for cx,cy,rx,ry in [(68,48,12,7),(97,75,15,8),(51,67,8,4),(111,41,7,4),(83,29,7,3),(58,87,5,3)]:
            a.e(cx,cy,rx,ry,'#845A48',.67);a.s(f'M {cx-rx} {cy} Q {cx} {cy-ry-1} {cx+rx} {cy}','#E2B891',.9,.66)
        # Contour-like editorial material suggests detailed mapping, does
        # not claim the depicted contours are actual Mars measurements.
        for i in range(8 if dense else 3):
            yy=25+i*8;a.s(f'M {36+i%3*2} {yy} Q 54 {yy-3} 71 {yy+1} T 105 {yy} T 124 {yy-2}','#F0CBA2',.45,.65)
        for x in range(51,111,8 if dense else 24):a.s(f'M {x} 22 Q {x-2} 56 {x+2} 87','#7C5547',.33,.38)
        if kind=='moon':
            a.paths=[(d,artist.mix('#5E6B71','#C6C9BE',(sum(artist.rgb(f))/765)) if f!='none' else f,artist.mix('#7B878A','#DADACD',(sum(artist.rgb(s))/765)) if s!='none' else s,w,o) for d,f,s,w,o in a.paths]
        return a.done(kind.title()+' · conceptual topographic study')
    # Oblique sparse mapped ocean-bottom relief; actual source says map
    # disparity, no measured coverage grid values or false geographic data.
    a=artist.Art(160,112,'#355A68','#B9D4CF','#173644')
    a.p('M 18 27 L 116 16 145 42 48 54 Z','#557C87')
    a.p('M 48 54 L 145 42 V 77 L 48 91 Z','#294B5D')
    a.p('M 18 27 L 48 54 V 91 L 18 65 Z','#1D3B4C')
    a.p('M 18 27 L 116 16 145 42 48 54 Z','#6B9095',.7)
    a.p('M 30 32 L 60 29 74 38 105 25 122 31 132 40 48 51 Z','#486E7E')
    a.p('M 35 36 L 53 50 82 47 95 38 116 38 125 43 49 53 Z','#294F64')
    a.p('M 48 54 L 64 44 78 49 90 43 102 46 120 39 145 42 V 77 L 48 91 Z','#355C6A',.66)
    for d in ['M 24 29 L 52 49 140 39','M 35 28 L 65 47 103 39','M 58 24 L 86 43 117 36','M 81 21 L 106 37 127 33','M 48 65 L 145 52','M 48 79 L 145 66','M 19 42 L 48 67']:
        a.s(d,'#B1CDD0',.65,.6)
    if dense:
        for i in range(7):a.s(f'M {24+i*7} {28-i*.8} L {50+i*7} {49-i*.8} {130+i*1.5} {38-i*.9}','#B9D3CF',.42,.58)
    a.s('M 18 27 L 116 16 145 42 V 77 L 48 91 18 65 Z','#9BBAC0',.9,.86)
    if kind=='land':
        a.paths=[(d,artist.mix('#384A39','#A7B8A0',sum(artist.rgb(f))/765) if f!='none' else f,artist.mix('#6D8061','#E0D9B9',sum(artist.rgb(s))/765) if s!='none' else s,w,o) for d,f,s,w,o in a.paths]
    return a.done('Conceptual terrain contour study')
def artwork_element(comp,label,art,x,y,w,h,anchor,request=None):
    _,view,paths=art
    e=comp.vector(label,x,y,w,h,paths,view=view,**({'reservedMedia':{k:v for k,v in request.items() if not k.startswith('_editorial')}} if request else {}))
    comp.enter(e,anchor,dy=0,scale=.96)
    return e
def comparison(comp,z,mapmode=False):
    wide=comp.wide;comp.bg='#112832';comp.fg='#F0EBD9';comp.mute='#ABC4C3';comp.accent='#DFD6AB'
    # Cohesive non-card stage planes distinguish the two authored visual
    # operands without hard boxes, arbitrary borders or caption duplication.
    # Orientation is coupled to the actual pictorial arrangement.
    # Portrait's two objects are stacked, so the atmospheric transition
    # also moves vertically—not an unrelated vertical split behind them.
    planes=[P('M 0 0 H 100 V 100 H 0 Z','#19323E')]
    if wide:
        planes.extend([P('M 0 0 H 55 Q 43 50 57 100 H 0 Z','#34434A','none',0,.40),P('M 100 0 H 48 Q 60 50 48 100 H 100 Z','#174B5D','none',0,.30)])
    else:
        planes.extend([P('M 0 0 H 100 V 45 Q 78 40 51 46 T 0 43 Z','#3B4A4F','none',0,.36),P('M 0 36 Q 30 44 50 40 T 100 43 V 100 H 0 Z','#1D4B59','none',0,.20),P('M 0 46 Q 28 42 50 47 T 100 46 V 100 H 0 Z','#174B5D','none',0,.23)])
    ar=100*comp.w/(82*comp.h)
    comp.vector('Comparison · ambient background',0,0,100,82,transformed(planes,ar),view=(0,0,100*ar,100))
    if mapmode:
        a,b=z['mapSubjects'];dense=z['leftDetailed']
        actors=[{'art':cartographic_art(a['kind'],dense),'anchor':z['left'],'label':a['label']},{'art':cartographic_art(b['kind'],not dense),'anchor':z['rightPhrase'],'label':b['label']}]
    else:
        actors=[{'art':q['art'],'anchor':q['request']['sourceText'],'label':clean_name(q['request']['subject']),'request':q['request']} for q in z['drawables']]
        # Second comparison operand enters at the actual comparative
        # boundary, rather than waiting until the final noun. Its
        # sourceText metadata remains attached to the exact subject.
        second=actors[1];match=re.search(r'\bthan\b[^.!?;]{0,60}',z['source'],re.I)
        if match:second['anchor']=match.group(0)
    # Intrinsic proportions drive orientation: wide visual space supports
    # juxtaposition, narrow stage stacks landscape subjects, avoiding
    # fixed left/right panel forcing.
    if wide:
        boxes=[(3,5,46,64),(51,5,46,64)];labels=[(6,69,40,9),(54,69,40,9)]
    else:
        boxes=[(7,5,86,32),(7,46,86,29)];labels=[(8,37,84,6),(8,74,84,6)]
    for i,(q,(x,y,w,h)) in enumerate(zip(actors,boxes)):
        artwork_element(comp,'Comparison · '+q['label'],q['art'],x,y,w,h,q['anchor'],q.get('request'))
        lx,ly,lw,lh=labels[i]
        e=comp.text('Comparison identity',q['label'],lx,ly,lw,lh,64 if wide else 54,False,comp.fg,True,q['anchor'],maxlines=1)
        if e:e['textAlign']='center'
    return True
def focus(comp,z):
    qs=z['drawables'];wide=comp.wide
    primary=next((row[1] for row in qs[0]['art'][2] if isinstance(row[1],str) and re.fullmatch(r'#[0-9a-fA-F]{6}',row[1]) and row[-1]>.45),'#719F9F')
    comp.bg=artist.mix('#14252C',primary,.15);comp.fg='#F0F0DF';comp.mute='#9DB2AE';comp.accent='#D3E4BA'
    # Stage tones derived from the actual source artwork's material.
    # Soft, broad open curves give contrast without a pasted frame.
    ar=100*comp.w/(82*comp.h)
    base=artist.mix('#1C333C',primary,.20);glow=artist.mix('#3E5D61',primary,.28);edge=artist.mix('#132832',primary,.12)
    comp.vector('Emphasis · open material backdrop',0,0,100,82,transformed([
        P('M 0 0 H 100 V 100 H 0 Z',base),
        P('M 0 16 Q 50 -5 100 16 V 78 Q 50 91 0 78 Z',glow,'none',0,.18),
        P('M 0 78 Q 50 89 100 78 V 100 H 0 Z',edge,'none',0,.45)
    ],ar),view=(0,0,100*ar,100))
    if len(qs)==1:
        q=qs[0]
        if z['kind']=='reveal_focus':bx,by,bw,bh=(3,2,94,78) if wide else (1,1,98,79)
        else:bx,by,bw,bh=(12,4,76,75) if wide else (7,5,86,74)
        e=artwork_element(comp,'Emphasis · '+q['request']['subject'],q['art'],bx,by,bw,bh,q['request']['sourceText'],q['request'])
        if z['kind']=='reveal_focus':
            _,a,b=comp.onset(z['reveal'])
            end=min(comp.d,max(b,a+.70));e['motionTracks']['scale']=comp.track([(0,.87,'hold'),(a,.87,'smooth'),(end,1,'hold'),(comp.d,1,'hold')])
        # No repeated question or summary heading; source captions already
        # provide it. One native subject dominates the frame.
    else:
        boxes=[(3,6,46,72),(51,6,46,72)] if wide else [(7,4,86,36),(7,43,86,35)]
        for q,b in zip(qs,boxes):artwork_element(comp,'Emphasis · '+q['request']['subject'],q['art'],*b,q['request']['sourceText'],q['request'])
    return True
def render(comp,z):
    if not z:return False
    comp.layout='shot_emphasis';k=z['kind']
    if k=='relative_submersion_opening':return submersion(comp,z)
    if k=='environment_question_reveal':return question_world(comp,z)
    if k=='map_comparison_conclusion':return comparison(comp,z,True)
    if k=='supported_comparison_conclusion':return comparison(comp,z)
    if k in ('question_focus','summary_focus','reveal_focus'):return focus(comp,z)
    return False
