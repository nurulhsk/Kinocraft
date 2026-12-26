import test from 'node:test';
import assert from 'node:assert/strict';
import {createTemplateCommand,validatePulseCommands,validateTemplateSelection} from './pulseCommands';
import type {LibraryAsset} from '../types/studio';
const c=createTemplateCommand('scene','asset','dm-compare')!;
test('valid scene scoped command',()=>{assert.equal(c.engine,'pulsecut');assert.equal(c.capability,'data-motion');assert.equal(validatePulseCommands([c],'scene').ok,true);assert.equal(validatePulseCommands([],'scene').ok,true);});
test('reject wrong target, operation, fallback, family and duplicate',()=>{for(const p of [[c,c],[{...c,operation:'execute'}],[{...c,fallback:'delete'}],[{...c,parameters:{...c.parameters,graphicKind:'gm-highlight'}}]])assert.equal(validatePulseCommands(p,'scene').ok,false);assert.equal(validatePulseCommands([c],'other').ok,false);});
test('reject unknown or inherited family',()=>{for(const k of ['constructor','unknown','dm-','dm- bad'])assert.equal(createTemplateCommand('scene','asset',k),undefined);});
test('approved visible unlinked template required',()=>{const a={id:'asset',elementTemplate:{type:'animated-graphic',graphicKind:'dm-compare'}} as LibraryAsset;assert.equal(validateTemplateSelection('scene',[a],[a]),true);assert.equal(validateTemplateSelection('scene',[a],[]),false);assert.equal(validateTemplateSelection('scene',[a],[{...a,elementTemplate:{...a.elementTemplate,hidden:true}}]),false);});
test('reject ambiguous catalog identity and repeated asset IDs across engine families',()=>{
 const a={id:'asset',elementTemplate:{type:'animated-graphic',graphicKind:'dm-compare'}} as LibraryAsset;
 const b={...a,elementTemplate:{...a.elementTemplate,graphicKind:'gm-highlight'}} as LibraryAsset;
 assert.equal(validateTemplateSelection('scene',[a],[a,b]),false);
 assert.equal(validateTemplateSelection('scene',[a,b],[a,b]),false);
 assert.equal(validateTemplateSelection('scene',[a],[a,a]),false);
});
