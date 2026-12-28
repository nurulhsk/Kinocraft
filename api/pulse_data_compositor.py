"""Private typed evidence compositor. No raw narration or asset retrieval.
Geometry is declarative editable native path parts, with separate text layers.
No inferred evidence; numerical coordinates represent only supplied values.
"""
from decimal import Decimal, InvalidOperation
from collections import defaultdict, deque
import math, hashlib, json, unicodedata

class Unsupported(ValueError): pass
def need(c,m):
    if not c: raise Unsupported(m)
def atom(v):
    need(isinstance(v,str) and bool(v.strip()) and len(v)<=64 and not any(ord(q)<32 for q in v), "invalid source label")
    return v.strip()
def num(v):
    need(isinstance(v,(int,float,str)) and not isinstance(v,bool),"invalid value")
    try:d=Decimal(str(v))
    except InvalidOperation:raise Unsupported("invalid value")
    need(d.is_finite() and abs(d)<=Decimal("1e15") and (d==0 or abs(d)>=Decimal("1e-12")),"unrepresentable value")
    need(len(d.as_tuple().digits)<=24,"excess numeric precision")
    return d
def fmt(n):return format(round(float(n),4),".4f").rstrip("0").rstrip(".") or "0"
def value_text(n,u):
    s=format(n,'f')
    if '.' in s:s=s.rstrip('0').rstrip('.')
    return s+(" "+u if u else "")
def path(d,fill="none",stroke="none",width=0,opacity=1):
    return dict(d=d,fill=fill,stroke=stroke,strokeWidth=width,opacity=opacity)
def xy(x,y):return fmt(x)+" "+fmt(y)
def rect(x,y,w,h):return "M "+xy(x,y)+" L "+xy(x+w,y)+" L "+xy(x+w,y+h)+" L "+xy(x,y+h)+" Z"
def line(*points):return "M "+" L ".join(xy(*p) for p in points)
def circle(x,y,r):return "M "+xy(x-r,y)+" A "+fmt(r)+" "+fmt(r)+" 0 1 0 "+xy(x+r,y)+" A "+fmt(r)+" "+fmt(r)+" 0 1 0 "+xy(x-r,y)+" Z"
PALETTE=("#76C4B5","#E7AC72","#9AB2E3","#D6BBD8","#A4BF77","#D0C28C")
INK="#E7EDE9";MUTED="#9CB3B6";RULE="#467078";PANEL="#29474E"
def span(t):
    return sum(.92 if unicodedata.east_asian_width(c) in ("F","W") else .77 for c in t)
def fit(t,w,pref,low=10):
    size=min(pref,w/max(1,span(t)))
    need(size>=low,"label cannot fit without tiny text")
    return round(size,2)

class Frame:
    def __init__(self,aspect,kind):
        need(aspect in ("16:9","9:16","1:1","4:5"),"unsupported aspect")
        self.W,self.H={"16:9":(480,270),"9:16":(270,480),"1:1":(360,360),"4:5":(320,400)}[aspect]
        self.parts=[];self.labels=[];self.geometry=[];self.kind=kind;self.aspect=aspect
        self.m=22 if self.W>=360 else 16
    def part(self,id,role,paths):
        need(id not in {p["id"] for p in self.parts},"duplicate part")
        self.parts.append(dict(id=id,role=role,objectIdentityId="diagram:"+id,partId=id,viewBox=[0,0,self.W,self.H],placement=dict(x=0,y=0,width=self.W,height=self.H),paths=paths,pivot=None))
    def text(self,id,t,x,y,w,h,preferred=16,align="left",color=INK):
        need(x>=0 and y>=0 and x+w<=self.W+1e-5 and y+h<=self.H+1e-5 and w>0 and h>0,"label bounds")
        size=fit(t,w,min(preferred,h*.72))
        self.labels.append(dict(id=id,role="source-label",text=t,placement=dict(x=x,y=y,width=w,height=h),fontSize=size,fontFamily="sans-serif",align=align,color=color))
    def arrow(self,id,pts,color=RULE,width=2):
        a,b=pts[-2:];dx=b[0]-a[0];dy=b[1]-a[1];l=math.hypot(dx,dy);need(l>8,"short arrow")
        u=(dx/l,dy/l);v=(-u[1],u[0]);r=6
        q=(b[0]-u[0]*r+v[0]*r*.55,b[1]-u[1]*r+v[1]*r*.55)
        z=(b[0]-u[0]*r-v[0]*r*.55,b[1]-u[1]*r-v[1]*r*.55)
        self.part(id,"relationship",[path(line(*pts),stroke=color,width=width),path(line(q,b,z)+" Z",fill=color)])
    def out(self,descriptor,treatment):
        core=dict(kind=self.kind,aspect=self.aspect,viewBox=[0,0,self.W,self.H],parts=self.parts,labels=self.labels,geometry=self.geometry,treatment=treatment,sourceDescriptor=descriptor,basis="explicit typed source data; schematic geometry; not authenticated evidence")
        core["compositionSignature"]=hashlib.sha256(json.dumps(core,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
        return core

def rows(d,key="items",min_n=2,max_n=6):
    v=d.get(key);need(isinstance(v,list) and min_n<=len(v)<=max_n,"invalid item count")
    out=[]
    for i,r in enumerate(v):
        need(isinstance(r,dict),"invalid item")
        name=atom(r.get("label"));id=atom(r.get("id",name))
        out.append((id,name,r))
    need(len({a for a,_,_ in out})==len(out),"duplicate item ID")
    return out
def numeric(d,min_n=2,max_n=6):
    u=d.get("unit","");need(isinstance(u,str) and len(u)<=12 and not any(ord(x)<32 for x in u),"invalid unit")
    v=[]
    for id,t,r in rows(d,min_n=min_n,max_n=max_n):
        need(r.get("unit",u)==u,"incompatible units")
        v.append((id,t,num(r.get("value"))))
    return v,u

def compare(f,d):
    v,u=numeric(d)
    if f.kind=="rank":v=sorted(v,key=lambda a:a[2],reverse=d.get("order","descending")=="descending");need(d.get("order","descending") in ("ascending","descending"),"invalid rank order")
    # Single common zero-based quantitative coordinate, including signed values.
    lo=min(Decimal(0),*(q for _,_,q in v));hi=max(Decimal(0),*(q for _,_,q in v));den=hi-lo or Decimal(1)
    m=f.m; W=f.W; H=f.H
    # Wide: stacked horizontal bars and label/value lanes. Portrait: each row owns text above bar.
    narrow=W<340;top=m;rh=(H-2*m)/len(v)
    labelw=min(W*.42,max(86,max(span(t) for _,t,_ in v)*12+4)) if not narrow else 0
    x0=m+(labelw+9 if not narrow else 0);x1=W-m;zero=x0+(x1-x0)*float(-lo/den)
    for i,(id,t,q) in enumerate(v):
        y=top+i*rh;bh=min(18,rh*.28);bar_y=y+rh*.63 if narrow else y+rh*.53
        text=value_text(q,u);vw=max(48,span(text)*13+4)
        if narrow:
            need(vw<W-2*m-55,"value too long")
            f.text("label/"+id,t,m,y,W-2*m-vw-5,rh*.37,17);f.text("value/"+id,text,W-m-vw,y,vw,rh*.37,17,"right")
        else:
            f.text("label/"+id,t,m,y+rh*.15,labelw,rh*.7,15)
            f.text("value/"+id,text,x0,y,max(1,x1-x0),rh*.35,15,"right")
        end=x0+(x1-x0)*float((q-lo)/den)
        f.part("axis/"+id,"zero-reference",[path(line((zero,bar_y-3),(zero,bar_y+bh+3)),stroke=MUTED,width=1.3),path(line((x0,bar_y+bh/2),(x1,bar_y+bh/2)),stroke=RULE,width=1,opacity=.45)])
        need(q==0 or abs(end-zero)>=1,"nonzero value below one native pixel")
        if q!=0:f.part("measure/"+id,"quantitative-bar",[path(rect(min(zero,end),bar_y,abs(end-zero),bh),PALETTE[i%len(PALETTE)])])
        else:f.part("measure/"+id,"zero-value",[path(circle(zero,bar_y+bh/2,3),PALETTE[i%len(PALETTE)])])
        f.geometry.append(dict(id=id,value=str(q),zero=zero,end=end,unit=u,scaleDomain=[str(lo),str(hi)]))
    return f.out(d,"ordered-zero-based-bars" if f.kind=="rank" else "signed-zero-based-bars")

def proportion(f,d):
    v,u=numeric(d,2,5);need(all(q>=0 for _,_,q in v),"negative proportion")
    total=sum(q for _,_,q in v);need(total>0,"empty proportion")
    if "total" in d:need(num(d["total"])==total,"incomplete/inconsistent explicit total")
    W,H,m=f.W,f.H,f.m;cx=m;cy=H*.18;gw=W-2*m;gh=min(42,H*.13)
    for i,(id,t,q) in enumerate(v):
        a=float(sum(k for _,_,k in v[:i])/total);b=float(q/total);x=cx+a*gw;w=b*gw
        need(q==0 or w>=1,"nonzero proportion below one native pixel")
        if w>0:f.part("slice/"+id,"proportion-segment",[path(rect(x,cy,w,gh),PALETTE[i])])
        f.geometry.append(dict(id=id,value=str(q),total=str(total),fraction=str(q/total),x=x,width=w,unit=u))
    y=cy+gh+14;rh=(H-m-y)/len(v)
    for i,(id,t,q) in enumerate(v):
        h=min(rh,34);f.part("legend/"+id,"category-key",[path(rect(m,y+i*rh+4,9,9),PALETTE[i])])
        text=value_text(q,u);vw=max(52,span(text)*13+2);need(W-2*m-19-vw>24,"value too long")
        f.text("label/"+id,t,m+16,y+i*rh,W-2*m-19-vw,h,16)
        f.text("value/"+id,text,W-m-vw,y+i*rh,vw,h,16,"right")
    return f.out(d,"single-partition-with-exact-value-legend")

def timeseries(f,d):
    v,u=numeric(d,2,6);source=d["items"];xs=[num(r.get("time")) for r in source]
    need(all(a<b for a,b in zip(xs,xs[1:])),"strict chronological time required")
    ys=[q for _,_,q in v];lo=min(ys);hi=max(ys);span_y=hi-lo or Decimal(1)
    W,H,m=f.W,f.H,f.m;x0=m+5;x1=W-m-5;y0=m+30;y1=H*.50 if W<340 else H*.55
    points=[(x0+(x1-x0)*float((x-xs[0])/(xs[-1]-xs[0])),(y0+y1)/2 if hi==lo else y1-(y1-y0)*float((q-lo)/span_y)) for x,q in zip(xs,ys)]
    need(all(b[0]-a[0]>=9 for a,b in zip(points,points[1:])),"time observations too close for distinct plotted points")
    f.part("trend","observed-point-connection",[path(line(*points),stroke=PALETTE[0],width=3)])
    for i,((id,t,q),(x,y)) in enumerate(zip(v,points)):
        f.part("point/"+id,"observed-value",[path(circle(x,y,4),INK,PALETTE[0],1.6)])
        f.geometry.append(dict(id=id,time=str(xs[i]),value=str(q),point=[x,y],timeDomain=[str(xs[0]),str(xs[-1])],observedValueDomain=[str(lo),str(hi)]))
    # Values and explicit period labels in legible rows; avoid overlapping close time points.
    top=y1+22;rh=(H-m-top)/len(v)
    for i,(id,t,q) in enumerate(v):
        text=value_text(q,u);vw=max(52,span(text)*12+2)
        f.text("label/"+id,t,m,top+i*rh,W-2*m-vw-8,rh,14)
        f.text("value/"+id,text,W-m-vw,top+i*rh,vw,rh,14,"right")
    # No guessed tick marks or intermediate values; line only connects observations.
    return f.out(d,"time-proportional-observed-line")

def qualitative(f,d):
    v=rows(d,min_n=1,max_n=5);m=f.m;W=f.W;H=f.H;rh=(H-2*m)/len(v)
    for i,(id,t,r) in enumerate(v):
        direction=r.get("direction");need(direction in ("increase","decrease","unchanged"),"explicit direction needed")
        x=W*.68;y=m+i*rh+rh*.5;w=min(90,W*.27);h=min(25,rh*.26)
        f.text("label/"+id,t,m,m+i*rh,W*.56-m,rh,17)
        pts=[(x-w/2,y+h),(x+w/2,y-h)] if direction=="increase" else [(x-w/2,y-h),(x+w/2,y+h)] if direction=="decrease" else [(x-w/2,y),(x+w/2,y)]
        if direction=="unchanged":f.part("direction/"+id,"qualitative-unchanged",[path(line(*pts),stroke=MUTED,width=4),path(circle(*pts[0],3),MUTED),path(circle(*pts[1],3),MUTED)])
        else:f.arrow("direction/"+id,pts,PALETTE[0] if direction=="increase" else PALETTE[1],3)
        f.geometry.append(dict(id=id,direction=direction,values=None))
    return f.out(d,"nonquantitative-direction-symbols")

def flow(f,d):
    v=rows(d,"nodes",2,6);ids=[i for i,_,_ in v]; names={i:t for i,t,_ in v};edges=d.get("edges")
    need(isinstance(edges,list) and 1<=len(edges)<=8,"explicit edges required")
    adj=defaultdict(list);degree={i:0 for i in ids};seen=set()
    for e in edges:
        need(isinstance(e,dict),"invalid edge");a,b=e.get("from"),e.get("to")
        need(a in degree and b in degree and a!=b and (a,b) not in seen,"invalid edge")
        need(e.get("label") in (None,""),"edge-label layout unsupported; do not silently discard")
        seen.add((a,b));adj[a].append(b);degree[b]+=1
    need(all(i in {x for e in seen for x in e} for i in ids),"isolated node")
    q=deque(i for i in ids if degree[i]==0);level={i:0 for i in ids};visited=[]
    while q:
        a=q.popleft();visited.append(a)
        for b in adj[a]:
            level[b]=max(level[b],level[a]+1);degree[b]-=1
            if degree[b]==0:q.append(b)
    need(len(visited)==len(ids),"cycles not supported")
    groups=defaultdict(list)
    for i in ids:groups[level[i]].append(i)
    need(max(map(len,groups.values()))<=3,"branch too wide")
    # Only adjacent-layer edges to avoid crossings through unrelated intervening boxes.
    need(all(level[b]==level[a]+1 for a,b in seen),"long cross-level edge not safely routable")
    W,H,m=f.W,f.H,f.m;vertical=H>=W;major=H if vertical else W;minor=W if vertical else H
    levels=max(level.values())+1;cell=(major-2*m)/levels;nodeMajor=min(72 if vertical else 110,cell*.66)
    need(cell-nodeMajor>14,"insufficient connector space")
    boxes={}
    for k,group in groups.items():
        c=(minor-2*m)/len(group);nodeMinor=min(150 if vertical else 62,c*.78)
        for j,i in enumerate(group):
            a=m+cell*(k+.5)-nodeMajor/2;b=m+c*(j+.5)-nodeMinor/2
            boxes[i]=(b,a,nodeMinor,nodeMajor) if vertical else (a,b,nodeMajor,nodeMinor)
    # A shared junction is valid only when the source graph shares an endpoint.
    # Each gap uses a common orthogonal lane. Reject a disjoint pair whose
    # interval touches/overlaps; otherwise paths could visually merge or cross.
    for a,b in seen:
        for c,e in seen:
            if level[a]!=level[c] or a==c or b==e:continue
            def lateral(i):
                x,y,w,h=boxes[i];return x+w/2 if vertical else y+h/2
            u=sorted((lateral(a),lateral(b)));v=sorted((lateral(c),lateral(e)))
            need(max(u[0],v[0])>min(u[1],v[1])+2,"ambiguous intersecting flow routes")
    # Render route segments behind nodes; reject crossing edges within same level gap.
    for a,b in sorted(seen):
        x,y,w,h=boxes[a];X,Y,Wb,Hb=boxes[b]
        if vertical: A=(x+w/2,y+h);B=(X+Wb/2,Y);mid=(A[1]+B[1])/2;pts=[A,(A[0],mid),(B[0],mid),B]
        else:A=(x+w,y+h/2);B=(X,Y+Hb/2);mid=(A[0]+B[0])/2;pts=[A,(mid,A[1]),(mid,B[1]),B]
        pts=[p for j,p in enumerate(pts) if j==0 or p!=pts[j-1]]
        f.arrow("edge/"+a+"/"+b,pts,PALETTE[0],1.8);f.geometry.append(dict(**{"from":a,"to":b},route=pts))
    for i in ids:
        x,y,w,h=boxes[i];f.part("node/"+i,"source-node",[path(rect(x,y,w,h),PANEL,PALETTE[0],1.6)])
        f.text("label/"+i,names[i],x+5,y+4,w-10,h-8,15,"center")
    return f.out(d,"layered-explicit-directed-graph")

def compose(descriptor,aspect="16:9"):
    need(isinstance(descriptor,dict),"typed descriptor required")
    kind=descriptor.get("kind");need(isinstance(kind,str),"invalid kind");fn={"comparison":compare,"rank":compare,"proportion":proportion,"timeseries":timeseries,"qualitative":qualitative,"flow":flow}.get(kind)
    need(fn is not None,"unsupported chart kind")
    return fn(Frame(aspect,kind),descriptor)
