"""Bundled source-owned vector illustrations; deterministic exact noun retrieval.
Only the explainer calls this module. No network, no AI API, and no lexical
guess based on broad tags. Native Python composes and animates editable paths.
"""
import json,re
from pathlib import Path
from importlib.util import spec_from_file_location,module_from_spec
_spec=spec_from_file_location('pulse_catalog_data',Path(__file__).with_name('pulse_catalog_data.py'))
_mod=module_from_spec(_spec);_spec.loader.exec_module(_mod)
CATALOG=_mod.CATALOG
# Generic interface symbols and semantically ambiguous terms are deliberately
# barred from literal content matching (power means a switch in this catalog).
BLOCKED={'power','current','charge','light','right','left','heart','bank','cell','mouse','terminal','file','cloud','link','code','network','target','person','user','group','body','system','star','list','check','timer','clock','address','house','arrow','flag','image','video','eye','circle','triangle','square','plus','minus','key','lock','open','close','seal','warning','question','info','chart','chart-line','seal-check','radio','radio-button','play','pause','stop','record','tag','waveform','bell','book-open','hand','map-pin','gear','gear-six','tree-structure','globe','world','gear-fine'}
ARTICLE=re.compile(r'^(?:a|an|the|this|that|those|these|your|our|their|its|his|her|some|several)\s+',re.I)
QUALIFIERS={'small','large','larger','little','big','tiny','wooden','metal','fresh','old','new','red','blue','green','yellow','black','white','long','short','high','low','heavy','light','wide','narrow','healthy','broken','electric','electrical','rooftop','digital','reliable','empty','full','bright','dark','modern','traditional','nearby','distant'}
# No ambiguous tags, no variant with a state the caption never said.
def clean(s):return ' '.join(re.findall(r"[^\W_]+",s.lower()))
def keys(s):
    n=clean(s); n=ARTICLE.sub('',n); toks=n.split()
    while toks and toks[0] in QUALIFIERS:toks.pop(0)
    n='-'.join(toks)
    if not n:return []
    out=[n]
    if n.endswith('ies'):out.append(n[:-3]+'y')
    if n.endswith('es'):out.append(n[:-2])
    if n.endswith('s'):out.append(n[:-1])
    return [k for k in out if k in CATALOG and k not in BLOCKED]
def art(key):
    rows=CATALOG.get(key)
    if not rows or key in BLOCKED:return None
    # Clean editorial duotone, not emoji or brand art. Transparent native paths.
    p=[(d,'#80ABC0' if opacity<.5 else '#E8DFCF','none',0,.8 if opacity<.5 else .98) for d,opacity in rows]
    return 'Contextual vector · '+key.replace('-',' '),(0,0,256,256),p
def candidates(scene):
    text=scene['caption']
    g=scene.get('sourceGraph')
    if not isinstance(g,dict):return []
    tokens=list(re.finditer(r"[^\W_]+(?:[-'][^\W_]+)*",text,re.UNICODE))
    spans=[]
    for node in g.get('nodes',[]):
        phrase=node.get('text','')
        if node.get('role') in ('actor','patient','instrument','context','destination','subject') and phrase and phrase.casefold() in text.casefold():spans.append(phrase.casefold())
    found=[]
    for i,t in enumerate(tokens):
        for ln in range(min(4,len(tokens)-i),0,-1):
            z=tokens[i+ln-1]
            phrase=text[t.start():z.end()]
            # Only a noun in a validated graph participant. Ensure punctuation
            # never turns independent clauses into an icon name.
            if len(re.findall(r'[^\W_]+',phrase))<ln or re.search(r'[.;!?]',phrase):continue
            if not any(phrase.casefold() in s for s in spans):continue
            ks=keys(phrase)
            if not ks:continue
            prev=tokens[i-1].group().casefold() if i else ''
            if prev in ('no','not','without','never','unlike'):continue
            # Do not infer verb-shaped icon names without noun evidence.
            if ln==1 and prev not in QUALIFIERS|{'a','an','the','of','their','your','our','its','his','her','this','these','those','to','from','on','in','beside','across','toward','through','with','and','or'} and not phrase.casefold().endswith('s'):continue
            if prev=='river' and ks[0]=='bank':continue
            found.append((t.start(),-ln,{'kind':'image','sourceText':phrase,'subject':phrase,'_catalogKey':ks[0]}));break
    out=[];seen=set()
    for _,_,q in sorted(found,key=lambda v:(v[0],v[1])):
        if q['_catalogKey'] not in seen:out.append(q);seen.add(q['_catalogKey'])
    return out

# Non-literal pictorial vocabulary for *labelled* abstract concepts. These
# are conventional editorial symbols, never treated as factual objects or
# quantitative evidence. Exact terms only; no broad keyword substitutions.
CONCEPT_SYMBOLS={
    'budget':'calculator','household budget':'calculator','personal budget':'calculator',
    'income':'wallet','costs':'receipt','expense':'receipt','expenses':'receipt',
    'unexpected expense':'receipt','sudden unexpected expense':'receipt',
    'savings':'piggy-bank','emergency fund':'piggy-bank','less money':'money',
    'inflation':'chart-line-up','purchasing power':'shopping-cart',
    'education':'graduation-cap','healthcare':'first-aid-kit','financial stability':'scales',
    'choices':'git-branch','small choices':'git-branch','good decision':'list-checks',
    'decision':'list-checks','heat':'thermometer','temperature':'thermometer',
    'cold':'snowflake','health':'heartbeat','recovery':'heartbeat',
    'danger':'warning-circle','source of danger':'warning-circle',
    'protection':'shield-check','security':'shield-check','safety':'shield-check',
    'privacy':'lock-key','communication':'chats','time':'clock','speed':'speedometer',
    'direction':'compass','balance':'scales','transport':'truck','travel':'suitcase',
    'research':'magnifying-glass','knowledge':'book-open','learning':'book-open',
    'idea':'lightbulb','innovation':'lightbulb','creativity':'palette',
    'growth':'plant','nature':'leaf','conservation':'leaf','pollution':'factory',
    'weather':'cloud-sun','rainfall':'cloud-rain','drought':'sun-dim',
    'energy':'lightning','electricity':'lightning','solar energy':'sun',
    'planning':'calendar-check','schedule':'calendar','cooperation':'handshake',
    'trade':'handshake','justice':'scales','law':'scales','nutrition':'fork-knife',
    'food':'fork-knife','rest':'bed','sleep':'bed','exercise':'person-simple-run',
    'movement':'person-simple-walk','breathing':'wind','fitness':'barbell',
    'work':'briefcase','employment':'briefcase','population':'users-three',
}
def concept_symbol(value):
    n=ARTICLE.sub('',clean(value))
    k=CONCEPT_SYMBOLS.get(n)
    if not k or k not in CATALOG:return None
    rows=CATALOG[k]
    return (0,0,256,256),[(d,'#80ABC0' if opacity<.5 else '#E8DFCF','none',0,.8 if opacity<.5 else .98) for d,opacity in rows]
