/** A snapshot may be scheduled by a timer and flushed by multiple lifecycle events. */
export function createSaveTrigger(save:()=>void) {
  let pending = true;
  return {
    flush: () => { if (!pending) return; pending = false; save(); },
    cancel: () => { pending = false; },
  };
}
/** Only attach beforeunload when leaving could lose work or media. */
export function shouldWarnBeforeLeaving(status:string):boolean {
  return status === 'Saving…' || status.startsWith('NOT SAVED') || status.includes('missing media');
}
