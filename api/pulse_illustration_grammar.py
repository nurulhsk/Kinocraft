"""Parameterized editable illustration/rig grammar — bounded vertical slice.

Consumes existing source-owned event IR. Two actor profiles share geometry
primitives, material recipes, contact constraints and part articulation;
no per-narration image/templates. A typed road shot plan drives common
stage geometry and timing. This is not an open-domain artist or physics
simulation. New illustration families require explicit grammar modules.
"""
from dataclasses import dataclass,field
from math import cos,sin,pi,hypot,isfinite
import re
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
_s=spec_from_file_location('pulse_visual_design',Path(__file__).with_name('pulse_visual_design.py'))
vd=module_from_spec(_s);_s.loader.exec_module(vd)
P=vd.path
def fmt(v):return f'{v:.3f}'.rstrip('0').rstrip('.')
def pts_path(points,close=True):return 'M '+' L '.join(f'{fmt(x)} {fmt(y)}' for x,y in points)+(' Z' if close else '')
def ellipse(cx,cy,rx,ry):
    return f'M {fmt(cx-rx)} {fmt(cy)} A {fmt(rx)} {fmt(ry)} 0 1 1 {fmt(cx+rx)} {fmt(cy)} A {fmt(rx)} {fmt(ry)} 0 1 1 {fmt(cx-rx)} {fmt(cy)} Z'
def ring(cx,cy,outer,inner):
    return ellipse(cx,cy,outer,outer)+f' M {fmt(cx-inner)} {fmt(cy)} A {fmt(inner)} {fmt(inner)} 0 1 0 {fmt(cx+inner)} {fmt(cy)} A {fmt(inner)} {fmt(inner)} 0 1 0 {fmt(cx-inner)} {fmt(cy)} Z'
def mix(a,b,t):return vd.mix(a,b,t)
def mat(base,kind):
    dark='#233E41' if kind in ('steel','paint','glass') else '#564438'
    light='#E7E9D4' if kind in ('steel','paint','glass') else '#E8C998'
    return dict(base=base,shade=mix(base,dark,.32),dark=mix(base,dark,.68),light=mix(base,light,.38),edge=mix(base,light,.69))
@dataclass
class Part:
    id:str;role:str;paths:list;z:int=0
    bounds:tuple|None=None;pivot:tuple|None=None;action:str|None=None
    material:str='generic';joins:dict=field(default_factory=dict)
@dataclass
class Rig:
    family:str;profile:dict;view:tuple;parts:list;ports:dict
    def validate(self):
        w,h=self.view[2:];ids=set()
        assert self.view[:2]==(0,0) and w>0 and h>0 and self.parts
        for p in self.parts:
            assert p.id not in ids and p.paths;ids.add(p.id)
            assert len(p.paths)<=64
            if p.bounds:
                x,y,pw,ph=p.bounds;assert 0<=x and 0<=y and x+pw<=w+.001 and y+ph<=h+.001
                if p.action=='roll':assert p.pivot and abs(pw-ph)<.001 and p.pivot==(x+pw/2,y+ph/2)
            for d,f,s,sw,o in p.paths:assert d.startswith('M') and 0<=o<=1 and sw>=0
        for name,(x,y) in self.ports.items():assert 0<=x<=w and 0<=y<=h
        return self
# Shared procedural part grammars. Not complete SVG per asset: geometry
# generated from anchor positions, topology and material parameters.
def tube(a,b,width,palette):
    # Native tube body, highlight, dark shaded edge. All joins are shared
    # anchors, no disconnected endpoint/fixed pixel-paste.
    ax,ay=a;bx,by=b;L=hypot(bx-ax,by-ay)
    if L<.01:return []
    nx=-(by-ay)/L;ny=(bx-ax)/L;r=width/2
    q=lambda x,y,off:(x+nx*off,y+ny*off)
    return [P(pts_path([q(ax,ay,-r),q(bx,by,-r),q(bx,by,r),q(ax,ay,r)]),palette['base'],palette['dark'],.75),
            P(pts_path([q(ax,ay,-r),q(bx,by,-r),q(bx,by,-r*.38),q(ax,ay,-r*.38)]),palette['light'],'none',0,.9),
            P(pts_path([q(ax,ay,r*.53),q(bx,by,r*.53),q(bx,by,r),q(ax,ay,r)]),palette['shade'],'none',0,.9)]
def wheel(id,center,r,z,style='spoked',tire='#36484A'):
    x,y=center;rub=mat(tire,'steel');steel=mat('#91A6A3','steel');out=[]
    if style=='spoked':
        # Every tire/rim layer is annular; otherwise a solid tire disk
        # below the rim's aperture incorrectly hides the real landscape.
        out.extend([P(ring(x,y,r,r*.72),rub['dark'],'#202F32',1.2),P(ring(x,y,r*.89,r*.76),rub['base'],rub['light'],.9),
                    P(ring(x,y,r*.75,r*.63),steel['base'],steel['dark'],.75)])
        for i in range(12):
            a=i*pi/6;u=(x+cos(a)*r*.66,y+sin(a)*r*.66)
            out.append(P(pts_path([(x,y),u],False),'none',steel['dark'] if i%3 else steel['light'],.95,.9))
    else:
        out.extend([P(ellipse(x,y,r,r),rub['dark'],'#202F32',1.2),P(ellipse(x,y,r*.87,r*.87),rub['base'],rub['light'],1),P(ellipse(x,y,r*.74,r*.74),steel['shade'],steel['dark'],1.4)])
        out.extend([P(ellipse(x,y,r*.60,r*.60),steel['base'],steel['dark'],1),P(ellipse(x,y,r*.31,r*.31),steel['shade'],steel['light'],1)])
        for i in range(5):
            a=i*2*pi/5;xx=x+cos(a)*r*.43;yy=y+sin(a)*r*.43
            out.append(P(ellipse(xx,yy,r*.055,r*.055),steel['dark'],'none',0,1))
    out.extend([P(ellipse(x,y,r*.18,r*.18),steel['shade'],steel['dark'],.8),P(ellipse(x,y,r*.08,r*.08),steel['edge'],steel['dark'],.6),
      P(f'M {fmt(x-r*.72)} {fmt(y-r*.42)} Q {fmt(x-r*.34)} {fmt(y-r*.91)} {fmt(x+r*.3)} {fmt(y-r*.86)}','none','#A9B6AE',1.6,.88)])
    # Wheel part local bounding square and pivot encode rolling relation.
    b=(x-r-1,y-r-1,2*r+2,2*r+2)
    return Part(id,'wheel',out,z,b,(x,y),'roll','rubber and alloy',{'axle':center})
def beam(id,segments,width,color,z,role='structure',material='steel'):
    p=mat(color,material);paths=[]
    for a,b in segments:paths+=tube(a,b,width,p)
    return Part(id,role,paths,z,material=material,joins={str(i):seg for i,seg in enumerate(segments)})
def shell(id,corners,color,z,material='steel'):
    # Broad convex/quad payload shell from parameterized cross-section.
    p=mat(color,material);a,b,c,d=corners
    lerp=lambda q,r,t:(q[0]+(r[0]-q[0])*t,q[1]+(r[1]-q[1])*t)
    top=[a,b,lerp(b,c,.25),lerp(a,d,.25)]
    shadow=[lerp(a,d,.73),lerp(b,c,.73),c,d]
    paths=[P(pts_path(corners),p['base'],p['dark'],1.1),
           P(pts_path(top),p['light'],'none',0,.7),P(pts_path(shadow),p['shade'],'none',0,.86),
           P(pts_path([a,b],False),'none',p['edge'],2.1,1)]
    return Part(id,'payload shell',paths,z,material=material,joins={'rim-left':a,'rim-right':b})
def tokens(phrase):return re.findall(r'[^\W_]+',phrase.casefold(),re.UNICODE)
COLORS={'red':'#B45C50','blue':'#5383A4','green':'#698B70','yellow':'#B79A4D','black':'#435255','white':'#C9D1C2','orange':'#C77F49'}
def profile(actor,frame):
    # Source nouns already bounded by typed syntax; role/size/color are
    # literal existing modifiers, not new language recognizer.
    head=actor.get('head',{}).get('text','').casefold();words=tokens(actor['span']['text'])
    if head not in ('bicycle','wheelbarrow'):return None
    allowed={'a','an','the','this','that','small','large','big','red','blue','green','yellow','black','white','orange','wooden','metal','steel',head}
    if any(w not in allowed for w in words):return None
    # Only meaningful physical materials: bicycle default alloy frame;
    # wheelbarrow either metal tray or wood. Unsupported material abstains.
    if head=='bicycle' and 'wooden' in words:return None
    shade=next((COLORS[w] for w in words if w in COLORS), '#B15B4E' if head=='bicycle' else '#6E9490')
    return {'family':head,'paint':shade,'material':'wood' if 'wooden' in words else 'steel',
            'size':'small' if 'small' in words else 'large' if ('large' in words or 'big' in words) else 'ordinary',
            'state':'moving' if frame=='traverse' else 'resting','sourceModifiers':[w for w in words if w not in ('a','an','the','this','that',head)]}
def bicycle(p):
    # Anchor grammar for two-wheel frame. Wheelbase, contact height,
    # seat/crank/head joins computed from proportions. No fixed object SVG.
    W,H=180,120;R=26.0;ground=115.0;rear=(38.,ground-R);front=(142.,ground-R)
    crank=(89.,91.);seat=(79.,42.);head=(124.,43.);bar=(129.,26.)
    m=mat(p['paint'],'paint')
    parts=[wheel('rear-wheel',rear,R,1),wheel('front-wheel',front,R,2)]
    # Chain and gears behind chassis; rolling does not imply pedalling.
    steel=mat('#819B9B','steel')
    parts.append(Part('transmission','fixed chain and crank',[
      P(pts_path([(rear[0],rear[1]-6),(crank[0],crank[1]-8),(crank[0],crank[1]+8),(rear[0],rear[1]+6)]),'none','#526267',1.7,.9),
      P(ellipse(crank[0],crank[1],10,10),steel['base'],steel['dark'],1.4),
      P(ellipse(crank[0],crank[1],7,7),steel['shade'],steel['light'],1),
      P(pts_path([crank,(crank[0]+11,crank[1]+6)],False),'none','#364E53',2.8,1),
      P(pts_path([(crank[0]+7,crank[1]+7),(crank[0]+16,crank[1]+7)],False),'none','#B0C0B7',3,1)],3,material='metal',joins={'rear':rear,'crank':crank}))
    parts.append(beam('frame',[(rear,seat),(rear,crank),(crank,seat),(seat,head),(head,crank)],5.2,p['paint'],4,'triangle frame','steel'))
    parts.append(beam('fork',[(head,front),(head,bar)],5.3,p['paint'],5,'front fork','steel'))
    # Independently editable saddle and handlebar. Use computed anchors.
    back=(seat[0]-12,seat[1]-7);parts.append(Part('saddle','saddle and seatpost',tube(seat,(seat[0]-2,seat[1]-9),3,steel)+[
     P(f'M {fmt(back[0])} {fmt(back[1]-3)} Q {fmt(seat[0]-2)} {fmt(seat[1]-12)} {fmt(seat[0]+10)} {fmt(seat[1]-7)} L {fmt(seat[0]+7)} {fmt(seat[1]-3)} H {fmt(back[0])} Z','#384C4E','#26363A',1),
     P(f'M {fmt(back[0]+2)} {fmt(back[1]-3)} Q {fmt(seat[0]-2)} {fmt(seat[1]-8)} {fmt(seat[0]+7)} {fmt(seat[1]-6)}','none','#9BAAA1',1)],6,material='rubber and alloy',joins={'seat':seat}))
    parts.append(Part('controls','handlebar',tube(bar,(bar[0]+12,bar[1]-5),3,steel)+[
      P(pts_path([(bar[0]+7,bar[1]-3),(bar[0]+17,bar[1]-3)],False),'none','#2D4145',4,1),
      P(f'M {fmt(bar[0]+6)} {fmt(bar[1])} Q {fmt(head[0]+9)} {fmt(head[1]+9)} {fmt(head[0])} {fmt(head[1]+15)}','none','#5A6B6B',1.1,.85)],6,material='metal',joins={'bar':bar}))
    return Rig('bicycle',p,(0,0,W,H),parts,{'rear-contact':(rear[0],ground),'front-contact':(front[0],ground),'ground':((rear[0]+front[0])/2,ground)}).validate()
def wheelbarrow(p):
    # One wheel, load tray and support stand; shared wheel/beam/shell
    # primitives. Body pose rotates about actual fixed axle when moving,
    # lifting stand; empty tray because source names no cargo.
    W,H=188,120;ground=115.;R=22.;ax=(47.,ground-R)
    angle=-10*pi/180 if p['state']=='moving' else 0
    def rot(q):
        x,y=q[0]-ax[0],q[1]-ax[1];return ax[0]+x*cos(angle)-y*sin(angle),ax[1]+x*sin(angle)+y*cos(angle)
    beam_a=(37,76);beam_b=(140,72);brace=(88,77);foot=(105,115);handle_end=(177,57)
    parts=[wheel('load-wheel',ax,R,3,'disc')]
    color='#897457' if p['material']=='wood' else p['paint']
    parts.append(beam('underframe',[(rot(beam_a),rot(beam_b)),(rot(beam_b),rot(handle_end)),(rot(brace),rot(foot)),(rot(foot),rot((122,112)))],5,'#617E79',1,'chassis and stand','steel'))
    parts.append(beam('axle-join',[(ax,rot(beam_a)),(ax,rot((67,72)))],4,'#708583',2,'axle support','steel'))
    # Front rim and cross-section derive from four anchors. Body shell
    # obscures axle/frame where it actually overlaps in local geometry.
    a,b,c,d=[rot(q) for q in [(15,36),(135,37),(115,70),(44,72)]]
    parts.append(shell('tray',(a,b,c,d),color,4,p['material']))
    rim=[rot(q) for q in [(12,34),(40,20),(116,20),(143,35),(116,44),(41,44)]]
    mp=mat(color,p['material'])
    parts.append(Part('tray-rim','open tray rim',[
      P(pts_path(rim),mp['shade'],mp['dark'],1.2),
      P(pts_path([rot(q) for q in [(23,34),(43,24),(113,24),(132,34),(110,40),(45,40)]]),mp['dark'],'none',0,1),
      P(pts_path([rot(q) for q in [(15,35),(41,43),(116,43),(141,35)]],False),'none',mp['edge'],2.2,1)],5,material=p['material'],joins={'lip-front':rim[0],'lip-rear':rim[3]}))
    # Body/handle style is generated from selected material. Wood grain
    # only when explicitly source-owned; no fake cargo.
    if p['material']=='wood':
      lines=[P(pts_path([rot((40+i*18,47)),rot((52+i*15,65))],False),'none',mp['dark'],.85,.7) for i in range(4)]
      parts.append(Part('grain','wood tray grain',lines,6,material='wood'))
    pmat=mat('#AD8D64','wood')
    parts.append(Part('handle-grip','handle grip',tube(rot((163,62)),rot(handle_end),7,pmat),6,material='wood handle'))
    ports={'wheel-contact':(ax[0],ground),'ground':(ax[0],ground),'grip':rot(handle_end),'tray':rot((76,39))}
    if p['state']=='resting':ports['stand-contact']=foot
    return Rig('wheelbarrow',p,(0,0,W,H),parts,ports).validate()
PROFILES={'bicycle':bicycle,'wheelbarrow':wheelbarrow}
def exact(text,s):
    try:return text.encode('utf-16-le')[s['start']*2:s['end']*2].decode('utf-16-le')==s['text']
    except (KeyError,TypeError,UnicodeError):return False
def plan(comp,ir):
    if ir.get('status')!='compiled' or len(ir['events'])!=1:return None
    ev=ir['events'][0];a=ev.get('actor');frame=ev['frame']
    if frame not in ('traverse','contact') or not a:return None
    # Do not pretend to draw a named human operator. This vertical slice
    # supports self-moving/resting source actors only.
    if any(v['role']=='payload' for v in ev['arguments']):return None
    route=next((v for v in ev['arguments'] if v['role'] in ('route','surface')),None)
    if not route or route['head']['text'].casefold()!='road':return None
    if not all(exact(comp.s['caption'],v) for v in (a['span'],ev['verb'],route['span'])):return None
    p=profile(a,frame)
    if not p:return None
    words=tokens(route['span']['text'])
    if any(w not in ('a','an','the','this','that','paved','gravel','road') for w in words):return None
    surface='gravel' if 'gravel' in words else 'paved' if 'paved' in words else 'neutral'
    return {'family':p['family'],'profile':p,'actor':a['span'],'route':route['span'],'verb':ev['verb'],'frame':frame,'surface':surface}
def native(comp,tag,box,paths):
    return vd.flat_layer(comp,'Editorial grammar · '+tag,box,paths)
def background(comp,plan,ground):
    # Compositional environment from explicit route role + authored stage
    # geometry: common side-on roadway. No arbitrary trees/buildings.
    surface=plan['surface'];road='#777A70' if surface=='gravel' else '#556566' if surface=='paved' else '#797B73'
    sky='#E7E1CC';earth='#B8B99C';earth2='#879686'
    comp.bg=sky
    # Full-frame native stage drawing. Horizon and depth plane integrated
    # with actual actor ground; foreground road never sits as clipped box.
    y=ground-10
    paths=[P('M 0 0 H 100 V 100 H 0 Z',sky),
      P('M 0 0 H 100 V 36 C 65 27 38 38 0 31 Z','#F2E9D4','none',0,.9),
      P(f'M 0 {y-14:.2f} Q 20 {y-19:.2f} 47 {y-12:.2f} T 100 {y-17:.2f} V {y+4:.2f} H 0 Z',earth),
      P(f'M 0 {y-7:.2f} Q 32 {y-13:.2f} 64 {y-6:.2f} T 100 {y-9:.2f} V {y+5:.2f} H 0 Z',earth2),
      P(f'M 0 {y:.2f} Q 45 {y-1:.2f} 100 {y:.2f} V 100 H 0 Z',road),
      P(f'M 0 {y:.2f} Q 50 {y-1:.2f} 100 {y:.2f} V {y+4:.2f} Q 45 {y+3:.2f} 0 {y+5:.2f} Z',mix(road,'#DFD9BF',.28)),
      P(f'M 0 {ground+11:.2f} Q 47 {ground+8:.2f} 100 {ground+10:.2f} V 100 H 0 Z',mix(road,'#B8AA86',.24)),
      P(f'M 0 {ground+14:.2f} Q 48 {ground+10:.2f} 100 {ground+14:.2f} V 100 H 0 Z','#9B947B','none',0,.64)]
    if surface=='gravel':
      # Aggregate texture generated procedurally at stage-relative scale,
      # not an icon; scatter does not convey measured count/size.
      for i in range(40):
       x=(i*37)%99;y1=y+4+(i*13)%int(max(8,ground+10-y));rr=.35+(i%4)*.14
       paths.append(P(f'M {fmt(x-rr)} {fmt(y1)} L {fmt(x+rr*.5)} {fmt(y1-rr*.4)} {fmt(x+rr)} {fmt(y1)} {fmt(x)} {fmt(y1+rr*.5)} Z','#B3B09C' if i%3 else '#596A63','none',0,.72))
    elif surface=='paved':
      for i in range(12):
       xx=(i*19)%90;yy=ground+3+(i%4)*2
       paths.append(P(f'M {xx} {yy} H {xx+4+i%5}','none','#A1ADA1',.25,.45))
    b=native(comp,'road stage',(0,0,100,100),paths);b['grammarPart']={'id':'environment','role':'source route environment','source':plan['route']}
    return b
def shadow(comp,box,tracks,id):
    x,y,w,h=box
    # Cubic ellipses support physical rectangular flat-plane transform.
    e=native(comp,'contact shadow '+id,box,[
     P('M 50 2 C 77 2 99 19 99 50 C 99 81 77 98 50 98 C 23 98 1 81 1 50 C 1 19 23 2 50 2 Z','#273B38','none',0,.16),
     P('M 50 19 C 72 19 87 32 87 50 C 87 68 72 81 50 81 C 28 81 13 68 13 50 C 13 32 28 19 50 19 Z','#233B37','none',0,.27),
     P('M 50 33 C 64 33 72 42 72 50 C 72 58 64 67 50 67 C 36 67 28 58 28 50 C 28 42 36 33 50 33 Z','#233A36','none',0,.45)])
    if tracks:e['motionTracks']={'x':tracks}
    e['grammarPart']={'id':'shadow-'+id,'role':'contact shadow'}
    return e
def emit(comp,plan,timing):
    old=list(comp.layers);layout=comp.layout
    try:
      rig=PROFILES[plan['family']](plan['profile']);vw,vh=rig.view[2:]
      # Actor hierarchy from role, aspect and source size. Motion shot
      # reserves genuine on-screen travel; resting focal larger.
      moving=plan['frame']=='traverse';size=plan['profile']['size'];factor={'small':.82,'ordinary':1.,'large':1.13}[size]
      maxw=(38 if comp.wide else 60) if moving else (51 if comp.wide else 76)
      maxh=(48 if comp.wide else 36) if moving else (54 if comp.wide else 43)
      # Reserve fit for the largest qualitative variant first; then
      # apply source size so constrained square/portrait views cannot
      # collapse ordinary and large into the same geometry.
      basew=min(maxw,maxh*comp.h/comp.w*vw/vh/1.13,86/1.13)
      w=basew*factor;h=w*comp.w/comp.h*vh/vw
      ground=74 if comp.wide else 65
      contact=rig.ports['ground'];y=ground-h*contact[1]/vh
      if y<3:return None
      # Body archetype determines forward direction without assuming
      # the speaker narrated left/right: bicycle fork faces right;
      # wheelbarrow's leading wheel faces left and handles trail.
      forward=1 if rig.family=='bicycle' else -1
      startx=(6 if forward>0 else 94-w) if moving else (100-w)/2
      endx=(94-w if forward>0 else 6) if moving else startx
      if moving and abs(endx-startx)<3:return None
      meta,a,b=timing(comp.s,plan['verb']['text'],'action')
      if not meta:return None
      finish=min(comp.d,max(a+.28,b,comp.d-.16))
      motion=comp.track([(0,startx,'hold'),(a,startx,'smooth'),(finish,endx,'hold'),(comp.d,endx,'hold')]) if moving else None
      background(comp,plan,ground)
      # Grounded contact shadows under actual wheel ports. Translation
      # shares source action; no arbitrary independent motion.
      for name,(px,py) in rig.ports.items():
       if not name.endswith('-contact'):continue
       sw=w*(.19 if 'wheel' in name or 'rear' in name or 'front' in name else .07);sh=max(.8,min(3,sw*comp.w/comp.h*.18))
       ox=w*px/vw-sw/2
       tr=[dict(k,value=round(k['value']+ox,6)) for k in motion] if motion else None
       shadow(comp,(startx+ox,ground-sh*.45,sw,sh),tr,name)
      instance=comp.s['id']+'-grammar-rig';serialized=[]
      # Occlusion is declared in role-based z order, not all parts of
      # the object flattened or independent randomly overlapping icons.
      for i,part in enumerate(sorted(rig.parts,key=lambda p:p.z)):
       px,py,pw,ph=part.bounds or rig.view
       ox=w*px/vw;oy=h*py/vh;ew=w*pw/vw;eh=h*ph/vh
       e=comp.vector('IR grammar part · '+part.id,startx+ox,y+oy,ew,eh,part.paths,view=(px,py,pw,ph))
       e['grammarPart']={'id':part.id,'family':rig.family,'role':part.role,'material':part.material,'joins':part.joins,'z':part.z,'pivot':part.pivot,'source':plan['actor']}
       e['nativeRig']={'schemaVersion':1,'assetId':'grammar-'+rig.family,'instanceId':instance,'sourceText':plan['actor']['text'],'partId':part.id,'role':part.role}
       if part.id in ('frame','underframe'):
        e['reservedMedia']={'kind':'image','subject':rig.family,'sourceText':plan['actor']['text']}
        e['nativeRig'].update(viewBox=list(rig.view),ports=[dict(id=k,kind='contact' if 'contact' in k or k=='ground' else 'attachment',position=list(v)) for k,v in rig.ports.items()],affordances=['translate','roll','rest'],parts=[dict(id=x.id,role=x.role,bounds=x.bounds,pivot=x.pivot,material=x.material,action=x.action) for x in rig.parts])
       stable=comp.track([(0,1,'hold'),(comp.d,1,'hold')]);e.update(meta);e['motionTracks']={'opacity':stable}
       if motion:e['motionTracks']['x']=[dict(k,value=round(k['value']+ox,6)) for k in motion]
       # Exact rolling kinematics from actual root translation and local
       # wheel radius. Only wheels rotate; freewheel pedal stays fixed.
       if moving and part.action=='roll':
        radius=(pw/2-1)*w/vw*comp.w/100
        e['motionTracks']['rotation']=[dict(k,value=round((k['value']-startx)*comp.w/100/radius*180/pi,5)) for k in motion]
       serialized.append({'id':part.id,'role':part.role,'z':part.z,'bounds':[px,py,pw,ph],'pivot':part.pivot,'action':part.action,'material':part.material,'joins':part.joins,'stageBox':[e['x'],e['y'],e['width'],e['height']]})
      comp.world_owned=set(getattr(comp,'world_owned',set()));comp.world_owned.add(plan['actor']['text'].casefold())
      comp.layout='grammar_surface'
      # No duplicate actor or road title; actual caption is independent.
      return {'version':1,'shot':plan,'geometry':{'viewBox':rig.view,'rootBox':[startx,y,w,h],'groundY':ground,'ports':rig.ports,'parts':serialized},'timing':meta['semanticVisualTiming'],'translation':{'startX':startx,'endX':endx,'startSec':a,'endSec':finish,'facing':forward},'artDirection':{'stage':'road section','surface':plan['surface'],'palette':'sage, stone, earth','focal':'generated native rig'}}
    except (AssertionError,ValueError,KeyError,TypeError,ZeroDivisionError,AttributeError):
      comp.layers=old;comp.layout=layout;return None
