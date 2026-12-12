import {test} from 'node:test';
import assert from 'node:assert/strict';
import {refinePulseHierarchy} from './pulseVisualHierarchy';
import {planPulseComposition} from './pulseComposition';
import {scorePulseLayout} from './pulseMultiPass';
import type {LibraryAsset} from '../types/studio';
const assets=[{elementTemplate:{type:'image',width:30,height:20}},{elementTemplate:{type:'vector-icon',width:20,height:20}}] as LibraryAsset[];
test('mixed media establishes focal hierarchy safely',()=>{for(const ratio of ['16:9','9:16','4:5','1:1'] as const){const base=planPulseComposition(assets,ratio,'statement',true);const out=refinePulseHierarchy(assets,ratio,'statement',true,base,false);assert.ok(Number.isFinite(scorePulseLayout(out,true)));assert.ok(out[0][2]*out[0][3]>=base[0][2]*base[0][3]-1e-6); }const base=planPulseComposition(assets,'16:9','statement',false);assert.notDeepEqual(refinePulseHierarchy(assets,'16:9','statement',false,base,false),base);});
test('protects lists, routed scenes and narrative relationships',()=>{const base=planPulseComposition(assets,'16:9','statement',false);assert.equal(refinePulseHierarchy(assets,'16:9','statement',false,base,true),base);for(const relation of ['contrast','cause','continuation'])assert.equal(refinePulseHierarchy(assets,'16:9',relation,false,base,false),base);});

import {emphasizePulseSubject} from './pulseVisualHierarchy';
const icons=['Tree','House'].map(name=>({name,elementTemplate:{type:'vector-icon',width:20,height:20}})) as LibraryAsset[];
test('explicit focus establishes icon hierarchy without moving centers',()=>{for(const ratio of ['16:9','9:16','4:5','1:1'] as const){const base=planPulseComposition(icons,ratio,'statement',false);const out=emphasizePulseSubject('Tree and house; focus on the house.',icons,base,false,false);assert.deepEqual(out[1],base[1]);assert.ok(out[0][2]*out[0][3]<=out[1][2]*out[1][3]/1.5+1e-6);assert.ok(Math.abs(out[0][0]+out[0][2]/2-base[0][0]-base[0][2]/2)<1e-6);assert.ok(Number.isFinite(scorePulseLayout(out,false)));}});
test('focus requires exact unique approved name and safe context',()=>{const base=planPulseComposition(icons,'16:9','statement',false);for(const text of ['Tree and house','Focus on unknown','Do not focus on house','Compare tree and house; focus on house','Focus on house?'])assert.equal(emphasizePulseSubject(text,icons,base,false,false),base);assert.equal(emphasizePulseSubject('Focus on house',icons,base,false,true),base);assert.equal(emphasizePulseSubject('Focus on tree',[icons[0],icons[0]],base,false,false),base);});
