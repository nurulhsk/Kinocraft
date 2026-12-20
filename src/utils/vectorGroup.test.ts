import test from 'node:test';
import assert from 'node:assert/strict';
import {groupVectorPaths,ungroupVectorPaths,replaceGroupedPath,pruneVectorGroups,transformVectorGroup,validateVectorGroups,type GroupGraphic} from './vectorGroup';
const path=(x:number,name='line')=>({name,closed:false,fill:'none',stroke:'#ffffff',width:3,nodes:[{x,y:300,out:[x+25,100] as [number,number]},{x:x+100,y:300,in:[x+75,100] as [number,number]}]});
const doc:GroupGraphic={title:'Two curves',paths:[path(100,'Alpha'),path(400,'Beta'),path(800,'Gamma')]};
test('IDs are lazy, persistent and follow membership through reorder and replacement',()=>{
 const g=groupVectorPaths(doc,[0,1],'group-1','Pair');
 assert.deepEqual(g.groups?.[0].members,['path-1','path-2']);
 assert.equal(doc.paths[0].pathId,undefined);
 const reordered={...g,paths:[g.paths[2],g.paths[0],g.paths[1]]};
 const edited=replaceGroupedPath(reordered,1,{...path(120,'Renamed'),pathId:'path-attempt'} as GroupGraphic['paths'][number]);
 assert.equal(edited.paths[1].pathId,'path-1');
 assert.deepEqual(validateVectorGroups(edited.paths,edited.groups),g.groups);
 assert.throws(()=>groupVectorPaths(edited,[0,1],'group-2','Conflicting'));
});
test('rotation uses aggregate true curve bounds, not anchors or control polygon',()=>{
 const g=groupVectorPaths(doc,[0,1],'group-1','Pair');
 const r=transformVectorGroup(g,'group-1',{kind:'rotate',degrees:180});
 assert.ok(r.ok);
 // Bounds x=[100,500], y=[150,300]: pivot=(300,225); original (100,300) maps to (500,150).
 assert.ok(Math.abs(r.graphic.paths[0].nodes[0].x-500)<1e-9);
 assert.ok(Math.abs(r.graphic.paths[0].nodes[0].y-150)<1e-9);
 assert.equal(r.graphic.paths[2],g.paths[2]);
 assert.deepEqual(r.graphic.groups,g.groups);
 assert.equal(r.graphic.paths[0].pathId,g.paths[0].pathId);
});
test('a late invalid group member aborts the complete operation',()=>{
 const g=groupVectorPaths(doc,[0,2],'group-1','Pair'), snapshot=structuredClone(g);
 const r=transformVectorGroup(g,'group-1',{kind:'translate',x:150,y:0});
 assert.equal(r.ok,false);assert.deepEqual(g,snapshot);
});
test('un-group and deletion preserve path edits and dissolve only invalid groups',()=>{
 const g=groupVectorPaths(doc,[0,1,2],'group-1','Trio');
 const shortened=pruneVectorGroups({...g,paths:g.paths.slice(1)});
 assert.deepEqual(shortened.groups?.[0].members,['path-2','path-3']);
 assert.equal(pruneVectorGroups({...shortened,paths:[shortened.paths[0]]}).groups,undefined);
 assert.equal(ungroupVectorPaths(g,'group-1').paths,g.paths);
 assert.throws(()=>validateVectorGroups(g.paths,[{...g.groups![0],members:['not-real','path-2']}]));
});

test('native Group preserves proper IDs, strict names and editable compounds; recovery remains geometry-only',async()=>{
 const {createKinoVectorDocument,parseKinoVectorDocument}=await import('./vectorForgeDocument');
 const {recoveryDrawing}=await import('./vectorForgeRecovery');
 const {vectorSvg}=await import('./vectorForge');
 const a={...path(100,'Ring'),closed:true,fill:'#aa4433',fillRule:'evenodd' as const,
   nodes:[{x:100,y:100},{x:300,y:100},{x:300,y:400},{x:100,y:400}],
   contours:[[{x:140,y:200},{x:240,y:200},{x:240,y:280},{x:140,y:280}]]};
 const artwork={...doc,paths:[a,doc.paths[1]]};
 const g=groupVectorPaths(artwork,[0,1],'group-1','দুটো');
 const round=parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(g))).graphic;
 assert.deepEqual(round.groups,g.groups);
 assert.equal(vectorSvg(round).replace(/ data-kinocraft-(?:groups|path-id)="[^"]*"/g,''),vectorSvg(artwork));
 const moved=transformVectorGroup(round,'group-1',{kind:'translate',x:20,y:10});assert.ok(moved.ok);
 assert.deepEqual(moved.graphic.paths[0].contours?.[0][0],{x:160,y:210});
 assert.equal(recoveryDrawing(moved.graphic).groups,undefined);
 assert.equal(recoveryDrawing(moved.graphic).paths[0].pathId,undefined);
});
test('generic edits preserve IDs on same-slot replacement, and duplicate or removed group member is reconciled',async()=>{
 const {reconcileGroupedArtwork}=await import('./vectorGroup');
 const g=groupVectorPaths(doc,[0,1,2],'group-1','Trio');
 const changed=reconcileGroupedArtwork(g,{...g,paths:[path(120,'Replacement'),...g.paths.slice(1)]})!;
 assert.equal(changed.paths[0].pathId,g.paths[0].pathId);
 const copied=reconcileGroupedArtwork(changed,{...changed,paths:[...changed.paths,{...changed.paths[0]}]})!;
 assert.equal(copied.paths[3].pathId,undefined);
 assert.deepEqual(copied.groups,changed.groups);
 const smaller=reconcileGroupedArtwork(changed,{...changed,paths:changed.paths.slice(2)})!;
 assert.equal(smaller.groups,undefined);
});

test('strict native grouping retains remapped evenodd clip links and moves mask + targets atomically',async()=>{
 const {remapVectorClips}=await import('./vectorClip');
 const {createKinoVectorDocument,parseKinoVectorDocument}=await import('./vectorForgeDocument');
 const {serializeVectorPathClipboard,appendVectorPathClipboard}=await import('./vectorForgePathClipboard');
 const mask={...path(100,'Stencil'),closed:true,fill:'none',stroke:'none',width:0,
  nodes:[{x:110,y:210},{x:420,y:210},{x:420,y:420},{x:110,y:420}]};
 const linked:GroupGraphic={...doc,paths:[doc.paths[0],doc.paths[1],mask],clips:[{source:2,target:0,rule:'evenodd'}]};
 const partial=groupVectorPaths(linked,[0,1],'partial','Missing mask');
 assert.deepEqual(transformVectorGroup(partial,'partial',{kind:'translate',x:12,y:14}),
  {ok:false,message:'Group the mask and all artwork it clips before transforming.'});
 const grouped=groupVectorPaths(linked,[0,2],'pair','মাস্কসহ');
 const reordered=remapVectorClips(grouped,[2,1,0]);
 assert.deepEqual(reordered.clips,[{source:0,target:2,rule:'evenodd'}]);
 const transformed=transformVectorGroup(reordered,'pair',{kind:'translate',x:15,y:5});
 assert.ok(transformed.ok);assert.equal(transformed.graphic.clips,reordered.clips);
 assert.equal(transformed.graphic.paths[0].nodes[0].x,125);
 assert.equal(transformed.graphic.paths[2].nodes[0].x,115);
 assert.equal(transformed.graphic.paths[1],reordered.paths[1]);
 const native=parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(transformed.graphic))).graphic;
 assert.deepEqual(native.groups,grouped.groups);
 assert.deepEqual(native.clips,[{source:0,target:2,rule:'evenodd'}]);
 const copy=appendVectorPathClipboard(native,serializeVectorPathClipboard(native,[0,2])).graphic;
 assert.deepEqual(copy.groups,native.groups);
 assert.deepEqual(copy.clips,[{source:0,target:2,rule:'evenodd'},{source:3,target:4,rule:'evenodd'}]);
 assert.equal(copy.paths[3].pathId,undefined);
 assert.equal(copy.paths[4].pathId,undefined);
});
test('group with a shared mask refuses to move when any clipped target is not selected',()=>{
 const mask={...path(100,'Shared'),closed:true,fill:'none',nodes:[{x:110,y:210},{x:420,y:210},{x:420,y:420}]};
 const linked:GroupGraphic={...doc,paths:[doc.paths[0],doc.paths[1],mask],clips:[{source:2,target:0},{source:2,target:1}]};
 const g=groupVectorPaths(linked,[0,2],'pair','Partial');
 assert.equal(transformVectorGroup(g,'pair',{kind:'translate',x:15,y:5}).ok,false);
});

test('a locked hidden clip mask blocks group edits; once unlocked, hidden mask stays an active stencil', async()=>{
 const {setOutlineFlag}=await import('./vectorPathOutline');
 const {vectorSvg}=await import('./vectorForge');
 const {createVectorSvgFile}=await import('./vectorForgeSvgExport');
 const {recoveryDrawing}=await import('./vectorForgeRecovery');
 const mask={...path(100,'Private mask title'),closed:true,fill:'#11ee77',stroke:'none',
  nodes:[{x:110,y:280},{x:190,y:280},{x:190,y:330},{x:110,y:330}]};
 const work:GroupGraphic={title:'Private title',paths:[doc.paths[0],mask],clips:[{source:1,target:0,rule:'evenodd'}]};
 const grouped=groupVectorPaths(work,[0,1],'pair','Private group name');
 const id=grouped.paths[1].pathId!;
 const hidden=setOutlineFlag(grouped,id,'hidden',true);
 const locked=setOutlineFlag(hidden,id,'locked',true);
 assert.deepEqual(transformVectorGroup(locked,'pair',{kind:'translate',x:5,y:7}),
  {ok:false,message:'Unlock every group member before transforming.'});
 const moved=transformVectorGroup(hidden,'pair',{kind:'translate',x:5,y:7});assert.ok(moved.ok);
 assert.equal(moved.graphic.paths[1].hidden,true);
 const svg=vectorSvg(moved.graphic);
 assert.match(svg,/<clipPath [^>]+><path d="M 115 287/);
 assert.match(svg,/clip-path="url\(#forge-clip-0\)"/);
 assert.doesNotMatch(svg,/#11ee77|Private mask title/);
 const crop=createVectorSvgFile(moved.graphic,{mode:'tight',longEdge:512,padding:0,background:'transparent'});
 assert.ok(crop.frame.x>=115);assert.ok(crop.frame.x+crop.frame.width<=195);
 const safe=recoveryDrawing(locked);
 assert.equal(safe.paths[1].hidden,true);assert.equal(safe.paths[1].locked,true);
 assert.equal(safe.paths[1].pathId,undefined);assert.equal(safe.groups,undefined);assert.deepEqual(safe.clips,locked.clips);
 assert.doesNotMatch(JSON.stringify(safe),/Private/);
});
