import {MOTION_LABELS,motionFeatures,allowedMotionLabels,strongMotionBaseline} from './motionFeaturesV03.mjs';
import MODEL from './motionWeightsV03.mjs';
import PROMOTION from './motionPromotionV03.mjs';
export {strongMotionBaseline};
export function predictMotion(text,context={},duration=6){
 const f=motionFeatures(text,context,duration),known=[...f.keys()].filter(k=>Object.hasOwn(MODEL.vocab,k));
 const unknown=!known.some(k=>k.startsWith('c:')||k.startsWith('w:'))&&known.filter(k=>k.startsWith('g:')).length<3;
 const z=MODEL.weights.map(w=>{let v=0;for(const [k,n] of f){const i=MODEL.vocab[k];if(i!==undefined)v+=w[i]*n;}return v/MODEL.temperature;}),max=Math.max(...z),p=z.map(v=>Math.exp(v-max)),sum=p.reduce((a,b)=>a+b,0);
 const allowed=allowedMotionLabels(context.route,context.candidateType);
 const ranked=MOTION_LABELS.map((label,i)=>({label,confidence:p[i]/sum})).filter(r=>allowed.includes(r.label)).sort((a,b)=>b.confidence-a.confidence);
 const best=ranked[0]??{label:null,confidence:0},threshold=best.label?MODEL.thresholds[best.label]??1.01:1.01;
 const candidateAccepted=!unknown&&best.label!==null&&best.confidence>=threshold;
 return {...best,ranked,threshold,unknown,candidateAccepted,accepted:candidateAccepted&&PROMOTION.version===MODEL.version&&PROMOTION.labels.includes(best.label),modelVersion:MODEL.version,baseline:strongMotionBaseline(text,context)};
}
