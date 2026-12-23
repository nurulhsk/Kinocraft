/** Text-only Qwen reviews named editable geometry, never claims image/pixel vision. */
export type VectorReviewLayer={key:string;name:string;placement:[number,number,number,number];fullBleed:boolean;bounds:[number,number,number,number];paths:{name:string;bounds:[number,number,number,number];fill:string}[];movable:boolean};
export type VectorReviewRequest={scene:number;caption:string;claim:string;layers:VectorReviewLayer[]};
export type VectorReviewReply={scene:number;move:null|{layer:string;dx:number;dy:number}};
export const MAX_VECTOR_REVIEW_SCENES=6;
export function parseVectorReviewReply(raw:unknown,request:VectorReviewRequest):VectorReviewReply|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).length!==2||x.scene!==request.scene||!Object.hasOwn(x,'move'))return null;
 if(x.move===null)return {scene:request.scene,move:null};
 if(!x.move||typeof x.move!=='object'||Array.isArray(x.move))return null;
 const m=x.move as Record<string,unknown>;
 if(Object.keys(m).length!==3||typeof m.layer!=='string'||!request.layers.some(layer=>layer.key===m.layer&&layer.movable)||
    typeof m.dx!=='number'||typeof m.dy!=='number'||!Number.isFinite(m.dx)||!Number.isFinite(m.dy)||Math.abs(m.dx)>60||Math.abs(m.dy)>60||(!m.dx&&!m.dy))return null;
 return {scene:request.scene,move:{layer:m.layer,dx:m.dx,dy:m.dy}};
}
