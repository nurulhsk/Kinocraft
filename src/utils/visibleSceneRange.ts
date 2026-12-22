/** End-exclusive viewport range for sorted, contiguous scene spans. */
export function visibleSceneRange(spans:readonly {start:number;duration:number}[],scale:number,left:number,width:number,overscan=240):{start:number;end:number}{
 if(!spans.length||!(scale>0)||!(width>0)||!Number.isFinite(scale)||!Number.isFinite(left)||!Number.isFinite(width))return {start:0,end:0};
 const low=Math.max(0,left-overscan)/scale;
 const high=(left+width+overscan)/scale;
 let a=0,b=spans.length;
 while(a<b){const mid=(a+b)>>>1;if(spans[mid].start+spans[mid].duration<=low)a=mid+1;else b=mid;}
 const start=a;
 b=spans.length;
 while(a<b){const mid=(a+b)>>>1;if(spans[mid].start<high)a=mid+1;else b=mid;}
 return {start,end:a};
}
