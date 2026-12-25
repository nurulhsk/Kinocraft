/** Allocate an unshared output name without sweeping the shared origin.
 * Successful disk-backed Files must remain present while a download owns
 * them; only a failed job may remove the path it created. */
export async function allocateOwnedOpfsExport(
  directory: Pick<FileSystemDirectoryHandle,'getFileHandle'|'removeEntry'>,
  extension:string,
  uuid:()=>string=()=>crypto.randomUUID(),
) {
  if(extension!=='mp4'&&extension!=='webm')throw new Error('Unsupported export extension');
  for(let attempt=0;attempt<6;attempt++){
    const token=uuid();
    if(!/^[a-zA-Z0-9_-]{16,80}$/.test(token))throw new Error('Invalid export identity');
    const name=`render-${token}.${extension}`;
    try { await directory.getFileHandle(name); continue; }
    catch(error) {
      if(!(error&&typeof error==='object'&&(error as {name?:string}).name==='NotFoundError'))throw error;
    }
    const handle=await directory.getFileHandle(name,{create:true});
    let published=false, disposed=false;
    return {
      name,handle,
      async finish(mimeType:string):Promise<Blob>{
        const file=await handle.getFile();
        if(!file.size)throw new Error('Frame-exact export produced no data');
        const blob=file.type===mimeType?file:new Blob([file],{type:mimeType});
        published=true;
        return blob;
      },
      async discardFailed():Promise<void>{
        if(published||disposed)return;
        disposed=true;
        await directory.removeEntry(name).catch(()=>{});
      },
    };
  }
  throw new Error('Unable to allocate independent export file');
}
