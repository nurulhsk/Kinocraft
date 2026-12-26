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
        # One factual shot can cover an actor plus its described setting.
        if len(out)>1 and action:
            a=out[0]
            return [{**a,"subject":" · ".join(x["subject"] for x in out)}]
    return out[:2]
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
        self.grid="#D9D8D1" if light else "#25313B";self.panel_color="#F8F5E9" if light else "#19242D";self.accent="#4C6927" if light else LIME;self.layers=[]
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
    def slot(self,req,x,y,w,h):
        e=self.add("image","Media · "+req["subject"],x,y,w,h,reservedMedia=req)
        self.enter(e,req["sourceText"],dy=1.5,scale=.98)
        return e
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
    def depth_world(self,x,y,w,h,series=None):
        # Conceptual cross-section, not an asserted bathymetric map.
        # A dark ocean trench with sloping seafloor, surface and light.
        # A steady graphic carries connecting narration without captions.
        paths=[
            ("M 0 0 H 100 V 100 H 0 Z","#173A54","none",0,1),
            ("M 0 22 Q 24 18 50 22 T 100 22 V 100 H 0 Z","#133047","none",0,1),
            ("M 0 47 Q 30 49 56 43 T 100 47 V 100 H 0 Z","#0B2438","none",0,1),
            ("M 0 70 Q 28 67 50 73 T 100 70 V 100 H 0 Z","#081B2A","none",0,1),
            ("M 0 34 L 12 38 23 44 31 62 38 68 44 89 49 94 56 91 64 73 75 62 88 38 100 34 V 100 H 0 Z","#324C59","none",0,1),
            ("M 0 34 L 12 38 23 44 31 62 38 68 44 89 49 94 56 91 64 73 75 62 88 38 100 34","none","#698698",1.7,1),
            ("M 0 3 Q 10 1 20 3 T 40 3 T 60 3 T 80 3 T 100 3","none","#8CC4D0",1.2,1)]
        self.vector("Conceptual underwater cross-section",x,y,w,h,paths)
        if series:
            # Actual stated position on a conceptual water-column marker.
            pos=lambda v:y+h*(.05+.85*clamp(v/series["max"],0,1))
            meta,a,b=self.onset(series["literal"])
            if series.get("carry"):a=b=0
            marker=self.shape("Water-column depth marker",x+w*.49,pos(series["value"]),1.5,2.7,ORANGE,"circle")
            marker.update(meta);marker["motionTracks"]={"y":self.track([(0,pos(series["previous"]),"hold"),(a,pos(series["previous"]),"smooth"),(max(b,.001),pos(series["value"]),"hold"),(self.d,pos(series["value"]),"hold")])}
        elif re.search(r"\b(?:sink|sinking|descend|go down)\b|ডুব|নামে|उतर|डूब",self.s["caption"],re.I):
            cue=re.search(r"\b(?:sink|sinking|descend|go down)\b|ডুব|নামে|उतर|डूब",self.s["caption"],re.I).group(0)
            # Conceptual movement, unlabelled and not a measured depth.
            # The same cross-section remains as the viewer moves inside it.
            meta,a,b=self.onset(cue)
            marker=self.shape("Qualitative descent marker",x+w*.49,y+h*.32,1.5,2.7,ORANGE,"circle")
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
                ("M 0 12 H 100 V 100 H 0 Z","#173B53","none",0,1),
                ("M 0 15 Q 12 12 25 15 T 50 15 T 75 15 T 100 15","none","#8DBDCC",1.7,1),
                ("M 0 61 H 100 V 100 H 0 Z","#102D43","none",0,1)])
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
                    ("M 7 18 H 93 V 91 H 7 Z","#143449","none",0,1),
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
            self.vector("Conceptual diver silhouette",x,y,w,h,[
              ("M 23 41 Q 28 32 38 36 L 58 44 55 61 33 54 Z",self.accent,"none",0,1),
              ("M 28 29 A 9 9 0 1 1 28 47 A 9 9 0 1 1 28 29 Z",self.fg,"none",0,1),
              ("M 19 34 H 34 V 39 H 19 Z","#163A4B","none",0,1),
              ("M 39 36 L 61 43 59 50 37 43 Z","#7C9CA8","none",0,1),
              ("M 53 51 L 74 64 89 65 86 72 69 71 48 59 Z",self.fg,"none",0,1),
              ("M 54 48 L 79 50 88 44 93 51 81 58 58 57 Z",self.mute,"none",0,1),
              ("M 29 46 L 19 57 9 50","none",self.fg,3.4,1),
              ("M 20 32 Q 14 21 10 13 M 10 9 A 2 2 0 1 1 10 5 A 2 2 0 1 1 10 9","none","#8CC4D0",1.3,1),("M 39 39 L 56 45 M 39 44 L 55 50","none","#D8E9ED",.85,.9),("M 29 38 H 34 M 55 55 L 68 63 M 62 50 L 75 52","none","#AECBD1",1.2,.8)])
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
                    y=20 if self.wide else 12+37*j
                    w=40 if self.wide else 76;h=50 if self.wide else 31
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
            if title:self.text("Evidence subject",title,6,8,88,11,63,False,anchor=title,maxlines=1)
            if self.wide:
                for j,req in enumerate(requests):self.slot(req,6+j*(88/len(requests)),23,88/len(requests)-2,60)
            else:
                for j,req in enumerate(requests):self.slot(req,7,23+j*(59/len(requests)),86,59/len(requests)-3)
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
        label=short_label(self.s,[c.get("text","") for c in self.s.get("claims",[])])
        if label:self.text("Editorial focus",label,6,39,88,13,58,False,anchor=label,maxlines=1)
        else:
            e=self.line("Quiet continuity",6,82,88,.2,self.mute,.35)
            self.enter(e,s,dy=0,scale=.96)
    def metric(self,q,requests,series,state=None):
        # Metric typography is literal. Don't invent baselines or fill
        # a bar for incompatible units. Measurements form a common
        # spatial axis only when the source actually uses a repeated scale.
        text=self.s["caption"];rest=clean(text[:q["start"]]+" "+text[q["end"]:])
        # Remove a dangling preposition immediately before a measurement.
        rest=re.sub(r"^(?:At|At a depth of|At depth|In|At around|প্রায়|लगभग)\s*","",rest,flags=re.I)
        has_concept=bool(re.search(r"\b(?:mountain|peak|underwater|pressure|crush|maps?|diver|dive|tank|depth)\b",text,re.I))
        if self.wide: tx,ty,tw,th=6,8,(39 if requests or series or has_concept else 88),21
        else:tx,ty,tw,th=6,11,88,13
        literal=q["literal"];parts=literal.split(maxsplit=1)
        if len(parts)==2 and len(parts[0])<=10:
            numeral,unit=parts
            # One dominant number, a deliberately smaller aligned unit.
            # The metric no longer uses a single equally-weighted sentence.
            # Horizontal hero uses a consistent full text lane with
            # a small unit line below the numeral (rather than shrinking
            # the figure into a squeezed inline label). Portrait has room
            # for a generous inline unit.
            if self.wide:
                shown=numeral
                if re.fullmatch(r"\d{4,}",numeral):shown=f"{int(numeral):,}"
                self.text("Narrated numeral",shown,tx,ty,tw,th,172,False,self.accent,True,literal,maxlines=1)
                self.text("Narrated unit",unit,tx+.7,ty+th+1,tw-1.4,8,58,False,self.fg,True,literal,maxlines=1)
            else:
                nwidth=tw*.68
                self.text("Narrated numeral",numeral,tx,ty,nwidth,th+2,188,False,self.accent,True,literal,maxlines=1)
                self.text("Narrated unit",unit,tx+nwidth+1.5,ty+th*.68,tw-nwidth-1.5,th*.47,55,False,self.fg,True,literal,maxlines=1)
        else:self.text("Literal narrated figure",literal,tx,ty,tw,th,152 if self.wide else 132,False,self.accent,True,literal,maxlines=1)
        focus=short_label(self.s,[requests[0]["subject"] if requests else "",state[2] if state else ""])
        if not focus:
            # A named place/evidence label is useful; surrounding sentence
            # fragments (e.g. "almost, the…") are not.
            name=next((m.group(0) for m in NAME.finditer(rest) if len(tokens(m.group(0)))<=3),"")
            tail=clean(text[q["end"]:]);tail=re.sub(r"^(?:the|a|an|at)\s+","",tail,flags=re.I)
            focus=short_label(self.s,[name,tail])
        if focus:self.text("Metric subject",focus,tx,ty+th+11,tw,8.2,57,False,anchor=focus,maxlines=1)
        if series:
            self.axis(series,requests,state)
        elif requests:
            if self.wide:self.slot(requests[0],54,14,40,56)
            else:self.slot(requests[0],7,52,86,22)
        elif has_concept and self.concept_lane(text,48 if self.wide else 6,10 if self.wide else 43,46 if self.wide else 88,71 if self.wide else 35):pass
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
        x=10;top=54 if self.wide else 44;bottom=82 if self.wide else 74
        span=bottom-top
        # Stable lane allocation for the entire measurement sequence,
        # including scenes with a later media slot. The measurement
        # labels and marker cannot be occluded by the actual media.
        lane_end=43 if self.wide else 34
        media_x=48 if self.wide else 39;media_w=46 if self.wide else 55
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
        if swept_lo-top>8:
            self.text("Scale origin","0",x+1.7,top-2,8,5,26,True,self.mute,False,mono=True,maxlines=1)
        last=-100
        for n in series["marks"]:
            if n.get("scene",self.index)>self.index:continue
            yy=py(n["value"])
            if yy-last<5:continue
            self.line("Source level tick · "+n["label"],x-2.9,yy,5.5,.24,self.accent,.85)
            if yy-top>6 and (yy<swept_lo-8 or yy>swept_hi+8) and abs(n["value"]-cur)>1e-5:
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
            if self.wide:
                for j,req in enumerate(requests):self.slot(req,media_x,17+j*50/n,media_w,50/n-3)
            else:
                for j,req in enumerate(requests):self.slot(req,media_x,43+j*31/n,media_w,31/n-2)
        elif re.search(r"\b(?:red|green|blue|diver|dive|diving|scuba|tank|mountain|peak|summit|pressure|crush|weight|pushes|maps?)\b",self.s["caption"],re.I) and self.concept_lane(self.s["caption"],media_x,8 if self.wide else 40,media_w,77 if self.wide else 36):pass
        elif state:
            # The original state animation goes in its own graphic lane;
            # choose familiar visual symbols tied to the source (sunlight,
            # luminous organisms/signals), not arbitrary concentric UI.
            self.state_visual(state,72 if self.wide else 67,45 if self.wide else 58,36 if self.wide else 39,49 if self.wide else 25,domain=series.get("domain"))
        elif series.get("domain")=="depth":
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
            previous_visuals=[e for e in scenes[-1]["elements"] if e.get("vectorForge") and not e["label"].startswith("Palette")]
            if previous_visuals:
                comp.layers=[]
                for e in previous_visuals:
                    held=copy.deepcopy(e)
                    held.pop("motionTracks",None);held.pop("semanticVisualAnchor",None);held.pop("semanticVisualTiming",None)
                    held["opacity"]=1
                    comp.layers.append(held)
        comp.verify_media_layout()
        if scenes:comp.plate_wipe(scenes[-1]["backgroundColor"])
        # Reindex after provisional layouts are replaced. Stable unique
        # IDs independent of display time and actual editable per layer.
        for j,e in enumerate(comp.layers):e["id"]=f"{s['id']}-py-{j}";e["zIndex"]=j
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
