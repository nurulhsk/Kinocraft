/** Only a completed output receipt may set progress to 100. */
export function normalizeExportProgress(previous:number,reported:number):number {
 const base=Number.isFinite(previous)?Math.max(0,Math.min(99,Math.floor(previous))):0;
 if(!Number.isFinite(reported))return base;
 return Math.max(base,Math.min(99,Math.max(0,Math.floor(reported))));
}
