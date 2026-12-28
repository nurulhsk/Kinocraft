"""Native illustration asset contract v1. All geometry authored locally.
No semantic parsing here: source ownership must already be established.
A whole asset is a collection of parts in intrinsic coordinates. Static
parts can flatten into editable paths; dynamic actors compile to independent
native layers with explicit centers, ports, and deterministic transform tracks.
"""
from math import pi,isfinite
from copy import deepcopy
from pathlib import Path
import re,unicodedata
SCHEMA=1
REGISTRY={}
def P(d,f,s='none',w=0,o=1):return (d,f,s,w,o)
def part(id,role,paths,bounds=None,pivot=None,action=None,material=None):
    return dict(id=id,role=role,paths=paths,bounds=bounds,pivot=pivot,action=action,material=material)
def port(id,kind,position,normal=(0,-1),medium=None):
    return dict(id=id,kind=kind,position=position,normal=normal,medium=medium)
def asset(id,aliases,view,parts,ports,affordances,component=None):
    obj=dict(schemaVersion=SCHEMA,id=id,aliases=aliases,view=view,parts=parts,ports=ports,affordances=affordances,component=component)
    validate(obj);REGISTRY[id]=obj;return obj
def normalize(s):return ' '.join(unicodedata.normalize('NFC',s).casefold().split())
def validate(a):
    w,h=a['view'][2:]
    assert a['view'][:2]==(0,0) and w>0 and h>0
    ids=set()
    for p in a['parts']:
        assert p['id'] not in ids and p['paths'] and len(p['paths'])<=64;ids.add(p['id'])
        if p['bounds']:
            x,y,bw,bh=p['bounds'];assert x>=0 and y>=0 and bw>0 and bh>0 and x+bw<=w and y+bh<=h
        if p['action']=='roll':
            x,y,bw,bh=p['bounds'];assert bw==bh and p['pivot']==(x+bw/2,y+bh/2)
        for d,f,s,sw,o in p['paths']:
            assert d.startswith('M') and 0<=o<=1 and sw>=0
            assert all(x=='none' or re.fullmatch('#[0-9a-fA-F]{6}',x) for x in (f,s)),(a['id'],p['id'],f,s)
    assert sum(len(p['paths']) for p in a['parts'])<=64
    pids=set()
    for p in a['ports']:
        x,y=p['position'];assert 0<=x<=w and 0<=y<=h and p['id'] not in pids;pids.add(p['id'])
    assert all(x in ('translate','roll','rest','contain','pour','transport','support') for x in a['affordances'])
def circle(cx,cy,r):
    return f'M {cx-r} {cy} A {r} {r} 0 1 1 {cx+r} {cy} A {r} {r} 0 1 1 {cx-r} {cy} Z'
def wheel(id,cx,cy,r,material='rubber'):
    # Explicit centered bounds let the native renderer rotate without
    # steering the whole asset. Asymmetric hub details reveal motion.
    d=r*.57;k=r*.2
    paths=[P(circle(cx,cy,r),'#202B2C','#101D22',1.1),P(circle(cx,cy,r*.84),'#394A49','#526160',.9),
      P(circle(cx,cy,d),'#C0C5B2','#15292D',1.1),
      P(f'M {cx-d} {cy} H {cx+d} M {cx} {cy-d} V {cy+d} M {cx-d*.69} {cy-d*.69} L {cx+d*.69} {cy+d*.69} M {cx-d*.69} {cy+d*.69} L {cx+d*.69} {cy-d*.69}','none','#4B6867',1.4),
      P(circle(cx,cy,k),'#607B76','#233F43',.8),
      P(f'M {cx-r*.69} {cy-r*.56} Q {cx-r*.25} {cy-r*.83} {cx+r*.21} {cy-r*.8}','none','#83948C',1.4,.76)]
    return part(id,'rotating wheel',paths,(cx-r-1,cy-r-1,2*r+2,2*r+2),(cx,cy),'roll',material)
def shade_poly(d,f,s='#233E43',w=1):return P(d,f,s,w)
# AGRICULTURE — compact orchard tractor; major parts are independently
# editable and wheel geometry is deliberately non-identical by axle.
asset('orchard-tractor',['tractor','farm tractor','orchard tractor'],(0,0,180,104),[
 part('chassis','structure',[
 P('M 17 60 H 167 L 172 75 H 18 Z','#364E49','#1C3435',1.4),
 P('M 30 63 H 160 V 67 H 30 Z','#87A38A'),
 P('M 36 76 H 161 V 82 H 36 Z','#203938'),
 P('M 47 70 H 73 V 76 H 47 Z','#B4C4A0')],material='steel'),
 part('engine','engine hood',[
 P('M 86 33 H 153 Q 164 34 165 45 L 161 62 H 87 Z','#A99B4D','#514F2C',1.5),
 P('M 89 33 H 153 Q 160 34 162 40 H 89 Z','#CEBC6A'),
 P('M 91 52 H 160 V 62 H 91 Z','#7D7239'),
 P('M 145 40 H 160 V 56 H 145 Z','#425557','#202F35',1),
 P('M 149 43 V 53 M 153 43 V 53 M 157 43 V 53','none','#91A49E',1),
 P('M 107 34 V 15 H 114 V 33','#40544D','#233A3D',1),
 P('M 105 14 H 117 V 18 H 105 Z','#798D80')],material='painted metal'),
 part('cab','operator cabin',[
 P('M 40 19 H 79 L 92 57 H 32 Z','#596D62','#223C3E',1.5),
 P('M 42 24 H 61 V 47 H 36 Z','#A5CDCB','#2A494C',1),
 P('M 65 24 H 77 L 87 47 H 65 Z','#8EB5BF','#2A494C',1),
 P('M 27 14 H 85 L 90 20 H 26 Z','#BCAC5E','#405246',1),
 P('M 50 48 H 79 V 61 H 50 Z','#3B4B47'),
 P('M 40 25 L 61 42 V 25 Z','#DCE0BC','none',0,.29),
 P('M 30 61 H 91','none','#A1A382',2)],material='glass and metal'),
 wheel('rear-wheel',54,77,25),wheel('front-wheel',145,86,15)
],[port('ground','contact',(90,102)),port('tow','mechanical',(18,72),(-1,0))],('translate','roll','rest'))
# LOGISTICS — hand trolley physically has separate frame, carrier platform
# and wheels. No cargo is drawn unless source explicitly provides it.
asset('hand-trolley',['trolley','hand trolley','handcart','hand cart'],(0,0,152,106),[
 part('frame','structure',[
 P('M 19 79 L 45 79 106 17 115 21 57 87 H 20 Z','#587E82','#244248',1.4),
 P('M 105 16 L 133 8 137 14 114 25 Z','#597267','#223C40',1),
 P('M 129 9 L 142 7 144 13 135 17 Z','#C5A46E','#594C38',1),
 P('M 26 73 H 111 L 131 82 H 33 Z','#C38E51','#644E37',1.3),
 P('M 33 82 H 130 V 89 H 33 Z','#8E643C','#564435',1),
 P('M 36 75 H 108 M 46 78 H 119','none','#E3BF82',1.1)],material='wood and steel'),
 wheel('rear-wheel',47,87,17),wheel('front-wheel',113,91,13)
],[port('ground','contact',(76,105)),port('payload-deck','support',(80,74))],('translate','roll','rest','support'))
# AGRICULTURE / WORKSITE — wheelbarrow has a distinct single wheel,
# real open tray and payload support. Empty unless narration names cargo.
asset('wheelbarrow',['wheelbarrow'],(0,0,168,100),[
 part('frame','tub frame',[
 P('M 18 71 H 68 L 150 42 154 48 70 79 H 18 Z','#697F72','#334B45',1.4),
 P('M 81 72 L 95 96 H 105 L 94 75 Z','#475D55','#304642',1),
 P('M 148 41 L 165 36 V 43 L 151 49 Z','#B99462','#615340',1)],material='steel'),
 part('tray','open tray',[
 P('M 10 28 L 35 20 H 120 L 147 35 125 67 H 46 Z','#2E4D50','#1E353B',1.5),
 P('M 12 29 L 38 24 H 118 L 141 34 113 43 H 40 Z','#A3B2A1','#688980',1.1),
 P('M 12 29 L 40 44 H 139 L 125 66 H 46 Z','#759B92','#3E6864',1.4),
 P('M 40 47 H 133 L 125 60 H 47 Z','#557E78'),
 P('M 15 29 L 40 44 H 139','none','#D0D7B7',1.6),
 P('M 54 49 L 58 58 M 82 49 L 84 61 M 112 48 L 109 61','none','#8FB0A0',.9)],material='metal'),
 wheel('wheel',49,76,22)
],[port('ground','contact',(49,99)),port('payload-tray','support',(78,39))],('translate','roll','rest','support'))
# WATER TRANSPORT — wooden canoe and distinct undeployed sailboat; use
# only exact boat class, no generic motor vessel substitution.
asset('wooden-canoe',['canoe','wooden canoe'],(0,0,182,62),[
 part('hull','wood hull',[
 P('M 5 19 Q 41 31 93 30 Q 145 30 177 17 Q 154 48 100 58 Q 47 56 5 19 Z','#A56B46','#49392D',1.8),
 P('M 7 19 Q 92 5 177 17 Q 151 33 94 35 Q 46 34 7 19 Z','#674F41','#483C31',1.2),
 P('M 18 20 Q 92 12 163 18 Q 116 29 94 29 Q 49 28 18 20 Z','#BA9061'),
 P('M 14 27 Q 90 50 167 24 M 23 34 Q 91 52 158 32','none','#6A4C35',1.1),
 P('M 11 21 Q 90 39 172 20','none','#D7B67B',2),
 P('M 43 22 L 58 18 72 27 58 29 Z M 111 24 L 123 17 135 22 124 28 Z','#D6B07B','#614931',.9)],material='wood')
],[port('waterline','contact',(91,56))],('translate','rest'))
asset('sailboat',['sailboat','sailing boat'],(0,0,154,130),[
 part('hull','hull',[
 P('M 6 102 H 149 L 127 122 Q 78 132 29 121 Z','#B16B43','#4C4136',1.4),
 P('M 8 102 H 146 L 137 108 H 17 Z','#DAC392'),
 P('M 27 119 Q 75 130 130 117','none','#6C4F3A',1.5),
 P('M 38 95 H 97 L 108 102 H 30 Z','#D6C3A2','#534B40',1)],material='wood'),
 part('mast','support',[
 P('M 72 7 H 76 V 102 H 72 Z','#765D42','#473B2D',1),
 P('M 76 99 L 138 15 M 75 9 L 11 100','none','#B8C3BA',.8)],material='wood and rope'),
 part('sails','textile sail',[
 P('M 69 10 Q 49 45 13 93 H 69 Z','#DBD5BB','#A49C85',1.1),
 P('M 69 18 Q 55 64 21 88 Q 48 76 69 76 Z','#B7C6BA'),
 P('M 80 26 L 134 91 H 80 Z','#E7D9AE','#A99977',1.1),
 P('M 80 36 L 125 87 H 80 Z','#C2BC9E'),
 P('M 70 8 H 97 L 88 15 H 73 Z','#B36547')],material='fabric')
],[port('waterline','contact',(77,126))],('translate','rest'))
# SCIENCE — polished microscope optical components; never claim
# magnification or internal sample unmentioned by source.
asset('microscope',['microscope','optical microscope'],(0,0,112,132),[
 part('base','support base',[
 P('M 24 110 H 88 L 104 123 95 130 H 15 L 7 121 Z','#466D73','#223C43',1.5),
 P('M 13 120 H 98 L 104 123 H 7 Z','#86A8A7'),
 P('M 9 123 H 101 L 95 130 H 15 Z','#2B4C56')],material='painted metal'),
 part('arm','focus arm',[
 P('M 72 47 C 104 56 106 88 84 112 L 61 112 Q 87 91 82 70 L 64 57 Z','#6D959A','#31515B',1.5),
 P('M 82 54 Q 103 76 84 103 L 76 103 Q 89 80 78 63 Z','#A2BCB8'),
 P('M 85 65 A 11 11 0 1 1 85 87 A 11 11 0 1 1 85 65 Z','#324E56','#C3D3C8',1),
 P('M 85 69 A 7 7 0 1 1 85 83 A 7 7 0 1 1 85 69 Z','#94B0AD')],material='metal'),
 part('optics','optical head',[
 P('M 25 7 L 42 1 72 38 57 51 Z','#415C67','#253F47',1.1),
 P('M 24 5 L 40 0 48 10 31 17 Z','#303B3F','#172D34',1),
 P('M 40 22 L 48 18 68 40 61 45 Z','#7DA0A5'),
 P('M 49 48 L 72 39 83 53 60 65 Z','#B1C0B5','#34515A',1),
 P('M 58 62 H 66 V 80 H 58 Z M 72 59 L 80 57 86 70 79 73 Z','#425C64','#233E49',.8),
 P('M 58 77 H 66 V 81 H 58 Z','#D4C583')],material='optical glass and alloy'),
 part('stage','specimen stage',[
 P('M 22 87 H 77 L 91 94 H 35 Z','#B4C0B5','#405D62',1),
 P('M 35 94 H 91 V 100 H 35 Z','#3B6269','#2C4E59',1),
 P('M 45 91 H 68','none','#567980',1),
 P('M 44 88 L 52 88 M 67 89 H 76','none','#DBD6BF',1.2)],material='metal')
],[port('base','contact',(56,130)),port('specimen','support',(60,92))],('rest','support'))
# TECHNOLOGY — open laptop, exact physical shell, no unsupported UI text.
asset('laptop',['laptop','notebook computer'],(0,0,162,108),[
 part('display','screen and bezel',[
 P('M 23 5 H 135 Q 141 4 142 12 L 149 78 H 14 L 17 13 Q 18 7 23 5 Z','#3C595F','#1B343D',1.3),
 P('M 27 12 H 132 L 138 70 H 24 Z','#426C7A','#9DB6B4',.7),
 P('M 27 12 H 132 L 24 70 Z','#9AB8BB','none',0,.25),
 P('M 76 8 H 82','none','#B6C9BB',1),
 P('M 17 75 H 147','none','#9CB0A5',1.2)],material='glass and metal'),
 part('base','keyboard chassis',[
 P('M 14 79 H 149 L 160 97 151 105 H 11 L 2 96 Z','#A0B4B1','#39545A',1.1),
 P('M 22 82 H 139 L 147 92 H 14 Z','#465E64','#243D46',1),
 P('M 25 84 H 138 M 21 87 H 141 M 18 90 H 143 M 38 82 L 34 92 M 53 82 L 51 92 M 68 82 V 92 M 83 82 V 92 M 98 82 L 100 92 M 113 82 L 117 92 M 128 82 L 134 92','none','#A6BDB5',.8),
 P('M 56 94 H 103 L 106 99 H 53 Z','#7A9799','#526D6D',.65),
 P('M 3 97 H 159 L 151 105 H 11 Z','#647E7F'),
 P('M 59 101 H 101','none','#C3D4C7',1)],material='metal and polymer')
],[port('base','contact',(81,105))],('rest','support'))
# INDUSTRIAL fluid component — horizontal pump housing, intentional port
# semantics; no impeller animation unless source separately asserts it.
asset('centrifugal-pump',['pump','water pump','centrifugal pump','liquid circulator'],(0,0,148,96),[
 part('foundation','foundation',[
 P('M 12 77 H 132 L 141 87 132 94 H 8 L 3 86 Z','#617C7A','#28484C',1),
 P('M 9 84 H 135','none','#A8B9AD',1.3)],material='metal'),
 part('motor','motor housing',[
 P('M 12 29 H 65 Q 75 29 75 39 V 66 Q 75 76 65 76 H 12 Z','#628C91','#2F535B',1.4),
 P('M 13 30 H 65 L 70 36 H 13 Z','#95B4AF'),
 P('M 17 41 H 64 M 17 49 H 64 M 17 57 H 64 M 17 65 H 64','none','#2F5963',1.8),
 P('M 8 35 H 16 V 71 H 8 Z','#405F66','#233F47',1),
 P('M 34 23 H 52 V 29 H 34 Z','#BCCDC2','#4C6D70',1)],material='painted metal'),
 part('volute','pump housing',[
 P('M 72 53 C 72 29 89 19 106 21 Q 138 22 137 48 Q 134 76 109 80 Q 81 85 72 61 Z','#B98757','#704D3B',1.7),
 P('M 80 51 C 83 34 103 30 115 37 Q 129 46 121 62 Q 111 74 97 68 Q 84 63 80 51 Z','#E0B986','#906B4E',1.2),
 P('M 97 39 A 14 14 0 1 1 97 67 A 14 14 0 1 1 97 39 Z','#7C9C99','#466362',1.2),
 P('M 95 41 H 106 V 64 H 95 Z','#9DB2A8'),
 P('M 126 39 H 147 V 54 H 129 Z','#60888B','#3D5A5D',1.2),
 P('M 141 36 H 147 V 57 H 141 Z','#B6C7B9','#54736F',1),
 P('M 105 3 H 120 V 24 H 105 Z','#6B9090','#3E6264',1.3),
 P('M 101 2 H 124 V 8 H 101 Z','#B1C1B5','#537573',1)],material='metal')
],[port('inlet','flow-in',(147,46),(1,0),'liquid'),port('outlet','flow-out',(112,3),(0,-1),'liquid'),port('ground','contact',(74,94))],('transport','rest'),{'inlet':(147,46),'outlet':(112,3)})
# LAB glassware cutaway contract. Component carries actual open mouth
# and bounded fill cavity, not arbitrary plumbing endpoints.
flask_back=[
 P('M 42 8 H 67 V 42 L 98 102 Q 102 114 90 118 H 19 Q 6 114 9 103 L 42 42 Z','#5D8C92','#ABC7C1',1.5,.52),
 P('M 43 10 Q 55 4 66 10 Q 55 16 43 10 Z','#294A56','#B6D1C9',1.4),
 P('M 50 13 V 43 L 18 105 Q 14 110 22 115 H 33 L 56 42 V 13 Z','#D4DED0','none',0,.24),
 P('M 66 42 L 97 102 Q 102 114 90 118 H 80 Q 92 108 87 99 L 61 43 Z','#335C68','none',0,.66)]
flask_front=[
 P('M 42 8 H 67 V 42 L 98 102 Q 102 114 90 118 H 19 Q 6 114 9 103 L 42 42 Z','none','#B4D1CC',1.65),
 P('M 40 8 Q 54 3 69 8 V 13 Q 54 18 40 13 Z','#A8CBC6','#365D69',1),
 P('M 44 10 Q 55 6 65 10','none','#35535D',1),
 P('M 64 69 H 74 M 67 81 H 81 M 73 94 H 86','none','#DAE2D2',1.2,.77),
 P('M 20 103 Q 19 110 27 111','none','#EFF1D9',1.5,.7)]
asset('conical-flask',['conical flask','laboratory flask','erlenmeyer flask'],(0,0,110,121),[
 part('glass-cavity','back cavity',flask_back,material='glass'),
 part('rim-and-marks','glass front',flask_front,material='glass')
],[port('mouth','flow-in',(55,10),(0,-1),'liquid'),port('mouth-out','flow-out',(65,10),(0,-1),'liquid'),port('ground','contact',(55,118))],('contain','pour','rest'),
 {'mouth':(55,10),'outlet':(65,10),'cavity':(36,17,74,91,53,111),'back':flask_back,'front':flask_front})
tube_back=[
 P('M 21 8 H 56 V 97 Q 56 120 38 123 Q 20 121 20 97 Z','#699AA4','#ADCBC3',1.4,.48),
 P('M 22 9 Q 38 2 55 9 Q 38 15 22 9 Z','#274A59','#BCCDC3',1.2),
 P('M 24 15 H 31 V 102 Q 31 114 37 118 Q 25 114 24 98 Z','#D9E7D8','none',0,.26),
 P('M 53 16 V 96 Q 53 114 41 119 Q 49 107 48 98 V 16 Z','#365F6C','none',0,.64)]
tube_front=[
 P('M 20 8 H 56 V 97 Q 56 120 38 123 Q 20 121 20 97 Z','none','#BCD5CC',1.65),
 P('M 18 7 Q 38 2 58 7 V 13 Q 38 18 18 13 Z','#A4C8C4','#49717C',1),
 P('M 21 9 Q 38 5 55 9','none','#34545E',1),
 P('M 46 38 H 55 M 46 53 H 55 M 46 68 H 55 M 46 83 H 55','none','#E3E8D4',1.1,.75)]
asset('test-tube',['test tube','laboratory test tube'],(0,0,77,126),[
 part('glass-cavity','back cavity',tube_back,material='glass'),
 part('rim-and-marks','glass front',tube_front,material='glass')
],[port('mouth','flow-in',(38,9),(0,-1),'liquid'),port('mouth-out','flow-out',(55,9),(0,-1),'liquid'),port('base','contact',(38,123))],('contain','pour','rest'),
 {'mouth':(38,9),'outlet':(55,9),'cavity':(25,27,51,49,18,110),'back':tube_back,'front':tube_front})
# Registry lookup is exact authored alias only. Semantic parser remains
# unchanged; supported literal material/color modifiers may be handled by
# caller, but no fuzzy substring or neighboring object substitution.
# Domain authorship is separate from generic registry/compiler.
from importlib.util import spec_from_file_location,module_from_spec
_domain_spec=spec_from_file_location("pulse_domain_assets",Path(__file__).with_name("pulse_domain_assets.py"))
_domain=module_from_spec(_domain_spec);_domain_spec.loader.exec_module(_domain)
_domain.extend(asset,part,port,P,circle)
ALIASES={normalize(x):a['id'] for a in REGISTRY.values() for x in a['aliases']}
def lookup(phrase):
    phrase=normalize(phrase)
    for prefix in ('a ','an ','the ','this ','that ','একটি ','একটা ','एक '):
        if phrase.startswith(prefix):phrase=phrase[len(prefix):];break
    key=ALIASES.get(phrase)
    return REGISTRY.get(key)
def art(a):return (a['id'].replace('-',' ').title()+' native illustration',a['view'],[p for part in a['parts'] for p in part['paths']])
def port_by(a,kind):return next((p for p in a['ports'] if p['kind']==kind),None)
def component(a):
    if not a['component']:return None
    c=deepcopy(a['component'])
    if 'cavity' in c:c.update(kind=a['id'],identity=a['id'],view=a['view'],base_port=port_by(a,'contact')['position'])
    return c
def record(a,instance,source,part_id,role,whole=False):
    r={'schemaVersion':SCHEMA,'assetId':a['id'],'instanceId':instance,'sourceText':source,'partId':part_id,'role':role}
    if whole:r.update({'viewBox':a['view'],'ports':a['ports'],'affordances':a['affordances'],'parts':[dict(id=p['id'],role=p['role'],bounds=p['bounds'],pivot=p['pivot'],material=p['material'],action=p['action']) for p in a['parts']]})
    return r
def bind_flat(e,a,source):
    # Native vector paths remain editable; attach authored semantic part
    # identities to static illustrations and port-connected objects.
    e['nativeRig']=record(a,e['id']+'-rig',source,'whole','flattened asset',True)
    return e
def articulated(comp,e,a,source):
    """Compile existing actor animation (position/timing is authoritative).
    Each part becomes its own editable path layer. Wheels rotate by real
    translation/radius, synchronized to the root x track. No source-level
    motion is invented; parts without a typed affordance share translation.
    """
    if not a or not a['parts']:return e
    instance=e['id']+'-rig';body=a['parts'][0];x,y,w,h=[e[k] for k in ('x','y','width','height')]
    vw,vh=a['view'][2:];tracks=deepcopy(e.get('motionTracks',{}));meta=deepcopy(e.get('semanticVisualTiming'));anchor=deepcopy(e.get('semanticVisualAnchor'))
    # All parts use root intrinsic coordinates. Role/part identities are
    # attached to all layers; the first structure owns logical media slot.
    e['vectorForge']['paths']=[dict(d=d,fill=f,stroke=s,strokeWidth=sw,opacity=o) for d,f,s,sw,o in body['paths']]
    e['nativeRig']=record(a,instance,source,body['id'],body['role'],True)
    for part in a['parts'][1:]:
        px,py,pw,ph=part['bounds'] or (0,0,vw,vh)
        ox,oy=px/vw*w,py/vh*h
        layer=comp.vector('IR rig part · '+part['id']+' · '+source,x+ox,y+oy,pw/vw*w,ph/vh*h,part['paths'],view=(px,py,pw,ph))
        layer['nativeRig']=record(a,instance,source,part['id'],part['role'])
        if meta:layer['semanticVisualTiming']=deepcopy(meta)
        if anchor:layer['semanticVisualAnchor']=deepcopy(anchor)
        ch=deepcopy(tracks)
        # Root and part geometry are independent. Translation is applied
        # identically in stage space; no whole asset rotation is assumed.
        for axis,offset in [('x',ox),('y',oy)]:
            if axis in ch:ch[axis]=[{**k,'value':round(k['value']+offset,6)} for k in ch[axis]]
        if part['action']=='roll' and 'roll' in a['affordances'] and tracks.get('x'):
            radius=(pw/2-1)/vw*w*comp.w/100
            start=tracks['x'][0]['value']
            ch['rotation']=[{**k,'value':round((k['value']-start)*comp.w/100/max(.01,radius)*180/pi,5)} for k in tracks['x']]
        layer['motionTracks']=ch
    return e
def flow_normal(a,direction):
    p=port_by(a,'flow-in' if direction=='in' else 'flow-out') if a else None
    return p['normal'] if p else None
def route_ports(start,end,start_normal,end_normal,source_box,dest_box,obstacles,margin=1.3):
    """Orthogonal port-aware route via bounded visibility grid. Endpoint
    leads honor authored direction; interior route avoids all component
    rectangles. Returns None if no route fits, not an invented connection.
    """
    import heapq
    def bounds(b):
        x,y,w,h=b;return (x,y,x+w,y+h)
    def lead(p,normal,box):
        x,y=p;a,b,c,d=bounds(box);dx,dy=normal
        return (max(0,a-margin) if dx<0 else min(100,c+margin) if dx>0 else x,
                max(0,b-margin) if dy<0 else min(100,d+margin) if dy>0 else y)
    a=lead(start,start_normal,source_box);b=lead(end,end_normal,dest_box)
    rects=[bounds(x) for x in obstacles]
    def contains(p):
        return any(l+1e-5<p[0]<r-1e-5 and t+1e-5<p[1]<d-1e-5 for l,t,r,d in rects)
    def clear(p,q):
        if p[0]==q[0]:
            return not any(l+1e-5<p[0]<r-1e-5 and max(min(p[1],q[1]),t)<min(max(p[1],q[1]),d)-1e-5 for l,t,r,d in rects)
        if p[1]==q[1]:
            return not any(t+1e-5<p[1]<d-1e-5 and max(min(p[0],q[0]),l)<min(max(p[0],q[0]),r)-1e-5 for l,t,r,d in rects)
        return False
    xs={a[0],b[0],1.,99.};ys={a[1],b[1],1.,84.}
    for l,t,r,d in rects:
        xs.update((max(0,l-margin),min(100,r+margin)));ys.update((max(0,t-margin),min(84,d+margin)))
    xs=sorted(xs);ys=sorted(ys);source=(xs.index(a[0]),ys.index(a[1]));goal=(xs.index(b[0]),ys.index(b[1]))
    def xy(k):return xs[k[0]],ys[k[1]]
    if contains(a) or contains(b):return None
    heap=[(0,source,None)];best={(source,None):0};parent={};done=None
    while heap:
        cost,cur,prev_axis=heapq.heappop(heap)
        if cur==goal:done=(cur,prev_axis);break
        if cost>best.get((cur,prev_axis),1e9):continue
        for dx,dy,axis in ((1,0,0),(-1,0,0),(0,1,1),(0,-1,1)):
            nxt=cur[0]+dx,cur[1]+dy
            if not (0<=nxt[0]<len(xs) and 0<=nxt[1]<len(ys)):continue
            p,q=xy(cur),xy(nxt)
            if contains(q) or not clear(p,q):continue
            nc=cost+abs(p[0]-q[0])+abs(p[1]-q[1])+(1.8 if prev_axis is not None and prev_axis!=axis else 0)
            state=(nxt,axis)
            if nc<best.get(state,1e9):best[state]=nc;parent[state]=(cur,prev_axis);heapq.heappush(heap,(nc,nxt,axis))
    if done is None:return None
    route=[]
    while done:
        route.append(xy(done[0]));done=parent.get(done)
    pts=[start]+list(reversed(route))+[end];clean=[]
    for p in pts:
        if clean and p==clean[-1]:continue
        if len(clean)>=2 and (clean[-2][0]==clean[-1][0]==p[0] or clean[-2][1]==clean[-1][1]==p[1]):clean[-1]=p
        else:clean.append(p)
    return clean
