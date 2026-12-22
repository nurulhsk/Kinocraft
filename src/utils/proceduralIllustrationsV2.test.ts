import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDetailedIllustration,DETAIL_FAMILIES,illustrationSeed} from './proceduralIllustrationsV2';
import {validateVector,vectorSvg} from './vectorDocument';
test('all families and palettes validate across 100 seeds, with geometric variation',()=>{
 for(const family of DETAIL_FAMILIES){const signatures=new Set<string>();for(let seed=0;seed<100;seed++){for(const palette of ['editorial','earth','monochrome'] as const){const doc=buildDetailedIllustration(family,seed,palette);validateVector(doc);assert.match(vectorSvg(doc),/<path/);assert.ok(doc.paths.length<=100);signatures.add(JSON.stringify(doc.paths.map(p=>p.d)));}}assert.ok(signatures.size>=3,family);}
});
test('deterministic geometry and independent edits',()=>{const seed=illustrationSeed('scene 1|factory');const a=buildDetailedIllustration('factory',seed),b=buildDetailedIllustration('factory',seed);assert.deepEqual(a,b);a.paths[0].fill='#ffffff';assert.notDeepEqual(a,b);});
