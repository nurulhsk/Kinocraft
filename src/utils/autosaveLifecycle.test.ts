import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSaveTrigger,shouldWarnBeforeLeaving} from './autosaveLifecycle';
test('timer and lifecycle flushes enqueue a snapshot only once',()=>{let calls=0;const t=createSaveTrigger(()=>calls++);t.flush();t.flush();t.flush();assert.equal(calls,1);});
test('superseded snapshots do not enqueue after cancellation',()=>{let calls=0;const old=createSaveTrigger(()=>calls++);old.cancel();old.flush();assert.equal(calls,0);const next=createSaveTrigger(()=>calls++);next.flush();assert.equal(calls,1);});
test('pending writes and incomplete media warn before leaving',()=>{for(const status of ['Saving…','NOT SAVED: quota exceeded','Project data saved; 2 missing media file(s). Reattach expired imports.'])assert.equal(shouldWarnBeforeLeaving(status),true);for(const status of ['Saved locally','Loading projects…'])assert.equal(shouldWarnBeforeLeaving(status),false);});
