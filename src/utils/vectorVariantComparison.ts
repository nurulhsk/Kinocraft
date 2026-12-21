import {alternateTreatment,type VectorTreatment} from './vectorTreatment';

export type VariantState<T> =
 | {treatment:VectorTreatment;kind:'queued'|'running'|'failed'|'cancelled'|'duplicate'}
 | {treatment:VectorTreatment;kind:'ready';artwork:T};

export const vectorComparisonSlots=<T>(primary:VectorTreatment):VariantState<T>[]=>[
 {treatment:primary,kind:'queued'},{treatment:alternateTreatment(primary),kind:'queued'},
];
export const retryableVectorVariant=(kind:VariantState<unknown>['kind'])=>kind==='failed'||kind==='cancelled'||kind==='duplicate';

export function cancelVectorComparison<T>(slots:readonly VariantState<T>[]):VariantState<T>[]{
 return slots.map(slot=>slot.kind==='queued'||slot.kind==='running'?{treatment:slot.treatment,kind:'cancelled'}:slot);
}

type RunOptions<T>={
 slots:readonly VariantState<T>[];
 only:readonly VectorTreatment[];
 signal:AbortSignal;
 draw:(treatment:VectorTreatment, signal:AbortSignal)=>Promise<T>;
 identical:(a:T,b:T)=>boolean;
 publish:(snapshot:readonly VariantState<T>[])=>void;
};
/** Each ready artwork is published immediately. Abort prevents any late result from being published. */
export async function runVectorComparison<T>({slots,only,signal,draw,identical,publish}:RunOptions<T>):Promise<void>{
 let state=slots;
 for(const treatment of new Set(only)){
  if(signal.aborted)return;
  const index=state.findIndex(slot=>slot.treatment===treatment&&(slot.kind==='queued'||retryableVectorVariant(slot.kind)));
  if(index<0)continue;
  const update=(next:VariantState<T>)=>{
   state=state.map((slot,i)=>i===index?next:slot);
   publish(state);
  };
  update({treatment,kind:'running'});
  if(signal.aborted)return;
  try{
   const artwork=await draw(treatment,signal);
   if(signal.aborted)return;
   const same=state.some(slot=>slot.kind==='ready'&&identical(slot.artwork,artwork));
   update(same?{treatment,kind:'duplicate'}:{treatment,kind:'ready',artwork});
  }catch{
   if(signal.aborted)return;
   update({treatment,kind:'failed'});
  }
 }
}
