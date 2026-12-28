"""Source-owned registry staging when no executable event fits.
No fuzzy noun matching, no motion assertions from approximate graph nodes.
New authored domains only; the previous modes and legacy paths are frozen.
"""
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
import re
_spec=spec_from_file_location('pulse_asset_rig',Path(__file__).with_name('pulse_asset_rig.py'))
rig=module_from_spec(_spec);_spec.loader.exec_module(rig)
DOMAIN=set(list(rig.REGISTRY)[10:])
def exact(s,phrase):
    return bool(re.search(r'(?<!\w)'+re.escape(phrase)+r'(?!\w)',s,re.I))
def plan(scene,g):
    if not g or not g.get('asserted'):return None
    text=scene['caption']
    # Questions, counterfactual and explicit negative physical statements
    # retain existing text/abstention treatments.
    if re.search(r'[?？]|\b(?:if|would|might|not|never|pretend|imagine)\b',text,re.I):return None
    owned=[]
    for node in g['nodes'].values():
        if node.get('confidence')!='syntax':continue
        # Whole node phrase only. A malformed broad span can be used as
        # text by the legacy reader, not promoted to a literal illustration.
        phrase=node.get('text','')
        candidates=[phrase]
        if not rig.lookup(phrase):
            # A validated coordinated noun phrase can name multiple exact
            # native assets. Admit only when all members are literal registry
            # entries, never truncate a malformed/unknown broad action span.
            parts=re.split(r'\s+and\s+',phrase,flags=re.I)
            if len(parts)>1 and all(rig.lookup(x) for x in parts):candidates=parts
        for item in candidates:
            a=rig.lookup(item)
            if not a or a['id'] not in DOMAIN or not exact(text,item):continue
            if any(x['asset']['id']==a['id'] for x in owned):continue
            owned.append({'asset':a,'source':item,'node':node.get('id'),'start':node.get('start',0)+phrase.index(item),'role':node.get('role')})
    if not owned:return None
    # In a multi-part graph only use interrelated exact owners. Without
    # a reliable link, select the first focal participant and do not
    # manufacture an unrelated composite as a "scene".
    owned.sort(key=lambda p:p['start'])
    focal=owned[0]
    related=[]
    for p in owned[1:]:
        edge=next((e for e in g['edges'] if {e.get('from'),e.get('to')}=={focal['node'],p['node']}),None)
        action=next((a for a in g['actions'] if {a.get('actorId'),a.get('patientId')}=={focal['node'],p['node']}),None)
        if edge or action or focal["node"]==p["node"]:related.append(p)
    return {'type':'native_asset_stage','focal':focal,'related':related[:2],'unlinked':[x['source'] for x in owned if x is not focal and x not in related],'mode':'static-source-owned'}
def render(comp,plan,world):
    if not plan:return False
    old=list(comp.layers);focal=plan['focal'];others=plan['related'];actors=[focal]+others
    previous_static=set(getattr(comp,'director_static',set()));comp.director_static=set(previous_static)
    try:
        # Reserve one large focal lane, each supporting explicitly linked
        # participant a smaller spatially separate lane; no extraneous
        # arrows, abstract decorations or duplicated sentence.
        if not others:lanes=[(9,5,82,78)]
        elif comp.wide:
            lanes=[(4,5,57,77)]+[(65,5,31,36),(65,47,31,34)][:len(others)]
            if len(others)==1:lanes[1]=(64,17,32,54)
        else:
            lanes=[(6,4,88,45)]+[(3,54,45,29),(52,54,45,29)][:len(others)]
            if len(others)==1:lanes[1]=(19,52,62,32)
        for p,lane in zip(actors,lanes):
            a=p['asset'];name,view,paths=rig.art(a);box=world.fit(comp,{'art':(name,view,paths)},lane)
            e=comp.vector('Native focal asset · '+p['source'] if p is focal else 'Native related asset · '+p['source'],*box,paths,view=view,reservedMedia={'kind':'image','subject':a['id'],'sourceText':p['source']})
            rig.bind_flat(e,a,p['source']);world.stable(comp,e,p['source'])
            comp.director_static.add(p['source'].casefold())
            if p is not focal:comp.enter(e,p['source'],dy=0,scale=1)
        comp.verify_media_layout()
        comp.layout='native_asset_stage'
        return True
    except (ValueError,TypeError,KeyError,AttributeError):comp.layers=old;comp.director_static=previous_static;return False
