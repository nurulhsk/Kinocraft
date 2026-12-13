import {collectBlobReferences} from './mediaReferences';

/** Media references use saved blob URLs as keys, never as durable playback URLs. */
export function missingMediaReferences(projects:unknown,available:ReadonlySet<string>,declaredMissing:readonly string[]=[]):string[]{
 const missing=new Set(declaredMissing);
 for(const key of collectBlobReferences(projects))if(!available.has(key))missing.add(key);
 return [...missing];
}

/** Validate both legacy inline blobs and v2 records before allocating object URLs. */
export function inspectSnapshotMedia(projects:unknown,records:ReadonlyArray<readonly [string,unknown]>,declaredMissing:readonly string[]=[]){
 const available=new Map<string,Blob>();
 const invalid=new Set<string>();
 for(const [key,value] of records){
  if(value instanceof Blob)available.set(key,value);
  else invalid.add(key);
 }
 return {available,missing:missingMediaReferences(projects,new Set(available.keys()),[...declaredMissing,...invalid])};
}
