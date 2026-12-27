"""Source-bound editorial time comparison. No extrapolated figures or generic icons.
Only renders two explicitly stated dates and comparable, nonnegative measures.
"""
import re,math
PAIR=re.compile(r'\b((?:19|20)\d{2})\b\s*[:,]?\s*(?:[A-Za-z]+\s+){0,4}?([\d,]+(?:\.\d+)?)\s+(million|billion|thousand)?\s*([A-Za-z]+(?:\s+[A-Za-z]+)?)(?=\s*(?:[,;.]|\band\b|\bversus\b|\bcompared\b|\bin\s+(?:19|20)\d{2}|$))',re.I)

def comparison(caption):
    pairs=list(PAIR.finditer(caption))
    if len(pairs)!=2:return None
    result=[]
    for match in pairs:
        year,num,mult,unit=match.groups();scale=(mult or '').casefold();unit=unit.strip().casefold()
        if not re.fullmatch(r'acres?|hectares?|meters?|kilometers?|liters?|gallons?|tons?|people|homes?|farms?|dollars?|rupees?|percent|units?|vehicles?|trees?|students?|workers?|hours?|days?|minutes?',unit):return None
        try:v=float(num.replace(',',''))
        except ValueError:return None
        if not math.isfinite(v) or v<=0:return None
        result.append(dict(year=year,num=num,value=v,unit=(scale+' '+unit).strip(),anchor=match.group(0),numeric_anchor=match.group(2)))
    if result[0]['unit']!=result[1]['unit'] or result[0]['year']==result[1]['year']:return None
    return result

def compose_data(comp,context='neutral'):
    data=comparison(comp.s['caption'])
    if not data:return False
    palettes={'water':('#15292B','#E9EFE8','#87C7B9','#59787B'),'natural':('#202A21','#EEF1DD','#ABC482','#647B59'),'technical':('#222724','#ECEAE0','#BCCF8F','#6F8074'),'neutral':('#232826','#F2F1DE','#B3D3B1','#778780')}
    bg,fg,accent,muted=palettes.get(context,palettes['neutral']);comp.bg=bg;comp.fg=fg;comp.layout='documentary';comp.accent=accent
    # Shared unit is an explicit source phrase, not a new title or claim.
    # Two left-origin proportional bars; no arbitrary truncation of the scale.
    mx=max(x['value'] for x in data)
    comp.text('Documentary comparison · unit',data[0]['unit'],7,9,86,8,53,True,fg,True,data[0]['unit'],True,1)
    comp.shape('Editorial chart · baseline',7,27,86,.24,muted,opacity=.75)
    for i,m in enumerate(data):
        row=34+i*22
        if not comp.wide:row=27+i*26
        label=comp.text('Documentary comparison · year',m['year'],7,row-5,20,9,48,True,fg,True,m['year'],True,1)
        w=58*m['value']/mx;bar=comp.shape('Editorial chart · measured bar '+m['year'],26,row+5,w,6.3,accent if i else muted)
        # Reveal proportional fill with a same-background matte moving
        # horizontally from its real end; data remains exact when settled.
        meta,a,b=comp.onset(m['numeric_anchor']);bar.update(meta)
        bar['motionTracks']={'opacity':comp.track([(0,0,'hold'),(a,0,'smooth'),(min(b,a+.12),1,'hold'),(comp.d,1,'hold')])}
        # A mask covering the bar first, travelling to its right bound and
        # vanishing; chart row is independent and caption band untouched.
        matte=comp.shape('Editorial chart · timed fill mask '+m['year'],26,row+5,w,6.3,bg)
        matte['motionTracks']={'x':comp.track([(0,26,'hold'),(a,26,'smooth'),(b,26+w,'hold'),(comp.d,26+w,'hold')]),'opacity':comp.track([(0,1,'hold'),(b,0,'hold'),(comp.d,0,'hold')])}
        label=comp.text('Documentary comparison · value',m['num'],26,row-4,61,10,83 if comp.wide else 71,False,accent if i else fg,False,m['numeric_anchor'],False,1)
        label.update(meta);label['motionTracks']={'opacity':comp.track([(0,0,'hold'),(a,0,'smooth'),(b,1,'hold'),(comp.d,1,'hold')]),'y':comp.track([(0,row-2,'hold'),(a,row-2,'smooth'),(b,row-4,'hold'),(comp.d,row-4,'hold')])}
    return True
