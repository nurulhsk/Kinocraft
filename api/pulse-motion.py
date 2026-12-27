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
    claims=[c for c in s.get("claims",[]) if CONCRETE.search(c.get("text","")) and not ABSTRACT.search(c.get("text",""))]
    action=bool(PHYSICAL.search(text))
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
 ("bicycle",r"\b(?:bicycle|bike|cycle)s?\b|সাইকেল|साइकिल"),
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

def factual_art(req,caption):
    subject=req['subject']; family=next((f for f,rx in FACTUAL_FAMILIES if re.search(rx,subject,re.I)),None)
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

def artwork_view(paths,view,min_fraction=.35):
    """Choose a tight padded native viewBox from absolute authored paths.
    Curves use their control hulls; arcs use conservative radius bounds.
    Unknown syntax falls back unchanged. No geometry is stretched, and
    the returned box stays within the original authored view.
    """
    points=[];padding=max(4.0,max((float(p[3]) for p in paths),default=0)*1.6)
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
def timing(s,phrase,role="evidence"):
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
        a=clamp(a,0,max(0,self.d-self.read_hold-.12))
        end=min(self.d-self.read_hold,a+settle)
        if end<=a:end=min(self.d,a+.09)
        return meta,a,end
    def add(self,typ,label,x,y,w,h,**props):
        el={"id":f"{self.s['id']}-py-{len(self.layers)}","type":typ,"label":label,"x":r(x),"y":r(y),"width":r(w),"height":r(h),"color":self.fg,"fontSize":32,"opacity":1,"animation":"none","delay":0,"zIndex":len(self.layers),**props}
        self.layers.append(el);return el
    def shape(self,label,x,y,w,h,color,kind="rect",**props):
        return self.add("shape",label,x,y,w,h,color=color,shapeKind=kind,**props)
    def vector(self,label,x,y,w,h,paths,view=(0,0,100,100),**props):
        """Original, flat native SVG path geometry. Transparent canvas;
        editable using KinoCraft's existing VectorForge path editor."""
        doc={"viewBox":list(view),"paths":[{"d":d,"fill":fill,"stroke":stroke,"strokeWidth":stroke_width,"opacity":opacity} for d,fill,stroke,stroke_width,opacity in paths]}
        return self.add("image",label,x,y,w,h,vectorForge=doc,**props)
    def enter(self,el,phrase,dx=0,dy=3,scale=.96,continuation=False):
        meta,a,b=self.onset(phrase)
        if continuation:return el
        el.update(meta)
        # Same smoothstep / ease-out principles as original render.py.
        el["motionTracks"]={"opacity":self.track([(0,0,"hold"),(a,0,"smooth"),(b,1,"hold"),(self.d,1,"hold")])}
        if dx:el["motionTracks"]["x"]=self.track([(0,el["x"]+dx,"hold"),(a,el["x"]+dx,"smooth"),(b,el["x"],"hold"),(self.d,el["x"],"hold")])
        if dy:el["motionTracks"]["y"]=self.track([(0,el["y"]+dy,"hold"),(a,el["y"]+dy,"smooth"),(b,el["y"],"hold"),(self.d,el["y"],"hold")])
        if scale!=1:el["motionTracks"]["scale"]=self.track([(0,scale,"hold"),(a,scale,"smooth"),(b,1,"hold"),(self.d,1,"hold")])
        return el
    def text(self,label,value,x,y,w,h,size=80,body=False,color=None,animated=True,anchor=None,mono=False,maxlines=2):
        value=clip(value,250)
        if not value:return
        # Keep title text within its real native editor box in both
        # portrait and wide layouts, including non-Latin glyphs.
        # Estimate maximum fitting line count in reference design units.
        charfactor=.57 if value.isascii() else .72
        textwidth=self.w*w/100
        ideal=min(size,textwidth/max(1,max(len(t) for t in value.split()))/charfactor)
        ideal=min(ideal,(self.h*h/100)/1.1)
        while ideal>17:
            cap=max(1,int(textwidth/(ideal*charfactor)));lines=1;line=0
            for word in value.split():
                if line and line+len(word)+1>cap:lines+=1;line=0
                line+=len(word)+(1 if line else 0)
            if lines<=maxlines and lines*ideal*1.08<=self.h*h/100:break
            ideal*=.93
        e=self.add("body" if body else "heading",label,x,y,w,h,text=value,color=color or self.fg,fontSize=max(15,int(ideal)),fontFamily="mono" if mono else "sans" if body else "display",fontWeight=500 if body else 800,lineHeight=1.06,letterSpacing=0 if body else -.021,**({"textCase":"uppercase"} if not body and value.isascii() and len(value)<30 else {}))
        return self.enter(e,anchor or value,dy=2.2 if body else 3.3,scale=1) if animated else e
    def line(self,label,x,y,w,h,color=None,opacity=1):
        return self.shape(label,x,y,w,h,color or self.grid,opacity=opacity)
    def chrome(self,section,global_begin,whole):
        # Editorial visuals are content, not an application dashboard.
        # No generic counters, section names, grid or elapsed-time rail.
        # The scene background itself remains the sole neutral stage.
        return
    def background_pattern(self,kind,requests,series,state):
        """One transparent, editable pattern behind the authored scene.

        Use the actual stage aspect for even visual spacing. All paths
        stop before the caption-safe lower band. This is decorative
        styling only; no fabricated chart data or additional backdrop.
        """
        # Measured viewbox proportional to the actual 100% x 82% box.
        W=100.0;H=82*self.h/self.w
        left,right,top,bottom=3,W-3,2.5,H-2.5
        pitch=5.6 if self.wide else 8.2
        text=self.s["caption"]
        color="#91A8B7" if self.bg==INK else "#4E666D"
        alpha=.125 if self.bg==INK else .10
        paths=[]
        def line(d,weight=.10,opacity=1):
            paths.append((d,"none",color,weight,opacity))
        if any(e.get("reservedMedia") for e in self.layers):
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
            e=self.vector("Background pattern · "+name,0,0,100,82,paths,view=(0,0,W,r(H)),opacity=alpha)
            # Append for stable existing foreground IDs, but paint first.
            e["zIndex"]=-1
    def slot(self,req,x,y,w,h):
        # This is a filled native illustration, not a mandatory media
        # placeholder. A later user replacement keeps this same scene
        # layer, source anchor, geometry and timing.
        art=factual_art(req,self.s["caption"])
        if art:
            label,view,paths=art
            if self.layout in ("hero","evidence"):view=artwork_view(paths,view,min_fraction=.12)
            e=self.vector(label+" · "+req["subject"],x,y,w,h,paths,view=view,reservedMedia=req)
            self.enter(e,req["sourceText"],dy=1.5,scale=.98)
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
            anchor=req["sourceText"];match=re.search(re.escape(anchor),caption,re.I)
            if match:objects.append((match.start(),match.end(),e,anchor))
        objects.sort(key=lambda item:item[0])
        for i,(start,end,e,anchor) in enumerate(objects):
            # Do not assign a second named object's verb to the first.
            stop=objects[i+1][0] if i+1<len(objects) else len(caption)
            context=caption[end:stop].split(";",1)[0]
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
            movement=profile
            direction=next(((name,m) for name,m in matches if name in ("up","down","left","right")),None)
            if direction and profile in ("travel","drift","up","down","left","right"):
                profile=direction[0]
            if re.search(r"\b(?:not|never|doesn't|didn't|cannot|can't)\s+(?:move|moving|travel|turn|swim|fly|rotate)\b",context,re.I):profile="still";hit=None
            tracks=e.get("motionTracks",{});old=tracks.copy();new={k:v for k,v in tracks.items() if k not in ("x","y","scale","rotation")}
            _,a,b=self.onset(anchor)
            if profile=="still":
                e["motionTracks"]=new
                continue
            if hit:
                _,action_a,action_b=timing(self.s,hit.group(0));a=max(a,action_a);b=max(b,action_b)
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
            # Custom monotone cubic slopes depart and land at zero velocity.
            a=clamp(a,0,max(0,self.d-self.read_hold-.19))
            slow=movement=="drift" or profile=="focus"
            span=clamp((.98 if slow else .74)+(1-tempo)*(.72 if slow else .46),.36,1.64)
            ideal=min(self.d-self.read_hold,max(b,a+span))
            beat=next((z for z in sorted(audible,key=lambda z:abs(z-ideal)) if z>=a+.22 and abs(z-ideal)<=.17),None)
            b=min(self.d-self.read_hold,beat if beat is not None else ideal)
            if b<=a+.10:b=min(self.d,a+.10)
            # Calibrated front-/back-loading, not a list of preset easings.
            bias=clamp(.46+(.50-tempo)*.32+(.10 if slow else -.04),.22,.72)
            curve=[r(max(.12,bias-.16)),0,r(min(.92,bias+.23)),1]
            def travel_track(base,offset,c=curve):
                keys=self.track([(0,base+offset,"hold"),(a,base+offset,"bezier"),(b,base,"hold"),(self.d,base,"hold")])
                for k in keys:
                    if k["easing"]=="bezier":k["curve"]=c
                return keys
            if profile=="focus":
                scale=clamp(.96-.12*(.35+energy*.5+tempo*.15),.85,.95)
                new["scale"]=travel_track(1,scale-1)
            else:
                # Distances vary with actual available time, object size,
                # cadence and vocal energy; no fixed translation magnitude.
                gain=clamp((b-a)*(.65+tempo)*(.7+.3*energy),.25,1.4)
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
                        new[channel]=travel_track(base,off,c)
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
            scale=max([1]+[k["value"] for k in tracks.get("scale",[])])
            hx=e["width"]*(scale-1)/2;hy=e["height"]*(scale-1)/2
            return min(xs)-hx,min(ys)-hy,max(xs)+e["width"]+hx,max(ys)+e["height"]+hy
        for e in self.layers:
            if not e.get("reservedMedia"):continue
            x1,y1,x2,y2=rect(e)
            for other in self.layers:
                if other is e or other["label"].startswith(("Grid ","Editorial ","Narration progress","Narration playhead","Section ")):continue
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
        aspect=w*self.w/(h*self.h)
        def fit(d):
            commands=[]
            for m in re.finditer(r"([MLHVCSQTZ])([^MLHVCSQTZ]*)",d):
                op=m.group(1);coords=re.findall(r"[-+]?\d+(?:\.\d+)?",m.group(2))
                values=[r(float(v)*aspect) if op=="H" or op not in ("V","Z") and i%2==0 else r(float(v)) for i,v in enumerate(coords)]
                commands.append(op+(" "+" ".join(map(str,values)) if values else ""))
            return " ".join(commands)
        world=self.vector("Integrated underwater cross-section",x,y,w,h,[(fit(d),f,c,t,o) for d,f,c,t,o in paths],view=(0,0,r(100*aspect),100))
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
    def concept_world(self,text):
        # Recognizable concept graphics, selected by explicit source
        # semantics. Each visual has a separate editable native path.
        depth=re.search(r"\b(?:ocean|underwater|undersea|depth|deepest|deep|sink|sinking|bottom|abyss|below)\b|সমুদ্র|গভীর|ডুব|समुद्र|गहराई",text,re.I)
        pressure=re.search(r"\b(?:pressure|crush|compress|weight|pushes)\b|চাপ|दबाव",text,re.I)
        map_compare=re.search(r"\bmaps?\b",text,re.I) and re.search(r"\b(?:than|versus|compared)\b",text,re.I)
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
        if colour and re.search(r"\b(?:blood|bleed|light)\b",text,re.I):
            x,y,w,h=18,12,64,70
            c={"red":"#EE6B5B","green":"#8BCB83","blue":"#668BDA"}[colour.group(0).lower()]
            if re.search(r"\b(?:blood|bleed)\b",text,re.I):
                e=self.vector("Conceptual colour droplet",x,y,w,h,[
                    ("M 50 7 C 43 20 23 39 23 60 C 23 76 35 90 50 90 C 65 90 77 76 77 60 C 77 39 57 20 50 7 Z",c,"none",0,1),
                    ("M 38 43 Q 29 58 35 70","none",WHITE,3,.45)])
                self.enter(e,colour.group(0),dy=0,scale=.91)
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
        if pressure and re.search(r"\bcar\b",text,re.I) and re.search(r"\b(?:thumbnail|thumb|finger)\b",text,re.I):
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
    def editorial(self,requests,relation,previous,state=None):
        s=self.s["caption"]
        if requests and re.search(r"\b(?:maps?|pressure|weight|pushes|crush)\b",s,re.I) and self.concept_world(s):return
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
                self.text("Unresolved source illustration · "+requests[0]["subject"],requests[0]["subject"],6,35,88,16,63,False,anchor=requests[0]["sourceText"],maxlines=2)
                return
            for art in arts:
                if art:
                    _,vb,paths=art;bounds=artwork_view(paths,vb,min_fraction=.12);ratios.append(clamp(bounds[2]/bounds[3],.55,2.8))
                else:ratios.append(.85)
            compact_one=self.wide and len(requests)==1 and ratios[0]<1.25 and title and not re.search(r"\b(?:close-up|closeup|full-screen|entire|main subject)\b",s,re.I)
            if compact_one:
                # A compact upright object can sit beside a concise label,
                # rather than occupying the whole frame by default.
                self.text("Evidence subject",title,57,28,37,15,63,False,anchor=title,maxlines=2)
                self.slot(requests[0],6,8,46,72)
                return
            if title:self.text("Evidence subject",title,6,8,88,11,63,False,anchor=title,maxlines=1)
            n=len(requests)
            if self.wide:
                available=88-2.5*(n-1)
                weights=[ratio*(1.12 if j==0 and PHYSICAL.search(s) else 1) for j,ratio in enumerate(ratios)]
                if n==2:
                    first=clamp(available*weights[0]/sum(weights),28,available-28)
                    widths=[first,available-first]
                else:widths=[available/n]*n
                left=6
                for j,req in enumerate(requests):
                    self.slot(req,left,23,widths[j],57)
                    left+=widths[j]+2.5
            else:
                available=56-2.5*(n-1)
                weights=[1/max(.8,ratio) for ratio in ratios]
                if n==2:
                    first=clamp(available*weights[0]/sum(weights),22,available-22)
                    heights=[first,available-first]
                else:heights=[available/n]*n
                top=23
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
        self.metric_graphic_top=max(23 if self.wide else 31,self.text_bottom(animated=True)+3.2)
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
            text_bottom=max((max([e["y"]]+[k["value"] for k in e.get("motionTracks",{}).get("y",[])])+e["height"] for e in self.layers if e["type"] in ("heading","body")),default=2)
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
    def settle_visual_exits(self):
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
        e=self.shape("Editorial palette bridge",0,0,100,100,previous_bg)
        e["motionTracks"]={"x":self.track([(0,0,"smooth"),(end,100,"hold"),(self.d,100,"hold")]),"opacity":self.track([(0,1,"hold"),(end*.92,1,"smooth"),(end,0,"hold"),(self.d,0,"hold")])}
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

def plan(payload):
    if payload.get("version")!=VERSION:raise ValueError("Motion planner request version mismatch")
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
    scenes=[]
    for i,s in enumerate(source):
        s["depthContext"]=depth_context

        rel=relations(s["caption"]);qs=qtys(s["caption"]);requests=media_requests(s)
        # Explicit source media and factual named evidence coexist with
        # graphics. A comparison of two quantities gets two separate
        # proportional figures, not a metric with invented context.
        state=state_change(s["caption"])
        previous_state=state_change(source[i-1]["caption"]) if i else None
        light=bool(rel and rel[0] in ("comparison","contrast") or state and state[0]=="emergence" and previous_state and previous_state[0]=="absence")
        comp=Composition(s,i,aspect,light=light)
        if i in series and not series[i].get("carry"):kind="MEASURE";q=next(q for q in qs if q["literal"]==series[i]["literal"])
        elif len(qs)==1:kind="MEASURE";q=qs[0]
        elif rel:kind=rel[0];q=None
        elif requests:kind="EVIDENCE";q=None
        elif i in phases:kind="FLOW";q=None
        elif s["caption"].rstrip().endswith(("?","？")):kind="QUESTION";q=None
        else:kind="NARRATION";q=None
        comp.chrome(kind,s["startSec"],whole)
        if i in phases and not requests and not q:comp.carrier(*phases[i])
        elif q:comp.metric(q,requests,series.get(i),state)
        elif i in series and series[i].get("carry"):
            focus=short_label(s,[state[2] if state else ""])
            if focus and not state:comp.text("Narrated focus",focus,6,12,39 if comp.wide else 88,10,65,False,anchor=focus,maxlines=1)
            comp.axis(series[i],requests,state)
        else:comp.editorial(requests,rel,source[i-1] if i else None,state)
        if scenes and len(comp.layers)==1 and comp.layers[0]["label"]=="Quiet continuity":
            import copy
            previous_visuals=[e for e in scenes[-1]["elements"] if e.get("vectorForge") and not e["label"].startswith(("Palette","Background pattern ·"))]
            if previous_visuals:
                comp.layers=[]
                for e in previous_visuals:
                    held=copy.deepcopy(e)
                    held.pop("motionTracks",None);held.pop("semanticVisualAnchor",None);held.pop("semanticVisualTiming",None)
                    # A carried native illustration is artwork continuity, not a new
                    # source-owned media request in a different cue.
                    if held.get("reservedMedia") and held["reservedMedia"]["sourceText"].casefold() not in s["caption"].casefold():held.pop("reservedMedia",None)
                    held["opacity"]=1
                    comp.layers.append(held)
        comp.verify_media_layout()
        comp.choreograph_source_objects()
        comp.verify_media_layout()
        comp.settle_visual_exits()
        if scenes:comp.plate_wipe(scenes[-1]["backgroundColor"])
        # Reindex after provisional layouts are replaced. Stable unique
        # IDs independent of display time and actual editable per layer.
        for j,e in enumerate(comp.layers):e["id"]=f"{s['id']}-py-{j}";e["zIndex"]=j
        # Keep the existing semantic layer IDs and array order. Paint
        # backgrounds/art behind transparent typography, then the explicit
        # palette transition. Both renderers sort the same zIndex.
        ordered=sorted(comp.layers,key=lambda e: 2 if e["label"]=="Editorial palette bridge" else 1 if e["type"] in ("heading","body") else 0)
        for rank,e in enumerate(ordered):e["zIndex"]=rank
        comp.background_pattern(kind,requests,series.get(i),state)
        scenes.append({"id":s["id"],"caption":s["caption"],"duration":s["duration"],"backgroundColor":comp.bg,"elements":comp.layers,"motionDraft":"python-editorial"})
    return {"version":VERSION,"runtime":"python","scenes":scenes}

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
