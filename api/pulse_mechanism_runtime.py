"""Declarative, bounded native mechanism program and runtime.

This is not new natural-language parsing. It consumes already validated V83
and V90 event representations and maps compatible physical affordances to
editable SVG regions, ports, parts and state transformations. Samples depict
qualitative action, not measured quantities or a physics simulation.
"""
import math,re
from copy import deepcopy
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
_s=spec_from_file_location('pulse_representation',Path(__file__).with_name('pulse_representation.py'))
reprmod=module_from_spec(_s);_s.loader.exec_module(reprmod)
P=reprmod.P
def source_exact(caption,span):
    try:return caption.encode('utf-16-le')[2*span['start']:2*span['end']].decode('utf-16-le')==span['text']
    except (KeyError,UnicodeError,TypeError):return False
def stable(comp,e,phrase):
    if not e:return
    e.pop('typeMotion',None);meta,_,_=comp.onset(phrase);e.update(meta)
    e['motionTracks']={'opacity':comp.track([(0,1,'hold'),(comp.d,1,'hold')])}
def shape_id(label):return re.sub(r'[^a-z0-9-]+','-',label.casefold()).strip('-')
def fit(comp,ar,box):return reprmod.fit(comp,ar,box)
def cx(box):return box[0]+box[2]/2
def cy(box):return box[1]+box[3]/2
def bbox_inside(box,outer):
    return box[0]>=outer[0]-1e-5 and box[1]>=outer[1]-1e-5 and box[0]+box[2]<=outer[0]+outer[2]+1e-5 and box[1]+box[3]<=outer[1]+outer[3]+1e-5
def xy(box,view,port):return (box[0]+box[2]*port[0]/view[2],box[1]+box[3]*port[1]/view[3])
def qcurve(p0,p1,p2,t):
    return ((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0],(1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1])
def ccurve(p0,p1,p2,p3,t):
    return tuple((1-t)**3*p0[i]+3*(1-t)**2*t*p1[i]+3*(1-t)*t*t*p2[i]+t**3*p3[i] for i in (0,1))
def point_path(comp,e,points,begin,end):
    # An editable native x/y keyframe path; endpoint and stage geometry
    # are validated before emission, not a static illustration of motion.
    if end<=begin:raise ValueError('invalid motion window')
    w,h=e['width'],e['height'];pts=[(x-w/2,y-h/2) for x,y in points]
    if any(not bbox_inside((x,y,w,h),(0,0,100,100)) for x,y in pts):raise ValueError('motion path outside frame')
    e['x'],e['y']=round(pts[0][0],4),round(pts[0][1],4)
    for k,axis in [('x',0),('y',1)]:
        e.setdefault('motionTracks',{})[k]=comp.track([(0,pts[0][axis],'hold')]+[(begin+(end-begin)*i/(len(pts)-1),p[axis],'smooth' if i<len(pts)-1 else 'hold') for i,p in enumerate(pts)]+[(comp.d,pts[-1][axis],'hold')])
class Program:
    def __init__(self,comp,kind,source,verb,timing):
        self.comp=comp;self.kind=kind;self.source=source;self.verb=verb;self.entities=[];self.regions=[];self.ports=[];self.actions=[];self.parts=[]
        if not source_exact(comp.s['caption'],verb) or any(not source_exact(comp.s['caption'],v) for v in source.values()):raise ValueError('unowned mechanism arguments')
        self.meta,self.start,self.end=timing(comp.s,verb['text'],'action')
        if not self.meta or not 0<=self.start<self.end<=comp.d+.001:raise ValueError('unowned action time')
        self.end=min(comp.d,max(self.start+.25,self.end))
    def region(self,id,box,role,source=None):
        if not bbox_inside(box,(0,0,100,100)) or min(box[2:])<=0:raise ValueError('outside physical region')
        self.regions.append(dict(id=id,box=list(box),role=role,source=source))
    def entity(self,id,box,kind,span):
        if not bbox_inside(box,(0,0,100,100)):raise ValueError('outside entity')
        self.entities.append(dict(id=id,kind=kind,box=list(box),source=span))
    def port(self,id,entity,position,kind):
        if not any(e['id']==entity for e in self.entities) or not all(0<=x<=100 for x in position):raise ValueError('invalid port')
        self.ports.append(dict(id=id,entity=entity,position=list(position),kind=kind))
    def bind(self,e,id,role,span=None,entity=None):
        # Metadata is diagnostic; paths and motion are ordinary editable
        # native layers. Every mechanism part carries a stable local ID.
        e['mechanismPart']={'program':self.kind,'id':id,'role':role,'entity':entity,'source':span}
        self.parts.append(dict(id=id,layer=e['id'],role=role,source=span,entity=entity))
        return e
    def motion(self,e,id,points,begin,end,source,from_region,to_port):
        e.update(self.meta);point_path(self.comp,e,points,begin,end)
        self.actions.append(dict(id=id,type='transport-part',source=source,fromRegion=from_region,toPort=to_port,points=[list(p) for p in points],startSec=begin,endSec=end))
    def state(self,id,entity,region,steps,change):
        self.actions.append(dict(id=id,type='state',entity=entity,region=region,qualitativeLevels=steps,direction=change,startSec=self.start,endSec=self.end))
    def finish(self):
        self.comp.layout='mechanism_'+self.kind
        return {'version':1,'kind':self.kind,'source':self.source,'verb':self.verb,'entities':self.entities,'regions':self.regions,'ports':self.ports,'actions':self.actions,'parts':self.parts,'timing':self.meta['semanticVisualTiming'],'qualitative':True}

def label(p,id,text,box,span,sz=58):
    e=p.comp.text('Mechanism label · '+id,reprmod.display(text),*box,sz,False,anchor=span['text'],maxlines=2,animated=False)
    if e:e['textAlign']='center';stable(p.comp,e,span['text']);p.bind(e,id,'label',span)
    return e
def native_asset(p,id,data,box,span):
    ar=data['art'];e=p.comp.vector('Context scenery · Mechanism actor · '+span['text'],*box,ar[2],view=ar[1],reservedMedia={'kind':'image','subject':data['kind'],'sourceText':span['text']})
    if data.get('rig'):reprmod.rig.bind_flat(e,data['rig'],span['text'])
    stable(p.comp,e,span['text']);p.bind(e,id,'actor',span,id);return e

# Physical separation affordance: only ferromagnetic material explicitly
# supplied by source, with a concrete magnet asset. No generic attraction
# applied to plastic, sand, nonferrous metal, or an unspecified substance.
MAGNETIC={'iron filings','steel fragments'}
def separation(comp,representation,components,world,art,catalog,timing):
    if not representation or representation['type']!='extraction':return None
    a=representation['arguments'];actor=reprmod.exact_art(comp,a['actor'],components,world,art,catalog)
    if not actor or actor['kind']!='horseshoe-magnet' or reprmod.display(a['product']['text']).casefold() not in MAGNETIC:return None
    medium=reprmod.display(a['origin']['text']).casefold()
    if medium not in ('sand','mixture','grain','rice','dust','gravel','stones'):return None
    old=list(comp.layers);layout=comp.layout
    try:
        p=Program(comp,'magnetic-separation',a,representation['verb'],timing)
        # One continuous physical cross-section in the stage: magnet
        # faces the named material bed, not a disconnected next-panel icon.
        box=fit(comp,actor['art'],(26,8,48,39) if comp.wide else (19,7,62,36))
        bed=(8,57,84,23) if comp.wide else (7,56,86,23)
        p.entity('magnet',box,actor['kind'],a['actor']);p.region('mixture-bed',bed,'granular material bed',a['origin'])
        ports=[xy(box,actor['art'][1],v) for v in [(29,111),(117,111)]]
        for j,v in enumerate(ports):p.port('pole-'+str(j),'magnet',v,'attraction contact')
        # Cutaway bed profile, textured by type, no added container.
        ar=bed[2]*comp.w/(bed[3]*comp.h);vw=ar*100
        paths=[P(f'M 0 24 Q {vw*.25} 3 {vw*.55} 22 T {vw} 18 V 83 Q {vw*.62} 98 {vw*.35} 84 T 0 83 Z','#605B48','#B6A675',1.4,1),P(f'M 0 24 Q {vw*.25} 3 {vw*.55} 22 T {vw} 18 V 37 Q {vw*.7} 43 {vw*.45} 33 T 0 37 Z','#A58F63','none',0,.96),P(f'M 0 75 Q {vw*.45} 89 {vw} 72 V 83 Q {vw*.62} 98 {vw*.35} 84 T 0 83 Z','#3A4542','none',0,.8)]
        morphology,color=reprmod.MAT[medium]
        for i in range(45):
            x=vw*(.022+.955*((i*43)%61)/60);y=34+((i*17)%43);rad=1.2+(i%3)*.5
            if morphology=='grain':
                d=f'M {x-2.5:.3f} {y} Q {x:.3f} {y-5} {x+2.5:.3f} {y} Q {x:.3f} {y+5} {x-2.5:.3f} {y} Z'
            elif morphology=='stone':
                d=f'M {x-4:.3f} {y-2} L {x+1:.3f} {y-4} {x+4:.3f} {y+1} {x+2:.3f} {y+4} {x-3:.3f} {y+3} Z'
            else:
                if morphology=='dust':rad*=.52
                d=f'M {x-rad:.3f} {y} A {rad} {rad} 0 1 1 {x+rad:.3f} {y} A {rad} {rad} 0 1 1 {x-rad:.3f} {y} Z'
            paths.append(P(d,color if i%3 else '#706D57','none',0,.84))
        e=comp.vector('Context scenery · physical material bed',*bed,paths,view=(0,0,vw,100));stable(comp,e,a['origin']['text']);p.bind(e,'bed','material region',a['origin'])
        # Grounded operator and exact material identities. Keep material
        # labels away from actual trajectories, allow objects dominate.
        native_asset(p,'magnet',actor,box,a['actor'])
        label(p,'operator',a['actor']['text'],(10,1,80,7),a['actor'],66)
        label(p,'bed-name',a['origin']['text'],(8,81,40,7) if comp.wide else (5,82,40,8),a['origin'],62)
        label(p,'particle-name',a['product']['text'],(52,81,40,7) if comp.wide else (48,82,47,8),a['product'],62)
        # Each drawn filing is a distinct native path with exact source
        # assignment. The filings start *within* the bed and rise toward
        # the nearest face, then remain attached just below the pole.
        size=2.65 if comp.wide else 4.0;h=size*comp.w/comp.h
        for i in range(14):
            j=i%2;frac=(i//2)/6;x=bed[0]+bed[2]*(.1+.8*((i*5)%14)/13);y=bed[1]+bed[3]*(.35+.24*((i*3)%7)/6)
            target=(ports[j][0]+(frac-.5)*box[2]*.17,ports[j][1]+h*.65)
            if not bbox_inside((x-size/2,y-h/2,size,h),bed):raise ValueError('filing outside bed')
            # smooth arcing attraction; path stays beneath pole and
            # starting point inside material. Purely qualitative.
            pts=[qcurve((x,y),((x+target[0])/2,y*.58+target[1]*.42),target,k/6) for k in range(7)]
            begin=min(p.end-.08,p.start+(i%7)*.025);end=min(comp.d,max(begin+.28,p.end+.32+(i%3)*.045))
            # Use actual part x/y/rotation tracks, no generic arrow.
            e=comp.vector('Context scenery · attracted filing '+str(i),x-size/2,y-h/2,size,h,[P('M 4 52 L 85 36 97 49 17 66 Z','#A4B9B9','#D7E0D6',2,1),P('M 17 66 L 97 49','none','#546F77',2,1)])
            stable(comp,e,a['product']['text']);p.bind(e,'filing-'+str(i),'particle',a['product'])
            p.motion(e,'filing-'+str(i),pts,begin,end,a['product'],'mixture-bed','pole-'+str(j))
            e['motionTracks']['rotation']=comp.track([(0,(i*37)%150-75,'hold'),(begin,(i*37)%150-75,'smooth'),(end,90+(i%3-1)*12,'hold'),(comp.d,90+(i%3-1)*12,'hold')])
        p.state('subset','magnet','mixture-bed',['mixed','separated-at-poles'],'qualitative separation')
        comp.verify_media_layout()
        return p.finish()
    except (ValueError,KeyError,TypeError,AttributeError,ZeroDivisionError):
        comp.layers=old;comp.layout=layout;return None

def inside_stage(p):return 0<=p[0]<=100 and 0<=p[1]<=100
def polygon_area(pts):
    return abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(pts,pts[1:]+pts[:1])))/2 if len(pts)>=3 else 0
def clip_below(poly,y):
    # Sutherland–Hodgman clipping by world-space horizontal liquid surface.
    out=[]
    for a,b in zip(poly,poly[1:]+poly[:1]):
        ina=a[1]>=y;inb=b[1]>=y
        if ina:out.append(a)
        if ina!=inb:
            f=(y-a[1])/(b[1]-a[1]);out.append((a[0]+f*(b[0]-a[0]),y))
    return out
def liquid_polygon(comp,box,view,cavity,angle,fraction):
    l,bl,r,br,t,b=cavity
    pts=[xy(box,view,v) for v in ((l,t),(r,t),(br,b),(bl,b))]
    rad=math.radians(angle);ss=math.sin(rad);cc=math.cos(rad)
    px,py=cx(box),cy(box);rot=[]
    for x,y in pts:
        dx=(x-px)*comp.w/100;dy=(y-py)*comp.h/100
        rot.append((px+(dx*cc-dy*ss)*100/comp.w,py+(dx*ss+dy*cc)*100/comp.h))
    # Relative diagram area only, never a volume estimate.
    target=polygon_area(rot)*fraction;lo=min(v[1] for v in rot);hi=max(v[1] for v in rot)
    for _ in range(25):
        mid=(lo+hi)/2
        if polygon_area(clip_below(rot,mid))>target:lo=mid
        else:hi=mid
    return clip_below(rot,(lo+hi)/2),rot
def liquid_transfer(comp,ir,components,world,art,catalog,timing):
    if not ir or ir.get('status')!='compiled' or len(ir['events'])!=1:return None
    ev=ir['events'][0]
    if ev['frame']!='pour':return None
    a=components.arguments(ev);src=components.resolve(a.get('origin'),comp,art,catalog,world);dst=components.resolve(a.get('container') or a.get('destination'),comp,art,catalog,world);payload=components.resolve(a.get('payload'),comp,art,catalog,world)
    if not src or not dst or not payload:return None
    cs=src['typed']['component'];cd=dst['typed']['component'];medium=components.MEDIUM.get(payload['typed']['kind'])
    if not cs or not cd or not medium or payload['typed']['kind'] not in ('water','milk','oil','liquid') or src['typed']['kind'] not in ('jug','glass','cup','bottle') or dst['typed']['kind'] not in ('glass','cup','bucket','bottle','jug','tank','conical-flask','test-tube'):return None
    old=list(comp.layers);layout=comp.layout
    try:
        spans={'origin':a['origin']['span'],'destination':(a.get('container') or a.get('destination'))['span'],'payload':a['payload']['span']}
        p=Program(comp,'liquid-transfer',spans,ev['verb'],timing)
        # Physical fit with source outlet tilted above actual receiving
        # mouth. Center whole stage using intrinsic component geometry.
        sb=components.vessel_fit(comp,cs,(8,5,46,50) if comp.wide else (13,7,53,32));angle=67
        ox,oy=components.rotated_port(comp,sb,cs['view'],cs['outlet'],angle)
        db=components.vessel_fit(comp,cd,(50,49,43,34) if comp.wide else (45,51,48,31))
        dx,dy=xy(db,cd['view'],cd['mouth']);db=(db[0]+ox-dx+(8 if comp.wide else 0),db[1],db[2],db[3]);dx,dy=xy(db,cd['view'],cd['mouth'])
        lo=min(sb[0],db[0]);hi=max(sb[0]+sb[2],db[0]+db[2])
        delta=(100-lo-hi)/2;sb=(sb[0]+delta,*sb[1:]);db=(db[0]+delta,*db[1:])
        ox,oy=components.rotated_port(comp,sb,cs['view'],cs['outlet'],angle);dx,dy=xy(db,cd['view'],cd['mouth'])
        if dy<oy+4 or not bbox_inside(sb,(1,1,98,82)) or not bbox_inside(db,(1,1,98,82)):return None
        p.entity('origin',sb,src['typed']['kind'],spans['origin']);p.entity('receiving',db,dst['typed']['kind'],spans['destination'])
        p.port('outlet','origin',(ox,oy),'tilted liquid outlet');p.port('mouth','receiving',(dx,dy),'receiving opening')
        cavity=cd['cavity'];left=min(cavity[:2]);right=max(cavity[2:4]);top,bottom=cavity[-2:]
        r0=xy(db,cd['view'],(left,top));r1=xy(db,cd['view'],(right,bottom));p.region('receiving-cavity',(r0[0],r0[1],r1[0]-r0[0],r1[1]-r0[1]),'liquid interior',spans['destination'])
        fy=xy(db,cd['view'],cd.get('base_port',(cd['view'][2]/2,cd['view'][3]-9)))[1]
        if fy<84:components.stage_line(comp,world,'Context scenery · Mechanism support plane',(0,fy-1,100,max(3,84-fy+1)))
        # Receiving shell behind state; material front separately editable.
        back=comp.vector('Context scenery · receiving vessel shell',*db,cd['back'],view=cd['view']);stable(comp,back,dst['phrase']);p.bind(back,'receiving-back','container rear',spans['destination'],'receiving')
        # Qualitative accumulation in actual cavity geometry: no numeric
        # label/volume; 5 successive native SVG states.
        ready=max(p.start,min(comp.d-.15,p.start+.20));finish=min(comp.d, max(ready+.12,p.end+.35))
        for i,lev in enumerate((.12,.23,.34,.45,.56)):
            start=ready+(finish-ready)*i/5;end=ready+(finish-ready)*(i+1)/5
            e=comp.vector('Context scenery · receiving liquid state '+str(i),*db,components.fill_paths(cd,lev,medium),view=cd['view']);e.update(p.meta)
            e['motionTracks']={'opacity':comp.track([(0,0,'hold'),(start,0,'smooth'),(min(end,start+.09),1,'hold'),(end,1,'hold'),(min(comp.d,end+.09),0 if i<4 else 1,'hold'),(comp.d,0 if i<4 else 1,'hold')])}
            p.bind(e,'liquid-'+str(i),'contained state',spans['payload'],'receiving')
        p.state('accumulation','receiving','receiving-cavity',['low','rising','higher'],'increase')
        # Gravity flow: connected continuous stream plus actual travelling
        # droplets whose path terminates *inside* the receiving mouth.
        px,py=dx,dy+min(4,db[3]*.12)
        path=[ccurve((ox,oy),(ox+(px-ox)*.43+1,oy+(py-oy)*.08),(px-1,oy+(py-oy)*.58),(px,py),i/8) for i in range(9)]
        d='M '+ ' L '.join(f'{x:.3f} {y:.3f}' for x,y in path)
        stream=world.flat_plane(comp,'Context scenery · physical liquid stream',0,0,100,100,[P(d,'none',medium,1.55,.90),P(d,'none','#DBEAE1',.36,.7)])
        stream.update(p.meta);stream['motionTracks']={'opacity':comp.track([(0,0,'hold'),(p.start,0,'smooth'),(ready,1,'hold'),(finish,1,'smooth'),(min(comp.d,finish+.12),0,'hold'),(comp.d,0,'hold')])};p.bind(stream,'continuous-stream','connected flow',spans['payload'])
        s=1.5 if comp.wide else 2.2;h=s*comp.w/comp.h
        for i in range(5):
            begin=min(finish-.06,ready+i*(finish-ready)/7);end=min(comp.d,begin+max(.17,(py-oy)/70))
            e=comp.vector('Context scenery · flowing liquid droplet '+str(i),ox-s/2,oy-h/2,s,h,[P('M 50 1 Q 75 39 83 60 Q 91 94 50 98 Q 9 94 17 60 Q 25 39 50 1 Z',medium,'#D7E7DE',1.4,1)])
            e['motionTracks']={'opacity':comp.track([(0,0,'hold'),(begin,1,'hold'),(end,1,'smooth'),(min(comp.d,end+.07),0,'hold'),(comp.d,0,'hold')])};p.bind(e,'droplet-'+str(i),'material transfer',spans['payload'])
            p.motion(e,'droplet-'+str(i),path,begin,end,spans['payload'],'origin','mouth')
        # Front completes cavity boundary after incoming stream.
        front=comp.vector('Context scenery · receiving vessel front',*db,cd['front'],view=cd['view']);stable(comp,front,dst['phrase']);p.bind(front,'receiving-front','container front',spans['destination'],'receiving')
        # Source rotates in preparation; final outlet is the same point as
        # actual emitted stream. Explicit source volume is not guessed.
        _,prep,_=timing(comp.s,src['phrase'],'evidence');tilt_end=max(.04,p.start);tilt_start=max(0,min(prep,tilt_end-.04))
        rotations=comp.track([(0,0,'hold'),(tilt_start,0,'smooth'),(tilt_end,angle,'hold'),(comp.d,angle,'hold')])
        origin=comp.vector('Context scenery · pouring origin rear',*sb,cs['back'],view=cs['view'],reservedMedia={'kind':'image','subject':src['typed']['kind'],'sourceText':src['phrase']})
        stable(comp,origin,src['phrase']);origin.update(p.meta);p.bind(origin,'origin-shell','rotating source',spans['origin'],'origin');origin['motionTracks']['rotation']=rotations
        # Separate native cutaway states. Physical horizontal surface is
        # clipped inside the *rotated* source cavity at sampled phases.
        # This is qualitative sampled geometry, not exact fluid physics.
        source_cavity=cs['cavity'];l,bl,r,br,t,b=source_cavity
        s0=xy(sb,cs['view'],(min(l,bl),t));s1=xy(sb,cs['view'],(max(r,br),b));p.region('source-cavity',(s0[0],s0[1],s1[0]-s0[0],s1[1]-s0[1]),'source liquid interior',spans['origin'])
        states=[(0,0,.56),(tilt_start,0,.56)]
        for j in range(1,6):
            f=j/5;smooth=f*f*(3-2*f);states.append((tilt_start+(tilt_end-tilt_start)*f,angle*smooth,.56))
        for j in range(1,6):states.append((tilt_end+(finish-tilt_end)*j/5,angle,.56-.35*j/5))
        dedup=[]
        for st in states:
            if dedup and abs(st[0]-dedup[-1][0])<.001:dedup[-1]=st
            else:dedup.append(st)
        clipped=[]
        for j,(at,rot,level) in enumerate(dedup):
            poly,outer=liquid_polygon(comp,sb,cs['view'],source_cavity,rot,level)
            if len(poly)<3 or any(not inside_stage(v) for v in poly):raise ValueError('invalid rotated source fill')
            d='M '+' L '.join(f'{x:.3f} {y:.3f}' for x,y in poly)+' Z'
            e=world.flat_plane(comp,'Context scenery · source liquid cutaway '+str(j),0,0,100,100,[P(d,medium,'none',0,.84)])
            e.update(p.meta);end=dedup[j+1][0] if j+1<len(dedup) else comp.d
            # Hold per sample; no crossfade outside the rotating cavity.
            keys=[(0,1 if j==0 else 0,'hold'),(at,1,'hold'),(end,0 if j<len(dedup)-1 else 1,'hold')]
            e['motionTracks']={'opacity':comp.track(keys)};p.bind(e,'source-liquid-'+str(j),'sampled clipped source state',spans['payload'],'origin')
            clipped.append(dict(timeSec=at,angle=rot,levelClass='initial' if level>=.55 else 'depleting',polygon=[list(v) for v in poly],cavity=[list(v) for v in outer]))
        p.actions.append(dict(id='source-depletion',type='sampled-state',entity='origin',region='source-cavity',states=clipped,source=spans['payload'],startSec=tilt_start,endSec=finish))
        front=comp.vector('Context scenery · pouring origin front',*sb,cs['front'],view=cs['view']);stable(comp,front,src['phrase']);front.update(p.meta);p.bind(front,'origin-front','rotating source front',spans['origin'],'origin');front['motionTracks']['rotation']=rotations
        p.actions.append(dict(id='tilt',type='rotate',entity='origin',source=spans['origin'],startSec=tilt_start,endSec=tilt_end,angle=angle))
        label(p,'receiving-label',dst['phrase'],(5,84,90,7),spans['destination'],60)
        comp.verify_media_layout()
        return p.finish()
    except (ValueError,KeyError,TypeError,AttributeError,ZeroDivisionError):
        comp.layers=old;comp.layout=layout;return None

def retained_liquid(comp,ir,previous,components,world,art,catalog,timing):
    """Carry actual prior final cavity state into an immediately asserted
    same-vessel containment cue. No future or ambiguous coreference."""
    if not previous or previous.get('kind')!='liquid-transfer' or ir.get('status')!='compiled' or len(ir['events'])!=1:return None
    ev=ir['events'][0]
    if ev['frame']!='containment':return None
    a=components.arguments(ev);target=components.resolve(ev.get('actor'),comp,art,catalog,world);payload=components.resolve(a.get('payload'),comp,art,catalog,world)
    if not target or not payload:return None
    span=ev['actor']['span'];medium=components.MEDIUM.get(payload['typed']['kind'])
    if not re.match(r'^(?:the|this|that)\s+',span['text'],re.I):return None
    # Exact class and explicit immediately repeated identity, no arbitrary
    # propagation from different vessel/medium or indefinite new object.
    old=previous['source']
    current_name=reprmod.display(span['text']).casefold();prior_name=reprmod.display(old['destination']['text']).casefold()
    same_name=current_name==prior_name
    prior_receiver=next((x for x in previous['entities'] if x['id']=='receiving'),None)
    prior_sender=next((x for x in previous['entities'] if x['id']=='origin'),None)
    short_definite=bool(len(current_name.split())==1 and prior_name.endswith(' '+current_name) and prior_receiver and prior_receiver['kind']==target['typed']['kind'] and prior_sender and prior_sender['kind']!=prior_receiver['kind'])
    if not (same_name or short_definite) or reprmod.display(a['payload']['span']['text']).casefold()!=reprmod.display(old['payload']['text']).casefold():return None
    cd=target['typed']['component']
    if short_definite:
        inherited=components.asset({'span':old['destination']},art,catalog,old['destination']['text'],world)
        if inherited and inherited['kind']==target['typed']['kind'] and inherited.get('component'):cd=inherited['component']
    if not cd or not medium or 'cavity' not in cd:return None
    prior=list(comp.layers);layout=comp.layout
    try:
        spans={'vessel':span,'payload':a['payload']['span']};p=Program(comp,'retained-liquid',spans,ev['verb'],timing)
        box=components.vessel_fit(comp,cd,(17,10,66,64) if comp.wide else (13,9,74,68))
        p.entity('retained-vessel',box,target['typed']['kind'],span)
        c=cd['cavity'];left=min(c[:2]);right=max(c[2:4]);top,bottom=c[-2:]
        r0=xy(box,cd['view'],(left,top));r1=xy(box,cd['view'],(right,bottom))
        p.region('retained-cavity',(r0[0],r0[1],r1[0]-r0[0],r1[1]-r0[1]),'liquid interior',span)
        fy=xy(box,cd['view'],cd.get('base_port',(cd['view'][2]/2,cd['view'][3]-9)))[1]
        if fy<84:components.stage_line(comp,world,'Context scenery · retained vessel plane',(0,fy-1,100,max(3,84-fy+1)))
        for id,paths,role,ss in [('back',cd['back'],'container rear',span),('retained-state',components.fill_paths(cd,.56,medium),'inherited qualitative fill',a['payload']['span']),('front',cd['front'],'container front',span)]:
            e=comp.vector('Context scenery · '+id,*box,paths,view=cd['view']);stable(comp,e,ss['text']);p.bind(e,id,role,ss,'retained-vessel')
        label(p,'vessel-name',span['text'],(5,78,90,8),span,64)
        # No new physical movement for a containment statement. Exact
        # same final qualitative level retained, not a measured capacity.
        out=p.finish();out['previousState']={'kind':previous['kind'],'destination':old['destination'],'payload':old['payload'],'qualitativeLevel':'higher'};return out
    except (ValueError,KeyError,TypeError,AttributeError,ZeroDivisionError):
        comp.layers=prior;comp.layout=layout;return None
