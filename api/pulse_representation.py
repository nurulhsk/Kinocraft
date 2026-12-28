"""Small, conservative representation compiler for explicitly asserted mechanisms.

The event is a typed arrangement, not a topic/keyword-selected illustration.
Every argument and predicate has a literal source span. Physical mechanisms
use concrete class art when available; abstract changes are qualitative and
never imply a measured quantity. Unknown/negative/conditional scopes abstain.
"""
import re
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
_s=spec_from_file_location('pulse_asset_rig',Path(__file__).with_name('pulse_asset_rig.py'))
rig=module_from_spec(_s);_s.loader.exec_module(rig)

# Bounded nominal clause frames; no arbitrary fragments or inferred causes.
NP=r"[\w'’-]+(?:\s+[\w'’-]+){0,6}?"
NEG=r'\b(?:not|never|without|if|unless|could|would|might|may|whether|instead|rather|neither|nor|only|can|cannot|must|should|although|while|when|but)\b'
NON_NOUN=r'\b(?:is|are|was|were|has|have|does|do|and|or|because|then|that|which|it|they|we|you|I|she|he|their|our|your|from|to|into|through|of)\b'
FRAMES=[
 ('extraction',rf'(?P<actor>{NP[:-1]})\s+(?P<verb>removes?|separates?|extracts?|filters?)\s+(?P<product>{NP})\s+from\s+(?P<origin>{NP})'),
 ('emergence',rf'(?P<product>{NP})\s+(?P<verb>grows?|develops?|emerges?|sprouts?)\s+from\s+(?P<origin>{NP})'),
 ('change',rf'(?P<actor>{NP[:-1]})\s+(?P<verb>increases?|decreases?|reduces?|raises?|lowers?)\s+(?P<product>{NP})'),
]
def span(text,m,n):
 a,b=m.span(n);return {'text':m.group(n),'start':len(text[:a].encode('utf-16-le'))//2,'end':len(text[:b].encode('utf-16-le'))//2}
def compile(text):
 # Multiple asserted clauses are allowed only for explicit sequential
 # emergence relation; otherwise abstention is safer than partial claims.
 if re.search(NEG,text,re.I) or re.search(r'[?;:!]',text):return None
 # Explicitly sequenced development can be represented as a chronology
 # without claiming that the last state physically originates from any
 # named precursor. "then" remains the source-owned temporal relation.
 seq=re.fullmatch(rf'\s*(?P<product>{NP})\s+(?P<verb>grows?|develops?|emerges?|sprouts?)\s+from\s+(?P<origin>{NP}),?\s+(?:and\s+)?(?P<then>then)\s+(?P<next>{NP})\s+(?P<nextverb>grows?|develops?|emerges?|sprouts?)\s*\.?\s*',text,re.I)
 if seq:
  args={k:span(text,seq,k) for k in ('product','origin','next')}
  if not any(re.search(NON_NOUN,v['text'],re.I) for v in args.values()):
   return {'type':'development_sequence','arguments':args,'verb':span(text,seq,'verb'),'then':span(text,seq,'then'),'nextverb':span(text,seq,'nextverb'),'sourceText':text}
 clauses=list(re.finditer(r'[^,.;]+',text))
 if len(clauses)!=1:return None
 for typ,p in FRAMES:
  m=re.fullmatch(r'\s*'+p+r'\s*\.?\s*',text,re.I)
  if not m:continue
  args={k:span(text,m,k) for k in m.groupdict() if k!='verb'}
  if any(re.search(NON_NOUN,v['text'],re.I) or not display(v['text']).strip() or v['text'].casefold() in ('a','an','the') for v in args.values()):continue
  if len({v['text'].casefold() for v in args.values()})!=len(args):continue
  return {'type':typ,'arguments':args,'verb':span(text,m,'verb'),'sourceText':text}
def P(d,f,s='none',w=0,o=1):return d,f,s,w,o
def display(s):return re.sub(r'^(?:the|a|an)\s+','',s,flags=re.I)
def text(comp,label,value,box,anchor,color=None,size=70):
 e=comp.text(label,display(value),*box,size,False,color,False,anchor=anchor,maxlines=2)
 if e:e['textAlign']='center';comp.enter(e,anchor,dy=0,scale=1)
 return e
def fit(comp,ar,box):
 x,y,w,h=box;vw,vh=ar[1][2:];r=vw/vh; wr=w*comp.w/(h*comp.h)
 if wr>r:
  nw=h*comp.h*r/comp.w;x+=(w-nw)/2;w=nw
 else:
  nh=w*comp.w/(r*comp.h);y+=(h-nh)/2;h=nh
 return x,y,w,h
def exact_art(comp,arg,components,world,art,catalog):
 node={'span':arg}
 d=components.asset(node,art,catalog,comp.s['caption'],world)
 # For mechanism art require authored rig or exact known physical class.
 if not d or not d.get('art') or not (d.get('rig') or d.get('component')):return None
 return d
def paint(comp,d,box,arg,label):
 ar=d['art'];b=fit(comp,ar,box)
 e=comp.vector(label,*b,ar[2],view=ar[1],reservedMedia={'kind':'image','subject':d['kind'],'sourceText':arg['text']})
 if d.get('rig'):rig.bind_flat(e,d['rig'],arg['text'])
 comp.enter(e,arg['text'],dy=0,scale=1)
 return e
def establish(comp,el):
 if not el:return
 el.pop('typeMotion',None);el['motionTracks']={'opacity':comp.track([(0,.90,'smooth'),(min(.2,comp.d),1,'hold'),(comp.d,1,'hold')])}
def action(comp,e,phrase,timing):
 meta,a,b=timing(comp.s,phrase,'action')
 if not meta:return None
 e.update(meta);a=max(0,min(comp.d-.08,a));b=min(comp.d,max(a+.08,b))
 e['motionTracks']={'opacity':comp.track([(0,0,'hold'),(a,0,'smooth'),(b,1,'hold'),(comp.d,1,'hold')])}
 return a,b
# Material representation (procedural, not a per-topic screenshot).
# Named source substance selects a broad physical morphology. Identical
# renderer for input fields and extracted subsets, nonnumeric sampling.
MAT={
 'sand':('granular','#BCA273'),'grain':('grain','#C7AF6A'),'rice':('grain','#D2CDB0'),
 'iron filings':('filings','#8FA4A3'),'steel fragments':('filings','#B0B7AA'),
 'stones':('stone','#A5A8A2'),'gravel':('stone','#A9A79B'),'dust':('dust','#BAA58A'),
 'air':('air','#92B5C2'),'water':('fluid','#79AEBE'),'milk':('fluid','#DED9BF'),
 'mixture':('granular','#A5A193')
}
def material_paths(phrase,field=False):
 key=display(phrase).casefold();m=MAT.get(key)
 if not m:return None
 typ,color=m;out=[]
 if typ in ('air','fluid'):
  for i in range(5):
   y=16+i*17
   out.append(P(f'M 2 {y} Q 24 {y-8} 50 {y} T 98 {y}','none',color,1.8,.58))
  return out
 count=34 if field else 11
 # Deterministic staggered positions, no count or size conveyed as data.
 for i in range(count):
  x=7+(i*41%86);y=10+(i*29%78)
  if typ=='filings':
   d=f'M {x-3} {y+1} L {x+4} {y-2}' if i%2 else f'M {x-2} {y-3} L {x+3} {y+2}'
   out.append(P(d,'none',color,2.1,.92))
  elif typ=='stone':
   d=f'M {x-4} {y-2} L {x+1} {y-5} {x+5} {y-1} {x+4} {y+4} {x-3} {y+3} Z';out.append(P(d,color,'#52656B',.65,.91))
  elif typ=='grain':
   d=f'M {x-3} {y} Q {x} {y-6} {x+3} {y} Q {x} {y+6} {x-3} {y} Z';out.append(P(d,color,'#917C4C',.55,.93))
  else:
   rr=1.1+(i%3)*.5;d=f'M {x-rr} {y} A {rr} {rr} 0 1 1 {x+rr} {y} A {rr} {rr} 0 1 1 {x-rr} {y} Z'
   out.append(P(d,color,'none',0,.8))
 return out
def render(comp,plan,components,world,art,catalog,timing):
 typ=plan['type'];args=plan['arguments'];verb=plan['verb']['text']
 a={k:exact_art(comp,v,components,world,art,catalog) for k,v in args.items()}
 old=list(comp.layers);oldlayout=comp.layout
 try:
  if typ=='development_sequence':
   if any(not a[k] for k in ('origin','product','next')) or len({a[k]['kind'] for k in a})!=3:return False
   if comp.wide:
    boxes=[(3,13,25,49),(38,8,24,54),(73,13,24,49)]
    labels=[(2,66,29,11),(35,66,30,11),(70,66,28,11)]
    routes=[(29,27,8,22),(63,27,9,22)]
    verbboxes=[(27,49,13,11),(62,49,13,11)]
   else:
    boxes=[(17,3,66,21),(16,31,68,21),(17,59,66,21)]
    labels=[(7,24,86,6),(7,52,86,6),(7,80,86,6)]
    routes=[(42,28,16,4),(42,56,16,4)]
    verbboxes=[(64,26,30,6),(64,54,30,6)]
   for i,k in enumerate(('origin','product','next')):
    e=paint(comp,a[k],boxes[i],args[k],'Development chronology '+k)
    t=text(comp,'Development chronology label',args[k]['text'],labels[i],args[k]['text'])
    if k=='product':establish(comp,e);establish(comp,t)
   for i,v in enumerate((verb,plan['then']['text'])):
    d='M 4 50 H 92 M 72 26 L 96 50 72 74' if comp.wide else 'M 50 5 V 92 M 26 72 L 50 96 74 72'
    e=comp.vector('Explicit development time relation',*routes[i],[P(d,'none',comp.accent,3)])
    if not action(comp,e,v,timing):raise ValueError('unowned stage relation')
  elif typ=='emergence':
   # Both endpoint classes must actually be drawable and distinct. A
   # visual before/after sequence, not a fabricated intermediate state.
   if not a['origin'] or not a['product'] or a['origin']['kind']==a['product']['kind']:return False
   boxes=((5,12,35,50),(60,8,35,54)) if comp.wide else ((12,6,76,27),(12,46,76,31))
   labs=((4,65,37,12),(59,65,37,12)) if comp.wide else ((8,34,84,6),(8,78,84,7))
   for i,key in enumerate(('origin','product')):
    e=paint(comp,a[key],boxes[i],args[key],'Source-owned development '+key)
    t=text(comp,'Source development label',args[key]['text'],labs[i],args[key]['text'])
    # In inverted "plant grows from seed", the product is spoken first.
    # No reveal of the origin before its own source mention.
    if key=='product':establish(comp,e);establish(comp,t)
   b=(41,25,18,22) if comp.wide else (35,40,28,5)
   d='M 4 50 H 92 M 72 26 L 96 50 72 74' if comp.wide else 'M 50 5 V 92 M 26 72 L 50 96 74 72'
   e=comp.vector('Development direction',*b,[P(d,'none',comp.accent,3)])
   if not action(comp,e,verb,timing):raise ValueError("unowned verb")
   text(comp,'Source development action',verb,(40,50,20,12) if comp.wide else (65,40,28,5),verb,size=48)
  elif typ=='extraction':
   # Show source-owned removing agent prominently, with a symbolic
   # separation of named matter from named origin. No assumptions about
   # material quantity, molecular structure, or internal technology.
   if not a['actor']:return False
   actor=args['actor']['text'];product=args['product']['text'];origin=args['origin']['text']
   ab=(39,12,24,33) if comp.wide else (23,9,54,25)
   e=paint(comp,a['actor'],ab,args['actor'],'Removal agent');establish(comp,e)
   t=text(comp,'Removal agent label',actor,(34,1,34,9) if comp.wide else (10,1,80,7),actor);establish(comp,t)
   # A continuous open material band, with an explicitly symbolic
   # selected fragment peeling into the result, not a generic icon stack.
   ob=(5,53,63,19) if comp.wide else (8,43,84,19)
   vb=100*ob[2]*comp.w/(ob[3]*comp.h);X=lambda n:n*vb/100
   paths=[P(f'M 0 18 Q {X(25)} 4 {X(50)} 18 T {vb} 18 V 86 Q {X(75)} 98 {X(50)} 86 T 0 86 Z','#527C86','#93B6BA',1,.75),
          P(f'M 0 39 Q {X(25)} 28 {X(50)} 39 T {vb} 39','none','#C3D3C4',1.4,.7)]
   e=comp.vector('Source medium continuous band',*ob,paths,view=(0,0,vb,100));establish(comp,e)
   mp=material_paths(origin,True)
   if mp:
    # Horizontal material field spans the real stage; explicit granular
    # detail is repeated as native editable paths, not raster textures.
    for i in range(3):
     xx=ob[0]+ob[2]*i/3
     m=comp.vector('Source material morphology',xx,ob[1],ob[2]/3,ob[3],mp)
     establish(comp,m)
   t=text(comp,'Source medium name',origin,(5,74,63,10) if comp.wide else (8,63,84,7),origin,size=64);establish(comp,t)
   # Exact symbolic subset, one mark does not denote count or size.
   x,y,w,h=((75,45,20,26) if comp.wide else (24,72,52,12))
   mp=material_paths(product)
   # Known physical substance shows plausible morphology; unknown
   # substance remains a clearly labelled symbolic subset.
   e=comp.vector('Separated source substance',x,y,w,h,mp or [P('M 50 8 L 89 50 50 92 11 50 Z','#D0AE76','#E6D7B4',1.8),P('M 50 8 L 89 50 50 42 11 50 Z','#E4C691')])
   clock=action(comp,e,verb,timing)
   if not clock:raise ValueError('unowned extraction verb')
   t0,t1=clock
   # Preserve source onset, and allow motion to complete within the same
   # cue. Symbolic subset starts inside the named medium.
   t1=min(comp.d,max(t1,t0+.65))
   sx=ob[0]+ob[2]*.82-w*.5 if comp.wide else ob[0]+ob[2]*.5-w*.5
   sy=ob[1]+ob[3]*.5-h*.5
   for k,a0,a1 in (('x',sx,x),('y',sy,y)):
    e[k]=round(a0,3);e['motionTracks'][k]=comp.track([(0,a0,'hold'),(t0,a0,'smooth'),(t1,a1,'hold'),(comp.d,a1,'hold')])
   text(comp,'Separated substance source',product,(68,72,28,12) if comp.wide else (8,84,84,7),product,size=58)
   link=(64,47,10,14) if comp.wide else (72,62,20,14)
   # Keep portrait connector outside the centered origin label.
   d='M 2 75 Q 38 26 95 38 M 75 12 L 97 38 75 64' if comp.wide else 'M 56 3 Q 83 38 20 92 M 14 66 L 20 96 49 88'
   e=comp.vector('Symbolic extraction path',*link,[P(d,'none','#D0AE76',3.5)])
   action(comp,e,verb,timing)
  elif typ=='change':
   # No unsupported graph measurements. Use a single broad qualitative
   # direction chevron physically integrated with target text. A visible
   # actor illustration is optional only when objectively available.
   actor=args['actor']['text'];target=args['product']['text']
   boxes=((5,9,41,54),(51,14,44,54)) if comp.wide else ((6,5,88,31),(7,43,86,35))
   if a['actor']:
    e=paint(comp,a['actor'],boxes[0],args['actor'],'Cause subject');establish(comp,e)
    label=(5,65,41,10) if comp.wide else (8,36,84,6)
   else:label=(5,24,41,22) if comp.wide else (8,13,84,15)
   t=text(comp,'Cause source term',actor,label,actor,size=84);establish(comp,t)
   x,y,w,h=boxes[1];up=bool(re.match('increase|raise',verb,re.I))
   # A direction glyph, not a line graph, bar, numerical value or scale.
   d='M 50 2 L 94 45 74 45 V 97 H 26 V 45 H 6 Z' if up else 'M 26 3 H 74 V 55 H 94 L 50 98 6 55 H 26 Z'
   e=comp.vector('Qualitative change direction',x+w*.32,y,w*.36,h*.61,[P(d,'#6EA99C' if up else '#BC8968','#D9DCC8',1.3,.85)])
   if not action(comp,e,verb,timing):raise ValueError("unowned verb")
   text(comp,'Qualitative change target',target,(x,y+h*.68,w,h*.40),target,size=86)
   text(comp,'Qualitative change verb',verb,(43,40,15,12) if comp.wide else (10,40,80,6),verb,size=45)
  else:return False
  comp.layout='mechanism_representation'
  return True
 except Exception:
  comp.layers=old;comp.layout=oldlayout;return False
