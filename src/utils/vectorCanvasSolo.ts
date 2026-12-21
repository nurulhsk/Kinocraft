type CanvasPath={hidden?:boolean};
export function vectorCanvasSoloIndex(paths:readonly CanvasPath[]|undefined,selected:number,requested:boolean,eligible:boolean){
 return requested&&eligible&&Number.isInteger(selected)&&paths?.[selected]&&!paths[selected].hidden?selected:undefined;
}

export function vectorCanvasVisibleRows<T extends {index:number}>(rows:T[],soloIndex:number|undefined):T[]{
 return soloIndex===undefined?rows:rows.filter(row=>row.index===soloIndex);
}
