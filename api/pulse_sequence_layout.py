"""Coupled world geometry, label boxes, port routing, editorial framing.
All coordinates normalized to the native canvas. No added subject or
relationship. World positions are invariant within a typed narrative run;
a deterministic camera frame may widen at source-owned object reveals.
"""
from itertools import product
from math import hypot
def overlap(a,b,eps=.01):
    return min(a[0]+a[2],b[0]+b[2])-max(a[0],b[0])>eps and min(a[1]+a[3],b[1]+b[3])-max(a[1],b[1])>eps
def pad(b,p=.65):return b[0]-p,b[1]-p,b[2]+2*p,b[3]+2*p
def inside(b,lim=(1,1,98,82)):
    x,y,w,h=b;X,Y,W,H=lim
    return x>=X-.001 and y>=Y-.001 and x+w<=X+W+.001 and y+h<=Y+H+.001
def segment_hits(a,b,rect,padding=0):
    l,t,w,h=pad(rect,padding);r=l+w;d=t+h
    if abs(a[0]-b[0])<1e-7:return l+1e-7<a[0]<r-1e-7 and min(max(a[1],b[1]),d)-max(min(a[1],b[1]),t)>1e-7
    if abs(a[1]-b[1])<1e-7:return t+1e-7<a[1]<d-1e-7 and min(max(a[0],b[0]),r)-max(min(a[0],b[0]),l)>1e-7
    raise ValueError('nonorthogonal route')
def path_hits(pts,box,padding=.7):return any(segment_hits(a,b,box,padding) for a,b in zip(pts,pts[1:]))
def grids(comp,n):
    def row(count,y,h,reverse=False):
        w=94/count;z=[(3+i*w,y,w-4,h) for i in range(count)]
        return list(reversed(z)) if reverse else z
    if comp.wide:
        yield row(n,5,73)
        if n>=3:yield row((n+1)//2,3,37)+row(n//2,44,37,True)
        if n>=4:yield row(2,3,37)+row(n-2,44,37,True)
    else:
        if n==2:yield [(11,3,78,37),(11,44,78,37)]
        if n==3:yield [(3,3,45,36),(52,3,45,36),(25,44,50,37)]
        if n==4:
            yield row(2,3,37)+row(2,44,37,True)
            # Compact column-first world enables a genuine portrait
            # close framing on the first two linked actors, then widens.
            yield [(4,3,44,31),(4,37,44,31),(52,37,44,31),(52,3,44,31)]
        if n==3:yield [(4,3,44,31),(4,37,44,31),(52,37,44,31)]
        if n==5:
            yield row(2,2,26)+row(2,30,26,True)+[(25,58,50,24)]
            yield [(4,2,44,25),(4,29,44,25),(4,56,44,25),(52,44,44,33),(52,7,44,33)]
        # Alternate vertically staggered columns for tight physical ports.
        step=79/n
        yield [(5 if i%2==0 else 49,2+i*step,46,step-1) for i in range(n)]
def display(phrase):
    import re
    return re.sub(r'^(?:a|an|the|this|that)\s+','',phrase,flags=re.I)
def label_height(comp):return 7 if comp.wide else 5.8
def label_options(comp,lane,box,down,phrase):
    x,y,w,h=lane;bx,by,bw,bh=box;lh=label_height(comp)
    # Candidate label rectangles stay readable and adjacent to their
    # object's reserved lane. No label can intersect actual geometry.
    # Candidate order favors the opposite side of a downward socket.
    below=(x,by+bh+1,w,lh);above=(x,by-lh-1,w,lh)
    left=(x,y+h-lh,w,lh);top=(x,y,w,lh)
    opts=[above,below,top,left] if down else [below,above,left,top]
    valid=[]
    for z in opts:
        if z not in valid and inside(z) and not overlap(z,box,.1):valid.append(z)
    return valid
def choose(comp,seq,components,world):
    nodes=seq['nodes'];n=len(nodes);objects={x['identity']:x for x in nodes}
    keys=list(objects);links={(e['from']['identity'],e['to']['identity']):e for e in seq['edges']}
    best=None
    for lanes in grids(comp,n):
        # Leave a top and bottom label margin in every cell before fitting
        # art. Actual aspect comes from authored native viewBox.
        inner=[(x+.6,y+label_height(comp)+1,w-1.2,h-2*(label_height(comp)+1)) for x,y,w,h in lanes]
        if any(b[3]<9 for b in inner):continue
        boxes={k:world.fit(comp,objects[k],lane) for k,lane in zip(keys,inner)}
        if any(not inside(b) for b in boxes.values()) or any(overlap(a,b,.2) for i,a in enumerate(boxes.values()) for b in list(boxes.values())[i+1:]):continue
        preferences=[]
        for k,lane in zip(keys,lanes):
            authored=objects[k]['typed'].get('rig')
            normals=[components.rig.flow_normal(authored,d) for d in ('in','out')] if authored else []
            down=any(a and a[1]>0 for a in normals)
            opts=label_options(comp,lane,boxes[k],down,objects[k]['phrase'])
            # Every label must avoid every object, not just its own.
            opts=[b for b in opts if all(not overlap(pad(b,.2),o,.02) for o in boxes.values())]
            if not opts:break
            preferences.append(opts[:3])
        if len(preferences)!=n:continue
        # Bounded ordered joint search. Label occupancy is passed directly
        # to the route solver; no post-hoc decoration or ignored collision.
        combos=sorted(product(*[range(len(x)) for x in preferences]),key=sum)[:54]
        for choice in combos:
            labels={k:preferences[i][j] for i,(k,j) in enumerate(zip(keys,choice))}
            vv=list(labels.values())
            if any(overlap(pad(a,.2),pad(b,.2),.05) for i,a in enumerate(vv) for b in vv[i+1:]):continue
            obs=list(boxes.values())+[pad(b,.65) for b in vv]
            paths={};length=0
            for (ak,bk),e in links.items():
                a,b=objects[ak],objects[bk]
                vo,vi=a['art'][1],b['art'][1]
                po=components.flow_ports(a)[1];pi=components.flow_ports(b)[0]
                out=components.xy(boxes[ak],vo,po);inn=components.xy(boxes[bk],vi,pi)
                na=components.rig.flow_normal(a['typed'].get('rig'),'out') or (1,0)
                nb=components.rig.flow_normal(b['typed'].get('rig'),'in') or ((0,-1) if b['typed']['kind'] in components.VESSELS else (-1,0))
                pp=components.rig.route_ports(out,inn,na,nb,boxes[ak],boxes[bk],obs)
                if not pp or any(path_hits(pp,lb,.64) for lb in vv):break
                paths[(ak,bk)]=pp;length+=sum(hypot((b[0]-a[0])*comp.w,(b[1]-a[1])*comp.h) for a,b in zip(pp,pp[1:]))
            if len(paths)!=len(links):continue
            # Favor larger actual art footprints over tiny islands,
            # restrained route length and preferred label positions.
            areas=[b[2]*b[3] for b in boxes.values()]
            candidate={'boxes':boxes,'labels':labels,'paths':paths}
            first_frame=frame(comp,seq,candidate)
            if not first_frame:continue
            early=[b[2]*b[3] for k,b in first_frame['boxes'].items() if k in seq['visible']]
            score=min(areas)*1.8+sum(areas)/n-length/max(comp.w,comp.h)*18-sum(choice)*1.8+sum(early)/max(1,len(early))*.40
            if best is None or score>best['score']:
                best={**candidate,'score':score}
            # first few valid layout configurations are enough; bound
            # expensive path search on a phone/normal CPU.
            if sum(choice)<=2:break
    return best
def frame(comp,seq,solved):
    visible=seq['visible'];keys=set(visible)
    b=[solved['boxes'][k] for k in keys]+[solved['labels'][k] for k in keys]
    links={(e['from']['identity'],e['to']['identity']) for e in seq['history']+seq['active']}
    framing_links={k for k in solved['paths'] if k[0] in keys and k[1] in keys}
    pp=[p for k,v in solved['paths'].items() if k in framing_links for p in v]
    # Visible-only camera: future node lanes remain world coordinates, not
    # pixels occupying today's stage. Same transform applies to art,
    # labels, port endpoints and native route tracers.
    xs=[x for a in b for x in (a[0],a[0]+a[2])]+[p[0] for p in pp]
    ys=[y for a in b for y in (a[1],a[1]+a[3])]+[p[1] for p in pp]
    x0,x1=min(xs)-1.2,max(xs)+1.2;y0,y1=min(ys)-1.2,max(ys)+1.2
    s=min(1.65,94/max(1,x1-x0),75/max(1,y1-y0))
    # Do not needlessly change the full-world framing. A progressive
    # earlier frame can be enlarged/centered, then deliberately widened
    # on the exact source cue introducing the next participant.
    tx=50-s*(x0+x1)/2;ty=41.5-s*(y0+y1)/2
    transform=lambda b:(s*b[0]+tx,s*b[1]+ty,s*b[2],s*b[3])
    point=lambda p:(s*p[0]+tx,s*p[1]+ty)
    boxes={k:transform(v) for k,v in solved['boxes'].items()}
    labels={k:transform(v) for k,v in solved['labels'].items()}
    paths={k:[point(p) for p in v] for k,v in solved['paths'].items()}
    # Validate exactly the visible stage after the camera affine map.
    if any(not inside(boxes[k]) or not inside(labels[k]) for k in keys):return None
    if any(path_hits(paths[k],labels[j],.35) for k in links for j in keys):return None
    return {'boxes':boxes,'labels':labels,'paths':paths,'camera':{'scale':round(s,6),'translateX':round(tx,6),'translateY':round(ty,6),'visibleCount':len(keys),'worldCount':len(solved['boxes'])}}
