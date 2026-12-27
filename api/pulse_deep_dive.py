"""PulseCut Deep Dive: opt-in source-bound editable technical diagrams.

A schematic communicates only narrated components and relationships. Repeated
pins, hatching and symbolic geometry are conventional drawing marks, not a
claimed architecture or exact product specification. Unsupported input leaves
the ordinary Explainer compositor in charge.
"""
import math
import re

# Broad, reusable component classes. Exact names remain source text; no
# product/vendor-specific die map, throughput, process node or counts.
COMPONENTS = {
 "chip":r"chips?|processors?|cpus?|gpus?|microprocessors?|integrated circuits?",
 "memory":r"memory|ram|dram|sram|cache",
 "wafer":r"wafers?|substrates?",
 "transistor":r"transistors?",
 "lens":r"lenses?|lens|optical mirrors?|mirrors?",
 "light":r"light|laser beams?|beams?|photons?",
 "sensor":r"sensors?|detectors?|photodiodes?",
 "signal":r"signals?|data|instructions?|packets?|electrical current|electricity",
 "circuit":r"circuits?|circuit boards?|motherboards?",
 "gear":r"gears?|cogwheels?|sprockets?",
 "shaft":r"shafts?|axles?|rotors?",
 "motor":r"motors?|generators?",
 "turbine":r"turbines?|impellers?",
 "pump":r"pumps?",
 "valve":r"valves?|taps?",
 "pipe":r"pipes?|tubes?|ducts?",
 "reservoir":r"tanks?|reservoirs?|containers?",
 "liquid":r"water|liquids?|coolant|fluid|oil",
 "battery":r"batter(?:y|ies)",
 "magnet":r"magnets?",
 "coil":r"coils?|windings?",
 "piston":r"pistons?|cylinders?",
 "spring":r"springs?",
 "filter":r"filters?|membranes?",
 "network":r"routers?|switches?|servers?|networks?",
 "layer":r"layers?|films?|coatings?",
 "core":r"cores?|compute units?|arithmetic units?",
 "bus":r"buses|bus|interconnects?|channels?",
 "heat":r"heat|heat sinks?|heatsinks?",
 "plant":r"plants?|seedlings?",
 "root":r"roots?",
 "stem":r"stems?",
 "leaf":r"lea(?:f|ves)",
 "heart":r"hearts?",
 "lungs":r"lungs?",
 "vessel":r"blood vessels?|arteries|artery|veins?",
 "blood":r"blood",
 "cell":r"cells?|nuclei|nucleus",
 "stomach":r"stomachs?",
 "soil":r"soil|earth",
 "cloud":r"clouds?",
 "rain":r"rain|rainfall",
 "river":r"rivers?|streams?",
 "ocean":r"oceans?|seas?",
 "sun":r"sun|sunlight",
}
TECHNICAL=set(COMPONENTS)-{"signal","light","liquid","layer","heat","blood","rain"}
NOUNS=re.compile(r"\b(?:"+ "|".join(sorted(COMPONENTS.values(),key=len,reverse=True))+r")\b",re.I)
REL=re.compile(r"\b(?:from|into|to|through|towards?|onto|across|absorbs?|evaporates?|condenses?|falls?|feeds?|supplies?|sends?|transfers?|passes?|flows?|travels?|moves?|drives?|turns?|rotates?|powers?|connects?|focuses?|directs?|reflects?|pushes?|pumps?|carries?)\b",re.I)
CONTAINS=re.compile(r"\b(?:contains?|consists? of|made of|includes?|inside|within|mounted on|stacked on|layers of|comprises?)\b",re.I)
COMPARE=re.compile(r"\b(?:versus|vs\.?|compared (?:with|to)|whereas|unlike|in contrast to)\b",re.I)
NEGATION=re.compile(r"\b(?:not|never|without|cannot|isn't|doesn't|didn't|might|could|would|if|hypothetical)\b",re.I)
FLOW=re.compile(r"\b(?:flows?|travels?|sends?|transfers?|passes?|feeds?|supplies?|pumps?|pushes?|carries?|directs?|powers?|absorbs?|moves?|evaporates?|condenses?|falls?)\b",re.I)
MODIFIER=re.compile(r"\b(?:small|large|red|green|blue|yellow|thin|thick|metal|silicon|optical|electric|digital|analog|analogue|inlet|outlet|[0-9]+)\s+$",re.I)
PALETTE={"base":"#183044","line":"#6C849A","edge":"#AACAD6","metal":"#36566C","accent":"#69D4E1","warm":"#E9B96C","inner":"#254558","dim":"#54778A","white":"#E7F0EC"}

def kind(label):
    return next((key for key,rx in COMPONENTS.items() if re.fullmatch(rx,label,re.I)),None)

def source_components(text):
    parts=[]
    for m in NOUNS.finditer(text):
        key=kind(m.group(0))
        if not key:continue
        # Do not confuse a general verbal metaphor or commercial name
        # with a literal technical component.
        tail=text[m.end():m.end()+20]
        # Noun compounds and verbs are not extra physical components.
        if key=="liquid" and re.match(r"\s+(?:pump|pipe|tank|reservoir)\b",tail,re.I):continue
        if key=="pump" and m.group(0).lower()=="pumps" and not re.search(r"\b(?:the|these|those|two|three|several|many|multiple|water|hydraulic)\s+$",text[max(0,m.start()-24):m.start()],re.I):continue
        if re.match(r"\s+(?:of mind|reason|idea|of thought|of life|of a story)\b",tail,re.I):continue
        pre=text[max(0,m.start()-30):m.start()]
        mod=MODIFIER.search(pre)
        a=max(0,m.start()-len(mod.group(0))) if mod else m.start()
        label=text[a:m.end()].strip()
        # Exact repeated noun phrases are one component unless two
        # explicit qualifiers distinguish them.
        if not any(p["label"].casefold()==label.casefold() for p in parts):
            parts.append({"kind":key,"label":label,"start":a,"end":m.end()})
    return parts[:6]

class Diagram:
    """Normalized reusable drawing primitives with independent editable parts."""
    def __init__(self,comp):
        self.c=comp;self.p=PALETTE
    def path(self,d,fill="none",stroke="none",width=0,opacity=1):
        return (d,self.p.get(fill,fill),self.p.get(stroke,stroke),width,opacity)
    def rect(self,x,y,w,h,fill="base",stroke="line",width=1):
        return self.path(f"M {x} {y} H {x+w} V {y+h} H {x} Z",fill,stroke,width)
    def oval(self,x,y,rx,ry,fill="base",stroke="line",width=1):
        return self.path(f"M {x} {y-ry} A {rx} {ry} 0 1 1 {x} {y+ry} A {rx} {ry} 0 1 1 {x} {y-ry} Z",fill,stroke,width)
    def line(self,coords,color="edge",width=1.5,opacity=1):
        return self.path("M "+" L ".join(f"{x:.3f} {y:.3f}" for x,y in coords),"none",color,width,opacity)
    def poly(self,pts,fill="base",stroke="line",width=1):
        return self.path("M "+" L ".join(f"{x:.3f} {y:.3f}" for x,y in pts)+" Z",fill,stroke,width)
    def vector(self,label,box,paths,anchor=None):
        e=self.c.vector("Deep Dive · "+label,*box,paths)
        if anchor:self.c.enter(e,anchor,dy=0,scale=1)
        return e
    def volute(self):
        # Generic centrifugal pump section: tapered circumferential
        # chamber around impeller, outlet neck and bolted casing rim.
        # Conventional illustration, not a manufacturer drawing.
        p=self.path;o=self.oval;l=self.line
        paths=[p("M 52 6 C 27 5 9 23 7 46 C 3 74 23 94 50 95 C 76 96 93 81 95 58 L 95 23 H 73 Q 66 9 52 6 Z","metal","edge",1.8),
               p("M 49 14 C 29 14 15 31 15 51 C 15 72 31 86 51 87 C 71 88 87 73 87 54 L 87 31 H 70 Q 63 17 49 14 Z","inner","line",1.3),
               p("M 51 19 C 72 19 86 36 86 57 C 86 76 69 84 51 83 C 29 82 20 67 21 49 C 22 30 35 20 51 19 Z","base","edge",.8),
               p("M 73 5 H 97 V 11 H 94 V 31 H 76 V 11 H 73 Z","dim","edge",1.1),
               l([(79,12),(79,27)],"edge",.9,.8),l([(90,12),(90,27)],"line",.9,.8)]
        for j in range(8):
            t=j*math.tau/8;x=50+42*math.cos(t);y=50+42*math.sin(t)
            if x>73 and y<26:continue
            paths.append(o(x,y,1.8,1.8,"warm","line",.5))
        # Restrained sectional hatch marks on the metal annulus.
        for x,y in [(15,26),(20,20),(26,15),(13,69),(19,77),(27,84),(72,84),(81,77)]:
            paths.append(l([(x-2,y+2),(x+2,y-2)],"edge",.6,.62))
        return paths
    def impeller(self):
        # Back-swept curved vanes generated from radial geometry rather
        # than a repeated triangular star or arbitrary gear outline.
        p=self.path;o=self.oval
        out=[o(50,50,42,42,"inner","edge",1.2),o(50,50,36,36,"metal","line",.65)]
        for j in range(6):
            a=j*math.tau/6
            def pt(r,t):return f"{50+r*math.cos(a+t):.3f} {50+r*math.sin(a+t):.3f}"
            d=f"M {pt(11,-.10)} Q {pt(23,.16)} {pt(35,.53)} L {pt(39,.40)} Q {pt(25,-.05)} {pt(12,-.40)} Z"
            out.append(p(d,"dim","edge",.75,1))
            out.append(p(f"M {pt(13,-.12)} Q {pt(25,.18)} {pt(35,.51)}","none","white",.65,.55))
        out.extend([o(50,50,12,12,"dim","edge",1.0),o(50,50,6,6,"warm","line",.75)])
        return out
    def motor_body(self):
        # Side elevation: ribbed cylindrical housing, mounting feet,
        # bearing covers and output shaft. No invented electrical specs.
        r=self.rect;o=self.oval;l=self.line;p=self.path
        paths=[p("M 20 21 H 73 Q 81 22 84 33 V 67 Q 81 79 73 79 H 20 Q 10 75 10 65 V 35 Q 10 25 20 21 Z","metal","edge",1.7),
               o(76,50,12,29,"dim","edge",1.3),o(80,50,6,17,"inner","line",1.3),
               r(82,46,15,8,"warm","edge",.8),r(22,79,17,8,"dim"),r(61,79,17,8,"dim"),r(16,87,69,4,"metal")]
        for y in range(29,76,8):paths.append(l([(17,y),(66,y)],"edge",1.35,.8))
        paths.extend([r(40,12,25,10,"inner","edge",.9),l([(14,34),(14,65)],"line",1.7)])
        return paths
    def component(self,item,box,anchor=None):
        k=item["kind"];r=self.rect;o=self.oval;l=self.line;p=self.path;poly=self.poly
        if k=="native":
            label,view,paths=item["art"]
            e=self.c.vector("Deep Dive · "+label,*box,paths,view=view)
            self.c.enter(e,item["label"],dy=0,scale=1)
            return e
        if k in ("chip","core","memory","circuit","sensor","network","bus"):
            # Generic packages only: the center is one abstract functional
            # block, not fabricated cores, register counts or vendor die.
            if k=="memory":
                paths=[r(15,12,70,76,"metal"),r(25,22,50,56,"inner")]
                for x in (30,42,54,66):
                    for y in (30,44,58):paths.append(r(x,y,7,8,"dim","line",.45))
                for x in range(20,85,10):paths.append(l([(x,88),(x,96)],"warm",2))
            elif k=="bus":
                paths=[r(8,30,84,40,"inner")]
                for y in (40,50,60):paths.append(l([(11,y),(89,y)],"accent",2))
            elif k=="network":
                paths=[r(11,22,78,56,"metal"),r(17,30,66,13,"inner"),r(17,51,66,13,"inner")]
                for x in (24,40,56,72):paths.extend([r(x,34,8,5,"dim"),o(x+4,59,2,2,"accent","none",0)])
            else:
                paths=[r(16,16,68,68,"metal"),r(26,26,48,48,"inner","edge",1.25),r(35,35,30,30,"base","accent",1.8)]
                for j in range(22,80,9):paths.extend([l([(j,5),(j,16)],"warm",1.8),l([(j,84),(j,95)],"warm",1.8),l([(5,j),(16,j)],"warm",1.8),l([(84,j),(95,j)],"warm",1.8)])
                if k=="sensor":paths.extend([o(50,50,12,12,"dim","accent",1.5),o(50,50,5,5,"accent","none",0)])
        elif k=="transistor":
            # Conventional conceptual cross-section, not a node-specific
            # transistor structure; only terminals and gate geometry.
            paths=[r(12,55,76,31,"metal"),r(19,47,18,9,"dim"),r(63,47,18,9,"dim"),r(38,41,24,8,"warm"),
                   r(38,29,24,10,"inner"),l([(50,8),(50,29)],"accent",2),l([(28,47),(28,17)],"edge",2),l([(72,47),(72,17)],"edge",2)]
        elif k=="wafer":
            paths=[o(50,48,42,35,"inner","edge",1.5),o(50,48,36,29,"metal","line",.8)]
            for x in range(28,74,11):
                for y in range(28,70,10):
                    if ((x-50)/33)**2+((y-48)/27)**2<.8:paths.append(r(x-3,y-3,6,6,"dim","line",.4))
            paths.append(l([(36,80),(64,80)],"warm",2))
        elif k=="lens":
            paths=[p("M 50 5 Q 84 50 50 95 Q 16 50 50 5 Z","dim","edge",1.8,.75),
                   p("M 50 8 Q 65 50 50 92","none","accent",1.7,1)]
        elif k in ("light","signal","liquid","heat"):
            color="warm" if k in ("light","heat") else "accent"
            paths=[l([(8,50),(92,50)],color,3)]
            for y in (27,73):paths.append(l([(12,y),(88,y)],color,1.5,.62))
            if k=="signal":
                paths=[l([(6,60),(20,60),(20,31),(36,31),(36,60),(53,60),(53,31),(70,31),(70,60),(93,60)],color,3)]
            elif k=="liquid":paths=[p("M 10 38 Q 25 24 40 38 T 70 38 T 94 38 L 94 80 H 10 Z","dim","accent",1.2,.8)]
        elif k in ("gear","shaft","motor","turbine","pump","valve"):
            if k=="gear":
                pts=[]
                for i in range(48):
                    t=i*math.tau/48;rr=44 if i%4 in (1,2) else 36;pts.append((50+rr*math.cos(t),50+rr*math.sin(t)))
                paths=[poly(pts,"metal","edge",1.1),o(50,50,27,27,"inner"),o(50,50,9,9,"base","accent",1.3)]
                for i in range(6):
                    t=i*math.tau/6;paths.append(o(50+19*math.cos(t),50+19*math.sin(t),3,3,"dim"))
            elif k=="shaft":
                paths=[r(10,35,80,30,"metal"),o(90,50,8,15,"dim","edge",1),o(10,50,7,15,"inner"),l([(12,39),(83,39)],"edge",1.5)]
            elif k=="pump":
                paths=self.volute()+self.impeller()
            elif k=="turbine":
                paths=self.impeller()
            elif k=="motor":
                paths=self.motor_body()
            elif k=="valve":
                paths=[r(5,36,90,28,"inner"),poly([(25,30),(75,70),(75,30),(25,70)],"metal","edge",1.6),l([(50,32),(50,13)],"warm",3),r(36,8,28,7,"warm","none",0)]
            else:
                paths=[o(50,50,40,40,"metal","edge",1.5),o(50,50,31,31,"inner"),o(50,50,7,7,"warm","none",0)]
                for i in range(5):
                    t=i*math.tau/5;ux,uy=math.cos(t),math.sin(t);vx,vy=-uy,ux
                    paths.append(poly([(50+8*ux,50+8*uy),(50+30*ux+8*vx,50+30*uy+8*vy),(50+28*ux-3*vx,50+28*uy-3*vy)],"dim","edge",.65))
                if k=="pump":paths.extend([r(0,39,15,22,"dim"),r(39,0,22,15,"dim")])
        elif k=="pipe":
            paths=[r(4,27,92,46,"metal"),r(4,37,92,26,"inner","edge",.8),l([(4,50),(96,50)],"dim",1.2)]
        elif k=="reservoir":
            paths=[r(16,12,68,76,"inner","edge",2),p("M 18 53 Q 35 45 50 53 T 82 53 V 86 H 18 Z","dim","accent",1,.65),r(42,5,16,7,"metal"),r(42,88,16,7,"metal")]
        elif k in ("battery","magnet","coil"):
            if k=="battery":paths=[r(14,22,72,60,"inner","edge",2),r(86,42,9,16,"metal"),r(23,30,22,44,"dim"),l([(28,50),(40,50)],"warm",2.5),l([(34,44),(34,56)],"warm",2.5),l([(59,50),(72,50)],"accent",2.5)]
            elif k=="magnet":paths=[p("M 15 15 H 35 V 52 Q 35 68 50 68 Q 65 68 65 52 V 15 H 85 V 52 Q 85 89 50 89 Q 15 89 15 52 Z","metal","edge",1.5),r(15,15,20,18,"warm"),r(65,15,20,18,"accent")]
            else:paths=[r(8,34,84,32,"inner")]
            if k=="coil":
                for x in range(18,85,8):paths.append(o(x,50,5,24,"none","warm",2))
        elif k=="piston":
            paths=[r(23,8,54,84,"inner","edge",2),r(29,30,42,17,"metal","edge",1),r(45,47,10,42,"dim"),r(29,28,42,3,"warm","none",0)]
        elif k=="spring":
            paths=[l([(9,50),(17,30),(25,70),(33,30),(41,70),(49,30),(57,70),(65,30),(73,70),(81,30),(91,50)],"edge",3)]
        elif k=="filter":
            paths=[r(15,12,70,76,"inner","edge",1.5)]
            for x in range(24,83,9):paths.append(l([(x,18),(x,82)],"dim",1.4))
            for y in range(21,84,10):paths.append(l([(21,y),(79,y)],"edge",.7,.65))
        elif k in ("plant","root","stem","leaf"):
            green="#78B886";dark="#487C68";wood="#BB946D"
            if k=="root":
                paths=[p("M 50 4 Q 42 29 50 58 Q 44 78 49 95","none",wood,4)]
                for x,y in [(12,30),(83,42),(17,74),(80,83),(32,92)]:
                    paths.append(l([(50,y-18),(x,y)],wood,2.1));paths.append(l([(x,y),(x+(5 if x<50 else -5),y+9)],wood,1.1))
            elif k=="stem":
                paths=[r(41,5,18,90,dark,"edge",1),r(46,7,4,86,green,"none",0),r(53,7,3,86,"#BBDDB0","none",0)]
            elif k=="leaf":
                paths=[p("M 9 85 C 10 24 62 6 93 11 C 94 67 63 92 9 85 Z",green,dark,1.2,1),l([(8,92),(86,15)],"#C5E2AC",2)]
                for x,y in [(28,70),(42,53),(58,39),(72,24)]:paths.append(l([(x,y),(x-10,y-15)],"#C5E2AC",1.2))
            else:
                paths=[l([(50,92),(50,18)],dark,4),p("M 50 53 Q 14 14 5 41 Q 32 72 50 53 Z",green),p("M 50 69 Q 86 33 95 59 Q 72 85 50 69 Z",green),l([(50,91),(33,100)],wood,1.4),l([(50,91),(67,100)],wood,1.4)]
        elif k=="heart":
            # Anatomical silhouette, no unspoken chamber counts or flow
            # direction. Vessel junctions are illustrative.
            paths=[p("M 48 22 C 30 1 8 21 14 45 C 19 67 39 85 60 94 C 85 65 94 39 76 22 Q 62 9 48 22 Z","#B65C69","#E5A0A0",1.5,1),
                   p("M 47 21 L 45 5 H 56 L 59 23 M 67 22 L 75 5 H 85 L 78 28","none","#DDA4A1",5,1),
                   p("M 53 32 C 41 48 60 56 57 80","none","#F1B5A5",1.5,.65)]
        elif k=="lungs":
            paths=[p("M 47 25 Q 30 5 18 28 Q 2 56 15 86 Q 35 97 46 75 Z","#A37B88","#D3A8A8",1.3,1),p("M 53 25 Q 70 5 82 28 Q 98 56 85 86 Q 65 97 54 75 Z","#A37B88","#D3A8A8",1.3,1),l([(50,4),(50,36),(29,54),(23,71)],"edge",3),l([(50,36),(71,54),(77,71)],"edge",3)]
        elif k=="vessel":
            paths=[r(6,25,88,50,"#A15F70","#D09CA3",1.5),r(6,37,88,26,"#663E50","none",0)]
        elif k=="blood":
            paths=[o(50,50,36,36,"#B35C6A","#DC9B9C",1.6),o(50,50,18,12,"#713F50","none",0)]
        elif k=="cell":
            paths=[o(50,50,43,38,"#4A867F","#A9D4BF",1.8),o(50,50,16,16,"#8B739D","#B6A0CC",1.3)]
            for x,y in [(22,39),(65,28),(72,67),(37,73)]:paths.append(o(x,y,5,3,"#B9D8BC","none",0))
        elif k=="stomach":
            paths=[p("M 38 4 H 54 V 30 Q 91 9 90 52 Q 92 91 48 94 Q 13 91 15 67 Q 16 45 38 49 Z","#AF7E8B","#D9B0AF",1.5,1),p("M 47 24 Q 30 68 53 80","none","#E1C3BE",1.2,.65)]
        elif k=="soil":
            paths=[r(5,30,90,60,"#85694E","#B89A70",1.3),r(5,31,90,15,"#A58B69","none",0)]
            for x,y in [(15,55),(35,71),(60,58),(81,77)]:paths.append(o(x,y,3,2,"#C3AE84","none",0))
        elif k in ("cloud","rain","river","ocean","sun"):
            if k=="sun":
                paths=[o(50,50,24,24,"warm","edge",1)]
                for j in range(12):
                    t=j*math.tau/12;paths.append(l([(50+29*math.cos(t),50+29*math.sin(t)),(50+42*math.cos(t),50+42*math.sin(t))],"warm",2))
            elif k in ("cloud","rain"):
                paths=[o(x,y,rx,ry,"#ABC5D0","none",0) for x,y,rx,ry in [(29,48,23,15),(48,35,26,22),(73,47,23,17)]]
                if k=="rain":
                    for x in (24,43,62,81):paths.append(l([(x,66),(x-4,88)],"accent",2.2))
            else:
                paths=[p("M 2 39 Q 24 20 50 40 T 98 35 V 92 H 2 Z","dim","accent",1.3,.9)]
                for y in (52,67,81):paths.append(p(f"M 4 {y} Q 30 {y-7} 52 {y} T 98 {y}","none","edge",1.2,.65))
        elif k=="layer":
            paths=[poly([(10,34),(65,15),(90,38),(35,57)],"dim","edge"),poly([(10,34),(35,57),(35,72),(10,49)],"inner"),poly([(35,57),(90,38),(90,53),(35,72)],"metal")]
        else:return None
        e=self.vector(item["label"]+" · schematic",box,paths,anchor or item["label"])
        # Only the explicitly rotating wheel/gear/impeller owns rotation.
        # Never spin the pump or motor casing like a decorative icon.
        if k in ("turbine","gear"):
            action=re.search(r"\b(?:spins?|rotates?|turns?)\b",self.c.s["caption"],re.I)
            if action:
                _,a,b=self.c.onset(action.group(0));e["motionTracks"]["rotation"]=self.c.track([(0,0,"hold"),(a,0,"smooth"),(b,45,"hold"),(self.c.d,45,"hold")])
        return e
    def label(self,item,x,y,w,h=7):
        # Technical symbols require identity because e.g. a generic chip
        # and memory package cannot communicate their functional roles.
        if item["kind"]=="native" or item["kind"] in ("plant","leaf","root","flower","cloud","rain","river","ocean","sun"):return None
        e=self.c.text("Deep Dive component identity",item["label"],x,y,w,h,46,True,self.p["white"],True,anchor=item["label"],maxlines=2)
        if e:e["textAlign"]="center" if self.c.wide else "left"
        return e
    def connector(self,a,b,anchor,pulse=False):
        # Actual source-directed endpoints. Draw the orthogonal segment
        # in full-frame normalized coordinates; separate travel marker
        # gives the narrated flow without decorating unrelated nodes.
        x0,y0=a;x1,y1=b;dx=x1-x0;dy=y1-y0
        if abs(dx)<.01 and abs(dy)<.01:return
        length=math.hypot(dx,dy);ux=dx/length;uy=dy/length
        tip=(x1,y1);base=(x1-ux*2.3,y1-uy*2.3);px=-uy*1.4;py=ux*1.4
        # Native SVG uses aspect-preserving viewBox fit: express the
        # normalized stage coordinates in its matching aspect space.
        ratio=self.c.w/self.c.h
        fit=lambda pt:(pt[0]*ratio,pt[1])
        paths=[self.line([fit(a),fit(b)],"accent",.55),self.poly([fit(tip),fit((base[0]+px,base[1]+py)),fit((base[0]-px,base[1]-py))],"accent","none",0)]
        e=self.c.vector("Deep Dive · Narrated connection",0,0,100,100,paths,view=(0,0,100*ratio,100))
        self.c.enter(e,anchor,dy=0,scale=1)
        if pulse:
            dw=1.4;dh=dw*ratio
            dot=self.c.shape("Deep Dive · flow marker",x0-dw/2,y0-dh/2,dw,dh,self.p["warm"],"circle")
            meta,start,end=self.c.onset(anchor);dot.update(meta)
            end=min(self.c.d,max(end,start+.3));hold=min(self.c.d,end+.10)
            dot["motionTracks"]={"x":self.c.track([(0,x0-dw/2,"hold"),(start,x0-dw/2,"smooth"),(end,x1-dw/2,"hold")]),"y":self.c.track([(0,y0-dh/2,"hold"),(start,y0-dh/2,"smooth"),(end,y1-dh/2,"hold")]),"opacity":self.c.track([(0,0,"hold"),(start,0,"smooth"),(min(end,start+.08),1,"hold"),(end,1,"smooth"),(hold,0,"hold")])}
    def field(self):
        # Shared technical drafting field; no arbitrary per-object cards.
        # A stage-aspect viewBox keeps the subtle grid square in pixels.
        ratio=self.c.w/self.c.h;W=100*ratio;H=82
        paths=[]
        grid=[];pitch=6.0
        x=pitch
        while x<W:grid.append(f"M {x:.3f} 3 V {H-3}");x+=pitch
        y=pitch
        while y<H:grid.append(f"M 3 {y:.3f} H {W-3:.3f}");y+=pitch
        if grid:paths.append(self.path(" ".join(grid),"none","#61819B",.10,.23))
        # Open corner guides, not a grid that asserts measured values.
        corners=[[(3,12),(3,3),(12,3)],[(W-12,3),(W-3,3),(W-3,12)],[(3,H-12),(3,H-3),(12,H-3)],[(W-12,H-3),(W-3,H-3),(W-3,H-12)]]
        for points in corners:paths.append(self.line(points,"line",.35,.7))
        self.c.vector("Deep Dive · shared drafting field",0,0,100,82,paths,view=(0,0,W,H))
    def optical_focus(self,items,text):
        # One physically interpretable ray diagram: parallel incoming
        # light converges after the lens onto the narrated target. No
        # invented focal length, wavelength, equipment brand or aperture.
        lens=next(i for i in items if i["kind"]=="lens")
        target=next(i for i in items if i["kind"] in ("wafer","sensor"))
        wide=self.c.wide;ratio=self.c.w/self.c.h
        # Portrait transposes the optical axis while keeping each
        # editable part and callout in its own source-linked position.
        transform=lambda x,y:(x,y) if wide else (y,x*.72+6)
        def pt(x,y):
            u,v=transform(x,y);return (u*ratio,v)
        rays=[]
        for y in (27,36,45,54,63):
            rays.append(self.line([pt(7,y),pt(45,y),pt(84,45)],"accent",.48,.88))
        rays.append(self.line([pt(5,45),pt(91,45)],"line",.23,.65))
        e=self.c.vector("Deep Dive · optical ray convergence",0,0,100,100,rays,view=(0,0,100*ratio,100))
        self.c.enter(e,"focuses" if "focuses" in text.lower() else "focus",dy=0,scale=1)
        # Lens is deliberately drawn in axis view, rather than a generic
        # camera icon. Target is a broad, thin surface normal to the beam.
        if wide:
            self.component(lens,(38,17,14,56));self.label(lens,30,75,30,7)
            self.vector(target["label"]+" · receiving plane",(82,20,7,50),[self.rect(42,5,16,90,"dim","edge",1.5)],target["label"])
            self.label(target,71,75,25,7)
        else:
            self.vector(lens["label"]+" · axis cross-section",(17,34,56,10),[self.path("M 5 50 Q 50 12 95 50 Q 50 88 5 50 Z","dim","edge",1.5,.72)],lens["label"])
            self.label(lens,70,33,25,9)
            self.vector(target["label"]+" · receiving plane",(25,63,42,8),[self.rect(5,40,90,20,"dim","edge",1.5)],target["label"])
            self.label(target,70,63,25,9)
    def rotor_cutaway(self,items,text):
        parts={i["kind"]:i for i in items};pump=parts["pump"];rotor=parts["turbine"]
        wide=self.c.wide
        # Pixel-square viewBox fitted in one centered hero lane, so the
        # physical casing, vane ring and shaft end really coincide.
        box=(24,5,52,72) if wide else (8,15,84,57)
        x,y,w,h=box;ratio=self.c.w/self.c.h
        fitw=min(w,h/ratio);fith=min(h,w*ratio);cx=x+w/2;cy=y+h/2
        self.vector("Pump volute casing · sectional schematic",box,self.volute(),pump["label"])
        iw=fitw*.67;ih=fith*.67
        rotor_layer=self.vector("Impeller · curved vanes",(cx-iw/2,cy-ih/2,iw,ih),self.impeller(),rotor["label"])
        if "shaft" in parts:
            shaft=parts["shaft"];sw=fitw*.19;sh=fith*.19
            self.vector("Shaft end · hub section",(cx-sw/2,cy-sh/2,sw,sh),[self.oval(50,50,44,44,"dim","edge",1.6),self.oval(50,50,28,28,"warm","line",1.3),self.oval(50,50,10,10,"inner","none",0)],shaft["label"])
        def callout(item,start,end,label_box):
            rr=self.c.w/self.c.h
            transform=lambda pt:(pt[0]*rr,pt[1])
            self.c.vector("Deep Dive · "+item["label"]+" leader",0,0,100,100,[self.line([transform(start),transform(end)],"edge",.4,.82)],view=(0,0,100*rr,100))
            self.label(item,*label_box)
        if wide:
            callout(pump,(cx-fitw*.41,cy-fitw*.15),(12,22),(5,14,24,8))
            callout(rotor,(cx+fitw*.24,cy-fith*.16),(84,30),(72,20,24,8))
            if "shaft" in parts:callout(parts["shaft"],(cx,cy),(85,65),(72,65,24,8))
        else:
            callout(pump,(cx-fitw*.35,cy-fith*.20),(17,10),(3,2,40,8))
            callout(rotor,(cx+fitw*.24,cy-fith*.18),(80,10),(54,2,43,8))
            if "shaft" in parts:callout(parts["shaft"],(cx,cy),(81,73),(55,72,42,8))
    def layout(self,items,text,relation):
        n=len(items);wide=self.c.wide;self.field()
        if relation=="optical":self.optical_focus(items,text);return
        if relation=="contains" and {"pump","turbine"}.issubset({i["kind"] for i in items}) and set(i["kind"] for i in items).issubset({"pump","turbine","shaft"}):
            self.rotor_cutaway(items,text);return
        # Architecture and physical flow are expressed with different
        # arrangements. The diagram does not claim exact device layout.
        if relation=="contains" and n>1:
            root=items[0];children=items[1:]
            rx,ry,rw,rh=(8,10,84,68)
            # Full-stage aspect-correct enclosure, with a shared die
            # plane only for narrated chip architecture. The symbolic
            # pins do not imply a physical pin count.
            ratio=self.c.w*rw/(self.c.h*rh);W=100*ratio
            paths=[self.rect(2,2,W-4,96,"base","edge",1.1),self.rect(6,7,W-12,86,"inner","line",.7)]
            if root["kind"]=="chip":
                for x in range(12,int(W-10),12):
                    paths.extend([self.line([(x,0),(x,7)],"warm",1.5),self.line([(x,93),(x,100)],"warm",1.5)])
            e=self.c.vector("Deep Dive · Narrated outer structure",rx,ry,rw,rh,paths,view=(0,0,W,100))
            self.c.enter(e,root["label"],dy=0,scale=1)
            self.label(root,12,12,76,8)
            cells=len(children);cols=min(cells,3 if wide else 2);rows=math.ceil(cells/cols)
            width=(74-3*(cols-1))/cols;height=(49-3*(rows-1))/rows
            for j,item in enumerate(children):
                x=13+(j%cols)*(width+3);y=24+(j//cols)*(height+3)
                self.component(item,(x,y,width,height-8));self.label(item,x,y+height-8,width,7)
            return
        # 2–4 components per row where legible; portrait stacks them.
        horizontal=wide or (relation=="comparison" and n==2)
        if horizontal:
            gap=7 if n<4 else 5;w=(88-gap*(n-1))/n
            boxes=[(6+j*(w+gap),19,w,49) for j in range(n)]
        else:
            gap=4;h=(72-gap*(n-1))/n
            boxes=[(8,7+j*(h+gap),49,h) for j in range(n)]
        if relation=="flow":
            # Shared continuous drafting circuit rather than standalone
            # cards. Connect actual visible component silhouettes,
            # accounting for the square native viewBox's meet geometry.
            ratio=self.c.w/self.c.h
            for i in range(len(boxes)-1):
                a=boxes[i];b=boxes[i+1]
                segment=text[items[i]["end"]:items[i+1]["start"]]
                marker=REL.search(segment)
                if not marker:continue
                anchor=marker.group(0)
                ax,ay=a[0]+a[2]/2,a[1]+a[3]/2;bx,by=b[0]+b[2]/2,b[1]+b[3]/2
                aw=min(a[2],a[3]/ratio);bw=min(b[2],b[3]/ratio)
                ah=min(a[3],a[2]*ratio);bh=min(b[3],b[2]*ratio)
                start=(ax+aw*.32,ay) if horizontal else (ax,ay+ah*.32)
                end=(bx-bw*.40,by) if horizontal else (bx,by-bh*.40)
                # A 'from' clause reverses only when it explicitly places
                # the next subject as source. Avoid invented reverse paths.
                if anchor.lower()=="from":start,end=end,start
                self.connector(start,end,anchor,bool(FLOW.search(text)))
        for item,box in zip(items,boxes):
            self.component(item,box)
            x,y,w,h=box
            if horizontal:self.label(item,x,y+h+.5,w,7)
            else:self.label(item,63,y+h*.35,31,10)

def compose(comp, quantities, requests=(), painter=None):
    text=comp.s["caption"]
    if NEGATION.search(text) or quantities:return False
    # Safety boundary: do not assemble or explain weapon mechanisms
    # through otherwise ordinary component vocabulary.
    if re.search(r"\b(?:guns?|firearms?|rifles?|pistols?|shotguns?|ammunition|bullets?|missiles?|bombs?|grenades?|weapons?)\b",text,re.I):return False
    items=source_components(text)
    # General topic path: established Python-native artists are reusable
    # in the same source-driven diagram layout. Existing factual evidence
    # remains the actual visual identity, not a fabricated block.
    if painter:
        for req in requests:
            anchor=req.get("sourceText","");m=re.search(re.escape(anchor),text,re.I)
            if not m or any(i["start"]>=m.start() and i["end"]<=m.end() for i in items):continue
            art=painter(req,text)
            if art:items.append({"kind":"native","label":req["subject"],"start":m.start(),"end":m.end(),"art":art})
        items.sort(key=lambda i:i["start"])
    if not items or not any(i["kind"] in TECHNICAL or i["kind"]=="native" for i in items):return False
    # Unqualified mentions alone only warrant a single conventional
    # schematic. Multiple devices do not authorize an invented data path.
    if COMPARE.search(text) and len(items)>1:relation="comparison"
    elif re.search(r"\bfocus(?:es|ed|ing)?\b",text,re.I) and any(i["kind"]=="lens" for i in items) and any(i["kind"] in ("wafer","sensor") for i in items) and any(i["kind"]=="light" for i in items):relation="optical"
    elif CONTAINS.search(text) and len(items)>1:relation="contains"
    elif REL.search(text) and len(items)>1:relation="flow"
    else:relation="standalone"
    if relation=="flow":
        # Data, photons or liquid are the carried substance, not an
        # additional appliance in a directed chain of technical nodes.
        # The animated marker represents that carrier between real nodes.
        nodes=[i for i in items if i["kind"] in TECHNICAL or i["kind"]=="native"]
        if len(nodes)>=2 and FLOW.search(text):items=nodes
    if relation=="standalone" and len(items)>1:
        if re.search(r"\b(?:beside|next to|above|below|with|and|along|near|by)\b",text,re.I):relation="relation"
        else:return False
    if relation!="contains" and len(items)>(4 if comp.wide else 3):return False
    if all(i["kind"] in ("memory","core","network","chip") for i in items) and not re.search(r"\b(?:computer|electronic|digital|cpu|gpu|processor|transistor|semiconductor|cache|ram|server|memory chip|chipset)\b",text,re.I):return False
    if relation=="contains" and re.search(r"\b(?:inside|within|mounted on|stacked on)\b",text,re.I) and not re.search(r"\b(?:contains?|consists? of|made of|includes?|comprises?)\b",text,re.I):
        items=list(reversed(items))
    comp.bg="#101D2A";comp.fg="#E7F0EC";comp.accent="#69D4E1";comp.mute="#91A6B6";comp.grid="#23394C";comp.layout="deep-dive"
    Diagram(comp).layout(items,text,relation)
    return bool(comp.layers)
