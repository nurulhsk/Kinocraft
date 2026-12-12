/** The timeout includes receiving and parsing the small JSON response. No video bodies are buffered here. */
export async function exportJsonRequest(path:string, init:RequestInit={}, signal?:AbortSignal, timeoutMs=path.endsWith('/finish')?60*60*1000:120000):Promise<any> {
  const timeout=AbortSignal.timeout(timeoutMs);
  const combined=signal?AbortSignal.any([signal,timeout]):timeout;
  try {
    const response=await fetch(`/api/offline-export${path}`,{...init,signal:combined});
    if(!response.ok){let message=`Export request failed (${response.status})`;try{message=(await response.json()).error??message;}catch{combined.throwIfAborted();}throw new Error(message);}
    return await response.json();
  } catch(error) {
    if(timeout.aborted&&!signal?.aborted)throw new Error('Export request timed out. Retry the export.');
    throw error;
  }
}
