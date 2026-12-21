import {transformVectorGroup,type GroupGraphic} from './vectorGroup';
import type {TransformPoint,VectorTransform} from './vectorTransform';

export type GroupTransformFields={
 kind:'translate'|'rotate'|'scale';x:string;y:string;angle:string;percent:string;
 pivot:'center'|'custom';pivotX:string;pivotY:string;
};
type GroupTransformDraft={source:GroupGraphic;groupId:string;key:string;next:GroupGraphic};
type DraftResult={ok:true;draft:GroupTransformDraft}|{ok:false;message:string};

export function stageVectorGroupTransform(source:GroupGraphic,groupId:string,fields:GroupTransformFields):DraftResult{
 const read=(value:string)=>value.trim()?Number(value):NaN;
 const required=(...values:number[])=>values.every(n=>Number.isFinite(n));
 let operation:VectorTransform;
 if(fields.kind==='translate'){
  const x=read(fields.x),y=read(fields.y);
  if(!required(x,y))return {ok:false,message:'Enter both group offsets.'};
  if(x===0&&y===0)return {ok:false,message:'Enter an offset to preview movement.'};
  operation={kind:'translate',x,y};
 }else{
  let pivot:TransformPoint|undefined;
  if(fields.pivot==='custom'){
   const x=read(fields.pivotX),y=read(fields.pivotY);
   if(!required(x,y)||x<0||x>1000||y<0||y>1000)
    return {ok:false,message:'Enter both pivot coordinates between 0 and 1000.'};
   pivot=[x,y];
  }
  if(fields.kind==='rotate'){
   const degrees=read(fields.angle);
   if(!required(degrees)||degrees%360===0)return {ok:false,message:'Enter a rotation other than a whole turn.'};
   operation={kind:'rotate',degrees,pivot};
  }else{
   const scale=read(fields.percent);
   if(!required(scale)||scale<=0||scale===100)return {ok:false,message:'Enter a positive scale other than 100%.'};
   operation={kind:'scale',x:scale/100,y:scale/100,pivot};
  }
 }
 const result=transformVectorGroup(source,groupId,operation);
 return result.ok?{ok:true,draft:{source,groupId,key:JSON.stringify(fields),next:result.graphic}}:result;
}

export function currentVectorGroupDraft(draft:GroupTransformDraft|null,source:GroupGraphic,groupId:string|undefined,fields:GroupTransformFields){
 return draft&&draft.source===source&&draft.groupId===groupId&&draft.key===JSON.stringify(fields)?draft.next:undefined;
}
