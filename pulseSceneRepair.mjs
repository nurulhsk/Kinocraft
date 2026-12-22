// Export-only, bounded candidate reconstruction. No timing or asset changes.
export function proposeSceneRepair(scene){
 if(scene.backgroundType!=='solid'||scene.colorGrade||!/^#[0-9a-f]{6}$/i.test(scene.backgroundColor))return [];
 const rgb=scene.backgroundColor.slice(1).match(/../g).map(x=>parseInt(x,16));
 const light=rgb.reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0)>128;
 return scene.elements.filter(e=>!e.locked&&!e.hidden&&e.id.startsWith(`${scene.id}-directed-`)&&['heading','body'].includes(e.type)&&!e.motionTracks&&!e.typeMotion&&!e.layerLink&&!e.bgColor&&e.opacity===1&&/^#[0-9a-f]{6}$/i.test(e.color)).map(e=>({id:e.id,from:e.color,to:light?'#000000':'#FFFFFF'})).filter(e=>e.from.toUpperCase()!==e.to);
}
export function improvesFrame(before,after){
 return before.flags.includes('low-luminance-variation') && after.contrast>=before.contrast+3 && after.flags.length<before.flags.length && after.flags.every(f=>before.flags.includes(f));
}
export async function reviewSceneCandidates({scenes,samples,fps,renderer,inspect,check,budget=8}){
 const accepted=[];let attempted=0;
 for(const sample of samples){
  if(attempted>=budget)break;
  check();const patches=proposeSceneRepair(scenes[sample.sceneIndex]);if(!patches.length)continue;
  attempted++;const time=sample.index/fps;
  const before=await inspect(await renderer.frame(time));check();
  if(!before.flags.includes('low-luminance-variation'))continue;
  await renderer.patchColors(sample.sceneIndex,patches.map(p=>({id:p.id,color:p.to})));check();
  const after=await inspect(await renderer.frame(time));check();
  if(improvesFrame(before,after))accepted.push({sceneIndex:sample.sceneIndex,frame:sample.index,layers:patches.length});
  else await renderer.patchColors(sample.sceneIndex,patches.map(p=>({id:p.id,color:p.from})));
  check();
 }
 return {accepted,attempted};
}
