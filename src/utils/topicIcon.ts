/** Simple geometric illustrations for the offline director's supported topic icons. */
export function drawTopicIcon(ctx: CanvasRenderingContext2D, name: string | undefined, x:number,y:number,size:number,color:string): boolean {
  if (!name || !['TreePine','Zap','Coins','Globe','Network','Clock','BarChart3','BookOpen'].includes(name)) return false;
  ctx.save(); ctx.translate(x,y); ctx.scale(size/48,size/48); ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2.8;ctx.lineCap='round';ctx.lineJoin='round';
  const path=(p:number[][],close=false)=>{ctx.beginPath();p.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));if(close)ctx.closePath();ctx.stroke();};
  const circle=(a:number,b:number,r:number)=>{ctx.beginPath();ctx.arc(a,b,r,0,Math.PI*2);ctx.stroke();};
  const ellipse=(a:number,b:number,rx:number,ry:number)=>{ctx.beginPath();ctx.ellipse(a,b,rx,ry,0,0,Math.PI*2);ctx.stroke();};
  switch(name){
    case 'TreePine':path([[24,3],[12,19],[17,19],[8,31],[14,31],[5,41],[43,41],[34,31],[40,31],[31,19],[36,19]],true);path([[24,41],[24,46]]);break;
    case 'Zap':path([[27,3],[7,27],[22,27],[19,45],[41,20],[26,20]],true);break;
    case 'Coins':ellipse(19,12,13,6);path([[6,12],[6,27]]);path([[32,12],[32,22]]);ellipse(19,20,13,6);ellipse(29,31,13,6);path([[16,31],[16,40]]);path([[42,31],[42,40]]);ellipse(29,40,13,6);break;
    case 'Globe':circle(24,24,21);ellipse(24,24,10,21);path([[3,24],[45,24]]);break;
    case 'Network':[[8,9],[40,9],[24,40]].forEach(([a,b])=>{path([[24,24],[a,b]]);circle(a,b,5);});circle(24,24,6);break;
    case 'Clock':circle(24,24,21);path([[24,10],[24,24],[34,30]]);break;
    case 'BarChart3':path([[5,5],[5,43],[44,43]]);[14,25,36].forEach((a,i)=>{ctx.strokeRect(a,30-i*10,6,13+i*10);});break;
    case 'BookOpen':path([[24,11],[13,6],[4,7],[4,37],[13,36],[24,42],[35,36],[44,37],[44,7],[35,6],[24,11]],true);path([[24,11],[24,42]]);break;
  }
  ctx.restore();return true;
}
