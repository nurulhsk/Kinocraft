/** Pixel-bounded LRU for reusable export rasters. Map keys are scoped by
 * immutable scene identity; the LRU holds only a bounded set of owners. */
type Entry<Owner extends object,Value>={owner:Owner;key:string;value:Value;pixels:number};
export class ExportRasterBudget<Owner extends object,Value>{
  private owners=new WeakMap<Owner,Map<string,Entry<Owner,Value>>>();
  private lru=new Set<Entry<Owner,Value>>();
  private pixels=0;
  constructor(private readonly maxPixels:number,private readonly maxEntries=8) {}
  get retainedPixels(){return this.pixels;}
  get size(){return this.lru.size;}
  get(owner:Owner,key:string):Value|undefined{
    const entry=this.owners.get(owner)?.get(key);if(!entry)return undefined;
    this.lru.delete(entry);this.lru.add(entry);return entry.value;
  }
  private evict(entry:Entry<Owner,Value>){
    this.lru.delete(entry);this.pixels-=entry.pixels;
    const map=this.owners.get(entry.owner); if(map?.get(entry.key)===entry)map.delete(entry.key);
  }
  set(owner:Owner,key:string,value:Value,pixels:number):boolean{
    if(!Number.isFinite(pixels)||pixels<=0||pixels>this.maxPixels||this.maxEntries<1)return false;
    let map=this.owners.get(owner);
    const current=map?.get(key);
    if(current)this.evict(current);
    if(!map){map=new Map();this.owners.set(owner,map);}
    while(this.lru.size && (this.pixels+pixels>this.maxPixels || this.lru.size>=this.maxEntries)) {
      this.evict(this.lru.values().next().value!);
    }
    const entry={owner,key,value,pixels};
    map.set(key,entry);this.lru.add(entry);this.pixels+=pixels;
    return true;
  }
}
export const BACKGROUND_RASTER_PIXEL_BUDGET=16_000_000; // 64MB RGBA backing pixels
/** Warming every scene is pointless once the cache is bounded; warm only
 * the head of the export (which is about to be consumed), never the tail. */
export function exportPrewarmCount(scenes:number,width:number,height:number):number{
  if(!Number.isInteger(scenes)||scenes<=0||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return 0;
  return Math.min(scenes,4,Math.max(1,Math.floor(BACKGROUND_RASTER_PIXEL_BUDGET/(width*height))));
}
