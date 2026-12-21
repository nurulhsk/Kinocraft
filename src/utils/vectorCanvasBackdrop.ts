export type VectorCanvasBackdrop='editor'|'light'|'dark'|'custom';
export const DEFAULT_VECTOR_CUSTOM_BACKDROP='#4078a8';
export function vectorCanvasBackdropFill(mode:VectorCanvasBackdrop,custom:string):string|undefined{
 if(mode==='light')return '#f8fafc';
 if(mode==='dark')return '#222c3a';
 if(mode==='custom')return /^#[\da-f]{6}$/i.test(custom)?custom.toLowerCase():DEFAULT_VECTOR_CUSTOM_BACKDROP;
 return undefined;
}
