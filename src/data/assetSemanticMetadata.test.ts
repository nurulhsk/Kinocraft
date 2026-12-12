import test from 'node:test';
import assert from 'node:assert/strict';
import type { LibraryAsset } from '../types/studio';
import { enrichAssetSemanticMetadata } from './assetSemanticMetadata';
const asset = {id:'a',name:'Microscope Icon',category:'Icons',industry:'Education',tags:['icon'],description:'Editable icon',elementTemplate:{type:'vector-icon',lucideIconName:'microscope'}} as LibraryAsset;
test('exact icon receives meaningful tags without changing template or source',()=>{
 const result=enrichAssetSemanticMetadata(asset);assert.ok(result.tags.includes('laboratory research'));assert.equal(result.elementTemplate,asset.elementTemplate);assert.deepEqual(asset.tags,['icon']);assert.equal(enrichAssetSemanticMetadata(result),result);
});
test('custom assets and unknown identifiers remain untouched',()=>{
 const custom={...asset,isCustom:true};assert.equal(enrichAssetSemanticMetadata(custom),custom);
 const unknown={...asset,elementTemplate:{...asset.elementTemplate,lucideIconName:'constructor'}};assert.equal(enrichAssetSemanticMetadata(unknown),unknown);
});
