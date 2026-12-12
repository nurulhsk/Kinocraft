import type { AspectRatio, LibraryAsset } from '../types/studio';
export type VisualRect = [number,number,number,number];
// Stable layout for the complete scene, not a layout that jumps as assets enter.
export function planPulseComposition(assets:readonly LibraryAsset[], ratio:AspectRatio, relation:string, statistic:boolean, columns?:number):VisualRect[]{
 const n=assets.length;if(!n)return [];
 const aspect=ratio==='16:9'?16/9:ratio==='9:16'?9/16:ratio==='4:5'?4/5:1;
 const tall=aspect<1, bottom=statistic?76:82, top=10, left=8, width=84, height=bottom-top;
 const gapX=4,gapY=4;
 const fit=(a:LibraryAsset,box:VisualRect):VisualRect=>{
  const [x,y,w,h]=box,t=a.elementTemplate;
  // Icons are square in physical pixels. Images keep their native template box ratio.
  const target=t.type==='vector-icon'?1:t.type==='image'&&t.width>0&&t.height>0?Math.max(.35,Math.min(3,t.width/t.height)):0;
  if(!target)return box;
  const fw=Math.min(w,h*target/aspect),fh=fw*aspect/target;
  return [x+(w-fw)/2,y+(h-fh)/2,fw,fh];
 };
 const boxes:VisualRect[]=[];
 if(n===1)boxes.push([left+4,top+2,width-8,height-4]);
 else if(columns===undefined&&n===2&&tall){const h=(height-gapY)/2;for(let i=0;i<n;i++)boxes.push([left,top+i*(h+gapY),width,h]);}
 else {
  // Balanced lists and comparisons; use a larger focal cell only for a causal trio.
  if(columns===undefined&&n===3&&relation==='cause'&&!tall){const w=(width-gapX)*.56,h=(height-gapY)/2;boxes.push([left,top,w,height],[left+w+gapX,top,width-w-gapX,h],[left+w+gapX,top+h+gapY,width-w-gapX,h]);}
  else {const cols=Math.min(n,columns??(tall?2:Math.max(2,Math.ceil(Math.sqrt(n*aspect)))));const rows=Math.ceil(n/cols);const w=(width-gapX*(cols-1))/cols,h=(height-gapY*(rows-1))/rows;
   for(let i=0;i<n;i++){const row=Math.floor(i/cols),count=Math.min(cols,n-row*cols),offset=(width-count*w-(count-1)*gapX)/2;boxes.push([left+offset+(i%cols)*(w+gapX),top+row*(h+gapY),w,h]);}
  }
 }
 return boxes.map((b,i)=>fit(assets[i],b));
}
