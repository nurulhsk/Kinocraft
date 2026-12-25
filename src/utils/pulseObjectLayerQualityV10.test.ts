import test from 'node:test';import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applySemanticMotion} from './semanticObjectMotion';
import {planSourceBoundContext} from './sourceBoundContextComposition';
const scene=(id:string,caption:string,elements:CanvasElement[]=[]):Scene=>({id,title:id,caption,duration:6,captionWindow:{startSec:0,endSec:4},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements});
test('actual native composited train never appears before its physical support layer',()=>{
 const caption='A train approaches the railway station on the tracks.';
 const s=scene('train',caption);
 const generated=executePulsePlan([[s],[],[],[],'16:9'],false,undefined,true).scenes;
 const editorial=directOfflineEditorialScenes(generated,'16:9').scenes;
 const timed=applySemanticMotion(finalizeSemanticVoiceover(editorial,[{text:caption,startSec:0,endSec:4}]))[0];
 const train=timed.elements.find(e=>e.semanticVisualAnchor?.role==='subject')!;
 const rail=timed.elements.find(e=>e.label.includes('ballast and track'))!;
 assert.ok(train&&rail);
 assert.equal(rail.clipWindow?.start,0);assert.equal(rail.semanticVisualTiming?.basis,'scene-context');
 assert.equal(rail.animation,'none');assert.equal(rail.motionTracks,undefined);
 assert.ok((train.clipWindow?.start??0)>0);
});
test('native contextual planner abstains from denied setting/action in English, Bengali and Hindi',()=>{
 for(const caption of ['The bicycle does not travel along the road.','The bicycle doesn’t travel along the road.','নৌকা নদীতে ভাসেনি।','नाव नदी में नहीं तैरती।'])assert.equal(planSourceBoundContext(caption),null,caption);
 for(const caption of ['The bicycle travels along the road.','নৌকা নদীতে ভাসছে।','नाव नदी में तैरती है।'])assert.ok(planSourceBoundContext(caption),caption);
});
const edit=(caption:string,anchor:string,wordTimes:{text:string;startSec:number;endSec:number}[])=>{
 const e:CanvasElement={id:'action',type:'image',label:'PulseCut object · rock',x:20,y:20,width:20,height:20,color:'#ffffff',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:1,semanticVisualAnchor:{sourceText:anchor,role:'action'},vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 0 0 L 100 0 L 100 100 Z',fill:'#fff',stroke:'none',strokeWidth:0,opacity:1}]}};
 return applySemanticMotion(finalizeSemanticVoiceover([scene('action',caption,[e])],[{text:caption,startSec:0,endSec:4,wordTimes}]))[0].elements[0];
};
test('an anchored verb is not an affirmative action if negation occurs outside the short anchor',()=>{
 const e=edit('The rock will not fall.','fall',[{text:'The',startSec:0,endSec:.2},{text:'rock',startSec:.25,endSec:.6},{text:'will',startSec:.7,endSec:1},{text:'not',startSec:1.1,endSec:1.3},{text:'fall',startSec:1.4,endSec:3.7}]);
 assert.equal(e.motionTracks?.y,undefined);
});
test('a separate denied clause does not block an actual affirmed action after contrast',()=>{
 const e=edit('The balloon will not rise but the rock falls.','falls',[
 {text:'The',startSec:0,endSec:.1},{text:'balloon',startSec:.1,endSec:.3},{text:'will',startSec:.3,endSec:.4},{text:'not',startSec:.4,endSec:.5},{text:'rise',startSec:.5,endSec:.7},{text:'but',startSec:.7,endSec:.8},{text:'the',startSec:.8,endSec:.9},{text:'rock',startSec:.9,endSec:1.2},{text:'falls',startSec:1.2,endSec:3.7}
 ]);
 assert.ok(e.motionTracks?.y?.length);
});
