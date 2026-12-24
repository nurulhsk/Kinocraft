import {test} from 'node:test';import assert from 'node:assert/strict';import {reviewProject,applyLayoutFixes,contrastRatio} from './designSense';import type {CanvasElement,VideoProject} from '../types/studio';
const layer=(o:Partial<CanvasElement>={}):CanvasElement=>({id:'a',type:'heading',label:'Title',x:95,y:20,width:20,height:10,color:'#ffffff',fontSize:32,opacity:1,animation:'none',delay:0,zIndex:1,...o});
const project=(elements:CanvasElement[]):VideoProject=>({id:'p',name:'Test',category:'Test',aspectRatio:'16:9',updatedAt:'',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[{id:'s',title:'Scene',duration:5,backgroundType:'solid',backgroundColor:'#000000',transition:'none' as VideoProject['scenes'][number]['transition'],caption:'',elements}]});
test('contrast math',()=>assert.equal(contrastRatio('#ffffff','#000000'),21));
test('selected bounds correction is immutable',()=>{const p=project([layer()]);const i=reviewProject(p).find(i=>i.fix)!;assert.equal(applyLayoutFixes(p,[i.id]).scenes[0].elements[0].x,80);assert.equal(p.scenes[0].elements[0].x,95);});
test('locked and animated layers protected',()=>{for(const o of [{locked:true},{rotation:20},{loopAnimation:'float' as const}])assert.ok(!reviewProject(project([layer(o)])).some(i=>i.fix));});
test('hidden layers ignored',()=>assert.equal(reviewProject(project([layer({hidden:true})])).length,0));
test('no fix if collision increases',()=>assert.ok(!reviewProject(project([layer(),layer({id:'b',x:75,width:15})])).some(i=>i.fix))); 
test('text overlap is advisory',()=>assert.ok(reviewProject(project([layer({x:20}),layer({id:'b',x:21})])).some(i=>i.title==='Possible text overlap'&&!i.fix))); 
test('nonoverlapping clip times ignored',()=>assert.ok(!reviewProject(project([layer({x:20,clipWindow:{start:0,end:1}}),layer({id:'b',x:21,clipWindow:{start:2,end:3}})])).some(i=>i.title==='Possible text overlap')));
test('unselected findings do not modify layers',()=>{const p=project([layer()]);assert.equal(applyLayoutFixes(p,[]).scenes[0],p.scenes[0]);});
test('owner verdict: review sees caption-hidden and full-screen objects, not intentional overscan or many layers',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',animation:'slide-up',...o});
 const scene=(elements:CanvasElement[])=>({...project(elements),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],caption:'The boat crossed the river',backgroundType:'gradient' as const,elements}]});
 const composed=Array.from({length:14},(_,i)=>obj({id:'o'+i,label:'Director subject visual: Thing'+i,x:5+(i%4)*22,y:8+Math.floor(i/4)*18,width:18,height:15,loopAnimation:'float'}));
 const p=scene([
  obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',fullBleed:true,zIndex:9}),
  obj({id:'fx',label:'Director background effect v11',type:'pattern-visual',x:-1.5,y:-1.5,width:103,height:103,opacity:.04,loopAnimation:'float',zIndex:9}),
  obj({id:'ground',label:'Scene Template / colour-block ground',x:0,y:0,width:100,height:100,animation:'fade',fullBleed:true}),
  ...composed,
  obj({id:'boat',label:'Director subject visual: Boat',x:30,y:78,width:40,height:20,loopAnimation:'bob'}),
  obj({id:'whale',label:'Director subject visual: Whale',x:1,y:1,width:98,height:98,loopAnimation:'float'}),
  obj({id:'side',label:'Director subject visual: Post',x:88,y:78,width:10,height:20}),
 ]);
 const titles=reviewProject(p).map(i=>i.title);
 assert.ok(titles.includes('Object under caption'));
 assert.ok(titles.includes('Object fills the frame'));
 assert.ok(!titles.includes('Outside canvas'),'intentional effect overscan is not a finding');
 assert.ok(!titles.includes('Dense composition'),'many separate layers are the design');
 assert.ok(!reviewProject(p).some(i=>i.layerId==='side'),'object beside the caption pill is not hidden by it');
 assert.ok(!reviewProject(p).some(i=>i.layerId==='ground'),'full-frame ground is background, not a full-screen object');
 // Background carrying motion is a finding; wild overscan still is too.
 const moving=scene([obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'float',fullBleed:true})]);
 assert.ok(reviewProject(moving).some(i=>i.title==='Background moves'));
 const wild=scene([obj({id:'fx',label:'Director background effect v11',type:'pattern-visual',x:-20,y:-20,width:140,height:140,opacity:.04})]);
 assert.ok(reviewProject(wild).some(i=>i.title==='Outside canvas'));
});
test('owner verdict: review sees never-appearing layer, whole-caption typography and faded background, not her hand choices',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:30,y:30,width:30,height:30,animation:'slide-up',loopAnimation:'float',...o});
 const scene=(elements:CanvasElement[],o:Record<string,unknown>={})=>({...project(elements),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],duration:3,caption:'The boat crossed the wide river at dawn',backgroundColor:'#F7F1E4',elements,...o}]});
 const p=scene([
  obj({id:'late',label:'Director subject visual: Boat',delay:3.4}),
  obj({id:'clipped',label:'Director subject visual: Lighthouse',clipWindow:{start:4,end:5}}),
  layer({id:'head',label:'Headline',text:'The boat crossed the wide river at dawn',x:10,y:10,width:80,height:15}),
  obj({id:'ok',label:'Director subject visual: River',delay:1.2}),
 ]);
 const titles=reviewProject(p).map(i=>i.title);
 assert.equal(titles.filter(t=>t==='Layer never appears').length,2);
 assert.ok(titles.includes('Typography repeats the caption'));
 assert.ok(titles.includes('Faded background'),'warm paper cream is the faded wash');
 assert.ok(!reviewProject(p).some(i=>i.layerId==='ok'),'object landing inside the scene is not a finding');
 // Her hand choices are not findings; a covering backdrop hides the scene colour.
 const hers=scene([
  obj({id:'late',label:'My sticker',delay:3.4,manualAdded:true}),
  layer({id:'head',label:'Headline',text:'The boat crossed the wide river at dawn',x:10,y:10,width:80,height:15,manualFields:['text']}),
 ],{manualFields:['backgroundColor']});
 assert.deepEqual(reviewProject(hers).map(i=>i.title).filter(t=>['Layer never appears','Typography repeats the caption','Faded background'].includes(t)),[]);
 const covered=scene([obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',fullBleed:true})]);
 assert.ok(!reviewProject(covered).some(i=>i.title==='Faded background'),'backdrop covers the scene colour');
 const deep=scene([obj({id:'ok',label:'Director subject visual: River'})],{backgroundColor:'#1E5B4A'});
 assert.ok(!reviewProject(deep).some(i=>i.title==='Faded background'),'designed deep background is not faded');
 const shortHead=scene([layer({id:'head',label:'Headline',text:'Wide river',x:10,y:10,width:40,height:15})],{backgroundColor:'#1E5B4A'});
 assert.ok(!reviewProject(shortHead).some(i=>i.title==='Typography repeats the caption'),'few needed words are typography, not repetition');
});
test('owner verdict: review sees object covering typography, duplicated typography, empty scene and faded backdrop, not design layering',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:30,y:30,width:30,height:30,animation:'slide-up',loopAnimation:'float',...o});
 const scene=(elements:CanvasElement[],o:Record<string,unknown>={})=>({...project(elements),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],duration:5,caption:'The post office opened at dawn',backgroundColor:'#1E5B4A',elements,...o}]});
 const head=layer({id:'head',label:'Headline',text:'Post Office',x:20,y:20,width:40,height:12,zIndex:10});
 const p=scene([
  layer({id:'eye',label:'Eyebrow',text:'THE POST OFFICE',x:20,y:10,width:40,height:6,fontSize:24,zIndex:10}),
  head,
  obj({id:'boat',label:'Director subject visual: Boat',x:22,y:20,width:36,height:12,zIndex:20}),
 ]);
 const titles=reviewProject(p).map(i=>i.title);
 assert.ok(titles.includes('Typography repeats itself'),'eyebrow and headline say the same words');
 assert.ok(titles.includes('Object covers typography'),'opaque object over the headline hides its words');
 assert.ok(!titles.includes('Empty scene'));
 // Object behind the text is design; a corner badge is not covering.
 const behind=scene([head,obj({id:'boat',label:'Director subject visual: Boat',x:22,y:20,width:36,height:12,zIndex:5})]);
 assert.ok(!reviewProject(behind).some(i=>i.title==='Object covers typography'),'object behind typography is layering, not covering');
 const badge=scene([head,obj({id:'badge',label:'Badge',x:56,y:18,width:8,height:8,zIndex:20})]);
 assert.ok(!reviewProject(badge).some(i=>i.title==='Object covers typography'),'small corner badge does not bury the headline');
 const different=scene([layer({id:'eye',label:'Eyebrow',text:'AT DAWN',x:20,y:10,width:40,height:6,fontSize:24,zIndex:10}),head]);
 assert.ok(!reviewProject(different).some(i=>i.title==='Typography repeats itself'),'eyebrow carrying different words is hierarchy');
 const hers=scene([layer({id:'eye',label:'Eyebrow',text:'THE POST OFFICE',x:20,y:10,width:40,height:6,fontSize:24,manualFields:['text']}),head]);
 assert.ok(!reviewProject(hers).some(i=>i.title==='Typography repeats itself'),'her hand-written text is her choice');
 // Bare backdrop under a spoken line is empty; honest type alone is not.
 const empty=scene([obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'none',fullBleed:true})]);
 assert.ok(reviewProject(empty).some(i=>i.title==='Empty scene'));
 const typeOnly=scene([head]);
 assert.ok(!reviewProject(typeOnly).some(i=>i.title==='Empty scene'),'typography carrying the line is content');
 // The covering backdrop itself can be the faded wash.
 const svg=(fills:string[])=>'data:image/svg+xml;utf8,'+encodeURIComponent(`<svg viewBox="0 0 100 100">${fills.map(f=>`<rect width="100" height="100" fill="${f}"/>`).join('')}</svg>`);
 const fadedBackdrop=scene([obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'none',fullBleed:true,imageUrl:svg(['#F7F1E4','#EDE4D0'])}),head]);
 assert.ok(reviewProject(fadedBackdrop).some(i=>i.title==='Faded background'),'every backdrop fill faded is the wash she rejected');
 const designedBackdrop=scene([obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'none',fullBleed:true,imageUrl:svg(['#F7F1E4','#1E5B4A'])}),head]);
 assert.ok(!reviewProject(designedBackdrop).some(i=>i.title==='Faded background'),'a designed deep fill in the backdrop is not faded');
});
test('owner verdict: review sees background covering the scene, background exit, last-blink layer, gradient contrast and sentence headline',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:30,y:35,width:30,height:30,animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const scene=(elements:CanvasElement[],o:Record<string,unknown>={})=>({...project(elements),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],duration:5,caption:'The boat crossed the wide river at dawn',backgroundColor:'#1E5B4A',elements,...o}]});
 const head=layer({id:'head',label:'Headline',text:'Wide River',x:20,y:20,width:40,height:12,zIndex:10});
 const boat=obj({id:'boat',label:'Director subject visual: Boat'});
 const backdrop=(o:Partial<CanvasElement>={})=>obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'none',fullBleed:true,zIndex:9,...o});
 // Opaque backdrop stacked above the content hides the whole scene.
 assert.ok(reviewProject(scene([boat,head,backdrop({zIndex:20})])).some(i=>i.title==='Background covers the scene'));
 // An opaque scrim over the headline buries the words; a translucent
 // tint over the scene is design, and the backdrop behind is design.
 const scrim=(opacity:number)=>obj({id:'scrim',label:'Director scrim',x:0,y:0,width:100,height:100,opacity,animation:'fade',loopAnimation:'none',zIndex:20});
 assert.ok(reviewProject(scene([head,scrim(.92)])).some(i=>i.title==='Background covers the scene'));
 assert.ok(!reviewProject(scene([head,scrim(.3)])).some(i=>i.title==='Background covers the scene'),'translucent scrim tint is design');
 assert.ok(!reviewProject(scene([backdrop(),boat,head])).some(i=>i.title==='Background covers the scene'),'backdrop behind the content is the design');
 assert.ok(!reviewProject(scene([boat,backdrop({zIndex:20,manualFields:['zIndex']})])).some(i=>i.title==='Background covers the scene'),'her hand stacking is her choice');
 // Background exit ends on a bare frame; holding to the cut is right.
 assert.ok(reviewProject(scene([backdrop({exitAnimation:'fade-out'}),boat])).some(i=>i.title==='Background leaves the frame'));
 assert.ok(!reviewProject(scene([backdrop({exitAnimation:'none'}),boat])).some(i=>i.title==='Background leaves the frame'));
 // Landing in the last blink flashes and is cut; landing with time
 // to be seen, and her hand-set timing, are not findings.
 assert.ok(reviewProject(scene([obj({id:'late',label:'Director subject visual: Boat',delay:4.8})])).some(i=>i.title==='Layer barely appears'));
 assert.ok(!reviewProject(scene([obj({id:'ok',label:'Director subject visual: Boat',delay:3.5})])).some(i=>i.title==='Layer barely appears'));
 assert.ok(!reviewProject(scene([obj({id:'hers',label:'My sticker',delay:4.8,manualAdded:true})])).some(i=>i.title==='Layer barely appears'));
 // White words on a cream gradient are unreadable at its worst stop;
 // on a deep gradient, or over a covering backdrop, they are not.
 const cream=scene([layer({id:'head',label:'Headline',text:'Wide River',x:20,y:20,width:40,height:12,color:'#FFFFFF'})],{backgroundType:'gradient',backgroundGradient:'linear-gradient(#F7F1E4,#EDE4D0)'});
 assert.ok(reviewProject(cream).some(i=>i.title==='Potential low contrast'),'white on cream gradient is unreadable');
 const deepGrad=scene([layer({id:'head',label:'Headline',text:'Wide River',x:20,y:20,width:40,height:12,color:'#FFFFFF'})],{backgroundType:'gradient',backgroundGradient:'linear-gradient(#1E5B4A,#2A3A63)'});
 assert.ok(!reviewProject(deepGrad).some(i=>i.title==='Potential low contrast'),'white on deep gradient reads');
 const overBackdrop=scene([backdrop(),layer({id:'head',label:'Headline',text:'Wide River',x:20,y:20,width:40,height:12,color:'#FFFFFF',zIndex:10})],{backgroundType:'gradient',backgroundGradient:'linear-gradient(#F7F1E4,#EDE4D0)'});
 assert.ok(!reviewProject(overBackdrop).some(i=>i.title==='Potential low contrast'),'covering backdrop is the real ground');
 // A sentence-length headline is not typography; few words are, and
 // her hand-written headline is her choice.
 const sentence=scene([layer({id:'head',label:'Headline',text:'Everything changed when the river finally came back home again',x:10,y:20,width:80,height:12})]);
 assert.ok(reviewProject(sentence).some(i=>i.title==='Headline is a sentence'));
 assert.ok(!reviewProject(scene([head])).some(i=>i.title==='Headline is a sentence'),'few needed words are typography');
 const hers=scene([layer({id:'head',label:'Headline',text:'Everything changed when the river finally came back home again',x:10,y:20,width:80,height:12,manualFields:['text']})]);
 assert.ok(!reviewProject(hers).some(i=>i.title==='Headline is a sentence'),'her hand-written headline is her choice');
});
test('owner verdict: review sees an object hidden under another, not design layering',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:30,y:35,width:30,height:30,animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const scene=(elements:CanvasElement[])=>({...project(elements),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],duration:5,caption:'The boat crossed past the lighthouse',backgroundColor:'#1E5B4A',elements}]});
 const boat=obj({id:'boat',label:'Director subject visual: Boat',zIndex:10});
 const lighthouse=obj({id:'light',label:'Director subject visual: Lighthouse',zIndex:11});
 // Same box, opaque, same time: the boat is never seen.
 assert.ok(reviewProject(scene([boat,lighthouse])).some(i=>i.title==='Object hidden under another'));
 // Side by side is composition, not hiding.
 assert.ok(!reviewProject(scene([boat,obj({id:'light',label:'Director subject visual: Lighthouse',x:62,zIndex:11})])).some(i=>i.title==='Object hidden under another'),'composed objects in their own places are the design');
 // A translucent overlay over the object is an effect, not hiding.
 assert.ok(!reviewProject(scene([boat,obj({id:'glow',label:'Glow',opacity:.3,zIndex:11})])).some(i=>i.title==='Object hidden under another'),'translucent overlay does not hide the object');
 // A much larger container behind a smaller object is staging.
 assert.ok(!reviewProject(scene([obj({id:'card',label:'Card',x:10,y:10,width:80,height:60,zIndex:5}),obj({id:'boat2',label:'Director subject visual: Boat',x:30,y:25,width:30,height:30,zIndex:10})])).some(i=>i.title==='Object hidden under another'),'object staged on a larger card is design');
 // Objects that never share time do not hide each other.
 assert.ok(!reviewProject(scene([obj({id:'a',label:'Director subject visual: Boat',clipWindow:{start:0,end:2}}),obj({id:'b',label:'Director subject visual: Lighthouse',zIndex:11,clipWindow:{start:3,end:5}})])).some(i=>i.title==='Object hidden under another'),'sequential objects in one place are a handover');
 // Her own hand-placed stacking is her choice.
 assert.ok(!reviewProject(scene([obj({id:'boat3',label:'Director subject visual: Boat',manualFields:['x']}),lighthouse])).some(i=>i.title==='Object hidden under another'),'her hand placement is her choice');
});
test('owner verdict: review sees typography clipped by its box, not fitting type or her hand sizing',()=>{
 const scene=(elements:CanvasElement[])=>({...project(elements),scenes:[{...project(elements).scenes[0],duration:5,caption:'Greenwashing reached the village market',backgroundColor:'#1E5B4A',elements}]});
 // One long word in a narrow box is cut off; the stage clips, it
 // does not shrink the type to fit.
 assert.ok(reviewProject(scene([layer({id:'head',label:'Headline',text:'Greenwashing',x:20,y:20,width:25,height:12,fontSize:64})])).some(i=>i.title==='Typography clipped by its box'));
 // More wrapped lines than the box is tall clips the last line.
 assert.ok(reviewProject(scene([layer({id:'head',label:'Headline',text:'Village Market Morning',x:20,y:20,width:30,height:8,fontSize:48})])).some(i=>i.title==='Typography clipped by its box'));
 // The same words in a box that holds them are typography, not a flaw.
 assert.ok(!reviewProject(scene([layer({id:'head',label:'Headline',text:'Greenwashing',x:20,y:20,width:60,height:16,fontSize:64})])).some(i=>i.title==='Typography clipped by its box'),'fitting headline is not flagged');
 assert.ok(!reviewProject(scene([layer({id:'head',label:'Headline',text:'Wide River',x:20,y:20,width:40,height:12,fontSize:48})])).some(i=>i.title==='Typography clipped by its box'),'short headline in its box is not flagged');
 // Her hand-set size/box is her choice.
 assert.ok(!reviewProject(scene([layer({id:'head',label:'Headline',text:'Greenwashing',x:20,y:20,width:25,height:12,fontSize:64,manualFields:['fontSize']})])).some(i=>i.title==='Typography clipped by its box'),'her hand sizing is her choice');
});
test('owner verdict: review sees same motion, transition and background every scene, not varied or hand-set',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const make=(o:(i:number)=>Partial<CanvasElement>,transition:string,bg:(i:number)=>string):VideoProject=>({...project([]),showCaptions:true,scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption:'Line about '+n.toLowerCase()+' here',backgroundColor:bg(i),transition:transition as VideoProject['scenes'][number]['transition'],elements:[layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*8,y:25,width:35,height:40,animation:'slide-up',loopAnimation:'float',exitAnimation:'fade-out',delay:.4,zIndex:10,...o(i)})]}))});
 const same=make(()=>({}),'dissolve',()=> '#1E5B4A');
 const titles=reviewProject(same).map(i=>i.title);
 assert.ok(titles.includes('Same motion every scene'),'identical entrance/loop/exit in every scene is a finding');
 assert.ok(titles.includes('Same transition every scene'),'dissolve on every cut is a finding');
 assert.ok(titles.includes('Same background every scene'),'identical background frame after frame is a finding');
 // Varied motion, transitions and grounds are the design, not repetition.
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const varied=make(i=>({animation:entrances[i],loopAnimation:loops[i]}),'cut',i=>['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i]);
 assert.deepEqual(reviewProject(varied).map(i=>i.title).filter(t=>t.startsWith('Same ')),[],'varied scenes are not repetition');
 // Her hand-set motion is her choice; quiet stillness is not an animation.
 const hers=make(()=>({manualFields:['animation']}),'dissolve',()=> '#1E5B4A');
 assert.ok(!reviewProject(hers).some(i=>i.title==='Same motion every scene'),'her hand-set motion is her choice');
 const quiet=make(()=>({animation:'fade',loopAnimation:'none',exitAnimation:'fade-out'}),'cut',i=>['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i]);
 assert.ok(!reviewProject(quiet).some(i=>i.title==='Same motion every scene'),'stillness a heavy line needs is not repeated animation');
});
test('owner verdict: review sees one object repeating every scene, not a named hero or varied subjects',()=>{
 const captions=['Corporations promised a cleaner world','The product reached every home','Advertisements filled the morning','Mountains held the rain','Workers asked for fair wages','The river carried the harvest'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const make=(label:(i:number)=>string,caps:string[],extra:(i:number)=>Partial<CanvasElement>=()=>({})):VideoProject=>({...project([]),showCaptions:true,scenes:caps.map((caption,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[layer({id:'o'+i,type:'image',label:label(i),x:10+i*8,y:25,width:35,height:40,animation:entrances[i],loopAnimation:loops[i],exitAnimation:'fade-out',delay:.4,zIndex:10,...extra(i)})]}))});
 // Same Climate object under lines about other things: her verdict.
 assert.ok(reviewProject(make(()=>'Director subject visual: Climate',captions)).some(i=>i.title==='Same object every scene'));
 // A boat the lines keep naming is story continuity, not repetition.
 const boatLines=['The boat left the harbour','The boat crossed the wide river','The boat reached the far shore','The boat waited for the tide','The boat carried the harvest home','The boat rested at dawn'];
 assert.ok(!reviewProject(make(()=>'Director subject visual: Boat',boatLines)).some(i=>i.title==='Same object every scene'),'hero named by its lines is continuity');
 // Different subject per scene is the design.
 const names=['Factory','Market','City','Mountain','People','River'];
 assert.ok(!reviewProject(make(i=>'Director subject visual: '+names[i],captions)).some(i=>i.title==='Same object every scene'),'varied subjects are not repetition');
 // Her own added object repeating is her choice.
 assert.ok(!reviewProject(make(()=>'Director subject visual: Climate',captions,()=>({manualAdded:true}))).some(i=>i.title==='Same object every scene'),'her own object is her choice');
});
test('owner verdict: review sees same living loop every scene even when entrances vary',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','fade-out','slide-right-out','slide-down-out'] as const;
 const make=(loop:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption:'Line about '+n.toLowerCase()+' here',backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:20+i*3,y:25,width:35,height:40,animation:entrances[i],exitAnimation:exits[i],delay:.4,zIndex:10,...loop(i)})]}))});
 // Entrances and exits vary, but every main object floats the same
 // way for the whole scene: the motion she watches is the same.
 assert.ok(reviewProject(make(()=>({loopAnimation:'float'}))).some(i=>i.title==='Same living motion every scene'),'same loop in every scene is a finding even with varied entrances');
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 assert.ok(!reviewProject(make(i=>({loopAnimation:loops[i]}))).some(i=>i.title==='Same living motion every scene'),'varied living motion is the design');
 assert.ok(!reviewProject(make(()=>({loopAnimation:'float',manualFields:['loopAnimation']}))).some(i=>i.title==='Same living motion every scene'),'her hand-set loop is her choice');
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none'}))).some(i=>i.title==='Same living motion every scene'),'stillness is not a repeated loop');
});
test('owner verdict: review sees same entrance and same exit every scene, not varied or hand-set',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const make=(o:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption:'Line about '+n.toLowerCase()+' here',backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*8,y:25,width:35,height:40,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10,...o(i)})]}))});
 // Varied loops and exits do not hide one arrival repeated all video.
 assert.ok(reviewProject(make(()=>({animation:'slide-up'}))).some(i=>i.title==='Same entrance every scene'),'same entrance in every scene is a finding even with varied loops');
 // Varied entrances and loops do not hide one departure repeated all video.
 assert.ok(reviewProject(make(()=>({exitAnimation:'slide-down-out'}))).some(i=>i.title==='Same exit every scene'),'same exit in every scene is a finding even with varied entrances');
 // Varied channels are the design; quiet fade in/out is stillness.
 assert.deepEqual(reviewProject(make(()=>({}))).map(i=>i.title).filter(t=>t.startsWith('Same ')),[],'varied entrance, loop and exit are not repetition');
 assert.ok(!reviewProject(make(()=>({animation:'fade',exitAnimation:'fade-out'}))).some(i=>i.title==='Same entrance every scene'||i.title==='Same exit every scene'),'quiet fade in and out is not a repeated animation');
 // Her hand-set entrance or exit is her choice.
 assert.ok(!reviewProject(make(()=>({animation:'slide-up',manualFields:['animation']}))).some(i=>i.title==='Same entrance every scene'),'her hand-set entrance is her choice');
 assert.ok(!reviewProject(make(()=>({exitAnimation:'slide-down-out',manualFields:['exitAnimation']}))).some(i=>i.title==='Same exit every scene'),'her hand-set exit is her choice');
 // Everything repeating together stays one finding, not three.
 const allSame=reviewProject(make(()=>({animation:'slide-up',loopAnimation:'float',exitAnimation:'slide-down-out'}))).map(i=>i.title).filter(t=>t.startsWith('Same '));
 assert.deepEqual(allSame,['Same motion every scene'],'full repetition is one finding, not duplicated per channel');
});
test('owner verdict: review sees same framing every scene, not varied or hand-placed framing',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const make=(o:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption:'Line about '+n.toLowerCase()+' here',backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:30,y:25,width:35,height:40,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10,...o(i)})]}))});
 // Everything inside the box varies; the shot itself never does.
 assert.ok(reviewProject(make(()=>({}))).some(i=>i.title==='Same framing every scene'),'identical main-object box in every scene is a finding even with varied object and motion');
 // A percent of jitter is not a new framing.
 assert.ok(reviewProject(make(i=>({x:30+(i%2),y:25+(i%3===0?1:0),width:35+(i%2)*2}))).some(i=>i.title==='Same framing every scene'),'near-identical framing is still the same shot');
 // Framing that moves with the line is the design.
 const spots=[{x:8,y:20,width:40,height:45},{x:52,y:15,width:34,height:38},{x:30,y:30,width:44,height:36},{x:12,y:35,width:30,height:34},{x:55,y:28,width:36,height:42},{x:25,y:12,width:32,height:48}];
 assert.ok(!reviewProject(make(i=>spots[i])).some(i=>i.title==='Same framing every scene'),'varied framing is not repetition');
 // Her hand-placed object, or her own added object, is her choice.
 assert.ok(!reviewProject(make(()=>({manualFields:['x','y']}))).some(i=>i.title==='Same framing every scene'),'her hand-placed framing is her choice');
 assert.ok(!reviewProject(make(()=>({manualAdded:true}))).some(i=>i.title==='Same framing every scene'),'her own added object is her choice');
});
test('owner verdict: review sees same typography every scene, not a named subject or her own words',()=>{
 const captions=['Corporations promised a cleaner world','The product reached every home','Advertisements filled the morning','Mountains held the rain','Workers asked for fair wages','The river carried the harvest'];
 const names=['Factory','Market','City','Mountain','People','River'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const spots=[{x:8,y:20,width:40,height:45},{x:52,y:15,width:34,height:38},{x:30,y:30,width:44,height:36},{x:12,y:35,width:30,height:34},{x:55,y:28,width:36,height:42},{x:25,y:12,width:32,height:48}];
 const make=(head:(i:number)=>Partial<CanvasElement>,caps:string[]=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:caps.map((caption,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+names[i],...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:'fade-out',delay:.4,zIndex:10}),
  layer({id:'h'+i,label:'Headline',text:'Clean',x:8+i*3,y:6,width:30,height:12,fontSize:48,zIndex:20,...head(i)}),
 ]}))});
 // Objects, motion, framing and grounds all vary; one headline
 // word the lines never say is carried through the whole video.
 assert.ok(reviewProject(make(()=>({}))).some(i=>i.title==='Same typography every scene'),'same unnamed headline in every scene is a finding');
 // A subject word the lines keep naming is continuity, not repetition.
 const boatLines=['The boat left the harbour','The boat crossed the wide river','The boat reached the far shore','The boat waited for the tide','The boat carried the harvest home','The boat rested at dawn'];
 assert.ok(!reviewProject(make(()=>({text:'Boat'}),boatLines)).some(i=>i.title==='Same typography every scene'),'headline named by its lines is continuity');
 // Typography chosen per line is the design.
 assert.ok(!reviewProject(make(i=>({text:names[i]}))).some(i=>i.title==='Same typography every scene'),'varied typography is not repetition');
 // Her own hand-written or hand-edited words are her choice.
 assert.ok(!reviewProject(make(()=>({manualAdded:true}))).some(i=>i.title==='Same typography every scene'),'her own added typography is her choice');
 assert.ok(!reviewProject(make(()=>({manualFields:['text']}))).some(i=>i.title==='Same typography every scene'),'her hand-edited typography is her choice');
});
