import assert from 'node:assert/strict';
import test from 'node:test';
import {cancelVectorComparison,runVectorComparison,vectorComparisonSlots,type VariantState} from './vectorVariantComparison';
import type {VectorTreatment} from './vectorTreatment';

test('first artwork is published while second runs and ignored after late completion when cancelled',async()=>{
 const ctl=new AbortController();
 let resolve:(value:string)=>void=()=>{};
 const second=new Promise<string>(r=>{resolve=r;});
 let slots:readonly VariantState<string>[]=vectorComparisonSlots('clean');
 const run=runVectorComparison({
  slots,only:['clean','dimensional'],signal:ctl.signal,
  draw:async style=>style==='clean'?'First editable drawing':second,
  identical:(a,b)=>a===b,publish:state=>{slots=state;},
 });
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(slots.map(p=>p.kind),['ready','running']);
 ctl.abort();slots=cancelVectorComparison(slots);
 resolve('Stale artwork');await run;
 assert.deepEqual(slots,[{treatment:'clean',kind:'ready',artwork:'First editable drawing'},{treatment:'dimensional',kind:'cancelled'}]);
});
test('failure keeps the previous artwork and retry triggers only that treatment',async()=>{
 let slots:readonly VariantState<string>[]=vectorComparisonSlots('clean');
 const requests:VectorTreatment[]=[];
 const run=(only:VectorTreatment[],draw:(style:VectorTreatment)=>Promise<string>)=>runVectorComparison({
  slots,only,signal:new AbortController().signal,draw:async style=>{requests.push(style);return draw(style);},
  identical:(a,b)=>a===b,publish:state=>{slots=state;},
 });
 await run(['clean','dimensional'],async style=>{if(style==='dimensional')throw Error('failed privately');return 'A';});
 assert.deepEqual(slots.map(p=>p.kind),['ready','failed']);
 const first=slots[0];
 await run(['clean','dimensional'],async ()=> 'B');
 assert.deepEqual(requests,['clean','dimensional','dimensional']);
 assert.equal(slots[0],first);
 assert.deepEqual(slots.map(p=>p.kind),['ready','ready']);
});
test('equivalent duplicate is explicit and retry never replaces another ready artwork',async()=>{
 let slots:readonly VariantState<string>[]=vectorComparisonSlots('technical');
 const run=(only:VectorTreatment[],draw:()=>Promise<string>)=>runVectorComparison({
  slots,only,signal:new AbortController().signal,draw,identical:(a,b)=>a.toLowerCase()===b.toLowerCase(),
  publish:state=>{slots=state;},
 });
 await run(['technical','dimensional'],async()=> 'Same shape');
 assert.deepEqual(slots.map(p=>p.kind),['ready','duplicate']);
 await run(['dimensional'],async()=> 'Other shape');
 assert.deepEqual(slots,[{treatment:'technical',kind:'ready',artwork:'Same shape'},{treatment:'dimensional',kind:'ready',artwork:'Other shape'}]);
});
test('cancelling before dispatch marks waiting slots without making a provider request',async()=>{
 const ctl=new AbortController();ctl.abort();
 const slots=vectorComparisonSlots<string>('ornamental');
 let count=0;
 await runVectorComparison({
  slots,only:slots.map(s=>s.treatment),signal:ctl.signal,draw:async()=>{count++;return '';},
  identical:()=>false,publish:()=>{assert.fail('Abort must not publish');},
 });
 assert.equal(count,0);assert.deepEqual(cancelVectorComparison(slots).map(s=>s.kind),['cancelled','cancelled']);
});
