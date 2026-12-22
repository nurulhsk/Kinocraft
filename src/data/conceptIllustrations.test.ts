import test from 'node:test';
import assert from 'node:assert/strict';
import {getConceptIllustrations} from './conceptIllustrations';
import {curatedAssetPhrases} from './assetSemanticMetadata';
test('concept illustrations have distinct stable identities and SVG artwork',()=>{const a=getConceptIllustrations();assert.equal(a.length,4);assert.equal(new Set(a.map(x=>x.id)).size,4);assert.equal(new Set(a.map(x=>x.thumbnailUrl)).size,4);for(const x of a){assert.equal(x.elementTemplate.type,'image');assert.ok(decodeURIComponent(x.thumbnailUrl!).includes('viewBox="0 0 480 300"'));assert.ok(curatedAssetPhrases(x).length);}});
