// Declarative, bounded graphics composition. No generated executable code.
export function validateComposition(input){
 const fail=(s)=>{throw Error(`Composition: ${s}`)};
 if(!input||typeof input!=='object')fail('expected object');
 const {width,height,fps,durationFrames,background,layers}=input;
 const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
 if(!integer(width,64,3840)||!integer(height,64,3840)||width%2||height%2||!integer(fps,1,60)||!integer(durationFrames,1,fps*120)||!color(background))fail('invalid canvas or timing');
 if(!Array.isArray(layers)||!layers.length||layers.length>100)fail('invalid layers');
 const ids=new Set();
 const clean=layers.map(l=>{
  if(!l||typeof l.id!=='string'||!l.id||ids.has(l.id))fail('invalid layer id');ids.add(l.id);
  if(!['rect','circle','text'].includes(l.kind)||!color(l.fill))fail('invalid layer kind or color');
  for(const k of ['x','y','width','height'])if(!Number.isFinite(l[k])||Math.abs(l[k])>8192||(['width','height'].includes(k)&&l[k]<=0))fail('invalid geometry');
  if(!integer(l.start,0,durationFrames-1)||!integer(l.end,l.start+1,durationFrames))fail('invalid layer timing');
  if(l.kind==='text'&&(typeof l.text!=='string'||!l.text.trim()||l.text.length>300||!integer(l.fontSize,8,300)))fail('invalid text');
  const motion={};for(const [k,keys] of Object.entries(l.motion??{})){
   if(!['x','y','scale','rotation','opacity'].includes(k)||!Array.isArray(keys)||keys.length<2||keys.length>100)fail('invalid motion');
   let prev=-1;motion[k]=keys.map(key=>{if(!key||!Number.isFinite(key.at)||key.at<=prev||key.at<0||key.at>1||!Number.isFinite(key.value)||Math.abs(key.value)>8192||(k==='opacity'&&(key.value<0||key.value>1))||(k==='scale'&&key.value<0))fail('invalid keyframe');prev=key.at;return {at:key.at,value:key.value}});
   if(motion[k][0].at!==0||motion[k].at(-1).at!==1)fail('motion must span 0 to 1');
  }
  return {id:l.id,kind:l.kind,fill:l.fill,x:l.x,y:l.y,width:l.width,height:l.height,start:l.start,end:l.end,...(l.kind==='text'?{text:l.text,fontSize:l.fontSize}:{}),motion};
 });
 if(!clean.some(l=>l.kind!=='text'))fail('requires a graphic layer');
 return {width,height,fps,durationFrames,background,layers:clean};
}
export function sampleTrack(keys,progress,ease){if(!keys)return undefined;const p=Math.max(0,Math.min(1,progress));const i=keys.findIndex(k=>k.at>=p);if(i<=0)return keys[i===-1?keys.length-1:0].value;const a=keys[i-1],b=keys[i];return a.value+(b.value-a.value)*ease((p-a.at)/(b.at-a.at));}
