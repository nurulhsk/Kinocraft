import test from 'node:test';import assert from 'node:assert/strict';
import {splitTranscriptIntoSceneUnits} from './voiceoverEngine';
import {offlineEnvironmentRoles} from './offlineIntelligence';
import {planSourceBoundContext} from './sourceBoundContextComposition';
import {analyzeNarrationRelation} from './offlineDirector';
test('comparison labels and literal numbers remain one scene rather than three fragments',()=>{
 const line='Solar: 40 percent versus Wind: 60 percent.';
 assert.deepEqual(splitTranscriptIntoSceneUnits(line+' A bank receives a loan deposit.'),[line,'A bank receives a loan deposit.']);
});
test('temporal lead-in and transformation stay attached, retain original source language and words',()=>{
 const scripts=['The next day, people gather by a bridge.','An old industrial corporation becomes a guardian of nature.','At 30 meters, red light is already gone.','পরদিন, কৃষক নদীতে যায়।','अगले दिन, लोग नदी के किनारे आए।'];
 for(const line of scripts)assert.deepEqual(splitTranscriptIntoSceneUnits(line),[line],line);
});
test('real short enumerations retain 3 meaningful units, without deleting punctuation or spoken words',()=>{
 const line='Clean energy, clean technology, and clean transportation.';
 assert.deepEqual(splitTranscriptIntoSceneUnits(line),['Clean energy,','clean technology,','and clean transportation.']);
 assert.equal(splitTranscriptIntoSceneUnits(line).join(' '),line);
});
test('a planet is not a ground layer, local earthly terrain remains valid',()=>{
 assert.deepEqual(offlineEnvironmentRoles('The sun is a star, and the Earth orbits the sun.'),['sun']);
 assert.ok(offlineEnvironmentRoles('Roots grow in the earth beneath the tree.').includes('ground'));
 assert.ok(offlineEnvironmentRoles('The sun shines above dry soil.').includes('ground'));
});
test('shared negation policy is used by context and discourse, including contractions',()=>{
 assert.ok(planSourceBoundContext('No wonder the train approaches the railway station on the tracks.'));
 assert.equal(analyzeNarrationRelation('The cart doesn’t move because the brake is fixed.'),undefined);
});
