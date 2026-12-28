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
    tokens=list(re.finditer(r"[^\W_]+(?:[-'][^\W_]+)*",text,re.UNICODE))
    spans=[]
    if isinstance(g,dict):
        for node in g.get('nodes',[]):
            phrase=node.get('text','')
            if node.get('role') in ('actor','patient','instrument','context','destination','subject') and phrase and phrase.casefold() in text.casefold():spans.append(phrase.casefold())
    if not spans:
        spans=[text.casefold()]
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
    'danger':'shield-warning','source of danger':'shield-warning',
    'protection':'shield-check','security':'shield-check','safety':'shield-check',
    'privacy':'lock-key','communication':'megaphone-simple','time':'clock','speed':'speedometer',
    'direction':'compass','balance':'scales','transport':'truck','travel':'suitcase',
    'research':'microscope','knowledge':'book-open','learning':'book-open',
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

# Extended verified fallback symbols used only by source_owned_rescue when a
# scene would otherwise render as text-only. Every value is verified against CATALOG.
RESCUE_CONCEPTS={
    'scientist':'microscope','scientists':'microscope','science':'microscope','lab':'flask',
    'laboratory':'flask','experiment':'flask','atom':'atom','dna':'dna','water':'drop',
    'liquid':'drop','rain':'cloud-rain','steam':'cloud','cloud':'cloud','boil':'flame',
    'boils':'flame','fire':'flame','heat':'thermometer','history':'hourglass',
    'historical':'hourglass','decade':'hourglass','decades':'hourglass','century':'hourglass',
    'mystery':'puzzle-piece','puzzle':'puzzle-piece','problem':'target','mistake':'target',
    'phone':'device-mobile','smartphone':'device-mobile','mobile':'device-mobile',
    'laptop':'laptop','computer':'laptop','chip':'cpu','processor':'cpu',
    'rocket':'rocket','launch':'rocket','launched':'rocket','product':'rocket',
    'popular':'trend-up','trend':'trend-up','growth':'trend-up','decline':'trend-down',
    'company':'buildings','business':'briefcase','businesses':'briefcase','industry':'factory',
    'brain':'brain','mind':'brain','idea':'lightbulb','ideas':'lightbulb',
    'decision':'list-checks','choice':'git-branch','choices':'git-branch','pattern':'git-branch',
    'world':'globe','earth':'globe','global':'globe','people':'users-three','population':'users-three',
    'team':'users','crowd':'users-three','truth':'book-open','story':'book-open',
    'learn':'book-open','study':'book-open','studying':'book-open','book':'book-open',
    'news':'newspaper','billions':'money','millions':'money','savings':'piggy-bank',
    'money':'money','wallet':'wallet','budget':'calculator','expense':'receipt','cost':'receipt',
    'costs':'receipt','security':'shield-check','safety':'shield-check','privacy':'lock-key',
    'health':'heartbeat','heart':'heart','energy':'lightning','electricity':'lightning',
    'time':'clock','year':'calendar','years':'calendar','clock':'clock','star':'star',
    'matters':'star','important':'star','changed':'sparkle','change':'sparkle',
    'analytics':'chart-bar','dashboard':'presentation-chart','reporting':'presentation-chart',
    'metrics':'chart-line','metric':'chart-line','database':'database','code':'code',
    'engineering':'users','teams':'users','broke':'bug','bug':'bug','error':'bug',
    'alert':'bell','alerts':'bell','midnight':'moon','month':'calendar','months':'calendar',
    'saved':'piggy-bank','save':'piggy-bank','saving':'piggy-bank','paycheck':'piggy-bank',
    'cash':'coins','dollars':'coins','deposit':'coins','deposits':'coins',
    'account':'bank','checking':'bank','bank':'bank',
    'invest':'chart-line-up','invested':'chart-line-up','investing':'chart-line-up',
    'funds':'chart-line-up','market':'chart-line-up','revenue':'currency-dollar',
    'boiling':'flame','hydrothermal':'flame','vent':'thermometer','vents':'thermometer',
    'sonar':'waves','echo':'waves','echoes':'waves','wave':'waves','waves':'waves',
    'gps':'compass','signal':'compass','life':'leaf','thrives':'leaf',
    'wait':'clock','pause':'timer','seconds':'timer','second':'timer',
    'screen':'device-mobile','screens':'device-mobile',
    'sleep':'moon','memory':'brain','muscle':'heartbeat',
    'clean':'sparkle','green':'leaf','nature':'tree','environment':'tree',
    'guardian':'shield-check','corporation':'buildings','corporations':'buildings',
    'industrial':'factory','technology':'cpu','tech':'cpu',
    'transportation':'truck','transport':'truck','future':'compass',
    'advertisement':'megaphone-simple','advertising':'megaphone-simple',
    'brand':'megaphone-simple','marketing':'megaphone-simple','paint':'paint-brush',
    'mountain':'mountains','mountains':'mountains',
}
def concept_candidates(scene):
    text=scene['caption']
    if not text:return []
    tokens=list(re.finditer(r"[^\W_]+(?:[-'][^\W_]+)*",text,re.UNICODE))
    out=[];seen=set()
    for i,t in enumerate(tokens):
        prev=tokens[i-1].group().casefold() if i else ''
        if prev in ('no','not','without','never','unlike'):continue
        for ln in (2,1):
            if i+ln>len(tokens):continue
            phrase=text[t.start():tokens[i+ln-1].end()]
            norm=clean(phrase)
            key=CONCEPT_SYMBOLS.get(norm) if norm in CONCEPT_SYMBOLS and CONCEPT_SYMBOLS[norm] in CATALOG else RESCUE_CONCEPTS.get(norm)
            if not key or key not in CATALOG or key in seen:continue
            out.append({'kind':'image','sourceText':phrase,'subject':phrase,'_catalogKey':key,'_editorialMaterial':True})
            seen.add(key);break
        if len(out)>=2:break
    return out
