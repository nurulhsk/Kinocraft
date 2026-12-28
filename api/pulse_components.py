"""Typed native diagram components for high-confidence SemanticIR events.

The parser has no asset vocabulary dependency. A component provides
geometry, mouth/contact/flow ports, and a class identity. Unknown assets
do not become generic unrelated illustrations. An explicit transport can
still be a labelled schematic; physical containment/pouring requires a
real, compatible component. Only the Default compiler calls this file.
"""
import math,re,unicodedata as ud
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path

_design_spec=spec_from_file_location("pulse_visual_design",Path(__file__).with_name("pulse_visual_design.py"))
design=module_from_spec(_design_spec);_design_spec.loader.exec_module(design)
_rig_spec=spec_from_file_location("pulse_asset_rig",Path(__file__).with_name("pulse_asset_rig.py"))
rig=module_from_spec(_rig_spec);_rig_spec.loader.exec_module(rig)
def norm(s):return ud.normalize('NFC',s).casefold().strip()
def p(d,f,c='none',w=0,o=1):return (d,f,c,w,o)
# Exact local noun aliases are asset lookup, not predicate recognition.
# Explicit genitive/oblique forms included only where source marker
# grammar already validated the argument. Source text never translated.
ALIASES={
 'jug':'jug','pitcher':'jug','কলস':'jug','কলসের':'jug','জগ':'jug','জগের':'jug','घड़ा':'jug','घड़े':'jug','जग':'jug',
 'glass':'glass','গ্লাস':'glass','গ্লাসের':'glass','কাঁচের গ্লাস':'glass','गिलास':'glass',
 'cup':'cup','mug':'cup','কাপ':'cup','কাপের':'cup','कप':'cup',
 'bottle':'bottle','বোতল':'bottle','বোতলের':'bottle','बोतल':'bottle',
 'bucket':'bucket','pail':'bucket','বালতি':'bucket','বালতির':'bucket','बाल्टी':'bucket',
 'basket':'basket','ঝুড়ি':'basket','ঝুড়ি':'basket','ঝুড়ির':'basket','झोली':'basket','टोकरी':'basket',
 'box':'box','crate':'box','container':'box','বাক্স':'box','বাক্সের':'box','ডিব্বা':'box','डिब्बा':'box','डिब्बे':'box',
 'tank':'tank','জলাধার':'tank','ট্যাঙ্ক':'tank','ট্যাঙ্কের':'tank','टंकी':'tank','टैंक':'tank',
 'reservoir':'reservoir','পুকুর':'reservoir','পুকুরের':'reservoir','জলাধার':'reservoir','जलाशय':'reservoir','तालाब':'reservoir',
 'filter':'filter','ফিল্টার':'filter','ফিল্টারের':'filter','फिल्टर':'filter','फ़िल्टर':'filter',
 'pipe':'pipe','পাইপ':'pipe','পাইপের':'pipe','पाइप':'pipe',
 'table':'table','desk':'table','টেবিল':'table','টেবিলের':'table','মেজ':'table','मेज':'table','मेज़':'table','टेबल':'table',
 'shelf':'shelf','তাক':'shelf','তাকের':'shelf','शेल्फ':'shelf',
 'bridge':'bridge','সেতু':'bridge','সেতুর':'bridge','पुल':'bridge',
 'road':'road','রাস্তা':'road','রাস্তার':'road','सड़क':'road',
 'river':'river','নদী':'river','নদীর':'river','नदी':'river',
 'ball':'ball','sphere':'ball','বল':'ball','বলটি':'ball','বলের':'ball','गेंद':'ball',
 'apple':'apple','আপেল':'apple','सेब':'apple','book':'book','বই':'book','किताब':'book',
 'bird':'bird','পাখি':'bird','चिड़िया':'bird','boat':'boat','নৌকা':'boat','नाव':'boat',
 'bicycle':'bicycle','সাইকেল':'bicycle','साइकिल':'bicycle','truck':'truck','ট্রাক':'truck','ट्रक':'truck',
 'water':'water','জল':'water','পানি':'water','पानी':'water','जल':'water',
 'milk':'milk','দুধ':'milk','दूध':'milk','oil':'oil','তেল':'oil','तेल':'oil',
 'liquid':'liquid','তরল':'liquid','तरल':'liquid','air':'air','বাতাস':'air','हवा':'air',
 'blood':'blood','রক্ত':'blood','खून':'blood','energy':'energy','শক্তি':'energy','ऊर्जा':'energy',
 'electricity':'electricity','বিদ্যুৎ':'electricity','बिजली':'electricity'
}
DETS={'a','an','the','this','that','its','their','some','one','একটি','একটা','একজন','এক','এই','ওই','একখানা','एक','यह','वह','उस','इस'}
ADJECTIVES={
 'small','large','big','large','little','wooden','metal','glass','clear','transparent','blue','red','green','yellow','white','empty','full',
 'ছোট','বড়','বড়','কাঠের','লোহার','কাঁচের','নীল','লাল','সবুজ','হলুদ','সাদা',
 'छोटा','छोटी','बड़ा','बड़ी','लकड़ी','लोहे','नीला','नीली','लाल','हरा','हरी','पीला','पीली','सफेद'
}
COLORS={'blue':'#6497B6','red':'#C97663','green':'#7C9B74','yellow':'#D1B05B','white':'#DBDED2','নীল':'#6497B6','লাল':'#C97663','সবুজ':'#7C9B74','হলুদ':'#D1B05B','नीला':'#6497B6','नीली':'#6497B6','लाल':'#C97663','हरा':'#7C9B74','हरी':'#7C9B74','पीला':'#D1B05B','पीली':'#D1B05B'}
MEDIUM={'water':'#78B8D0','milk':'#E8E7D9','oil':'#D0A35C','liquid':'#8BB8B4','air':'#B3CDD2','blood':'#AA6266','energy':'#E3C46D','electricity':'#E3C46D'}
VESSELS={'jug','glass','cup','bottle','bucket','basket','box','tank','reservoir','conical-flask','test-tube','wallet'}
SURFACES={'table','shelf','bridge','road','river','soil-patch'}
def words(s):return norm(s).split()
def class_of(node):
    if not node:return None
    ts=words(node['span']['text'])
    while ts and ts[0] in DETS:ts.pop(0)
    v=' '.join(ts)
    if v in ALIASES:return ALIASES[v]
    # Literal source modifiers are only accepted from known adjective
    # class. No nearest-neighbor guessing or arbitrary noun truncation.
    while len(ts)>1 and ts[0] in ADJECTIVES:ts.pop(0)
    return ALIASES.get(' '.join(ts))
def color_of(node,default):
    return next((COLORS[w] for w in words(node['span']['text']) if w in COLORS),default)

def vessel(kind,node):
    """Native SVG class geometry with open mouth/cavity and real ports.
    Transparent cutaway is a class-level diagram, not exact branded art.
    Port coordinates are in a 100×120 intrinsic viewBox.
    """
    ink='#30434A';rim='#BFD7D5';shade='#6B8B93'
    paint=color_of(node,'#7399A8')
    if kind in ('glass','cup','bucket','basket','box'):
        top=22;bottom=108
        left,right=(18,82) if kind in ('glass','cup') else (9,91)
        baseL,baseR=(28,72) if kind=='glass' else (20,80) if kind in ('cup','bucket') else (left+4,right-4)
        if kind=='box':top=42;bottom=109
        if kind=='basket':top=38;bottom=109
        if kind=='bucket':top=28
        shape=f'M {left} {top} L {right} {top} {baseR} {bottom} Q 50 {bottom+7} {baseL} {bottom} Z'
        # opaque materials are deliberately presented as cutaway with
        # semi-transparent front. Outline remains clearly visible.
        back=[p(shape,paint,ink,2,.49),p(f'M {left} {top} Q 50 {top-9} {right} {top} Q 50 {top+9} {left} {top} Z','#20313A',rim,1.2,.95)]
        front=[p(f'M {left} {top} L {baseL} {bottom} Q 50 {bottom+7} {baseR} {bottom} L {right} {top}','none',rim,2,.9),
           p(f'M {left} {top+1} Q 50 {top+11} {right} {top+1}','none',rim,2,.98),
           p(f'M {left+4} {top+12} L {baseL+4} {bottom-9}','none','#E1E8E3',1.55,.65)]
        if kind=='cup':
            back.insert(0,p('M 81 42 C 106 31 105 80 81 80','none',paint,7,1))
        elif kind=='bucket':
            back.insert(0,p('M 10 34 C 11 -9 89 -9 90 34','none',rim,2.8,1))
        elif kind=='basket':
            front.extend(p(f'M {16+i*11} {top+15} L {20+i*10} {bottom-4}','none','#A68B64',1.2,.8) for i in range(7))
            front.extend(p(f'M {left+3} {y} H {right-3}','none','#B8A37E',1.4,.75) for y in range(top+20,bottom-8,13))
        elif kind=='box':
            front.extend([p(f'M {left} {top} L 1 {top-14} H 28 L 50 {top}','none','#C6AA80',2,.9),p(f'M {right} {top} L 99 {top-14} H 72 L 50 {top}','none','#C6AA80',2,.9)])
        return {'kind':kind,'view':(0,0,100,120),'back':back,'front':front,'mouth':(50,top),'outlet':(right-4,top),'cavity':(left+4,baseL+4,right-4,baseR-4,top+4,bottom-4),'identity':kind}
    if kind in ('jug','bottle'):
        if kind=='jug':
            top=23;bottom=108;left,right=18,79;baseL,baseR=22,78
            shape='M 19 31 Q 20 18 41 18 H 66 L 88 13 L 91 21 L 79 37 V 83 Q 80 106 62 108 H 37 Q 18 106 18 84 Z'
            back=[p('M 19 42 C -4 32 -4 83 19 82','none',paint,7,1),p(shape,paint,ink,2,.94),p('M 41 18 H 69 L 88 13','none',rim,2.4,1)]
            front=[p('M 21 39 Q 26 33 26 49 V 89','none','#D0E2DF',2.8,.75),p('M 30 105 Q 50 111 68 105','none',shade,1.4,.65)]
            mouth=(60,19);outlet=(89,16)
        else:
            top=13;bottom=109;left,right=25,75;baseL,baseR=26,74
            shape='M 38 11 H 62 V 32 Q 72 36 75 48 V 106 Q 50 114 25 106 V 48 Q 28 36 38 32 Z'
            back=[p(shape,paint,ink,2,.42),p('M 38 11 Q 50 8 62 11 Q 50 14 38 11 Z','#243A45',rim,1,1)]
            front=[p('M 41 18 V 33 Q 30 42 30 51 V 97','none','#D3E2E0',2,.75),p('M 25 106 Q 50 114 75 106','none',rim,1.8,.82)]
            mouth=(50,11);outlet=(50,11)
        return {'kind':kind,'view':(0,0,100,120),'back':back,'front':front,'mouth':mouth,'outlet':outlet,'cavity':(left+6,baseL+5,right-6,baseR-5,45,bottom-5),'identity':kind}
    if kind in ('tank','reservoir'):
        top=21 if kind=='tank' else 45;bottom=107
        left,right=(12,88) if kind=='tank' else (3,97);baseL,baseR=(18,82) if kind=='tank' else (22,78)
        shape=f'M {left} {top} Q 50 {top-6} {right} {top} L {baseR} {bottom} Q 50 {bottom+8} {baseL} {bottom} Z'
        back=[p(shape,paint,ink,2,.6),p(f'M {left} {top} Q 50 {top-8} {right} {top} Q 50 {top+8} {left} {top} Z','#1F343F',rim,1.2,.95)]
        front=[p(f'M {left} {top} L {baseL} {bottom} Q 50 {bottom+8} {baseR} {bottom} L {right} {top}','none',rim,2,.9),p(f'M {left} {top} Q 50 {top+8} {right} {top}','none',rim,2,.95)]
        return {'kind':kind,'view':(0,0,100,120),'back':back,'front':front,'mouth':(50,top),'outlet':(right,top),'cavity':(left+5,baseL+5,right-5,baseR-5,top+6,bottom-5),'identity':kind}

def asset(node,art,catalog,caption,world):
    if not node:return None
    phrase=node['span']['text'];kind=class_of(node);name=kind or phrase
    authored=rig.lookup(phrase)
    if authored:
        return {'kind':authored['id'],'name':phrase,'art':rig.art(authored),'component':rig.component(authored),'rig':authored}
    if kind in VESSELS:
        c=design.vessel_material(vessel(kind,node),kind,node,color_of(node,'#7399A8'));return {'kind':kind,'name':phrase,'art':(kind.title()+' cutaway',c['view'],c['back']+c['front']),'component':c}
    if kind=='filter':
        # Generic labelled housing with inlet/outlet. No specific unseen
        # filtration technology or internal medium assumed.
        paths=[p('M 6 50 H 23 M 77 50 H 94','none','#A3C7C7',6,1),p('M 23 25 Q 50 15 77 25 V 75 Q 50 87 23 75 Z','#638F9F','#C0D5D6',2,.98),p('M 30 32 H 70 M 30 69 H 70','none','#B4CACC',1.5,.9)]
        return {'kind':kind,'name':phrase,'art':('Filter housing diagram',(0,0,100,100),design.metal_housing('filter')),'component':{'inlet':(6,50),'outlet':(94,50)}}
    if kind=='pipe':
        paths=[p('M 8 37 H 92 V 63 H 8 Z','#6D9AA9','#A7C3CB',2,1),p('M 8 37 Q 18 50 8 63 M 92 37 Q 82 50 92 63','none','#D1E0E1',2,1)]
        return {'kind':kind,'name':phrase,'art':('Conduit section',(0,0,100,100),design.metal_housing('pipe')),'component':{'inlet':(8,50),'outlet':(92,50)}}
    if kind=='shelf':
        paths=[p('M 8 35 H 92 V 44 H 8 Z','#B89E76','#5A4D3B',1.5,1),p('M 16 44 H 24 V 80 H 16 Z M 76 44 H 84 V 80 H 76 Z','#8C7860','none',0,1)]
        return {'kind':kind,'name':phrase,'art':design.shelf_asset(color_of(node,'#B89E76')),'component':{'surface':(8,92,35)}}
    if kind=='table':return {'kind':kind,'name':phrase,'art':design.table_asset(color_of(node,'#B89E76')),'component':{'surface':(22,98,57)}}
    if kind=='ball':return {'kind':kind,'name':phrase,'art':design.sphere_asset(color_of(node,'#729CAF')),'component':None}
    if kind in MEDIUM:return {'kind':kind,'name':phrase,'art':None,'component':{'medium':MEDIUM[kind]}}
    request={'kind':'image','subject':phrase,'sourceText':phrase,'_editorialMaterial':True}
    if kind and kind not in ('truck',):
        color=color_of(node,None)
        request['subject']=({'#6497B6':'blue ','#C97663':'red ','#7C9B74':'green ','#D1B05B':'yellow ','#DBDED2':'white '}.get(color,'')+kind)
    v=world.class_vehicle(kind) if kind=='truck' else art(request,caption)
    if not v:
        keys=catalog.keys(request['subject'])
        if keys:request['_catalogKey']=keys[0];v=art(request,caption)
    if kind=='bridge' and v:v=design.bridge_asset(v)
    return {'kind':kind or 'unknown','name':phrase,'art':v,'component':None}

def arguments(event):
    return {a['role']:a for a in event['arguments'] if a['role']!='via'}
def resolve(node,comp,art,catalog,world):
    if not node:return
    a=asset(node,art,catalog,comp.s['caption'],world)
    phrase=node['span']['text']
    return {'phrase':phrase,'name':phrase,'identity':a['kind'] if a['kind']!='unknown' else phrase,'request':{'kind':'image','subject':a['kind'] if a['kind']!='unknown' else phrase,'sourceText':phrase,**({'_contextArt':a['art']} if a['art'] else {})},'art':a['art'],'continued':False,'typed':a}

def full_art(comp,label,x,y,w,h,c,source,back=True,front=True,media=True):
    paths=(c['back'] if back else [])+(c['front'] if front else [])
    e=comp.vector(label,x,y,w,h,paths,view=c['view'],**({'reservedMedia':{'kind':'image','subject':c['identity'],'sourceText':source}} if media else {}))
    if c['identity'] in rig.REGISTRY:rig.bind_flat(e,rig.REGISTRY[c['identity']],source)
    return e

def vessel_fit(comp,c,box):
    x,y,w,h=box;ratio=c['view'][2]/c['view'][3];wr=w*comp.w/(h*comp.h)
    if wr>ratio:
        nw=h*comp.h*ratio/comp.w;x+=(w-nw)/2;w=nw
    else:
        nh=w*comp.w/ratio/comp.h;y+=(h-nh)/2;h=nh
    return x,y,w,h

def xy(box,view,port):
    x,y,w,h=box;return x+w*port[0]/view[2],y+h*port[1]/view[3]
def rotated_port(comp,box,view,port,angle):
    x,y,w,h=box;cx=x+w/2;cy=y+h/2;px,py=xy(box,view,port)
    dx=(px-cx)*comp.w/100;dy=(py-cy)*comp.h/100;a=math.radians(angle)
    return cx+100*(dx*math.cos(a)-dy*math.sin(a))/comp.w,cy+100*(dx*math.sin(a)+dy*math.cos(a))/comp.h
def stable(comp,e,phrase):
    e.pop('typeMotion',None);meta,_,_=comp.onset(phrase);e.update(meta)
    e['motionTracks']={'opacity':comp.track([(0,1,'hold'),(comp.d,1,'hold')])}
    return e
def owned(comp,e,phrase):
    comp.world_owned.add(phrase.casefold());return e

def fill_paths(c,level,medium):
    topL,baseL,topR,baseR,top,bottom=c['cavity']
    y=bottom-(bottom-top)*level
    frac=(y-top)/(bottom-top);lx=topL+(baseL-topL)*frac;rx=topR+(baseR-topR)*frac
    mid=(lx+rx)/2;bm=(baseL+baseR)/2
    shadow=design.mix(medium,'#173842',.34);shine=design.mix(medium,'#E8F2E0',.44)
    return [p(f'M {lx} {y} Q {mid} {y+4} {rx} {y} L {baseR} {bottom} Q {bm} {bottom+3} {baseL} {bottom} Z',medium,'none',0,.86),
            p(f'M {rx} {y} L {baseR} {bottom} Q {bm} {bottom+3} {bm+5} {bottom-1} L {rx-5} {y+2} Z',shadow,'none',0,.62),
            p(f'M {lx} {y} Q {mid} {y-3} {rx} {y} Q {mid} {y+4} {lx} {y} Z',shine,'none',0,.75),
            p(f'M {lx} {y} Q {mid} {y+4} {rx} {y}','none','#D5E9E4',1.0,.8),
            p(f'M {lx+3} {y+6} L {baseL+4} {bottom-5}','none',shine,1.3,.6)]
def stage_line(comp,world,label,box):
    # neutral physical support plane; it is diagram framing, not a
    # narrated location/object. Full width matches native stage ratio.
    world.flat_plane(comp,label,*box,[p('M 0 12 H 100 V 100 H 0 Z','#253940','none',0,.9),p('M 0 12 H 100','none','#6C9194',.7,.78)],bleed_bottom=True)

def render_pour(comp,event,art,catalog,world,timing):
    a=arguments(event);src=resolve(a.get('origin'),comp,art,catalog,world);dst=resolve(a.get('container') or a.get('destination'),comp,art,catalog,world);payload=resolve(a.get('payload'),comp,art,catalog,world)
    if not src or not dst or not payload:return False
    cs=src['typed']['component'];cd=dst['typed']['component'];medium=MEDIUM.get(payload['typed']['kind'])
    if not cs or not cd or src['typed']['kind'] not in VESSELS or dst['typed']['kind'] not in VESSELS or not medium:return False
    if src['typed']['kind'] in ('basket','box','reservoir','tank') or dst['typed']['kind'] in ('basket','box'):return False
    # Fit actual vessel shapes; position the receiving mouth directly
    # beneath the rotated origin port. This is geometric composition,
    # not a canned per-noun scene. Every region remains an editable layer.
    sb=vessel_fit(comp,cs,(8,8,37 if comp.wide else 45,50 if comp.wide else 33))
    angle=72
    ox,oy=rotated_port(comp,sb,cs['view'],cs['outlet'],angle)
    db=vessel_fit(comp,cd,(44,47 if comp.wide else 44,45 if comp.wide else 48,36 if comp.wide else 34))
    dx,dy=xy(db,cd['view'],cd['mouth'])
    db=(db[0]+ox-dx,db[1],db[2],db[3]);dx,dy=xy(db,cd['view'],cd['mouth'])
    if comp.wide:
        # Centre the physical composition, including both the upright
        # and tilted source extents; avoid the old half-blank landscape.
        sx,sy,sw,sh=sb;angle_rad=math.radians(angle)
        half=(abs(math.cos(angle_rad))*sw*comp.w+abs(math.sin(angle_rad))*sh*comp.h)/(2*comp.w)
        lo=min(sx,sx+sw/2-half,db[0]);hi=max(sx+sw,sx+sw/2+half,db[0]+db[2])
        delta=(100-lo-hi)/2
        sb=(sb[0]+delta,sb[1],sb[2],sb[3]);db=(db[0]+delta,db[1],db[2],db[3]);ox,oy=rotated_port(comp,sb,cs['view'],cs['outlet'],angle);dx,dy=xy(db,cd['view'],cd['mouth'])
    if not 1<db[0] or db[0]+db[2]>99 or dy<=oy+3:return False
    fy=xy(db,cd['view'],cd.get('base_port',(50,111)))[1]
    if fy<82:stage_line(comp,world,'Context scenery · Shared vessel plane',(0,fy-1.4,100,max(4,84-fy+1.4)))
    # Flow path uses whole-stage true aspect. It is behind the two
    # vessels so entering the destination is visually coherent.
    mid=(oy+dy)/2;flow=world.flat_plane(comp,'Context scenery · Source-owned liquid stream',0,0,100,100,[p(f'M {ox:.4f} {oy:.4f} C {ox+1.7:.4f} {mid:.4f} {dx-1.3:.4f} {mid:.4f} {dx:.4f} {dy+4:.4f}','none',medium,1.4,.95),p(f'M {ox:.4f} {oy:.4f} C {ox+1.7:.4f} {mid:.4f} {dx-1.3:.4f} {mid:.4f} {dx:.4f} {dy+4:.4f}','none','#E4F1F1',.35,.72)])
    verb=event['verb']['text'];meta,va,vb=timing(comp.s,verb,'action')
    # Late SOV verbs still keep source timing: the named origin can be
    # oriented in preparation, actual liquid becomes visible at verb.
    _,prepare,_=timing(comp.s,src['phrase'],'evidence')
    finish=max(va,prepare+.18);finish=min(comp.d-.04,finish)
    flowing=max(va,finish);flow_end=min(comp.d,max(flowing+.16,vb))
    flow.update(meta);flow['motionTracks']={'opacity':comp.track([(0,0,'hold'),(flowing,0,'smooth'),(min(comp.d,flowing+.09),1,'hold'),(comp.d,1,'hold')])}
    # Receiving vessel cutaway and qualitative liquid accumulation.
    dest=full_art(comp,'Context scenery · Receiving vessel · '+dst['phrase'],*db,cd,dst['phrase'],back=True,front=True)
    stable(comp,dest,dst['phrase'])
    for j,level in enumerate((.19,.48)):
        layer=comp.vector('Context scenery · Liquid level '+str(j+1)+' · '+payload['phrase'],*db,fill_paths(cd,level,medium),view=cd['view'])
        layer.update(meta)
        begin=flowing if j==0 else min(comp.d,max(flowing+.08,flow_end))
        end=min(comp.d,begin+.12)
        layer['motionTracks']={'opacity':comp.track([(0,0,'hold'),(begin,0,'smooth'),(end,1,'hold'),(comp.d,0 if j==0 else 1,'hold')])}
    # Source vessel remains an independent editable asset. Its mouth
    # position and rotation are geometrically linked to the stream.
    origin=full_art(comp,'IR pouring vessel · '+src['phrase'],*sb,cs,src['phrase'])
    stable(comp,origin,src['phrase']);origin.update(meta)
    origin['motionTracks']['rotation']=comp.track([(0,0,'hold'),(max(0,min(prepare,finish-.01)),0,'smooth'),(finish,angle,'hold'),(comp.d,angle,'hold')])
    owned(comp,origin,src['phrase'])
    return True

def render_containment(comp,event,art,catalog,world,timing,placement=False):
    a=arguments(event)
    target=resolve(a.get('container') if placement else event.get('actor'),comp,art,catalog,world)
    payload=resolve(a.get('payload'),comp,art,catalog,world)
    if not target or not payload or target['typed']['kind'] not in VESSELS:return False
    c=target['typed']['component'];medium=MEDIUM.get(payload['typed']['kind'])
    if not medium and not payload['art']:return False
    # Vessel cross-section fills the composition. Content is separately
    # editable and stays within the explicitly named cavity.
    box=vessel_fit(comp,c,(16,25,68,55))
    fy=xy(box,c['view'],c.get('base_port',(50,111)))[1]
    if fy<82:stage_line(comp,world,'Context scenery · Container support plane',(0,fy-1.4,100,max(4,84-fy+1.4)))
    base=full_art(comp,'Context scenery · Container · '+target['phrase'],*box,c,target['phrase'])
    stable(comp,base,target['phrase'])
    if medium:
        if medium in (MEDIUM['air'],MEDIUM['electricity'],MEDIUM['energy']):return False
        f=comp.vector('IR contained medium · '+payload['phrase'],*box,fill_paths(c,.42,medium),view=c['view'])
        stable(comp,f,payload['phrase'])
        return True
    # Only an open vessel can admit a discrete object. A narrow neck
    # bottle cannot accept an arbitrarily scaled sphere or apple.
    if target['typed']['kind'] in ('bottle','jug','glass','cup','tank','reservoir','conical-flask','test-tube'):return False
    left,baseL,right,baseR,top,bottom=c['cavity'];x,y,w,h=box;vw,vh=c['view'][2:]
    region=(x+w*max(left,baseL)/vw,y+h*top/vh,w*(min(right,baseR)-max(left,baseL))/vw,h*(bottom-top)/vh)
    ax,ay,aw,ah=world.fit(comp,payload,region)
    # Real visible cavity, deliberate diagram-scale art.
    ax=region[0]+(region[2]-aw)/2;ay=region[1]+region[3]-ah
    if aw<8 or ah<4:return False
    label,view,paths=payload['art']
    if not placement:
        el=comp.vector('IR contained object · '+payload['phrase'],ax,ay,aw,ah,paths,view=view,reservedMedia={'kind':'image','subject':payload['identity'],'sourceText':payload['phrase']})
        if payload['typed'].get('rig'):rig.bind_flat(el,payload['typed']['rig'],payload['phrase'])
        stable(comp,el,payload['phrase']);owned(comp,el,payload['phrase']);return True
    starty=max(4,region[1]-ah-7)
    el=comp.vector('IR placed object · '+payload['phrase'],ax,starty,aw,ah,paths,view=view,reservedMedia={'kind':'image','subject':payload['identity'],'sourceText':payload['phrase']})
    if payload['typed'].get('rig'):rig.bind_flat(el,payload['typed']['rig'],payload['phrase'])
    stable(comp,el,payload['phrase'])
    meta,start,end=timing(comp.s,event['verb']['text'],'action');el.update(meta)
    end=min(comp.d,max(start+.2,end));el['motionTracks']['y']=comp.track([(0,starty,'hold'),(start,starty,'smooth'),(end,ay,'hold'),(comp.d,ay,'hold')]);owned(comp,el,payload['phrase'])
    return True

def render_surface(comp,event,art,catalog,world,timing,artwork_view,placement=False):
    a=arguments(event)
    target=resolve(a.get('surface') or a.get('route'),comp,art,catalog,world)
    actor=resolve(a.get('payload') or event.get('actor'),comp,art,catalog,world)
    if not target or not actor or not target['art'] or not actor['art']:return False
    surface=target['typed']['kind']
    if surface not in SURFACES:return False
    # Existing V82 physical plane supports desk/table, river/water,
    # bridge, road. Shelf gets a single authored port in the same schema.
    if target['typed'].get('rig') and target['typed'].get('component') and target['typed']['component'].get('surface'):
        view=target['art'][1];paths=target['art'][2];box=world.fit(comp,target,(3,38,94,43))
        x,y,w,h=box
        base=comp.vector('Context scenery · Authored support · '+target['phrase'],*box,paths,view=view,reservedMedia={'kind':'image','subject':target['identity'],'sourceText':target['phrase']})
        rig.bind_flat(base,target['typed']['rig'],target['phrase']);stable(comp,base,target['phrase'])
        lo,hi,yy=target['typed']['component']['surface'];ground=y+h*yy/view[3];left=x+w*lo/view[2];right=x+w*hi/view[2]
    elif surface=='shelf':
        # The shelf class's own explicit geometry; do not substitute table.
        view=target['art'][1];paths=target['art'][2];box=world.fit(comp,target,(4,40,92,37))
        x,y,w,h=box
        base=comp.vector('Context scenery · Shelf support · '+target['phrase'],*box,paths,view=view,reservedMedia={'kind':'image','subject':'shelf','sourceText':target['phrase']})
        stable(comp,base,target['phrase']);ground=y+h*.35;left=x+w*.08;right=x+w*.92
    else:
        surface='water' if surface=='river' else surface
        base,ground,left,right=world.physical_surface(comp,surface,target,artwork_view);stable(comp,base,target['phrase'])
    label,view,paths=actor['art'];authored=actor['typed'].get('rig')
    view=view if authored else artwork_view(paths,view);crop={**actor,'art':(label,view,paths)}
    if authored:
        moving=event['frame']=='traverse'
        focal=(0,0,35 if comp.wide else 47,34 if comp.wide else 27) if moving else (0,0,44 if comp.wide else 54,42 if comp.wide else 31)
    else:focal=(0,0,25 if comp.wide else 35,25 if comp.wide else 19)
    _,_,w,h=world.fit(comp,crop,focal)
    available=right-left
    motion=event['frame']=='traverse'
    if available<w+3:
        # Fit actual contact port width, not a fixed portrait/landscape
        # actor size. Preserve artwork aspect and enough travel room.
        neww=available*(.48 if motion else .78)
        if neww<5:return False
        h*=neww/w;w=neww
    port=rig.port_by(authored,'contact') if authored else None
    x=left if motion else (left+right-w)/2;y=ground-h*(port['position'][1]/view[3] if port else 1)
    if y<1 and authored:
        factor=max(.35,(ground-5)/max(1,ground-y));w*=factor;h*=factor;x=left if motion else (left+right-w)/2;y=ground-h*(port['position'][1]/view[3] if port else 1)
    if y<1:return False
    starty=max(3,y-13) if placement else y
    e=comp.vector('IR actor · '+actor['phrase'],x,starty,w,h,paths,view=view,reservedMedia={'kind':'image','subject':actor['identity'],'sourceText':actor['phrase']})
    stable(comp,e,actor['phrase']);meta,start,end=timing(comp.s,event['verb']['text'],'action');e.update(meta)
    end=min(comp.d,max(start+.28,end,comp.d-.16))
    if placement:e['motionTracks']['y']=comp.track([(0,starty,'hold'),(start,starty,'smooth'),(end,y,'hold'),(comp.d,y,'hold')])
    elif motion:
        e['motionTracks']['x']=comp.track([(0,x,'hold'),(start,x,'smooth'),(end,right-w,'hold'),(comp.d,right-w,'hold')])
        if event['lemma']=='roll' and actor['typed']['kind']=='ball':
            angle=(right-w-x)*comp.w/100/max(1,w*comp.w/200)*180/math.pi
            e['motionTracks']['rotation']=comp.track([(0,0,'hold'),(start,0,'smooth'),(end,angle,'hold'),(comp.d,angle,'hold')])
    if authored:rig.articulated(comp,e,authored,actor['phrase'])
    owned(comp,e,actor['phrase']);return True

def flow_ports(item):
    c=item['typed']['component']
    if not c:return
    if item['typed'].get('rig') and 'cavity' in c:return c['mouth'],c['outlet']
    if item['typed']['kind']=='tank':return c['mouth'],c['outlet']
    if item['typed']['kind'] in VESSELS:
        # Schematic flow connection, not a claim about exact plumbing:
        # inlet at open port, outlet at lower side of the class diagram.
        q=c['cavity'];return c['mouth'],(q[3]+2,q[5]-7)
    if 'inlet'in c and 'outlet'in c:return c['inlet'],c['outlet']

def draw_port_network(comp,nodes,payload,event,world,timing):
    ports=[flow_ports(n) for n in nodes]
    medium=MEDIUM.get(payload['typed']['kind']) if payload else None
    if not medium or any(not p for p in ports) or not all(n['art'] for n in nodes):return False
    # Every declared physical port must accept the actual medium.
    # Diagrammatics for legacy untyped endpoints unchanged.
    medium_kind=payload['typed']['kind']
    for i,n in enumerate(nodes):
        authored=n['typed'].get('rig')
        if not authored:continue
        for direction in (['out'] if i==0 else ['in'] if i==len(nodes)-1 else ['in','out']):
            p0=rig.port_by(authored,'flow-in' if direction=='in' else 'flow-out')
            if not p0:return False
            allowed=p0.get('medium')
            if allowed and allowed!=medium_kind and not (allowed=='liquid' and medium_kind in ('water','oil','milk','liquid','blood')):return False
    count=len(nodes)
    # Layout is a directed topology; component aspect and port
    # coordinates determine occupied geometry. Portrait zig-zags instead
    # of an isolated stack. Wide keeps a single left-to-right flow.
    if comp.wide:
        size=94/count
        lanes=[(3+i*size,14,size-7,55) for i in range(count)]
        label_boxes=[(3+i*size,71,size-7,10) for i in range(count)]
    elif count==2:
        lanes=[(7,6,52,31),(43,46,51,30)]
        label_boxes=[(3,37,58,7),(42,76,54,7)]
    else:
        lanes=[(5,4,52,23),(54,29,43,23),(9,54,53,22)]
        label_boxes=[(3,27,48,6),(57,52,42,6),(7,76,50,7)]
    boxes=[world.fit(comp,n,box) for n,box in zip(nodes,lanes)]
    if not comp.wide and count==3 and any(n['typed'].get('rig') for n in nodes):
        # Portrait zig-zag port labels occupy genuine separate lanes.
        # Place the middle label beyond the lower component's right edge;
        # never resolve a collision by suppressing the actual source art.
        third_right=boxes[2][0]+boxes[2][2]
        lx=max(label_boxes[1][0],third_right+2)
        if lx+20<98:label_boxes[1]=(lx,label_boxes[1][1],98-lx,label_boxes[1][3])
    actual=[]
    for n,box,(pi,po) in zip(nodes,boxes,ports):
        v=n['art'][1]
        actual.append((xy(box,v,pi),xy(box,v,po)))
    verb=event['verb']['text'];meta,start,end=timing(comp.s,verb,'action')
    prev_start=start
    for i in range(count-1):
        out=actual[i][1];inn=actual[i+1][0]
        ar=nodes[i]['typed'].get('rig');br=nodes[i+1]['typed'].get('rig')
        if ar or br:
            # Directional real ports: leave the source and approach the
            # destination from the authored outward normal. Search around
            # component rectangles, not through their visible bodies.
            na=rig.flow_normal(ar,'out') or (1,0)
            nb=rig.flow_normal(br,'in') or ((0,-1) if nodes[i+1]['typed']['kind'] in VESSELS else (-1,0))
            pts=rig.route_ports(out,inn,na,nb,boxes[i],boxes[i+1],boxes)
            if not pts:return False
        elif comp.wide:
            mid=(out[0]+inn[0])/2;pts=[out,(mid,out[1]),(mid,inn[1]),inn]
        else:
            # Orthogonal path routes through the free gap between the
            # two component regions, entering the actual inlet.
            mid=(out[1]+inn[1])/2;pts=[out,(out[0],mid),(inn[0],mid),inn]
        sx=comp.w/comp.h
        # Source-owned native conduit and separate medium tracer. Stroke
        # thickness is diagrammatic, not a physical specification.
        d='M '+' L '.join(f'{x:.4f} {y:.4f}' for x,y in pts)
        # Electricity/blood are representational source pathways, not
        # an engineering wiring plan or exact anatomical vessel map.
        # Open environment transport must never invent a physical pipe.
        diagram=bool((ar or br) and (medium_kind in ('electricity','blood','energy') or any(x and x['id'] in ('cloud','plant') for x in (ar,br))))
        paths=[p(d,'none','#243E4A',1.55,.85),p(d,'none',medium,.76,.95)] if diagram else [p(d,'none','#314B57',2.5,1),p(d,'none',medium,1.3,.92)]
        path=world.flat_plane(comp,('Context scenery · Source pathway ' if diagram else 'Context scenery · Typed conduit ')+str(i+1),0,0,100,100,paths)
        # Trace travels along actual polyline, never diagonally shortcuts
        # elbows. Timing partitions the true sourced event across hops.
        endt=min(comp.d,max(prev_start+.15,start+(comp.d-start)*(i+1)/(count-1)))
        lens=[math.hypot((b[0]-a[0])*comp.w,(b[1]-a[1])*comp.h) for a,b in zip(pts,pts[1:])]
        total=sum(lens);times=[prev_start];cursor=prev_start
        for ln in lens:
            cursor+=max(0,endt-prev_start)*ln/max(1e-6,total);times.append(cursor)
        rw=1.8 if comp.wide else 2.3;rh=rw*comp.w/comp.h
        dot=comp.vector('Context scenery · Medium tracer '+str(i+1),out[0]-rw/2,out[1]-rh/2,rw,rh,[p('M 50 0 A 50 50 0 1 1 50 100 A 50 50 0 1 1 50 0 Z','#F0E8BC')])
        dot.update(meta)
        dot['motionTracks']={'opacity':comp.track([(0,0,'hold'),(prev_start,1,'hold'),(endt,1,'smooth'),(min(comp.d,endt+.08),0,'hold')]),'x':comp.track([(0,pts[0][0]-rw/2,'hold')]+[(t,z[0]-rw/2,'linear' if j<len(pts)-1 else 'hold') for j,(z,t) in enumerate(zip(pts,times))]+[(comp.d,pts[-1][0]-rw/2,'hold')]),'y':comp.track([(0,pts[0][1]-rh/2,'hold')]+[(t,z[1]-rh/2,'linear' if j<len(pts)-1 else 'hold') for j,(z,t) in enumerate(zip(pts,times))]+[(comp.d,pts[-1][1]-rh/2,'hold')])}
        prev_start=endt
    for i,(n,box,lbox) in enumerate(zip(nodes,boxes,label_boxes)):
        c=n['typed']['component'];name,view,paths=n['art']
        if n['typed']['kind'] in VESSELS:
            # Diagrammatic fluid contents, no numerical labels or
            # exact capacity claim. Known moving medium only.
            paths=c['back']+fill_paths(c,.55 if i==0 else .28,medium)+c['front']
        e=comp.vector('Typed flow component · '+n['phrase'],*box,paths,view=view,reservedMedia={'kind':'image','subject':n['identity'],'sourceText':n['phrase']})
        if n['typed'].get('rig'):rig.bind_flat(e,n['typed']['rig'],n['phrase'])
        stable(comp,e,n['phrase']);comp.director_static.add(n['phrase'].casefold())
        label=comp.text('Named flow port · '+n['phrase'],n['phrase'],*lbox,52,False,anchor=n['phrase'],maxlines=2)
        if label:label['textAlign']='center';stable(comp,label,n['phrase'])
    return True

def render_transport(comp,event,art,catalog,world,timing):
    a=arguments(event);origin=a.get('origin') or event.get('actor');dest=a.get('destination') or a.get('container')
    if not origin or not dest:return False
    nodes=[resolve(origin,comp,art,catalog,world)]
    for via in [x for x in event['arguments'] if x['role']=='via']:nodes.append(resolve(via,comp,art,catalog,world))
    nodes.append(resolve(dest,comp,art,catalog,world))
    if any(not n for n in nodes) or len(nodes)>3:return False
    if len({n['identity'] for n in nodes})!=len(nodes):return False
    payload=resolve(a.get('payload'),comp,art,catalog,world) or resolve(event.get('actor'),comp,art,catalog,world)
    if not any(n['art'] for n in nodes) and not (payload and payload['typed']['kind'] in MEDIUM):return False
    # Try actual typed port composition before the generic world route.
    # Atomic rollback if geometry cannot safely fit.
    checkpoint=list(comp.layers)
    try:
        if draw_port_network(comp,nodes,payload,event,world,timing):
            comp.verify_media_layout()
            return True
    except (ValueError,TypeError,KeyError,AttributeError):pass
    comp.layers=checkpoint
    verb=event['verb']['text']
    links=[{'from':x['phrase'],'to':y['phrase'],'sourceText':verb,'action':verb} for x,y in zip(nodes,nodes[1:])]
    # For explicit via, subsequent hop begins with actual via marker;
    # no invented direction or relation beyond the typed port sequence.
    for j,node in enumerate(event['arguments']):
        if node['role']=='via' and node.get('marker') and len(links)>1:links[1]['sourceText']=node['marker']['text'];break
    actor=resolve(event.get('actor'),comp,art,catalog,world)
    return world.render_transfer(comp,{'nodes':nodes,'links':links,'payload':payload,'carrier':actor if world.mobile(actor) else None},timing)

def render(comp,ir,art,catalog,world,timing,artwork_view):
    if ir.get('status')!='compiled' or len(ir['events'])!=1:return False
    ev=ir['events'][0];kind=ev['frame'];old=list(comp.layers);layout=comp.layout
    comp.world_owned=set();comp.director_static=set(getattr(comp,'director_static',set()));comp.director_actions=dict(getattr(comp,'director_actions',{}))
    try:
        comp.layout='semantic_'+kind
        if kind=='pour':ok=render_pour(comp,ev,art,catalog,world,timing)
        elif kind=='containment':ok=render_containment(comp,ev,art,catalog,world,timing)
        elif kind=='placement':
            ok=render_containment(comp,ev,art,catalog,world,timing,True) if arguments(ev).get('container') else render_surface(comp,ev,art,catalog,world,timing,artwork_view,True)
        elif kind in ('traverse','contact'):ok=render_surface(comp,ev,art,catalog,world,timing,artwork_view)
        elif kind=='transport':ok=render_transport(comp,ev,art,catalog,world,timing)
        else:ok=False
        if not ok:raise ValueError('typed component contract not satisfied')
        comp.verify_media_layout()
        return True
    except (ValueError,KeyError,TypeError,AttributeError,ZeroDivisionError):
        comp.layers=old;comp.layout=layout;comp.world_owned=set()
        return False
