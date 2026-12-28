"""Deterministic source-to-event compiler for Default Explainer.

A lexical *grammar* (not an asset catalog) maps supported explicit clauses
to a typed event representation. Each argument is a bounded original
source span. Surface/container/flow semantics are event roles, while asset
lookup is separate. Unknown/ambiguous forms abstain. No translation model,
token prediction, caption rewriting, numerical invention or network.
The closed supported frames are transport, placement, traversal, contact,
and liquid transfer. This is not general multilingual NLU.
"""
from dataclasses import dataclass,asdict
import unicodedata as ud
import re

@dataclass(frozen=True)
class Token:
    text:str
    start:int
    end:int
    @property
    def low(self):return ud.normalize('NFC',self.text).casefold()

def tokenize(s):
    out=[];start=None
    for i,ch in enumerate(s+' '):
        ok=ud.category(ch)[0] in 'LMN' or ch in "'’-" and start is not None
        if ok:
            if start is None:start=i
        elif start is not None:
            out.append(Token(s[start:i],start,i));start=None
    return out

def utf16(s,index):return len(s[:index].encode('utf-16-le'))//2
def span(s,ts):
    if not ts:return None
    start,end=ts[0].start,ts[-1].end
    return {'text':s[start:end],'start':utf16(s,start),'end':utf16(s,end)}
def wordspan(s,t):return span(s,[t])
def norm(s):return ' '.join(t.low for t in tokenize(s))
def script(t):
    names=[ud.name(c,'') for c in t.text]
    return 'bn' if any('BENGALI' in n for n in names) else 'hi' if any('DEVANAGARI' in n for n in names) else 'en' if any('LATIN' in n for n in names) else 'other'
def language(ts):
    found={script(t) for t in ts}-{'other'}
    return next(iter(found)) if len(found)==1 else 'mixed' if found else 'other'
# Predicate vocabulary describes linguistic frames only. The compiler
# knows nothing about drawable nouns. Finite verb forms are explicit
# (no heuristic suffix that turns "water", "bearing" into an action).
EN={
 'carry':('transport','carry carries carried carrying'),
 'send':('transport','send sends sent sending'),
 'move':('transport','move moves moved moving'),
 'transport':('transport','transport transports transported transporting'),
 'deliver':('transport','deliver delivers delivered delivering'),
 'take':('transport','take takes took taking'),
 'bring':('transport','bring brings brought bringing'),
 'flow':('transport','flow flows flowed flowing'),
 'travel':('transport','travel travels travelled traveled travelling traveling'),
 'drive':('transport','drive drives drove driving'),
 'pump':('transport','pump pumps pumped pumping'),
 'direct':('transport','direct directs directed directing'),
 'pour':('pour','pour pours poured pouring'),
 'drain':('pour','drain drains drained draining'),
 'fill':('fill','fill fills filled filling'),
 'place':('placement','place places placed placing'),
 'put':('placement','put puts putting'),
 'insert':('placement','insert inserts inserted inserting'),
 'drop':('placement','drop drops dropped dropping'),
 'set':('placement','set sets setting'),
 'push':('traverse','push pushes pushed pushing'),
 'pull':('traverse','pull pulls pulled pulling'),
 'roll':('traverse','roll rolls rolled rolling'),
 'slide':('traverse','slide slides slid sliding'),
 'cross':('traverse','cross crosses crossed crossing'),
 'walk':('traverse','walk walks walked walking'),
 'sail':('traverse','sail sails sailed sailing'),
 'swim':('traverse','swim swims swam swimming'),
 'rest':('contact','rest rests rested resting'),
 'sit':('contact','sit sits sat sitting'),
 'stand':('contact','stand stands stood standing'),
 'lie':('contact','lie lies lay lying'),
 'hold':('containment','hold holds held holding'),
 'contain':('containment','contain contains contained containing'),
}
EN_FORMS={w:(v,k) for v,(k,forms) in EN.items() for w in forms.split()}
# The exact finite predicate lexicon for bounded Bengali/Hindi frames.
# Multi-token progressive forms handled by scanning a complete tail.
BN_FORMS={
 'রাখে':('place','placement'),'রাখল':('place','placement'),'রাখছে':('place','placement'),'রাখেন':('place','placement'),'রাখা':('place','placement'),
 'ঢালে':('pour','pour'),'ঢালছে':('pour','pour'),'ঢালল':('pour','pour'),'ঢালেন':('pour','pour'),
 'ভরে':('fill','fill'),'ভরছে':('fill','fill'),'ভরল':('fill','fill'),
 'নিয়ে যায়':('carry','transport'),'নিয়ে যায়':('carry','transport'),'নিয়ে যাচ্ছে':('carry','transport'),'নিয়ে যাচ্ছে':('carry','transport'),
 'পাঠায়':('send','transport'),'পাঠায়':('send','transport'),'পাঠাচ্ছে':('send','transport'),'বয়ে যায়':('flow','transport'),'বয়ে যায়':('flow','transport'),'প্রবাহিত হয়':('flow','transport'),'প্রবাহিত হয়':('flow','transport'),'যায়':('travel','transport'),'যায়':('travel','transport'),
 'গড়ায়':('roll','traverse'),'গড়ায়':('roll','traverse'),'গড়িয়ে যায়':('roll','traverse'),'গড়িয়ে যায়':('roll','traverse'),'পেরিয়ে যায়':('cross','traverse'),'পেরিয়ে যায়':('cross','traverse'),'পার হয়':('cross','traverse'),'পার হয়':('cross','traverse'),'ঠেলে দেয়':('push','traverse'),'ঠেলে দেয়':('push','traverse'),
 'বসে':('sit','contact'),'বসে আছে':('sit','contact'),'দাঁড়িয়ে আছে':('stand','contact'),'দাঁড়িয়ে আছে':('stand','contact'),'থাকে':('rest','contact'),
 'ধরে':('hold','containment'),'রয়েছে':('contain','containment'),'রয়েছে':('contain','containment'),
}
HI_FORMS={}
for lemma,kind,root in [('place','placement','रख'),('pour','pour','डाल'),('fill','fill','भर'),('carry','transport','ले जा'),('send','transport','भेज'),('flow','transport','बह'),('travel','transport','जा'),('roll','traverse','लुढ़क'),('roll','traverse','लुढ़क'),('cross','traverse','पार कर'),('push','traverse','धकेल'),('sit','contact','बैठ'),('stand','contact','खड़ा रह')]:
 for suffix in ['ता है','ती है','ते हैं','ता था','ती थी','ती हैं',' रहा है',' रही है',' रहे हैं',' दिया',' दी',' दिया है']:
  HI_FORMS[root+suffix]=(lemma,kind)
for k,v in {'रखा':('place','placement'),'रखी':('place','placement'),'डाला':('pour','pour'),'डाली':('pour','pour'),'बहता है':('flow','transport'),'बैठा है':('sit','contact'),'बैठी है':('sit','contact'),'लुढ़कता है':('roll','traverse'),'लुढ़कती है':('roll','traverse'),'ले जाता है':('carry','transport'),'ले जाती है':('carry','transport'),'पार करता है':('cross','traverse'),'पार करती है':('cross','traverse')}.items():HI_FORMS[k]=v

# Source-argument markers, separate from action semantics.
EN_MARKERS={'from':'origin','through':'via','via':'via','to':'destination','toward':'destination','towards':'destination','into':'container','inside':'container','in':'container','onto':'surface','on':'surface','atop':'surface','across':'route','along':'route','over':'route','with':'instrument'}
BN_MARKERS={'থেকে':'origin','দিয়ে':'via','দিয়ে':'via','পর্যন্ত':'destination','দিকে':'destination','মধ্যে':'container','ভিতরে':'container','ভেতরে':'container','উপরে':'surface','ওপরে':'surface','ওপর':'surface','উপর':'surface','বরাবর':'route','পেরিয়ে':'route','পেরিয়ে':'route'}
HI_MARKERS={'से':'origin','तक':'destination','में':'container','पर':'surface','अंदर':'container','ऊपर':'surface','पार':'route','ओर':'destination','तरफ':'destination'}
EN_DET=set('a an the this that these those their its our his her some several another one two'.split())
BN_DET={'একটি','একটা','একজন','দুটি','দুটো','এই','ওই','সেই','এক','একখানা'}
HI_DET={'एक','दो','यह','वह','उस','इस','कोई'}
EN_PRONOUN=set('i you we he she it they them him her someone something who what which there here'.split())
EN_ADV=set('slowly quickly steadily gently carefully quietly suddenly now then again still just finally'.split())
AUX=set('is are was were has have had been being can will shall does do did'.split())
CONNECT_EN=set('and but while because so then when after before however whereas if or although which who that'.split())
CONNECT_LOCAL={'এবং','আর','কিন্তু','কারণ','যখন','তারপর','যদি','অথবা','যদিও','যে','और','लेकिन','क्योंकि','जब','फिर','अगर','या','हालांकि','जो'}
NEG=re.compile(r'\b(?:not|never|no|cannot|might|could|would|if|suppose|imagine|without|neither|nor|may|perhaps)\b|(?:না|নয়|নয়|হয়তো|হয়তো|যদি|কখনও না)|(?:नहीं|नही|मत|शायद|अगर|यदि)',re.I)

def np(s,ts,lang,allow_pronoun=False):
    """Bounded original nominal argument. A node is never silently
    truncated from a broad proposition containing another finite verb."""
    if not ts:return
    if len(ts)>4:return
    lows=[t.low for t in ts]
    det=EN_DET if lang=='en' else BN_DET if lang=='bn' else HI_DET
    if lang=='en':
        if any(x in CONNECT_EN or x in EN_MARKERS or x in AUX or x in EN_ADV for x in lows[1:]):return
        # An inflected finite action leading a multiword alleged noun
        # phrase (e.g. "sends water") is a competing predicate, not a
        # participant. Base-form noun modifiers remain possible.
        first=EN_FORMS.get(lows[0])
        if len(lows)>1 and first and lows[0]!=first[0] and lows[0] not in {'train','ship','water','light','plant','box','fish','drink','drive','flow','table','hand','roll'}:return
        for i,x in enumerate(lows[1:],1):
            if x in EN_FORMS and x not in {'train','ship','water','light','plant','box','fish','drink','drive','flow','table','hand','roll'}:
                # The token at the *final head* of a determiner-bounded
                # noun phrase can also be a verb (pump, seal, filter...).
                # The caller already supplies grammatical argument
                # boundaries. Never admit an internal verb or a whole
                # arbitrary action fragment as a nominal.
                if not (i==len(lows)-1 and lows[0] in det and (lows[0] not in ('a','an') or x==EN_FORMS[x][0])):return
        if lows[0] in EN_PRONOUN and not allow_pronoun:return
        if len(ts)>1 and lows[0] not in det and len(ts)>2:return
        if lows[0] in DET_AND_MARKERS:return
    else:
        marks=BN_MARKERS if lang=='bn' else HI_MARKERS
        if any(x in CONNECT_LOCAL or x in marks for x in lows):return
        if any(x in {'সে','তারা','এটি','ওটি','আমি','তুমি','वह','वे','यह','मैं','तुम'} for x in lows) and not allow_pronoun:return
    if lows[-1] in det or not any(ud.category(c).startswith('L') for c in ts[-1].text):return
    return {'span':span(s,ts),'head':wordspan(s,ts[-1]),'key':norm(s[ts[0].start:ts[-1].end]),'role':None}

DET_AND_MARKERS=EN_DET|set(EN_MARKERS)|EN_ADV|AUX|CONNECT_EN
# Correct source determiner admission: first token can be article.
DET_AND_MARKERS=DET_AND_MARKERS-EN_DET

def arg(node,role,marker=None):
    if not node:return
    a={**node,'role':role}
    if marker:a['marker']=marker
    return a

def frame(s,clause,lemma,kind,verb,actor,args,lang):
    # No duplicate role except ordered via. Source spans all exact.
    if not actor and kind not in ('transport','pour'):return
    if not args:return
    return {'frame':kind,'lemma':lemma,'verb':verb,'clause':span(s,clause),'language':lang,'actor':arg(actor,'actor') if actor else None,'arguments':args,'status':'asserted'}

def english_clause(s,ts):
    if not ts:return
    txt=s[ts[0].start:ts[-1].end]
    if NEG.search(txt) or any(t.low in CONNECT_EN for t in ts[1:]):return
    # Identifiable introductory conjunction, not a noun.
    if ts[0].low in ('and','then','while','when','after','before','so'):ts=ts[1:]
    if len(ts)<2:return
    possibilities=[]
    for i,t in enumerate(ts):
        if t.low not in EN_FORMS or i==0:continue
        lemma,kind=EN_FORMS[t.low]
        before=ts[:i]
        if before[-1].low in AUX:before=before[:-1]
        while before and before[-1].low in EN_ADV:before=before[:-1]
        actor=np(s,before,'en')
        if not actor:continue
        # A verb next to a determiner is normally noun/modifier.
        if ts[i-1].low in EN_DET:continue
        end=i+1
        while end<len(ts) and ts[end].low in EN_ADV:end+=1
        tail=ts[end:]
        groups=[];start=0
        for j,k in enumerate(tail):
            if k.low in EN_MARKERS:
                if groups:groups[-1]['tokens']=tail[start:j]
                else:groups.append({'role':'payload','tokens':tail[start:j],'marker':None})
                groups.append({'role':EN_MARKERS[k.low],'tokens':[],'marker':wordspan(s,k)});start=j+1
        if groups:groups[-1]['tokens']=tail[start:]
        elif tail:groups=[{'role':'payload','tokens':tail,'marker':None}]
        args=[];ok=True
        for g in groups:
            if not g['tokens'] and g['role']=='payload':continue
            n=np(s,g['tokens'],'en')
            if not n:ok=False;break
            args.append(arg(n,g['role'],g['marker']))
        if not ok:continue
        kinds={a['role'] for a in args}
        if kind=='transport':
            # Explicit directed origin+destination or simple direction
            # from actor with a single stated destination. Ambiguous
            # "to" infinitive is rejected by NP parser.
            if not ({'origin','destination'}<=kinds or {'origin','container'}<=kinds or kinds&{'destination','container'}):continue
            if 'origin'in kinds and not kinds&{'destination','container'}:continue
        elif kind=='pour':
            if not ('payload'in kinds and kinds&{'destination','container'}):continue
            if 'origin' not in kinds:continue # actual originating vessel needed
        elif kind=='fill':
            if not {'payload','instrument'}<=kinds:continue
        elif kind=='placement':
            if not ('payload'in kinds and kinds&{'surface','container'}):continue
        elif kind=='traverse':
            if lemma=='cross' and kinds=={'payload'}:
                args[0]['role']='route';kinds={'route'}
            if not kinds&{'route','surface'}:continue
        elif kind=='contact':
            if kinds not in ({'surface'},{'container'}):continue
        elif kind=='containment':
            if kinds!={'payload'}:continue
        # Unknown double role, dangling/duplicated marks abstain.
        if any(sum(a['role']==r for a in args)>1 for r in kinds if r!='via'):continue
        f=frame(s,ts,lemma,kind,wordspan(s,t),actor,args,'en')
        if f:possibilities.append(f)
    return possibilities[0] if len(possibilities)==1 else None

def postpositions(ts,lang):
    # Separate postpositions (or explicit Hindi genitive+postposition).
    # Do not blindly chop Bengali -তে/-য় endings: they may be part of
    # lexical noun or verbal infinitive. Only source-proven marker below.
    out=[];i=0
    marks=BN_MARKERS if lang=='bn' else HI_MARKERS
    while i<len(ts):
        if lang=='hi' and i+1<len(ts) and ts[i].low in {'के','की','का'} and ts[i+1].low in marks:
            out.append((i,i+2,marks[ts[i+1].low]));i+=2;continue
        if ts[i].low in marks:out.append((i,i+1,marks[ts[i].low]))
        i+=1
    return out

def local_clause(s,ts,lang):
    if len(ts)<2:return
    txt=s[ts[0].start:ts[-1].end]
    if NEG.search(txt) or any(t.low in CONNECT_LOCAL for t in ts):return
    forms=BN_FORMS if lang=='bn' else HI_FORMS
    hits=[]
    for size in range(1,min(5,len(ts))+1):
        phrase=norm(' '.join(t.text for t in ts[-size:]))
        matches=[(k,v) for k,v in forms.items() if norm(k)==phrase]
        if matches:hits.append((size,matches[0][1]))
    if not hits:return
    size,(lemma,kind)=max(hits,key=lambda p:p[0]);verb=span(s,ts[-size:]);pre=ts[:-size]
    if not pre:return
    posts=postpositions(pre,lang)
    # Explicit SOV structure: first actor plus payload separated from
    # remaining marked phrase. Determiner+head can be multiword, but
    # absence of a delimiter is ambiguous and abstains.
    det=BN_DET if lang=='bn' else HI_DET
    # Actor boundary: determiner+one head, or bare single source subject.
    actor_end=2 if pre[0].low in det and len(pre)>1 else 1
    # Hindi ergative marker belongs to clause, not noun head.
    if lang=='hi' and actor_end<len(pre) and pre[actor_end].low=='ने':actor_tokens=pre[:actor_end];actor_end+=1
    else:actor_tokens=pre[:actor_end]
    actor=np(s,actor_tokens,lang)
    if not actor:return
    arguments=[];cursor=actor_end
    for start,end,role in posts:
        if start<cursor:return
        chunk=pre[cursor:start]
        if not chunk:return
        # A marked phrase is the final determiner+head or single nominal
        # head; any earlier exact noun chunk is the patient/payload.
        # E.g. "বলটি বাক্সের ভিতরে" => বলটি + বাক্সের/ভিতরে.
        # Reject 3+ unmarked noun tokens rather than guess compounds.
        cut=0
        for k in range(1,len(chunk)):
            if chunk[k].low in det:cut=k
        if not cut and len(chunk)==2 and chunk[0].low not in det:
            cut=1
        if not cut and len(chunk)==3 and chunk[0].low in det:
            cut=2
        if not cut and len(chunk)>2 and chunk[0].low not in det:return
        if cut:
            payload=np(s,chunk[:cut],lang)
            if not payload or any(a['role']=='payload' for a in arguments):return
            arguments.append(arg(payload,'payload'))
            chunk=chunk[cut:]
        n=np(s,chunk,lang)
        if not n:return
        arguments.append(arg(n,role,span(s,pre[start:end])));cursor=end
    if cursor<len(pre):
        rest=np(s,pre[cursor:],lang)
        if not rest or any(a['role']=='payload' for a in arguments):return
        arguments.append(arg(rest,'payload'))
    kinds={a['role'] for a in arguments}
    if kind=='transport':
        if 'origin' not in kinds or not kinds&{'destination','container'}:return
    elif kind=='pour':
        if not {'payload','origin'}<=kinds or not kinds&{'destination','container'}:return
    elif kind=='placement':
        if not 'payload'in kinds or not kinds&{'surface','container'}:return
    elif kind=='traverse':
        if not kinds&{'route','surface'}:return
    elif kind=='contact':
        if kinds not in ({'surface'},{'container'}):return
    elif kind=='containment':
        if kinds!={'payload'}:return
    elif kind=='fill':return # local fill role ambiguity until explicit grammar
    if not arguments:return
    if any(sum(a['role']==r for a in arguments)>1 for r in kinds if r!='via'):return
    return frame(s,ts,lemma,kind,verb,actor,arguments,lang)

def parse_clause(s,ts):
    lang=language(ts)
    if lang=='en':return english_clause(s,ts)
    if lang in ('bn','hi'):return local_clause(s,ts,lang)
    return None

def ambiguous_action(tokens,lang):
    # A broad pre-verb span containing several incompatible noun heads
    # is not a valid participant. In the explicit directional subset
    # this is a reason to abstain from action, not hand a malformed
    # graph to the old icon director. Ordinary unsupported prose keeps
    # existing fallback. Relative/coordinate clauses may have an
    # independently supported V82 graph, so don't blanket-suppress.
    if lang!='en' or not tokens:return False
    candidates=[(i,EN_FORMS[t.low]) for i,t in enumerate(tokens) if i and t.low in EN_FORMS and EN_FORMS[t.low][1] in ('transport','pour','placement','traverse','contact')]
    for i,(lemma,kind) in candidates:
        before=tokens[:i];tail=tokens[i+1:]
        if len(before)>4 and not any(t.low in CONNECT_EN for t in before) and (kind=='traverse' or any(t.low in EN_MARKERS for t in tail)):
            return True
    return False

def compile_ir(s):
    """One bounded event per fully validated clause; no partial unsupported
    independent clauses become confident whole-scene events. Explicit
    punctuation and conjunctions preserve exact source ownership."""
    if not isinstance(s,str) or len(s)>2500:return {'version':1,'status':'abstain','events':[],'reason':'source bounds'}
    ts=tokenize(s);lang=language(ts)
    if lang not in ('en','bn','hi') or not ts:return {'version':1,'status':'abstain','events':[],'reason':'mixed or unsupported script'}
    # Sentence/punctuation boundaries are source spans; a comma is not
    # automatically an event boundary. Try strict whole grammar first,
    # otherwise split into two asserted finite clauses only.
    groups=[];group=[];last=None
    for t in ts:
        if last is not None and re.search(r'[;.!?।]',s[last.end:t.start]):
            if group:groups.append(group)
            group=[]
        group.append(t);last=t
    if group:groups.append(group)
    events=[]
    for group in groups:
        whole=parse_clause(s,group)
        if whole:events.append(whole);continue
        split=[]
        for i,t in enumerate(group):
            if not i:continue
            boundary=bool(re.search(r',',s[group[i-1].end:t.start]))
            con=t.low in (CONNECT_EN if lang=='en' else CONNECT_LOCAL)
            if boundary or con:split.append((i,i+1 if con else i))
        accepted=[]
        for left,right in split:
            a=parse_clause(s,group[:left]);b=parse_clause(s,group[right:])
            if a and b:accepted.append((a,b))
        if len(accepted)==1:events.extend(accepted[0])
        else:return {'version':1,'status':'abstain','language':lang,'events':[],'reason':'ambiguous, conditional or unsupported clause','unsafeAction':ambiguous_action(group,lang) and not NEG.search(s[group[0].start:group[-1].end])}
    if not events or len(events)>4:return {'version':1,'status':'abstain','language':lang,'events':[],'reason':'no bounded event'}
    return {'version':1,'status':'compiled','language':lang,'events':events}
