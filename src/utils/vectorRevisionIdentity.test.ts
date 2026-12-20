import assert from 'node:assert/strict';
import test from 'node:test';
import {generateVectorGraphic,replaceVectorPath,validateVectorGraphic,vectorSvg} from './vectorForge';
import {prepareOutlineEdit} from './vectorPathOutline';

const paint=(name:string,x:number)=>({name,closed:true,fill:'#336699',stroke:'none',width:0,
 nodes:[{x,y:100},{x:x+100,y:100},{x:x+40,y:300}]});
const fixture=()=>validateVectorGraphic({title:'Current art',description:'Keep document metadata',
 paths:[{...paint('Concealed vessel',50),pathId:'vessel',hidden:true},
  {...paint('Vessel handle',190),pathId:'handle'},{...paint('Locked label',480),pathId:'label',locked:true}],
 groups:[{id:'parts',name:'Assembly',members:['vessel','handle']}]
});
test('actual model revision retains concealed path identity and group, ignoring generated path ID or lock',async t=>{
 const original=fixture();
 const requests:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string)=>{
  requests.push(url);
  const body=url.endsWith('/api/tags')?{models:[{name:'offline:latest',size:20000000}]}:{
   message:{content:JSON.stringify({title:'Model drawing',paths:[{...paint('Model name',100),pathId:'model-id',locked:true}]})}
  };
  return new Response(JSON.stringify(body));
 });
 const result=await generateVectorGraphic('Adjust vessel proportions','offline',new AbortController().signal,{graphic:original,index:0});
 assert.equal(requests.length,2);
 assert.equal(result.title,original.title);
 assert.equal(result.description,original.description);
 assert.equal(result.groups,original.groups);
 assert.deepEqual(result.groups?.[0].members,['vessel','handle']);
 assert.equal(result.paths[0].pathId,'vessel');
 assert.equal(result.paths[0].name,'Concealed vessel');
 assert.equal(result.paths[0].hidden,true);
 assert.equal(result.paths[0].locked,undefined);
 assert.equal(result.paths[0].nodes[0].x,100);
 assert.equal(result.paths[1],original.paths[1]);
 assert.equal(result.paths[2],original.paths[2]);
 const edited=prepareOutlineEdit(original,result)!;
 assert.doesNotMatch(vectorSvg(edited),/Concealed vessel/);
 assert.match(vectorSvg(edited),/Vessel handle/);
});
test('replacement cannot overwrite existing visibility or lock, or attach a novel ID to a legacy path',()=>{
 const original=validateVectorGraphic({title:'Legacy',paths:[{...paint('Locked but visible',45),locked:true}]});
 const result=replaceVectorPath(original,0,{title:'Model drawing',paths:[{...paint('Model art',70),hidden:true,pathId:'new-id'}]});
 assert.equal(result.paths[0].name,'Locked but visible');
 assert.equal(result.paths[0].hidden,undefined);
 assert.equal(result.paths[0].locked,true);
 assert.equal(result.paths[0].pathId,undefined);
 assert.match(vectorSvg(result),/Locked but visible/);
});
