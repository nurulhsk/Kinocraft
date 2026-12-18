import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composeDeviceStateChange,deviceStateVector,planDeviceStateChange} from './editorialDeviceState';
import {validateVector} from './vectorForge';

test('explicit, same-device before/after states provide a word-aligned onset',()=>{
 assert.deepEqual(planDeviceStateChange('The valve goes from closed to open.'),{subject:'valve',before:'closed',after:'open',revealAtWord:6});
 assert.deepEqual(planDeviceStateChange('The switch starts off, then it turns on.'),{subject:'switch',before:'off',after:'on',revealAtWord:6});
 assert.equal(planDeviceStateChange('Initially the switch is on, then the switch turns off.')?.after,'off');
});
test('do not invent a relation from unlikely, ambiguous, same-state or unsupported text',()=>{
 for(const text of ['The valve might go from closed to open.','The valve goes from closed to open?','The valve starts closed, then the switch turns on.','The valve goes from open to open.','The valve goes from on to off.','The motor goes from off to on.','The valve is open.','The valve goes from closed to open near the tanks.'])
  assert.equal(planDeviceStateChange(text),undefined,text);
});
test('render each physical state with independent native SVG path data',()=>{
 for(const [device,before,after] of [['valve','closed','open'],['switch','on','off']] as const){
  const a=deviceStateVector(device,before),b=deviceStateVector(device,after);
  validateVector(a);validateVector(b);
  assert.notDeepEqual(a.paths.map(p=>p.d),b.paths.map(p=>p.d));
 }
});
test('reveal after-state and connector at the word time; no incompatible geometry or invented data',()=>{
 const plan=planDeviceStateChange('The valve goes from closed to open.')!;
 for(const ratio of ['16:9','9:16'] as const){
  const layers=composeDeviceStateChange(plan,ratio,.22,2.04,4.5);
  assert.equal(layers.length,5);
  assert.equal(layers.filter(l=>l.vectorForge).length,3);
  assert.deepEqual(layers.map(l=>l.clipWindow?.start),[.22,.22,2.04,2.04,2.04]);
  assert.deepEqual(layers.filter(l=>l.text).map(l=>l.text),['BEFORE · CLOSED','AFTER · OPEN']);
  assert.ok(layers[4].motionTracks?.scale?.length===3&&layers[4].motionTracks.opacity?.length===3);
  for(const l of layers){assert.ok(l.x!>=0&&l.y!>=0&&l.x!+l.width!<=100&&l.y!+l.height!<=100);if(l.vectorForge)validateVector(l.vectorForge);}
 }
 assert.deepEqual(composeDeviceStateChange(plan,'16:9',0,.05,4),[]);
 assert.deepEqual(composeDeviceStateChange(plan,'16:9',0,3.8,4),[]);
});
