// Bounded pixel diagnostics, not semantic or artistic judgment.
export function inspectPixels(rgb){
 if(!rgb.length||rgb.length%3)throw Error('Invalid RGB sample');
 let min=255,max=0,sum=0,sq=0,first=rgb.slice(0,3),different=0;
 for(let i=0;i<rgb.length;i+=3){const y=.2126*rgb[i]+.7152*rgb[i+1]+.0722*rgb[i+2];min=Math.min(min,y);max=Math.max(max,y);sum+=y;sq+=y*y;if(Math.max(...[0,1,2].map(j=>Math.abs(rgb[i+j]-first[j])))>5)different++;}
 const n=rgb.length/3,mean=sum/n,contrast=Math.sqrt(Math.max(0,sq/n-mean*mean));
 return {mean,contrast,range:max-min,flags:[...(different/n<.005?['near-uniform']:[]),...(mean<12?['very-dark']:mean>243?['very-bright']:[]),...(contrast<5?['low-luminance-variation']:[])]};
}
export function sampleFrame(index,total){return Number.isInteger(index)&&index>=0&&index<total&&(index===total-1||index%Math.max(1,Math.ceil(total/24))===0);}
export async function inspectRenderedFrame(bytes){const {default:sharp}=await import('sharp');const rgb=await sharp(bytes).resize(96,96,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer();return inspectPixels(rgb);}

// Prefer interior samples of actual scenes, including short scenes. Hard cap on work.
export function planSceneSamples(scenes,fps,total,budget=240){
 if(!Number.isFinite(fps)||fps<=0||!Number.isSafeInteger(total)||total<1||!Number.isSafeInteger(budget)||budget<1)throw Error('Invalid sampling settings');
 const candidates=[];let start=0;
 for(let sceneIndex=0;sceneIndex<scenes.length;sceneIndex++){
  const s=scenes[sceneIndex];const duration=Math.max(s.captionWindow?0.001:0.5,Number.isFinite(s.duration)?s.duration:0.5);
  const end=start+duration;const first=Math.max(0,Math.ceil(start*fps));const last=Math.min(total-1,Math.ceil(end*fps)-1);
  if(first<=last)candidates.push({index:Math.max(first,Math.min(last,Math.round((start+duration/2)*fps))),sceneIndex});
  start=end;
 }
 if(candidates.length<=budget)return candidates;
 if(budget===1)return [candidates[Math.floor(candidates.length/2)]];
 return Array.from({length:budget},(_,i)=>candidates[Math.round(i*(candidates.length-1)/(budget-1))]);
}
