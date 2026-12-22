import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createImageReadinessCache} from './imageReadinessCache';
function fixture(){let calls=0;const img={src:'blob:a',currentSrc:'blob:a',complete:true,naturalWidth:100,decode:async()=>{calls++;}};return {img,element:img as unknown as HTMLImageElement,calls:()=>calls};}
test('same ready node avoids repeated decode',async()=>{const f=fixture(),ready=createImageReadinessCache();for(let i=0;i<600;i++)await ready(f.element);assert.equal(f.calls(),1);});
test('changed source or incomplete image invalidates',async()=>{const f=fixture(),ready=createImageReadinessCache();await ready(f.element);f.img.currentSrc='blob:b';await ready(f.element);f.img.complete=false;await ready(f.element);assert.equal(f.calls(),3);});
test('new nodes and new export caches are independent',async()=>{const a=fixture(),b=fixture(),ready=createImageReadinessCache();await ready(a.element);await ready(b.element);await createImageReadinessCache()(a.element);assert.equal(a.calls(),2);assert.equal(b.calls(),1);});
test('failed decode is never cached',async()=>{const f=fixture(),ready=createImageReadinessCache();f.img.decode=async()=>{throw Error('broken');};await assert.rejects(ready(f.element));await assert.rejects(ready(f.element));});
