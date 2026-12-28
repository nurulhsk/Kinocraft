"""Exact, conservative parallel measurement statements → native comparison.
No inference of the subject, unit, scale or numerical values. No general
natural-language chart promise. Reuses the frozen authored data compositor.
"""
from decimal import Decimal, InvalidOperation
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import re

# Same unit and verb on both sides. Distinct concise labels, no implied units,
# ranges, uncertainty, totals, questions, conditions or translated language.
NUMBER = r'[+-]?(?:0|[1-9]\d{0,8})(?:\.\d{1,4})?'
UNIT = r'(?:degrees Celsius|degrees Fahrenheit|kilowatt-hours|kilowatts|watts|kilograms|grams|liters|litres|milliliters|millilitres|meters|metres|kilometers|kilometres|hours|minutes|seconds|percent|%|rupees|dollars|students|workers|trees|vehicles|units)'
VERB = r'(?:held|holds|contained|contains|recorded|measured|used|produced|consumed|weighed|was|were|had|has|cost)'
LABEL = r'[A-Za-z][A-Za-z-]*(?:[ \t]+[A-Za-z][A-Za-z-]*){0,4}'
CLAUSE = rf'(?P<label>{LABEL})[ \t]+(?P<verb>{VERB})[ \t]+(?P<value>{NUMBER})[ \t]*(?P<unit>{UNIT})'
SECOND = CLAUSE.replace('?P<label>', '?P<label2>').replace('?P<verb>', '?P<verb2>').replace('?P<value>', '?P<value2>').replace('?P<unit>', '?P<unit2>')
PAIR = re.compile(rf'^\s*{CLAUSE}\s*,\s*(?:while|whereas|and)\s+{SECOND}\s*\.?\s*$', re.I | re.ASCII)
BAD_LABEL = re.compile(r'\b(?:if|unless|would|could|may|might|must|should|not|no|never|without|about|around|approximately|estimated|almost|between|than|versus|compare|compared|then|also|only|approximately|and|or|while|whereas|from|to|by|per|each|every|of|after|before|because|when|it|they|these|those|this|that|there|previously|now|more|less|total|average|minimum|maximum|all|some)\b', re.I)
def compile_comparison(s):
    rows=s.get('rows',[])
    text=s.get('caption','')
    if len(rows)!=1 or not isinstance(text,str) or rows[0].get('text','').strip()!=text.strip(): return None
    m=PAIR.fullmatch(text)
    if not m:return None
    if m['verb'].casefold()!=m['verb2'].casefold() or m['unit'].casefold()!=m['unit2'].casefold():return None
    items=[]
    for suf in ('','2'):
        label=m['label'+suf]
        if BAD_LABEL.search(label) or len(label)>28:return None
        value=m['value'+suf]
        try:v=Decimal(value)
        except InvalidOperation:return None
        # Signed scales supported for temperature; other physically
        # nonnegative measures must not imply a debt/net interpretation.
        if v<0 and not m['unit'].casefold().startswith('degrees '):return None
        items.append({'label':label,'value':value,'labelSpan':list(m.span('label'+suf)),'valueSpan':[m.start('value'+suf),m.end('unit'+suf)],'valueAnchor':text[m.start('value'+suf):m.end('unit'+suf)]})
    if items[0]['label'].casefold()==items[1]['label'].casefold():return None
    # Same phrase for two rows makes source onset ambiguous; reject to
    # avoid inventing a word-level time for its second occurrence.
    if items[0]['valueAnchor'].casefold()==items[1]['valueAnchor'].casefold():return None
    return {'kind':'comparison','unit':m['unit'],'items':items,'sourceText':text,'basis':'explicit-parallel-source-measurements'}

def load_chart():
    p=Path(__file__).with_name('pulse_data_compositor.py')
    spec=spec_from_file_location('pulse_data_compositor',p)
    mod=module_from_spec(spec);spec.loader.exec_module(mod);return mod

def render(comp, source):
    descriptor=compile_comparison(source)
    if descriptor is None:return None
    # The chart module validates native legibility and numeric geometry.
    # Stage preparation happens before mutation; safe abstention on fit errors.
    mod=load_chart()
    display_unit={'degrees celsius':'°C','degrees fahrenheit':'°F'}.get(descriptor['unit'].casefold(),descriptor['unit'])
    data={'kind':'comparison','unit':display_unit,'items':[{'label':x['label'],'value':x['value']} for x in descriptor['items']]}
    try:art=mod.compose(data,comp.aspect)
    except mod.Unsupported:return None
    vw,vh=art['viewBox'][2:];W,H=comp.w,comp.h
    scale=min(W*.96/vw,H*.78/vh);ox=(W-vw*scale)/2;oy=H*.43-vh*scale/2
    def box(b):return ((ox+b['x']*scale)*100/W,(oy+b['y']*scale)*100/H,b['width']*scale*100/W,b['height']*scale*100/H)
    items={x['label']:x for x in descriptor['items']}
    prepared=[]
    for p in art['parts']:
        ident=p['id'].split('/',1)[1];owner=items[ident];kind=p['role']
        coords=box(p['placement'])
        paths=[(x['d'],x['fill'],x['stroke'],x['strokeWidth'],x['opacity']) for x in p['paths']]
        prepared.append(('vector',p['id'],coords,paths,p['viewBox'],owner,kind))
    for item in art['labels']:
        b=item['placement'];f=item['fontSize'];y=b['y']+(b['height']-f*1.2)/2;h=f*1.2
        if f<10 or y<b['y']-.001 or y+h>b['y']+b['height']+.001:return None
        coords=box({'x':b['x'],'y':y,'width':b['width'],'height':h})
        nominal=f*scale/min(W,H)*1080/1.15
        ident=item['id'].split('/',1)[1];owner=items[ident]
        # Display the actual source number and unit, including sign and
        # decimal notation, rather than replacing it with a derived value.
        value=item['text'] if item['id'].startswith('label/') else (owner['value']+' '+display_unit if display_unit!=descriptor['unit'] else owner['valueAnchor'])
        if value!=item['text']:return None # frozen validated label geometry
        prepared.append(('text',item['id'],coords,value,(nominal,item['align'],item['color']),owner,'source-label' if item['id'].startswith('label/') else 'source-value'))
    for _,_,(x,y,w,h),*rest in prepared:
        if x<-.009 or y<-.009 or x+w>100.009 or y+h>82.01 or w<=0 or h<=0:return None
    comp.bg='#263A42';comp.fg='#E7EDE9';comp.layout='source-comparison'
    def reveal(e,anchor):
        meta,a,b=comp.onset(anchor);e.update(meta)
        e['motionTracks']={'opacity':comp.track([(0,0,'hold'),(a,0,'smooth'),(b,1,'hold'),(comp.d,1,'hold')])}
    for typ,name,(x,y,w,h),body,config,owner,role in prepared:
        if typ=='vector':
            e=comp.vector('Comparison · '+name,x,y,w,h,body,view=config)
        else:
            font,align,color=config
            e=comp.add('body','Comparison · '+name,x,y,w,h,text=body,fontSize=font,fontFamily='Arial',textAlign=align,color=color)
        e['nativeDataOwner']={'basis':descriptor['basis'],'id':name,'role':role,'sourceText':descriptor['sourceText'],'labelSpan':owner['labelSpan'],'valueSpan':owner['valueSpan'],'geometrySignature':art['compositionSignature']}
        # Reference rail is present in the first frame. Values and bars
        # reveal on the source phrase; no fabricated word timestamps.
        if role!='zero-reference':reveal(e,owner['label'] if role=='source-label' else owner['valueAnchor'])
    return {'descriptor':descriptor,'geometry':art['geometry'],'signature':art['compositionSignature'],'basis':descriptor['basis']}
