"""PulseCut original motion compositor. Python stdlib; runs at generation time.
The browser owns audio decode, exact subtitle timing, preview and editable layer
rendering. This function receives only source text and bounded timing signals,
not voice recordings, URLs, media or project files. No AI/model/dependencies.
"""
import json, math, re, sys, unicodedata
from http.server import BaseHTTPRequestHandler

# Vercel can discover a WSGI callable at module scope before loading the
# complete planner. Keep it near the imports and use the same bounded
# processing and same-origin checks as the local HTTP handler.
def application(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    def respond(status, data, content_type="application/json"):
        reasons = {200:"OK", 400:"Bad Request", 403:"Forbidden",
                   413:"Request Entity Too Large", 500:"Internal Server Error",
                   501:"Not Implemented"}
        raw = data if isinstance(data, bytes) else json.dumps(data).encode()
        start_response(str(status)+" "+reasons[status], [
            ("Content-Type", content_type),
            ("Cache-Control", "no-store"), ("Content-Length", str(len(raw)))])
        return [raw]
    if method != "POST":
        return respond(501, {"error":"Unsupported request method"})
    try:
        if environ.get("HTTP_SEC_FETCH_SITE","same-origin")=="cross-site":
            return respond(403, {"error":"Cross-site request rejected"})
        origin=environ.get("HTTP_ORIGIN")
        host=environ.get("HTTP_HOST","")
        if origin and origin.rstrip("/") not in ("https://"+host,"http://"+host):
            return respond(403, {"error":"Same-origin request required"})
        length=int(environ.get("CONTENT_LENGTH","0"))
        if length<=0 or length>LIMIT:
            return respond(413, {"error":"Motion request exceeds size limit"})
        raw=process(environ["wsgi.input"].read(length))
        return respond(200, raw, "application/json; charset=utf-8")
    except (ValueError,TypeError,KeyError,AttributeError,OverflowError):
        return respond(400, {"error":"Invalid motion source or unsupported size"})
    except Exception:
        return respond(500, {"error":"Python motion composer could not complete"})

app = application

class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            if self.headers.get("Sec-Fetch-Site","same-origin")=="cross-site":self.reply(403,{"error":"Cross-site request rejected"});return
            origin=self.headers.get("Origin")
            if origin and origin.rstrip("/") not in ("https://"+self.headers.get("Host",""),"http://"+self.headers.get("Host","")):self.reply(403,{"error":"Same-origin request required"});return
            length=int(self.headers.get("Content-Length","0"))
            if length<=0 or length>LIMIT:self.reply(413,{"error":"Motion request exceeds size limit"});return
            raw=process(self.rfile.read(length))
            self.send_response(200);self.send_header("Content-Type","application/json; charset=utf-8");self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
        except (ValueError,TypeError,KeyError,AttributeError,OverflowError):
            self.reply(400,{"error":"Invalid motion source or unsupported size"})
        except Exception:self.reply(500,{"error":"Python motion composer could not complete"})
    def reply(self,status,data):
        raw=json.dumps(data).encode();self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
    def log_message(self,*args):pass


VERSION = "pulse-python-motion/1"
LIMIT = 384 * 1024
OUTPUT_LIMIT = 6 * 1024 * 1024
INK, PAPER, WHITE, MUTE, ORANGE, LIME = "#10151C", "#EEECE1", "#F4F0E5", "#83919D", "#FF7044", "#CBF86F"
DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯०१२३४५६७८९", "01234567890123456789")
WORD = re.compile(r"[^\W_]+(?:['’][^\W_]+)*", re.UNICODE)
QTY = re.compile(r"(?<!\w)([+-]?[\d০-৯०-९]+(?:,[\d০-৯०-९]+)*(?:\.[\d০-৯०-९]+)?)(?:\s*(%|percent(?:age)?|kilomet(?:er|re)s?|km|met(?:er|re)s?|m|centimet(?:er|re)s?|cm|seconds?|minutes?|hours?|years?|times|kg|million|billion|lakh|crore|কিলোমিটার|কিমি|মিটার|শতাংশ|সেকেন্ড|মিনিট|ঘণ্টা|বছর|কোটি|লক্ষ|কেজি|किलोमीटर|मीटर|प्रतिशत|सेकंड|मिनट|घंटे|वर्ष|साल|करोड़|लाख))(?![\w%])",re.I)
REL = [
 ("comparison",re.compile(r"\s+(versus|vs\.?|compared (?:with|to)|whereas|in contrast to|বনাম|তুলনায়|बनाम|की तुलना में)\s+",re.I)),
 ("contrast",re.compile(r"\s*[,;]?\s+(but|however|yet|কিন্তু|তবু|বরং|लेकिन|मगर|बल्कि)\s+",re.I)),
 ("cause",re.compile(r"\s*[,;]?\s+(because|therefore|as a result|so that|leads? to|causes?|ফলে|কারণ|তাই|क्योंकि|इसलिए|जिससे)\s+",re.I)),
 ("sequence",re.compile(r"\s*[,;]?\s+(then|after that|followed by|next|finally|তারপর|এরপর|সবশেষে|फिर|उसके बाद|अंत में)\s+",re.I)),
]
EXPLICIT = re.compile(r"\b(?:show|display|insert|use|cut to|look at|see)\s+(?:(?:us|the|a|an|some|actual|real|archival|original|close-up|wide)\s+)*(photo(?:graph)?s?|images?|pictures?|footage|video(?: clip)?s?|clips?|svg(?: illustrations?)?|illustrations?)\s+(?:of|showing|depicting|from)\s+([^.!?;]+?)(?=\s+(?:and then|then|and (?:show|display|insert|use|cut to))\b|[.!?;]|$)",re.I)
CONCRETE = re.compile(r"\b(?:people|person|man|woman|child|farmer|worker|soldier|animal|bird|dog|cat|fish|boat|ship|train|car|bicycle|road|bridge|station|building|factory|village|city|town|river|mountain|forest|field|house|school|hospital|airplane|aircraft|tree|flower|apple|bottle|book|ball|lantern|mailbox|machine|submarine|cave|vehicle|tool|waterfall|desert|island|temple|mosque|church|market|street|coast|glacier|bank|dam)s?\b|মানুষ|মহিলা|শিশু|চাষি|কৃষক|গাড়ি|রেল|নৌকা|জাহাজ|বাড়ি|বাড়ি|গ্রাম|শহর|পাহাড়|নদী|বন|গাছ|পাখি|মাছ|রাস্তা|সেতু|কারখানা|বাজার|लोग|आदमी|महिला|बच्चा|किसान|गाड़ी|ट्रेन|नाव|जहाज|गाँव|शहर|पहाड़|नदी|जंगल|पेड़|चिड़िया|सड़क|पुल|कारखाना",re.I)
ABSTRACT = re.compile(r"\b(?:idea|concept|thought|attention|focus|process|time|information|knowledge|memory|energy|light|sunlight|pressure|temperature|signal|data|network|system|sequence|task|flow|work|freedom|value|cost|money|income|poverty|society|justice|love|fear|history|future)\b|চিন্তা|মনোযোগ|সময়|তথ্য|স্মৃতি|আলো|চাপ|শক্তি|অর্থ|স্বাধীনতা|ব্যবস্থা|ध्यान|विचार|समय|जानकारी|याद|प्रकाश|दबाव|शक्ति|व्यवस्था",re.I)
PHYSICAL = re.compile(r"\b(?:walk|run|move|float|fly|fall|roll|drive|swim|arrive|reach|sink|drift|carry|build|burn|stand|rest|lie|sit|wait|gather|watch|hold|travel|climb|descend|crush)(?:s|es|ed|ing)?\b|চলে|হাঁটে|দৌড়|ভাস|উড়|পড়|নামে|ডুবে|দাঁড়|বসে|चल|दौड़|तैर|उड़|गिर|उतर|डूब|बैठ",re.I)
SPLIT = re.compile(r"\b(?:split|separate|scatter|fragment|break apart|interrupt|divide)(?:s|ed|ing|ion)?\b|ভেঙে|ভাগ|বিচ্ছিন্ন|टूट|विभाजित|बँट",re.I)
JOIN = re.compile(r"\b(?:rejoin|reunite|reassemble|reconnect|regroup|resume|restore|come together|comes together)(?:s|ed|ing)?\b|জুড়ে|আবার এক|পুনরায়|फिर जुड़|दोबारा जुड़",re.I)
STREAM = re.compile(r"\b(?:signal|stream|flow|information|attention|focus|process|work|task|sequence|network|group|system|data packets?)s?\b|মনোযোগ|প্রবাহ|সংকেত|তথ্য|দল|काम|ध्यान|प्रवाह|संकेत|सूचना",re.I)
# English capitalization is only additional evidence for specific places /
# named entities, never the only path for non-Latin material.
NAME = re.compile(r"(?<!\w)(?:[A-Z][a-z]{2,}(?:[- ][A-Z][a-z]{2,})+|(?:the|at|in|of|from|near|beside)\s+[A-Z][a-z]{2,})\b")
NEGATED = re.compile(r"\b(?:not|never|cannot|no longer|without|isn't|doesn't|didn't)\b|(?<!\w)(?:না|নেই|নয়|नहीं|मत|बिना)(?!\w)",re.I)
VISIBILITY = re.compile(r"\b(?:light|sunlight|glow|brightness|illumination|visibility|signal|image|colour|color)\b|আলো|উজ্জ্বল|দৃশ্য|সংকেত|প্রকাশ|प्रकाश|रोशनी|चमक|संकेत",re.I)
ABSENCE = re.compile(r"\b(?:gone|disappears?|vanishes?|fades? away|lost|goes? dark|goes? out|is absent|no longer visible)\b|হারিয়ে|নিভে|অদৃশ্য|মুছে|गायब|बुझ|लुप्त",re.I)
EMERGENCE = re.compile(r"\b(?:makes?|creates?|produces?|generates?|emits?|appears?|emerges?|lights? up|returns?|recovers?)\b|তৈরি|জন্ম|জ্বলে|উৎপন্ন|ফিরে|बनाता|बनाती|पैदा|उत्पन्न|जलता|लौट",re.I)
CHANGE = [
 ("expand",re.compile(r"\b(?:grows?|expands?|increases?|rises?|spreads?|enlarges?)\b|বাড়ে|বৃদ্ধি|প্রসারিত|बढ़|फैल",re.I)),
 ("compress",re.compile(r"\b(?:shrinks?|contracts?|decreases?|compresses?|crushes?|reduces?)\b|সংকুচিত|কমে|চাপা|सिकुड़|घट|दब",re.I))
]
def state_change(text):
    if VISIBILITY.search(text):
        a=ABSENCE.search(text)
        b=EMERGENCE.search(text)
        # Affirmed disappearance/recovery only; grammar uncertainty
        # does not authorize an invented causal diagram.
        if a and not b:return ("absence",a.group(0),VISIBILITY.search(text).group(0))
        if b and not NEGATED.search(text):return ("emergence",b.group(0),VISIBILITY.search(text).group(0))
    if not NEGATED.search(text):
        for name,rx in CHANGE:
            m=rx.search(text)
            if m and not re.search(r"[?？]|\b(?:might|may|could|would|if)\b",text,re.I):
                return (name,m.group(0),"")
    return None
DROP_WORDS = {"a","an","the","this","that","these","those","our","your","some","one","two","three","many","of","to","at","in","on","by","if","then","and","or","but","it","is","are","be","was","were","has","have","had","with","from","their","for","as","so","এর","এই","ওই","একটি","একটা","এবং","আর","করে","হয়","होता","है","के","की","का","एक","और","से","में"}
PUNCT = " \t\r\n.,;:!?।—–-"
def clean(s): return re.sub(r"\s+"," ",str(s or "")).strip(PUNCT)
def clip(s,n=100): 
    s = clean(s)
    if len(s)<=n:return s
    return (s[:n].rsplit(" ",1)[0] or s[:n]).rstrip(PUNCT)+"…"
def finite(n):return isinstance(n,(int,float)) and not isinstance(n,bool) and math.isfinite(n)
def clamp(n,a,b):return max(a,min(b,n))
def r(n):return round(n,5)
def tokens(s):return [m.group(0).casefold() for m in WORD.finditer(unicodedata.normalize("NFKC",s))]
def qtys(s):
    out=[]
    for m in QTY.finditer(s):
        raw=m.group(1).translate(DIGITS)
        if "," in raw and not re.fullmatch(r"[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[+-]?\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d+)?",raw):continue
        try:v=float(raw.replace(",",""))
        except ValueError:continue
        if not math.isfinite(v):continue
        u=m.group(2).casefold(); kind="percent" if u in ("%", "percent","percentage","শতাংশ","प्रतिशत") else "length" if re.fullmatch(r"(?:kilomet(?:er|re)s?|km|met(?:er|re)s?|m|centimet(?:er|re)s?|cm|কিমি|মিটার|কিলোমিটার|मीटर|किलोमीटर)",u,re.I) else u
        factor=1000 if re.match(r"km|kilo|কিমি|কিলো|किलो",u) else .01 if re.match(r"cm|centi",u) else 1
        out.append({"literal":m.group(0),"value":v,"unit":u,"kind":kind,"normalized":v*factor,"start":m.start(),"end":m.end()})
    return out
def relations(s):
    for kind,rx in REL:
        m=rx.search(s)
        if m:
            a,b=clean(s[:m.start()]),clean(s[m.end():])
            if len(a)>2 and len(b)>2:return kind,a,m.group(1),b
    return None
def source_subject(s):
    for c in s.get("claims",[]):
        t=clean(c.get("text"))
        if t and len(t)<38 and not all(w in DROP_WORDS for w in tokens(t)):return t
    t=s["caption"]
    return " ".join(t.split()[:4])
def media_requests(s):
    text=s["caption"]; out=[]
    def add(kind,sub,anchor):
        sub=clean(sub)
        if not sub or len(sub)>130 or any(x["subject"].casefold()==sub.casefold() for x in out):return
        if anchor.casefold() not in text.casefold():return
        out.append({"kind":kind,"sourceText":anchor,"subject":sub})
    for m in EXPLICIT.finditer(text):
        kind="video" if re.search(r"footage|video|clip",m.group(1),re.I) else "svg" if re.search(r"svg|illustration",m.group(1),re.I) else "image"
        add(kind,m.group(2),m.group(0))
    if out:return out[:3]
    # A hypothetical spatial comparison is far clearer as a diagram
    # than as a photo of the named landmark.
    if re.search(r"\b(?:if|would|could|imagine)\b",text,re.I) and re.search(r"\b(?:drop(?:ped|s|ping)?|peak|underwater|depth|compare)\b",text,re.I):return []
    # An observation described as photographed/filmed needs the real
    # evidence, not a made-up species/individual appearance.
    if re.search(r"\b(?:filmed|photographed|recorded)\b",text,re.I):
        subject=re.search(r"\b(?:a|an)\s+(?:[A-Za-z-]+\s+){0,3}([A-Za-z-]+)(?=,|\s+(?:drifts?|swims?|moves?|was|is|has)\b)",text,re.I)
        if subject:add("video",subject.group(1),subject.group(1))
        if out:return out
    # Real named evidence is different from a merely symbolic concept:
    # don't draw a fake historical object, place or person. Keep a slot.
    for m in NAME.finditer(text):
        sub=re.sub(r"^(?:the|at|in|of|from|near|beside)\s+","",m.group(0),flags=re.I)
        if len(sub.split())==1 and sub in ("The","This","That","Why","What","When","How","First","Next","Finally"):continue
        if ABSTRACT.fullmatch(sub) or NEGATED.search(sub):continue
        add("image",sub,m.group(0))
    if out:return out[:2]
    # Known tangible source roles only. Physical motion requests moving
    # media; stationary setting/object descriptions request a photograph.
    if NEGATED.search(text) or re.search(r"[?？]",text):return out
    # Use exact source graph noun phrases, not arbitrary nearby words.
    # A scoped literal noun grammar also covers supported nouns absent
    # from the older graph catalog. Only nominal contexts are eligible.
    claims=[c for c in s.get("claims",[]) if CONCRETE.search(c.get("text","")) and not ABSTRACT.search(c.get("text",""))]
    action=bool(PHYSICAL.search(text))
    literal=literal_art_subjects(s)
    spatial=bool(re.search(r"\b(?:beside|next to|near|above|below|left of|right of|atop|on top of|on|along|under)\b",text,re.I))
    if literal and not qtys(text) and (any(procedural_family(v) for v in literal) or spatial or not claims):
        # Additional recognised nouns only if the narration relates
        # them physically; absent a link retain the primary actor.
        for subject in literal[:3 if spatial or action or len(claims)>1 else 1]:add("video" if action else "image",subject,subject)
        if out:return out
    if claims and not qtys(text):
        for c in claims[:2 if action else 1]:
            add("video" if action else "image",c["text"],c["text"])
    return out[:2]
# Model-free native anatomical/structural geometry. Families describe
# actual source subjects, never a stock image, external media or a claim
# to reproduce the appearance of a particular historic record. Named
# examples map to a known physical class, not a stored scene.
FACTUAL_FAMILIES = [
 ("liner",r"\b(?:Titanic|ocean liner|passenger liner|cruise ship)\b|টাইটানিক|टाइटैनिक"),
 ("snailfish",r"\b(?:snailfish|liparid)\b|স্নেইলফিশ|स्नेलफिश"),
 ("fish",r"\b(?:fish|trout|salmon|carp|goldfish)\b|মাছ|मछली"),
 ("submarine",r"\b(?:submarine|submersible)\b|ডুবোজাহাজ|पनडुब्बी"),
 ("ship",r"\b(?:boat|ship|vessel|ferry|canoe|sailboat)s?\b|নৌকা|জাহাজ|नाव|जहाज"),
 ("bicycle",r"\b(?:bicycles?|bikes?|(?<!sleep\s)(?<!life\s)(?<!water\s)(?<!carbon\s)(?<!business\s)(?<!market\s)(?<!news\s)(?<!feedback\s)(?<!charge\s)(?<!battery\s)(?<!growth\s)(?<!economic\s)(?<!lunar\s)(?<!solar\s)(?<!circadian\s)(?<!sales\s)(?<!product\s)(?<!clock\s)(?<!cpu\s)cycles?)\b|সাইকেল|साइकिल"),
 ("train",r"\b(?:train|locomotive|railcar)s?\b|ট্রেন|রেল|ट्रेन"),
 ("car",r"\b(?:car|truck|bus|vehicle)s?\b|গাড়ি|গাড়ি|गाड़ी"),
 ("bridge",r"\b(?:bridge|viaduct)s?\b|সেতু|পুল|पुल"),
 ("settlement",r"\b(?:city|cities|town|village|settlement)s?\b|গ্রাম|শহর|गाँव|शहर"),
 ("building",r"\b(?:house|cottage|building|school|hospital|factory|tower|temple|mosque|church|station)s?\b|বাড়ি|বাড়ি|ঘর|কারখানা|मकान|घर|कारखाना"),
 ("tree",r"\b(?:tree|forest|pine|oak|palm)s?\b|গাছ|বন|पेड़|जंगल"),
 ("mountain",r"\b(?:mountain|peak|summit|Everest|hill)s?\b|পাহাড়|पहाड़"),
 ("bird",r"\b(?:bird|sparrow|pigeon|eagle|dove|owl)s?\b|পাখি|चिड़िया"),
 ("pet",r"\b(?:dog|cat|puppy|kitten|fox)s?\b|কুকুর|বিড়াল|कुत्ता|बिल्ली"),
 ("human",r"\b(?:man|woman|person|people|child|farmer|worker)s?\b|মানুষ|মহিলা|শিশু|কৃষক|आदमी|महिला|बच्चा|किसान"),
 ("book",r"\b(?:book|notebook)s?\b|বই|किताब"),
 ("bottle",r"\b(?:bottle|flask)s?\b|বোতল|बोतल"),
 ("apple",r"\b(?:apple|fruit)s?\b|আপেল|सेब"),
 ("sphere",r"\b(?:ball|sphere|globe)s?\b|বল|गेंद"),
 ("river",r"\b(?:river|lake|waterfall|coast|sea)s?\b|নদী|সমুদ্র|नदी|समुद्र"),
]

# Source-driven reusable part grammar. Each path is a native editable
# primitive; families combine geometry, not pre-rendered pictures/scenes.
PROCEDURAL_FAMILIES = {
    "balloon": r"balloons?",
    "flower": r"flowers?|roses?|tulips?|sunflowers?|dais(?:y|ies)",
    "leaf": r"lea(?:f|ves)",
    "box": r"box(?:es)?|cartons?|crates?|cubes?",
    "road": r"roads?|highways?|streets?|footpaths?",
    "village": r"villages?|hamlets?",
    "aircraft": r"airplanes?|planes?|aircraft|aeroplanes?|helicopters?",
    "clock": r"clocks?|watches?",
    "gear": r"gears?|cogwheels?|sprockets?",
    "pulley": r"pulleys?",
    "lamp": r"lamps?|lanterns?|flashlights?|torches?",
    "phone": r"smartphones?|cellphones?|phones?",
    "computer": r"laptops?|computers?|monitors?",
    "chair": r"chairs?|stools?",
    "table": r"tables?|desks?",
    "cup": r"cups?|mugs?|glasses?",
    "key": r"keys?",
    "hammer": r"hammers?|mallets?",
    "wrench": r"wrench(?:es)?|spanners?",
    "scissors": r"scissors?",
    "umbrella": r"umbrellas?|parasols?",
    "cloud": r"clouds?",
    "sun": r"sun",
    "moon": r"moon",
    "planet": r"planets?|Earth|Mars",
    "volcano": r"volcano(?:es)?",
    "battery": r"batter(?:y|ies)",
    "magnet": r"magnets?",
    "turbine": r"turbines?|windmills?",
    "door": r"doors?|gates?",
    "window": r"windows?",
    "basket": r"baskets?",
    "pencil": r"pencils?|pens?",
    "banana": r"bananas?",
    "orange": r"oranges?",
}
# Boundaries matter: e.g. 'key reason', 'phone call' and 'monitoring'
# are not silent permission to insert unrelated pictures.
ART_COLORS={"red":"#C95749","green":"#6C9D67","blue":"#579AC8","yellow":"#E8BF53",
            "brown":"#A4805C","white":"#F1EFE3","black":"#303943","orange":"#E69549",
            "pink":"#D9809F","purple":"#976BB8","gray":"#87929D","grey":"#87929D"}
ART_ATTR=r"(?:red|green|blue|yellow|brown|white|black|orange|pink|purple|gray|grey|small|large|big|tiny|tall|short|long|round|square|wooden|metal|steel|glass|open|closed|old|young|flying|standing|sitting)"
ART_NOUN=r"(?:"+ "|".join(PROCEDURAL_FAMILIES.values())+")"
ART_PATTERN=re.compile(r"\b(?:(?:"+ART_ATTR+r")\s+){0,4}"+ART_NOUN+r"\b",re.I)
def procedural_family(subject):
    return next((k for k,rx in PROCEDURAL_FAMILIES.items() if re.search(r"\b(?:"+rx+r")\s*$",subject,re.I)),None)

def literal_art_subjects(scene):
    text=scene["caption"]
    results=[]
    # Match known supported noun heads with exact preceding modifiers.
    # Source graph establishes nominal scope; fallback requires an
    # explicit article/qualifier, not an arbitrary abstract token.
    claims=scene.get("claims",[])
    for c in claims:
        # A graph actor can contain coordinated noun phrases; each head
        # gets independent editable art, never one chosen family for both.
        for clause in re.split(r"\s+(?:and|versus|vs\.?|whereas)\s+(?=(?:a|an|the|"+ART_ATTR+r")\b)",c.get("text",""),flags=re.I):
            phrase=clean(clause)
            if not phrase or ABSTRACT.search(phrase):continue
            if procedural_family(phrase) or any(re.search(rx,phrase,re.I) for _,rx in FACTUAL_FAMILIES):
                match=re.search(re.escape(phrase),text,re.I)
                if match:results.append((match.start(),match.group(0)))
    for m in ART_PATTERN.finditer(text):
        phrase=m.group(0);family=procedural_family(phrase)
        if not family:continue
        before=text[max(0,m.start()-15):m.start()]
        after=text[m.end():m.end()+16]
        if not (re.search(r"\b(?:a|an|the|this|that|two|three|several|some|one|each)\s+$",before,re.I) or len(phrase.split())>1 or any(x<=m.start()<x+len(v) for x,v in results)):continue
        # Common noun compounds that explicitly denote a different
        # concept; never promote a metaphorical noun to physical art.
        if re.match(r"\s+(?:reason|factor|issue|point|idea|call|number|software|screening)\b",after,re.I):continue
        if not any(x<=m.start() and x+len(v)>=m.end() for x,v in results):results.append((m.start(),phrase))
    # Existing older geometry families are also eligible when the
    # graph has no matching head. A literal determiner/qualifier scopes
    # the noun; never use a word inside a metaphoric compound.
    for _,rx in FACTUAL_FAMILIES:
        for m in re.finditer(rx,text,re.I):
            head=m.group(0)
            if any(a<=m.start() and a+len(v)>=m.end() for a,v in results):continue
            before=text[max(0,m.start()-58):m.start()]
            qualifier=re.search(r"\b(?:(?:a|an|the|this|that|one|two|three)\s+)(?:(?:"+ART_ATTR+r")\s+){0,4}$",before,re.I)
            if not qualifier:continue
            if re.match(r"\s+(?:of (?:life|thought|the mind)|reason|factor|review|idea|software|industry|market)\b",text[m.end():],re.I):continue
            start=m.start()-len(qualifier.group(0))
            results.append((start,text[start:m.end()]))
    # Stable independent source identities, preserving repeated nouns
    # with different qualifiers instead of coalescing by family.
    out=[]
    for _,value in sorted(results):
        if value.casefold() not in [v.casefold() for v in out]:out.append(value)
    return out

# Adjacent, positively asserted reference only. A pronoun may continue
# one visible entity, never choose from multiple possible antecedents.
REFERENCE_PRONOUN=re.compile(r"^\s*(it|this|that)(?=\s+)|^\s*(এটি|সেটি|ওটি|यह|वह)(?=\s+)",re.I)
REFERENCE_ACTION=re.compile(r"\b(?:floats?|rises?|sinks?|falls?|moves?|rolls?|turns?|spins?|rotates?|travels?|drifts?|flies?|opens?|closes?|stays?|remains?|rests?|waits?|stops?|continues?|grows?|shrinks?)\b|ভাস|উঠ|নাম|ঘোর|চল|থেমে|तैर|घूम|चल|रुक",re.I)
def subject_head(phrase):
    ws=tokens(phrase)
    return ws[-1] if ws else ""
def reference_art(scene,requests,prior_scene,prior_source,prior_requests,prior_context=()):
    # Explicit negated motion still describes the existing actor, not an
    # absent object. Don't preserve an actor when existence itself is
    # denied or other negation is ambiguous.
    negative_motion=bool(re.search(r"\b(?:does not|did not|doesn't|didn't|will not|never)\s+(?:move|rotate|turn|fall|rise|roll|float|travel|spin|fly|swim)\b",scene["caption"],re.I))
    if not prior_scene or not prior_source or qtys(scene["caption"]) or (NEGATED.search(scene["caption"]) and not negative_motion) or re.search(r"[?？]",scene["caption"]):return requests,{}
    prior_state=state_change(prior_source["caption"])
    if prior_state and prior_state[0]=="absence":return requests,{}
    prior_art=[e for e in prior_scene["elements"] if e.get("vectorForge") and e.get("reservedMedia")]
    # A native Deep Dive diagram can also have one source-owned native
    # illustration without a media replacement slot. Its anchor still
    # has to match the previous exact source request.
    if not prior_art and len(prior_requests)==1:
        old=prior_requests[0]
        matches=[e for e in prior_scene["elements"] if e.get("vectorForge") and e["label"].startswith("Deep Dive ·") and tokens(e.get("semanticVisualAnchor",{}).get("sourceText",""))==tokens(old["sourceText"])]
        if len(matches)==1:prior_art=[{**matches[0],"reservedMedia":old}]
    if scene.get("_explainerTiming"):
        # An explicit definite noun can name a specific existing actor
        # or setting even when the previous shot had a second subject.
        # Different newly spoken colours/qualifiers still create new art.
        candidates=list(prior_art)
        for e in prior_context:
            if not any(x.get("id")==e.get("id") for x in candidates):candidates.append(e)
        current=scene["caption"];held={}
        stripdet=lambda v:re.sub(r"^(?:a|an|the|this|that)\s+","",clean(v),flags=re.I).casefold()
        for req in requests:
            phrase=clean(req["subject"]);name=stripdet(phrase);head=subject_head(phrase)
            hit=re.search(re.escape(req["sourceText"]),current,re.I)
            definite=bool(re.match(r"^(?:the|this|that)\s+",phrase,re.I) or hit and re.search(r"\b(?:the|this|that)\s+$",current[max(0,hit.start()-14):hit.start()],re.I))
            if not definite:continue
            eligible=[e for e in candidates if subject_head(e["reservedMedia"]["subject"])==head and (name==head or name==stripdet(e["reservedMedia"]["subject"]))]
            if len(eligible)==1:held[req["sourceText"].casefold()]=eligible[0]
        if held:return requests,held
        pronoun=REFERENCE_PRONOUN.search(current)
        if pronoun and REFERENCE_ACTION.search(current[pronoun.end():]) and len(prior_art)>1:
            actor_claims=[clean(c.get("text","")) for c in prior_source.get("claims",[]) if c.get("role") in ("actor","subject")]
            owned=[e for e in prior_art if any(e["reservedMedia"]["sourceText"].casefold() in claim.casefold() or claim.casefold() in e["reservedMedia"]["sourceText"].casefold() for claim in actor_claims if claim)]
            if len(owned)==1:
                cue=pronoun.group(1) or pronoun.group(2);old=owned[0]["reservedMedia"]
                return [{"kind":"video","subject":old["subject"],"sourceText":cue}]+requests[:2],{cue.casefold():owned[0]}
    if len(prior_art)!=1 or len(prior_requests)!=1:return requests,{}
    # The earlier sentence must not have a second supported noun that
    # happened to be hidden by an incomplete graph.
    prior_literal=literal_art_subjects(prior_source)
    prev=prior_art[0];old=prev["reservedMedia"];head=subject_head(old["subject"])
    source_clause=prior_source["caption"]
    if scene.get("_explainerTiming"):
        owned=old["subject"].casefold()
        # Deduplicate nested phrase candidates for the exact same noun.
        # Two distinct qualified actors remain ambiguous.
        if prior_literal and all(subject_head(v)==head and (owned in v.casefold() or v.casefold() in owned) for v in prior_literal):
            prior_literal=prior_literal[:1]
        # A leading adjunct does not introduce a second actor when all
        # supported actor evidence belongs after its explicit comma.
        if "," in source_clause and owned in source_clause.rsplit(",",1)[-1].casefold():
            source_clause=source_clause.rsplit(",",1)[-1]
    if len(prior_literal)>1 or re.search(r"\b(?:and|versus|or|another)\b",source_clause,re.I):return requests,{}
    current=scene["caption"];m=REFERENCE_PRONOUN.search(current)
    if m and REFERENCE_ACTION.search(current[m.end():]):
        # New source context may coexist with the same explicit actor.
        pronoun=m.group(1) or m.group(2)
        req={"kind":"video","subject":old["subject"],"sourceText":pronoun}
        return [req]+requests[:2],{pronoun.casefold():prev}
    # Definite exact noun reference without a newly described adjective
    # inherits previous appearance. Do not equate dog/cat or red/blue.
    for req in requests:
        if subject_head(req["subject"])!=head:continue
        name=clean(req["subject"])
        explicit=bool(re.fullmatch(r"(?i)(?:the|this|that)\s+"+re.escape(head),name))
        at=re.search(re.escape(req["sourceText"]),current,re.I)
        definite_prefix=bool(at and name.casefold()==head and re.search(r"\b(?:the|this|that)\s+$",current[max(0,at.start()-14):at.start()],re.I))
        if not (explicit or definite_prefix):continue
        return requests,{req["sourceText"].casefold():prev}
    return requests,{}
def hold_continuing_subjects(prior_scene,continuity):
    # The ordinary exit pass may fade an object during trailing breath.
    # If the next actual cue explicitly retains this exact subject,
    # suppress ONLY that generic late fade, not its earlier entrance
    # or any intentional source disappearance.
    if not prior_scene:return
    ids={e["id"] for e in continuity.values()}
    for e in prior_scene["elements"]:
        if e["id"] not in ids:continue
        track=e.get("motionTracks",{}).get("opacity",[])
        if len(track)>=2 and track[-1]["value"]<=.01 and track[-1]["at"]>=.999 and track[-2]["value"]>=.95 and track[-2]["at"]>=.55:
            track[-2]["easing"]="hold";track[-1]["value"]=1;track[-1]["easing"]="hold"
def inherited_art(element):
    doc=element["vectorForge"];paths=[(p["d"],p["fill"],p["stroke"],p["strokeWidth"],p["opacity"]) for p in doc["paths"]]
    label=element["label"].split(" · ",1)[0]
    return label,tuple(doc["viewBox"]),paths

class PartArt:
    def __init__(self,subject,base="#6996AB",view=(0,0,160,100)):
        self.subject=subject;self.view=view;self.parts=[]
        self.paint=next((c for word,c in ART_COLORS.items() if re.search(r"\b"+word+r"\b(?=\s+\w)",subject,re.I)),base)
        self.ink="#263943";self.light="#E3E9DE";self.shade="#405D6A";self.mid="#A3B5B6"
    def has(self,pattern):return bool(re.search(r"\b(?:"+pattern+r")\b",self.subject,re.I))
    def path(self,d,fill=None,stroke="none",width=0,opacity=1):
        self.parts.append((d,fill or self.paint,stroke,width,opacity))
    def poly(self,pts,fill=None,opacity=1):
        self.path("M "+" L ".join(f"{x:.3f} {y:.3f}" for x,y in pts)+" Z",fill,opacity=opacity)
    def line(self,pts,color=None,width=1.5,opacity=1):
        self.path("M "+" L ".join(f"{x:.3f} {y:.3f}" for x,y in pts),"none",color or self.ink,width,opacity)
    def rect(self,x,y,w,h,fill=None,opacity=1):
        self.path(f"M {x} {y} H {x+w} V {y+h} H {x} Z",fill,opacity=opacity)
    def oval(self,x,y,rx,ry,fill=None,opacity=1):
        self.path(f"M {x} {y-ry} A {rx} {ry} 0 1 1 {x} {y+ry} A {rx} {ry} 0 1 1 {x} {y-ry} Z",fill,opacity=opacity)
    def radial(self,cx,cy,count,r0,r1,fill=None):
        pts=[]
        for i in range(count*2):
            a=-math.pi/2+i*math.pi/count;rr=r1 if i%2 else r0
            pts.append((cx+rr*math.cos(a),cy+rr*math.sin(a)))
        self.poly(pts,fill)
    def house(self,x,y,w,h,wall=None):
        self.rect(x,y+h*.30,w,h*.70,wall or self.paint)
        self.poly([(x-w*.09,y+h*.34),(x+w*.50,y),(x+w*1.09,y+h*.34)],self.shade)
        self.rect(x+w*.44,y+h*.60,w*.19,h*.40,self.ink)
        for a in (.13,.67):
            self.rect(x+w*a,y+h*.45,w*.19,h*.19,self.light)
            self.line([(x+w*(a+.095),y+h*.45),(x+w*(a+.095),y+h*.64)],self.shade,.7)
    def rim(self,x,y,rx,ry,fill=None):
        self.oval(x,y,rx,ry,fill or self.ink);self.oval(x,y,rx*.76,ry*.67,self.shade)
    def output(self,label):return label,self.view,self.parts

def procedural_art(family,subject,source_material=False):
    a=PartArt(subject)
    # Use the source's material rather than a universal blue fill.
    # An explicit literal colour always takes precedence. This choice
    # is opt-in for Default and does not change earlier style engines.
    if source_material and a.paint=="#6996AB":
        if a.has("wooden|wood|timber"):a.paint,a.shade,a.mid,a.light="#B88E63","#76563B","#D0B08B","#EBDCC0"
        elif a.has("metal|metallic|steel|iron"):a.paint,a.shade,a.mid="#87959B","#4F616B","#C1CACC"
    P=a.paint;D=a.ink;L=a.light;S=a.shade;M=a.mid
    if family=="balloon":
        a.view=(0,0,100,120)
        if a.has("hot air"):
            a.path("M 50 4 C 12 4 5 37 24 66 L 43 88 H 57 L 76 66 C 95 37 88 4 50 4 Z",P)
            a.path("M 50 4 C 30 10 27 47 43 88 M 50 4 C 70 10 73 47 57 88","none",L,2.2)
            a.line([(36,79),(42,101)],M,2);a.line([(64,79),(58,101)],M,2)
            a.rect(37,99,26,17,"#B99565");a.line([(38,105),(62,105)],S,1.4)
            return a.output("Hot air balloon illustration")
        a.oval(50,40,31,36);a.oval(38,26,8,16,L,.32)
        a.poly([(45,72),(55,72),(59,80),(41,80)])
        a.path("M 50 80 Q 65 92 46 104 T 49 118","none",M,1.6)
    elif family in ("flower","leaf"):
        a.view=(0,0,100,120)
        if family=="leaf":
            a.path("M 15 95 C 5 40 44 4 90 10 C 93 58 68 95 15 95 Z",P if P!="#6996AB" else "#6C9D67")
            a.path("M 9 107 Q 52 56 87 14","none",L,2.1)
            for x,y in [(28,83),(42,66),(58,48),(71,31)]:
                a.line([(x,y),(x-6,y-19)],L,1.2,.70);a.line([(x,y),(x+18,y-4)],L,1.2,.70)
        else:
            a.line([(50,40),(50,111)],"#779A65",4)
            a.path("M 50 83 Q 17 55 10 78 Q 33 102 50 83 Z","#6C9D67")
            a.path("M 50 91 Q 83 61 89 85 Q 67 106 50 91 Z","#8FAE70")
            n=12 if a.has("sunflowers?") else 7 if a.has("roses?") else 6
            col=P if P!="#6996AB" else "#D8AE57"
            for j in range(n):
                angle=2*math.pi*j/n;a.oval(50+24*math.cos(angle),35+24*math.sin(angle),13,12,col)
            a.oval(50,35,14,14,"#8C6746" if a.has("sunflowers?") else "#E7C65D")
            a.oval(47,32,6,5,L,.45)
    elif family=="box":
        a.poly([(29,31),(104,19),(138,43),(63,57)],"#CDB18A" if a.has("wooden|cardboard") else M)
        a.poly([(29,31),(63,57),(63,91),(29,64)],S)
        a.poly([(63,57),(138,43),(138,77),(63,91)],P if P!="#6996AB" else "#BC9466")
        if a.has("open"):
            a.poly([(29,31),(104,19),(123,9),(54,12)],L);a.poly([(29,31),(63,57),(46,66),(13,40)],M)
        else:a.poly([(65,25),(78,23),(113,47),(99,50)],L)
        a.line([(63,91),(63,57),(138,43)],D,1.4)
    elif family=="road":
        a.poly([(68,0),(92,0),(154,100),(6,100)],S)
        a.line([(68,0),(6,100)],L,2);a.line([(92,0),(154,100)],L,2)
        for y,h in [(12,5),(28,9),(51,14),(81,18)]:a.rect(79,y,2.5+(y/30),h,"#D4BC70")
    elif family=="village":
        a.path("M 0 82 Q 40 69 80 80 T 160 73 V 100 H 0 Z","#708D66")
        for x,y,w,h in [(5,48,45,37),(57,28,49,47),(111,45,42,38)]:
            a.house(x,y,w,h,P if P!="#6996AB" else "#BEA078")
        a.path("M 69 80 Q 52 87 68 100 H 106 Q 83 91 88 79 Z","#C9B897")
    elif family=="aircraft":
        if a.has("helicopters?"):
            a.oval(106,61,35,20,P);a.oval(118,57,19,13,M);a.poly([(10,44),(76,62),(79,72),(11,55)],S);a.line([(10,35),(10,64)],D,3)
            a.line([(105,41),(105,25)],D,3);a.line([(48,25),(155,25)],L,3);a.line([(81,77),(76,89),(126,89),(132,77)],D,3)
            return a.output("Helicopter illustration")
        a.path("M 5 49 Q 14 38 33 38 H 117 Q 145 40 155 49 Q 145 58 117 60 H 25 Z",P)
        a.poly([(66,39),(45,10),(62,10),(104,39)],M);a.poly([(66,58),(44,90),(63,90),(106,58)],S)
        a.poly([(20,39),(9,22),(24,22),(45,39)],S)
        for x in range(43,115,12):a.oval(x,48,3,3,L)
    elif family in ("clock","gear","pulley"):
        a.view=(0,0,100,100)
        if family=="gear":
            a.radial(50,50,14,39,48,P);a.rim(50,50,31,31,M);a.oval(50,50,10,10,D)
            for j in range(6):
                t=j*math.pi/3;a.oval(50+22*math.cos(t),50+22*math.sin(t),4,4,D)
        elif family=="pulley":
            a.rim(50,45,35,35,P);a.oval(50,45,5,5,L);a.line([(15,45),(15,95)],L,3);a.line([(85,45),(85,95)],L,3)
        else:
            a.oval(50,50,46,46,P);a.oval(50,50,40,40,L)
            for j in range(12):
                t=j*math.pi/6;a.line([(50+33*math.sin(t),50-33*math.cos(t)),(50+38*math.sin(t),50-38*math.cos(t))],D,1.8)
            a.line([(50,50),(36,30)],D,4);a.line([(50,50),(73,50)],D,3);a.oval(50,50,4,4,S)
    elif family=="lamp":
        a.view=(0,0,100,120);a.rect(46,49,8,56,S);a.oval(50,106,30,8,D)
        a.path("M 15 50 Q 15 12 50 10 Q 85 12 85 50 Z",P)
        a.oval(50,50,35,7,"#F6D999");a.oval(50,51,10,5,L)
    elif family in ("phone","computer"):
        if family=="phone":
            a.view=(0,0,100,120);a.path("M 25 5 H 75 Q 84 5 84 15 V 105 Q 84 115 75 115 H 25 Q 16 115 16 105 V 15 Q 16 5 25 5 Z",D)
            a.rect(21,14,58,87,P);a.rect(28,24,44,20,M);a.rect(28,55,44,4,L);a.rect(28,66,35,4,L,.8);a.oval(50,108,3,3,L)
        else:
            a.rect(13,11,134,69,D);a.rect(20,17,120,55,P);a.rect(30,27,40,34,M);a.rect(80,31,48,5,L);a.rect(80,44,38,5,L)
            if a.has("laptops?"):a.poly([(13,80),(147,80),(158,94),(2,94)],M)
            else:a.rect(74,80,12,14,S);a.rect(52,94,56,4,D)
    elif family in ("chair","table"):
        a.view=(0,0,120,120)
        w=76 if family=="table" else 56;x=(120-w)/2
        if family=="chair":a.rect(x,9,w,45,P);a.rect(x+8,17,w-16,31,M)
        a.rect(x,57,w,10,P);a.rect(x+4,67,7,44,S);a.rect(x+w-11,67,7,44,S)
        a.rect(x+10,86,w-20,4,M)
    elif family=="cup":
        a.view=(0,0,120,120);a.path("M 77 39 Q 116 26 108 62 Q 100 80 79 73","none",P,9)
        a.path("M 20 26 H 87 L 80 91 Q 53 110 27 91 Z",P);a.oval(53.5,26,33.5,10,L);a.oval(53.5,26,28,6,S)
        a.line([(30,40),(34,83)],L,2,.7)
    elif family in ("key","hammer","wrench","scissors","pencil"):
        if family=="key":
            a.rim(36,49,24,24,P);a.rect(58,44,72,11,P);a.poly([(116,53),(116,69),(125,69),(125,53),(137,53),(137,61),(147,61),(147,44),(116,44)],P)
        elif family=="hammer":
            a.poly([(69,38),(82,38),(95,96),(81,98)],"#AA8057");a.rect(32,15,91,25,P);a.poly([(32,15),(14,23),(14,38),(32,40)],S);a.rect(115,13,14,29,M)
        elif family=="wrench":
            a.path("M 17 14 L 40 35 L 54 27 L 37 8 Q 64 7 70 34 L 136 78 Q 149 94 133 98 L 55 49 Q 27 56 17 14 Z",P);a.oval(133,87,4,4,D)
        elif family=="scissors":
            a.rim(38,27,19,18,P);a.rim(38,73,19,18,P);a.poly([(49,34),(143,75),(63,48)],M);a.poly([(49,66),(143,25),(63,52)],S);a.oval(68,50,4,4,D)
        else:
            a.rect(20,43,109,14,P);a.poly([(129,43),(154,50),(129,57)],"#CDBB8D");a.poly([(147,48),(154,50),(147,52)],D);a.rect(12,43,10,14,M)
    elif family=="umbrella":
        a.path("M 12 57 Q 24 13 80 9 Q 136 13 148 57 Q 125 46 103 57 Q 80 46 58 57 Q 35 46 12 57 Z",P)
        a.path("M 80 12 Q 52 28 58 57 M 80 12 Q 108 28 103 57","none",L,1.7)
        a.path("M 80 57 V 88 Q 80 104 65 94","none",D,4)
    elif family in ("cloud","sun","moon","planet"):
        if family=="cloud":
            for x,y,rx,ry in [(40,60,32,22),(65,42,35,28),(100,47,32,25),(126,63,25,20)]:a.oval(x,y,rx,ry,L)
            a.rect(41,60,86,20,L);a.path("M 13 67 Q 69 90 145 67","none",M,2)
        else:
            a.view=(0,0,100,100)
            if family=="sun":a.radial(50,50,16,38,49,"#D99B46");a.oval(50,50,33,33,"#F0CE66")
            elif family=="moon":
                a.oval(50,50,43,43,"#D7D9CE")
                for x,y,rr in [(31,30,7),(61,42,10),(38,65,8),(64,74,5)]:a.oval(x,y,rr,rr,M,.65)
            else:
                a.oval(50,50,43,43,"#B17656" if a.has("Mars") else "#5489AC")
                a.path("M 17 32 Q 35 14 52 29 L 61 46 42 52 36 71 23 61 Z","#9CAF79")
                a.path("M 66 28 L 84 39 90 61 70 66 60 51 Z","#8CA778")
    elif family=="volcano":
        a.poly([(8,92),(52,29),(68,18),(92,18),(152,92)],S);a.poly([(68,18),(80,36),(92,18),(99,29),(84,62),(72,44),(63,58),(59,30)],"#D47C4E");a.line([(26,79),(62,42)],M,2)
    elif family=="battery":
        a.view=(0,0,100,120);a.rect(35,4,30,9,M);a.rect(20,13,60,100,D);a.rect(25,21,50,86,P)
        a.line([(42,40),(58,40)],L,3);a.line([(50,32),(50,48)],L,3);a.line([(42,90),(58,90)],L,3)
    elif family=="magnet":
        a.path("M 22 15 H 53 V 55 Q 53 76 80 76 Q 107 76 107 55 V 15 H 138 V 55 Q 138 100 80 100 Q 22 100 22 55 Z",P)
        a.rect(22,15,31,23,L);a.rect(107,15,31,23,"#C95749")
    elif family=="turbine":
        a.view=(0,0,120,140);a.poly([(54,53),(66,53),(73,136),(47,136)],M);a.oval(60,53,6,6,D)
        for j in range(3):
            t=j*2*math.pi/3-math.pi/2;ux,uy=math.cos(t),math.sin(t);vx,vy=-uy,ux
            a.poly([(60,53),(60+ux*39+vx*7,53+uy*39+vy*7),(60+ux*52,53+uy*52),(60+ux*9-vx*4,53+uy*9-vy*4)],P)
    elif family in ("door","window"):
        a.view=(0,0,100,120);a.rect(10,6,80,109,D);a.rect(15,11,70,99,P)
        if family=="door":
            a.rect(24,20,52,40,M,.45);a.rect(24,70,52,31,M,.45);a.oval(73,63,4,4,L)
        else:
            a.rect(22,18,56,85,"#A6C9D2");a.line([(50,18),(50,103)],D,3);a.line([(22,61),(78,61)],D,3)
    elif family=="basket":
        a.path("M 42 49 Q 42 5 80 5 Q 118 5 118 49","none",S,7);a.path("M 15 44 H 145 L 121 94 H 39 Z",P if P!="#6996AB" else "#B89A67")
        for y in (52,64,76,88):a.line([(26+(y-52)*.35,y),(134-(y-52)*.35,y)],S,1.2,.7)
        for x in (44,62,80,98,116):a.line([(x,49),(80+(x-80)*.65,91)],L,1.3,.7)
    elif family=="banana":
        a.path("M 16 24 Q 59 85 122 44 L 143 25 Q 149 71 105 88 Q 42 111 12 45 Z","#E5C454");a.path("M 16 30 Q 66 88 136 40","none","#B79746",2.4);a.rect(138,18,7,13,S)
    elif family=="orange":
        a.view=(0,0,100,100);a.oval(50,52,42,42,"#E69549");a.oval(35,37,12,17,L,.3);a.line([(50,11),(55,3)],S,3);a.path("M 53 9 Q 65 0 80 4 Q 67 19 53 9 Z","#779A65")
    else:return None
    return a.output(f"{family.capitalize()} illustration")

# Concept classes are editorial symbols, not actual corporate identities,
# photos or evidence. Every proposed visual is directly anchored to its
# narration; semantically ambiguous beats retain typography/silence.
EDITORIAL_CONCEPTS=[
    ("industry",r"\b(?:industrial (?:corporation|company|enterprise|complex|plant|facility)|manufacturing (?:company|plant|facility|industry)|factor(?:y|ies)|industrialization|industry)\b"),
    ("organization",r"\b(?:corporations?|companies|company|business(?:es)?|enterprises?)\b"),
    ("ecosystem",r"\b(?:nature|natural environment|ecosystems?|biodiversity|wildlife habitats?|environmental conservation|conservation of nature)\b"),
    ("pollution-air",r"\b(?:air pollution|smoke emissions?|carbon emissions?|industrial emissions?|smog|exhaust fumes?)\b"),
    ("pollution-water",r"\b(?:water pollution|polluted water|contaminated water|oil spills?|industrial wastewater)\b"),
    ("waste",r"\b(?:plastic waste|industrial waste|garbage|landfills?|rubbish|waste disposal)\b"),
    ("solar",r"\b(?:solar panels?|solar farms?|solar power|solar energy)\b"),
    ("wind",r"\b(?:wind energy|wind power|wind farms?|wind turbines?)\b"),
    ("finance",r"\b(?:profits?|revenue|financial investments?|capital investment|shareholders?|savings|inflation|purchasing power)\b"),
    ("brain",r"\b(?:brains?|cerebral cortex)\b"),
    ("heart",r"\b(?:hearts?|cardiac muscle)\b"),
    ("lungs",r"\b(?:lungs?|pulmonary tissue)\b"),
    ("cell",r"\b(?:cells?)\b"),
    ("neuron",r"\b(?:neurons?|nerve cells?)\b"),
    ("bacteria",r"\b(?:bacteria|bacterium)\b"),
    ("forest-loss",r"\b(?:deforestation|forest loss|cutting down trees|forest destruction)\b"),
]
BACKGROUND_ROLE=re.compile(r"\b(?:in the background|in the distance|on the horizon|far away|distant|backdrop)\b",re.I)
def supported_graph_participants(scene, requests):
    """Expand a source graph's broad nominal spans into distinct existing
    drawable heads. No new vocabulary, guessed assets, or unrelated quota.
    Explicit evidence, questions, quantities and figurative/negative
    propositions retain their established, more conservative planner.
    """
    text=scene["caption"]
    if EXPLICIT.search(text) or NEGATED.search(text) or qtys(text) or re.search(r"[?？]|\b(?:if|would|could|imagine)\b",text,re.I):return requests
    families=FACTUAL_FAMILIES+[(k,r"\b(?:"+rx+r")\b") for k,rx in PROCEDURAL_FAMILIES.items()]
    scoped=[]
    for order,c in enumerate(scene.get("claims",[])):
        phrase=clean(c.get("text",""));m=re.search(re.escape(phrase),text,re.I) if phrase else None
        if not m or c.get("role") not in ("actor","patient","subject","context","destination"):continue
        local=[]
        for family,rx in families:
            for hit in re.finditer(rx,m.group(0),re.I):
                if any(hit.start()<end and start<hit.end() for start,end,_,_,_ in local):continue
                before=m.group(0)[:hit.start()];after=m.group(0)[hit.end():]
                # Known compounds/metaphors are not physical participants.
                if re.match(r"\s+(?:of (?:life|thought|the mind)|reason|factor|review|idea|software|industry|market|call|number|system)\b",after,re.I):continue
                if ABSTRACT.search(hit.group(0)):continue
                qualifier=re.search(r"\b(?:(?:a|an|the|this|that|one|two|three|some|several)\s+)?(?:(?:"+ART_ATTR+r")\s+){0,4}$",before,re.I)
                start=qualifier.start() if qualifier and qualifier.group(0) else hit.start()
                anchor=m.group(0)[start:hit.end()];role=c.get("role")
                # A bare dictionary head immediately operating on a
                # following determiner/pronoun phrase is syntactically
                # ambiguous (e.g. watches the water / trains the staff).
                # Don't promote a possible verb into a physical object.
                if start==hit.start() and re.match(r"\s+(?:a|an|the|this|that|these|those|its|his|her|their|my|your)\b",after,re.I):continue
                req={"kind":"image","subject":anchor,"sourceText":anchor,"_editorialMaterial":True}
                if not factual_art(req,text):continue
                local.append((hit.start(),hit.end(),family,req,role))
        # Source graph can put a whole coordinated clause in one nominal
        # phrase. Preserve distinct supported heads instead of selecting
        # the first family for that entire phrase.
        for start,end,family,req,role in sorted(local):
            scoped.append((order,m.start()+start,family,req,role))
    if len({family for _,_,family,_,_ in scoped})<2:return requests
    # Keep existing explicitly classified editorial visuals and narrow
    # source owners; replace broad multi-head claims by their participants.
    out=[];chosen=set()
    for old in requests:
        key=old["sourceText"].casefold()
        hits=[v for v in scoped if v[3]["sourceText"].casefold() in key or key in v[3]["sourceText"].casefold()]
        if len({v[2] for v in hits})>1 and not old.get("_editorialFamily"):continue
        if not factual_art(old,text):continue
        out.append(old)
        chosen.update(v[2] for v in hits)
    # Actor first, then other source-owned roles; limit by the existing
    # three-editable-subject layout contract, never fabricate a fourth.
    for _,_,family,req,role in sorted(scoped,key=lambda v:(0 if v[4]=="actor" else 1,v[0],-v[1] if v[4]=="patient" else v[1])):
        if len(out)>=3:break
        if family in chosen or any(req["sourceText"].casefold()==q["sourceText"].casefold() for q in out):continue
        out.append(req);chosen.add(family)
    return sorted(out,key=lambda q:text.casefold().find(q["sourceText"].casefold())) if out else requests

def normalize_explainer_subjects(scene,requests):
    text=scene["caption"];out=[]
    requests=list(requests)
    spatial=re.search(r"\b(?:beside|next to|near|above|below|over|under|left of|right of|atop|on top of|on|along|across|through|in front of|behind)\b",text,re.I)
    if spatial and not EXPLICIT.search(text) and not NEGATED.search(text) and not qtys(text) and not re.search(r"[?？]|\b(?:if|would|could|imagine)\b",text,re.I):
        for c in scene.get("claims",[]):
            phrase=clean(c.get("text",""))
            if c.get("role") not in ("context","destination") or not phrase or phrase.casefold() not in text.casefold() or ABSTRACT.search(phrase):continue
            if any(phrase.casefold() in q["sourceText"].casefold() or q["sourceText"].casefold() in phrase.casefold() for q in requests):continue
            if not (procedural_family(phrase) or any(re.search(rx,phrase,re.I) for _,rx in FACTUAL_FAMILIES)):continue
            requests.append({"kind":"image","subject":phrase,"sourceText":phrase})
            if len(requests)>=3:break
    for old in requests[:3]:
        req=dict(old)
        req["_editorialMaterial"]=True
        if not req.get("_editorialFamily") and not req.get("_editorialBackdrop") and not EXPLICIT.search(text) and req["subject"]==req["sourceText"] and ("," in req["subject"] or len(req["subject"].split())>6):
            phrase=req["subject"];tail=phrase.rsplit(",",1)[-1].strip()
            if tail!=phrase and (procedural_family(tail) or any(re.search(rx,tail,re.I) for _,rx in FACTUAL_FAMILIES)):
                # Preserve exact source words. "After ... , a bicycle"
                # owns the bicycle, not the entire preceding narration.
                req["subject"]=req["sourceText"]=tail
        # Generic possessive people/life statements are abstract, not
        # a literal instruction to create an unrelated human character.
        # Keep actual physical actors or explicit media instructions.
        if (not EXPLICIT.search(text) and not PHYSICAL.search(text)
            and any(f=="human" and re.search(rx,req["subject"],re.I) for f,rx in FACTUAL_FAMILIES)
            and re.search(r"(?:মানুষের|মানুষদের|মানবের|লোকের|ব্যক্তির|लोगों\s+के|मनुष्य\s+का|(?:people|person|human)(?:['’]s|['’]))",text,re.I)):
            continue
        if not any(q["sourceText"].casefold()==req["sourceText"].casefold() for q in out):out.append(req)
    return out

def editorial_requests(scene,requests):
    text=scene["caption"]
    if EXPLICIT.search(text) or NEGATED.search(text) or re.search(r"[?？]",text):return requests
    # Exact noun phrase and an actual source qualifier. In particular a
    # distant environmental element is scenery, not a foreground hero.
    background=[]
    if BACKGROUND_ROLE.search(text):
        literal_families=FACTUAL_FAMILIES+[(k,r"\b(?:"+v+r")\b") for k,v in PROCEDURAL_FAMILIES.items()]
        for family,rx in literal_families:
            for m in re.finditer(rx,text,re.I):
                tail=text[m.end():m.end()+55];prefix=text[max(0,m.start()-50):m.start()]
                after=BACKGROUND_ROLE.search(tail);before=BACKGROUND_ROLE.search(prefix)
                scoped_after=bool(after and not re.search(r"[.;!?]|\b(?:and|but)\b",tail[:after.start()],re.I))
                scoped_before=bool(before and not re.search(r"[.;!?]|\b(?:and|but)\b",prefix[before.end():],re.I))
                if not (scoped_before or scoped_after):continue
                background.append({"kind":"image","sourceText":m.group(0),"subject":m.group(0),"_editorialBackdrop":True})
                break
    if background:
        # Replace overlap of the old request with the exact scoped noun.
        for b in background:
            requests=[q for q in requests if b["sourceText"].casefold() not in q["sourceText"].casefold()]
        return background[:1]+requests[:2]
    if qtys(text):return requests
    hits=[]
    for family,rx in EDITORIAL_CONCEPTS:
        for m in re.finditer(rx,text,re.I):
            if any(m.start()<end and start<m.end() for start,end,_ in hits):continue
            # "business as usual" or figurative nature/financial wording
            # do not become a physical building or a fake financial chart.
            if family=="organization" and re.match(r"\s+(?:as usual|end|of doing)\b",text[m.end():],re.I):continue
            if family=="ecosystem" and re.match(r"\s+of\b",text[m.end():],re.I):continue
            if family in ("brain","heart","cell") and re.match(r"\s+(?:of|drain|storm|phone|phones|tower|division of the spreadsheet)\b",text[m.end():],re.I):continue
            if family=="cell" and re.search(r"\b(?:spreadsheet|prison|battery|fuel|solar)\s+$",text[max(0,m.start()-22):m.start()],re.I):continue
            if family=="heart" and re.search(r"\b(?:at|from|with)\s+(?:the|a|my|your)\s+$",text[max(0,m.start()-22):m.start()],re.I):continue
            req={"kind":"image","sourceText":m.group(0),"subject":m.group(0),"_editorialFamily":family}
            hits.append((m.start(),m.end(),req))
    if not hits:return requests
    out=list(requests)
    for start,end,req in sorted(hits):
        if req["_editorialFamily"]=="finance" and any(q.get("_editorialFamily")=="finance" for q in out) and not relations(text):continue
        # An exact named entity is not silently relabelled as generic.
        # Replace only existing source requests that actually overlap.
        duplicates=[q for q in out if req["sourceText"].casefold() in q["sourceText"].casefold() or q["sourceText"].casefold() in req["sourceText"].casefold()]
        if duplicates:
            for q in duplicates:
                if q["sourceText"].casefold()==req["sourceText"].casefold() or q["sourceText"].casefold().strip().startswith(("a ","an ","the ")):
                    out.remove(q)
                else:break
            else:out.append(req)
        else:out.append(req)
    # Maintain the actual order of independently mentioned subject roles.
    return sorted(out,key=lambda q:text.casefold().find(q["sourceText"].casefold()))[:3]

def editorial_art(family):
    p=[]
    def fill(d,c,o=1):p.append((d,c,"none",0,o))
    def line(d,c,w=1.3,o=1):p.append((d,"none",c,w,o))
    def circle(cx,cy,rr,c,o=1):fill(f"M {cx} {cy-rr} A {rr} {rr} 0 1 1 {cx} {cy+rr} A {rr} {rr} 0 1 1 {cx} {cy-rr} Z",c,o)
    if family=="industry":
        # Distinct sawtooth manufacturing roofs, windows, aligned stacks
        # and grounded base; no pollution implied without the narration.
        fill("M 8 90 V 52 L 42 32 V 53 L 76 32 V 53 L 108 32 V 53 H 151 V 90 Z","#7896A2")
        fill("M 8 90 H 151 V 80 H 8 Z","#405F70")
        fill("M 116 54 L 118 17 H 129 L 132 54 Z M 137 54 L 139 9 H 147 L 151 54 Z","#536F7A")
        for x in (19,51,83,115):
            fill(f"M {x} 62 H {x+20} V 75 H {x} Z","#CAD7D0");line(f"M {x+10} 62 V 75","#526E74",.8)
        line("M 4 90 H 156","#A2AFA7",1.1,.75)
        label="Conceptual industrial facility"
    elif family=="organization":
        for x,y,w in ((14,48,35),(51,11,55),(108,39,36)):
            fill(f"M {x} {y} H {x+w} V 92 H {x} Z","#627F8A" if x!=51 else "#9AACA9")
            for xx in range(x+6,x+w-6,10):
                for yy in range(y+8,82,12):fill(f"M {xx} {yy} h 5 v 6 h -5 Z","#DDE0CC",.72)
        line("M 7 92 H 151","#A2AFA7",1.1)
        label="Conceptual organization skyline"
    elif family in ("ecosystem","forest-loss"):
        fill("M 0 73 Q 28 40 76 72 Q 113 42 160 67 V 96 H 0 Z","#577D6A")
        fill("M 0 87 Q 36 70 70 83 T 160 79 V 96 H 0 Z","#3C6659")
        for x,y,scale in ((22,67,.7),(54,74,1),(99,75,.9),(137,62,.75)):
            w=scale*10
            if family=="forest-loss" and x>30:
                fill(f"M {x-w/3} {y-4} H {x+w/3} V {y+11} H {x-w/3} Z","#9E8063");continue
            fill(f"M {x-2} {y-18*scale} H {x+2} V {y+10} H {x-2} Z","#9A7658")
            fill(f"M {x} {y-45*scale} L {x-w} {y-15*scale} Q {x} {y-7*scale} {x+w} {y-15*scale} Z","#9AB68A")
            fill(f"M {x} {y-32*scale} L {x-w*1.25} {y-8*scale} Q {x} {y} {x+w*1.25} {y-8*scale} Z","#7BA279")
        label="Conceptual forest loss" if family=="forest-loss" else "Conceptual ecosystem landscape"
    elif family=="pollution-air":
        # Haze drifts in connected layered bands; small particles convey
        # the actual concept rather than a cluster of enormous circles.
        fill("M 0 54 C 31 36 51 50 74 36 S 132 25 160 39 V 76 C 125 64 106 79 70 67 S 24 81 0 68 Z","#9BA49C",.48)
        fill("M 0 71 C 35 54 54 68 90 48 S 142 52 160 48 V 92 H 0 Z","#A79C87",.46)
        fill("M 0 83 Q 38 76 79 82 T 160 79 V 96 H 0 Z","#6F837C")
        for x,y,rr in ((23,27,1.8),(45,42,1.3),(61,29,2),(78,61,1.7),(103,18,1.2),(142,63,1.9),(16,48,1.3),(125,72,2),(141,20,1.5),(94,43,1.4),(33,62,1.3),(117,36,1.1)):
            circle(x,y,rr,"#D3A779",.85)
        label="Conceptual airborne haze and particles"
    elif family=="pollution-water":
        fill("M 0 35 Q 35 23 80 37 T 160 35 V 96 H 0 Z","#527E8F")
        fill("M 12 55 Q 40 42 70 59 T 140 53 Q 153 70 120 76 Q 75 81 50 70 T 12 55 Z","#88745E",.8)
        for y in (42,81,91):line(f"M 4 {y} Q 35 {y-5} 70 {y} T 156 {y}","#B6D6D2",1,.7)
        label="Conceptual water contamination"
    elif family=="waste":
        fill("M 20 93 L 31 42 L 59 53 L 63 91 Z M 76 91 L 70 48 L 100 40 L 116 92 Z","#879580")
        fill("M 28 42 L 41 32 L 53 45 L 59 53 Z M 70 48 L 82 35 L 100 40 Z","#C2BD9C")
        fill("M 113 92 L 121 62 L 143 60 L 149 92 Z","#9D7D65");line("M 8 93 H 153","#AAB9A7",1)
        label="Conceptual waste collection"
    elif family=="solar":
        for x,y in ((13,37),(78,37),(32,65),(97,65)):
            fill(f"M {x} {y} h 47 l -10 22 h -47 Z","#537A9C");line(f"M {x-3} {y+8} h 47 M {x+12} {y} l -10 22 M {x+27} {y} l -10 22","#AAC5CE",.85)
        circle(124,15,10,"#E3BD70");label="Conceptual solar array"
    elif family=="wind":
        for x,y,scale in ((43,39,.85),(105,29,1),(139,48,.55)):
            fill(f"M {x-2} {y} L {x+2} {y} L {x+4} 94 H {x-4} Z","#96ADA8")
            for a,b in ((-25,-10),(18,-20),(5,27)):
                line(f"M {x} {y} L {x+a*scale} {y+b*scale}","#CAD8CD",4*scale)
            circle(x,y,3*scale,"#526D78")
        label="Conceptual wind array"
    elif family=="brain":
        # A recognizable schematic organ with paired hemispheres.
        fill("M 76 23 C 65 6 41 11 35 26 C 15 29 10 49 20 63 C 14 80 35 91 55 84 C 68 92 78 79 78 66 Z","#C49BA3")
        fill("M 83 23 C 95 6 119 11 125 26 C 145 29 150 49 140 63 C 146 80 125 91 105 84 C 92 92 82 79 82 66 Z","#B78D99")
        for d in ("M 38 26 Q 25 46 42 50 T 52 80","M 55 17 Q 70 37 58 47 T 66 70","M 122 27 Q 135 47 119 51 T 110 80","M 105 17 Q 90 37 102 47 T 94 71"):
            line(d,"#ECD5C8",2,.9)
        label="Conceptual brain anatomy"
    elif family=="heart":
        fill("M 75 20 C 66 5 48 10 44 31 C 17 40 23 62 42 78 Q 59 93 88 96 C 113 82 142 55 130 35 C 121 19 107 19 97 29 L 93 10 H 75 Z","#BA786E")
        fill("M 80 23 Q 96 39 92 64 Q 91 82 88 96 C 113 82 142 55 130 35 C 121 19 107 19 97 29 L 93 10 H 80 Z","#98565B")
        line("M 78 17 V 43 Q 53 47 48 69 M 79 42 Q 108 55 106 74","#ECD5C8",2.4,.85)
        label="Conceptual heart anatomy"
    elif family=="lungs":
        fill("M 75 22 C 52 22 21 46 18 77 Q 21 93 43 91 L 72 84 Z","#BB9298")
        fill("M 85 22 C 108 22 139 46 142 77 Q 139 93 117 91 L 88 84 Z","#BB9298")
        line("M 80 5 V 40 M 80 40 L 47 58 L 38 77 M 47 58 L 61 78 M 80 40 L 113 58 L 122 77 M 113 58 L 99 78","#E7D3C7",4)
        label="Conceptual lung anatomy"
    elif family=="cell":
        fill("M 80 9 C 118 9 143 30 141 57 C 138 84 108 96 77 94 C 46 93 17 78 20 49 C 24 23 48 10 80 9 Z","#7F9F96",.8)
        circle(82,51,21,"#576E84");circle(78,47,8,"#AABBC3")
        for x,y in ((43,43),(114,65),(66,77),(110,28)):fill(f"M {x-9} {y} Q {x-3} {y-8} {x+7} {y-3} Q {x+12} {y+5} {x} {y+6} Z","#C8B78E")
        label="Conceptual cellular structure"
    elif family=="neuron":
        circle(44,48,15,"#A5B6A1");circle(44,48,6,"#657E83")
        for d in ("M 34 35 L 22 19 L 9 16 M 22 19 L 20 8","M 30 49 L 13 43 L 4 49","M 35 60 L 21 76 L 21 89 M 21 76 L 8 79","M 51 35 L 66 16 L 79 12"):
            line(d,"#A5B6A1",3)
        line("M 57 49 C 80 63 100 41 122 53 L 150 53 M 141 53 L 154 33 M 142 53 L 155 72","#C1CDAF",3.5)
        label="Conceptual neuron anatomy"
    elif family=="bacteria":
        for x,y in ((41,30),(100,62)):
            fill(f"M {x-22} {y} Q {x-22} {y-12} {x-10} {y-12} H {x+10} Q {x+22} {y-12} {x+22} {y} Q {x+22} {y+12} {x+10} {y+12} H {x-10} Q {x-22} {y+12} {x-22} {y} Z","#8AAE92")
            line(f"M {x-11} {y} Q {x} {y-8} {x+11} {y} T {x} {y+6}","#526F72",1.6)
            line(f"M {x+22} {y} Q {x+35} {y-10} {x+40} {y} T {x+53} {y}","#AFC5A0",1.8)
        label="Conceptual bacterial cells"
    elif family=="finance":
        # Money symbol only; no fabricated currency values or trend.
        for x,y in ((42,68),(54,58),(65,48),(111,78),(111,67)):
            fill(f"M {x-23} {y-8} Q {x} {y-18} {x+23} {y-8} V {y+4} Q {x} {y+12} {x-23} {y+4} Z","#B89964")
            fill(f"M {x-23} {y-8} Q {x} {y-18} {x+23} {y-8} Q {x} {y+2} {x-23} {y-8} Z","#E2CA90")
        label="Qualitative financial resources"
    else:return None
    return label,(0,0,160,100),p

_catalog_module=None
def explainer_catalog():
    from importlib.util import spec_from_file_location,module_from_spec
    from pathlib import Path
    global _catalog_module
    if _catalog_module is None:
        ds=spec_from_file_location("pulse_catalog",Path(__file__).with_name("pulse_catalog.py"))
        _catalog_module=module_from_spec(ds);ds.loader.exec_module(_catalog_module)
    return _catalog_module

def source_owned_rescue(scene,requests,history):
    """Last-resort illustration for source-owned concrete mentions, not a
    keyword-rotated background. A named object can appear in a discussion
    of a negated relationship without visually asserting that relationship.
    An explicit recap can reuse exactly the prior actual evidence.
    """
    text=scene["caption"]
    if EXPLICIT.search(text) or qtys(text):return []
    # Last-resort rescue never converts denied, conditional or hypothetical
    # narration into factual visual evidence. Other planners remain unchanged.
    if explainer_catalog().rescue_unasserted(text):return []
    # A real negative existence statement must not depict its absent subject.
    if re.search(r"\b(?:there (?:is|are|was|were) no|without any|not a single|no (?:longer any))\b",text,re.I):return []
    g=scene.get("sourceGraph")
    cand=[]
    def admit(req):
        anchor=req.get("sourceText","")
        if not anchor or anchor.casefold() not in text.casefold():return
        if any(c["sourceText"].casefold()==anchor.casefold() for c in cand):return
        if factual_art(req,text):cand.append(req)
    for req in requests:
        if factual_art(req,text):admit(req)
    # Exact source spans with explicit graph ownership when available;
    # fall back to the exact narration caption so deep-dive and stripped
    # payloads still receive grounded illustrations instead of blank text.
    spans=[]
    if isinstance(g,dict):
        for node in g.get("nodes",[]):
            if node.get("role") not in ("actor","patient","instrument","context","destination","subject"):continue
            phrase=node.get("text","")
            if not phrase or phrase.casefold() not in text.casefold():continue
            spans.append(phrase)
    if not spans and text:
        spans=[text]
    scoped=FACTUAL_FAMILIES+[(k,r"\b(?:"+v+r")\b") for k,v in PROCEDURAL_FAMILIES.items()]
    for phrase in spans:
        for _,pattern in scoped:
            for match in re.finditer(pattern,phrase,re.I):
                anchor=match.group(0)
                before=phrase[:match.start()]
                after=phrase[match.end():]
                if re.search(r"\b(?:no|without|never)\s*$",before,re.I):continue
                if re.match(r"\s+(?:of (?:life|thought|the mind)|reason|factor|review|idea|software|industry|market|call|number)",after,re.I):continue
                if ABSTRACT.search(anchor):continue
                if re.match(r"\s+(?:a|an|the|this|that|its|their|your)\b",after,re.I):continue
                admit({"kind":"image","subject":anchor,"sourceText":anchor,"_editorialMaterial":True})
    cat=explainer_catalog()
    for req in cat.candidates(scene):admit(req)
    if not cand:
        for req in cat.concept_candidates(scene):admit(req)
    if cand:
        ordered=sorted(cand,key=lambda q:(text.casefold().find(q["sourceText"].casefold()),-len(q["sourceText"])))
        result=[];names=set()
        for q in ordered:
            if any(q["sourceText"].casefold() in a["sourceText"].casefold() or a["sourceText"].casefold() in q["sourceText"].casefold() for a in result):continue
            art=factual_art(q,text);name=art[0] if art else None
            if not name or name in names:continue
            names.add(name);result.append(q)
            if len(result)>=2:break
        if result:return result
    # Explicit discourse references only. Do not infer that a new subject
    # is the previous topic. Use prior displayed objects, not generic dots.
    ref=re.search(r"\b(?:these (?:systems|changes|processes|components|responses|devices|objects|mechanisms)|both (?:systems|processes|components)|those (?:systems|changes|processes)|this (?:process|system|mechanism))\b|এই (?:ব্যবস্থা|প্রক্রিয়া|পরিবর্তন|উপাদান)গুলি",text,re.I)
    if not ref:return []
    result=[];seen=set()
    for oldscene in reversed(history[-4:]):
        for e in oldscene.get("elements",[]):
            rm=e.get("reservedMedia",{})
            subject=rm.get("subject")
            if not subject or not e.get("vectorForge") or e.get("label","").startswith(("Background","Distant","Context scenery")):continue
            key=subject.casefold()
            if key in seen:continue
            seen.add(key)
            art=inherited_art(e)
            if not art:continue
            req={"kind":"image","subject":subject,"sourceText":ref.group(0),"_contextArt":art,"_recap":True}
            result.append(req)
            if len(result)>=2:return result
    return result if result and not ref.group(0).lower().startswith(("these","those","both")) else []

def compose_source_rescue(comp,scene,requests,history):
    # Existing coherent art and factual diagrams always win.
    if any(e.get("vectorForge") and not e["label"].startswith(("Background","Editorial palette","Quiet continuity","Grid ")) for e in comp.layers):return False
    if any(e["type"]=="shape" and e["width"]*e["height"]>=50 and not e["label"].startswith(("Background","Editorial palette","Editorial shot background","Quiet continuity","Qualitative change carrier")) for e in comp.layers):return False
    rescue=source_owned_rescue(scene,requests,history)
    if not rescue:return False
    # Replace duplicated caption-sized headline, not independent metric or
    # requested typography. The actual SRT remains in its own overlay.
    comp.layers=[e for e in comp.layers if e["label"] not in ("Editorial focus","Narrated headline","Quiet continuity","Narrated state","Source change action","Source clause text","Editorial shot background") and not e["label"].startswith(("Qualitative change carrier","Qualitative comparison marker","Unresolved source illustration"))]
    comp.layout="evidence"
    boxes=[(9,10,82,68)] if len(rescue)==1 else ([(6,15,42,60),(52,15,42,60)] if comp.wide else [(14,12,72,33),(14,48,72,32)])
    for req,(x,y,w,h) in zip(rescue,boxes):
        if req.get("_contextArt"):
            label,view,paths=req["_contextArt"]
            # Explicit recap uses actual prior art. Do not label it as a new
            # newly narrated literal; its current source is the recap word.
            e=comp.vector("Recap · "+req["subject"],x,y,w,h,paths,view=view)
            comp.enter(e,req["sourceText"],scale=.98)
            e["semanticVisualAnchor"]={"sourceText":req["sourceText"],"role":"evidence"}
        elif req.get("_conceptSymbol"):
            # The visual is a labelled editorial symbol, not a substitute
            # physical object or an asset eligible for process choreography.
            label,view,paths=factual_art(req,scene["caption"])
            sh=h*.72;sw=min(w,sh*comp.h/comp.w);sh=min(sh,sw*comp.w/comp.h)
            e=comp.vector(label+" · "+req["subject"],x+(w-sw)/2,y,sw,sh,paths,view=view)
            comp.enter(e,req["sourceText"],dy=0,scale=1)
            if e.get("semanticVisualAnchor"):e["semanticVisualAnchor"]["role"]="context"
            t=comp.text("Concept term · "+req["subject"],req["sourceText"],x,y+h*.75,w,h*.24,64,False,anchor=req["sourceText"],maxlines=2)
            if t and t.get("semanticVisualAnchor"):t["semanticVisualAnchor"]["role"]="context"
        else:comp.slot(req,x,y,w,h)
    return True

def factual_art(req,caption):
    if req.get("_contextArt"):return req["_contextArt"]
    if req.get("_conceptSymbol"):return explainer_catalog().rescue_concept_art(req["_conceptSymbol"])
    if req.get("_catalogKey"):return explainer_catalog().art(req["_catalogKey"])
    if req.get("_editorialFamily"):return editorial_art(req["_editorialFamily"])
    subject=req['subject']; generated=procedural_family(subject)
    if generated:return procedural_art(generated,subject,bool(req.get("_editorialMaterial")))
    family=next((f for f,rx in FACTUAL_FAMILIES if re.search(rx,subject,re.I)),None)
    # Unknown names can receive an honest class illustration when the
    # narration actually classifies that entity (city of X, X is a city,
    # X, a particular animal). A nearby unrelated noun is NOT evidence.
    if not family:
        hit=re.search(re.escape(subject),caption,re.I)
        if hit:
            before=caption[max(0,hit.start()-52):hit.start()];after=caption[hit.end():hit.end()+76]
            descriptor=re.search(r"([\w -]{2,30})\s+(?:of|named|called)\s+(?:the\s+)?$",before,re.I)
            if not descriptor:descriptor=re.match(r"\s*(?:,\s*|(?:is|was)\s+)(?:a|an|the)\s+([\w -]{2,38})(?=[,.;!?]|\s+(?:with|in|on|near|that|which|where|and)\b|$)",after,re.I)
            if descriptor:family=next((f for f,rx in FACTUAL_FAMILIES if re.search(rx,descriptor.group(1),re.I)),None)
    if family=="bicycle" and not re.search(r"\b(?:bicycles?|bikes?)\b|সাইকেল|साइकिल",subject,re.I):
        hit=re.search(re.escape(subject),caption,re.I)
        local=caption[max(0,hit.start()-45):hit.end()+45] if hit else ""
        if re.search(r"\b(?:sleep|life|water|carbon|business|market|news|feedback|charge|battery|growth|economic|lunar|solar|circadian|sales|product|clock|cpu)[\s-]+cycles?\b",local,re.I) or not re.search(r"\b(?:rid(?:e|es|ing)|rode|pedal\w*|cyclist\w*|wheels?|bicycles?|bikes?|road|cycle lane)\b",local,re.I):return None
    if not family:return None
    # Color modifiers are admitted only from the source subject phrase.
    palette={"red":"#BE624D","green":"#668D70","blue":"#598CBD","yellow":"#D9B85A","brown":"#A27958","white":"#E7E7DF","black":"#454C53","orange":"#D98C55","pale":"#D7D9D4"}
    paint=next((v for k,v in palette.items() if re.search(r"\b"+k+r"\b",subject,re.I)),"#7896A2")
    light="#D9E9E7";shade="#405F70";ink="#233942";mid="#8EA8AF";p=[]
    def fill(d,c=paint,o=1):p.append((d,c,"none",0,o))
    def line(d,c=light,w=1.2,o=.9):p.append((d,"none",c,w,o))
    def circle(cx,cy,rr,c=paint,o=1):fill(f"M {cx} {cy-rr} A {rr} {rr} 0 1 1 {cx} {cy+rr} A {rr} {rr} 0 1 1 {cx} {cy-rr} Z",c,o)
    if family=="liner":
        # Side-on liner schematic: broad hull, multiple decks and funnel
        # silhouettes. Descending/resting context permits a seabed and
        # broken contour, not an invented photographic wreck survey.
        wreck=bool(re.search(r"\b(?:wreck|resting|sank|sunken|seafloor|seabed|bottom|depth|meters)\b",caption,re.I))
        if wreck:
            fill("M 1 88 Q 23 80 46 84 T 85 87 T 122 84 T 159 89 Q 154 98 122 98 Q 83 96 40 99 Q 6 97 1 88 Z","#203743",.72)
            line("M 0 88 Q 23 80 46 84 T 85 87 T 122 84 T 160 89","#496773",.8,.8)
        if wreck:
            # Asymmetric complementary sections of ONE liner: pointed
            # bow, broken midsection and rounded stern. Avoid two separate
            # ship silhouettes or pretending to show the exact wreck site.
            fill("M 8 50 L 22 58 H 81 L 75 64 85 70 77 76 82 83 H 31 Q 19 79 13 64 Z",shade)
            fill("M 94 58 H 151 Q 157 67 149 75 Q 142 82 130 83 H 93 L 99 76 90 70 96 64 Z",shade)
            fill("M 22 54 H 79 L 75 60 H 26 Z M 97 54 H 151 L 151 60 H 94 Z",mid)
            fill("M 30 42 H 76 L 81 54 H 25 Z M 98 42 H 140 Q 145 47 147 54 H 94 Z",mid)
            fill("M 37 34 H 74 L 76 42 H 30 Z M 103 34 H 135 L 140 42 H 99 Z",light,.75)
        else:
            fill("M 8 50 L 20 58 H 151 Q 157 67 149 75 Q 142 82 130 83 H 31 Q 19 79 13 64 Z",shade)
            fill("M 22 54 H 150 V 60 H 26 Z",mid);fill("M 30 42 H 140 L 147 54 H 25 Z",mid);fill("M 37 34 H 135 L 140 42 H 30 Z",light,.78)
        for x in (42,58,110,126):
            fill(f"M {x} 36 L {x-1} 20 Q {x+3} 17 {x+7} 20 L {x+7} 36 Z","#A9846D",.92);fill(f"M {x-1} 20 Q {x+3} 17 {x+7} 20 V 23 H {x-1} Z",ink)
        for x in (32,42,52,62,72,104,114,124,134):fill(f"M {x} 47 H {x+3} V 50 H {x} Z",ink)
        for x in (31,41,51,61,71,104,114,124,134,144):fill(f"M {x} 65 A 1.1 1.1 0 1 1 {x} 67.2 A 1.1 1.1 0 1 1 {x} 65 Z",ink,.8)
        line("M 23 62 H 78 M 96 62 H 151",light,.8,.65);line("M 31 76 H 72 M 104 76 H 139",ink,.8,.8)
        line("M 37 34 V 13 M 37 15 L 25 36 M 136 35 V 17 M 136 19 L 145 42",mid,.85,.75)
        return "Ocean liner reconstruction",(0,0,160,100),p
    if family in ("fish","snailfish"):
        # Rounded head, soft taper, fin attachment and eye are actual
        # fish anatomy classes. Snailfish uses a pale tapered body rather
        # than an unrelated tropical fish or an invented species photo.
        pale=family=="snailfish";body="#D5D6CF" if pale else paint;shadow="#8A9F9F" if pale else shade;highlight="#E8E9DC" if pale else light
        fill("M 57 35 Q 73 17 100 35 Q 123 46 143 30 L 137 48 L 143 69 Q 122 55 97 62 L 69 67 Z",shadow)
        if pale:fill("M 21 54 C 15 37 29 19 48 22 C 80 16 104 39 145 46 Q 151 48 147 53 C 112 58 93 71 54 76 C 32 79 19 67 21 54 Z",body)
        else:fill("M 19 51 C 27 22 67 20 94 40 L 118 50 L 94 64 C 59 86 27 75 19 51 Z",body)
        fill("M 26 45 C 38 30 55 29 73 32 C 57 40 45 45 34 58 Z",highlight,.75)
        fill("M 27 61 Q 53 69 87 59 Q 113 54 141 50 Q 120 60 94 66 Q 53 80 27 67 Z",shadow,.72)
        fill("M 60 50 Q 86 45 87 67 Q 75 74 58 67 Z",shadow,.86);line("M 61 51 Q 78 60 81 67",highlight,1,.85)
        circle(34,44,5,ink);circle(33,42.5,1.45,light)
        line("M 21 56 Q 28 59 34 55",ink,1.15,.8);line("M 43 46 Q 48 54 44 61",shadow,1.1,.8)
        for x in (68,83,97,112):line(f"M {x} 34 Q {x+6} 42 {x+10} 43",highlight,.55,.6)
        return ("Snailfish schematic" if pale else "Fish illustration"),(0,0,160,100),p
    if family=="submarine":
        fill("M 18 56 Q 21 40 45 39 H 122 Q 142 40 145 56 Q 142 73 122 74 H 45 Q 21 72 18 56 Z",paint);fill("M 63 39 V 24 H 93 V 39 Z",mid);line("M 76 24 V 14 H 91",light,2);fill("M 20 57 L 7 39 V 74 Z",shade);line("M 29 56 H 130",light,1,.6)
        for x in (47,67,87,107):circle(x,54,4,ink);circle(x,53.5,2.1,mid)
        return "Submarine schematic",(0,0,160,100),p
    if family=="ship":
        fill("M 10 59 H 150 L 135 80 H 24 Z",shade);fill("M 26 44 H 112 L 127 59 H 23 Z",paint);fill("M 46 28 H 91 V 44 H 39 Z",light);fill("M 68 17 H 78 V 28 H 68 Z",mid);line("M 27 67 H 138",light,1);line("M 2 84 Q 21 78 40 84 T 80 84 T 120 84 T 158 84",mid,1.7,.8)
        for x in (50,61,72,83):fill(f"M {x} 34 H {x+5} V 40 H {x} Z",ink)
        return "Vessel illustration",(0,0,160,100),p
    if family=="bicycle":
        for x in (35,125):circle(x,70,27,ink);circle(x,70,22,"#C3D2D1");circle(x,70,20,"#182C35");circle(x,70,2,light)
        for x in (35,125):
            for dx,dy in ((20,0),(-20,0),(0,20),(0,-20),(14,14),(-14,14),(14,-14),(-14,-14)):line(f"M {x} 70 L {x+dx} {70+dy}",mid,.75,.7)
        line("M 35 70 L 64 35 L 82 70 L 35 70 M 64 35 H 105 L 82 70 M 105 35 L 125 70",paint,5,1);line("M 65 35 L 60 23 M 105 35 L 110 18 L 125 18",light,2.5);line("M 52 23 H 70",ink,4);circle(82,70,7,shade);line("M 82 70 L 95 78 H 101",light,2)
        return "Bicycle geometry",(0,0,160,100),p
    if family in ("train","car"):
        if family=="train":
            fill("M 8 24 H 121 Q 144 24 151 43 V 73 H 8 Z",paint);fill("M 8 66 H 151 V 76 H 8 Z",shade);fill("M 125 35 Q 138 37 144 47 H 125 Z",ink)
            for x in (16,40,64,88,112):fill(f"M {x} 34 H {x+15} V 52 H {x} Z",light,.9)
            for x in (25,47,112,134):circle(x,78,9,ink);circle(x,78,4,mid)
            line("M 0 89 H 160 M 0 96 H 160",mid,1.7)
        else:
            fill("M 9 53 L 30 46 L 43 29 Q 50 23 68 23 H 105 Q 118 24 129 45 L 149 52 V 73 H 9 Z",paint);fill("M 46 31 H 72 V 46 H 35 Z M 78 31 H 105 L 117 46 H 78 Z",ink);line("M 76 47 V 67 M 15 59 H 28 M 133 59 H 148",light,1.6);
            for x in (36,122):circle(x,72,15,ink);circle(x,72,8,mid);circle(x,72,3,light)
        return ("Rail vehicle illustration" if family=="train" else "Road vehicle illustration"),(0,0,160,100),p
    if family=="bridge":
        fill("M 5 65 H 155 V 71 H 5 Z",shade);fill("M 25 22 H 33 V 87 H 25 Z M 127 22 H 135 V 87 H 127 Z",mid);line("M 29 22 Q 79 96 131 22",light,2.1);line("M 2 63 L 29 22 M 131 22 L 158 63",light,1.7)
        for x in range(40,125,12):line(f"M {x} {22+min(x-29,131-x)*.83} V 65",mid,1.1)
        return "Bridge structure",(0,0,160,100),p
    if family=="settlement":
        # A class-level skyline, not a map or purported exact city likeness.
        for x,y,w,h in ((10,49,29,39),(43,31,34,57),(82,18,30,70),(116,43,34,45)):
            fill(f"M {x} {y} H {x+w} V {y+h} H {x} Z",paint if x in (43,116) else shade)
            for yy in range(y+7,y+h-5,11):
                for xx in range(x+5,x+w-5,9):fill(f"M {xx} {yy} H {xx+5} V {yy+6} H {xx} Z",light,.72)
        line("M 5 90 H 155",mid,1.6);return "Conceptual settlement illustration",(0,0,160,100),p
    if family=="building":
        fill("M 21 41 H 139 V 94 H 21 Z",paint);fill("M 9 42 L 79 7 151 42 Z",shade);fill("M 66 63 H 95 V 94 H 66 Z",ink);
        for x in (35,106):fill(f"M {x} 53 H {x+20} V 74 H {x} Z",light);line(f"M {x+10} 53 V 74 M {x} 63 H {x+20}",shade,.9)
        line("M 21 86 H 65 M 96 86 H 139",mid,1.1);return "Building illustration",(0,0,160,100),p
    if family=="tree":
        fill("M 74 91 L 75 51 H 85 L 88 91 Z","#896A50");fill("M 35 66 Q 22 51 47 39 Q 36 15 66 17 Q 80 -2 98 17 Q 131 17 123 42 Q 145 56 123 70 Q 105 88 84 70 Q 51 85 35 66 Z","#668D70");fill("M 43 50 Q 45 27 68 26 Q 79 10 93 23 Q 106 26 103 44 Q 75 37 43 50 Z","#9DB88A",.85);line("M 80 91 V 45 M 80 69 L 56 51 M 81 60 L 105 44","#896A50",2,.85);return "Tree illustration",(0,0,160,100),p
    if family=="mountain":
        fill("M 0 91 L 29 67 55 30 72 51 104 8 160 91 Z",shade);fill("M 74 49 L 104 8 125 39 107 32 99 42 89 33 Z",light);fill("M 104 8 L 160 91 H 104 L 120 62 108 42 Z",mid);line("M 20 78 L 55 30 72 51",light,1.1,.7);return "Mountain landform",(0,0,160,100),p
    if family=="bird":
        fill("M 26 54 Q 54 24 79 40 Q 101 35 115 44 L 139 48 L 116 54 Q 92 79 56 70 L 20 81 L 29 64 Z",paint);fill("M 53 48 Q 41 11 15 12 Q 47 15 76 43 L 97 69 Q 66 67 53 48 Z",shade);circle(105,46,2.2,ink);line("M 68 77 L 64 86 M 79 77 L 78 86",mid,1.6);return "Bird silhouette",(0,0,160,100),p
    if family=="pet":
        cat=bool(re.search(r"\b(?:cat|kitten)\b|বিড়াল|बिल्ली",subject,re.I));sitting=bool(re.search(r"\b(?:sits?|sitting)\b|বসে|बैठ",caption,re.I));base=paint if paint!="#7896A2" else "#A27958"
        fill("M 49 43 Q 91 26 117 50 Q 129 64 116 75 H 60 Q 43 63 49 43 Z",base);fill("M 22 39 Q 22 20 41 20 Q 62 24 61 43 Q 53 60 30 57 Z",base);fill("M 27 26 L 23 9 42 22 Z M 42 23 L 56 9 57 35 Z" if cat else "M 27 24 Q 11 23 16 49 Q 20 57 29 43 Z M 49 24 Q 65 20 61 44 Q 56 50 49 40 Z",shade);fill("M 29 45 Q 43 48 49 53 Q 44 62 30 57 Z",light,.7);circle(34,38,2.8,ink);circle(25,50,2.5,ink);
        if sitting:fill("M 61 58 H 76 V 88 H 54 Z M 101 61 Q 121 72 120 88 H 89 Q 90 70 101 61 Z",base)
        else:fill("M 56 60 L 63 73 48 89 H 36 L 48 70 Z M 103 66 L 116 77 131 89 H 118 L 99 76 Z",base)
        line("M 116 55 Q 145 54 148 35",base,6,1);line("M 38 79 H 132",mid,.75,.45);return "Animal illustration",(0,0,160,100),p
    if family=="human":
        circle(80,19,12,"#C6A88A");fill("M 61 34 Q 80 27 99 34 L 107 60 H 53 Z",paint);fill("M 59 59 H 77 L 75 94 H 57 Z M 83 59 H 101 L 103 94 H 85 Z",shade);line("M 61 38 L 43 63 M 99 38 L 117 63","#C6A88A",6);fill("M 53 91 H 76 V 97 H 50 Z M 84 91 H 106 L 110 97 H 84 Z",ink);return "Human figure illustration",(0,0,160,100),p
    if family=="book":
        fill("M 24 19 L 80 31 136 19 V 82 L 80 94 24 82 Z",paint);fill("M 29 25 L 77 36 V 87 L 29 77 Z M 83 36 L 131 25 V 77 L 83 87 Z",light);line("M 80 31 V 94",ink,1.5);
        for y in (42,52,62,72):line(f"M 38 {y} L 70 {y+7} M 90 {y+7} L 122 {y}",mid,.9)
        return "Open book illustration",(0,0,160,100),p
    if family=="bottle":
        fill("M 68 8 H 92 V 31 Q 111 39 111 55 V 91 H 49 V 55 Q 49 39 68 31 Z",paint);fill("M 66 4 H 94 V 13 H 66 Z",shade);fill("M 54 56 H 106 V 76 H 54 Z",light,.85);line("M 58 43 Q 57 50 57 83",light,2,.7);return "Bottle illustration",(0,0,160,100),p
    if family=="apple":
        fill("M 80 34 C 35 5 20 52 43 80 C 60 101 80 84 80 84 C 80 84 100 101 117 80 C 139 52 124 5 80 34 Z",paint if paint!="#7896A2" else "#BE624D");line("M 80 35 Q 72 18 84 9","#76513C",3);fill("M 83 23 Q 104 4 119 14 Q 106 32 83 23 Z","#668D70");line("M 48 44 Q 35 55 48 65",light,2,.6);return "Fruit illustration",(0,0,160,100),p
    if family=="sphere":
        circle(80,50,39,paint);circle(67,35,18,light,.35);line("M 43 58 Q 79 86 117 58 M 80 11 Q 60 49 80 89",shade,1.2,.8);return "Spherical object",(0,0,160,100),p
    if family=="river":
        fill("M 0 13 Q 35 11 64 34 Q 103 59 160 48 V 100 H 0 Z","#315B70");fill("M 0 9 Q 35 15 65 28 Q 104 51 160 42 V 48 Q 100 59 64 34 Q 35 11 0 13 Z","#668D70");
        for y in (52,66,79):line(f"M 6 {y} Q 34 {y-6} 64 {y} T 124 {y} T 156 {y}",light,1,.55)
        return "Water landscape schematic",(0,0,160,100),p
    return None

def artwork_view(paths,view,min_fraction=.35,pad_min=4.0):
    """Choose a tight padded native viewBox from absolute authored paths.
    Curves use their control hulls; arcs use conservative radius bounds.
    Unknown syntax falls back unchanged. No geometry is stretched, and
    the returned box stays within the original authored view.
    """
    points=[];padding=max(pad_min,max((float(p[3]) for p in paths),default=0)*1.6)
    counts={"M":2,"L":2,"H":1,"V":1,"C":6,"S":4,"Q":4,"T":2,"A":7,"Z":0}
    try:
        for path,*_ in paths:
            pieces=re.findall(r"[A-Za-z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)",path)
            x=y=0.;sx=sy=0.;prev=None;control=None;i=0;op=None
            while i<len(pieces):
                if pieces[i].isalpha():op=pieces[i];i+=1
                if op not in counts:return view
                n=counts[op]
                if n==0:
                    x,y=sx,sy;points.append((x,y));op=None;prev="Z";control=None;continue
                if i+n>len(pieces) or any(v.isalpha() for v in pieces[i:i+n]):return view
                v=list(map(float,pieces[i:i+n]));i+=n
                if op=="H":x=v[0];points.append((x,y));control=None
                elif op=="V":y=v[0];points.append((x,y));control=None
                elif op=="A":
                    rx,ry=v[0],v[1]
                    # Conservative endpoint-radius hull; rotated arcs
                    # use the larger radius in both directions.
                    if v[2]:rx=ry=max(rx,ry)
                    ex,ey=v[-2:];points.extend(((min(x,ex)-rx,min(y,ey)-ry),(max(x,ex)+rx,max(y,ey)+ry)))
                    x,y=ex,ey;control=None
                else:
                    if op in ("S","T") and control is not None and prev in (("C","S") if op=="S" else ("Q","T")):points.append((2*x-control[0],2*y-control[1]))
                    implicit=(2*x-control[0],2*y-control[1]) if op=="T" and control is not None and prev in ("Q","T") else (x,y)
                    points.extend(zip(v[::2],v[1::2]))
                    x,y=v[-2:]
                    control=tuple(v[-4:-2]) if op in ("C","S","Q") else implicit if op=="T" else None
                    if op=="M":sx,sy=x,y;op="L"
                prev=op
        if not points:return view
        vx,vy,vw,vh=view
        left=max(vx,min(x for x,y in points)-padding);right=min(vx+vw,max(x for x,y in points)+padding)
        top=max(vy,min(y for x,y in points)-padding);bottom=min(vy+vh,max(y for x,y in points)+padding)
        if right-left<vw*min_fraction or bottom-top<vh*min_fraction:return view
        return (r(left),r(top),r(right-left),r(bottom-top))
    except (TypeError,ValueError,IndexError):return view

def support_artwork_view(paths,view):
    """Tight painted support bounds from actual curve/arc geometry.
    The conservative ordinary crop includes unused Bezier control
    hulls and radius envelopes. That padding is useful elsewhere, but
    placing a supported object against it leaves visible air gaps.
    Evaluate each authored SVG segment's painted bounds independently.
    Unsupported syntax safely falls back to the ordinary crop.
    """
    points=[];counts={"M":2,"L":2,"H":1,"V":1,"C":6,"S":4,"Q":4,"T":2,"A":7,"Z":0}
    def curve(p0,controls,p1):
        n=len(controls)
        ps=[p0,*controls,p1]
        for k in range(65):
            t=k/64;u=1-t
            if n==1:weights=(u*u,2*u*t,t*t)
            else:weights=(u*u*u,3*u*u*t,3*u*t*t,t*t*t)
            yield tuple(sum(pt[j]*w for pt,w in zip(ps,weights)) for j in (0,1))
    def arc(start,v,end):
        # SVG endpoint-to-center elliptical arc conversion. Bounds
        # sample a complete path, not endpoint +/- unrelated radii.
        x1,y1=start;x2,y2=end;rx,ry=abs(v[0]),abs(v[1]);phi=math.radians(v[2]%360)
        if min(rx,ry)<1e-9 or start==end:return [start,end]
        co,si=math.cos(phi),math.sin(phi);dx=(x1-x2)/2;dy=(y1-y2)/2
        xp,yp=co*dx+si*dy,-si*dx+co*dy
        lam=xp*xp/(rx*rx)+yp*yp/(ry*ry)
        if lam>1:factor=math.sqrt(lam);rx*=factor;ry*=factor
        num=max(0,rx*rx*ry*ry-rx*rx*yp*yp-ry*ry*xp*xp)
        den=rx*rx*yp*yp+ry*ry*xp*xp
        mult=(-1 if bool(v[3])==bool(v[4]) else 1)*math.sqrt(num/den) if den>0 else 0
        cxp=mult*rx*yp/ry;cyp=-mult*ry*xp/rx
        cx=co*cxp-si*cyp+(x1+x2)/2;cy=si*cxp+co*cyp+(y1+y2)/2
        theta=math.atan2((yp-cyp)/ry,(xp-cxp)/rx)
        endtheta=math.atan2((-yp-cyp)/ry,(-xp-cxp)/rx)
        delta=(endtheta-theta)%(2*math.pi)
        if not v[4] and delta>0:delta-=2*math.pi
        return [(cx+co*rx*math.cos(theta+delta*k/64)-si*ry*math.sin(theta+delta*k/64),cy+si*rx*math.cos(theta+delta*k/64)+co*ry*math.sin(theta+delta*k/64)) for k in range(65)]
    try:
        for d,fill,stroke,width,opacity in paths:
            if opacity<=0 or fill=="none" and stroke=="none":continue
            pieces=re.findall(r"[A-Za-z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)",d)
            i=0;op=None;pos=(0.,0.);origin=pos;prev=None;control=None;pathpoints=[]
            while i<len(pieces):
                if pieces[i].isalpha():op=pieces[i];i+=1
                if op is None or op.upper() not in counts:raise ValueError("unsupported path")
                cmd=op.upper();relative=op.islower();n=counts[cmd]
                if i+n>len(pieces) or any(v.isalpha() for v in pieces[i:i+n]):raise ValueError("invalid path")
                v=list(map(float,pieces[i:i+n]));i+=n
                point=lambda j:(v[j]+(pos[0] if relative else 0),v[j+1]+(pos[1] if relative else 0))
                if cmd=="M":
                    pos=point(0);origin=pos;pathpoints.append(pos);op="l" if relative else "L";control=None
                elif cmd=="L":pos=point(0);pathpoints.append(pos);control=None
                elif cmd=="H":pos=(v[0]+(pos[0] if relative else 0),pos[1]);pathpoints.append(pos);control=None
                elif cmd=="V":pos=(pos[0],v[0]+(pos[1] if relative else 0));pathpoints.append(pos);control=None
                elif cmd=="Z":pos=origin;pathpoints.append(pos);control=None;op=None
                elif cmd in ("Q","T","C","S"):
                    if cmd=="Q":cs=[point(0)];end=point(2)
                    elif cmd=="C":cs=[point(0),point(2)];end=point(4)
                    else:
                        allowed=prev in (("Q","T") if cmd=="T" else ("C","S"))
                        reflected=(2*pos[0]-control[0],2*pos[1]-control[1]) if control and allowed else pos
                        cs=[reflected] if cmd=="T" else [reflected,point(0)]
                        end=point(0 if cmd=="T" else 2)
                    pathpoints.extend(curve(pos,cs,end));pos=end;control=cs[-1]
                elif cmd=="A":
                    end=point(5);pathpoints.extend(arc(pos,v,end));pos=end;control=None
                prev=cmd
            if pathpoints:
                radius=float(width)*.5 if stroke!="none" else 0
                xs=[x for x,y in pathpoints];ys=[y for x,y in pathpoints]
                points.append((min(xs)-radius,min(ys)-radius));points.append((max(xs)+radius,max(ys)+radius))
        if not points:raise ValueError("empty path")
        vx,vy,vw,vh=view;pad=.08
        left=max(vx,min(x for x,y in points)-pad);right=min(vx+vw,max(x for x,y in points)+pad)
        top=max(vy,min(y for x,y in points)-pad);bottom=min(vy+vh,max(y for x,y in points)+pad)
        if right-left<vw*.12 or bottom-top<vh*.12:raise ValueError("degenerate bounds")
        return (r(left),r(top),r(right-left),r(bottom-top))
    except (ValueError,IndexError,ZeroDivisionError,TypeError):return artwork_view(paths,view,min_fraction=.12,pad_min=.2)

def split_headline(s):
    words=clean(s).split()
    if len(words)<=7:return clean(s),""
    # Prefer clause boundaries and avoid ending the title on a function
    # word. It remains literal source text, not generated headline claims.
    bad=DROP_WORDS|{"has","had","will","would","should","could","can","must","own"}
    candidates=[]
    for i in range(3,min(9,len(words)-1)):
        score=abs(i-min(7,max(4,round(len(words)*.45))))
        if words[i-1].casefold().strip(PUNCT) in bad:score+=5
        if words[i-1].endswith((",",":",";")):score-=4
        if words[i].casefold().strip(PUNCT) in {"because","but","then","while","which","where","when","কারণ","কিন্তু","তারপর","ক्योंकि","लेकिन","फिर"}:score-=2
        candidates.append((score,i))
    split=min(candidates)[1] if candidates else 5
    return clean(" ".join(words[:split])),clean(" ".join(words[split:]))
def find_phrase(row,phrase):
    hay=tokens(row["text"]);needle=tokens(phrase)
    if not needle:return None
    for i in range(len(hay)-len(needle)+1):
        if hay[i:i+len(needle)]==needle:return i,len(needle),hay
    return None
def speech_parts(start,end,pauses):
    out=[];cursor=start
    for a,b in sorted(pauses):
        a=max(a,start);b=min(b,end)
        if b<=cursor or b<=a:continue
        if a>cursor:out.append((cursor,a))
        cursor=b
    if cursor<end:out.append((cursor,end))
    return out or [(start,end)]
def locate(parts,offset):
    for a,b in parts:
        if offset <= b-a:return a+max(0,offset)
        offset-=b-a
    return parts[-1][1]
def timing_tokens(value):
    """Match frontend Unicode letter/mark/number token contract."""
    out=[];word=""
    for c in unicodedata.normalize("NFKC",value):
        if unicodedata.category(c)[0] in ("L","M","N") or (c in "'’" and word):
            word+=c
        elif word:
            out.append(word.casefold().rstrip("'’"));word=""
    if word:out.append(word.casefold().rstrip("'’"))
    return [w for w in out if w]

def explainer_word_clock(s):
    spans=[]
    for row in s["rows"]:
        words=timing_tokens(row["text"]);ws=row.get("wordTimes") or []
        if not words:continue
        valid=len(ws)==len(words) and all(timing_tokens(w["text"])==[words[j]] and row["startSec"]-1e-4<=w["startSec"]<w["endSec"]<=row["endSec"]+1e-4 and (j==0 or ws[j-1]["endSec"]<=w["startSec"]+1e-4) for j,w in enumerate(ws))
        if valid:
            spans.extend((word,w["startSec"],w["endSec"],"word") for word,w in zip(words,ws))
        else:
            parts=speech_parts(row["startSec"],row["endSec"],s["pauses"])
            weights=[max(1,len(w)) for w in words];total=sum(weights);active=sum(b-a for a,b in parts);previous=0
            for word,weight in zip(words,weights):
                a=locate(parts,active*previous/max(1,total));previous+=weight
                b=locate(parts,active*previous/max(1,total))
                spans.append((word,a,b,"cue-estimated" if s["hasSrt"] else "scene-context"))
    return spans

def shot_clock(s,span):
    # Bounded exact character start/end, original row/token clock. This
    # disambiguates repeated source nouns/verbs in adjacent subshots.
    text=s["caption"];a=span["charStart"];b=span["charEnd"]
    if text[a:b]!=span["text"]:return None
    spans=explainer_word_clock(s);source_words=timing_tokens(text)
    if [v[0] for v in spans]!=source_words:return None
    n=len(timing_tokens(text[:a]));k=n+len(timing_tokens(text[a:b]))
    if not 0<=n<k<=len(spans):return None
    vals=spans[n:k]
    return {"startSec":r(s["startSec"]+vals[0][1]),"endSec":r(s["startSec"]+vals[-1][2]),"basis":"word" if all(v[3]=="word" for v in vals) else "cue-estimated" if s["hasSrt"] else "scene-context","tokenStart":n,"tokenEnd":k}

def explainer_timing(s,phrase,role):
    needle=timing_tokens(phrase)
    if not needle:return {},max(0,s["rows"][0]["startSec"]),s["duration"]*.65
    wrap=s.get("_shotSource")
    if wrap:
        original=wrap["original"];bounds=shot_clock(original,wrap["span"])
        if not bounds:return {},0,s["duration"]*.65
        spans=explainer_word_clock(original)[bounds["tokenStart"]:bounds["tokenEnd"]]
    else:spans=explainer_word_clock(s)
    for i in range(len(spans)-len(needle)+1):
        match=spans[i:i+len(needle)]
        if [x[0] for x in match]!=needle:continue
        a,b=match[0][1],match[-1][2]
        basis="word" if all(x[3]=="word" for x in match) else "cue-estimated" if s["hasSrt"] else "scene-context"
        global_a=(wrap["original"]["startSec"] if wrap else s["startSec"])+a
        global_b=(wrap["original"]["startSec"] if wrap else s["startSec"])+b
        if wrap:
            a=max(0,min(s["duration"],a-wrap["offset"]));b=max(a,min(s["duration"],b-wrap["offset"]))
        return {"semanticVisualAnchor":{"sourceText":phrase,"role":role},"semanticVisualTiming":{"basis":basis,"sourceStartSec":r(global_a),"sourceEndSec":r(global_b)}},a,b
    return {},max(0,s["rows"][0]["startSec"]),s["duration"]*.65

def timing(s,phrase,role="evidence"):
    if s.get("_explainerTiming"):return explainer_timing(s,phrase,role)
    for row in s["rows"]:
        match=find_phrase(row,phrase)
        if not match:continue
        i,n,hay=match
        ws=row.get("wordTimes") or []
        valid=len(ws)==len(hay) and all(tokens(w["text"])==[hay[j]] and row["startSec"]-1e-4<=w["startSec"]<w["endSec"]<=row["endSec"]+1e-4 and (j==0 or ws[j-1]["endSec"]<=w["startSec"]+1e-4) for j,w in enumerate(ws))
        if valid:a,b,basis=ws[i]["startSec"],ws[i+n-1]["endSec"],"word"
        else:
            spans=speech_parts(row["startSec"],row["endSec"],s["pauses"])
            weights=[max(1,len(w)) for w in hay];total=sum(weights);active=sum(b-a for a,b in spans)
            a=locate(spans,active*sum(weights[:i])/max(1,total))
            b=locate(spans,active*sum(weights[:i+n])/max(1,total))
            basis="cue-estimated" if s["hasSrt"] else "scene-context"
        return {"semanticVisualAnchor":{"sourceText":phrase,"role":role},"semanticVisualTiming":{"basis":basis,"sourceStartSec":r(s["startSec"]+a),"sourceEndSec":r(s["startSec"]+b)}},a,b
    return {},max(0,s["rows"][0]["startSec"]),s["duration"]*.65

def explainer_focus(scene):
    source=clean(scene["caption"])
    if not source:return ""
    # For a text-led beat, the complete spoken question/proposition is
    # much more informative than a stray adjective or unsupported noun.
    # Prefer exact bounded complete clauses, not arbitrary first tokens.
    chunks=[clean(x) for x in re.split(r"[;。；।!?]+|(?<=[.])\s+|,(?=\s+(?:but|however|whereas|because|so)\b)",source,flags=re.I) if clean(x)]
    raw_words=timing_tokens(source)
    # A descriptive imperative is narration, not a display headline.
    # Captions remain intact; unsupported directions have no duplicate
    # full-sentence foreground. Actual authored objects outrank this fallback.
    if re.match(r"^(?:put|place|set|paint|show|add|take|make|draw|move|bring|turn|keep|look)\s+(?:that|this|the|a|an|these|those|it|them|at)\b",source,re.I) and not scene["caption"].rstrip().endswith(("?","？")):
        return ""
    if len(raw_words)<=6 or scene["caption"].rstrip().endswith(("?","？")):return source
    # A focused actual actor phrase is preferable to copying the whole
    # caption, provided it is not a syntactically truncated qualifier.
    exclusion={"small","large","big","old","new","little","tall","short","first","next","other","same","very","many","few","this","that","these","those"}
    for c in scene.get("claims",[]):
        if c.get("role") not in ("actor","subject"):continue
        phrase=clean(c.get("text",""))
        trimmed=re.sub(r"^(?:(?:a|an|the|when|while|because|although|and|but)\s+)+","",phrase,flags=re.I)
        ws=timing_tokens(trimmed)
        if 2<=len(ws)<=5 and ws[-1] not in exclusion and any(w not in DROP_WORDS for w in ws) and trimmed.casefold() in source.casefold():return trimmed
    # If the actor parser cut at an adjective (e.g. "The small"), a
    # source-owned predicate phrase retains the actual claim.
    last_clause=re.search(r"\b(?:make|makes|made|change|changes|changed|shape|shapes|shaped|affect|affects|affected|matter|matters|matter[s]?|functions?|works?|remains?)\b[^.;!?]*$",source,re.I)
    if last_clause and 3<=len(timing_tokens(last_clause.group(0)))<=7:return clean(last_clause.group(0))
    if len(source)<=112 and len(raw_words)<=16:
        return re.sub(r"^(?:when|while|because|although|and|but)\s+","",source,flags=re.I)
    useful=[x for x in chunks if 3<=len(timing_tokens(x))<=16 and len(x)<=112]
    if useful:
        return max(useful,key=lambda x:len(timing_tokens(x)))
    # Keep source wording, select the longer complete role-bearing span
    # where actual syntax provides one. Never promote a function word.
    claims=scene.get("claims",[])
    actor=next((clean(c.get("text","")) for c in claims if c.get("role") in ("actor","subject") and clean(c.get("text",""))),"")
    patient=next((clean(c.get("text","")) for c in claims if c.get("role") in ("patient","destination") and clean(c.get("text",""))),"")
    a=source.casefold().find(actor.casefold()) if actor else -1
    b=source.casefold().find(patient.casefold(),a+len(actor)) if a>=0 and patient else -1
    if a>=0 and b>=0:
        phrase=clean(source[a:b+len(patient)])
        if 3<=len(timing_tokens(phrase))<=16 and len(phrase)<=112:return phrase
    # Longer single clause can remain literal and be fitted to 3 lines.
    # Do not invent copy or reduce a sentence to an unrelated pronoun.
    return source if len(source)<=200 else clean(source[:200].rsplit(" ",1)[0])

def short_label(s, candidates=()):
    source=s["caption"]
    # Source wording only. Never turn every caption into a second subtitle.
    for value in candidates:
        value=clean(value)
        if value and len(value)<=38 and 1<=len(tokens(value))<=3 and value.casefold() in source.casefold() and any(w not in DROP_WORDS for w in tokens(value)) and clean(source).casefold()!=value.casefold():
            return value
    return ""

class Composition:
    def __init__(self,source,index,aspect,light=False):
        self.s=source;self.index=index;self.aspect=aspect;self.wide=aspect=="16:9";self.d=source["duration"]
        self.w=1040 if self.wide else 680;self.h= self.w*9/16 if self.wide else self.w*(16/9 if aspect=="9:16" else 5/4 if aspect=="4:5" else 1)
        self.bg=PAPER if light else INK;self.fg=INK if light else WHITE;self.mute="#667276" if light else MUTE
        self.grid="#D9D8D1" if light else "#25313B";self.panel_color="#F8F5E9" if light else "#19242D";self.accent="#4C6927" if light else LIME;self.layers=[];self.layout="default"
        self.start=source["rows"][0]["startSec"];self.read_hold=min(.35,self.d*.17)
        # Measured vocal accent selects reveal duration. It does not
        # claim to establish the onset of a specific unrecognized word.
        self.beats=source["beats"];self.pace=clamp(float(source.get("cadence",2.4)),.5,8)
    def key(self,t,v,e="smooth",curve=None):
        k={"at":r(clamp(t/self.d,0,1)),"value":r(v),"easing":e}
        if curve:k["curve"]=curve
        return k
    def track(self,pts):
        out={}
        for t,v,e in pts:out[r(clamp(t/self.d,0,1))]=self.key(t,v,e)
        return list(out.values()) if len(out)==1 else [out[k] for k in sorted(out)]
    def onset(self,phrase):
        meta,a,b=timing(self.s,phrase)
        # End of animation can align to a measured vocal transient close
        # to the natural phrase entrance. No fake word time or beat cut.
        settle=clamp(.45-(self.pace-2.4)*.035,.23,.56)
        hit=next((z for z in self.beats if a+.19<=z<=a+.68),None)
        if hit is not None:settle=clamp(hit-a,.22,.6)
        if self.s.get("_explainerTiming"):
            # Preserve the verified/estimated source onset. If the actual
            # word lands late, shorten its motion rather than silently
            # moving it before the spoken event.
            a=clamp(a,0,max(0,self.d-.065))
            end=min(self.d,a+settle)
            return meta,a,end
        a=clamp(a,0,max(0,self.d-self.read_hold-.12))
        end=min(self.d-self.read_hold,a+settle)
        if end<=a:end=min(self.d,a+.09)
        return meta,a,end
    def add(self,typ,label,x,y,w,h,**props):
        el={"id":f"{self.s['id']}-py-{len(self.layers)}","type":typ,"label":label,"x":r(x),"y":r(y),"width":r(w),"height":r(h),"color":self.fg,"fontSize":32,"opacity":1,"animation":"none","delay":0,"zIndex":len(self.layers),**props}
        self.layers.append(el);return el
    def shape(self,label,x,y,w,h,color,kind="rect",**props):
        return self.add("shape",label,x,y,w,h,color=color,shapeKind=kind,**props)
    def explainer_concept_symbol(self,value):
        return explainer_catalog().concept_symbol(value)

    def vector(self,label,x,y,w,h,paths,view=(0,0,100,100),**props):
        """Original, flat native SVG path geometry. Transparent canvas;
        editable using KinoCraft's existing VectorForge path editor."""
        doc={"viewBox":list(view),"paths":[{"d":d,"fill":fill,"stroke":stroke,"strokeWidth":stroke_width,"opacity":opacity} for d,fill,stroke,stroke_width,opacity in paths]}
        return self.add("image",label,x,y,w,h,vectorForge=doc,**props)
    def media_scale_room(self,el):
        w,h=el["width"],el["height"]
        if w<=0 or h<=0:return 1
        x,y=el["x"]+w/2,el["y"]+h/2
        return max(1,min(1.045,2*min(x,100-x)/w,2*min(y,82-y)/h))
    def enter(self,el,phrase,dx=0,dy=3,scale=.96,continuation=False):
        meta,a,b=self.onset(phrase)
        if continuation:return el
        el.update(meta)
        # Keep original typography, charts, routes and decorative motion.
        # The added entrance belongs only to a real source-owned illustration.
        req=el.get("reservedMedia") or {}
        source_anchor=req.get("sourceText","").casefold()
        motion_art=bool(el.get("vectorForge") and source_anchor and source_anchor not in getattr(self,"support_anchors",set()) and not el["label"].startswith("Context scenery ·"))
        if not motion_art:
            el["motionTracks"]={"opacity":self.track([(0,0,"hold"),(a,0,"smooth"),(b,1,"hold"),(self.d,1,"hold")])}
            if dx:el["motionTracks"]["x"]=self.track([(0,el["x"]+dx,"hold"),(a,el["x"]+dx,"smooth"),(b,el["x"],"hold"),(self.d,el["x"],"hold")])
            if dy:el["motionTracks"]["y"]=self.track([(0,el["y"]+dy,"hold"),(a,el["y"]+dy,"smooth"),(b,el["y"],"hold"),(self.d,el["y"],"hold")])
            if scale!=1:el["motionTracks"]["scale"]=self.track([(0,scale,"hold"),(a,scale,"smooth"),(b,1,"hold"),(self.d,1,"hold")])
            return el
        # Fast departure followed by a settled landing, without the large
        # first-frame velocity of [0.16,1,0.3,1].
        ae_out=[.20,.12,.34,1]
        op_end=min(b,a+max(.14,(b-a)*.65))
        def bezier_track(pts):
            keys=self.track(pts)
            for k in keys:
                if k["easing"]=="bezier":k["curve"]=ae_out
            return keys
        tracks={"opacity":bezier_track([(0,0,"hold"),(a,0,"bezier"),(op_end,1,"hold"),(self.d,1,"hold")])}
        if dx:
            sx=clamp(el["x"]+dx,0,max(0,100-el["width"]))
            tracks["x"]=bezier_track([(0,sx,"hold"),(a,sx,"bezier"),(b,el["x"],"hold"),(self.d,el["x"],"hold")])
        if dy:
            eff_dy=dy*1.45 if abs(dy)<=3.5 else dy
            sy=clamp(el["y"]+eff_dy,0,max(0,82-el["height"]))
            tracks["y"]=bezier_track([(0,sy,"hold"),(a,sy,"bezier"),(b,el["y"],"hold"),(self.d,el["y"],"hold")])
        if scale!=1:
            eff_scale=min(scale,.84) if .90<=scale<1 else scale
            # Spring interpolation overshoots slightly in the actual
            # frontend. Use it only where the centered box has room.
            easing="spring" if self.media_scale_room(el)>=1+.07*abs(1-eff_scale) else "bezier"
            tracks["scale"]=bezier_track([(0,eff_scale,"hold"),(a,eff_scale,easing),(b,1,"hold"),(self.d,1,"hold")])
        el["motionTracks"]=tracks
        return el
    def type_role(self,label,value,body,mono):
        # Explicit authored role/scene meaning decides how a literal phrase
        # should read. No scene-index rotation or fabricated style counts.
        if label in ("Narrated numeral","Narrated unit","Literal narrated figure"):return "metric"
        if label in ("Source visual annotation","Source change action","Interruption action","Flow subject"):return "process"
        if mono or label.startswith(("Scale ","Previous stated measurement","Current axis measurement")):return "annotation"
        if label in ("First subject","Second subject"):return "comparison"
        if label in ("Narrated headline","Narrated state","Editorial focus"):
            return "question" if self.s["caption"].rstrip().endswith(("?","？")) else "emphasis"
        if label in ("Evidence subject","Metric subject") or label.startswith("Unresolved source illustration"):return "identity"
        return "support" if body or label in ("Map subject","Geographic subject","Narrated context") else "concept"
    def type_strength(self,role,anchor):
        meta,a,b=timing(self.s,anchor)
        energy=self.s.get("energy",.35);energy=clamp(energy,0,1) if finite(energy) else .35
        pace=clamp(self.pace/3.8,0,1)
        nearest=min((abs(z-a) for z in self.beats),default=1)
        vocal=clamp(1-nearest/.38,0,1) if self.beats else 0
        base={"metric":.85,"question":.78,"emphasis":.74,"identity":.55,"comparison":.57,"concept":.53,"process":.61,"support":.25,"annotation":.18}[role]
        # Vocal peak proximity is acoustic evidence, not a claim that an
        # SRT-only word was recognized at an exact waveform sample.
        strength=clamp(base*.72+energy*.15+vocal*.09+pace*.04,0,1)
        return strength,pace,energy,vocal,meta,a,b
    def type_font(self,value,w,h,size,family,tracking,maxlines):
        # Fit actual native 1080-font space, leaving room for glyph ink
        # overhang and the TypeMotion canvas' measured text inset.
        factor=1.15*min(self.w,self.h)/1080
        bw=self.w*w/100;bh=self.h*h/100
        def glyph(c):
            if c.isspace():return .34
            if not c.isascii():return .84
            if family=="mono":return .64
            if c in "MW@%&Q":return .91
            if c in "ilI.,'!|:;":return .35
            if c.isdigit():return .64
            return .72 if c.isupper() else .61
        def width(t):return sum(glyph(c)+max(0,tracking) for c in t)
        ideal=max(15,int(size));words=value.split()
        while ideal>15:
            px=ideal*factor;available=max(1,bw-px*.24-bw*.018)
            rows=1;line=0;valid=True
            for word in words:
                ww=width(word)*px
                if ww>available:valid=False;break
                gap=px*.34 if line else 0
                if line+gap+ww>available:rows+=1;line=ww
                else:line+=gap+ww
            if valid and rows<=maxlines and px*(1.13*rows+.23)<=bh:break
            ideal=max(15,int(ideal*.94))
        return ideal
    def type_choreography(self,e,role,anchor,profile):
        strength,pace,energy,vocal,meta,sa,sb=profile
        if role=="metric":
            # V67 number/unit advance widths and shared baseline are
            # intentionally untouched. The pair gets identical native
            # timings for the same literal, regardless of font-size role.
            return self.enter(e,anchor,dy=3.3,scale=1)
        _,a,b=self.onset(anchor)
        e.update(meta)
        shortest=max(.12,self.d-self.read_hold-a)
        duration=clamp(.52+.23*(1-pace)-.16*strength,.26,.75)
        # Prefer the nearby actual vocal accent if there is room; keep
        # the visual phrase readable for the rest of the cue.
        target=min(self.d-self.read_hold,max(b,a+duration))
        if target<=a:target=min(self.d,a+.09)
        duration=max(.09,target-a)
        # Direction depends on layout semantics, never a random effect.
        # Only short editable titles/steps receive word/line choreography;
        # tiny chart labels and number/unit never gain a second mask.
        source_owned=bool(meta) and clean(anchor).casefold() in self.s["caption"].casefold()
        words=max(1,len(e["text"].split()))
        effect=None
        if source_owned and e["height"]>=8 and duration>=.19:
            if role=="question":effect="focus"
            elif role=="process":effect="wipe"
            elif role=="comparison":effect="wipe"
            elif role=="emphasis":effect="rise" if words>=2 else "focus"
            elif role=="identity" and words>=2:effect="rise" if vocal>.65 and strength>.53 else "fade"
        if effect:
            split="word" if words>=2 and words<=6 else "line"
            count=words if split=="word" else 1
            stagger=clamp(duration*(.16+.14*(1-pace))/max(1,count-1),0,.085) if count>1 else 0
            motion_time=max(.11,duration-stagger*(count-1))
            # Real canvas geometry limits any type displacement. Other
            # effects are alpha/ink only, so no untracked layout movement.
            distance=clamp(e["fontSize"]*(.08+.13*strength),3,15) if effect in ("rise","focus") else 0
            e["typeMotion"]={"effect":effect,"split":split,"duration":r(motion_time),"stagger":r(stagger),"distance":r(distance),"reverse":False,"accent":e["color"],"startValue":0,"startSec":r(a)}
            # TypeMotion itself controls ink visibility. Do not double-fade.
            # Keep the existing layer editable without a delayed clip.
            return e
        # Native whole-layer movement is useful for a concise focus, not
        # ancillary explanatory text. Bounded monotone Bezier curves start
        # and stop at rest, with continuous vocal/pace-derived velocity.
        bias=clamp(.43+.27*(1-pace)-.10*strength,.25,.7)
        curve=[r(max(.12,bias-.17)),0,r(min(.92,bias+.23)),1]
        def keys(base,offset):
            out=self.track([(0,base+offset,"hold"),(a,base+offset,"bezier"),(target,base,"hold"),(self.d,base,"hold")])
            for k in out:
                if k["easing"]=="bezier":k["curve"]=curve
            return out
        e["motionTracks"]={"opacity":keys(1,-1)}
        if role in ("emphasis","question","concept"):
            dy=min(2.0,e["height"]*.10)*(.45+strength*.55)
            if e["y"]+e["height"]+dy<=82:e["motionTracks"]["y"]=keys(e["y"],dy)
        elif role=="identity" and e["height"]>=8:
            e["motionTracks"]["scale"]=keys(1,-(.025+.025*strength))
        return e
    def text(self,label,value,x,y,w,h,size=80,body=False,color=None,animated=True,anchor=None,mono=False,maxlines=2):
        value=clip(value,250)
        if not value:return
        anchor=anchor or value
        role=self.type_role(label,value,body,mono);profile=self.type_strength(role,anchor)
        strength=profile[0]
        if role=="metric" or role=="annotation":
            # Preserve established metric/scale font fit, baseline and
            # number-unit grouping; existing data motion is authored below.
            charfactor=.57 if value.isascii() else .72
            textwidth=self.w*w/100;ideal=min(size,textwidth/max(1,max(len(t) for t in value.split()))/charfactor,(self.h*h/100)/1.1)
            while ideal>17:
                cap=max(1,int(textwidth/(ideal*charfactor)));lines=1;line=0
                for word in value.split():
                    if line and line+len(word)+1>cap:lines+=1;line=0
                    line+=len(word)+(1 if line else 0)
                if lines<=maxlines and lines*ideal*1.08<=self.h*h/100:break
                ideal*=.93
            weight=500 if body else 600 if label=="Narrated unit" else 900 if role=="metric" and strength>=.69 else 800
            e=self.add("body" if body else "heading",label,x,y,w,h,text=value,color=color or self.fg,fontSize=max(15,int(ideal)),fontFamily="mono" if mono else "sans" if body else "display",fontWeight=weight,lineHeight=1.06,letterSpacing=0 if body else -.021,**({"textCase":"uppercase"} if not body and value.isascii() and len(value)<30 else {}))
            # Same literal gets identical travel, not independent digit and
            # unit motions. Lower-weight units preserve the visual hierarchy.
            dy=clamp(1.35+1.5*(1-profile[1])+.35*profile[3],1.35,3.3) if role=="metric" else 2.2 if body else 3.3
            return self.enter(e,anchor,dy=dy,scale=1) if animated else e
        # Coherent editorial typography: technical and annotation roles
        # favour sans/mono; a reflective question can use the serif voice.
        family="serif" if role=="question" and not re.search(r"\d|\b(?:data|system|process|engine|speed|rate|percent)\b",self.s["caption"],re.I) else "mono" if role=="process" and mono else "display" if role in ("emphasis","question","comparison") else "sans"
        weight=500 if role=="support" else 600 if role in ("identity","process") and strength<.55 else 700 if role in ("identity","process","concept","comparison") else 800 if strength>=.61 else 700
        tracking=r(clamp((.009 if family=="mono" else -.008 if role in ("identity","support") else -.014)-.017*strength,-.032,.018))
        uppercase=role in ("emphasis","comparison") and strength>=.60 and value.isascii() and len(value)<=22
        titlecase=role=="identity" and value.isascii() and value.islower()
        shown=value.upper() if uppercase else value.title() if titlecase else value
        factor=.94+.42*strength if role in ("identity","comparison","concept","process") else 1.10+.55*strength if role in ("emphasis","question") else .92+.12*strength
        ideal=self.type_font(shown,w,h,size*factor,family,tracking,maxlines)
        e=self.add("body" if body else "heading",label,x,y,w,h,text=value,color=color or self.fg,fontSize=ideal,fontFamily=family,fontWeight=weight,lineHeight=r(1.08+.045*(1-strength)),letterSpacing=tracking,**({"textAlign":"center"} if role=="comparison" or label=="Interruption action" else {}),**({"textCase":"uppercase"} if uppercase else {"textCase":"title"} if titlecase else {}))
        return self.type_choreography(e,role,anchor,profile) if animated else e
    def identity_label_redundant(self,req,label,art,requests):
        """Visible ordinary nouns are not editorial titles. Keep a literal
        identity only if it supplies information the native illustration
        cannot: a named/specific subject, an explicit contrast qualifier,
        or a genuinely unresolved visual. No per-subject label preset."""
        if not art or not label:return False
        name=clean(re.sub(r"^(?:a|an|the)\s+","",req.get("subject",""),flags=re.I))
        display=clean(re.sub(r"^(?:a|an|the)\s+","",label,flags=re.I))
        if not name or not display or display.casefold() not in name.casefold():return False
        # Generic, recognizable native object categories (including local
        # language aliases) are already identified by the art. Unknown or
        # more specific terms such as a named ship or species are retained.
        def ordinary_head(word):
            return bool(CONCRETE.fullmatch(word) or (procedural_family(word) and word.casefold() not in ("earth","mars")))
        if not any(ordinary_head(w) for w in WORD.findall(display)):return False
        words=WORD.findall(display)
        ordinary_modifier=re.compile(r"^(?:red|blue|green|yellow|white|black|brown|pink|orange|purple|gray|grey|small|large|big|tall|short|old|new|little|pale|dark|bright|wooden|metal|wood|glass|round|square|wide|narrow|hot|cold|young|ancient|modern|few|several|many)$",re.I)
        # A compound/specialized identity may say more than the generic
        # silhouette ("apple tree", specialized vehicle). Only remove the
        # high-confidence ordinary noun plus commonplace modifiers.
        heads=[w for i,w in enumerate(words) if ordinary_head(w) and not (ordinary_modifier.fullmatch(w) and i<len(words)-1)]
        if len(heads)>1:return False
        for w in words:
            if not ordinary_head(w) and not ordinary_modifier.fullmatch(w) and w.casefold() not in DROP_WORDS:return False
        for i,w in enumerate(words):
            # Explicit names embedded in generic nouns, like London Bridge
            # or New York City, must survive; an initial capital on Tree
            # is sentence case, not a named entity.
            if w.isascii() and ((w.isupper() and len(w)>1 and not ordinary_head(w) and not ordinary_modifier.fullmatch(w)) or (w[:1].isupper() and not ordinary_head(w) and not ordinary_modifier.fullmatch(w))):return False
        # A juxtaposition can require a distinction the native silhouette
        # alone can't express (same class, non-colour qualifiers). Ordinary
        # different objects and plainly visible colours need no duplicate.
        rel=relations(self.s["caption"])
        if rel and rel[0] in ("comparison","contrast") and len(requests)>1:
            family=lambda x:procedural_family(x.get("subject","")) or next((f for f,rx in FACTUAL_FAMILIES if re.search(rx,x.get("subject",""),re.I)),None)
            own=family(req)
            peers=[x for x in requests if x is not req and own and family(x)==own]
            qualifiers=[w for w in words if not ordinary_head(w) and not re.fullmatch(r"red|blue|green|yellow|white|black|brown|pink|orange",w,re.I)]
            if peers and qualifiers:return False
        return True
    def align_type_to_subjects(self):
        """Place a concise identity alongside its real native visual, not
        at a scene-index preset. Work only inside the already authored lane;
        numeric, dense scale, relation and process labels remain untouched."""
        for e in self.layers:
            # The source has no supported illustrative visual: make the
            # existing concise focus a purposeful editorial composition,
            # rather than another small headline in a fixed top-left grid.
            if e["label"]=="Editorial focus" and e.get("text") and not any(a.get("vectorForge") or a["type"]=="shape" for a in self.layers):
                role=self.type_role(e["label"],e["text"],False,False)
                if len(e["text"])<=42:
                    w=86 if self.wide else 84;h=24 if self.wide else 19
                    e["width"],e["height"]=w,h
                    e["fontSize"]=self.type_font(e["text"].upper() if e.get("textCase")=="uppercase" else e["text"],w,h,116 if role=="question" else 138,e["fontFamily"],e["letterSpacing"],2)
                    oldx,oldy=e["x"],e["y"];newx=(100-w)/2;newy=35 if self.wide else 36
                    # Use the renderer's actual measured line alignment,
                    # not a guessed glyph width. Centre even after font or
                    # wording changes; selection remains a real editable box.
                    e["textAlign"]="center"
                    e["x"],e["y"]=r(newx),r(newy)
                    for c,delta in (("x",newx-oldx),("y",newy-oldy)):
                        for k in e.get("motionTracks",{}).get(c,[]):k["value"]=r(k["value"]+delta)
                continue
            if e["label"]!="Evidence subject" or not e.get("text") or len(e["text"])>32:continue
            candidates=[a for a in self.layers if a.get("reservedMedia") and a.get("vectorForge") and e["text"].casefold() in a["reservedMedia"]["sourceText"].casefold()]
            if len(candidates)!=1:continue
            art=candidates[0]
            if e["y"]+e["height"]>art["y"]+.5:continue # a side label stays in its own lane
            # Place the text box over its actual illustration lane. The
            # native measureText/CSS alignment keeps the ink centred; no
            # estimated shrink-wrap can pull a centred title off-centre.
            neww=min(e["width"],art["width"]);newx=clamp(art["x"],e["x"],e["x"]+e["width"]-neww)
            if neww<12:continue
            e["x"],e["width"]=r(newx),r(neww)
            shown=e["text"].title() if e.get("textCase")=="title" else e["text"]
            e["fontSize"]=self.type_font(shown,neww,e["height"],e["fontSize"],e["fontFamily"],e["letterSpacing"],1)
            if len([a for a in self.layers if a.get("reservedMedia")])==1 and art["width"]>55:e["textAlign"]="center"
    def line(self,label,x,y,w,h,color=None,opacity=1):
        return self.shape(label,x,y,w,h,color or self.grid,opacity=opacity)
    def chrome(self,section,global_begin,whole):
        # Editorial visuals are content, not an application dashboard.
        # No generic counters, section names, grid or elapsed-time rail.
        # The scene background itself remains the sole neutral stage.
        return
    def background_pattern(self,kind,requests,series,state):
        """One transparent, editable pattern behind the authored scene.

        Caption is an independent optional overlay. Decorate the entire
        video canvas for normal Explainer; foreground still uses safe lanes.
        Preserve Deep Dive's existing fallback styling.
        """
        full=getattr(self,"explainer_full_background",False)
        height=100 if full else 82
        W=100.0;H=height*self.h/self.w
        left,right,top,bottom=3,W-3,2.5,H-2.5
        pitch=5.6 if self.wide else 8.2
        text=self.s["caption"]
        dark=self.fg!=INK
        color="#91A8B7" if dark else "#4E666D"
        alpha=.125 if dark else .10
        world=getattr(self,"background_world","neutral")
        # A source-owned scenic layer or a deliberate quiet nontechnical
        # conceptual illustration needs no competing drafting pattern.
        if full and (self.layout=="scenery" or (kind=="EVIDENCE" and world=="neutral" and any(e.get("reservedMedia") and e.get("vectorForge") for e in self.layers))):return
        paths=[]
        def line(d,weight=.10,opacity=1):
            paths.append((d,"none",color,weight,opacity))
        if world in ("natural","water","anatomy"):
            name={"natural":"Organic terrain contours","water":"Fluid contour strokes","anatomy":"Soft tissue contours"}[world]
            color={"natural":"#8EA57F","water":"#84AFAF","anatomy":"#B1A0A3"}[world] if dark else {"natural":"#7F9272","water":"#729697","anatomy":"#A48D91"}[world]
            alpha=.095 if dark else .075
            lines=[]
            for y in range(8,int(H)-3,max(8,round(pitch*2))):lines.append(f"M 3 {y} Q {W*.32:.3f} {y-2.7} {W*.58:.3f} {y+1.2} T {W-3:.3f} {y}")
            if lines:line(" ".join(lines),.12)
        elif any(e.get("reservedMedia") for e in self.layers):
            # Documentary evidence: discrete dots do not compete with
            # the replacement media or imply measurement.
            name="Dot matrix";dots=[]
            y=top+pitch/2
            while y<bottom:
                x=left+pitch/2
                while x<right:
                    dots.append(f"M {r(x)} {r(y)} h .02")
                    x+=pitch
                y+=pitch
            if dots:line(" ".join(dots),.23)
        elif kind in ("comparison","contrast","cause","sequence") or re.search(r"\b(?:pressure|compress|crush|weight|pushes|maps?)\b",text,re.I):
            # Sparse diagonal drafting strokes suit relationship or force
            # graphics, clipped mathematically to the safe region.
            name="Diagonal drafting";diagonals=[];step=pitch*1.75
            a=left-(bottom-top)
            while a<right:
                x0=max(left,a);y0=top+max(0,left-a)
                x1=min(right,a+bottom-top);y1=top+min(bottom-top,right-a)
                if x1>x0 and y1>=top:diagonals.append(f"M {r(x0)} {r(y0)} L {r(x1)} {r(y1)}")
                a+=step
            if diagonals:line(" ".join(diagonals),.10)
        elif kind=="MEASURE" or series:
            # Subtle alignment grid, no labels, ticks or data values.
            name="Precision grid";minor=[];major=[]
            for vertical,lo,hi in ((True,left,right),(False,top,bottom)):
                i=0;v=lo
                while v<=hi:
                    d=f"M {r(v)} {r(top)} V {r(bottom)}" if vertical else f"M {r(left)} {r(v)} H {r(right)}"
                    (major if i%4==0 else minor).append(d);v+=pitch;i+=1
            if minor:line(" ".join(minor),.075,.64)
            if major:line(" ".join(major),.105,1)
        elif kind=="FLOW" or self.s.get("depthContext") or state:
            # Broad parallel contour rhythm, source-world styling only.
            name="Soft contour";contours=[];y=top+2
            while y+1.8<bottom:
                contours.append(f"M {r(left)} {r(y)} C 26 {r(y-1.6)} 37 {r(y+1.6)} 50 {r(y)} S 78 {r(y-1.6)} {r(right)} {r(y)}")
                y+=pitch*1.55
            if contours:line(" ".join(contours),.10)
        else:
            name="Fine grid";guides=[]
            x=left
            while x<=right:
                guides.append(f"M {r(x)} {r(top)} V {r(bottom)}");x+=pitch*1.7
            y=top
            while y<=bottom:
                guides.append(f"M {r(left)} {r(y)} H {r(right)}");y+=pitch*1.7
            if guides:line(" ".join(guides),.09)
        if paths:
            e=self.vector("Background pattern · "+name,0,0,100,height,paths,view=(0,0,W,r(H)),opacity=alpha)
            # Append for stable existing foreground IDs, but paint first.
            e["zIndex"]=-1
    def slot(self,req,x,y,w,h):
        # This is a filled native illustration, not a mandatory media
        # placeholder. A later user replacement keeps this same scene
        # layer, source anchor, geometry and timing.
        prior=getattr(self,"continuity_art",{}).get(req["sourceText"].casefold())
        art=inherited_art(prior) if prior else factual_art(req,self.s["caption"])
        if art:
            label,view,paths=art
            if self.layout=="evidence" and re.search(r"\b(?:small|tiny|little)\b",req["subject"],re.I) and re.search(r"\b(?:large|big|huge)\b",self.s["caption"],re.I):
                factor=.64;x+=w*(1-factor)/2;y+=h*(1-factor)/2;w*=factor;h*=factor
            held=bool(prior)
            if held and getattr(self,"continuity_single",False):
                # Reuse settled coordinates and dimensions, unless the
                # incoming source explicitly asks for a changed framing.
                last=lambda k:prior.get("motionTracks",{}).get(k,[{"value":prior[k]}])[-1]["value"]
                if not re.search(r"\b(?:close-up|closeup|zoom|wide view|far away)\b",self.s["caption"],re.I):
                    x,y,w,h=last("x"),last("y"),prior["width"],prior["height"]
                    x=clamp(x,0,100-w);y=clamp(y,0,max(0,82-h))
            support=req["sourceText"].casefold() in getattr(self,"support_anchors",set())
            if self.s.get("_explainerTiming") and not held and not support and re.search(r"\b(?:upwards?|downwards?|rises?|sinks?|falls?|climbs?|ascends?|descends?)\b",self.s["caption"],re.I) and h>55:
                oldh=h;h=min(h,54);y+=(oldh-h)*.18
            if not prior and self.layout in ("hero","evidence"):
                view=support_artwork_view(paths,view) if support and self.s.get("_explainerTiming") else artwork_view(paths,view,min_fraction=.12,pad_min=.2 if support else 4.0)
            e=self.vector(label+" · "+req["subject"],x,y,w,h,paths,view=view,reservedMedia={k:v for k,v in req.items() if not k.startswith("_editorial")})
            if prior and prior.get("flipX"):e["flipX"]=True
            if held:
                meta,_,_=self.onset(req["sourceText"]);e.update(meta)
                e["motionTracks"]={"opacity":self.track([(0,1,"hold"),(self.d,1,"hold")])}
                self.continuity_held_ids.add(e["id"])
            else:self.enter(e,req["sourceText"],dy=0 if support else 1.5,scale=1 if support else .98)
            return e
        # An unknown subject is not permission to repeat a label or
        # insert a misleading earlier graphic. Keep the name once.
        if any(e.get("text","").casefold()==req["subject"].casefold() for e in self.layers if e["type"] in ("heading","body")):return
        return self.text("Unresolved source illustration · "+req["subject"],req["subject"],x,y+h*.32,w,h*.35,64,False,anchor=req["sourceText"],maxlines=2)
    def choreograph_source_objects(self):
        """Motion describes the source action, not a random animation preset.
        Existing process/data animations and all text geometry/timing stay
        untouched. A native illustration travels inside its authored lane;
        the existing collision validator retains the final veto.
        """
        caption=self.s["caption"]
        objects=[]
        for e in self.layers:
            req=e.get("reservedMedia")
            if not req or not e.get("vectorForge") or not e.get("semanticVisualTiming"):continue
            if self.s.get("_explainerTiming") and e["label"].startswith("Context scenery ·"):continue
            anchor=req["sourceText"];match=re.search(re.escape(anchor),caption,re.I)
            if match:objects.append((match.start(),match.end(),e,anchor))
        objects.sort(key=lambda item:item[0])
        for i,(start,end,e,anchor) in enumerate(objects):
            # Do not assign a second named object's verb to the first.
            stop=objects[i+1][0] if i+1<len(objects) else len(caption)
            context=caption[end:stop].split(";",1)[0]
            if anchor.casefold() in getattr(self,"world_owned",set()):continue
            if anchor.casefold() in getattr(self,"director_static",set()):
                e["motionTracks"]={k:v for k,v in e.get("motionTracks",{}).items() if k not in ("x","y","scale","rotation")};continue
            owned_action=getattr(self,"director_actions",{}).get(anchor.casefold())
            if owned_action:context=owned_action
            # Recognize literal direction and motion words in common source
            # languages; do not treat arbitrary subject names as motion verbs.
            definitions=[
                ("still",r"\b(?:rests?|resting|waits?|waiting|stands?|standing|lies?|sits?|stays?|remains?|stationary|still)\b|স্থির|অপেক্ষা|দাঁড়িয়ে|बैठ|रुक|स्थिर"),
                ("up",r"\b(?:upwards?|ascend\w*|rises?|rising|climbs?|climbing|lifts?|lifting)\b|উপরে|উঠছে|ऊपर|चढ़"),
                ("down",r"\b(?:downwards?|descend\w*|sinks?|sinking|falls?|falling|dives?|diving)\b|নিচে|ডুবছে|नीचे|डूब"),
                ("left",r"\b(?:leftwards?|to the left|towards? the left)\b|বাঁদিকে|বামদিকে|बाईं"),
                ("right",r"\b(?:rightwards?|to the right|towards? the right)\b|ডানদিকে|दाईं"),
                ("drift",r"\b(?:floats?|floating|drifts?|drifting|swims?|swimming|glides?|gliding)\b|ভাসছে|সাঁতার|तैर"),
                ("turn",r"\b(?:rotates?|rotating|spins?|spinning|revolves?|revolving|turns?|turning)\b|ঘুরছে|घूम"),
                ("travel",r"\b(?:travels?|travelling|traveling|moves?|moving|reach(?:es|ed|ing)?|approach(?:es|ed|ing)?|arriv(?:es|ed|ing)|flies?|flew|flying|walk(?:s|ed|ing)?|runs?|ran|running|drives?|drove|driving|roll(?:s|ed|ing)?|pass(?:es|ed|ing)?|gather(?:s|ed|ing)?|depart(?:s|ed|ing)?|leaves?|left|sails?|sailed|sailing)\b|এগিয়ে|চলছে|উড়ছে|चल|उड़"),
                ("focus",r"\b(?:reveals?|revealing|inside|closer|close-up|look|shows?|showing|appears?|appearing)\b|ভেতরে|দেখুন|अंदर|देखो"),
            ]
            profile="focus" if e["width"]>=55 or e["height"]>=50 else "still";hit=None
            if anchor.casefold() in getattr(self,"support_anchors",set()):profile="still"
            # A location mentioned after an actual preposition is scenery,
            # not a second actor. Source roles are local parser evidence.
            claim=next((c for c in self.s.get("claims",[]) if tokens(anchor)==tokens(c.get("text",""))),None)
            if claim and claim.get("role") in ("context","patient"):profile="still"
            matches=[]
            for name,pattern in definitions:
                m=re.search(pattern,context,re.I)
                if m:matches.append((name,m))
            # First literal action owns the timing. A direction modifies
            # that action only within the same clause ("drifts upward").
            if matches:
                profile,hit=min(matches,key=lambda t:t[1].start())
            held=e["id"] in getattr(self,"continuity_held_ids",set())
            if held and (not matches or NEGATED.search(context)):profile="still";hit=None
            movement=profile
            direction=next(((name,m) for name,m in matches if name in ("up","down","left","right")),None)
            if direction and profile in ("travel","drift","up","down","left","right"):
                profile=direction[0]
            if re.search(r"\b(?:not|never|doesn't|didn't|cannot|can't)\s+(?:move|moving|travel|turn|swim|fly|rotate)\b",context,re.I):profile="still";hit=None
            tracks=e.get("motionTracks",{});old=tracks.copy();new={k:v for k,v in tracks.items() if k not in ("x","y","scale","rotation")}
            _,a,b=self.onset(anchor)
            if profile=="still":
                # An explicit still or negated action remains still. Only
                # a small object with no authored action retains its entrance.
                if held or hit is not None or NEGATED.search(context) or anchor.casefold() in getattr(self,"support_anchors",set()):
                    e["motionTracks"]=new
                else:
                    e["motionTracks"]=tracks
                    try:self.verify_media_layout()
                    except ValueError:e["motionTracks"]=new
                continue
            if NEGATED.search(context):
                e["motionTracks"]=new
                continue
            if hit:
                _,action_a,action_b=timing(self.s,hit.group(0))
                # Never move before the literal spoken verb, even when
                # the entrance happened less than 0.85s earlier.
                a=max(a,action_a);b=max(b,action_b)
            # Continuous parameters grounded in measured speech, plus an
            # explicit modifier when the narration actually describes speed.
            energy=self.s.get("energy",.35);energy=clamp(energy,0,1) if finite(energy) else .35
            audible=[z for z in self.beats if a-.18<=z<=min(self.d,a+1.25)]
            spacing=[v-u for u,v in zip(audible,audible[1:]) if v-u>.045]
            pulse=1/(sum(spacing)/len(spacing)) if spacing else self.pace
            cadence=clamp((self.pace*.65+pulse*.35)/3.8,0,1)
            tempo=clamp(.21+.52*cadence+.27*energy,.15,.95)
            if re.search(r"\b(?:slowly|gradually|gently|steadily|carefully)\b|ধীরে|धीरे",context,re.I):tempo*=.62
            if re.search(r"\b(?:quickly|rapidly|swiftly|suddenly|fast|accelerates?)\b|দ্রুত|जल्दी",context,re.I):tempo=min(.98,tempo+.30)
            # Hold at rest before/after every motion; never crop or overshoot.
            a=clamp(a,0,self.d)
            end_limit=self.d-self.read_hold
            if end_limit<=a+.10:end_limit=self.d
            if end_limit<=a+.065:
                e["motionTracks"]=new
                continue
            slow=movement=="drift"
            span=clamp((.72 if slow else .44)+(1-tempo)*(.42 if slow else .24),.28,1.15)
            if profile=="focus":span=clamp(.36+(1-tempo)*.34,.28,.76)
            ideal=min(end_limit,max(b,a+span))
            beat=next((z for z in sorted(audible,key=lambda z:abs(z-ideal)) if z>=a+.22 and abs(z-ideal)<=.20),None)
            b=min(end_limit,beat if beat is not None else ideal)
            if b<=a+.10:b=min(self.d,a+.10)
            # Snappy After Effects ease-out cubic bezier (fast departure, soft settle).
            bias=clamp(.28+(.50-tempo)*.18+(.10 if slow else -.06),.14,.46)
            curve=[r(max(.14,bias-.10)),.12 if not slow else .08,r(min(.58,bias+.18)),1]
            def travel_track(base,offset,c=curve):
                keys=self.track([(0,base+offset,"hold"),(a,base+offset,"bezier"),(b,base,"hold"),(self.d,base,"hold")])
                for k in keys:
                    if k["easing"]=="bezier":k["curve"]=c
                return keys
            if profile=="focus":
                scale=clamp(.88-.08*(.35+energy*.5+tempo*.15),.78,.88)
                room=self.media_scale_room(e)
                settle_easing="spring" if room>=1+.07*abs(1-scale) else "bezier"
                pts=[(0,scale,"hold"),(a,scale,settle_easing),(b,1,"hold")]
                # Add subtle beat-locked emphasis pulses inside the remaining window
                # so hero illustrations stay alive in sync with vocal accents.
                post_beats=[z for z in self.beats if b+.28<=z<=self.d-.38]
                picked=[]
                for zb in post_beats:
                    if not picked or zb-picked[-1]>=.55:
                        picked.append(zb)
                    if len(picked)>=2:break
                amp=r(min(room,1.0+clamp(.022+.022*energy,.02,.045)))
                if picked and amp>1.008:
                    for zb in picked:
                        p_start=max(b+.05,zb-.08)
                        p_end=min(self.d-.05,zb+.22)
                        if p_start<zb<p_end:pts.extend([(p_start,1,"bezier"),(zb,amp,"bezier"),(p_end,1,"hold")])
                pts.append((self.d,1,"hold"))
                keys=self.track(pts)
                for k in keys:
                    if k["easing"]=="bezier":k["curve"]=[.20,.12,.34,1]
                new["scale"]=keys
            else:
                # Distances vary with actual available time, object size,
                # cadence and vocal energy; no fixed translation magnitude.
                gain=clamp((b-a)*(.65+tempo)*(.7+.3*energy),.25,1.4)
                if self.s.get("_explainerTiming"):
                    dx=min(11,e["width"]*(.09+.14*tempo))*gain
                    dy=min(11,e["height"]*(.10+.16*tempo))*gain
                else:
                    dx=min(8,e["width"]*(.07+.11*tempo))*gain
                    dy=min(8,e["height"]*(.07+.11*tempo))*gain
                scale=clamp(.96-.11*gain,.80,.95)
                x,y=e["x"],e["y"]
                # Known asymmetric native silhouettes carry an authored
                # orientation. Travel follows it unless direction is explicit;
                # mirror only the art inside its unchanged editable box.
                facing=-1 if e["label"].startswith(("Fish illustration ·","Snailfish schematic ·","Animal illustration ·")) else 1
                oriented=e["label"].startswith(("Fish illustration ·","Snailfish schematic ·","Animal illustration ·","Bird silhouette ·","Rail vehicle illustration ·","Bicycle geometry ·","Submarine schematic ·"))
                if oriented and profile in ("left","right"):
                    if (profile=="left" and facing>0) or (profile=="right" and facing<0):e["flipX"]=True
                if profile=="up":offset=(0,dy)
                elif profile=="down":offset=(0,-dy)
                elif profile=="left":offset=(dx,0)
                elif profile=="right":offset=(-dx,0)
                elif profile=="travel":offset=(-dx*facing,0)
                elif profile=="drift":offset=(-dx*.76*facing,dy*.40)
                else:offset=(0,0)
                # Restrict movement to the stage and caption-safe art area.
                ox,oy=offset;ox=clamp(ox,-x,100-x-e["width"]);oy=clamp(oy,-y,82-y-e["height"])
                # Two independently eased axes give a true curved drift,
                # while explicit direction retains one-dimensional travel.
                # Translation is not growth. A size change is reserved for
                # approach/focus or for the fit required by a rotation.
                if profile=="turn" or re.search(r"\b(?:approach\w*|closer|reaches?|reached|arrives?|arrived)\b",context,re.I):
                    new["scale"]=travel_track(1,scale-1)
                for channel,base,off in (("x",x,ox),("y",y,oy)):
                    if abs(off)>.01:
                        c=[r(min(.78,curve[0]+.18)),0,r(min(.98,curve[2]+.10)),1] if profile=="drift" and channel=="y" else curve
                        if held:
                            limit=100-e["width"] if channel=="x" else 82-e["height"]
                            target=clamp(base-off,0,max(0,limit))
                            new[channel]=self.track([(0,base,"hold"),(a,base,"bezier"),(b,target,"hold"),(self.d,target,"hold")])
                            for key in new[channel]:
                                if key["easing"]=="bezier":key["curve"]=c
                        else:new[channel]=travel_track(base,off,c)
                if profile=="turn":
                    # Real pixel aspect determines rotation safe angle;
                    # never rotate a wide label or an unrelated backdrop.
                    px=e["width"]*self.w/100;py=e["height"]*self.h/100
                    angle=min(clamp(5+tempo*11+energy*4,5,20),math.degrees((1-scale)*min(px/py,py/px))*.98)
                    while angle>1:
                        q=math.radians(angle);fit=min(px/(px*math.cos(q)+py*math.sin(q)),py/(py*math.cos(q)+px*math.sin(q)))
                        if fit>=scale:break
                        angle-=.5
                    # Rotation and scale share the same monotone curve;
                    # initial fit and the collision guard constrain the sweep.
                    if angle>1:
                        sign=-1 if re.search(r"\b(?:counterclockwise|anticlockwise|left)\b",context,re.I) else 1
                        new["rotation"]=travel_track(0,-angle*sign)
            e["motionTracks"]=new
            try:self.verify_media_layout()
            except ValueError:
                # Conservative old guard measures the unscaled rectangle.
                # Fall back to a focal scale, not a dangerous overlap.
                e["motionTracks"]={k:v for k,v in new.items() if k not in ("x","y","rotation")}
                try:self.verify_media_layout()
                except ValueError:e["motionTracks"]=old
            # Export the actual authored motion event, not an inferred
            # reveal or separate audio clock. Foley can only reuse this
            # when its asserted source verb belongs to this visual action.
            if hit and profile not in ("still","focus"):
                actual=e.get("motionTracks",{})
                channel=next((c for c in ("x","y","rotation") if actual.get(c) and any(k["easing"]=="bezier" for k in actual[c])),None)
                if channel:
                    keys=actual[channel];k=next(k for k in keys if k["easing"]=="bezier")
                    meta,_,_=timing(self.s,hit.group(0))
                    e["semanticMotionEvent"]={"sourceText":hit.group(0),"channel":channel,"at":k["at"],"basis":meta.get("semanticVisualTiming",{}).get("basis","scene-context")}

    def verify_media_layout(self):
        # Media and meaningful graphics each have their own spatial lane.
        # Stage decoration/temporary transition may pass behind or in
        # front; no authored title, chart, visualization or other slot may
        # be occluded by the future filled media rectangle at any endpoint.
        def rect(e):
            tracks=e.get("motionTracks") or {}
            xs=[e["x"]]+[k["value"] for k in tracks.get("x",[])]
            ys=[e["y"]]+[k["value"] for k in tracks.get("y",[])]
            scale_keys=tracks.get("scale",[])
            scale=max([1]+[k["value"] for k in scale_keys]+[max(a["value"],b["value"])+.07*abs(b["value"]-a["value"]) for a,b in zip(scale_keys,scale_keys[1:]) if a.get("easing")=="spring"])
            hx=e["width"]*(scale-1)/2;hy=e["height"]*(scale-1)/2
            return min(xs)-hx,min(ys)-hy,max(xs)+e["width"]+hx,max(ys)+e["height"]+hy
        for e in self.layers:
            if not e.get("reservedMedia"):continue
            if self.s.get("_explainerTiming") and e["label"].startswith("Context scenery ·"):continue
            x1,y1,x2,y2=rect(e)
            for other in self.layers:
                if other is e or other["label"].startswith(("Grid ","Editorial ","Narration progress","Narration playhead","Section ")):continue
                sw1=e.get("shotWindow");sw2=other.get("shotWindow")
                if sw1 and sw2 and sw1.get("planId")==sw2.get("planId") and sw1.get("mode")==sw2.get("mode")=="sequence" and (sw1["endSec"]<=sw2["startSec"]+.0001 or sw2["endSec"]<=sw1["startSec"]+.0001):continue
                # Only compiler-authored same-asset components may overlap
                # their own source slot. Unrelated scene objects still
                # pass the exact original collision test.
                if self.s.get("_explainerTiming"):
                    ra=e.get("nativeRig");rb=other.get("nativeRig")
                    if ra and rb and all(ra.get(k)==rb.get(k) and ra.get(k) for k in ("assetId","instanceId","sourceText","schemaVersion")) and ra.get("partId")!=rb.get("partId"):
                        continue
                if self.s.get("_explainerTiming") and other["label"].startswith("Context scenery ·") and self.layers.index(other)<self.layers.index(e):continue
                a1,b1,a2,b2=rect(other)
                if min(x2,a2)-max(x1,a1)>.4 and min(y2,b2)-max(y1,b1)>.4:
                    raise ValueError("Reserved media would occlude another authored graphic: "+other["label"])
    def headline(self,title,sub=None,x=6,y=12,w=88,h=23):
        self.text("Narrated headline",title,x,y,w,h,137 if self.wide else 116,False,anchor=title,maxlines=2)
        if sub:self.text("Narrated context",sub,x,y+h+1.5,w,13.5,34 if self.wide else 38,True,self.mute,True,sub,maxlines=3)
    def depth_world(self,x,y,w,h,series=None,box=None,marker_fraction=.52):
        # An open cross-section lives in the composition, rather than
        # inside a boxed illustration. For a quantified passage, the
        # left typography/scale lane is negative space; otherwise the
        # world occupies the full available stage. The water and terrain
        # are separate native transparent shapes whose irregular soft
        # edges use the base palette, not a second rectangular backdrop.
        if box is not None:x,y,w,h=box
        elif series:x,y,w,h=(46,0,54,82) if self.wide else (39,35,61,44)
        else:x,y,w,h=0,1,100,81
        # Native flat fills, restrained opacity falloff and organic
        # contours. No externally generated image or opaque rectangle.
        paths=[
            ("M 7 7 C 30 0 61 3 100 2 L 100 58 C 72 58 54 53 35 45 Q 9 35 4 19 Q 1 11 7 7 Z","#254C62","none",0,.24),
            ("M 11 14 C 34 8 69 10 100 9 L 100 64 C 76 62 55 58 34 50 Q 15 44 9 32 Q 4 20 11 14 Z","#21435D","none",0,.35),
            ("M 11 31 Q 32 25 50 31 T 100 29 L 100 82 Q 73 84 50 76 Q 26 70 16 59 Q 8 50 11 31 Z","#13384E","none",0,.55),
            ("M 16 53 Q 38 48 61 53 T 100 52 L 100 94 Q 84 97 66 94 Q 40 87 26 76 Q 16 66 16 53 Z","#0B273B","none",0,.70),
            ("M 0 35 Q 14 37 26 49 Q 32 62 40 70 L 49 91 Q 51 96 55 92 L 65 75 Q 74 65 84 41 Q 91 34 100 30 L 100 100 Q 70 98 55 100 Q 34 98 15 84 Q 4 64 0 35 Z","#345461","none",0,.68),
            ("M 0 35 Q 14 37 26 49 Q 32 62 40 70 L 49 91 Q 51 96 55 92 L 65 75 Q 74 65 84 41 Q 91 34 100 30","none","#90A9B4",1.6,.86),
            ("M 5 9 C 18 7 30 11 44 9 S 71 7 85 9 S 95 10 100 8","none","#8CC4D0",.85,.80),
            ("M 12 12 Q 27 10 43 12 T 75 12 T 100 12","none","#4C8099",.60,.58),
            ("M 7 40 Q 20 46 27 57 M 36 75 L 47 89 M 65 81 Q 74 65 80 54 M 87 44 L 100 37","none","#5D7D88",.75,.54)]
        # Terrain is a conceptual cross-section, not a solid sticker.
        # Author a landscape-aware coordinate space so it exactly spans
        # its chosen stage region (without stretching recognisable
        # people, vehicles or recorded evidence). These paths only use
        # absolute M/L/H/V/C/S/Q/T/Z commands.
        if self.layout=="world" and self.wide and box is not None:
            # A less steep left shelf opens a naturally dark text region.
            # Maintain the same bottom/measurement coordinates.
            paths=[(d.replace("M 0 35 Q 14 37 26 49", "M 0 57 Q 14 51 26 57"),f,c,t,o) for d,f,c,t,o in paths]
        bleed=getattr(self,"explainer_full_background",False) and x==0 and w==100
        field_h=100-y if bleed else h
        aspect=w*self.w/(field_h*self.h)
        def fit(d,filled):
            commands=[]
            for m in re.finditer(r"([MLHVCSQTZ])([^MLHVCSQTZ]*)",d):
                op=m.group(1);coords=re.findall(r"[-+]?\d+(?:\.\d+)?",m.group(2))
                values=[r(float(v)*aspect) if op=="H" or op not in ("V","Z") and i%2==0 else (100 if bleed and filled and float(v)==100 else r(float(v)*h/field_h)) for i,v in enumerate(coords)]
                commands.append(op+(" "+" ".join(map(str,values)) if values else ""))
            return " ".join(commands)
        world=self.vector("Integrated underwater cross-section",x,y,w,field_h,[(fit(d,f!="none"),f,c,t,o) for d,f,c,t,o in paths],view=(0,0,r(100*aspect),100))
        if box is not None and self.layout=="world":
            # Environment paints behind the editable title and annotation.
            self.layers.remove(world);self.layers.insert(0,world)
        if series:
            # Existing source-position timing/easing; align marker with
            # the open cross-section, not an unrelated tiled card.
            pos=lambda v:y+h*(.09+.84*clamp(v/series["max"],0,1))
            meta,a,b=self.onset(series["literal"])
            if series.get("carry"):a=b=0
            dot_w=1.5 if self.wide else 2.3;dot_h=dot_w*self.w/self.h
            marker=self.shape("Water-column depth marker",x+w*marker_fraction-dot_w/2,pos(series["value"])-dot_h/2,dot_w,dot_h,ORANGE,"circle")
            marker.update(meta);marker["motionTracks"]={"y":self.track([(0,pos(series["previous"])-dot_h/2,"hold"),(a,pos(series["previous"])-dot_h/2,"smooth"),(max(b,.001),pos(series["value"])-dot_h/2,"hold"),(self.d,pos(series["value"])-dot_h/2,"hold")])}
        elif re.search(r"\b(?:sink|sinking|descend|go down)\b|ডুব|নামে|उतर|डूब",self.s["caption"],re.I):
            cue=re.search(r"\b(?:sink|sinking|descend|go down)\b|ডুব|নামে|उतर|डूब",self.s["caption"],re.I).group(0)
            meta,a,b=self.onset(cue)
            marker=self.shape("Qualitative descent marker",x+w*.52,y+h*.32,1.5,2.7,ORANGE,"circle")
            marker.update(meta);marker["motionTracks"]={"y":self.track([(0,y+h*.10,"hold"),(a,y+h*.10,"smooth"),(max(b,.001),y+h*.32,"hold"),(self.d,y+h*.32,"hold")])}
    def concept_world(self,text,analogy_only=False):
        # Recognizable concept graphics, selected by explicit source
        # semantics. Each visual has a separate editable native path.
        depth=re.search(r"\b(?:ocean|underwater|undersea|depth|deepest|deep(?!\s+(?:sleep|learning|breath|thought|focus|dive|work|roots?|meaning|understanding|connection|state|impact|issue|problem))|sink|sinking|bottom|abyss|below)\b|সমুদ্র|গভীর|ডুব|समुद्र|गहराई",text,re.I)
        pressure=re.search(r"\b(?:pressure|crush|compress|weight|pushes)\b|চাপ|दबाव",text,re.I)
        map_compare=re.search(r"\bmaps?\b",text,re.I) and re.search(r"\b(?:than|versus|compared)\b",text,re.I)
        # Analogies are accepted only by a composer with explicit
        # source-owned operands. The generic pressure illustration does not
        # establish what an arbitrary comparison actually measures.
        pressure_analogy=pressure and re.search(r"\bcar\b",text,re.I) and re.search(r"\b(?:thumbnail|thumb|finger)\b",text,re.I)
        if analogy_only and not pressure_analogy:return False
        # Physical spatial relationships get a single coherent visual.
        mountain=re.search(r"\b(?:mountain|Mount [A-Z][a-z]+|peak|summit)\b",text)
        if mountain and depth:
            x,y,w,h=9,10,82,76
            self.vector("Water column",x,y,w,h,[
                ("M 2 16 Q 31 8 56 14 T 98 15 Q 99 46 91 73 Q 77 94 52 96 Q 25 96 10 78 Q 1 56 2 16 Z","#173B53","none",0,.38),
                ("M 2 15 Q 12 12 25 15 T 50 15 T 75 15 T 98 15","none","#8DBDCC",1.2,.85),
                ("M 11 63 Q 30 58 48 63 T 89 61 Q 79 92 52 96 Q 24 94 11 63 Z","#102D43","none",0,.52)])
            e=self.vector("Submerged mountain silhouette",x,y,w,h,[
                ("M 3 100 L 13 84 26 78 39 53 48 34 55 44 65 65 80 80 91 90 97 100 Z","#708D9B","none",0,1),
                ("M 39 53 L 48 34 55 44 61 56 54 54 49 58 45 50 Z",WHITE,"none",0,.9),
                ("M 49 57 L 65 65 80 80 91 90 97 100 H 48 Z","#435D6C","none",0,1)])
            self.enter(e,mountain.group(0),dy=-5,scale=.94)
            label=short_label(self.s,[mountain.group(0)])
            if label:self.text("Geographic subject",label,11,76,42,7,42,True,self.fg,True,label,maxlines=1)
            return True
        colour=re.search(r"\b(?:red|green|blue)\b",text,re.I)
        # A single cue can specify different colours for distinct actions.
        # Bind colour to the same bounded clause as the depicted entity,
        # never the first colour mentioned elsewhere in the cue.
        blood=re.search(r"\b(?:blood|bleed)\b",text,re.I);colour_clause=None
        if blood and self.s.get("_explainerTiming"):
            a=max(text.rfind(c,0,blood.start()) for c in ".,;!?")+1
            ends=[i for c in ".,;!?" if (i:=text.find(c,blood.end()))>=0]
            b=min(ends) if ends else len(text)
            matches=list(re.finditer(r"\b(?:red|green|blue)\b",text[a:b],re.I))
            if matches:
                closest=min(matches,key=lambda m:abs(a+m.start()-blood.start()))
                colour=re.search(r"\b(?:red|green|blue)\b",text[a+closest.start():a+closest.end()],re.I)
                colour_clause=text[a:b].strip()
        if colour and (re.search(r"\b(?:blood|bleed)\b",text,re.I) or (depth and re.search(r"\blight\b",text,re.I))):
            x,y,w,h=18,12,64,70
            c={"red":"#EE6B5B","green":"#8BCB83","blue":"#668BDA"}[colour.group(0).lower()]
            if re.search(r"\b(?:blood|bleed)\b",text,re.I):
                e=self.vector("Conceptual colour droplet",x,y,w,h,[
                    ("M 50 7 C 43 20 23 39 23 60 C 23 76 35 90 50 90 C 65 90 77 76 77 60 C 77 39 57 20 50 7 Z",c,"none",0,1),
                    ("M 38 43 Q 29 58 35 70","none",WHITE,3,.45)])
                self.enter(e,colour_clause or colour.group(0),dy=0,scale=.91)
            else:
                # A persistent water-column visual, three distinct light
                # paths and the spoken colour selectively attenuates.
                self.vector("Water surface and light field",x,y,w,h,[
                    ("M 7 18 Q 29 12 50 18 T 93 18 Q 98 49 84 75 Q 73 91 50 94 Q 25 91 14 72 Q 4 49 7 18 Z","#143449","none",0,.4),
                    ("M 7 18 Q 20 16 32 18 T 58 18 T 93 18","none","#79B9D1",1.6,1)])
                palette=[("red","#EE6B5B",22,34,52),("green","#72B4B2",43,57,89),("blue","#72A6DD",65,84,91)]
                loss=ABSENCE.search(text)
                for name,paint,left,right,depth_y in palette:
                    beam=self.vector("Light path · "+name,x,y,w,h,[(f"M {left} 18 L {(left+right)/2} {depth_y} {right} 18 Z",paint,"none",0,.82 if name==colour.group(0).lower() else .63)])
                    if loss and name==colour.group(0).lower():
                        meta,a,b=self.onset(loss.group(0));beam.update(meta)
                        beam["motionTracks"]={"opacity":self.track([(0,1,"hold"),(a,1,"smooth"),(b,.13,"hold"),(self.d,.13,"hold")])}
                    else:self.enter(beam,colour.group(0),dy=0,scale=1)
            return True
        if re.search(r"\b(?:diver|dive|diving|scuba|tank)\b",text,re.I) and depth:
            x,y,w,h=14,12,72,75
            diver=self.vector("Conceptual diver silhouette",x,y,w,h,[
              ("M 23 41 Q 28 32 38 36 L 58 44 55 61 33 54 Z",self.accent,"none",0,1),
              ("M 28 29 A 9 9 0 1 1 28 47 A 9 9 0 1 1 28 29 Z",self.fg,"none",0,1),
              ("M 19 34 H 34 V 39 H 19 Z","#163A4B","none",0,1),
              ("M 39 36 L 61 43 59 50 37 43 Z","#7C9CA8","none",0,1),
              ("M 53 51 L 74 64 89 65 86 72 69 71 48 59 Z",self.fg,"none",0,1),
              ("M 54 48 L 79 50 88 44 93 51 81 58 58 57 Z",self.mute,"none",0,1),
              ("M 29 46 L 19 57 9 50","none",self.fg,3.4,1),
              ("M 20 32 Q 14 21 10 13 M 10 9 A 2 2 0 1 1 10 5 A 2 2 0 1 1 10 9","none","#8CC4D0",1.3,1),("M 39 39 L 56 45 M 39 44 L 55 50","none","#D8E9ED",.85,.9),("M 29 38 H 34 M 55 55 L 68 63 M 62 50 L 75 52","none","#AECBD1",1.2,.8)])
            cue=re.search(r"\b(?:diver|dive|diving|scuba|tank)\b",text,re.I).group(0)
            self.enter(diver,cue,dx=3,dy=0,scale=.96)
            return True
        if pressure_analogy:
            # Narration's stated analogy made concrete: recognizable car
            # above an enlarged thumbnail, not an invented load reading.
            x,y,w,h=22,10,56,74
            parts=[
              ("Car silhouette",[("M 13 30 L 21 16 Q 25 12 37 12 H 63 Q 72 12 77 18 L 86 30 H 92 V 44 H 8 V 30 Z",self.accent,"none",0,1),("M 28 18 H 45 V 29 H 21 Z M 51 18 H 69 L 77 29 H 51 Z",self.panel_color,"none",0,1),("M 23 38 A 8 8 0 1 1 23 54 A 8 8 0 1 1 23 38 Z M 77 38 A 8 8 0 1 1 77 54 A 8 8 0 1 1 77 38 Z",self.fg,"none",0,1)]),
              ("Force arrow",[("M 47 50 H 53 V 65 H 61 L 50 77 39 65 H 47 Z",ORANGE,"none",0,1)]),
              ("Thumbnail schematic",[("M 30 100 V 83 Q 30 71 42 71 H 58 Q 70 71 70 83 V 100 Z",self.mute,"none",0,1),("M 41 75 H 59 Q 63 75 63 81 V 90 H 37 V 81 Q 37 75 41 75 Z",self.fg,"none",0,1)])]
            for label,paths in parts:
                e=self.vector(label,x,y,w,h,paths);self.enter(e,"car" if label=="Car silhouette" else pressure.group(0),dy=0,scale=.96)
            return True
        if pressure:
            # Qualitative compression: arrows press on a deformable vessel.
            # No fake pressure value; no military vehicle depiction.
            label=short_label(self.s,[pressure.group(0)])
            if label:self.text("Physical concept",label,6,8,88,9,57,False,anchor=label,maxlines=1)
            parts=[
              ("Intact container","M 9 24 Q 9 19 14 19 H 30 Q 35 19 35 24 V 76 Q 35 81 30 81 H 14 Q 9 81 9 76 Z",self.mute),
              ("Intact container rim","M 10 24 Q 22 30 34 24 M 10 76 Q 22 70 34 76","none"),
              ("Compression direction","M 39 47 H 56 V 41 L 66 50 56 59 V 53 H 39 Z",ORANGE),
              ("Compressed container","M 70 24 Q 67 19 78 20 L 87 24 82 39 90 47 83 58 88 76 Q 88 81 77 80 L 69 75 74 61 67 50 74 41 Z",self.mute),
              ("Fold highlights","M 70 24 L 83 37 74 41 M 67 50 L 83 58 74 61 M 69 75 L 85 74","none"),
              ("Pressure from above","M 76 4 H 82 V 12 H 88 L 79 20 70 12 H 76 Z",ORANGE),
              ("Pressure from below","M 76 96 H 82 V 88 H 88 L 79 80 70 88 H 76 Z",ORANGE)]
            for label,d,paint in parts:
                e=self.vector(label,12,18,76,64,[(d,paint,self.fg if paint=="none" else "none",1.6 if paint=="none" else 0,1)])
                self.enter(e,pressure.group(0),dy=0,scale=.96)
            return True
        if map_compare:
            names=[m.group(0) for m in re.finditer(r"\b(?:Mars|Earth|ocean|sea|Moon)\b",text,re.I)]
            if len(names)>=2:
                # Comparison of map availability, not numeric invented coverage.
                for j,n in enumerate(names[:2]):
                    x=(7+46*j) if self.wide else 12
                    y=9 if self.wide else 12+37*j
                    w=40 if self.wide else 76;h=66 if self.wide else 31
                    planet=bool(re.search(r"\b(?:Mars|Earth|Moon)\b",n,re.I))
                    base="#9A624B" if planet and n.casefold()=="mars" else "#274960"
                    path=[("M 50 6 A 44 44 0 1 1 50 94 A 44 44 0 1 1 50 6 Z",base,self.mute,1.3,1)]
                    if planet:
                        path.extend([
                            ("M 13 35 Q 30 12 53 18 L 66 26 63 37 81 44 76 61 62 71 45 63 36 74 25 64 Z","#C89974","none",0,.8),
                            ("M 48 8 Q 72 10 80 30 L 63 22 45 32 30 28 Z","#EAC4A0","none",0,.52),
                            ("M 33 39 A 9 6 0 1 1 51 39 A 9 6 0 1 1 33 39 M 56 59 A 10 7 0 1 1 76 59 A 10 7 0 1 1 56 59","none","#664C43",1.4,.8)])
                    else:
                        path.extend([
                            ("M 12 34 Q 25 23 40 30 L 47 41 58 45 54 61 69 75 59 89 33 79 18 62 Z","#456E7D","none",0,.9),
                            ("M 12 38 Q 29 42 38 34 T 65 39 T 86 39 M 17 63 Q 35 70 50 61 T 82 64","none","#6FA5B5",1.4,.67)])
                    # Qualitative map detail, never a percentage or invented exact map.
                    for k in (24,36,50,64,76) if j==0 else (38,65):
                        path.append((f"M 15 {k} Q 33 {k+5} 50 {k} T 85 {k}","none",self.accent if j==0 else self.mute,1,.52 if j==0 else .28))
                    e=self.vector("Conceptual map · "+n,x,y,w,h,path);self.enter(e,n,dy=0)
                    self.text("Map subject",n,x,y+h+1,w,7,44,True,self.fg,True,n,maxlines=1)
                return True
        if depth or self.s.get("depthContext") and re.search(r"\b(?:keep going|sink|sinking|bottom|abyss|how deep|touch)\b",text,re.I):
            self.depth_world(11,11,78,71)
            return True
        return False
    def concept_lane(self,text,x,y,w,h):
        start=len(self.layers)
        if not self.concept_world(text):return False
        self.layers[start:]=[e for e in self.layers[start:] if e["type"] not in ("heading","body")]
        authored=self.layers[start:]
        if not authored:return False
        if self.layout=="hero" and len(authored)==1 and authored[0].get("vectorForge"):
            doc=authored[0]["vectorForge"]
            raw_paths=[(p["d"],p["fill"],p["stroke"],p["strokeWidth"],p["opacity"]) for p in doc["paths"]]
            doc["viewBox"]=list(artwork_view(raw_paths,doc["viewBox"]))
        # Related native drawings authored on the same coordinate plane
        # can be placed directly into the chosen stage region. The SVG
        # renderer fits the unchanged viewBox uniformly to that region:
        # no stretching a portrait object into a landscape shape.
        first=authored[0]
        same_plane=(self.layout in ("hero","visual_left") and all(e.get("vectorForge") and all(abs(e[k]-first[k])<.00001 for k in ("x","y","width","height")) for e in authored))
        if same_plane:
            bx,by=first["x"],first["y"]
            xx=[0.]+[k["value"]-bx for e in authored for k in e.get("motionTracks",{}).get("x",[])]
            yy=[0.]+[k["value"]-by for e in authored for k in e.get("motionTracks",{}).get("y",[])]
            px,py=-min(xx),-min(yy);qr,qb=max(xx),max(yy)
            if w-px-qr>1 and h-py-qb>1:
                for e in authored:
                    e["x"],e["y"],e["width"],e["height"]=r(x+px),r(y+py),r(w-px-qr),r(h-py-qb)
                    for k in e.get("motionTracks",{}).get("x",[]):k["value"]=r(x+px+k["value"]-bx)
                    for k in e.get("motionTracks",{}).get("y",[]):k["value"]=r(y+py+k["value"]-by)
                return True
        def limits(e,key):
            return [e[key]]+[k["value"] for k in e.get("motionTracks",{}).get(key,[])]
        left=min(min(limits(e,"x")) for e in authored)
        right=max(max(limits(e,"x"))+e["width"] for e in authored)
        top=min(min(limits(e,"y")) for e in authored)
        bottom=max(max(limits(e,"y"))+e["height"] for e in authored)
        factor=min(w/max(.01,right-left),h/max(.01,bottom-top))
        ox=x+(w-(right-left)*factor)/2-left*factor
        oy=y+(h-(bottom-top)*factor)/2-top*factor
        # Preserve the same relative geometry, motion timing and curves.
        # No second opaque panel or disconnected tiny icon.
        for e in authored:
            e["x"]=r(ox+e["x"]*factor);e["y"]=r(oy+e["y"]*factor)
            e["width"]=r(e["width"]*factor);e["height"]=r(e["height"]*factor)
            for k in e.get("motionTracks",{}).get("x",[]):k["value"]=r(ox+k["value"]*factor)
            for k in e.get("motionTracks",{}).get("y",[]):k["value"]=r(oy+k["value"]*factor)
        return True
    def compose_explainer_context(self,requests):
        if not self.s.get("_explainerTiming"):return False
        text=self.s["caption"];prior_context=getattr(self,"previous_context",[])
        if len(requests)==1 and prior_context and getattr(self,"continuity_art",{}) and re.search(r"\b(?:remains?|stays?|continues?|still|stationary|does not move|doesn't move)\b",text,re.I) and not re.search(r"\b(?:to|towards?|into|away from|different|another)\b",text,re.I):
            # Same definite actor and explicitly continuing situation:
            # retain the prior environment as an editable back plane.
            # Do not invent a new reserved slot anchored to an unspoken noun.
            self.layout="scenery_relationship"
            for old in prior_context:
                label,view,paths=inherited_art(old)
                last=lambda key:old.get("motionTracks",{}).get(key,[{"value":old[key]}])[-1]["value"]
                e=self.vector("Context scenery · "+old["reservedMedia"]["subject"],last("x"),last("y"),old["width"],old["height"],paths,view=view)
                self.context_memory.append(old)
            self.slot(requests[0],6,12,88,62)
            return True
        if len(requests)!=2 or NEGATED.search(text) or re.search(r"\b(?:then|afterwards?|first|finally|before)\b",text,re.I):return False
        # The source graph identifies environment vs actor; literal
        # relation words determine composition. No arbitrary illustration.
        contexts=[]
        for req in requests:
            if any(c.get("role") in ("context","destination") and timing_tokens(c.get("text",""))==timing_tokens(req["sourceText"]) for c in self.s.get("claims",[])):
                contexts.append(req)
        if len(contexts)!=1:return False
        context=contexts[0];actor=next(q for q in requests if q is not context)
        if not any(f=="river" and re.search(rx,context["subject"],re.I) for f,rx in FACTUAL_FAMILIES):return False
        if not factual_art(actor,text):return False
        link=re.search(re.escape(actor["sourceText"])+r"(.{0,70}?)"+re.escape(context["sourceText"]),text,re.I)
        relation=link.group(1) if link else ""
        if not re.search(r"\b(?:beside|near|next to|over|above|along|across|by|left of|right of)\b",relation,re.I):return False
        self.layout="scenery_relationship"
        self.spatial_anchors={q["sourceText"].casefold() for q in requests}
        # Integrated editable landscape: water and gently curved banks
        # occupy the shared lower stage, not a second boxed illustration.
        # Landscape geometry follows the actual canvas aspect ratio.
        x,y,w,h=0,42 if self.wide else 48,100,40 if self.wide else 34
        field_h=100-y
        aspect=w*self.w/(field_h*self.h);X=lambda v:r(v*aspect)
        paths=[
          (f"M 0 21 Q {X(20)} 10 {X(42)} 25 T {X(100)} 18 V 100 H 0 Z","#567967","none",0,.9),
          (f"M 0 58 C {X(20)} 39 {X(36)} 68 {X(58)} 49 S {X(85)} 35 {X(100)} 46 V 91 Q {X(74)} 85 {X(48)} 95 T 0 94 Z","#547F95","none",0,1),
          (f"M 0 58 C {X(20)} 39 {X(36)} 68 {X(58)} 49 S {X(85)} 35 {X(100)} 46","#A5C2B6","none",0,0), # visible stroke below
          (f"M 0 65 Q {X(22)} 48 {X(42)} 66 T {X(78)} 60 T {X(100)} 55","none","#A5BEC0",.65,.8),
          (f"M {X(7)} 80 Q {X(24)} 73 {X(40)} 80 T {X(75)} 74 T {X(97)} 68","none","#8DAFB7",.8,.66),
          (f"M 0 92 Q {X(20)} 82 {X(38)} 91 T {X(80)} 88 T {X(100)} 84 V 100 H 0 Z","#385C4D","none",0,1)]
        paths=[p for p in paths if p[-1]>0]
        def extend_river(d,filled):
            commands=[]
            for m in re.finditer(r"([MLHVCSQTZ])([^MLHVCSQTZ]*)",d):
                op=m.group(1);values=re.findall(r"[-+]?\d+(?:\.\d+)?",m.group(2))
                coords=[r(float(v)) if op=="H" or op not in ("V","Z") and i%2==0 else (100 if filled and float(v)==100 else r(float(v)*h/field_h)) for i,v in enumerate(values)]
                commands.append(op+(" "+" ".join(map(str,coords)) if coords else ""))
            return " ".join(commands)
        paths=[(extend_river(d,f!="none"),f,c,t,o) for d,f,c,t,o in paths]
        prior=getattr(self,"continuity_art",{}).get(context["sourceText"].casefold())
        if prior:
            _,v,paths=inherited_art(prior)
        else:v=(0,0,r(100*aspect),100)
        e=self.vector("Context scenery · "+context["subject"],x,y,w,field_h,paths,view=v,reservedMedia={k:v for k,v in context.items() if not k.startswith("_editorial")})
        self.enter(e,context["sourceText"],dy=0,scale=1)
        self.context_memory.append(e)
        if re.search(r"\b(?:over|above)\b",relation,re.I):
            self.slot(actor,24 if self.wide else 16,7,48 if self.wide else 68,32)
        else:
            ax=58 if self.wide and re.search(r"\bright of\b",relation,re.I) else 8 if self.wide else 18
            self.slot(actor,ax,10,37 if self.wide else 56,51 if self.wide else 45)
        return True
    def compose_source_relation(self,requests,after_measure=False):
        """Qualitative source-owned relationships, rather than decorative
        stock icons or an invented numerical chart. Only unambiguous
        linguistic relations are admitted; no open-world semantic claim.
        """
        if not self.s.get("_explainerTiming") or any(not q.get("_editorialFamily") for q in requests):return False
        text=self.s["caption"];original=text
        if EXPLICIT.search(text) or re.search(r"[?？]",text):return False
        if after_measure:
            quantities=qtys(text)
            if len(quantities)!=1:return False
            # A separate, explicitly punctuated proposition *after* a
            # narrated measurement may have its own qualitative diagram.
            boundary=re.search(r"[,.;]\s*",text[quantities[0]["end"]:])
            if not boundary:return False
            text=text[quantities[0]["end"]+boundary.end():]
            if not text or qtys(text):return False
        elif qtys(text):return False
        # Admit exact, concise nominal terms. Do not lop arbitrary words
        # off a long proposition and pretend they are its subject.
        def nominal(raw):
            raw=clean(raw)
            raw=re.sub(r"^(?:this is why|the (?:real )?(?:difficulty|problem|point) is that|therefore)\s+","",raw,flags=re.I)
            raw=re.split(r"\s+(?:made|that|which|when|because|while|if|after|before)\b",raw,maxsplit=1,flags=re.I)[0]
            # A source noun followed by an embedded relative clause
            # without 'that' still owns the concept (choices a family can...).
            raw=re.split(r"\s+(?:a|an|the|his|her|their)\s+[^,.;!? ]+\s+(?:can|could|will|would|is|are|has|have)\b",raw,maxsplit=1,flags=re.I)[0]
            raw=re.sub(r"\s+(?:very (?:quickly|slowly)|over time|every (?:day|month|year))$","",raw,flags=re.I)
            raw=clean(raw)
            if not 1<=len(tokens(raw))<=7 or len(raw)>60 or raw.casefold() in DROP_WORDS or raw.casefold() in {"even","also","still","again","always","usually","often","sometimes","therefore","however","then","thus","only","just"} or re.search(r"\b(?:is|are|was|were|has|have|can|could|will|stays?|becomes?)\b",raw,re.I):return ""
            return raw if raw.casefold() in original.casefold() else ""
        left=right=link="";kind="forward"
        # Reciprocal comparison without claims about magnitude/trend.
        m=re.search(r"(?:^|\bthat\s+)([^,.;!?]{2,40}?)\s+and\s+([^,.;!?]{2,40}?)\s+(do(?:es)? not(?: always)? change together|do(?:es)? not(?: always)? move together|vary independently|change independently)\b",text,re.I)
        if m:left,right,link=nominal(m.group(1)),nominal(m.group(2)),m.group(3);kind="parallel"
        if not left or not right:
            m=re.search(r"(?:^|[,;.]\s*)([^,.;!?]+?)\s+(?:is|are|was|were)\s+(?:often |usually |sometimes )?(?:the |a )?(result of|consequence of|effect of)\s+([^,.;!?]+)",text,re.I)
            if m:left,right,link=nominal(m.group(1)),nominal(m.group(3)),m.group(2);kind="reverse"
        if not left or not right:
            # Two explicitly described states of a continuing subject with
            # a contrast marker. Preserve the stated condition rather than
            # drawing an unlabelled generic arrow or inventing causality.
            m=re.search(r"\b(?:is|are|can be|could be|becomes?|become)\s+([^,.;!?]+?)\s+(but(?: without [^,.;!?]{2,35}?)?|however|yet)\s+(?:it|this|that|they|the [^ ]+)\s+(?:can |could |may |might )?(?:also )?(?:be|is|are|becomes?|become)\s+([^,.;!?]+)",text,re.I)
            if m:left,right,link=nominal(m.group(1)),nominal(m.group(3)),m.group(2);kind="contrast"
        if not left or not right:
            # An explicit relation verb (including modality) binds its
            # source and target. Reject negative/uncertain subject scope;
            # source words and qualifier are kept in the motion graph.
            verbs=r"(?:can |may |might |could )?(?:reduces?|increases?|decreases?|provides?|supports?|reflects?|causes?|produces?|creates?|enables?|prevents?|affects?|leads? to|results? in|depends? on|flows? into|moves? into)"
            for m in re.finditer(r"\b"+verbs+r"\b",text,re.I):
                pre=text[:m.start()];post=text[m.end():];a=re.split(r"[,.;!?]",pre)[-1];b=re.split(r"[,.;!?]",post)[0]
                # A single explicit nominal antecedent can own a following
                # 'it' clause; never guess among multiple subjects.
                if clean(a).casefold()=='it':
                    antecedent=re.search(r"(?:^|[.;]\s*)([^,.;!?]+?)\s+(?:is|are|was|were)\b[^,.;!?]*,\s*it\s*$",pre,re.I)
                    a=antecedent.group(1) if antecedent else ""
                if NEGATED.search(a):continue
                la,lb=nominal(a),nominal(b)
                if not la:
                    # If a recognized concept sits immediately before
                    # the verb, use that exact source term, not a distant
                    # keyword or the rest of a broken caption fragment.
                    matches=[h for _,rx in EDITORIAL_CONCEPTS for h in re.finditer(rx,a,re.I) if not a[h.end():].strip()]
                    if matches:la=nominal(max(matches,key=lambda h:len(h.group(0))).group(0))
                if la and lb and la.casefold()!=lb.casefold():left,right,link=la,lb,m.group(0);kind="reverse" if re.search(r"depends? on",link,re.I) else "forward";break
        # Stated allocation/trade-off: no percentage or imaginary
        # amounts are implied. Both terms come from actual narration.
        allocation=None
        m=re.search(r"(?:^|[,.;]\s*)([^,.;!?]{2,40}?)\s+(?:has|have)\s+(less|more)\s+([^,.;!?]{2,35}?)\s+for\s+([^,.;!?]+)",text,re.I)
        if m:
            a,b=nominal(m.group(2)+' '+m.group(3)),nominal(m.group(4))
            if a and b:allocation=(a,b,"for","allocation")
        def valid(v):return all(v[:3]) and v[0].casefold()!=v[1].casefold() and all(k.casefold() in original.casefold() for k in v[:3])
        primary=(left,right,link,kind)
        relations=[primary] if valid(primary) else []
        if allocation and valid(allocation) and allocation not in relations:relations.append(allocation)
        if not relations:return False
        relations.sort(key=lambda v:min(original.casefold().find(v[0].casefold()),original.casefold().find(v[1].casefold())))
        original_layout=self.layout
        existing=[e for e in self.layers if not e["label"].startswith(("Background","Editorial palette","Quiet continuity"))] if after_measure else []
        self.layout="source_relation"
        first_layers=existing
        for index,(left,right,link,kind) in enumerate(relations):
            begin=len(self.layers)
            self.draw_source_relation(left,right,link,kind,establish=index==0 and not after_measure)
            if index==0 and not first_layers:first_layers=self.layers[begin:]
            else:
                # Only one semantic diagram owns the stage at a time.
                # Hold the earlier stated relation until the later subject
                # begins, then ease it out during the new source reveal.
                _,onset,land=self.onset(left)
                start=max(.12,onset);end=min(self.d,max(start+.18,land))
                if end>start:
                    for e in first_layers:
                        tracks=e.setdefault("motionTracks",{});opacity=tracks.get("opacity",[])
                        prefix=[k for k in opacity if k["at"]<start/self.d]
                        if e["label"] in ("Concept node 1","Concept term 1"):
                            # Visibly establish the first actual relation;
                            # do not let the later relation steal frame 0.
                            e.pop("typeMotion",None);prefix=self.track([(0,.94,"smooth"),(min(.22,start),1,"hold")])
                            tracks.pop("y",None);tracks.pop("scale",None)
                        tracks["opacity"]=prefix+self.track([(start,1,"smooth"),(end,0,"hold"),(self.d,0,"hold")])
                first_layers=self.layers[begin:]
        if after_measure:self.layout=original_layout
        return True
    def draw_source_relation(self,left,right,link,kind,establish=False):
        if getattr(self,"scene_director_module",None) is not None:
            if getattr(self,"director_record",None) is not None:
                self.director_record["type"]="concept";self.director_record["rendered"]=True;self.director_record["reason"]="Source-owned explicit qualitative relationship";self.director_record.setdefault("concepts",[]).append({"from":left,"to":right,"relation":link,"topology":kind})
            return self.scene_director_module.draw_concept(self,left,right,link,kind,establish,timing)
        if self.wide:
            boxes=[(5,25,34,39),(61,25,34,39)];arrow=(40,39,20,10);verb=(36,52,28,10);parallel=(40,30,20,29)
        else:
            boxes=[(10,12,80,19),(10,61,80,19)];arrow=(44,34,12,14);verb=(8,49,84,9);parallel=(36,34,28,15)
        for j,(name,(x,y,w,h)) in enumerate(zip((left,right),boxes)):
            # Same structured composition, different exact source terms.
            # Rounded, transparent labels are editable rather than panels
            # of duplicated caption text; no quantitative encoding.
            c=self.accent if j==0 else self.mute
            # Match SVG viewBox to the true canvas rectangle so the
            # background follows the text's horizontal/portrait layout;
            # no square letterboxing, extra outlines or floating label.
            vw=100*w*self.w/(h*self.h);X=lambda v:r(v*vw/100)
            radius=min(8,vw*.06);right=r(vw-2);inner=r(vw-radius-2)
            path=f'M {radius+2} 2 H {inner} Q {right} 2 {right} {radius+2} V {98-radius} Q {right} 98 {inner} 98 H {radius+2} Q 2 98 2 {98-radius} V {radius+2} Q 2 2 {radius+2} 2 Z'
            node=self.vector('Concept node '+str(j+1),x,y,w,h,[(path,c,'none',0,.18),(f'M {X(12)} 86 H {X(88)}','none',c,1.7,.75)],view=(0,0,r(vw),100))
            self.enter(node,name,dy=1.2,scale=.98)
            label=self.text('Concept term '+str(j+1),name,x+4,y+3,w-8,h-7,72,False,anchor=name,maxlines=2)
            if label:label['textAlign']='center'
            if establish and j==0:
                # Establish the actual leading term, not an empty tile.
                # The relationship action and target remain source-timed.
                for first in (node,label):
                    if not first:continue
                    first.pop('typeMotion',None)
                    first['motionTracks']={'opacity':self.track([(0,.92,'smooth'),(min(.22,self.d),1,'hold'),(self.d,1,'hold')])}
        if kind=='contrast':
            e=self.vector('Stated qualitative contrast',*parallel,[('M 10 24 H 42 Q 50 24 50 40 V 60 Q 50 76 58 76 H 90','none',self.accent,3,1),('M 10 76 H 42 Q 50 76 50 60 V 40 Q 50 24 58 24 H 90','none',self.mute,3,.8)])
        elif kind=='parallel':
            # Two independent paths, no trend direction, value or invented
            # mathematical comparison. The exact negative relation is the label.
            d1='M 10 22 H 90';d2='M 10 78 H 90'
            e=self.vector('Independent qualitative tracks',*parallel,[(d1,'none',self.accent,3,1),(d2,'none',self.mute,3,1),('M 33 45 L 43 55 M 57 45 L 67 55','none',self.fg,1.8,.6)])
        else:
            if self.wide:path='M 4 44 H 69 V 25 L 97 50 69 75 V 56 H 4 Z' if kind!='reverse' else 'M 96 44 H 31 V 25 L 3 50 31 75 V 56 H 96 Z'
            else:path='M 44 4 H 56 V 69 H 75 L 50 97 25 69 H 44 Z' if kind!='reverse' else 'M 44 96 H 56 V 31 H 75 L 50 3 25 31 H 44 Z'
            e=self.vector('Source relation connector',*arrow,[(path,self.accent,'none',0,.9)])
        self.enter(e,link,dy=0,scale=.94)
        label=self.text('Narrated relationship',link,*verb,45,True,self.fg,True,anchor=link,maxlines=2)
        if label:label['textAlign']='center'
        return True
    def editorial(self,requests,relation,previous,state=None):
        s=self.s["caption"]
        if self.compose_explainer_context(requests):return
        if self.compose_source_relation(requests):return
        if requests and re.search(r"\b(?:maps?|pressure|weight|pushes|crush)\b",s,re.I) and self.concept_world(s):return
        if getattr(self,"explainer_full_background",False) and any(q.get("_editorialBackdrop") for q in requests):
            # A source-declared distant element belongs on the horizon,
            # with restrained colour/scale and no redundant noun headline.
            backdrop=next(q for q in requests if q.get("_editorialBackdrop"))
            art=factual_art(backdrop,s)
            if art:
                self.layout="scenery"
                label,view,paths=art
                # Source-declared mountainous scenery is a *panoramic*
                # low horizon, not an isolated mountain icon. Landscape
                # silhouettes are designed against stage proportions.
                if label=="Mountain landform":
                    view=(0,0,320,64)
                    paths=[
                        ("M 0 47 L 35 29 67 41 105 11 150 44 195 23 237 38 270 12 320 43 V 64 H 0 Z","#45665F","none",0,.85),
                        ("M 0 54 L 40 42 85 51 119 29 169 56 221 35 263 51 301 36 320 47 V 64 H 0 Z","#709383","none",0,.74),
                        ("M 0 60 Q 48 48 99 59 T 217 55 T 320 57 V 64 H 0 Z","#3C6455","none",0,.9)]
                # Place beyond the foreground on a broad low horizon,
                # never enlarge into a hero simply because it is alone.
                e=self.vector("Distant scenery · "+backdrop["subject"],4,43 if self.wide else 35,92,30 if self.wide else 22,
                    [(d,f,c,w,o*.72) for d,f,c,w,o in paths],view=view,
                    reservedMedia={k:v for k,v in backdrop.items() if not k.startswith("_editorial")})
                self.enter(e,backdrop["sourceText"],dy=0,scale=1)
                remaining=[q for q in requests if q is not backdrop]
                # The distant scenery is an editable independent layer;
                # preserve an unobstructed region for foreground objects.
                for j,q in enumerate(remaining[:2]):
                    self.slot(q,5+j*47,5,43 if len(remaining)>1 else 90,34 if self.wide else 26)
                return
        if requests:
            # Use useful subject names only; full screen reserved evidence
            # remains editable and has an independent label lane.
            title=short_label(self.s,[r["subject"] for r in requests])
            self.layout="evidence"
            # Fit independent illustration regions to their actual native
            # silhouettes. Preserve both objects and source order; an
            # articulated moving subject can receive additional space.
            ratios=[];arts=[factual_art(req,s) for req in requests]
            if len(requests)==1 and not arts[0]:
                if self.s.get("_explainerTiming"):
                    self.editorial_focus()
                else:self.text("Unresolved source illustration · "+requests[0]["subject"],requests[0]["subject"],6,35,88,16,63,False,anchor=requests[0]["sourceText"],maxlines=2)
                return
            for art in arts:
                if art:
                    _,vb,paths=art;bounds=artwork_view(paths,vb,min_fraction=.12);ratios.append(clamp(bounds[2]/bounds[3],.55,2.8))
                else:ratios.append(.85)
            # Do not attach a noun to an already recognizable illustration.
            # The label lane exists only when the label contributes meaning.
            removed_identity=False
            if title:
                owner=next((j for j,req in enumerate(requests) if title.casefold() in req["subject"].casefold()),None)
                if owner is not None and (requests[owner].get("_editorialFamily") or self.identity_label_redundant(requests[owner],title,arts[owner],requests)):title="";removed_identity=True
            compact_one=self.wide and len(requests)==1 and ratios[0]<1.25 and title and not re.search(r"\b(?:close-up|closeup|full-screen|entire|main subject)\b",s,re.I)
            if compact_one:
                # A compact upright object can sit beside a concise label,
                # rather than occupying the whole frame by default.
                self.text("Evidence subject",title,57,28,37,15,63,False,anchor=title,maxlines=2)
                self.slot(requests[0],6,8,46,72)
                return
            if title:self.text("Evidence subject",title,6,8,88,11,63,False,anchor=title,maxlines=1)
            n=len(requests)
            reclaim=removed_identity and all(art for art in arts)
            top_y=8 if reclaim else 23
            # Explicit source-owned placement overrides default lanes.
            # No implied contact/containment; stay inside disjoint regions.
            if n==2:
                between=re.search(re.escape(requests[0]["sourceText"])+r"(.{0,45}?)"+re.escape(requests[1]["sourceText"]),s,re.I)
                reltext=between.group(1) if between else ""
                vertical=re.search(r"\b(above|below|under|over|atop|on top of|on)\b",reltext,re.I)
                horizontal=re.search(r"\b(left of|right of|beside|next to)\b",reltext,re.I)
                if self.s.get("_explainerTiming") and (vertical or horizontal) and not re.search(r"\b(?:then|afterwards?|first|finally|before)\b",s,re.I):
                    self.spatial_anchors={q["sourceText"].casefold() for q in requests}
                if vertical:
                    ordered=list(reversed(requests)) if vertical.group(1).lower() in ("below","under") else requests
                    support=vertical.group(1).lower() in ("atop","on top of","on") and bool(re.search(r"\b(?:rests?|sits?|lies?|stands?)\b",reltext,re.I)) and bool(re.search(r"\b(?:table|desk|box|bench|platform|shelf)\b",ordered[1]["subject"],re.I))
                    if support and all(arts):
                        # Fit the actual painted silhouette rather than
                        # full loose panel rectangles. Stationary
                        # objects share a visual support axis, with
                        # no overlap or fabricated hidden contact.
                        heights=[]
                        for art in arts:
                            _,vb,paths=art;bounds=support_artwork_view(paths,vb) if self.s.get("_explainerTiming") else artwork_view(paths,vb,min_fraction=.12,pad_min=.2)
                            heights.append(min((80-top_y)/2,64*self.w/self.h/(bounds[2]/bounds[3])))
                        gap=.035 if self.s.get("_explainerTiming") else .2
                        y=top_y+(80-top_y-sum(heights)-gap)/2
                        self.support_anchors={req["sourceText"].casefold() for req in ordered}
                        for j,req in enumerate(ordered):
                            self.slot(req,18,y,64,heights[j]);y+=heights[j]+gap
                    else:
                        height=(80-top_y-3)/2
                        for j,req in enumerate(ordered):self.slot(req,18,top_y+j*(height+2.5),64,height)
                    return
                if horizontal and (not self.wide or horizontal.group(1).lower() in ("left of","right of")):
                    ordered=list(reversed(requests)) if horizontal.group(1).lower()=="right of" else requests
                    for j,req in enumerate(ordered):self.slot(req,6+j*45.25,top_y,42.75,80-top_y)
                    return
            if self.wide:
                available=88-2.5*(n-1)
                weights=[ratio*(1.12 if j==0 and PHYSICAL.search(s) else 1) for j,ratio in enumerate(ratios)]
                if n==2:
                    first=clamp(available*weights[0]/sum(weights),28,available-28)
                    widths=[first,available-first]
                else:widths=[available/n]*n
                left=6
                for j,req in enumerate(requests):
                    self.slot(req,left,top_y,widths[j],80-top_y)
                    left+=widths[j]+2.5
            else:
                available=(71 if reclaim else 56)-2.5*(n-1)
                weights=[1/max(.8,ratio) for ratio in ratios]
                if n==2:
                    first=clamp(available*weights[0]/sum(weights),22,available-22)
                    heights=[first,available-first]
                else:heights=[available/n]*n
                top=top_y
                for j,req in enumerate(requests):
                    self.slot(req,7,top,86,heights[j])
                    top+=heights[j]+2.5
            return
        if re.search(r"\b(?:mountain|Mount [A-Z]|peak|summit|blood|bleed|pressure|crush|maps?)\b",s,re.I) and self.concept_world(s):return
        if state:
            label=short_label(self.s,[state[2],state[1]])
            if label:self.text("Narrated state",label,6,8,88,10,60,False,anchor=label,maxlines=1)
            self.state_visual(state,50,53,65 if self.wide else 76,62 if self.wide else 48,domain="depth" if self.s.get("depthContext") else None)
            return
        if self.concept_world(s):return
        if relation:
            kind,a,word,b=relation
            # A relationship visual joins two distinct semantic objects.
            # Avoid copying full propositions into large title cards.
            left=short_label(self.s,[source_subject({"caption":a,"claims":[]})])
            right=short_label(self.s,[source_subject({"caption":b,"claims":[]})])
            if left and right:
                self.text("First subject",left,6,20,39,12,57,False,anchor=left,maxlines=1)
                self.text("Second subject",right,55,20,39,12,57,False,anchor=right,maxlines=1)
            for d,anchor,paint in [
                ("M 8 42 H 30 V 58 H 8 Z",a,self.mute),
                ("M 34 47 H 62 V 41 L 72 50 62 59 V 53 H 34 Z",word,ORANGE),
                ("M 75 35 H 94 V 65 H 75 Z",b,self.accent)]:
                e=self.vector("Qualitative relationship",8,33,84,49,[(d,paint,"none",0,1)]);self.enter(e,anchor,dy=0)
            return
        if self.s.get("_explainerTiming"):
            self.editorial_focus()
            return
        # No fabricated subject. The single relevant label is optional,
        # never a large caption repeated verbatim. Source itself remains
        # in the caption track. A connective beat may be visually quiet.
        claims=[c.get("text","") for c in self.s.get("claims",[])]
        label=short_label(self.s,claims+[re.sub(r"^(?:a|an|the)\s+","",clean(c),flags=re.I) for c in claims])
        # New explicitly named actors must never inherit unrelated visual
        # assets just because their geometry cannot yet be constructed.
        if not label:
            actor=next((clean(c.get("text")) for c in self.s.get("claims",[]) if c.get("role")=="actor" and re.match(r"^(?:a|an|the)\s+\w",clean(c.get("text")),re.I)),"")
            if actor and len(actor)<=70 and actor.casefold() in s.casefold():label=actor
        if label:self.text("Editorial focus",label,6,39,88,13,58,False,anchor=label,maxlines=1)
        else:
            e=self.line("Quiet continuity",6,82,88,.2,self.mute,.35)
            self.enter(e,s,dy=0,scale=.96)
    def metric_layout(self,q,requests,series,state,detail):
        """Decide the composition from the subject's visual role and actual
        authored illustration, never scene parity or random templates.
        Existing typography, source timing and semantic visuals survive.
        """
        text=self.s["caption"]
        # Open water/terrain is an environment, not a supporting icon.
        if series and series.get("domain")=="depth" and not requests and not state and not detail:
            return "world"
        if requests:
            arts=[factual_art(req,text) for req in requests]
            # A broad subject (transport, landforms, long animals or a
            # scene-wide setting) needs readable horizontal silhouette.
            # Compact or upright objects retain an independent side lane.
            if len(requests)==1 and arts[0]:
                _,view,paths=arts[0];bounds=artwork_view(paths,view,min_fraction=.12)
                broad=bounds[2]/bounds[3]>=1.5 and bounds[2]>=view[2]*.70
                if broad or re.search(r"\b(?:wide|panorama|entire|full view|across|close-up|closeup)\b",text,re.I):return "hero"
        # Physical explanation is foreground; source measurement supports
        # it. A tall light field / diver action gets a full-height lane on
        # the leading side; read the number in a separate trailing lane.
        if not requests and detail and not state:
            if re.search(r"\b(?:mountain|peak|summit|diver|dive|diving|scuba|tank)\b",text,re.I):
                return "hero"
            if series or re.search(r"\b(?:underwater|pressure|crush|maps?|depth)\b",text,re.I):return "visual_left" if self.wide else "hero"
        if not requests and state and series:
            return "visual_left" if self.wide else "hero"
        return "default"
    def metric_pair(self,numeral,unit,literal,x,y,w,h):
        """Keep value and unit together in one measured typography group.
        Both remain editable, share source timing/easing, and retain their
        separate hierarchy. Use the native renderer's min-stage/1080 font
        scale, not a fixed percentage gap or a format-specific template.
        """
        shown=f"{int(numeral):,}" if re.fullmatch(r"\d{4,}",numeral) and numeral.isascii() else numeral
        if not self.wide and self.s.get("_explainerTiming"):
            # Separate full-width vertical lanes on narrow aspect ratios.
            # Font size is capped by native stage physical font scaling;
            # the unit cannot overlap a wide grouped numeral even if
            # browser glyph widths vary.
            ex=min(self.w,self.h)/self.w/1080*100
            ey=min(self.w,self.h)/self.h/1080*100
            nh=h*.66;uh=h*.27;gap=h-nh-uh
            nsize=max(15,int(min(188,nh/(ey*1.32),w/(max(1,len(shown))*.72*ex))))
            usize=max(12,int(min(55,uh/(ey*1.28),w/(max(1,len(unit))*.75*ex))))
            n=self.text("Narrated numeral",shown,x,y,w,nh,nsize,False,self.accent,True,literal,maxlines=1)
            u=self.text("Narrated unit",unit,x,y+nh+gap,w,uh,usize,False,self.fg,True,literal,maxlines=1)
            return
        num=self.text("Narrated numeral",shown,x,y,w,h+(0 if self.wide else 2),172 if self.wide else 188,False,self.accent,True,literal,maxlines=1)
        if not num:return
        ex=1.15*min(self.w,self.h)/self.w/1080*100
        ey=1.15*min(self.w,self.h)/self.h/1080*100
        def glyphs(t,numeric=False):
            return sum((.28 if c in ",.٫٬" else .55 if c in "+-−" else .57 if c.isascii() and c.isdigit() else .64 if c.isdigit() else .67 if not c.isspace() else .32) for c in t)
        unit_size=min(55 if self.wide else 52,max(28,int(num["fontSize"]*.64)))
        gap=max(.60,min(1.0,num["fontSize"]*ex*.12))
        unit_reserve=min(w*.44,max(7,glyphs(unit.upper())*unit_size*ex+1))
        nw=glyphs(shown,True)*num["fontSize"]*ex+.35
        if nw+gap+unit_reserve>w:
            num["fontSize"]=max(15,int((w-gap-unit_reserve-.35)/max(.01,glyphs(shown,True)*ex)))
            nw=glyphs(shown,True)*num["fontSize"]*ex+.35
        nw=min(w-gap-5,max(3,nw));uw=w-nw-gap
        num["width"]=r(nw)
        num["height"]=r(min(num["height"],max(6,num["fontSize"]*ey*1.35)))
        small=self.text("Narrated unit",unit,x+nw+gap,y,uw,h,unit_size,False,self.fg,True,literal,maxlines=1)
        if small:
            dy=max(0,(num["fontSize"]-small["fontSize"])*ey*.79)
            small["y"]=r(y+dy)
            small["height"]=r(min(h,max(5,small["fontSize"]*ey*1.45)))
            for k in small.get("motionTracks",{}).get("y",[]):k["value"]=r(k["value"]+dy)
    def text_bottom(self,animated=False):
        return max(((max([e["y"]]+[k["value"] for k in e.get("motionTracks",{}).get("y",[])]) if animated else e["y"])+e["height"] for e in self.layers if e["type"] in ("heading","body")),default=0)
    def metric(self,q,requests,series,state=None):
        # Metric typography is literal. Don't invent baselines or fill
        # a bar for incompatible units. Measurements form a common
        # spatial axis only when the source actually uses a repeated scale.
        text=self.s["caption"];rest=clean(text[:q["start"]]+" "+text[q["end"]:])
        # Remove a dangling preposition immediately before a measurement.
        rest=re.sub(r"^(?:At|At a depth of|At depth|In|At around|প্রায়|लगभग)\s*","",rest,flags=re.I)
        has_concept=bool(re.search(r"\b(?:mountain|peak|underwater|pressure|crush|maps?|diver|dive|tank|depth)\b",text,re.I))
        detail=bool(re.search(r"\b(?:red|green|blue|diver|dive|diving|scuba|tank|mountain|peak|summit|pressure|crush|weight|pushes|maps?)\b",text,re.I))
        self.layout=self.metric_layout(q,requests,series,state,detail)
        if self.layout=="hero" and self.wide:tx,ty,tw,th=6,4,39,14
        elif self.layout=="world" and self.wide:tx,ty,tw,th=6,8,39,16
        elif self.layout=="visual_left":tx,ty,tw,th=55,8,39,21
        elif self.wide:tx,ty,tw,th=6,8,(39 if requests or series or has_concept else 88),21
        elif self.layout in ("hero","world"):tx,ty,tw,th=6,6,88,12
        else:tx,ty,tw,th=6,11,88,13
        literal=q["literal"];parts=literal.split(maxsplit=1)
        if len(parts)==2 and len(parts[0])<=10:
            self.metric_pair(parts[0],parts[1],literal,tx,ty,tw,th)
        else:self.text("Literal narrated figure",literal,tx,ty,tw,th,152 if self.wide else 132,False,self.accent,True,literal,maxlines=1)
        focus=short_label(self.s,[requests[0]["subject"] if requests else "",state[2] if state else ""])
        if not focus:
            # A named place/evidence label is useful; surrounding sentence
            # fragments (e.g. "almost, the…") are not.
            name=next((m.group(0) for m in NAME.finditer(rest) if len(tokens(m.group(0)))<=3),"")
            tail=clean(text[q["end"]:]);tail=re.sub(r"^(?:the|a|an|at)\s+","",tail,flags=re.I)
            focus=short_label(self.s,[name,tail])
        if focus:
            if self.layout=="hero" and self.wide:
                # Label follows its own visual lane, not the numeral's
                # baseline; give it a compact margin over the artwork.
                self.text("Metric subject",focus,57,9,37,10,57,False,anchor=focus,maxlines=1)
            else:
                self.text("Metric subject",focus,tx,self.text_bottom()+3.8,tw,7 if self.layout in ("hero","world") else 8.2,57,False,anchor=focus,maxlines=1)
        # Preserve the original authored graphic lane even when the new
        # typography has a shorter or ink-only reveal. A tighter text
        # animation is not permission to enlarge/reposition old graphics.
        legacy_bottom=max((e["y"]+e["height"]+(2.2 if e["type"]=="body" else 3.3) for e in self.layers if e["type"] in ("heading","body")),default=0)
        self.metric_graphic_top=max(23 if self.wide else 31,legacy_bottom+3.2)
        if series:
            self.axis(series,requests,state)
        elif requests:
            if self.layout=="hero":
                self.slot(requests[0],6,self.metric_graphic_top,88,80-self.metric_graphic_top)
            elif self.wide:self.slot(requests[0],46,6,52,76)
            else:self.slot(requests[0],7,52,86,22)
        elif has_concept and self.concept_lane(text,6 if self.layout=="hero" else 3 if self.layout=="visual_left" else 43 if self.wide else 6,self.metric_graphic_top if self.layout=="hero" else 3 if self.wide else 41,88 if self.layout=="hero" else 48 if self.layout=="visual_left" else 55 if self.wide else 88,80-self.metric_graphic_top if self.layout=="hero" else 79 if self.wide else 39):pass
        elif q["kind"]=="percent" and 0<=q["value"]<=100:
            by=58 if self.wide else 53
            self.line("Percentage scale",6,by,88,9 if self.wide else 7,self.panel_color)
            if q["value"]>0:
                bar=self.shape("Exact percentage fill",6,by,88*q["value"]/100,9 if self.wide else 7,self.accent)
                self.enter(bar,q["literal"],dy=0,scale=.04)
            for p in (0,25,50,75,100):
                x=6+88*p/100
                self.line("Scale tick "+str(p),x,by+10,.14,2,self.mute)
                self.text("Scale label "+str(p),str(p)+"%",max(6,min(x-2,86)),by+13,10,5,20,True,self.mute,False,mono=True,maxlines=1)
        else:
            y=62
            self.enter(self.shape("Metric measure rule",6,y,88,.8,self.accent),q["literal"],dy=0,scale=.04)
    def axis(self,series,requests,state=None):
        maxv=series["max"];prev=series["previous"];cur=series["value"]
        detail=bool(re.search(r"\b(?:red|green|blue|diver|dive|diving|scuba|tank|mountain|peak|summit|pressure|crush|weight|pushes|maps?)\b",self.s["caption"],re.I))
        integrated=series.get("domain")=="depth" and not requests and not state and not detail
        if integrated and self.wide:
            self.layout="world"
            self.depth_world(0,0,0,0,series,box=(0,0,100,82),marker_fraction=.52)
            wx,wy,ww,wh=0,0,100,82
            x=46.5;top=wy+wh*.09;bottom=wy+wh*.93
        elif integrated:
            self.layout="world"
            # Respect the union of title positions, including entry motion.
            # A portrait world need not reserve a fixed left/right lane.
            text_bottom=max((e["y"]+e["height"]+(2.2 if e["type"]=="body" else 3.3) for e in self.layers if e["type"] in ("heading","body")),default=2)
            wx,wy,ww,wh=0,max(5,text_bottom+3),100,82-max(5,text_bottom+3)
            self.depth_world(0,0,0,0,series,box=(wx,wy,ww,wh),marker_fraction=.52)
            x=14;top=wy+wh*.09;bottom=wy+wh*.93
        elif self.layout=="hero":
            x=7;top=self.metric_graphic_top+1;bottom=79
        elif self.layout=="visual_left":
            x=58;top=54;bottom=79
        else:x=10;top=54 if self.wide else 44;bottom=82 if self.wide else 74
        span=bottom-top
        # Stable lane allocation for the entire measurement sequence,
        # including scenes with a later media slot. The measurement
        # labels and marker cannot be occluded by the actual media.
        lane_end=52.6 if integrated else 18 if self.layout=="hero" else 94 if self.layout=="visual_left" else (43 if self.wide else 34)
        media_x=48 if self.wide else 39;media_w=46 if self.wide else 55
        if self.layout=="hero":media_x,media_w=20,76 if self.wide else 74
        if self.layout=="visual_left":media_x,media_w=3,48
        py=lambda v:top+span*clamp(v/maxv,0,1)
        # Open-stage precision ruler: no panel behind another panel.
        # Distinct major/minor weights and source-only labels.
        self.line("Measurement rail",x,top,.23,span,self.mute,.7)
        for k in range(11):
            yy=top+span*k/10
            major=k in (0,5,10)
            ww=3.0 if major else 1.3
            self.line("Measurement major tick" if major else "Measurement minor tick",x-ww,yy,ww,.19 if major else .09,self.mute,.85 if major else .65)
        # A linear depth scale can cluster early depth values in a few
        # pixels. Keep unlabeled ticks; show only noncolliding text.
        swept_lo=min(py(prev),py(cur));swept_hi=max(py(prev),py(cur))
        if swept_lo-top>8 and not integrated:
            self.text("Scale origin","0",x+1.7,top-2,8,5,26,True,self.mute,False,mono=True,maxlines=1)
        last=-100
        for n in series["marks"]:
            if n.get("scene",self.index)>self.index:continue
            yy=py(n["value"])
            if yy-last<5:continue
            self.line("Source level tick · "+n["label"],x-2.9,yy,5.5,.24,self.accent,.85)
            if not integrated and yy-top>6 and (yy<swept_lo-8 or yy>swept_hi+8) and abs(n["value"]-cur)>1e-5:
                last=yy
                self.text("Previous stated measurement",n["label"],x+3.4,yy-2.3,lane_end-x-4,4.8,26 if self.wide else 30,True,self.mute,False,maxlines=1)
        phrase=series["literal"];meta,a,b=self.onset(phrase)
        if series.get("carry"):a=b=0
        def move(y):return self.track([(0,py(prev)+y,"hold"),(a,py(prev)+y,"smooth"),(max(b,.001),py(cur)+y,"hold"),(self.d,py(cur)+y,"hold")])
        # Smooth source level motion retained exactly (same source clock,
        # same normalized marker positions, same easing). The leader ends
        # inside its lane; no graphic underneath the footage.
        line=self.shape("Sweeping source-level line",x+.6,py(cur)-.13,lane_end-x-1.2,.25,ORANGE)
        line["motionTracks"]={"y":move(-.13)}
        dot_w=1.15 if self.wide else 2.3
        dot_h=dot_w*(16/9 if self.wide else 9/16 if self.aspect=="9:16" else 4/5 if self.aspect=="4:5" else 1)
        m=self.shape("Source-position marker",x-dot_w/2,py(cur)-dot_h/2,dot_w,dot_h,ORANGE,"circle")
        m.update(meta);m["motionTracks"]={"y":move(-dot_h/2)}
        lab=self.text("Current axis measurement",phrase,x+2.9,py(cur)-6,lane_end-x-3.3,4.8,28 if self.wide else 35,False,self.accent,False,maxlines=1)
        if lab and not series.get("carry"):
            self.layers.remove(lab);lab=None
        if lab:
            lab["motionTracks"]={"y":move(-6)}
            if not series.get("carry"):lab["motionTracks"]["opacity"]=self.track([(0,0,"hold"),(a,0,"smooth"),(max(b,.001),1,"hold"),(self.d,1,"hold")])
        if requests:
            # Independent disjoint geometry. No matte, no empty rectangle
            # in export, no rules behind it. Editor owns its dashed guide.
            n=len(requests)
            if self.layout=="hero":
                start=self.metric_graphic_top;end=80
                for j,req in enumerate(requests):self.slot(req,media_x,start+j*(end-start)/n,media_w,(end-start)/n-2)
            elif self.wide:
                for j,req in enumerate(requests):self.slot(req,44.8,6+j*76/n,53.2,76/n-2)
            else:
                # The portrait metric subject occupies y=35..43.2 and
                # enters from y=38.3. Start the replaceable art lane below
                # its full animated bounds, not underneath the title.
                for j,req in enumerate(requests):self.slot(req,media_x,48+j*31/n,media_w,31/n-2)
        elif re.search(r"\b(?:red|green|blue|diver|dive|diving|scuba|tank|mountain|peak|summit|pressure|crush|weight|pushes|maps?)\b",self.s["caption"],re.I) and self.concept_lane(self.s["caption"],media_x if self.layout in ("hero","visual_left") else 44 if self.wide else media_x,self.metric_graphic_top if self.layout=="hero" else 3 if self.wide else 38,media_w if self.layout in ("hero","visual_left") else 54 if self.wide else media_w,79-self.metric_graphic_top if self.layout=="hero" else 79 if self.wide else 41):pass
        elif state:
            # The original state animation goes in its own graphic lane;
            # choose familiar visual symbols tied to the source (sunlight,
            # luminous organisms/signals), not arbitrary concentric UI.
            self.state_visual(state,57 if self.layout=="hero" else 27 if self.layout=="visual_left" else 72 if self.wide else 67,(self.metric_graphic_top+77)/2 if self.layout=="hero" else 45 if self.wide else 58,74 if self.layout=="hero" else 46 if self.layout=="visual_left" else 36 if self.wide else 39,min(34,77-self.metric_graphic_top-4) if self.layout=="hero" else 68 if self.layout=="visual_left" else 49 if self.wide else 25,domain=series.get("domain"))
        elif series.get("domain")=="depth" and not integrated:
            self.depth_world(media_x,8 if self.wide else 41,media_w,74 if self.wide else 35,series)
    def state_visual(self,state,cx,cy,w,h,domain=None):
        # Editable qualitative diagrams for a narratively asserted change,
        # not a factual depiction or fabricated measured percentage.
        # The same symbol occupies the same coordinate in adjacent states.
        mode,verb,concept=state
        phrase=verb
        meta,a,b=self.onset(phrase)
        if mode in ("absence","emergence"):
            main=self.accent if self.bg!=PAPER else "#426C29"
            subtle="#647D91" if self.bg==INK else "#91ADA1"
            is_sun=bool(re.search(r"sunlight|sunshine|সূর্য|सूर्य",concept,re.I))
            marine=domain=="depth" and mode=="emergence"
            # The same animation curves and per-component staggering as
            # the reference V57 state, now on recognizable editable art.
            if is_sun:
                # Sun disk, radial rays and light shafts are distinct
                # transparent vector layers. Not an unrelated ring icon.
                # A small sun over a recognisable wave surface and
                # layered tapered underwater light beams. Fine curves
                # have real source-relevant meaning, not decorative grid.
                shapes=[
                 ("Sunlight shafts",[
                  ("M 49 33 L 8 96 L 27 100 L 61 33 Z","#4B8582","none",0,.26),
                  ("M 59 33 L 44 100 L 62 100 L 69 33 Z",main,"none",0,.38),
                  ("M 69 33 L 71 100 L 89 100 L 79 33 Z","#83BB88","none",0,.30),
                  ("M 79 33 L 111 100 L 131 95 L 91 33 Z","#4B8582","none",0,.23),
                  ("M 63 33 L 53 100 L 62 100 L 70 33 Z",main,"none",0,.22)]),
                 ("Water-surface curves",[
                  ("M 1 35 C 14 29 25 41 39 35 S 63 29 78 35 S 102 42 117 35 S 134 31 140 35","none","#5F93A3",1.5,.95),
                  ("M 1 40 C 16 34 25 46 40 40 S 65 34 79 40 S 104 47 119 40 S 135 36 140 40","none","#397B91",1.1,.85),
                  ("M 6 45 C 22 40 28 49 45 44 S 68 40 82 45 S 107 50 125 43","none","#487686",.8,.68)]),
                 ("Solar rays",[
                  ("M 70 1 V 7 M 52 4 L 57 10 M 40 14 L 47 17 M 35 26 H 43 M 88 4 L 83 10 M 100 14 L 93 17 M 105 26 H 97","none",main,1.9,.9)]),
                 ("Sun disk",[
                  ("M 70 10 A 18 18 0 1 1 70 46 A 18 18 0 1 1 70 10 Z",main,"none",0,1),
                  ("M 55 27 C 56 18 62 13 70 13 C 79 13 84 18 86 25 C 78 20 66 20 55 27 Z","#F1FBCB","none",0,.48)]),
                 ("Solar highlight",[
                  ("M 60 18 Q 66 13 73 16 M 57 21 L 59 18","none","#F3F9D5",1.1,.88)])]
            elif marine:
                # Conceptual luminous jellyfish illustration; a familiar
                # way to visualize a living marine light source. No
                # asserted species, footage or fabricated data points.
                ink="#183B47" if self.bg==PAPER else "#2C6C78"
                glow="#5C9F57" if self.bg==PAPER else "#7DFBCD"
                shapes=[
                 ("Living light tendrils",[
                  ("M 34 49 C 19 60 43 71 26 84 S 35 96 22 100","none",ink,1.7,.66),
                  ("M 42 50 C 50 61 26 68 44 82 S 35 96 42 100","none",ink,1.9,.84),
                  ("M 49 50 C 33 63 60 71 43 88 S 52 97 48 100","none",glow,1.1,.84),
                  ("M 58 49 C 72 60 41 73 60 83 S 53 94 63 100","none",ink,2.1,.93),
                  ("M 68 50 C 55 63 84 71 66 86 S 75 94 67 100","none",ink,1.7,.82),
                  ("M 77 49 C 90 61 66 73 84 85 S 74 96 87 100","none",glow,1.3,.9),
                  ("M 88 49 C 75 62 101 74 86 86 S 99 99 96 100","none",ink,1.8,.87),
                  ("M 96 49 C 111 61 91 74 105 86 S 102 98 116 100","none",ink,1.5,.72)]),
                 ("Translucent marine bell",[
                  ("M 22 47 C 23 21 44 6 70 7 C 96 7 117 23 118 47 C 104 54 93 49 83 54 Q 70 59 57 54 C 43 49 33 55 22 47 Z",ink,ink,.8,.98),
                  ("M 28 43 C 31 23 47 12 70 12 C 93 12 109 27 112 43 Q 92 39 70 46 Q 48 51 28 43 Z","#568F8E","none",0,.85),
                  ("M 36 37 Q 44 18 70 17 Q 96 17 104 37 Q 83 32 70 39 Q 54 45 36 37 Z",glow,"none",0,.62),
                  ("M 28 47 Q 48 42 70 49 Q 94 42 112 47 Q 96 53 81 51 Q 70 55 58 51 Q 43 54 28 47 Z","#2A6869","none",0,.87)]),
                 ("Bioluminescent internal filaments",[
                  ("M 31 42 C 37 22 53 14 70 14 C 88 14 103 23 109 42","none","#AEDBB0",1.25,.98),
                  ("M 42 42 C 45 30 57 22 70 22 C 82 22 95 31 98 42","none",glow,1.2,.95),
                  ("M 51 43 Q 56 31 70 30 Q 84 31 89 43","none","#C8E8B4",1,.85),
                  ("M 70 15 V 31 M 51 18 L 60 29 M 89 18 L 80 29 M 39 25 L 52 36 M 101 25 L 88 36","none","#BFE6A5",.7,.7),
                  ("M 31 46 Q 50 45 70 50 Q 90 45 109 46","none",glow,1.5,.96),
                  ("M 42 48 Q 51 46 61 49 M 79 49 Q 89 46 99 48","none","#A4CF97",.8,.9)]),
                 ("Active light cells",[
                  ("M 47 35 A 2.4 2.4 0 1 1 47 39.8 A 2.4 2.4 0 1 1 47 35 Z","#B4E487","none",0,1),
                  ("M 70 30 A 3.2 3.2 0 1 1 70 36.4 A 3.2 3.2 0 1 1 70 30 Z","#D0F683","none",0,1),
                  ("M 93 35 A 2.4 2.4 0 1 1 93 39.8 A 2.4 2.4 0 1 1 93 35 Z","#B4E487","none",0,1),
                  ("M 59 41 A 1.6 1.6 0 1 1 59 44.2 A 1.6 1.6 0 1 1 59 41 Z","#D0F683","none",0,.95),
                  ("M 81 41 A 1.6 1.6 0 1 1 81 44.2 A 1.6 1.6 0 1 1 81 41 Z","#D0F683","none",0,.95)]),
                 ("Fine light traces in tendrils",[
                  ("M 42 56 C 48 62 35 69 42 76 M 58 55 C 69 64 48 72 59 79 M 77 55 C 88 62 72 73 82 80 M 96 56 C 107 65 94 73 102 81","none","#AEDBB0",1.15,.9),
                  ("M 24 86 Q 26 89 24 92 M 64 86 Q 66 89 64 92 M 88 86 Q 94 89 92 92","none",glow,.9,.88)])]
            else:
                # A familiar source-emission symbol rather than solid
                # circular backgrounds: curved wavefronts plus a source.
                shapes=[
                 ("Outer signal front",[("M 10 29 Q 50 -2 90 29 M 10 71 Q 50 102 90 71","none",subtle,2,.65)]),
                 ("Middle signal front",[("M 22 36 Q 50 15 78 36 M 22 64 Q 50 85 78 64","none",subtle,2.5,.8)]),
                 ("Inner signal front",[("M 35 44 Q 50 32 65 44 M 35 56 Q 50 68 65 56","none",main,2.5,.92)]),
                 ("Signal source",[("M 50 40 L 60 50 50 60 40 50 Z",main,"none",0,1)]),
                 ("Signal center",[("M 50 47 L 53 50 50 53 47 50 Z",main,"none",0,1)])]
            for j,(label,paths) in enumerate(shapes):
                e=self.vector(label,cx-w/2,cy-h/2,w,h,paths,view=(0,0,140,100) if is_sun or marine else (0,0,100,100))
                e.update(meta)
                onset=clamp(a+j*.025,0,max(0,self.d-.18));land=min(self.d,max(onset+.08,b+j*.035))
                if mode=="absence":
                    final=.05 if j>=3 else .22;target=.21 if j>=3 else .80
                    e["motionTracks"]={"scale":self.track([(0,1,"hold"),(onset,1,"smooth"),(land,target,"hold"),(self.d,target,"hold")]),"opacity":self.track([(0,.95 if j>=3 else .80,"hold"),(onset,.95 if j>=3 else .80,"smooth"),(land,final,"hold"),(self.d,final,"hold")])}
                else:
                    final=1 if j>=3 else .90
                    e["motionTracks"]={"scale":self.track([(0,.12,"hold"),(onset,.12,"smooth"),(land,1,"hold"),(self.d,1,"hold")]),"opacity":self.track([(0,0,"hold"),(onset,0,"smooth"),(land,final,"hold"),(self.d,final,"hold")])}
            annotation=concept
            if marine:
                exact=re.search(r"own light|নিজস্ব আলো|নিজের আলো|अपनी रोशनी|अपना प्रकाश",self.s["caption"],re.I)
                if exact:annotation=exact.group(0)
            if annotation.casefold() not in " ".join(e.get("text","") for e in self.layers if e["type"] in ("heading","body")).casefold():
                self.text("Source visual annotation",annotation,cx-w/2,cy+h*.54,w,5.6,30,True,self.accent,True,verb,mono=False,maxlines=1)
        else:
            # Relative expansion or compression is qualitative. Do not
            # draw a measured chart, tick labels or percentages without
            # a value. Retain the same carrier and moving opposing jaws.
            e=self.shape("Qualitative change carrier",cx-w/2,cy-h/2,w,h,self.accent)
            start,end=(.42,1) if mode=="expand" else (1,.42)
            e["motionTracks"]={"scale":self.track([(0,start,"hold"),(a,start,"smooth"),(b,end,"hold"),(self.d,end,"hold")])}
            for j,sign in enumerate((-1,1)):
                edge=self.shape("Qualitative comparison marker "+str(j+1),cx+sign*w*.55,cy-h*.56,.55,h*1.12,ORANGE)
                edge["motionTracks"]={"x":self.track([(0,cx+sign*w*.55*start,"hold"),(a,cx+sign*w*.55*start,"smooth"),(b,cx+sign*w*.55*end,"hold"),(self.d,cx+sign*w*.55*end,"hold")])}
            self.text("Source change action",verb.upper(),cx-w/2,cy+h*.65,w,5,27,True,self.accent,True,verb,mono=True,maxlines=1)
    def editorial_focus(self):
        value=explainer_focus(self.s)
        if not value:return
        # A deliberately text-led scene is warranted only when no
        # supported source-owned illustration/diagram has been composed.
        long=len(value)>42
        y,h=(23,45) if long else (35,24)
        e=self.text("Editorial focus",value,6,y,88,h,100 if long else 122,False,anchor=value,maxlines=3 if long else 2)
        if e:e["textAlign"]="center"

    def deep_source_opening_layer(self,e):
        # Only an authored deep-dive illustration, not its analytical
        # overlays, route layers, particles, motion events or later cues.
        return bool(e.get("label","").startswith("Deep Dive · ") and e.get("vectorForge") and not any(e.get(k) for k in ("semanticMotionEvent","routeReveal","layerLink")) and e.get("semanticVisualTiming",{}).get("sourceStartSec",self.s["startSec"]+1)<=self.s["startSec"]+.004)

    def establish_explainer_foreground(self,source_open_only=False):
        """Begin with legible source-owned content. First-frame presence
        is separate from the source-timed action/reveal of later objects."""
        def meaningful(e):
            return not e["label"].startswith(("Background","Editorial palette","Quiet continuity","Grid ")) and (e.get("vectorForge") or e.get("text") or e["type"]=="shape" and e["width"]*e["height"]>=12)
        foreground=[e for e in self.layers if meaningful(e)]
        if source_open_only:
            # Unknown or later clocks are never promoted by this new path.
            foreground=[e for e in foreground if self.deep_source_opening_layer(e)]
            if not foreground:return
        if not foreground:
            self.layers=[e for e in self.layers if e["label"]!="Quiet continuity"]
            self.editorial_focus()
            foreground=[e for e in self.layers if meaningful(e)]
        if not foreground:return
        def reveal_start(e):
            tm=e.get("typeMotion")
            if tm:return tm.get("startSec",0)
            tr=e.get("motionTracks",{}).get("opacity",[])
            if not tr or tr[0]["value"]>=.65:return 0
            return self.d*max((k["at"] for k in tr[:-1] if k["value"]<=.01),default=0)
        def initially_visible(e):
            if e.get("typeMotion"):return False
            tr=e.get("motionTracks",{}).get("opacity",[])
            scale=e.get("motionTracks",{}).get("scale",[])
            return (tr[0]["value"] if tr else e.get("opacity",1))>=.72 and (not scale or scale[0]["value"]>=.35)
        linked=getattr(self,"support_anchors",set())|getattr(self,"spatial_anchors",set())
        if any(initially_visible(e) for e in foreground) and (not linked or all(initially_visible(e) for e in foreground if e.get("reservedMedia",{}).get("sourceText","").casefold() in linked)):return
        state=state_change(self.s["caption"])
        # For an explicit emergence, establish the actual source-owned
        # context label, not the physically absent object. Its appearance
        # motion remains pinned to the narrated event.
        if state and state[0] in ("absence","emergence"):
            labels=[e for e in foreground if e.get("text")]
            if not labels:
                source=clean(state[2]) or clean(state[1])
                if source:
                    e=self.text("Source state context",source,6,4,88,10,62,False,anchor=source,maxlines=1)
                    if e:labels=[e]
            foreground=labels
        if not foreground:return
        first=min(foreground,key=lambda e:(reveal_start(e),not bool(e.get("vectorForge")),-e["width"]*e["height"]))
        anchor=first.get("semanticVisualAnchor",{}).get("sourceText")
        # First numeric value/unit remains an inseparable group. Other
        # later objects and typography retain their distinct source-word
        # timing and type-motion effects.
        group=[first]
        support_anchors=getattr(self,"support_anchors",set())|getattr(self,"spatial_anchors",set())
        if first.get("reservedMedia",{}).get("sourceText","").casefold() in support_anchors:
            # Explicitly resting on a support is one established spatial
            # composition. Never show a hovering object while its static
            # support waits for the later noun.
            group=[e for e in foreground if e.get("reservedMedia",{}).get("sourceText","").casefold() in support_anchors]
        if first["label"] in ("Narrated numeral","Narrated unit","Literal narrated figure"):
            group=[e for e in foreground if e["label"] in ("Narrated numeral","Narrated unit","Literal narrated figure") and e.get("semanticVisualAnchor",{}).get("sourceText")==anchor] or [first]
        if source_open_only:
            group=[e for e in group if self.deep_source_opening_layer(e)]
        duration=min(.25,self.d*.33)
        for e in group:
            # A leading title cannot start with invisible glyphs. Keep
            # the actual editable typography and apply a restrained
            # already-visible eased settle. Secondary TypeMotion layers
            # still use the original split-word effects unchanged.
            if e.get("typeMotion"):
                del e["typeMotion"]
                e["motionTracks"]={"opacity":self.track([(0,.9,"smooth"),(duration,1,"hold"),(self.d,1,"hold")])}
                if e["y"]+e["height"]+.65<=82:
                    e["motionTracks"]["y"]=self.track([(0,e["y"]+.65,"smooth"),(duration,e["y"],"hold"),(self.d,e["y"],"hold")])
                continue
            tr=e.get("motionTracks",{}).get("opacity",[])
            if not tr or tr[0]["value"]>=.72 or tr[-1]["value"]<.9:continue
            e["motionTracks"]["opacity"]=self.track([(0,.88,"smooth"),(duration,1,"hold"),(self.d,1,"hold")])
            # Do not shift the actual object action, SFX event, scale
            # change, or other already-authored motion tracks.
            if e.get("semanticMotionEvent"):continue
            for channel in ("x","y","scale"):
                keys=e["motionTracks"].get(channel,[])
                if len(keys)<2 or len(keys)>4:continue
                if abs(keys[-1]["value"]-keys[-2]["value"])>.0001:continue
                if any(k.get("easing")=="bezier" for k in keys):continue
                e["motionTracks"][channel]=self.track([(0,keys[0]["value"],"smooth"),(duration,keys[-1]["value"],"hold"),(self.d,keys[-1]["value"],"hold")])

    def settle_visual_exits(self):
        # Explainer has hard cue cuts; a generic fade to zero in the
        # preceding scene creates a black/blank gap with no overlap.
        # Keep authored disappearances and exact object-motion events.
        if self.s.get("_explainerTiming"):return
        if self.d<.85:return
        row_end=max((row["endSec"] for row in self.s["rows"]),default=self.d)
        trailing=[(a,b) for a,b in self.s["pauses"] if b>=self.d-.055 and self.d-.65<=a<=self.d-.13]
        start=max(row_end,self.d-.35) if row_end<=self.d-.13 else None
        if trailing:
            # Do not assert exact word sync in an SRT-only cue. Pause
            # evidence is acoustic; a verified subtitle interval is
            # also sufficient to protect the spoken phrase.
            a=max(a for a,b in trailing)
            start=max(a,self.d-.35) if start is None else max(start,a)
        if start is None or start>=self.d-.12:return
        for e in self.layers:
            if not e.get("vectorForge") or not e.get("semanticVisualTiming") or e["label"].startswith(("Integrated underwater","Background","Editorial ")):continue
            meta=e["semanticVisualTiming"]
            if meta["sourceEndSec"]>self.s["startSec"]+start+.004:continue
            tr=e.get("motionTracks",{}).get("opacity",[])
            # Preserve an already-authored disappearance or deliberate
            # opacity. Only a settled, visible transient can depart.
            if tr and tr[-1]["value"]<.9:continue
            if any(k["at"]>start/self.d and k["at"]<1-.00001 for k in tr):continue
            initial=tr[-1]["value"] if tr else e["opacity"]
            if initial<.9:continue
            prefix=[k for k in tr if k["at"]<start/self.d]
            e.setdefault("motionTracks",{})["opacity"]=prefix+self.track([(start,initial,"smooth"),(self.d,.0,"hold")])
    def plate_wipe(self,previous_bg):
        # Deliberate semantic contrast: an editable facing plane slides
        # away from the previous palette in sync with the first cue.
        # This is native layer choreography, not an arbitrary transition.
        if previous_bg==self.bg or self.d<.75:return
        end=min(.45,self.d*.17)
        if self.s.get("_explainerTiming"):
            luma=lambda value:sum(int(value[i:i+2],16)*w for i,w in ((1,.2126),(3,.7152),(5,.0722)))
            if abs(luma(self.bg)-luma(previous_bg))>95:return
        e=self.shape("Editorial palette bridge",0,0,100,100,previous_bg)
        if self.s.get("_explainerTiming"):
            # Background-only dissolve, behind all meaningful artwork.
            e["motionTracks"]={"opacity":self.track([(0,1,"smooth"),(end,0,"hold"),(self.d,0,"hold")])}
        else:e["motionTracks"]={"x":self.track([(0,0,"smooth"),(end,100,"hold"),(self.d,100,"hold")]),"opacity":self.track([(0,1,"hold"),(end*.92,1,"smooth"),(end,0,"hold"),(self.d,0,"hold")])}
    def carrier(self,phase,concept,previous_phase):
        # Reusable representation of an explicitly named abstract flow.
        # Not a tile fallback: only source-stated interruption/reassembly
        # warrants this visual mechanism, with identical group positions.
        label=short_label(self.s,[concept]);
        if label:self.text("Flow subject",label,6,12,88,11,66,False,anchor=label,maxlines=1)
        y=60;count=12;gap=.55;w=(88-gap*(count-1))/count
        def coord(j,p):
            x=6+j*(w+gap)
            if p=="split":
                band=0 if j<6 else 1;return (x-1 if band==0 else x+1,y+(-7 if band==0 else 7))
            return x,y
        match=SPLIT.search(self.s["caption"]) if phase=="split" else JOIN.search(self.s["caption"]) if phase=="join" else None
        phrase=match.group(0) if match else concept
        _,a,b=self.onset(phrase)
        for j in range(count):
            px,py=coord(j,previous_phase);x,yy=coord(j,phase)
            el=self.shape(f"Continuous flow segment {j+1}",x,yy,w,5.8,self.accent)
            if phase!=previous_phase:
                offset=j*.009
                el["motionTracks"]={"x":self.track([(0,px,"hold"),(a+offset,px,"smooth"),(min(b+offset,self.d),x,"hold"),(self.d,x,"hold")]),"y":self.track([(0,py,"hold"),(a+offset,py,"smooth"),(min(b+offset,self.d),yy,"hold"),(self.d,yy,"hold")])}
            elif self.index==0:self.enter(el,concept,dy=0,scale=.05)
        if phase=="split":
            panel=self.shape("Interruption signal",42,49,16,22,ORANGE)
            self.enter(panel,phrase,dy=8,scale=.15)
            self.text("Interruption action",phrase,43,55,14,10,45,False,INK,True,phrase,maxlines=2)

def render_nominal_visual(comp,u):
    text=comp.s["caption"]
    current={**comp.s,"claims":[],"sourceGraph":None}
    # Derive the same native request policy from only the current item.
    # Never use an arbitrary parent claim or future phrase.
    requests=normalize_explainer_subjects(current,editorial_requests(current,media_requests(current)))
    draw=[]
    for q in requests:
        if q["sourceText"].casefold() not in text.casefold():continue
        if factual_art(q,text):draw.append(q)
    if len(draw)!=1:return False
    comp.slot(draw[0],7,5,86,77)
    return any(e.get("vectorForge") and e.get("reservedMedia") for e in comp.layers)

def plan(payload):
    if payload.get("version")!=VERSION:raise ValueError("Motion planner request version mismatch")
    style=payload.get("style","explainer")
    if style not in ("explainer","deep-dive","documentary"):raise ValueError("Invalid motion style")
    from importlib.util import module_from_spec,spec_from_file_location
    from pathlib import Path
    spec=spec_from_file_location("pulse_deep_dive",Path(__file__).with_name("pulse_deep_dive.py"))
    visual_world=module_from_spec(spec);spec.loader.exec_module(visual_world)
    deep=visual_world if style=="deep-dive" else None
    documentary=None;documentary_media=None;director=None;documentary_data=None;assets=[];previous_media=None;previous_intent=None
    if style=="documentary":
        for name in ("pulse_documentary_media","pulse_documentary_composite","pulse_documentary_director","pulse_documentary_data"):
            mspec=spec_from_file_location(name,Path(__file__).with_name(name+".py"))
            module=module_from_spec(mspec);mspec.loader.exec_module(module)
            if name.endswith("_media"):documentary_media=module
            elif name.endswith("_director"):director=module
            elif name.endswith("_data"):documentary_data=module
            else:documentary=module
        assets=payload.get("documentaryAssets",[])
        if not isinstance(assets,list) or len(assets)>40:raise ValueError("Invalid documentary media pool")
    aspect=payload.get("aspect");source=payload.get("segments");whole=payload.get("duration")
    if aspect not in ("16:9","9:16","1:1","4:5") or not isinstance(source,list) or not 0<len(source)<=240 or not finite(whole) or whole<=0 or whole>7200:raise ValueError("Invalid motion timeline")
    accumulated=0
    for s in source:
        if not isinstance(s,dict) or not isinstance(s.get("id"),str) or not s["id"] or not isinstance(s.get("caption"),str) or len(s["caption"])>2500 or not finite(s.get("duration")) or not 0<s["duration"]<=120 or not finite(s.get("startSec")) or abs(s["startSec"]-accumulated)>.004:raise ValueError("Invalid source scene")
        accumulated+=s["duration"]
        if not isinstance(s.get("rows"),list) or not s["rows"] or len(s["rows"])>32:raise ValueError("Missing source rows")
        if any(not isinstance(row.get("text"),str) or not finite(row.get("startSec")) or not finite(row.get("endSec")) or not 0<=row["startSec"]<row["endSec"]<=s["duration"]+.004 for row in s["rows"]):raise ValueError("Invalid source row timing")
        s["pauses"]=[(max(0,p[0]),min(s["duration"],p[1])) for p in s.get("pauses",[]) if isinstance(p,list) and len(p)==2 and all(finite(v) for v in p) and p[1]>p[0]]
        s["beats"]=sorted(t for t in s.get("beats",[]) if finite(t) and 0<=t<=s["duration"])
    if abs(accumulated-whole)>.004:raise ValueError("Source duration changed")
    scene_director=None;scene_director_module=None;world_module=None;semantic_ir=None;semantic_components=None;visual_design=None;asset_stage=None;position_scale=None;editorial_sequence=None;sequence_plans={};representation=None;mechanism=None;stage_direction=None;illustration_grammar=None;shot_planner=None;scalar_world=None;scalar_plans={};shot_emphasis=None
    source_comparison=None
    if style=="explainer":
        cs=spec_from_file_location("pulse_source_comparison",Path(__file__).with_name("pulse_source_comparison.py"));source_comparison=module_from_spec(cs);cs.loader.exec_module(source_comparison)
    if style=="explainer" and any(isinstance(s.get("sourceGraph"),dict) for s in source):
        ds=spec_from_file_location("pulse_scene_director",Path(__file__).with_name("pulse_scene_director.py"));scene_director_module=module_from_spec(ds);ds.loader.exec_module(scene_director_module)
        scene_director=scene_director_module.NarrationDirector(source)
        rs=spec_from_file_location("pulse_representation",Path(__file__).with_name("pulse_representation.py"));representation=module_from_spec(rs);rs.loader.exec_module(representation)
        ms=spec_from_file_location("pulse_mechanism_runtime",Path(__file__).with_name("pulse_mechanism_runtime.py"));mechanism=module_from_spec(ms);ms.loader.exec_module(mechanism)
        ads=spec_from_file_location("pulse_stage_direction",Path(__file__).with_name("pulse_stage_direction.py"));stage_direction=module_from_spec(ads);ads.loader.exec_module(stage_direction)
        igs=spec_from_file_location("pulse_illustration_grammar",Path(__file__).with_name("pulse_illustration_grammar.py"));illustration_grammar=module_from_spec(igs);igs.loader.exec_module(illustration_grammar)
        sps=spec_from_file_location("pulse_shot_planner",Path(__file__).with_name("pulse_shot_planner.py"));shot_planner=module_from_spec(sps);sps.loader.exec_module(shot_planner)
        sws=spec_from_file_location("pulse_scalar_world",Path(__file__).with_name("pulse_scalar_world.py"));scalar_world=module_from_spec(sws);sws.loader.exec_module(scalar_world)
        ses=spec_from_file_location("pulse_shot_emphasis",Path(__file__).with_name("pulse_shot_emphasis.py"));shot_emphasis=module_from_spec(ses);ses.loader.exec_module(shot_emphasis)
        ws=spec_from_file_location("pulse_world",Path(__file__).with_name("pulse_world.py"));world_module=module_from_spec(ws);ws.loader.exec_module(world_module)
        si=spec_from_file_location("pulse_semantic_ir",Path(__file__).with_name("pulse_semantic_ir.py"));semantic_ir=module_from_spec(si);si.loader.exec_module(semantic_ir)
        ci=spec_from_file_location("pulse_components",Path(__file__).with_name("pulse_components.py"));semantic_components=module_from_spec(ci);ci.loader.exec_module(semantic_components)
        sa=spec_from_file_location("pulse_asset_stage",Path(__file__).with_name("pulse_asset_stage.py"));asset_stage=module_from_spec(sa);sa.loader.exec_module(asset_stage)
        ps=spec_from_file_location("pulse_position_scale",Path(__file__).with_name("pulse_position_scale.py"));position_scale=module_from_spec(ps);ps.loader.exec_module(position_scale)
        es=spec_from_file_location("pulse_editorial_sequence",Path(__file__).with_name("pulse_editorial_sequence.py"));editorial_sequence=module_from_spec(es);es.loader.exec_module(editorial_sequence)
        sequence_plans=editorial_sequence.plan(source,semantic_ir,semantic_components,factual_art,explainer_catalog(),world_module)
        vd=spec_from_file_location("pulse_visual_design",Path(__file__).with_name("pulse_visual_design.py"));visual_design=module_from_spec(vd);vd.loader.exec_module(visual_design)
    # Recognize one comparable sequence of explicitly marked measurements.
    # Not every number shares an axis: only same dimension, source says
    # position ("at", depth etc.) and neighbouring values in same passage.
    measurements=[]
    for i,s in enumerate(source):
        qs=qtys(s["caption"])
        q=next((q for q in qs if q["kind"]=="length" and q["normalized"]>=0 and (re.match(r"^\s*(?:at|depth|a depth|around|almost|approximately|প্রায়|গভীরতা|लगभग|गहराई)\b",s["caption"],re.I) or len(clean(s["caption"]).split())<=3 or re.search(r"(?:^|[.!?]\s*)(?:[\d,]+\s*(?:meters?|kilometers?|km))\b",s["caption"],re.I))),None)
        if q:measurements.append((i,q))
    series={}
    runs=[]
    for i,q in measurements:
        if not runs or i-runs[-1][-1][0]>3:runs.append([])
        runs[-1].append((i,q))
    for run in runs:
        if len(run)<2:continue
        maxv=max(q["normalized"] for _,q in run)
        if maxv<=0:continue
        marks=[{"value":q["normalized"],"label":q["literal"],"scene":idx} for idx,q in run]
        marks=sorted({p["value"]:p for p in marks}.values(),key=lambda p:p["value"])
        passage=" ".join(s["caption"] for s in source[max(0,run[0][0]-1):min(len(source),run[-1][0]+2)])
        domain="depth" if re.search(r"\b(?:depth|ocean|sea|underwater|down here|descend|deep|below)\b|গভীর|সমুদ্র|নিচে|गहराई|समुद्र|नीचे",passage,re.I) else "measure"
        previous=0
        for idx,(i,q) in enumerate(run):
            series[i]={"max":maxv,"previous":previous,"value":q["normalized"],"marks":marks,"literal":q["literal"],"domain":domain};previous=q["normalized"]
            if idx+1<len(run):
                for j in range(i+1,run[idx+1][0]):
                    if not qtys(source[j]["caption"]):
                        series[j]={"max":maxv,"previous":previous,"value":previous,"marks":marks,"literal":q["literal"],"domain":domain,"carry":True}
    if scalar_world is not None:scalar_plans=scalar_world.plan(source,series)
    # Detect contiguous source-described carrier phases, not random
    # semantic styling. Any unrelated narration uses its own composition.
    phases={};last_flow=None
    for i,s in enumerate(source):
        text=s["caption"];match=STREAM.search(text)
        if match and not NEGATED.search(text):
            future=" ".join(a["caption"] for a in source[i:min(len(source),i+3)])
            if SPLIT.search(future) and JOIN.search(future):last_flow=(i,match.group(0),"flow")
        if last_flow and i-last_flow[0]<=3 and (match or SPLIT.search(text) or JOIN.search(text)):
            phase="join" if JOIN.search(text) else "split" if SPLIT.search(text) else last_flow[2]
            phases[i]=(phase,last_flow[1],last_flow[2]);last_flow=(last_flow[0],last_flow[1],phase)
            if phase=="join":last_flow=None
    depth_context=bool(re.search(r"\b(?:ocean|underwater|undersea|seafloor)\b|সমুদ্র|समुद्र"," ".join(s["caption"] for s in source),re.I))
    scenes=[];previous_requests=[]
    deep_theme=visual_world.theme_for(source)
    previous_theme=None
    previous_context=[];previous_mechanism=None
    for i,s in enumerate(source):
        s["depthContext"]=depth_context
        if style=="explainer":s["_explainerTiming"]=True

        rel=relations(s["caption"]);qs=qtys(s["caption"]);requests=media_requests(s)
        if style=="explainer":requests=supported_graph_participants(s,normalize_explainer_subjects(s,editorial_requests(s,requests)))
        # Explicit source media and factual named evidence coexist with
        # graphics. A comparison of two quantities gets two separate
        # proportional figures, not a metric with invented context.
        state=state_change(s["caption"])
        previous_source=source[i-1] if i else None
        prior_scene=scenes[-1] if scenes else None
        continuity={}
        directional_reference=bool(REFERENCE_PRONOUN.search(s["caption"]) and re.search(r"\b(?:rises?|rising|falls?|falling|ascends?|descends?)\b",s["caption"],re.I))
        if i not in series and i not in phases and (not state or directional_reference):
            requests,continuity=reference_art(s,requests,prior_scene,previous_source,previous_requests,previous_context if style=="explainer" else ())
            if style=="explainer" and not continuity and previous_source and prior_scene and not qs and not NEGATED.search(s["caption"]):
                actor=previous_source["caption"].rstrip()
                predicate=re.match(r"^\s*(becomes?|protects?|preserves?|destroys?|supplies?|provides?|supports?|damages?|creates?|cares? for|continues?|moves?|floats?|travels?|arrives?|rises?|sinks?|falls?|rolls?|turns?|spins?|rotates?|drifts?|flies?|rests?|remains?|stays?|opens?|closes?|grows?|shrinks?)\b",s["caption"],re.I)
                prior_owned=[e for e in prior_scene["elements"] if e.get("reservedMedia") and e.get("vectorForge")]
                # Strong single actor evidence only; no pronoun guessing
                # after a finished sentence, arbitrary scene carry or
                # multi-actor ambiguity.
                if predicate and actor and not actor.endswith((".","!","?","।")) and len(previous_requests)==1 and len(prior_owned)==1 and len(actor.split())<=7 and not re.search(r"\b(?:and|or|but)\b",actor,re.I):
                    owned=prior_owned[0]
                    old=owned["reservedMedia"]
                    cue=predicate.group(1)
                    req={"kind":"image","subject":old["subject"],"sourceText":cue}
                    requests=[req]+requests[:2]
                    continuity={cue.casefold():owned}
            if continuity and directional_reference:state=None
            if continuity:hold_continuing_subjects(prior_scene,continuity)
        previous_state=state_change(source[i-1]["caption"]) if i else None
        light=bool(rel and rel[0] in ("comparison","contrast") or state and state[0]=="emergence" and previous_state and previous_state[0]=="absence")
        # A new biological/physical light source is not global daylight.
        # In an established depth scale the physical background remains
        # dark; only the source-owned luminous object changes state.
        if style=="explainer" and depth_context and i in series and series[i].get("carry") and state and state[0]=="emergence" and previous_state and previous_state[0]=="absence":light=False
        comp=Composition(s,i,aspect,light=light)
        comp.explainer_full_background=style=="explainer"
        comp.continuity_art=continuity;comp.continuity_single=len(requests)==1;comp.continuity_held_ids=set()
        comp.previous_source=previous_source;comp.previous_scene=prior_scene
        comp.previous_context=previous_context;comp.context_memory=[]
        if i in series and not series[i].get("carry"):kind="MEASURE";q=next(q for q in qs if q["literal"]==series[i]["literal"])
        elif len(qs)==1:kind="MEASURE";q=qs[0]
        elif rel:kind=rel[0];q=None
        elif requests:kind="EVIDENCE";q=None
        elif i in phases:kind="FLOW";q=None
        elif s["caption"].rstrip().endswith(("?","？")):kind="QUESTION";q=None
        else:kind="NARRATION";q=None
        comp.chrome(kind,s["startSec"],whole)
        director_composed=False;director_record=None;director_plan=None;design_record=None;ir_abstention=False
        explicit_comparison=source_comparison.render(comp,s) if source_comparison and i not in scalar_plans and i not in series and not EXPLICIT.search(s["caption"]) else None
        if explicit_comparison:
            director_composed=True;requests=[];comp.context_memory=[]
            if scene_director is not None:director_record,director_plan=scene_director.make_plan(i,requests,factual_art,bool(qs),False)
            else:director_record={}
            director_record.update(type="source_comparison",reason="Two explicit parallel same-unit measurements",rendered=True,sourceComparison=explicit_comparison)
        elif scene_director is not None:
            director_record,director_plan=scene_director.make_plan(i,requests,factual_art,bool(qs),bool(EXPLICIT.search(s["caption"])))
            comp.scene_director_module=scene_director_module;comp.director_record=director_record
            world_plan=None;ir_plan=None;ir_composed=False;ir_abstention=False;sequence_trace=None;mechanism_trace=None;grammar_trace=None;shot_trace=None
            emphasis_plan=shot_emphasis.plan(source,i,requests,qs,factual_art,scalar_plans.get(i+1)) if shot_emphasis and i not in scalar_plans and not EXPLICIT.search(s["caption"]) else None
            emphasis_trace=bool(emphasis_plan and shot_emphasis.render(comp,emphasis_plan))
            if not emphasis_trace and i in sequence_plans and not qs and not state and not EXPLICIT.search(s["caption"]) and i not in phases and i not in series:
                sequence_trace=editorial_sequence.render(comp,sequence_plans[i],semantic_components,world_module,timing)
            # Prefer an already supported contextual/comparative diagram to
            # a literal-only clause overlay or a physically false transfer.
            # A measured analogy names a reference quantity, not a new
            # participant receiving force. Questions can retain an explicit
            # context rather than inventing a physical answer.
            analogy=bool(re.search(r"\b(?:with|by|of)\s+(?:the\s+)?(?:weight|force|pressure|mass|size|speed|strength)\s+of\b|\b(?:as if|as though)\b",s["caption"],re.I))
            contextual_diagram=False
            if not emphasis_trace and not sequence_trace and not qs and not EXPLICIT.search(s["caption"]) and i not in phases and i not in series and (analogy or "?" in s["caption"]):
                contextual_diagram=comp.concept_world(s["caption"],analogy_only=analogy)
            if shot_planner and not emphasis_trace and not contextual_diagram and not analogy and not sequence_trace and not qs and not EXPLICIT.search(s["caption"]) and i not in phases and i not in series:
                shot_plan=shot_planner.build(s,semantic_ir,representation,relations,shot_clock)
                if shot_plan:
                    shot_trace=shot_planner.execute(comp,shot_plan,Composition,timing,{"grammar":illustration_grammar,"mechanism":mechanism,"components":semantic_components,"world":world_module,"art":factual_art,"catalog":explainer_catalog(),"artwork_view":support_artwork_view,"representation":representation,"stage":stage_direction,"visual":visual_design,"nominal_visual":render_nominal_visual})
            if world_module is not None and not emphasis_trace and not contextual_diagram and not analogy and not shot_trace and not sequence_trace and not qs and not state and not EXPLICIT.search(s["caption"]) and i not in phases and i not in series:
                ir_plan=semantic_ir.compile_ir(s["caption"])
                if ir_plan.get("status")=="compiled":
                    grammar_plan=illustration_grammar.plan(comp,ir_plan) if illustration_grammar else None
                    if grammar_plan:grammar_trace=illustration_grammar.emit(comp,grammar_plan,timing)
                    mechanism_trace=(mechanism.retained_liquid(comp,ir_plan,previous_mechanism,semantic_components,world_module,factual_art,explainer_catalog(),timing) or mechanism.liquid_transfer(comp,ir_plan,semantic_components,world_module,factual_art,explainer_catalog(),timing)) if mechanism and not grammar_trace else None
                    if not mechanism_trace and not grammar_trace:ir_composed=semantic_components.render(comp,ir_plan,factual_art,explainer_catalog(),world_module,timing,support_artwork_view)
                ir_abstention=bool(ir_plan.get("unsafeAction"))
                if not grammar_trace and not mechanism_trace and not ir_composed and not ir_abstention:
                    world_plan=world_module.plan(s,scene_director.graphs[i],requests,factual_art,explainer_catalog(),prior_scene)
            if ir_plan is not None:director_record["semanticIR"]=ir_plan
            position=position_scale.compile_scale(s["caption"]) if position_scale is not None and not EXPLICIT.search(s["caption"]) else None
            if emphasis_trace:
                director_composed=True;director_record.update(type="shot_emphasis",reason="Source-bounded opening, reveal or conclusion visual emphasis",rendered=True,shotEmphasis={k:v for k,v in emphasis_plan.items() if k!="drawables"})
            elif position and position_scale.render(comp,position):
                director_composed=True;director_record.update(type="position_scale",reason="Explicit source-owned quantity and extent joined to physical axis",rendered=True,positionScale=position)
            elif i in scalar_plans and scalar_world.render(comp,scalar_plans[i],requests,state,short_label,factual_art):
                director_composed=True;director_record.update(type="scalar_world_sequence",reason="Source-bounded scalar coordinate frame and evolving environmental state",rendered=True,scalarWorld=scalar_plans[i])
            elif sequence_trace:
                director_composed=True;director_record.update(type="sequence_flow",reason="Explicit whole-world recap, no new action" if sequence_trace.get("recap") else "Consecutive explicit linked transport clauses share stable source-owned world coordinates",rendered=True,sequence=sequence_trace)
            elif contextual_diagram:
                director_composed=True;director_record.update(type="contextual_source_diagram",reason="Existing source-owned contextual or dimensional analogy diagram; no literal motion assertion",rendered=True)
            elif analogy:
                comp.editorial_focus()
                director_composed=True;ir_abstention=True;director_record.update(type="semantic_abstention",reason="Dimensional analogy is not a literal second physical participant",rendered=True)
            elif shot_trace:
                director_composed=True;director_record.update(type="compositional_shot_plan",reason="Explicit bounded source clause evidence, discourse scopes and source-owned subshot clock",rendered=True,shotPlan=shot_trace)
            elif grammar_trace:
                director_composed=True;director_record.update(type="grammar_surface",reason="Source-owned editable parameterized actor rig and physical route shot plan",rendered=True,illustrationGrammar=grammar_trace)
            elif mechanism_trace:
                director_composed=True;director_record.update(type="mechanism_"+mechanism_trace["kind"],reason="Source-owned typed physical program with native parts, ports and state",rendered=True,mechanism=mechanism_trace)
            elif mechanism is not None and representation is not None and not ir_composed and not qs and not EXPLICIT.search(s["caption"]) and i not in series and i not in phases and (mechanism_trace:=mechanism.separation(comp,representation.compile(s["caption"]),semantic_components,world_module,factual_art,explainer_catalog(),timing)):
                director_composed=True;director_record.update(type="mechanism_"+mechanism_trace["kind"],reason="Source-owned typed magnetic separation program",rendered=True,mechanism=mechanism_trace)
            elif representation is not None and not ir_composed and not qs and not EXPLICIT.search(s["caption"]) and i not in series and i not in phases and (representation_plan:=representation.compile(s["caption"])) and representation.render(comp,representation_plan,semantic_components,world_module,factual_art,explainer_catalog(),timing):
                director_composed=True;director_record.update(type="representation_"+representation_plan["type"],reason="Explicit bounded source mechanism represented by typed native geometry",rendered=True,representation=representation_plan)
            elif ir_abstention:
                # An unresolved action may retain exact literal authored
                # participants as *static* visual evidence, but never an
                # invented direction or physical action. Unsafe/conditional
                # source still retains the original typographic abstention.
                static_plan=asset_stage.plan(s,scene_director.graphs[i]) if asset_stage is not None and not qs and not state and not EXPLICIT.search(s["caption"]) else None
                if static_plan and asset_stage.render(comp,static_plan,world_module):
                    director_record.update(type='native_asset_abstention',reason='Action unresolved; only literal source-owned objects shown without motion assertion',rendered=True,assetStage={'focal':static_plan['focal']['source'],'related':[x['source'] for x in static_plan['related']],'unlinked':static_plan['unlinked']})
                else:
                    comp.editorial_focus()
                    director_record.update(type='semantic_abstention',reason='Unresolved physical actor; no asserted motion',rendered=True)
                director_composed=True
            elif ir_composed:
                director_composed=True
                director_record.update(type='semantic_'+ir_plan['events'][0]['frame'],reason='Typed source event compiled to native component geometry',rendered=True)
            elif world_plan and world_module.render(comp,world_plan,timing,support_artwork_view):
                director_composed=True
                director_record.update(type=world_plan['kind'],reason='Explicit source argument topology staged in a shared world',rendered=True,world={'participants':[{'source':n['phrase'],'identity':n['identity'],'drawable':bool(n['art']),'continued':n['continued']} for n in world_plan['nodes']],'relations':world_plan['links'],'span':world_plan['sourceSpan']})
            elif asset_stage is not None and not qs and not state and not EXPLICIT.search(s["caption"]) and i not in phases and i not in series and (asset_plan:=asset_stage.plan(s,scene_director.graphs[i])) and asset_stage.render(comp,asset_plan,world_module):
                director_composed=True
                director_record.update(type='native_asset_stage',reason='Exact source-owned focal artwork and linked contextual subject; no unsupported action',rendered=True,assetStage={'focal':asset_plan['focal']['source'],'related':[x['source'] for x in asset_plan['related']],'unlinked':asset_plan['unlinked']})
            elif director_plan and not state and i not in phases and i not in series:
                # Keep the already coherent source-owned river scenery
                # instead of regressing it into two adjacent pictograms.
                director_composed=director_plan['kind']=='spatial' and comp.compose_explainer_context(requests)
                if not director_composed:director_composed=scene_director_module.render_plan(comp,director_plan,timing)
                director_record["rendered"]=director_composed
                if not director_composed:director_record["reason"]="Spatial validation rejected provisional composition; existing fallback retained"
            else:director_record["rendered"]=False
        documentary_composed=False
        prior_intent=previous_intent
        if documentary is not None:
            caption=s["caption"]
            explicit=any(r["kind"] in ("image","video") for r in requests if EXPLICIT.search(caption))
            match=documentary_media.select_media(caption,s["duration"],assets,previous_media,s["startSec"])
            supported=bool(requests or qs or state or rel or visual_world.source_components(caption) or i in phases or i in series)
            cue={**s,"requests":requests,"requiresRealMedia":explicit,"hasNativeVisual":supported,"hasMetric":bool(qs),"phase":phases.get(i)}
            intention=director.direct_documentary_shot(cue,match,previous_intent,source[i+1] if i+1<len(source) else None)
            comp.documentary_intent=intention
            if documentary_data.comparison(caption) and not intention["requiresRealMedia"]:
                documentary_composed=bool(documentary_data.compose_data(comp,deep_theme));previous_media=None
            elif intention["useMedia"]:
                documentary_composed=bool(documentary.compose_evidence(comp,match,caption,previous_media,decision=intention))
                previous_media=match if documentary_composed else None
            elif intention["composition"]=="missing":
                documentary_composed=bool(documentary.compose_missing(comp,caption,intention["mediaKind"] or "image"));previous_media=None
            else:previous_media=None
            previous_intent=intention
        if documentary_composed:kind="EVIDENCE"
        elif director_composed:kind="EVIDENCE"
        elif (deep is not None or documentary is not None) and visual_world.compose(comp,qs,requests,factual_art,deep_theme):kind="NARRATION"
        elif i in phases and not requests and not q:comp.carrier(*phases[i])
        elif q:
            comp.metric(q,requests,series.get(i),state)
            if style=="explainer" and i not in series:comp.compose_source_relation([],after_measure=True)
        elif i in series and series[i].get("carry"):
            focus=short_label(s,[state[2] if state else ""])
            if focus and not state:comp.text("Narrated focus",focus,6,12,39 if comp.wide else 88,10,65,False,anchor=focus,maxlines=1)
            comp.axis(series[i],requests,state)
        else:comp.editorial(requests,rel,source[i-1] if i else None,state)
        rescued_now=False
        if style in ("explainer","deep-dive") and not explicit_comparison and not qs and not ir_abstention and not (director_record and (director_record.get("type")=="sequence_flow" or director_record.get("type","").startswith(("representation_","mechanism_","grammar_","contextual_source_diagram","scalar_world_sequence","shot_emphasis")))):rescued_now=compose_source_rescue(comp,s,requests,scenes)
        if style=="explainer" and not explicit_comparison and editorial_sequence is not None and not qs and not EXPLICIT.search(s["caption"]):
            rejected=editorial_sequence.guard_unowned_fragments(comp,director_record)
            if rejected and director_record is not None:director_record["rejectedFallbackFragments"]=rejected
        # Unknown or unrelated beats are allowed to be visually quiet;
        # never copy an unrelated previous graphic just to fill space.
        if not documentary_composed and (rescued_now or not (director_record and director_record.get("type") in ("compositional_shot_plan","scalar_world_sequence","shot_emphasis","source_comparison"))):
            comp.align_type_to_subjects()
            comp.verify_media_layout()
            comp.choreograph_source_objects()
            comp.verify_media_layout()
            comp.settle_visual_exits()
            # Newly rescued text-only subshots retain their own narrated
            # anchors. Establishing them at frame zero would show the
            # recovered concept or object before it is actually spoken.
            rescued_shot=rescued_now and director_record and director_record.get("type")=="compositional_shot_plan"
            # Deep-dive rescue may establish an opening illustration only
            # when that source-owned term actually starts at the scene clock.
            # Do not revive premature foreground promotion for a late cue.
            deep_open=style=="deep-dive" and rescued_now and any(e.get("vectorForge") and e.get("semanticVisualTiming",{}).get("sourceStartSec",s["startSec"]+1)<=s["startSec"]+.004 for e in comp.layers)
            rescued_concepts=[e for e in comp.layers if e.get("label","").startswith("Pictorial concept ·") and e.get("semanticVisualTiming")]
            first_concept=min(rescued_concepts,key=lambda e:e["semanticVisualTiming"]["sourceStartSec"],default=None)
            new_late_concept=bool(rescued_now and first_concept and explainer_catalog().clean(first_concept.get("semanticVisualAnchor",{}).get("sourceText","")) in explainer_catalog().RESCUE_ADDED_TERMS and first_concept["semanticVisualTiming"]["sourceStartSec"]>s["startSec"]+.004)
            # Extend the opening rule to non-rescued deep-dive scenes
            # only when an actual timed source-owned layer starts here.
            # The foreground method must not advance any later reveal.
            deep_source_open=style=="deep-dive" and not rescued_now and any(comp.deep_source_opening_layer(e) for e in comp.layers)
            if ((style=="explainer" and not rescued_shot) or deep_open or deep_source_open) and not new_late_concept:comp.establish_explainer_foreground(source_open_only=deep_source_open)
            if comp.layout!="deep-dive":
                scene_theme=deep_theme
                if style=="explainer":
                    local_theme=visual_world.theme_for([s])
                    families={q.get("_editorialFamily") for q in requests}
                    if local_theme=="anatomy" and not families & {"brain","heart","lungs","cell","neuron","bacteria"} and not re.search(r"\b(?:blood|artery|vein|stomach|anatomy|oxygen exchange)\b",s["caption"],re.I):local_theme="neutral"
                    if local_theme=="neutral":
                        if families & {"industry","solar","wind","pollution-air"}:local_theme="technical"
                        elif families & {"ecosystem","forest-loss"} or any(q.get("_editorialBackdrop") for q in requests):local_theme="natural"
                        elif "pollution-water" in families:local_theme="water"
                        elif families & {"brain","heart","lungs","cell","neuron","bacteria"}:local_theme="anatomy"
                    # Adjacent, literal continuity retains the same world.
                    # Shared domain at script level helps only connective beats;
                    # independently stated new scenes use their own local world.
                    previous_text=previous_source["caption"] if previous_source else ""
                    same_clause=bool(previous_text and not previous_text.rstrip().endswith((".","!","?","।")) and re.match(r"^\s*(?:becomes?|continues?|protects?|preserves?|and|or|but|because|while|which|that)\b",s["caption"],re.I))
                    # Theme-less adjacent explanatory statements may
                    # continue the world if a shared real topic or explicit
                    # anaphoric connective is present. Do not inherit an
                    # unrelated background merely because it is nearby.
                    left={w for w in timing_tokens(previous_text) if len(w)>3 and w not in DROP_WORDS}
                    right={w for w in timing_tokens(s["caption"]) if len(w)>3 and w not in DROP_WORDS}
                    domain_continuation=bool(previous_theme=="technical" and re.search(r"\b(?:technical|mechanisms?|devices?|machinery|machines?|components?)\b",s["caption"],re.I) or previous_theme=="anatomy" and re.search(r"\b(?:organ|tissue|cells?|body|biolog)\w*\b",s["caption"],re.I))
                    connective=bool(re.match(r"^\s*(?:it|this|these|those|they|then|therefore|which|when|and|because|এটি|এতে|তাই|यह|इसलिए)\b",s["caption"],re.I))
                    if previous_theme and (continuity or same_clause or local_theme=="neutral" and (left & right or domain_continuation or connective) and not requests):scene_theme=previous_theme
                    elif local_theme!="neutral":scene_theme=local_theme
                    elif not requests and not state and (i in phases or i in series or rel):scene_theme=previous_theme or deep_theme
                    else:scene_theme="neutral"
                    previous_theme=scene_theme
                visual_world.apply_explainer_background(comp,scene_theme)
            if style=="explainer" and visual_design is not None and (not qs or director_record and director_record.get("type")=="position_scale") and not EXPLICIT.search(s["caption"]):
                design_record=director_record.get("illustrationGrammar",{}).get("artDirection") if director_record and director_record.get("type")=="grammar_surface" else stage_direction.apply(comp,director_record) if stage_direction else None
                if design_record:director_record["stageDirection"]=design_record
                else:design_record=visual_design.apply(comp,director_record)
                if design_record:director_record["visualDesign"]=design_record
            if scenes:comp.plate_wipe(scenes[-1]["backgroundColor"])
        # Native sequence group: move only the validated world layers,
        # never the background or caption overlay. Start focused on the
        # first source-owned route endpoint, settle to the exact baseline
        # framing. A contraction toward a point already inside the safe
        # frame cannot introduce new clipping.
        sequence_rig=None
        if director_record and director_record.get("type")=="sequence_flow":
            seqmeta=director_record.get("sequence") or {}
            world_id=seqmeta.get("id")
            moving=[e for e in comp.layers if e.get("routeReveal") and e.get("sequenceContext",{}).get("worldId")==world_id]
            children=[e for e in comp.layers if e.get("sequenceContext",{}).get("worldId")==world_id]
            if moving and len(children)>2 and not any(e.get("layerLink") for e in children):
                line=moving[0];ctx=line["sequenceContext"]
                route=next((z["points"] for z in seqmeta.get("screenRoutes",[]) if z["from"]==ctx.get("from") and z["to"]==ctx.get("to")),None)
                clock=line["routeReveal"]["pointTimes"]
                if route and clock[-1]>clock[0] and 0<=route[0][0]<=100 and 0<=route[0][1]<=82:
                    ax,ay=50,41.5
                    # Measured screen-route length bounds a subtle 3–8%
                    # fractional camera push: no arbitrary scene-wide zoom.
                    travel=sum(math.hypot((v[0]-u[0])*comp.w,(v[1]-u[1])*comp.h) for u,v in zip(route,route[1:]))/math.hypot(comp.w,comp.h)*100
                    contraction=clamp(.03+travel*.001,.03,.08);scale=1-contraction
                    ddx,ddy=contraction*(route[0][0]-ax),contraction*(route[0][1]-ay)
                    aa,bb=clock[0]*comp.d,clock[-1]*comp.d
                    rig=comp.shape("Scene camera rig · editable source world",ax-1,ay-1,2,2,comp.bg,opacity=0)
                    rig["motionTracks"]={"scale":comp.track([(0,scale,"hold"),(aa,scale,"smooth"),(bb,1,"hold"),(comp.d,1,"hold")]),"x":comp.track([(0,ax-1+ddx,"hold"),(aa,ax-1+ddx,"smooth"),(bb,ax-1,"hold"),(comp.d,ax-1,"hold")]),"y":comp.track([(0,ay-1+ddy,"hold"),(aa,ay-1+ddy,"smooth"),(bb,ay-1,"hold"),(comp.d,ay-1,"hold")])}
                    sequence_rig=(rig,children,ax,ay,world_id)
        # Documentary evidence overlays deliberately share the source plane.
        # Reindex after provisional layouts are replaced. Stable unique
        # IDs independent of display time and actual editable per layer.
        for j,e in enumerate(comp.layers):e["id"]=f"{s['id']}-py-{j}";e["zIndex"]=j
        if sequence_rig:
            rig,children,ax,ay,world_id=sequence_rig
            for e in children:e["layerLink"]={"parentId":rig["id"],"anchorX":ax,"anchorY":ay,"anchorRotation":0}
            director_record["sequence"]["cameraRig"]={"layerId":rig["id"],"worldId":world_id,"children":[e["id"] for e in children],"basis":"source-route-focused-contraction-to-validated-frame","anchor":[ax,ay],"backgroundFixed":True}
        # Keep the existing semantic layer IDs and array order. Paint
        # backgrounds/art behind transparent typography, then the explicit
        # palette transition. Both renderers sort the same zIndex.
        ordered=sorted(comp.layers,key=lambda e: (-1 if style=="explainer" else 2) if e["label"]=="Editorial palette bridge" else 1 if e["type"] in ("heading","body") else 0)
        for rank,e in enumerate(ordered):e["zIndex"]=rank
        if not documentary_composed and comp.layout not in ("deep-dive","compositional_shot_plan","scalar_world","shot_emphasis","source-comparison") and not design_record:comp.background_pattern(kind,requests,series.get(i),state)
        scenes.append({"id":s["id"],"caption":s["caption"],"duration":s["duration"],"backgroundColor":comp.bg,"elements":comp.layers,"motionDraft":"python-editorial"})
        if documentary is not None:
            transition,duration=director.bridge_for(prior_intent,previous_intent,prior_scene,scenes[-1])
            scenes[-1]["transition"]=transition
            if duration:
                scenes[-1]["transitionDuration"]=duration
                scenes[-1]["transitionSource"]="smart"
                if transition=="wipe":scenes[-1]["transitionReason"]="Documentary evidence surface reveal"
        previous_requests=requests
        previous_mechanism=director_record.get("mechanism") if director_record else None
        previous_context=comp.context_memory if style=="explainer" else []
    return {"version":VERSION,"runtime":"python","scenes":scenes,**({"sceneDirector":{"version":1,"plans":scene_director.trace}} if scene_director is not None else {})}

def process(raw):
    if len(raw)>LIMIT:raise ValueError("Motion request exceeds size limit")
    data=json.loads(raw)
    if not isinstance(data,dict):raise ValueError("Invalid motion request")
    result=json.dumps(plan(data),ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    if len(result)>OUTPUT_LIMIT:raise ValueError("Motion result too large")
    return result
if __name__=="__main__":
    try:sys.stdout.buffer.write(process(sys.stdin.buffer.read(LIMIT+1)))
    except Exception as e:
        sys.stderr.write(str(e)[:200]+"\n");sys.exit(1)
