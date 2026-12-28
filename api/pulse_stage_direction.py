"""Geometry-grounded art direction for physical source-owned stages.

This module is downstream of event compilation. Stage surfaces, lighting,
material style and subordinate visual detail depend on existing typed physical
geometry. No new noun inference or new event. Every added element is an
editable native path. Other modes never import this module.
"""
import math,re
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
_spec=spec_from_file_location("pulse_visual_design",Path(__file__).with_name("pulse_visual_design.py"))
design=module_from_spec(_spec);_spec.loader.exec_module(design)
P=design.path
def ins(comp,e,index):return design.insert(comp,index,e)
def flat(comp,tag,box,paths):return design.flat_layer(comp,'Editorial stage · '+tag,box,paths)
def layer(comp,id):return next((e for e in comp.layers if e.get('mechanismPart',{}).get('id')==id),None)
def bounds(e):return (e['x'],e['y'],e['width'],e['height'])
def qrect(x,y,w,h):return (max(0,x),max(0,y),max(0,min(w,100-x)),max(0,min(h,100-y)))
def rgb(c):return design.rgb(c)
def darken(c,k):
    if not rgb(c):return c
    return design.mix(c,'#243A3C',k)
def move_behind(comp,e,anchor=None):
    return ins(comp,e,comp.layers.index(anchor) if anchor in comp.layers else 0)
def material_paths(e,transform):
    d=e.get('vectorForge')
    if not d:return
    d['paths']=[transform(dict(p),i) for i,p in enumerate(d['paths'])]
def native_shadow(comp,box,color='#273F40',strength=.35,anchor=None):
    # Projected contact shadow respects the actual support position, with
    # nested editable ellipse layers rather than a raster blur.
    x,y,w,h=box
    if min(w,h)<=0 or x<0 or y<0 or x+w>100 or y+h>100:return None
    e=flat(comp,'material contact shadow',box,[
      P('M 50 2 C 77 2 99 19 99 50 C 99 81 77 98 50 98 C 23 98 1 81 1 50 C 1 19 23 2 50 2 Z',color,'none',0,strength*.21),
      P('M 50 13 C 75 13 90 27 90 50 C 90 73 75 87 50 87 C 25 87 10 73 10 50 C 10 27 25 13 50 13 Z',color,'none',0,strength*.36),
      P('M 50 29 C 72 29 82 38 82 50 C 82 62 72 71 50 71 C 28 71 18 62 18 50 C 18 38 28 29 50 29 Z',color,'none',0,strength*.54)])
    move_behind(comp,e,anchor);return e
def set_bg(comp,color,paths):
    comp.bg=color
    comp.layers=[e for e in comp.layers if not e['label'].startswith(('Background pattern','Editorial stage · coherent area lighting'))]
    b=flat(comp,'source material environment',(0,0,100,100),paths);ins(comp,b,0)
def quiet_label(e,hide=False,color=None):
    if not e:return
    if color:e['color']=color
    if hide:
        # Keep the editable text layer for reuse, but visually prioritize
        # obvious objects; actual spoken caption remains independent.
        e['opacity']=0;e.pop('typeMotion',None)
        e['motionTracks']={'opacity':[{'at':0,'value':0,'easing':'hold'},{'at':1,'value':0,'easing':'hold'}]}
    else:
        e['fontSize']=max(18,int(e['fontSize']*.83));e['fontWeight']=600
def magnetic(comp,mech):
    bed=layer(comp,'bed');magnet=layer(comp,'magnet')
    if not bed or not magnet:return None
    bx,by,bw,bh=bounds(bed);mx,my,mw,mh=bounds(magnet)
    # Warm mineral matte stage, local broad light aligned with magnet.
    # Neutral unbranded surface, no fabricated location/device.
    set_bg(comp,'#D8D0B9',[
      P('M 0 0 H 100 V 100 H 0 Z','#D8D0B9'),
      P('M 0 0 H 100 V 74 Q 69 58 37 67 T 0 66 Z','#E9E1CC','none',0,.86),
      P('M 0 0 H 75 Q 62 28 39 43 T 0 48 Z','#F4ECD7','none',0,.45),
      P('M 0 80 Q 34 72 66 78 T 100 75 V 100 H 0 Z','#B4AA94','none',0,.62),
      P('M 0 91 Q 38 84 100 87 V 100 H 0 Z','#9E9987','none',0,.19)
    ])
    # Ground is a physical depth plane for source material, not a new
    # object; its visual footprint is aligned with the bed's lower edge.
    fy=by+bh*.87
    e=flat(comp,'mineral stage plane',(0,fy-2,100,100-fy+2),[
      P('M 0 8 H 100 V 100 H 0 Z','#B4A990'),
      P('M 0 2 L 100 5 V 25 Q 60 15 0 30 Z','#D0C2A4','none',0,.58),
      P('M 0 8 H 100','none','#E3D6BA',.5,.6)])
    move_behind(comp,e,bed)
    shadow=native_shadow(comp,(bx-1,fy-2,bw+2,max(3,bh*.24)),color='#554B3D',strength=.80,anchor=bed)
    # Contact area underneath magnet on material bed is subordinate,
    # projected into the source bed's actual spatial bounds.
    ds=min(bw*.42,mw*1.03);sx=max(bx,cx(magnet)-ds/2)
    shadow2=native_shadow(comp,(sx,by+bh*.10,ds,bh*.34),color='#4F483A',strength=.42,anchor=bed)
    # Physically meaningful granule texture and darker source filings.
    # Foreground material profile is source-owned, not generic texture.
    def bed_p(p,i):
        if i==0:p['fill']='#655B45';p['stroke']='#877255'
        elif i==1:p['fill']='#B1925C'
        elif i==2:p['fill']='#473E32'
        else:
            p['fill']=design.mix(p['fill'],'#E0C38E',.12) if rgb(p['fill']) else p['fill']
            p['opacity']=min(1,p.get('opacity',1)*1.12)
        return p
    material_paths(bed,bed_p)
    for e in comp.layers:
        z=e.get('mechanismPart',{})
        if z.get('role')=='particle':
            def f(p,i):
                if i==0:p.update(fill='#586E73',stroke='#243D45',strokeWidth=2.7)
                else:p.update(stroke='#A9BDBD',strokeWidth=4)
                return p
            material_paths(e,f)
    quiet_label(layer(comp,'operator'),hide=True,color='#453D36')
    quiet_label(layer(comp,'bed-name'),color='#3C372C')
    quiet_label(layer(comp,'particle-name'),color='#34464B')
    return {'kind':'mineral-work-surface','palette':'warm chalk, ochre, copper, steel','focalEntity':'magnet','subordinateRegion':'mixture-bed','sourceStage':mech['source']['origin'],'contacts':int(bool(shadow))+int(bool(shadow2)),'suppressedRedundantLabels':['operator']}
def cx(e):return e['x']+e['width']/2
def liquid(comp,mech):
    # Bright neutral studio surface suits glass and fluid optical
    # demonstration; source does not justify adding kitchen/lab furniture.
    recv=layer(comp,'receiving-back') or layer(comp,'back')
    if not recv:return None
    x,y,w,h=bounds(recv)
    if mech['kind']=='liquid-transfer':
        plane=next((e for e in comp.layers if e['label']=='Context scenery · Mechanism support plane'),None)
    else:plane=next((e for e in comp.layers if e['label']=='Context scenery · retained vessel plane'),None)
    # Actual support plane begins at the authored receiving base.
    ground=plane['y'] if plane else y+h*.90
    set_bg(comp,'#D1DDDA',[
      P('M 0 0 H 100 V 100 H 0 Z','#D1DDDA'),
      P('M 0 0 H 100 V 51 C 76 58 43 46 0 55 Z','#EAF0E9','none',0,.88),
      P('M 0 0 H 72 C 59 17 30 39 0 43 Z','#F7F7E9','none',0,.55),
      P('M 100 0 V 100 H 77 C 90 60 95 23 100 0 Z','#9FB8B7','none',0,.2)])
    # Remove old narrow support stripe and install continuous neutral
    # perspective plane; actual contact origin remains unchanged.
    if plane:
        comp.layers.remove(plane)
    ground=max(4,min(92,ground))
    e=flat(comp,'optical support plane',(0,ground,100,100-ground),[
      P('M 0 0 H 100 V 100 H 0 Z','#A5BAB4'),
      P('M 0 0 H 100 V 39 Q 67 26 36 38 T 0 37 Z','#CCDDD3','none',0,.68),
      P('M 0 0 H 100','none','#F4F5E9',.8,.92),
      P('M 0 83 Q 48 69 100 80 V 100 H 0 Z','#789D9B','none',0,.28)])
    move_behind(comp,e,recv)
    sh=native_shadow(comp,(max(0,x-w*.1),ground-1.1,min(w*1.20,100-max(0,x-w*.1)),max(2,min(5,w*comp.w/comp.h*.18))),color='#355B5E',strength=.76,anchor=recv)
    # Vessel front/rear contours retain the original SVG geometry, but
    # darker edge contrast and specular planes now read on a bright field.
    # Source/payload hues stay untouched. Only vessel materials relit.
    for e in comp.layers:
        z=e.get('mechanismPart',{});role=z.get('role','')
        if 'container' in role or role.startswith('rotating source'):
            def vessel(p,i):
                f=p.get('fill');s=p.get('stroke')
                if rgb(f):
                    p['fill']=darken(f,.06)
                    if p.get('opacity',1)<.95:p['opacity']=min(.92,p['opacity']+.13)
                if rgb(s):
                    p['stroke']=darken(s,.29)
                    p['strokeWidth']=min(4.1,p.get('strokeWidth',1)*1.12+.16)
                return p
            material_paths(e,vessel)
        if z.get('role') in ('connected flow','material transfer'):
            # Preserve material color. A thin contrast contour is added
            # only to the existing stream path to reveal milk/water
            # against the light wall, never extending the endpoint.
            if z.get('role')=='connected flow':
                d=e.get('vectorForge')
                if d and d['paths']:
                    line=dict(d['paths'][0]);line.update(stroke='#73999C',strokeWidth=line['strokeWidth']+.35,opacity=.32)
                    d['paths'].insert(0,line)
    quiet_label(layer(comp,'receiving-label'),hide=True,color='#28494F')
    quiet_label(layer(comp,'vessel-name'),hide=True,color='#28494F')
    return {'kind':'bright optical demonstration','palette':'sage light, teal glass, dark ink','focalEntity':'vessel state','physicalSupportY':ground,'contacts':int(bool(sh)),'suppressedRedundantLabels':['receiving-label','vessel-name']}
def river(comp,record):
    # Require an explicitly source-owned river route or resting surface
    # and actual rendered compatible actor/river geometry. No background
    # based on a distant word or unsupported association.
    ir=record.get('semanticIR') or {};events=ir.get('events') or []
    if len(events)!=1:return None
    ev=events[0]
    if ev['frame'] not in ('traverse','contact'):return None
    route=next((a for a in ev['arguments'] if a['role'] in ('route','surface') and a['head']['text'].casefold()=='river'),None)
    if not route:return None
    water=next((e for e in comp.layers if e.get('reservedMedia',{}).get('sourceText')==route['span']['text'] and e.get('vectorForge')),None)
    actor=next((e for e in comp.layers if e['label'].startswith(('IR actor ·','World actor ·')) and e.get('nativeRig',{}).get('assetId') in ('wooden-canoe','sailboat')),None)
    if not water or not actor:return None
    # Atmospheric depth implied by actual river; no invented mountains,
    # buildings, trees, other people or location identity. Distant bank
    # plane visually separates air, water and foreground.
    y=water['y'];h=water['height'];ground=y+h*.07
    set_bg(comp,'#B8D0C2',[
      P('M 0 0 H 100 V 100 H 0 Z','#A9C9C4'),
      P('M 0 0 H 100 V 44 Q 58 33 0 45 Z','#D9DFCC','none',0,.9),
      P('M 0 3 Q 36 10 60 5 T 100 4 V 23 Q 55 28 0 19 Z','#E9E5D0','none',0,.28),
      P(f'M 0 {y+3:.2f} Q 20 {y-9:.2f} 43 {y-2:.2f} T 100 {y-4:.2f} V {y+6:.2f} H 0 Z','#688A7D'),
      P(f'M 0 {y+4:.2f} Q 27 {y-3:.2f} 57 {y+1:.2f} T 100 {y:.2f} V {y+7:.2f} H 0 Z','#416D68'),
      P(f'M 0 {y+4:.2f} H 100 V 100 H 0 Z','#477F83'),
      P(f'M 0 {y+h-3:.2f} H 100 V 100 H 0 Z','#326973'),
      P(f'M 0 {y+h+10:.2f} Q 26 {y+h+3:.2f} 55 {y+h+11:.2f} T 100 {y+h+9:.2f} V 100 H 0 Z','#2C616C','none',0,.80)])
    # Delete old generic grey environmental plane; use a coherent river.
    comp.layers=[e for e in comp.layers if e['label']!='Context scenery · Shared environmental plane']
    # Retain the actual water rectangle and contact point; original clean
    # native water paths are adapted for natural perspective. 
    paths=[
      P('M 0 7 Q 15 2 30 7 T 62 7 T 100 7 V 100 H 0 Z','#538D8D'),
      P('M 0 7 Q 15 2 30 7 T 62 7 T 100 7 V 27 Q 68 19 32 27 T 0 27 Z','#86B1A9','none',0,.66),
      P('M 0 41 Q 22 33 51 43 T 100 43 V 65 Q 72 54 42 66 T 0 64 Z','#3C777C','none',0,.8),
      P('M 0 71 Q 32 61 59 75 T 100 72 V 100 H 0 Z','#326973','none',0,.86),
      P('M 0 7 Q 15 2 30 7 T 62 7 T 100 7','none','#D5E6D1',1.15,.89)]
    # Far ripples small and compressed; near ripples broader. Draw only
    # actual river material context, no arbitrary stars/grid.
    for i in range(16):
        yy=12+i*5.1;xx=(i*29)%80;length=min(17+i*.6,97-xx)
        if length>2:paths.append(P(f'M {xx} {yy:.2f} Q {xx+length*.52:.2f} {yy-1.2:.2f} {xx+length:.2f} {yy:.2f}','none','#B8D8CD' if i%3 else '#84AEAA',.45+i*.024,.50))
    v,ps=design.flat_paths(comp,bounds(water),paths);water['vectorForge']={'viewBox':list(v),'paths':[dict(d=d,fill=f,stroke=c,strokeWidth=w,opacity=o) for d,f,c,w,o in ps]}
    # Motion-derived wake follows actual hull progression, and reveals
    # only after recorded source action. No invented speed or turbulence.
    tr=actor.get('motionTracks',{}).get('x',[]);wake=None
    if ev['frame']=='traverse' and len(tr)>1 and abs(tr[-1]['value']-tr[0]['value'])>1:
        x,ay,w,ah=bounds(actor);ww=min(14,w*.55);wh=max(1.1,min(4.5,ww*comp.w/comp.h*.22));right=tr[-1]['value']>tr[0]['value'];offset=0 if right else w-ww
        y0=min(88,ay+ah*.93);box=(x+offset,y0,ww,wh)
        wake=flat(comp,'motion-coupled water wake',box,[
          P('M 3 18 Q 48 28 97 12 M 2 48 Q 50 59 98 35','none','#C3DED5',1.3,.8),
          P('M 9 77 Q 53 86 95 61','none','#A8D3CA',.8,.63)])
        wake['motionTracks']={'x':[dict(k,value=round(k['value']+offset,5)) for k in tr]}
        onset=actor.get('semanticVisualTiming',{}).get('sourceStartSec',comp.s['startSec'])-comp.s['startSec'];end=min(comp.d,max(onset+.1,comp.d-.15))
        wake['motionTracks']['opacity']=comp.track([(0,0,'hold'),(onset,0,'smooth'),(min(end,onset+.20),1,'hold'),(end,1,'smooth'),(comp.d,0,'hold')])
        wake['semanticVisualAnchor']=actor.get('semanticVisualAnchor',{});wake['semanticVisualTiming']=actor.get('semanticVisualTiming',{})
        move_behind(comp,wake,actor)
    return {'kind':'river landscape','palette':'sage atmospheric bank and teal water','focalEntity':'moving native hull','sourceStage':route['span'],'motionCoupledWake':bool(wake)}
def apply(comp,record):
    if not record:return None
    m=record.get('mechanism')
    if m:
        if m['kind']=='magnetic-separation':return magnetic(comp,m)
        if m['kind'] in ('liquid-transfer','retained-liquid'):return liquid(comp,m)
    if record.get('type') in ('semantic_traverse','semantic_contact'):return river(comp,record)
    return None
