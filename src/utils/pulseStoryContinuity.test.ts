import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pulseStoryReference} from './pulseStoryContinuity';
import type {LibraryAsset} from '../types/studio';
const river={name:'River',elementTemplate:{type:'vector-icon'}} as LibraryAsset;
test('explicit references retain identity',()=>{for(const text of ['This river flows','That river flows','The same river flows'])assert.equal(pulseStoryReference(text,[river],true),river);});
test('ambiguous, negative and chapter-boundary references are rejected',()=>{for(const text of ['It flows','This river may flow','This tree grows','This river does not flow'])assert.equal(pulseStoryReference(text,[river],true),undefined);assert.equal(pulseStoryReference('This river flows',[river,river],true),undefined);assert.equal(pulseStoryReference('This river flows',[river],false),undefined);});
