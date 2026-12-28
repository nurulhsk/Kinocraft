"""Reusable native SVG design grammar for Default Explainer.

The layer is deliberately downstream of semantic inference: it cannot
add a participant, change a source claim, make a new motion event or
rewrite captions. Material paths model observable volume, surface
thickness, reflected light and shared contact. Stage lighting is a
coherent editorial environment, not decorative noise. Every new region
is an editable SVG path. Other modes do not import this module.
"""
import math,re

def path(d,fill,stroke='none',width=0,opacity=1):return (d,fill,stroke,width,opacity)
def rgb(c):
    if not isinstance(c,str) or not re.fullmatch(r'#[0-9A-Fa-f]{6}',c):return None
    return tuple(int(c[i:i+2],16) for i in (1,3,5))
def mix(a,b,t):
    x,y=rgb(a),rgb(b)
    if x is None or y is None:return a
    return '#'+''.join(f'{max(0,min(255,round(v*(1-t)+w*t))):02x}' for v,w in zip(x,y))
def palette(paint,kind):
    # One consistent upper-left light direction. Hue remains source-owned
    # when the caption supplies a literal colour.
    warm=kind in ('basket','box','table','shelf','wood')
    dark='#352D27' if warm else '#132833'
    white='#F7D7A8' if warm else '#DBF2EA'
    return {'base':paint,'dark':mix(paint,dark,.51),'shade':mix(paint,dark,.29),'mid':mix(paint,white,.18),'edge':mix(paint,white,.51),'hot':mix(paint,white,.74),'ink':dark}
def ctext(node):return node.get('span',{}).get('text','').casefold()
def material_class(kind,node):
    s=ctext(node)
    if re.search(r'\b(?:glass|transparent|clear)\b|কাঁচের|कांच|काँच',s):return 'glass'
    if re.search(r'\b(?:metal|steel|iron)\b|লোহার|धातु|लोहे',s):return 'metal'
    if re.search(r'\b(?:wooden|wood)\b|কাঠের|लकड़ी',s):return 'wood'
    return {'glass':'glass','bottle':'glass','jug':'ceramic','cup':'ceramic','bucket':'metal','basket':'weave','box':'wood','tank':'metal','reservoir':'earth'}.get(kind,'generic')

def vessel_material(c,kind,node,paint):
    """Geometry-only material recipe. Add class-specific cross-section
    surfaces and material highlights while retaining actual cavity/mouth
    positions. No extra source facts such as capacity, contents, brands.
    """
    material=material_class(kind,node)
    P=palette(paint,'wood' if material in ('wood','weave','earth') else kind)
    c={**c,'back':list(c['back']),'front':list(c['front']),'material':material}
    b,f=c['back'],c['front']
    # Reservoir is a broad shallow basin cross-section, not another cup
    # icon. Retain a real open inlet/outlet and cutaway material walls.
    if kind=='reservoir':
        P=palette('#A58B68','wood')
        c.update(view=(0,0,160,100),mouth=(80,27),outlet=(143,70),cavity=(23,47,137,113,36,77),base_port=(80,91))
        c['back']=[
          path('M 3 31 Q 16 17 37 22 H 123 Q 144 17 157 31 L 128 88 Q 81 100 32 88 Z',P['shade'],P['dark'],1.4,1),
          path('M 5 31 Q 80 9 155 31 Q 80 48 5 31 Z','#324952','#8BADA5',1.1,1),
          path('M 5 31 L 32 88 L 45 82 L 20 35 Z',P['mid'],'none',0,1),
          path('M 155 31 L 128 88 L 115 82 L 139 35 Z',P['dark'],'none',0,1),
          path('M 32 88 Q 80 98 128 88 L 115 82 Q 80 90 45 82 Z',P['base'],'none',0,1),
        ]
        c['front']=[
          path('M 5 31 Q 80 48 155 31','none',P['edge'],2.1,.98),
          path('M 5 33 L 32 88 Q 80 98 128 88 L 155 33','none',P['dark'],1.25,.98),
          path('M 18 42 L 36 77 M 142 42 L 124 77','none',P['hot'],1.2,.52),
        ]
        return c
    if kind=='tank':
        # Vented industrial storage vessel cutaway: broad cylindrical
        # shell, lid, reinforced base, access neck and side outlet.
        # Cavity and ports remain explicit diagram geometry; no capacity
        # or hidden machine internals inferred.
        c.update(view=(0,0,160,112),mouth=(80,10),outlet=(147,82),cavity=(24,24,136,136,34,82),base_port=(80,106))
        c['back']=[
          path('M 26 94 H 42 V 105 H 26 Z M 118 94 H 134 V 105 H 118 Z',P['dark'],P['ink'],1.3,1),
          path('M 14 31 Q 80 11 146 31 V 86 Q 80 109 14 86 Z',P['shade'],P['ink'],1.7,1),
          path('M 19 32 Q 80 49 141 32 V 85 Q 80 103 19 85 Z','#345565',P['edge'],1.3,.48),
          path('M 14 32 Q 80 10 146 32 Q 80 53 14 32 Z',P['base'],P['edge'],1.7,1),
          path('M 69 10 H 91 V 24 Q 80 29 69 24 Z',P['mid'],P['ink'],1.15,1),
          path('M 67 10 Q 80 4 93 10 Q 80 16 67 10 Z',P['mid'],P['edge'],1.4,1),
          path('M 137 76 H 156 V 86 H 137 Z',P['mid'],P['ink'],1,1),
          path('M 151 74 H 158 V 88 H 151 Z',P['edge'],P['dark'],1,1),
          path('M 14 85 Q 80 106 146 85 V 90 Q 80 111 14 90 Z',P['dark'],P['edge'],1.2,1)]
        c['front']=[
          path('M 14 32 L 23 35 V 85 Q 28 88 35 90 L 35 94 Q 14 91 14 86 Z',P['mid'],'none',0,.88),
          path('M 126 37 L 146 32 V 86 Q 137 91 126 94 Z',P['dark'],'none',0,.8),
          path('M 14 39 Q 80 61 146 39 M 14 77 Q 80 99 146 77','none',P['edge'],1.45,.88),
          path('M 32 43 V 75 M 119 43 V 75','none',P['hot'],1.3,.75),
          path('M 14 85 Q 80 105 146 85','none',P['edge'],1.6,1)]
        return c
    if kind in ('glass','cup','bucket','basket','box','tank'):
        left,baseL,right,baseR,top,bottom=c['cavity']
        L=left-4;R=right+4;BL=baseL-4;BR=baseR+4;T=top-4;B=bottom+4
        if kind=='tank':L,R,BL,BR,T,B=12,88,18,82,21,107
        mid=(L+R)/2
        side=max(3,(R-L)*.12)
        # Two side thickness bands derived from actual cavity geometry:
        # their edges follow the taper, not a decorative rectangle.
        if material=='glass':
            b.insert(1,path(f'M {L} {T} L {L+side*.8} {T+3} {BL+side*.65} {B-6} {BL} {B} Z',P['edge'],'none',0,.27))
            b.insert(2,path(f'M {R} {T} L {R-side*.9} {T+2} {BR-side*.7} {B-5} {BR} {B} Z',P['dark'],'none',0,.35))
            f.extend([
              path(f'M {L+7} {T+16} Q {L+side+2} {(T+B)/2} {BL+6} {B-13}','none','#E8F8F2',2.6,.65),
              path(f'M {R-4} {T+9} L {BR-5} {B-11}','none','#8CBBC3',1.15,.55),
              path(f'M {BL+1} {B-2} Q {mid} {B+5} {BR-1} {B-2} Q {mid} {B+2} {BL+1} {B-2} Z','#C4E3DD','none',0,.72),
            ])
        elif material in ('metal','ceramic'):
            b.insert(1,path(f'M {R} {T} L {R-side*1.7} {T+4} {BR-side} {B-7} {BR} {B} Z',P['dark'],'none',0,.46))
            b.insert(2,path(f'M {L+3} {T+6} L {L+side*1.3} {T+9} {BL+side*.8} {B-9} {BL+2} {B-7} Z',P['hot'],'none',0,.31))
            f.extend([
              path(f'M {L+2} {T+10} Q {mid} {T+17} {R-2} {T+10}','none',P['edge'],.75,.6),
              path(f'M {BL+1} {B-8} Q {mid} {B-1} {BR-1} {B-8}','none',P['dark'],1.7,.72),
              path(f'M {BL+2} {B-4} Q {mid} {B+3} {BR-2} {B-4}','none',P['edge'],1.25,.65),
              path(f'M {L+5} {T+17} L {BL+6} {B-16}','none',P['hot'],1.8,.6)
            ])
        elif material in ('wood','weave'):
            # Real woven/cardboard/wood faces with thickness, interior
            # shade and material grain. Front remains a cutaway so the
            # placed subject is visibly within the cavity.
            tan=palette('#B89C70' if material=='weave' else '#B79B75','wood')
            b[0]=path(b[0][0],tan['base'],tan['dark'],2,.58)
            b.insert(1,path(f'M {R} {T} L {R-side} {T+6} {BR-side} {B-7} {BR} {B} Z',tan['shade'],'none',0,.72))
            b.insert(2,path(f'M {L} {T} L {L+side} {T+6} {BL+side} {B-7} {BL} {B} Z',tan['mid'],'none',0,.55))
            if kind=='basket':
                # Alternating cross-weave is applied only inside the
                # actual basket wall, not to surrounding scene.
                for n in range(6):
                    yy=T+12+n*9
                    if yy>=B-6:break
                    frac=(yy-T)/(B-T);x1=L+(BL-L)*frac+2;x2=R+(BR-R)*frac-2
                    f.append(path(f'M {x1} {yy} Q {mid} {yy+4} {x2} {yy}','none',tan['shade'] if n%2 else tan['edge'],1.6,.8))
            else:
                f.extend([path(f'M {L+2} {T+15} L {BL+5} {B-12}','none',tan['edge'],.8,.9),path(f'M {R-2} {T+15} L {BR-5} {B-12}','none',tan['dark'],1,.6)])
            f.append(path(f'M {L} {T+1} Q {mid} {T+9} {R} {T+1}','none',tan['hot'],2.5,.95))
        c['base_port']=(mid,B+2)
        return c
    if kind=='jug':
        # The existing spout/outlet remains precisely fixed. Material
        # light is rendered as layered side planes along jug geometry.
        if material=='glass':
            b[1]=path(b[1][0],paint,P['ink'],1.4,.46)
        b.extend([
          path('M 74 25 L 88 13 L 91 21 L 79 37 V 83 Q 80 106 62 108 H 56 Q 70 102 70 83 Z',P['dark'],'none',0,.42 if material=='glass' else .83),
          path('M 21 36 Q 23 24 41 23 H 61 L 61 26 H 43 Q 29 28 27 41 V 82 Q 26 95 34 101 Q 23 98 22 83 Z',P['hot'],'none',0,.23 if material=='glass' else .57),
          path('M 28 96 Q 49 106 70 94 Q 70 104 62 108 H 37 Q 27 107 28 96 Z',P['shade'],'none',0,.7),
          path('M 65 18 L 87 14 L 84 19 L 68 23 Z',P['edge'],'none',0,.85),
          path('M 17 46 C 6 39 4 63 8 72','none',P['hot'],2,.66)
        ])
        f.extend([path('M 42 18 H 64 L 87 14','none',P['hot'],1.8,.94),path('M 19 36 V 83 Q 19 106 38 108','none',P['edge'],1.1,.85)])
        c['base_port']=(50,109);return c
    if kind=='bottle':
        b.extend([
          path('M 61 14 V 32 Q 73 36 75 48 V 106 Q 65 111 58 110 V 53 Q 58 43 55 37 V 14 Z',P['dark'],'none',0,.42),
          path('M 39 15 H 45 V 34 Q 34 41 33 50 V 100 L 29 96 V 48 Q 30 38 39 33 Z',P['hot'],'none',0,.3),
          path('M 38 16 Q 50 19 62 16 M 38 21 Q 50 24 62 21','none',P['edge'],1.1,.64),
        ])
        f.extend([path('M 27 103 Q 50 110 73 103 L 71 107 Q 50 113 29 107 Z',P['edge'],'none',0,.52),path('M 35 53 V 93','none','#E1F2ED',2.3,.46)])
        c['base_port']=(50,110);return c
    return c

def metal_housing(kind,base='#7295A7'):
    P=palette(base,'metal')
    if kind=='filter':
        # End caps, cylindrical chamber, separate inlet/outlet joints.
        # Interior filtration medium is unspecified and not fabricated.
        return [
          path('M 4 50 H 24 M 76 50 H 96','none',P['dark'],9,1),
          path('M 4 48 H 24 M 76 48 H 96','none',P['edge'],2.8,.9),
          path('M 18 44 H 25 V 56 H 18 Z M 75 44 H 82 V 56 H 75 Z',P['mid'],P['dark'],.9,1),
          path('M 23 26 Q 50 16 77 26 V 75 Q 50 87 23 75 Z',P['base'],P['ink'],1.7,1),
          path('M 62 24 Q 73 25 77 28 V 75 Q 68 80 62 81 Z',P['shade'],'none',0,1),
          path('M 24 26 Q 50 16 76 26 Q 50 36 24 26 Z',P['mid'],P['edge'],1.1,1),
          path('M 23 73 Q 50 83 77 73 L 76 77 Q 50 88 24 77 Z',P['dark'],P['edge'],.75,1),
          path('M 31 34 H 69 M 31 68 H 68','none',P['edge'],1.4,.85),
          path('M 31 37 V 65','none',P['hot'],2.2,.63),
          path('M 72 35 V 63','none',P['dark'],1.4,.66)]
    return [path('M 8 37 H 92 V 63 H 8 Z',P['base'],P['dark'],1.8,1),path('M 8 37 H 92 V 43 H 8 Z',P['hot'],'none',0,.68),path('M 8 57 H 92 V 63 H 8 Z',P['dark'],'none',0,.85),path('M 8 37 Q 18 50 8 63 M 92 37 Q 82 50 92 63','none',P['edge'],2,1)]

def table_asset(paint='#B99B72'):
    # Keep the exact y=57 support top of existing class, with material
    # planes, thickness and actual joined legs in native editable paths.
    P=palette(paint,'wood')
    return ('Table material geometry',(0,0,120,120),[
      path('M 26 65 H 34 V 109 H 26 Z M 86 65 H 94 V 109 H 86 Z',P['shade'],P['dark'],.9,1),
      path('M 31 65 H 36 V 107 H 31 Z M 91 65 H 96 V 107 H 91 Z',P['dark'],'none',0,1),
      path('M 27 87 H 93 V 92 H 27 Z',P['base'],P['shade'],1,1),
      path('M 22 54 L 29 48 H 98 V 57 H 22 Z',P['mid'],P['dark'],1,1),
      path('M 22 57 H 98 V 67 H 22 Z',P['base'],P['dark'],1,1),
      path('M 22 64 H 98 V 67 H 22 Z',P['shade'],'none',0,1),
      path('M 24 58 H 96','none',P['hot'],1.25,.92),
      path('M 27 61 Q 48 59 67 61 T 94 61','none',P['shade'],.55,.8),
      path('M 29 51 H 94','none',P['edge'],.65,.65),
      path('M 28 69 V 106 M 88 69 V 106','none',P['edge'],.65,.62)
    ])
def shelf_asset(paint='#B89E76'):
    P=palette(paint,'wood')
    return ('Shelf material geometry',(0,0,100,100),[
      path('M 16 44 H 24 V 80 H 16 Z M 76 44 H 84 V 80 H 76 Z',P['shade'],P['dark'],1,1),
      path('M 8 35 L 13 29 H 92 L 92 35 Z',P['mid'],P['dark'],1,1),
      path('M 8 35 H 92 V 44 H 8 Z',P['base'],P['dark'],1,1),
      path('M 8 41 H 92 V 44 H 8 Z',P['shade'],'none',0,1),
      path('M 11 36 H 89','none',P['hot'],1.2,.9),
      path('M 15 39 Q 36 38 57 39 T 87 39','none',P['shade'],.7,.75)])
def sphere_asset(paint):
    P=palette(paint,'sphere')
    return ('Spherical object material',(0,0,160,100),[
      path('M 80 11 A 39 39 0 1 1 80 89 A 39 39 0 1 1 80 11 Z',P['base'],P['dark'],.7,1),
      path('M 95 14 C 123 27 128 56 111 76 C 101 87 87 91 76 89 C 104 75 111 40 95 14 Z',P['shade'],'none',0,1),
      path('M 102 21 C 121 37 119 63 106 74 Q 87 92 67 87 C 97 84 119 48 102 21 Z',P['dark'],'none',0,.65),
      path('M 45 42 Q 50 20 70 18 Q 84 16 88 25 Q 65 25 53 49 Z',P['mid'],'none',0,.94),
      path('M 52 32 Q 59 21 72 21','none',P['hot'],3,.68),
      path('M 43 58 Q 79 86 117 58 M 80 11 Q 60 49 80 89','none',P['dark'],1.2,.73),
      path('M 44 59 Q 79 85 116 59','none',P['edge'],.55,.52)
    ])
def bridge_asset(old):
    # Existing geometry's y=65 deck contact port remains unchanged.
    # Add deck face, structural thickness, cable metallic highlights,
    # support perspective. No invented landscape/vehicles.
    label,view,paths=old
    P=palette('#789AA7','metal')
    enhanced=list(paths)+[
      path('M 5 67 H 155 V 73 H 5 Z',P['shade'],P['dark'],.7,1),
      path('M 5 65 H 155','none',P['edge'],1.3,1),
      path('M 27 22 H 30 V 87 H 27 Z M 129 22 H 132 V 87 H 129 Z',P['edge'],'none',0,.72),
      path('M 33 25 L 37 30 V 86 L 33 87 Z M 135 25 L 139 30 V 86 L 135 87 Z',P['dark'],'none',0,.75),
      path('M 29 22 Q 79 96 131 22','none',P['hot'],.65,.92),
      path('M 8 70 H 152','none',P['edge'],.55,.65)]
    return (label,view,enhanced)

def flat_paths(comp,box,paths):
    """Normalize paths to the actual physical rectangular viewBox.
    Only absolute M/L/H/V/C/Q/T/Z commands, with source-local geometry."""
    x,y,w,h=box;ar=w*comp.w/(h*comp.h)
    def transform(d):
        out=[]
        for m in re.finditer(r'([MLHVCSQTZ])([^MLHVCSQTZ]*)',d):
            op=m.group(1);nums=re.findall(r'[-+]?\d+(?:\.\d+)?',m.group(2))
            vals=[round(float(v)*ar,4) if op=='H' or op not in ('V','Z') and i%2==0 else float(v) for i,v in enumerate(nums)]
            out.append(op+(' '+' '.join(str(v) for v in vals) if vals else ''))
        return ' '.join(out)
    return (0,0,round(100*ar,4),100),[(transform(d),f,c,sw,o) for d,f,c,sw,o in paths]
def flat_layer(comp,label,box,paths):
    view,paths=flat_paths(comp,box,paths)
    return comp.vector(label,*box,paths,view=view)
def insert(comp,index,element):
    comp.layers.remove(element);comp.layers.insert(index,element);return element
def luminance(c):
    v=rgb(c)
    return sum(x*w for x,w in zip(v,(.2126,.7152,.0722))) if v else 30
def bg_palette(comp,kind):
    old=comp.bg;light=luminance(old)>145
    if light:return {'bg':'#EDEAE0','light':'#FDF6E9','mid':'#D0D9CE','shade':'#9EAFA7','plane':'#C3CABC','edge':'#F9F6EC','shadow':'#5B6C68'}
    if kind=='technical':return {'bg':'#132A34','light':'#36545A','mid':'#244650','shade':'#0C1C27','plane':'#25414A','edge':'#66878A','shadow':'#081520'}
    if kind=='environment':return {'bg':'#183337','light':'#476259','mid':'#2A4A47','shade':'#101F22','plane':'#294845','edge':'#718A79','shadow':'#0C2527'}
    if kind=='concept':return {'bg':'#18262F','light':'#3E4D52','mid':'#273E44','shade':'#0D1B24','plane':'#304751','edge':'#7D9392','shadow':'#080F16'}
    return {'bg':'#142734','light':'#3C5360','mid':'#283F4D','shade':'#0D1B26','plane':'#304652','edge':'#84999D','shadow':'#07131D'}

def ground_plane(comp,e,pal):
    # Existing source-grounded plane location is retained; extend its
    # surface to the bottom of frame so a vessel is never perched over
    # an isolated stripe. This is editorial grounding, not a new place.
    y=e['y'];h=100-y
    if h<5:return
    e['height']=round(h,5)
    box=(e['x'],y,e['width'],h)
    paths=[
      path('M 0 0 H 100 V 100 H 0 Z',pal['plane'],'none',0,1),
      path('M 0 0 H 100 V 52 Q 52 37 0 52 Z',pal['light'],'none',0,.16),
      path('M 0 0 H 100','none',pal['edge'],.35,.37),
    ]
    v,d=flat_paths(comp,box,paths)
    e['vectorForge']={'viewBox':list(v),'paths':[{'d':d,'fill':f,'stroke':c,'strokeWidth':w,'opacity':o} for d,f,c,w,o in d]}

def shadow_for(comp,e,pal,vessel=False):
    # Footprint is derived from the actual settled actor geometry. Keep
    # the actor transforms untouched; the shadow follows only its x
    # position, and its visibility evolves with real placement motion.
    tr=e.get('motionTracks',{});last=lambda k:tr.get(k,[{'value':e[k]}])[-1]['value']
    x,y,w,h=e['x'],e['y'],e['width'],e['height']
    ground=last('y')+h
    if vessel:ground=y+h*.925
    if ground<0 or ground>98:return None
    sw=w*(.72 if not vessel else .83);sh=sw*comp.w/comp.h*.135
    sh=max(.7,min(5,sh));off=(w-sw)/2
    box=(x+off,ground-sh*.55,sw,sh)
    e2=comp.vector('Editorial contact shadow · '+e['label'],*box,[
      path('M 50 0 C 78 0 100 4 100 8 C 100 12 78 16 50 16 C 22 16 0 12 0 8 C 0 4 22 0 50 0 Z',pal['shadow'],'none',0,.24),
      path('M 50 3 C 78 3 93 5 93 8 C 93 11 78 13 50 13 C 22 13 7 11 7 8 C 7 5 22 3 50 3 Z',pal['shadow'],'none',0,.42),
      path('M 50 6 C 70 6 80 7 80 8 C 80 9 70 10 50 10 C 30 10 20 9 20 8 C 20 7 30 6 50 6 Z',pal['shadow'],'none',0,.56)
    ],view=(0,0,100,16))
    motion={}
    if tr.get('x'):motion['x']=[{**k,'value':round(k['value']+off,6)} for k in tr['x']]
    if not vessel and tr.get('y'):
        first=tr['y'][0]['value'];end=tr['y'][-1]['value'];dist=abs(end-first)
        if dist>.4:
            motion['opacity']=[{**k,'value':round(max(.18,min(1,1-(abs(end-k['value'])/dist)*.82)),6)} for k in tr['y']]
    if 'opacity'not in motion and tr.get('opacity'):motion['opacity']=[dict(k) for k in tr['opacity']]
    if motion:e2['motionTracks']=motion
    e2['semanticVisualAnchor']=dict(e.get('semanticVisualAnchor') or {'sourceText':'','role':'context'})
    if e.get('semanticVisualTiming'):e2['semanticVisualTiming']=dict(e['semanticVisualTiming'])
    return e2

def apply(comp,record):
    """Final Default-only visual design. Return a bounded trace record.
    Does not change original source layers' positions/timings (except
    ground plane expansion; that plane has no source action)."""
    if not record:return None
    kind=record.get('type','fallback')
    if kind=='semantic_abstention' or not record.get('rendered') and kind!='concept':return None
    # Only a real authored diagram or physical scene gets this lighting,
    # never an unresolved/literal real-media slot.
    have=any(e.get('vectorForge') and (e.get('reservedMedia') or e['label'].startswith(('Pictorial concept','Concept node','Director concept topology','IR ','Typed flow component','World actor','Context scenery ·'))) for e in comp.layers)
    if not have and kind=='position_scale':have=any(e['label'].startswith(('Context scenery · Measurement shaft','Context scenery · Source measurement track')) for e in comp.layers)
    if not have:return None
    physical=kind.startswith('semantic_') and kind not in ('semantic_transport',) or kind in ('world_contact','world_traverse')
    environment=any(e['label'].startswith('Context scenery · Shared environmental plane') or e['label'].startswith('Context scenery · Source water') for e in comp.layers)
    group='concept' if kind=='concept' else 'technical' if kind in ('semantic_transport','world_transfer','process','predicate','sequence_flow') else 'environment' if environment else 'physical'
    pal=bg_palette(comp,group);comp.bg=pal['bg']
    # Common upper-left area-light field with no arbitrary stars, grids
    # or unrelated scenery. All broad tonal planes are editable and under
    # the actual source layers, visually unifying scene depth.
    b=flat_layer(comp,'Editorial stage · coherent area lighting',(0,0,100,100),[
       path('M 0 0 H 100 V 100 H 0 Z',pal['bg'],'none',0,1),
       path('M 0 0 H 100 V 35 C 78 60 32 76 0 62 Z',pal['light'],'none',0,.10),
       path('M 0 0 H 80 C 55 37 25 48 0 44 Z',pal['light'],'none',0,.075),
       path('M 0 0 H 48 C 37 21 18 35 0 31 Z',pal['light'],'none',0,.065),
       path('M 0 100 V 91 C 36 85 77 72 100 58 V 100 Z',pal['shade'],'none',0,.14),
    ])
    insert(comp,0,b)
    grounds=0;shadows=0
    for e in list(comp.layers):
        if e['label'].startswith(('Context scenery · Shared vessel plane','Context scenery · Container support plane','Context scenery · Grounded table plane')):
            ground_plane(comp,e,pal);grounds+=1
    if physical:
        for e in list(comp.layers):
            label=e['label']
            # Content within a vessel is not resting on external floor;
            # only physical support actors and grounded vessel bodies.
            is_actor=label.startswith(('IR actor ·','World actor ·'))
            is_vessel=label.startswith(('Context scenery · Receiving vessel ·','Context scenery · Container ·'))
            if not (is_actor or is_vessel) or not e.get('vectorForge'):continue
            shadow=shadow_for(comp,e,pal,vessel=is_vessel)
            if shadow:insert(comp,comp.layers.index(e),shadow);shadows+=1
    return {'version':1,'artDirection':group,'componentGrounds':grounds,'contactShadows':shadows}
