// Exact Canvas text layout depends on more than font and string.
type MeasureContext=Pick<CanvasRenderingContext2D,'font'|'measureText'> &
  Partial<Pick<CanvasRenderingContext2D,'letterSpacing'|'wordSpacing'|'fontKerning'|'fontStretch'|'fontVariantCaps'|'textRendering'|'direction'>>;
const contextKey=(ctx:MeasureContext)=>[ctx.font,ctx.letterSpacing,ctx.wordSpacing,
  ctx.fontKerning,ctx.fontStretch,ctx.fontVariantCaps,ctx.textRendering,ctx.direction];
const measureCache = new Map<string,number>();
export function measureCached(ctx:MeasureContext,text:string):number{
  const key=JSON.stringify([...contextKey(ctx),text]);
  const known=measureCache.get(key);
  if(known!==undefined)return known;
  const width=ctx.measureText(text).width;
  if(measureCache.size>=2048)measureCache.clear();
  measureCache.set(key,width);
  return width;
}
const wrapCache=new Map<string,string[]>();
export function wrapLines(ctx:MeasureContext,text:string,maxWidth:number):string[]{
  const key=JSON.stringify([...contextKey(ctx),maxWidth,text]);
  const hit=wrapCache.get(key);if(hit)return hit;
  const lines:string[]=[];let current='';
  for(const word of text.split(/\s+/)){
    const candidate=current?`${current} ${word}`:word;
    if(measureCached(ctx,candidate)>maxWidth&&current){lines.push(current);current=word;}
    else current=candidate;
  }
  if(current)lines.push(current);
  if(wrapCache.size>=1024)wrapCache.clear();
  wrapCache.set(key,lines);
  return lines;
}
export function clearExportTextCaches(){measureCache.clear();wrapCache.clear();}
