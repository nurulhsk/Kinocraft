"""Bounded source-owned physical position/extent compiler.
Only explicit compatible length measurements on a physical axis are
admitted. The same scene coordinate drives the editable object marker,
rule, labels and any source-stated movement. No arbitrary depth picture.
"""
import re,math
N=r'(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?'
U=r'(?:kilomet(?:er|re)s?|km|met(?:er|re)s?|m|centimet(?:er|re)s?|cm)'
# A bounded subject phrase, followed by an explicit physical position.
SUB=r'(?P<subject>(?:(?:a|an|the)\s+)?[A-Za-z]+(?:\s+[A-Za-z]+){0,2}?)'
ACT=r'(?P<action>stops?|rests?|stands?|reaches?|moves?|travels?|rises?|ascends?|climbs?|descends?|drops?|sinks?|falls?)'
PART=re.compile(rf'^\s*{SUB}\s+{ACT}\s+(?:at\s+)?(?P<value>{N})(?:\s*(?P<unit>{U}))?\s+(?:of|out of)\s+(?P<total>{N})\s*(?P<totalunit>{U})(?:\s+(?:on|in|inside|along)\s+(?P<context>[^.!?;]+))?\s*[.!]?\s*$',re.I)
INTO=re.compile(rf'^\s*{SUB}\s+{ACT}\s+(?P<value>{N})\s*(?P<unit>{U})\s+(?:into|inside|along|within|of)\s+(?:a|an|the)\s+(?P<total>{N})[- ](?P<totalunit>{U})\s+(?P<context>[A-Za-z]+(?:\s+[A-Za-z]+){{0,2}})\s*[.!]?\s*$',re.I)
MOTION=re.compile(rf'^\s*{SUB}\s+{ACT}\s+from\s+(?P<start>{N})\s*(?P<startunit>{U})\s+to\s+(?P<value>{N})\s*(?P<unit>{U})\s+(?:in|inside|along|within)\s+(?:a|an|the)\s+(?P<total>{N})[- ](?P<totalunit>{U})\s+(?P<context>[A-Za-z]+(?:\s+[A-Za-z]+){{0,2}})\s*[.!]?\s*$',re.I)
EXTENT=re.compile(rf'^\s*{SUB}\s+(?P<action>is|extends)\s+(?P<value>{N})\s*(?P<unit>{U})\s+(?P<dimension>deep|high|long|wide)\s*[.!]?\s*$',re.I)
def length(v,u):
    z=float(v.replace(',',''));u=u.casefold();return z*(1000 if u.startswith(('kilo','km')) else .01 if u.startswith(('centi','cm')) else 1)
def unit_name(u):
    return 'KILOMETERS' if unit_short(u)=='km' else 'CENTIMETERS' if unit_short(u)=='cm' else 'METERS'
def unit_short(u):
    u=u.casefold();return 'km' if u.startswith(('kilo','km')) else 'cm' if u.startswith(('centi','cm')) else 'm'
def normalized(s):return re.sub(r'^(?:a|an|the)\s+','',s.casefold()).strip()
def compile_scale(text):
    if re.search(r'[?？]|\b(?:not|never|might|may|could|would|if|imaginary)\b',text,re.I):return None
    kind='part';m=MOTION.fullmatch(text)
    if m:kind='motion'
    else:
        m=PART.fullmatch(text)
        if not m:
            m=INTO.fullmatch(text);kind='into'
        if not m:
            m=EXTENT.fullmatch(text);kind='extent'
    if not m:return None
    d=m.groupdict();subject=d['subject'];sub=normalized(subject);ctx=normalized(d.get('context') or '');act=d['action'].casefold()
    # Orientation comes from source physical object, explicit dimension,
    # travel direction or named support. Unknown axes abstain.
    vertical=sub in ('lift','elevator','borehole','well','shaft','tower','building','drill','probe') or ctx in ('shaft','lift shaft','elevator shaft','borehole','well','tower') or d.get('dimension') in ('deep','high') or act.startswith(('rise','ascend','climb','descend','drop','sink','fall'))
    horizontal=sub in ('runner','car','train','bicycle','vehicle','tunnel','road','track','cable') or ctx in ('track','road','tunnel','railway','path','corridor') or d.get('dimension') in ('long','wide')
    if not (vertical or horizontal) or vertical and horizontal and not d.get('dimension'):return None
    down=act.startswith(('descend','drop','sink','fall')) or d.get('dimension')=='deep' or ctx in ('borehole','well') or sub in ('borehole','well')
    u=d.get('unit') or d.get('totalunit');tu=d.get('totalunit') or u
    try:
        value=length(d['value'],u);total=length(d.get('total') or d['value'],tu)
        begin=length(d['start'],d['startunit']) if d.get('start') else (0 if kind=='into' and act.startswith(('descend','drop','sink','fall','rise','ascend','climb')) else value)
    except (ValueError,TypeError):return None
    if not all(math.isfinite(v) for v in (value,total,begin)) or not (0<=value<=total and total>0 and 0<=begin<=total):return None
    if kind=='motion' and ((act.startswith(('rise','ascend','climb')) and value<begin) or (act.startswith(('descend','drop','sink','fall')) and value<begin and down)):return None
    return {'schema':1,'subject':subject,'context':d.get('context'),'action':d['action'],'kind':kind,'axis':'vertical' if vertical else 'horizontal','origin':'top' if down else 'bottom' if vertical else 'left','extentMeters':total,'valueMeters':value,'startMeters':begin,'ratio':value/total,'extentLabel':(d.get('total') or d['value'])+' '+unit_short(tu),'valueLiteral':d['value']+((' '+d['unit']) if d.get('unit') else ''),'valueDisplay':d['value'],'unitDisplay':unit_short(u),'unitName':unit_name(u),'sourceExtent':m.group(0),'motionAsserted':kind=='motion' or kind=='into' and begin!=value}
def P(d,f,s='none',w=0,o=1):return d,f,s,w,o
def render(comp,z):
    if not z:return False
    old=list(comp.layers);prev=comp.layout
    try:
        comp.layout='position_scale';comp.director_static=set(getattr(comp,'director_static',set()));comp.world_owned=set(getattr(comp,'world_owned',set()))
        source=z['subject'];r=z['ratio'];start=z['startMeters']/z['extentMeters'];vertical=z['axis']=='vertical';down=z['origin']=='top'
        # Use the same spatial extent for actual native object and its
        # numerical marker; the source's relative position drives both.
        base='#213A48';edge='#9DBAB9';track='#45656E';highlight='#CCBC7C'
        stable=lambda e,phrase: _stable(comp,e,phrase)
        if vertical:
            # Room for the number/unit and two explicit endpoint labels,
            # in both portrait and wide, with no floating unrelated media.
            x,y,w,h=(51,9,27,70) if comp.wide else (43,9,35,69)
            # Native stage-sized rects preserve the geometry of the
            # vertical axis on tall mobile screens; no preserveAspectRatio
            # boxed SVG that shrinks to a disconnected square.
            excavation=normalized(source) in ('borehole','well','probe','drill') or normalized(z.get('context') or '') in ('borehole','well')
            if excavation:
                # A borehole/probe uses an actual cross-section silhouette,
                # not elevator rails or a pasted unrelated ocean image.
                rects=[('outer',x,y,w,h,'#A48567'),('body',x+.5,y+.35,w-1,h-.7,'#78634F'),
                       ('channel',x+w*.33,y,w*.34,h,'#202C35'),
                       ('left bore wall',x+w*.32,y,.45,h,'#C6AA84'),('right bore wall',x+w*.67,y,.45,h,'#C6AA84')]
            else:
                rects=[('outer',x,y,w,h,edge),('body',x+.5,y+.35,w-1,h-.7,base),
                       ('channel',x+w*.13,y+.5,w*.74,h-1,'#182D3B'),
                       ('left rail',x+w*.22,y+.4,.45,h-.8,'#567F85'),
                       ('right rail',x+w*.76,y+.4,.45,h-.8,'#567F85')]
            for n,xx,yy,ww,hh,c in rects:
                rail=comp.shape('Context scenery · Measurement shaft '+n,xx,yy,ww,hh,c)
                stable(rail,z['context'] or source)
            def pos(a):return y+h*(a if down else 1-a)
            py=pos(r);sy=pos(start)
            # Marker intersects exact coordinate line. A lift is a real
            # editable cabin; probe/borehole remain schematic cross-section.
            cabin_h=min(11,h*.19);cabin_w=min(w*.68,cabin_h*comp.h/comp.w*1.2);cx=x+(w-cabin_w)/2
            if normalized(source) in ('lift','elevator'):
                paths=[P('M 6 5 H 94 V 95 H 6 Z','#88A6A2','#33535B',1.6),
                    P('M 12 11 H 88 V 87 H 12 Z','#668F94','#BCD0C4',1.2),
                    P('M 17 18 H 48 V 80 H 17 Z M 52 18 H 83 V 80 H 52 Z','#C2CBB7','#405E63',1),
                    P('M 48 18 H 52 V 80 H 48 Z','#335762'),
                    P('M 6 5 H 94 V 11 H 6 Z','#BCD5C9'),P('M 12 87 H 88 V 95 H 12 Z','#587A80')]
                if z['context'] and 'shaft' not in z['context'].casefold():raise ValueError('non-shaft lift axis')
            elif normalized(source) in ('probe','drill'):
                cabin_w=min(w*.29,cabin_h*comp.h/comp.w*.65);cx=x+(w-cabin_w)/2
                paths=[P('M 39 0 H 61 V 17 H 39 Z','#ADC0AB','#3E5D62',1),P('M 31 17 H 69 V 78 L 50 100 31 78 Z','#C5A66C','#625B3F',1.3),P('M 38 25 H 47 V 77 L 42 85 38 77 Z','#DBCA95'),P('M 31 67 H 69','none','#526B6C',2)]
            else:
                cabin_w=w*(.28 if excavation else .5);cabin_h=min(5,h*.12);cx=x+(w-cabin_w)/2
                paths=[P('M 50 4 A 46 46 0 1 1 50 96 A 46 46 0 1 1 50 4 Z',highlight,'#193641',2)]
            cabin=comp.vector('Source position object · '+source,cx,sy-cabin_h/2,cabin_w,cabin_h,paths)
            stable(cabin,source)
            # Exact reference line and label physically track marker.
            # Draw thin guide in full native stage lanes; no disconnected dot.
            lx=34 if not comp.wide else 43
            guide_y=sy
            line=comp.shape('Context scenery · Joined position guide',lx,guide_y-.22,x+w/2-lx,.44,highlight)
            stable(line,z['valueLiteral'])
            # Join behind the actual visible cabin; preserving intrinsic
            # fit/padding must not leave a gap at the marker/object edge.
            comp.layers.remove(line);comp.layers.insert(comp.layers.index(cabin),line)
            move=[(cabin,sy-cabin_h/2,py-cabin_h/2),(line,sy-.22,py-.22)]
            # Unit and number physically separate rows. Large label follows
            # its actual guide for final value; no animated changing digits.
            label_y=max(3,min(69,py-5));label_x=3 if not comp.wide else 6;label_w=30 if not comp.wide else 35
            num=comp.text('Source position value',z['valueDisplay'],label_x,label_y,label_w,7.8,100 if comp.wide else 92,False,highlight,False,z['valueLiteral'],maxlines=1)
            unit=comp.text('Source position unit',z['unitName'],label_x,label_y+8.3,label_w,4.4,43,False,comp.fg,False,z['valueLiteral'],maxlines=1)
            for e in (num,unit):
                if e:_stable(comp,e,z['valueLiteral'])
            top=z['extentLabel'] if not down else '0 '+z['unitDisplay']
            bottom='0 '+z['unitDisplay'] if not down else z['extentLabel']
            for val,yy in ((top,y-4.1),(bottom,min(77.5,y+h+.8))):
                e=comp.text('Explicit axis endpoint',val,x+w+1,yy,100-x-w-2,4.2,48,True,comp.fg,False,z['sourceExtent'],maxlines=1)
                if e:_stable(comp,e,z['sourceExtent'])
            if z.get('motionAsserted') and start!=r:
                meta,a,b=comp.onset(z['action']);end=min(comp.d,max(b,comp.d-.16))
                for e,ya,yb in move:
                    e.update(meta);e['semanticMotionEvent']=True;e['motionTracks']['y']=comp.track([(0,ya,'hold'),(a,ya,'smooth'),(end,yb,'hold'),(comp.d,yb,'hold')])
                # Final-value text appears only as the object arrives.
                for e in (num,unit):
                    if e:e['motionTracks']['opacity']=comp.track([(0,0,'hold'),(max(a,end-.25),0,'smooth'),(end,1,'hold'),(comp.d,1,'hold')])
        else:
            x,y,w,h=7,43,86,13
            rail=comp.shape('Context scenery · Source measurement track',x,y,w,h,base);stable(rail,z['context'] or source)
            for nx,ny,nw,nh in ((x,y,1,h),(x+w-1,y,1,h),(x,y+h/2,w,.35)):
                stable(comp.shape('Context scenery · Track edge',nx,ny,nw,nh,edge),z['context'] or source)
            px=x+w*r;sx=x+w*start;dh=3.2*comp.w/comp.h;dot=comp.shape('Source position marker',sx-1.6,y+h/2-dh/2,3.2,dh,highlight,'circle');stable(dot,source)
            guide=comp.shape('Context scenery · Joined position guide',sx-.22,38,.44,y+h/2-38,highlight);stable(guide,z['valueLiteral'])
            for v,xx in [('0 '+z['unitDisplay'],x),(z['extentLabel'],x+w-25)]:
                e=comp.text('Explicit axis endpoint',v,xx,y+h+2,25,6,50,True,comp.fg,False,z['sourceExtent'],maxlines=1)
                if e:stable(e,z['sourceExtent'])
            num=comp.text('Source position value',z['valueDisplay'],max(3,min(68,px-12)),22,29,10,110,False,highlight,False,z['valueLiteral'],maxlines=1)
            unit=comp.text('Source position unit',z['unitName'],max(3,min(68,px-12)),32.6,29,5,48,False,comp.fg,False,z['valueLiteral'],maxlines=1)
            for e in (num,unit):
                if e:stable(e,z['valueLiteral'])
            if z['motionAsserted'] and start!=r:
                meta,a,b=comp.onset(z['action']);end=min(comp.d,max(b,comp.d-.16));dot.update(meta);dot['semanticMotionEvent']=True
                dot['motionTracks']['x']=comp.track([(0,sx-1.6,'hold'),(a,sx-1.6,'smooth'),(end,px-1.6,'hold'),(comp.d,px-1.6,'hold')]);guide['motionTracks']['x']=comp.track([(0,sx-.22,'hold'),(a,sx-.22,'smooth'),(end,px-.22,'hold'),(comp.d,px-.22,'hold')])
        comp.verify_media_layout()
        return True
    except (ValueError,TypeError,AttributeError,KeyError):comp.layers=old;comp.layout=prev;return False
def _stable(comp,e,phrase):
    if not e:return e
    e.pop('typeMotion',None);meta,_,_=comp.onset(phrase);e.update(meta)
    e['motionTracks']={'opacity':comp.track([(0,1,'hold'),(comp.d,1,'hold')])}
    return e
