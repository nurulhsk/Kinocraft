import {LABELS,features,baselineLabels} from './features.mjs';
import MODEL from './editorialWeights.mjs';
import PROMOTION from './editorialPromotion.mjs';
function softmax(logits) {
 const max=Math.max(...logits); const exp=logits.map(v=>Math.exp(v-max)); const sum=exp.reduce((a,b)=>a+b,0); return exp.map(v=>v/sum);
}
export function predict(text,context={},duration=6) {
 const f=features(text,context,duration);
 const supported=[...f].map(([key])=>key).filter(key=>Object.hasOwn(MODEL.vocab,key));
 // Structural features (language, duration and bias) cannot establish semantic familiarity.
 // Previous-context cues alone cannot establish current topic either.
 const unknown=!supported.some(k=>k.startsWith('c:')||k.startsWith('w:'))&&supported.filter(k=>k.startsWith('g:')).length<3; const out={modelVersion:MODEL.version,unknown};
 for(const axis of Object.keys(LABELS)) {
  const m=MODEL.axes[axis]; const logits=m.weights.map(w=>{let z=0;for(const [key,v] of f){const i=MODEL.vocab[key];if(i!==undefined)z+=w[i]*v;} return z/m.temperature;});
  const p=softmax(logits);
  // Scores remain the full-model calibrated probabilities. Never renormalize to
  // artificially inflate confidence after denying unavailable candidates.
  const ranked=LABELS[axis].map((label,i)=>({label,confidence:p[i]})).filter(r=>axis!=='route'||!context.availableRoutes||context.availableRoutes.includes(r.label)).sort((a,b)=>b.confidence-a.confidence);
  const best=ranked[0]||{label:null,confidence:0};
  const candidateAccepted=!unknown&&best.label!==null&&best.confidence>=m.threshold;
  out[axis]={...best,ranked,candidateAccepted,accepted:candidateAccepted&&PROMOTION.version===MODEL.version&&PROMOTION.enabled[axis]===true,threshold:m.threshold};
 }
 return out;
}
export function baselinePredict(text,context={},duration=6) {
 const y=baselineLabels(text,context,duration);
 return Object.fromEntries(Object.entries(y).map(([k,label])=>[k,{label,confidence:null,accepted:label!==null,ranked:label?[{label,confidence:null}]:[]}]));
}
