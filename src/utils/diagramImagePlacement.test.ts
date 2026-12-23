import test from 'node:test';
import assert from 'node:assert/strict';
import {diagramImagePlacement} from './diagramImagePlacement';

test('full-bleed square vector crops exactly like centered object-cover in landscape and vertical', () => {
  assert.deepEqual(diagramImagePlacement(1000,1000,1920,1080,true),
    {sx:0,sy:218.75,sw:1000,sh:562.5,dx:0,dy:0,dw:1920,dh:1080});
  assert.deepEqual(diagramImagePlacement(1000,1000,1080,1920,true),
    {sx:218.75,sy:0,sw:562.5,sh:1000,dx:0,dy:0,dw:1080,dh:1920});
});
test('ordinary diagram retains aspect and centered contain margins, invalid inputs decline', () => {
  assert.deepEqual(diagramImagePlacement(1000,1000,1920,1080,false),
    {sx:0,sy:0,sw:1000,sh:1000,dx:420,dy:0,dw:1080,dh:1080});
  assert.equal(diagramImagePlacement(0,1000,1920,1080,true),null);
  assert.equal(diagramImagePlacement(1000,1000,1920,Infinity,true),null);
});
