import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
const bom=JSON.parse(readFileSync('npm-sbom.cdx.json','utf8'));
assert.equal(bom.bomFormat,'CycloneDX');
assert.ok(Array.isArray(bom.components)&&Array.isArray(bom.dependencies));
const identity=(name,version)=>name+'@'+version;
const expected=new Map();
for(const [path,v] of Object.entries(lock.packages)){
  if(!path)continue;
  const name=v.name||path.split('node_modules/').at(-1);
  const key=identity(name,v.version);
  if(!expected.has(key))expected.set(key,[]);
  expected.get(key).push(path);
}
const actual=new Set(bom.components.map(c=>identity(c.group?c.group+'/'+c.name:c.name,c.version)));
const missing=[...expected].filter(([key])=>!actual.has(key)).map(([identity,paths])=>({identity,paths}));
const extra=[...actual].filter(key=>!expected.has(key));
const refs=[bom.metadata?.component,...bom.components].map(c=>c?.['bom-ref']).filter(Boolean);
const refSet=new Set(refs);
const unresolved=bom.dependencies.flatMap(d=>[d.ref,...(d.dependsOn||[])]).filter(r=>!refSet.has(r));
const report={lockEntries:Object.keys(lock.packages).length-1,uniqueLockIdentities:expected.size,sbomComponents:bom.components.length,uniqueSbomIdentities:actual.size,duplicateLockIdentities:[...expected].filter(([,paths])=>paths.length>1).map(([identity,paths])=>({identity,paths})),missing,extra,unresolved,duplicateRefs:refs.length-refSet.size};
writeFileSync('npm-sbom-reconciliation.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
assert.equal(missing.length,0,'Missing lockfile package identities in SBOM');
assert.equal(extra.length,0,'Unexpected SBOM package identities');
assert.equal(unresolved.length,0,'Unresolved SBOM references');
assert.equal(report.duplicateRefs,0,'Duplicate SBOM references');
