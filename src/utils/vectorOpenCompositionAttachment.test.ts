import test from 'node:test';
import assert from 'node:assert/strict';
import {planOpenVectorComposition,critiqueOpenVectorDirection,type OpenVectorBlueprint} from './vectorOpenComposition';
import {compileVectorForgeDirection,vectorDirectionManifest} from './vectorDirectedDrawing';
import {pulseVectorForgeElements} from './pulseVectorForgeProducer';
const base:OpenVectorBlueprint={version:1,title:'Handled vessel',parts:[
 {id:'body',label:'body',form:'vessel',color:'#527fa8',width:280,height:300,relation:'center'},
 {id:'handle',label:'handle',form:'ring',color:'#527fa8',width:130,height:180,relation:'right',target:'body'}]};
test('existing separated directional forms keep their meaning; explicit internal join uses painted incidence',()=>{
 const open=planOpenVectorComposition(base);assert.ok(open.ok);
 const joined=structuredClone(base);joined.parts[1].attachment='joined';
 const fixed=planOpenVectorComposition(joined);assert.ok(fixed.ok);
 const extent=(result:typeof fixed,id:string)=>vectorDirectionManifest(result.direction,compileVectorForgeDirection(result.direction).graphic).find(p=>p.id===id+'-0')!.bounds;
 const a=extent(open,'body'),b=extent(open,'handle');assert.ok(b.left>a.right);
 const c=extent(fixed,'body'),d=extent(fixed,'handle');assert.ok(d.left<c.right&&d.right>c.right);
 assert.ok(Math.min(c.bottom,d.bottom)>Math.max(c.top,d.top));
 const corrupted=structuredClone(fixed.direction);
 for(const cmd of corrupted.commands){if(cmd.kind==='path'&&cmd.path.pathId?.startsWith('handle-'))for(const n of [cmd.path.nodes,...(cmd.path.contours??[])].flat()){n.x+=160;if(n.in)n.in[0]+=160;if(n.out)n.out[0]+=160;}}
 assert.ok(critiqueOpenVectorDirection(joined,corrupted).some(x=>x.includes('attachment disconnected')));
 const invalid=structuredClone(joined);invalid.parts[1].relation='inside';assert.equal(planOpenVectorComposition(invalid).ok,false);
});
test('joined repeated side parts and rotated parts maintain native independent identity',()=>{
 const bp:OpenVectorBlueprint={version:1,title:'Paired housing',parts:[
 {id:'bridge',label:'bridge',form:'beam',color:'#2a3343',width:110,height:60,relation:'center'},
 {id:'side',label:'side',form:'capsule',color:'#233b55',width:120,height:260,relation:'either-side',count:2,target:'bridge',attachment:'joined'},
 {id:'dial',label:'dial',form:'beam',color:'#7f8994',width:75,height:35,angle:90,relation:'above',target:'bridge',attachment:'joined'}]};
 const r=planOpenVectorComposition(bp);assert.ok(r.ok);
 const graphic=compileVectorForgeDirection(r.direction).graphic,manifest=vectorDirectionManifest(r.direction,graphic);
 const layers=pulseVectorForgeElements({subject:'paired housing',direction:r.direction,graphic,manifest,sourceMention:{sourceText:'paired housing',sourceIndex:2,editorialRole:'subject'}},{x:15,y:10,width:75,height:70},'j',0);
 assert.equal(layers.length,4);assert.equal(new Set(layers.map(e=>e.id)).size,4);
 assert.equal(new Set(layers.map(e=>e.semanticVisualObject!.groupId)).size,1);
 assert.equal(layers.filter(e=>e.semanticVisualObject!.role==='primary').length,1);
 assert.ok(layers.every(e=>e.vectorGraphic!.paths.length>0));
});
test('native pipe material outlines actual enamel geometry instead of bypassing validation',()=>{
 const bp:OpenVectorBlueprint={version:1,title:'Conduit fixture',lighting:'upper-right',parts:[
 {id:'stem',label:'stem',form:'pipe',color:'#9baeba',width:80,height:250,relation:'center',material:'metal'},
 {id:'shade',label:'shade',form:'dome',color:'#d4ae62',width:245,height:130,relation:'above',target:'stem',attachment:'joined'}]};
 const r=planOpenVectorComposition(bp);assert.ok(r.ok);
 const g=compileVectorForgeDirection(r.direction).graphic,paint=g.paths.find(p=>p.name.includes('conduit enamel'))!;
 assert.ok(paint.closed);assert.equal(paint.stroke,'none');assert.equal(paint.fill,'#9baeba');assert.ok(paint.gradient?.kind==='linear');assert.ok(paint.nodes.length>=4);
 const bad=structuredClone(r.direction);
 for(const cmd of bad.commands)if(cmd.kind==='path'&&cmd.path.pathId===paint.pathId)delete cmd.path.gradient;
 assert.ok(critiqueOpenVectorDirection(bp,bad).some(e=>e.includes('material/lighting missing')));
});
test('explicit existing structural narration can bind a directional attachment, not only a typed oracle',()=>{
 const source='A ceramic mug composed of a blue vessel named body; a small blue ring named handle attached to the right of body';
 const actual=planOpenVectorComposition(source);assert.ok(actual.ok);
 assert.equal(actual.blueprint.parts[1].attachment,'joined');
 const graphic=compileVectorForgeDirection(actual.direction).graphic,manifest=vectorDirectionManifest(actual.direction,graphic);
 assert.ok(manifest[1].bounds.left<manifest[0].bounds.right);
 const separated=planOpenVectorComposition(source.replace('attached to the ',''));assert.ok(separated.ok);assert.equal(separated.blueprint.parts[1].attachment,undefined);
});
