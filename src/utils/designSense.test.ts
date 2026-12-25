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
 const varied=make(i=>({animation:entrances[i],loopAnimation:loops[i],width:28+i*3,height:34+i*2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06}),'cut',i=>['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i]);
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
 const make=(o:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption:'Line about '+n.toLowerCase()+' here',backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*8,y:25,width:28+i*3,height:34+i*2,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10,...o(i)})]}))});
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
test('owner verdict: review sees companion lockstep behind a varied main object, not varied or hand-set companions',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:20,width:40,height:45},{x:52,y:15,width:34,height:38},{x:30,y:30,width:44,height:36},{x:12,y:35,width:30,height:34},{x:55,y:28,width:36,height:42},{x:25,y:12,width:32,height:48}];
 const make=(comp:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption:'Line about '+n.toLowerCase()+' and '+companions[i].toLowerCase(),backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:70,y:55,width:18,height:20,animation:'slide-up',loopAnimation:'float',exitAnimation:'slide-down-out',delay:1.2,zIndex:11,...comp(i)}),
 ]}))});
 // Main object, framing and grounds all vary; the companion cast
 // behind it arrives, lives, leaves and sits identically.
 const lockstep=reviewProject(make(()=>({}))).map(i=>i.title);
 assert.ok(lockstep.includes('Same companion motion every scene'),'identical companion entrance/loop/exit is a finding behind a varied subject');
 assert.ok(lockstep.includes('Same companion framing every scene'),'identical companion box is a finding behind varied subject framing');
 assert.ok(!lockstep.includes('Same motion every scene'),'varied main object is not itself repetition');
 // One varied companion channel does not hide a frozen loop.
 assert.ok(reviewProject(make(i=>({animation:entrances[(i+2)%6],exitAnimation:exits[(i+2)%6],x:60-i*8,y:50-(i%3)*10}))).some(i=>i.title==='Same companion living motion every scene'),'same companion loop is a finding even with varied companion entrances');
 // Companions cast per object and placed per line are the design.
 assert.deepEqual(reviewProject(make(i=>({animation:entrances[(i+2)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+2)%6],animDuration:.5+i*.09,loopSpeed:.7+i*.07,exitDuration:.35+i*.05,x:60-i*8,y:50-(i%3)*10}))).map(i=>i.title).filter(t=>t.includes('companion')),[],'varied companions are not repetition');
 // Her hand-set or hand-placed companion, and quiet stillness, are not repetition.
 assert.ok(!reviewProject(make(()=>({manualFields:['animation','loopAnimation','exitAnimation','animDuration','loopSpeed','exitDuration','x','y']}))).some(i=>i.title.includes('companion')),'her hand-set companion is her choice');
 assert.ok(!reviewProject(make(()=>({manualAdded:true}))).some(i=>i.title.includes('companion')),'her own added companion is her choice');
 assert.ok(!reviewProject(make(i=>({animation:'fade',loopAnimation:'none',exitAnimation:'fade-out',x:60-i*8}))).some(i=>i.title.startsWith('Same companion')),'quiet companion stillness is not a repeated animation');
});
test('owner verdict: review sees all objects dumped at once, not word-staggered or hand-timed arrivals',()=>{
 const entrances=['slide-up','pop','slide-left','rotate-in'] as const;
 const loops=['float','bob','sway','pulse'] as const;
 const make=(delays:number[],o:Record<string,unknown>={},extra:(i:number)=>Partial<CanvasElement>=()=>({})):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project([]).scenes[0],duration:5,caption:'The boat crossed the river past the lighthouse toward the village market',backgroundColor:'#1E5B4A',transition:'cut' as VideoProject['scenes'][number]['transition'],elements:delays.map((d,i)=>layer({id:'o'+i,type:'image',label:'Director subject visual: Thing'+i,x:5+i*22,y:25,width:18,height:30,animation:entrances[i%4],loopAnimation:loops[i%4],exitAnimation:'fade-out',delay:d,zIndex:10+i,...extra(i)})),...o}]});
 // Four composed objects landing in one instant: the scene is
 // whole before the words that call them are spoken.
 assert.ok(reviewProject(make([0,0,0,0])).some(i=>i.title==='All layers arrive at once'),'simultaneous dump is a finding');
 assert.ok(reviewProject(make([.4,.45,.4,3])).some(i=>i.title==='All layers arrive at once'),'a dumped cluster is a finding even with one late object');
 // Word-staggered arrivals are the design.
 assert.ok(!reviewProject(make([.3,1.2,2.1,3])).some(i=>i.title==='All layers arrive at once'),'staggered arrivals are not a dump');
 assert.ok(!reviewProject(make([0,0,1.5,3])).some(i=>i.title==='All layers arrive at once'),'half the cast staggered is not a dump');
 // Two objects, a fragment line and a brief scene may land together.
 assert.ok(!reviewProject(make([0,0])).some(i=>i.title==='All layers arrive at once'),'two objects are not a composed dump');
 assert.ok(!reviewProject(make([0,0,0,0],{caption:'Clean where?'})).some(i=>i.title==='All layers arrive at once'),'a fragment line lands whole');
 assert.ok(!reviewProject(make([0,0,0,0],{duration:2})).some(i=>i.title==='All layers arrive at once'),'a brief scene lands whole');
 // Her own hand timing and hand-added objects are her choice.
 assert.ok(!reviewProject(make([0,0,0,0],{},()=>({manualFields:['delay']}))).some(i=>i.title==='All layers arrive at once'),'her hand timing is her choice');
 assert.ok(!reviewProject(make([0,0,0,0],{},()=>({manualAdded:true}))).some(i=>i.title==='All layers arrive at once'),'her own added objects are her choice');
});
test('owner verdict: review sees a transition on every cut even when transitions vary, not sparse or hand-set',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const spots=[{x:8,y:20,width:40,height:45},{x:52,y:15,width:34,height:38},{x:30,y:30,width:44,height:36},{x:12,y:35,width:30,height:34},{x:55,y:28,width:36,height:42},{x:25,y:12,width:32,height:48}];
 const make=(transitions:string[],extra:(i:number)=>Record<string,unknown>=()=>({})):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4,caption:'Line about '+n.toLowerCase()+' here today',backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:transitions[i] as VideoProject['scenes'][number]['transition'],elements:[layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:'fade-out',delay:.4,zIndex:10})],...extra(i)}))});
 // Alternating slide and dip-black is still a transition at every
 // scene change; variety does not make each one earned.
 const alternating=reviewProject(make(['slide','dip-black','slide','dip-black','slide','dip-black'])).map(i=>i.title);
 assert.ok(alternating.includes('Transition on every cut'),'a transition on every cut is a finding even when transitions vary');
 assert.ok(!alternating.includes('Same transition every scene'),'alternating transitions are not the same-transition finding');
 // Sparse earned transitions between clean cuts are the design.
 assert.ok(!reviewProject(make(['cut','slide','cut','cut','dip-black','cut'])).some(i=>i.title==='Transition on every cut'),'sparse earned transitions are not a finding');
 assert.ok(!reviewProject(make(['cut','cut','cut','cut','cut','cut'])).some(i=>i.title==='Transition on every cut'),'clean cuts are the resting choice');
 // Her hand-set transitions are her choice.
 assert.ok(!reviewProject(make(['slide','dip-black','slide','dip-black','slide','dip-black'],()=>({transitionSource:'manual'}))).some(i=>i.title==='Transition on every cut'),'her hand-set transitions are her choice');
 assert.ok(!reviewProject(make(['slide','dip-black','slide','dip-black','slide','dip-black'],()=>({manualFields:['transition']}))).some(i=>i.title==='Transition on every cut'),'her hand-field transition choice is hers');
 // One transition repeated everywhere stays one finding, not two.
 const repeated=reviewProject(make(['dissolve','dissolve','dissolve','dissolve','dissolve','dissolve'])).map(i=>i.title).filter(t=>t.includes('transition')||t.includes('Transition'));
 assert.deepEqual(repeated,['Same transition every scene'],'full repetition is one finding, not duplicated');
});
test('owner verdict: review sees only one object every scene, not composed or fragment scenes',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the river past the lighthouse and the village','The lighthouse guided the ferry and the fishing boats home','The market sold rice and lentils and oil at dawn','The train carried farmers and traders and children to town','The farmers planted rice and jute and vegetables in spring','The bell rang over the village and the river and fields'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const spots=[{x:8,y:20,width:40,height:45},{x:52,y:15,width:34,height:38},{x:30,y:30,width:44,height:36},{x:12,y:35,width:30,height:34},{x:55,y:28,width:36,height:42},{x:25,y:12,width:32,height:48}];
 const make=(extra:(i:number)=>CanvasElement[]=()=>[],sceneExtra:(i:number)=>Record<string,unknown>=()=>({}),caption:(i:number)=>string=i=>captions[i]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption:caption(i),backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:'fade-out',delay:.4,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:n,x:10+i*5,y:6,width:30,height:10,zIndex:20}),
  ...extra(i),
 ],...sceneExtra(i)}))});
 // Varied object, motion, framing and background in every scene —
 // but each long joined line is still one object plus a headline.
 assert.ok(reviewProject(make()).some(i=>i.title==='Only one object every scene'),'one object carrying every joined line is a finding');
 // Composed scenes with a companion layer are the design.
 assert.ok(!reviewProject(make(i=>[layer({id:'c'+i,type:'image',label:'Director relation visual: Companion'+i,x:70,y:55,width:18,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+2)%6],exitAnimation:'slide-down-out',delay:1.4,zIndex:11})])).some(i=>i.title==='Only one object every scene'),'composed multi-object scenes are not one-object scenes');
 // Fragment lines may honestly land as one thing.
 assert.ok(!reviewProject(make(()=>[],()=>({}),i=>names[i]+' at dawn')).some(i=>i.title==='Only one object every scene'),'fragment lines are not composed scenes');
 // Her own added object or scene is her choice.
 assert.ok(!reviewProject(make(i=>[layer({id:'mine'+i,type:'image',label:'My sticker',x:70,y:55,width:18,height:20,manualAdded:true,zIndex:11})])).some(i=>i.title==='Only one object every scene'),'her own added object is her choice');
 assert.ok(!reviewProject(make(()=>[],()=>({manualAdded:true}))).some(i=>i.title==='Only one object every scene'),'her own added scenes are her choice');
});
test('owner verdict: review sees typography in every scene, not sparse or needed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the river past the shore','The lighthouse guided ships through the dark','The market opened before the village woke','The train carried grain toward the city','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-up-out','rotate-out','slide-right-out','slide-left-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(head:(i:number)=>CanvasElement[],caption:(i:number)=>string=i=>captions[i]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption:caption(i),backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Companion'+i,x:58+i*4,y:48+i*3,width:16+i,height:18+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.4,zIndex:11}),
  ...head(i),
 ]}))});
 const headline=(i:number,o:Partial<CanvasElement>={})=>[layer({id:'h'+i,type:'heading',label:'Headline',text:names[i],x:10+i*5,y:6,width:30,height:10,zIndex:20,...o})];
 // Composed scenes, varied everything — but a headline in every one.
 assert.ok(reviewProject(make(i=>headline(i))).some(i=>i.title==='Typography in every scene'),'a headline over composed objects in every scene is a finding');
 // Sparse earned headlines are the design.
 assert.ok(!reviewProject(make(i=>i<2?headline(i):[])).some(i=>i.title==='Typography in every scene'),'sparse headlines are typography when needed');
 // No headline at all is not a finding.
 assert.ok(!reviewProject(make(()=>[])).some(i=>i.title==='Typography in every scene'),'composed scenes without type are the design');
 // Question and figure lines are where type is the point.
 assert.ok(!reviewProject(make(i=>headline(i),i=>captions[i]+(i%2?'?':' 40'))).some(i=>i.title==='Typography in every scene'),'question and figure type is needed type');
 // Her own hand-written headline is her choice.
 assert.ok(!reviewProject(make(i=>headline(i,{manualFields:['text']}))).some(i=>i.title==='Typography in every scene'),'her hand-written headline is her choice');
 // Dropping the headline for an eyebrow in every scene is the
 // same template in smaller type.
 const eyebrow=(i:number,o:Partial<CanvasElement>={})=>[layer({id:'e'+i,type:'body',label:'Director eyebrow',text:'THE '+names[i].toUpperCase(),x:10+i*5,y:6,width:30,height:8,fontSize:20,zIndex:20,...o})];
 assert.ok(reviewProject(make(i=>eyebrow(i))).some(i=>i.title==='Typography in every scene'),'an eyebrow over composed objects in every scene is a finding');
 assert.ok(!reviewProject(make(i=>i<2?eyebrow(i):[])).some(i=>i.title==='Typography in every scene'),'sparse earned eyebrows are typography when needed');
 // A reality marker eyebrow is needed type, not a template.
 assert.ok(!reviewProject(make(i=>eyebrow(i,{text:['IF','EXAMPLE','AS IF','IMAGINED','PLANNED','NEVER'][i]}))).some(i=>i.title==='Typography in every scene'),'reality marker eyebrows keep supposed things from reading as fact');
 // Her own hand-written eyebrow is her choice.
 assert.ok(!reviewProject(make(i=>eyebrow(i,{manualFields:['text']}))).some(i=>i.title==='Typography in every scene'),'her hand-written eyebrow is her choice');
});
test('owner verdict: review sees no living motion in any scene, not living, grief or hand-set stillness',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the river past the shore','The lighthouse guided ships through the dark','The market opened before the village woke','The train carried grain toward the city','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(main:(i:number)=>Partial<CanvasElement>,caption:(i:number)=>string=i=>captions[i]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption:caption(i),backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],exitAnimation:'fade-out',delay:.4,zIndex:10,...main(i)}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Companion'+i,x:58+i*4,y:44+i*2,width:16+i,height:18+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],delay:1.4,zIndex:11}),
 ]}))});
 // Varied objects and entrances — but every main object frozen
 // after it arrives, for the whole scene.
 assert.ok(reviewProject(make(()=>({loopAnimation:'none'}))).some(i=>i.title==='No living motion in any scene'),'frozen main objects in every scene are a finding');
 assert.ok(reviewProject(make(()=>({animation:'fade',loopAnimation:'none'}))).some(i=>i.title==='No living motion in any scene'),'fade in and sit still in every scene is a finding');
 // Living objects are the design.
 assert.ok(!reviewProject(make(i=>({loopAnimation:loops[i]}))).some(i=>i.title==='No living motion in any scene'),'living motion is not a finding');
 // Mostly living, one still scene, is not a frozen video.
 assert.ok(!reviewProject(make(i=>({loopAnimation:i===0?'none':loops[i]}))).some(i=>i.title==='No living motion in any scene'),'one still scene among living ones is not a finding');
 // Grief lines may hold stillness.
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none'}),i=>'The village mourned after the ferryman died '+i)).some(i=>i.title==='No living motion in any scene'),'grief stillness is not a finding');
 // Her hand-set stillness is her choice.
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none',manualFields:['loopAnimation']}))).some(i=>i.title==='No living motion in any scene'),'her hand-set stillness is her choice');
});
test('owner verdict: review sees a frozen companion behind a living main object, not living, grief or hand-set stillness',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the river past the shore','The lighthouse guided ships through the dark','The market opened before the village woke','The train carried grain toward the city','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(companion:(i:number)=>Partial<CanvasElement>,caption:(i:number)=>string=i=>captions[i]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption:caption(i),backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:'fade-out',delay:.4,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Companion'+i,x:58+i*4,y:44+i*2,width:16+i,height:18+i,animation:entrances[(i+2)%6],delay:1.4,zIndex:11,...companion(i)}),
 ]}))});
 // Living varied main objects, varied companion entrances — but
 // every companion frozen after it arrives, for the whole scene.
 assert.ok(reviewProject(make(()=>({loopAnimation:'none'}))).some(i=>i.title==='No companion living motion in any scene'),'frozen companions behind living subjects are a finding');
 // Living companions are the design.
 assert.ok(!reviewProject(make(i=>({loopAnimation:loops[(i+3)%6]}))).some(i=>i.title==='No companion living motion in any scene'),'living companions are not a finding');
 // Mostly living, one still companion, is not a frozen cast.
 assert.ok(!reviewProject(make(i=>({loopAnimation:i===0?'none':loops[(i+3)%6]}))).some(i=>i.title==='No companion living motion in any scene'),'one still companion among living ones is not a finding');
 // Grief lines may hold stillness.
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none'}),i=>'The village mourned after the ferryman died '+i)).some(i=>i.title==='No companion living motion in any scene'),'grief stillness is not a finding');
 // Her hand-set stillness is her choice.
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none',manualFields:['loopAnimation']}))).some(i=>i.title==='No companion living motion in any scene'),'her hand-set companion stillness is her choice');
});
test('owner verdict: review sees frozen extra objects behind living main and companion, not living, grief or hand-set stillness',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the river past the shore','The lighthouse guided ships through the dark','The market opened before the village woke','The train carried grain toward the city','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(extra:(i:number)=>Partial<CanvasElement>,caption:(i:number)=>string=i=>captions[i]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption:caption(i),backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:'fade-out',delay:.4,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Companion'+i,x:58+i*4,y:40+i*2,width:16+i,height:18+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],delay:1.4,zIndex:11}),
  layer({id:'x'+i,type:'image',label:'Director extra visual: Extra'+i,x:4+i*3,y:50+i,width:12+i,height:12+i,animation:entrances[(i+4)%6],delay:2.2,zIndex:12,...extra(i)}),
 ]}))});
 // Living varied main and companion objects, varied extra
 // entrances — but every extra object frozen after it arrives,
 // for the whole scene.
 assert.ok(reviewProject(make(()=>({loopAnimation:'none'}))).some(i=>i.title==='No extra-object living motion in any scene'),'frozen extra objects behind a living cast are a finding');
 // Living extra objects are the design.
 assert.ok(!reviewProject(make(i=>({loopAnimation:loops[(i+4)%6]}))).some(i=>i.title==='No extra-object living motion in any scene'),'living extra objects are not a finding');
 // Mostly living, one still extra object, is not a frozen cast.
 assert.ok(!reviewProject(make(i=>({loopAnimation:i===0?'none':loops[(i+4)%6]}))).some(i=>i.title==='No extra-object living motion in any scene'),'one still extra object among living ones is not a finding');
 // Grief lines may hold stillness.
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none'}),i=>'The village mourned after the ferryman died '+i)).some(i=>i.title==='No extra-object living motion in any scene'),'grief stillness is not a finding');
 // Her hand-set or own added extra object is her choice.
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none',manualFields:['loopAnimation']}))).some(i=>i.title==='No extra-object living motion in any scene'),'her hand-set extra-object stillness is her choice');
 assert.ok(!reviewProject(make(()=>({loopAnimation:'none',manualAdded:true}))).some(i=>i.title==='No extra-object living motion in any scene'),'her own added extra object is her choice');
});
test('owner verdict: review sees the same companion object every scene, not a named companion or varied cast',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the river past the shore','The lighthouse guided ships through the dark','The market opened before the village woke','The train carried grain toward the city','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(companion:(i:number)=>Partial<CanvasElement>,caps:string[]=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Climate',x:58+i*4,y:40+i*2,width:16+i,height:18+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.4,zIndex:11,...companion(i)}),
 ]}))});
 // Varied living subjects, motion, framing and grounds — but the
 // same unnamed Climate object beside every one of them.
 assert.ok(reviewProject(make(()=>({}))).some(i=>i.title==='Same companion object every scene'),'same unnamed companion in every scene is a finding even with varied subjects');
 // A companion the lines keep naming is continuity, not repetition.
 const forestLines=captions.map(c=>c+' beside the forest');
 assert.ok(!reviewProject(make(()=>({label:'Director relation visual: Forest'}),forestLines)).some(i=>i.title==='Same companion object every scene'),'companion named by its lines is continuity');
 // A cast composed per line is the design.
 assert.ok(!reviewProject(make(i=>({label:'Director relation visual: Companion'+i}))).some(i=>i.title==='Same companion object every scene'),'varied companions are not repetition');
 // Her own added companion repeating is her choice.
 assert.ok(!reviewProject(make(()=>({manualAdded:true}))).some(i=>i.title==='Same companion object every scene'),'her own added companion is her choice');
});
test('owner verdict: review sees the same extra object every scene, not a named extra or varied cast',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const captions=['The boat crossed the river past the shore','The lighthouse guided ships through the dark','The market opened before the village woke','The train carried grain toward the city','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(extra:(i:number)=>Partial<CanvasElement>,caps:string[]=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:58+i*4,y:40+i*2,width:16+i,height:18+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.4,zIndex:11}),
  layer({id:'x'+i,type:'image',label:'Director extra visual: Climate',x:4+i*3,y:50+i,width:12+i,height:12+i,animation:entrances[(i+4)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:2.2,zIndex:12,...extra(i)}),
 ]}))});
 // Varied living subjects and companions, motion, framing and
 // grounds — but the same unnamed Climate object beyond them in
 // every scene.
 assert.ok(reviewProject(make(()=>({}))).some(i=>i.title==='Same extra object every scene'),'same unnamed extra object in every scene is a finding even with a varied cast');
 // An extra object the lines keep naming is continuity, not repetition.
 const forestLines=captions.map(c=>c+' beside the forest');
 assert.ok(!reviewProject(make(()=>({label:'Director extra visual: Forest'}),forestLines)).some(i=>i.title==='Same extra object every scene'),'extra object named by its lines is continuity');
 // A cast composed per line is the design.
 assert.ok(!reviewProject(make(i=>({label:'Director extra visual: Extra'+i}))).some(i=>i.title==='Same extra object every scene'),'varied extra objects are not repetition');
 // Her own added extra object repeating is her choice.
 assert.ok(!reviewProject(make(()=>({manualAdded:true}))).some(i=>i.title==='Same extra object every scene'),'her own added extra object is her choice');
});
test('owner verdict: review sees the same unnamed object alternating cast rank, not named continuity or her own object',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const captions=['The boat crossed the river past the shore','The lighthouse guided ships through the dark','The market opened before the village woke','The train carried grain toward the city','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(repeat:(i:number)=>Partial<CanvasElement>,caps:string[]=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const climateFirst=i<3;
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
   layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10}),
   layer({id:'c'+i,type:'image',label:'Director relation visual: '+(climateFirst?'Climate':companions[i]),x:58+i*3,y:38+i*2,width:climateFirst?18+i:22,height:climateFirst?20+i:24,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.4,zIndex:11,...(climateFirst?repeat(i):{})}),
   layer({id:'x'+i,type:'image',label:'Director extra visual: '+(climateFirst?'Extra'+i:'Climate'),x:4+i*3,y:50+i,width:climateFirst?10:14,height:climateFirst?10:14,animation:entrances[(i+4)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:2.2,zIndex:12,...(climateFirst?{}:repeat(i))}),
  ]};
 })});
 // Climate is companion in half the scenes and extra object in
 // the other half, so neither rank check reaches its threshold —
 // but the same unnamed illustration is still in every scene.
 const titles=reviewProject(make(()=>({}))).map(i=>i.title);
 assert.ok(titles.includes('Same unnamed object through the video'),'same unnamed object alternating rank is a finding');
 assert.ok(!titles.includes('Same companion object every scene')&&!titles.includes('Same extra object every scene'),'alternating rank does not trip either rank check alone');
 // The same returning object named by its lines is continuity.
 const forestLines=captions.map(c=>c+' beside the forest');
 assert.ok(!reviewProject(make(()=>({label:'Director visual: Forest'}),forestLines)).some(i=>i.title==='Same unnamed object through the video'),'returning object named by its lines is continuity');
 // A cast composed per line is the design.
 assert.ok(!reviewProject(make(i=>({label:'Director visual: Returning'+i}))).some(i=>i.title==='Same unnamed object through the video'),'varied cast objects are not repetition');
 // Her own added repeating object is her choice.
 assert.ok(!reviewProject(make(()=>({manualAdded:true}))).some(i=>i.title==='Same unnamed object through the video'),'her own added repeating object is her choice');
});
test('owner verdict: review sees the same number of objects every scene, not a cast that follows the line or her own object',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const extras=['Shore','Ships','Stalls','Grain','Rice','Harbour'];
 const captions=['The boat waited','The lighthouse guided the ships','The market opened before the whole village woke up','The train carried grain and rice toward the distant city market','The farmers gathered rice and jute and vegetables from the wet green fields beside the river','The bell rang over the quiet harbour while boats and nets and baskets waited along the shore'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(count:(i:number)=>number,caps:string[]=captions,extra:(i:number)=>Partial<CanvasElement>=()=>({})):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const els=[
   layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.4,zIndex:10}),
   layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:58+i*3,y:38+i*2,width:18+i,height:20+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.4,zIndex:11}),
   layer({id:'x'+i,type:'image',label:'Director extra visual: '+extras[i],x:4+i*3,y:50+i,width:12+i,height:12+i,animation:entrances[(i+4)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:2.2,zIndex:12,...extra(i)}),
   layer({id:'y'+i,type:'image',label:'Director extra visual: Basket'+i,x:70-i*2,y:12+i,width:10+i,height:10+i,animation:entrances[(i+1)%6],loopAnimation:loops[(i+5)%6],exitAnimation:exits[(i+3)%6],delay:2.8,zIndex:13}),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:6,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:els.slice(0,count(i))};
 })});
 // Exactly three objects from a three-word fragment to a long
 // joined line: the cast size never followed the caption.
 assert.ok(reviewProject(make(()=>3)).some(i=>i.title==='Same number of objects every scene'),'fixed cast size across fragment and long lines is a finding');
 // A cast that grows with the line is composition, not a template.
 assert.ok(!reviewProject(make(i=>[1,2,3,3,4,4][i])).some(i=>i.title==='Same number of objects every scene'),'object count following the line is the design');
 // Similar-length lines composing a similar cast are not a template.
 const even=captions.map((_,i)=>'The '+names[i].toLowerCase()+' crossed the wide river beside the village shore');
 assert.ok(!reviewProject(make(()=>3,even)).some(i=>i.title==='Same number of objects every scene'),'similar lines with a similar cast are not a finding');
 // Her own added object in the cast is her choice.
 assert.ok(!reviewProject(make(()=>3,captions,()=>({manualAdded:true}))).some(i=>i.title==='Same number of objects every scene'),'her own added object is her choice');
});
test('owner verdict: review sees the same arrival timing every scene, not word-timed, similar-line or hand-timed arrivals',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const extras=['Shore','Ships','Stalls','Grain','Rice','Harbour'];
 const captions=['The boat waited','The lighthouse guided the ships home','The market opened before the whole village woke up','The train carried grain and rice toward the distant city','The farmers gathered rice and jute from the wet green fields','The bell rang over the harbour while boats waited along the shore'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const counts=[2,3,2,3,4,3];
 const base=[.4,1.4,2.2,2.8];
 const make=(offset:(i:number,pos:number)=>number,caps:string[]=captions,durations:(i:number)=>number=i=>3+i,hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const timed=hand?{manualFields:['delay']}:{};
  const els=[
   layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:base[0]+offset(i,0),zIndex:10,...timed}),
   layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:58+i*3,y:38+i*2,width:18+i,height:20+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:base[1]+offset(i,1),zIndex:11,...timed}),
   layer({id:'x'+i,type:'image',label:'Director extra visual: '+extras[i],x:4+i*3,y:50+i,width:12+i,height:12+i,animation:entrances[(i+4)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:base[2]+offset(i,2),zIndex:12,...timed}),
   layer({id:'y'+i,type:'image',label:'Director extra visual: Basket'+i,x:70-i*2,y:12+i,width:10+i,height:10+i,animation:entrances[(i+1)%6],loopAnimation:loops[(i+5)%6],exitAnimation:exits[(i+3)%6],delay:base[3]+offset(i,3),zIndex:13,...timed}),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:durations(i),caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:els.slice(0,counts[i])};
 })});
 // Staggered, varied objects and motion — but every scene lands its
 // objects on the identical 0.4/1.4/2.2s clock, fragment to long line.
 assert.ok(reviewProject(make(()=>0)).some(i=>i.title==='Same arrival timing every scene'),'template arrival clock across fragment and long lines is a finding');
 // Arrivals that move with each line are word timing, not a schedule.
 assert.ok(!reviewProject(make((i,pos)=>i*.37+pos*i*.11)).some(i=>i.title==='Same arrival timing every scene'),'arrivals following the line are the design');
 // Similar-length lines at a similar duration composing a similar
 // stagger are not a template clock.
 const even=captions.map((_,i)=>'The '+names[i].toLowerCase()+' crossed the wide river beside the shore');
 assert.ok(!reviewProject(make(()=>0,even,()=>5)).some(i=>i.title==='Same arrival timing every scene'),'similar lines with a similar stagger are not a finding');
 // Her own hand timing is her choice.
 assert.ok(!reviewProject(make(()=>0,captions,i=>3+i,true)).some(i=>i.title==='Same arrival timing every scene'),'her hand-timed arrivals are her choice');
});
test('owner verdict: review sees the same motion tempo every scene, not varied, grief or hand-set tempo',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const captions=['The boat waited','The lighthouse guided the ships home','The market opened before the whole village woke up','The train carried grain and rice toward the distant city','The farmers gathered rice and jute from the wet green fields','The bell rang over the harbour while boats waited along the shore'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(tempo:(i:number)=>Partial<CanvasElement>,caps:string[]=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const els=[
   layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.3+i*.17,zIndex:10,...tempo(i)}),
   layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:58+i*3,y:38+i*2,width:18+i,height:20+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.1+i*.29,animDuration:.5+i*.09,loopSpeed:.7+i*.07,exitDuration:.35+i*.05,zIndex:11}),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:3+i,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:els};
 })});
 // Varied objects, channels, framing and arrivals — but the main
 // object keeps identical time in every scene.
 assert.ok(reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467}))).some(i=>i.title==='Same motion tempo every scene'),'one metronome tempo across varied scenes is a finding');
 // Tempo that follows the object and line is the design.
 assert.ok(!reviewProject(make(i=>({animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06}))).some(i=>i.title==='Same motion tempo every scene'),'varied tempo is not a finding');
 // Her own hand-set tempo is her choice.
 assert.ok(!reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467,manualFields:['animDuration']}))).some(i=>i.title==='Same motion tempo every scene'),'her hand-set tempo is her choice');
 // Grief lines may hold one quiet tempo.
 const grief=captions.map(c=>c+' and the village wept in grief');
 assert.ok(!reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467}),grief)).some(i=>i.title==='Same motion tempo every scene'),'grief stillness is not a metronome finding');
});
test('owner verdict: review sees the same companion motion tempo every scene, not varied, grief or hand-set tempo',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const captions=['The boat waited','The lighthouse guided the ships home','The market opened before the whole village woke up','The train carried grain and rice toward the distant city','The farmers gathered rice and jute from the wet green fields','The bell rang over the harbour while boats waited along the shore'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(tempo:(i:number)=>Partial<CanvasElement>,caps:string[]=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const els=[
   layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.3+i*.17,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
   layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:58+i*3,y:38+i*2,width:18+i,height:20+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.1+i*.29,zIndex:11,...tempo(i)}),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:3+i,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:els};
 })});
 // Varied main tempo, objects, channels, framing and arrivals — but
 // the companion keeps identical time in every scene.
 assert.ok(reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467}))).some(i=>i.title==='Same companion motion tempo every scene'),'one companion metronome tempo across varied scenes is a finding');
 // Companion tempo that follows the object and line is the design.
 assert.ok(!reviewProject(make(i=>({animDuration:.5+i*.09,loopSpeed:.7+i*.07,exitDuration:.35+i*.05}))).some(i=>i.title==='Same companion motion tempo every scene'),'varied companion tempo is not a finding');
 // Her own hand-set companion tempo is her choice.
 assert.ok(!reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467,manualFields:['loopSpeed']}))).some(i=>i.title==='Same companion motion tempo every scene'),'her hand-set companion tempo is her choice');
 // Grief lines may hold one quiet companion tempo.
 const grief=captions.map(c=>c+' and the village wept in grief');
 assert.ok(!reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467}),grief)).some(i=>i.title==='Same companion motion tempo every scene'),'grief stillness is not a companion metronome finding');
});
test('owner verdict: review sees the same extra-object motion tempo every scene, not varied, grief, frozen or hand-set tempo',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Sea','People','Station','Field','Village'];
 const extras=['Lantern','Gull','Basket','Sack','Plough','Rope'];
 const captions=['The boat waited','The lighthouse guided the ships home','The market opened before the whole village woke up','The train carried grain and rice toward the distant city','The farmers gathered rice and jute from the wet green fields','The bell rang over the harbour while boats waited along the shore'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','slide-left-out','zoom-out','slide-right-out','slide-down-out'] as const;
 const spots=[{x:8,y:25,width:38,height:42},{x:50,y:20,width:34,height:38},{x:28,y:32,width:42,height:34},{x:12,y:38,width:30,height:32},{x:54,y:30,width:34,height:40},{x:24,y:16,width:32,height:44}];
 const make=(tempo:(i:number)=>Partial<CanvasElement>,caps:string[]=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const els=[
   layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,...spots[i],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.3+i*.17,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
   layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:58+i*3,y:38+i*2,width:18+i,height:20+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:1.1+i*.29,animDuration:.5+i*.09,loopSpeed:.7+i*.07,exitDuration:.35+i*.05,zIndex:11}),
   layer({id:'e'+i,type:'image',label:'Director extra visual: '+extras[i],x:6+i*4,y:62-i*3,width:13+i,height:15+i,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:1.7+i*.23,zIndex:12,...tempo(i)}),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:3+i,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:els};
 })});
 // Varied main and companion tempo, objects, channels, framing and
 // arrivals — but the extra object keeps identical time every scene.
 assert.ok(reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467}))).some(i=>i.title==='Same extra-object motion tempo every scene'),'one extra-object metronome tempo across varied scenes is a finding');
 // Extra-object tempo that follows the object and line is the design.
 assert.ok(!reviewProject(make(i=>({animDuration:.45+i*.1,loopSpeed:.65+i*.08,exitDuration:.3+i*.05}))).some(i=>i.title==='Same extra-object motion tempo every scene'),'varied extra-object tempo is not a finding');
 // Her own hand-set extra-object tempo is her choice.
 assert.ok(!reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467,manualFields:['exitDuration']}))).some(i=>i.title==='Same extra-object motion tempo every scene'),'her hand-set extra-object tempo is her choice');
 // A frozen extra object has no tempo to judge.
 assert.ok(!reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467,animation:'fade',loopAnimation:'none'}))).some(i=>i.title==='Same extra-object motion tempo every scene'),'frozen extra object is not a metronome finding');
 // Grief lines may hold one quiet extra-object tempo.
 const grief=captions.map(c=>c+' and the village wept in grief');
 assert.ok(!reviewProject(make(()=>({animDuration:.8,loopSpeed:1,exitDuration:.467}),grief)).some(i=>i.title==='Same extra-object motion tempo every scene'),'grief stillness is not an extra-object metronome finding');
});
test('owner verdict: review sees same typography framing every scene, not varied or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const heads=['Wide River','First Light','Morning Haat','Grain Road','Wet Fields','Harbour Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships','The market opened early','The train carried grain','The farmers gathered rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const make=(head:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:34+i*3,width:30+i*2,height:34,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],animation:'fade',zIndex:20,...head(i)}),
 ]}))});
 // Varied words, objects, motion and backgrounds — but the headline
 // sits in the identical box at the identical size every scene.
 assert.ok(reviewProject(make(()=>({x:20,y:10,width:60,height:14,fontSize:64}))).some(i=>i.title==='Same typography framing every scene'),'one headline box across varied scenes is a finding');
 // Typography placement that follows the line is the design.
 assert.ok(!reviewProject(make(i=>({x:8+i*7,y:8+i*4,width:44+i*6,height:12+i,fontSize:48+i*7}))).some(i=>i.title==='Same typography framing every scene'),'varied typography framing is not a finding');
 // Her own hand-placed headline is her choice.
 assert.ok(!reviewProject(make(()=>({x:20,y:10,width:60,height:14,fontSize:64,manualFields:['x']}))).some(i=>i.title==='Same typography framing every scene'),'her hand-placed typography is her choice');
});
test('owner verdict: review sees same eyebrow framing every scene, not varied, hand-placed or reality-marker type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const eyes=['RIVER ROAD','FIRST LIGHT','MORNING HAAT','GRAIN LINE','WET FIELDS','HARBOUR SOUND'];
 const heads=['Wide River','Ships Home','Stalls Open','Rice North','Jute Gathered','Boats Wait'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships','The market opened early','The train carried grain','The farmers gathered rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const make=(eye:(i:number)=>Partial<CanvasElement>,eyeText:(i:number)=>string=i=>eyes[i]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:34+i*3,width:30+i*2,height:34,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],x:8+i*7,y:16+i*3,width:44+i*5,height:12+i,fontSize:46+i*6,animation:'fade',zIndex:20}),
  layer({id:'e'+i,type:'body',label:'Eyebrow',text:eyeText(i),animation:'fade',zIndex:21,...eye(i)}),
 ]}))});
 // Varied eyebrow words, headline placement, objects, motion and
 // backgrounds — but the eyebrow sits in the identical box at the
 // identical size every scene.
 assert.ok(reviewProject(make(()=>({x:20,y:8,width:40,height:6,fontSize:24}))).some(i=>i.title==='Same eyebrow framing every scene'),'one eyebrow box across varied scenes is a finding');
 // Eyebrow placement that follows the line is the design.
 assert.ok(!reviewProject(make(i=>({x:6+i*8,y:5+i*3,width:30+i*6,height:5+i,fontSize:18+i*4}))).some(i=>i.title==='Same eyebrow framing every scene'),'varied eyebrow framing is not a finding');
 // Her own hand-placed eyebrow is her choice.
 assert.ok(!reviewProject(make(()=>({x:20,y:8,width:40,height:6,fontSize:24,manualFields:['y']}))).some(i=>i.title==='Same eyebrow framing every scene'),'her hand-placed eyebrow is her choice');
 // A reality marker eyebrow is needed type in a steady place, not
 // a decorative kicker template.
 assert.ok(!reviewProject(make(()=>({x:20,y:8,width:40,height:6,fontSize:24}),()=> 'IF')).some(i=>i.title==='Same eyebrow framing every scene'),'reality-marker eyebrow framing is not a finding');
});
test('owner verdict: review sees same support-text framing every scene, not varied or hand-placed support',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const subs=['Crossing before the light','Guiding ships through fog','Stalls under morning shade','Grain moving north','Rice gathered from wet fields','Sound over the harbour'];
 const heads=['Wide River','Ships Home','Stalls Open','Rice North','Jute Gathered','Boats Wait'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships','The market opened early','The train carried grain','The farmers gathered rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const make=(sub:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:40+i*2,width:30+i*2,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],x:8+i*7,y:12+i*2,width:44+i*5,height:12+i,fontSize:46+i*6,animation:'fade',zIndex:20}),
  layer({id:'u'+i,type:'body',label:'Type Motion / subline',text:subs[i],animation:'fade',zIndex:21,...sub(i)}),
 ]}))});
 // Varied support words, headline placement, objects, motion and
 // backgrounds — but the support line sits in the identical box at
 // the identical size every scene.
 assert.ok(reviewProject(make(()=>({x:20,y:30,width:60,height:8,fontSize:28}))).some(i=>i.title==='Same support-text framing every scene'),'one support-text box across varied scenes is a finding');
 // Support placement that follows the line is the design.
 assert.ok(!reviewProject(make(i=>({x:6+i*8,y:27+i*3,width:36+i*6,height:6+i,fontSize:20+i*4}))).some(i=>i.title==='Same support-text framing every scene'),'varied support-text framing is not a finding');
 // Her own hand-placed support line is her choice.
 assert.ok(!reviewProject(make(()=>({x:20,y:30,width:60,height:8,fontSize:28,manualFields:['x']}))).some(i=>i.title==='Same support-text framing every scene'),'her hand-placed support text is her choice');
});
test('owner verdict: review sees same covering backdrop every scene, not varied or hand-set background',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships','The market opened early','The train carried grain','The farmers gathered rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const grounds=['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'];
 const svg=(fill:string)=>'data:image/svg+xml;utf8,'+encodeURIComponent(`<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="${fill}"/><circle cx="80" cy="20" r="9" fill="#E8B34B"/></svg>`);
 const make=(backdrop:(i:number)=>Partial<CanvasElement>,sceneBg:(i:number)=>Partial<VideoProject['scenes'][number]> =i=>({backgroundColor:grounds[i]})):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:captions[i],transition:'cut' as VideoProject['scenes'][number]['transition'],...sceneBg(i),elements:[
  layer({id:'bg'+i,type:'image',label:'Director backdrop: river valley',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'none',exitAnimation:'none',fullBleed:true,zIndex:1,...backdrop(i)}),
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:34+i*2,width:30+i*2,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
 ]}))});
 // Varied objects, motion and hidden scene colours — but the
 // covering backdrop she actually sees is identical every scene.
 assert.ok(reviewProject(make(()=>({imageUrl:svg('#14342B')}))).some(i=>i.title==='Same background every scene'),'one covering backdrop across varied scenes is a finding');
 // A backdrop that changes with the line is the design.
 assert.ok(!reviewProject(make(i=>({imageUrl:svg(grounds[i])}))).some(i=>i.title==='Same background every scene'),'varied backdrop is not a finding');
 // Her own hand-set backdrop is her choice.
 assert.ok(!reviewProject(make(()=>({imageUrl:svg('#14342B'),manualFields:['imageUrl']}))).some(i=>i.title==='Same background every scene'),'her hand-set backdrop is her choice');
 assert.ok(!reviewProject(make(()=>({imageUrl:svg('#14342B'),manualAdded:true}))).some(i=>i.title==='Same background every scene'),'her own added backdrop is her choice');
 // A scene background image is a ground too: the same one every
 // scene is the same background, varied or hand-set is not.
 const imageBg=(image:(i:number)=>string,extra:Partial<VideoProject['scenes'][number]>={})=>make(()=>({hidden:true}),i=>({backgroundType:'image',backgroundImage:image(i),...extra}));
 assert.ok(reviewProject(imageBg(()=>'river-valley.jpg')).some(i=>i.title==='Same background every scene'),'one background image across varied scenes is a finding');
 assert.ok(!reviewProject(imageBg(i=>'ground-'+i+'.jpg')).some(i=>i.title==='Same background every scene'),'varied background image is not a finding');
 assert.ok(!reviewProject(imageBg(()=>'river-valley.jpg',{manualFields:['backgroundImage']})).some(i=>i.title==='Same background every scene'),'her hand-set background image is her choice');
});
test('owner verdict: review sees same extra-object framing every scene, not varied or hand-placed extra',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Ships','Stalls','Grain','Rice','Harbour'];
 const extras=['Lantern','Crate','Basket','Kettle','Sack','Drum'];
 const captions=['The boat crossed the wide river at dawn','The lighthouse guided the ships through fog','The market opened under the morning shade','The train carried grain toward the north','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['slide-down-out','fade-out','slide-left-out','rotate-out','slide-right-out','zoom-out'] as const;
 const make=(extra:(i:number)=>Partial<CanvasElement>):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'m'+i,type:'image',label:'Director subject visual: '+n,x:6+i*5,y:24+i*2,width:36+i*2,height:36,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.3+i*.17,animDuration:.5+i*.13,loopSpeed:.7+i*.11,exitDuration:.32+i*.07,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director companion visual: '+companions[i],x:52-i*4,y:18+i*5,width:24+i,height:26,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.8+i*.23,animDuration:.62+i*.09,loopSpeed:.85+i*.07,exitDuration:.4+i*.05,zIndex:11}),
  layer({id:'x'+i,type:'image',label:'Director extra visual: '+extras[i],animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:1.4+i*.19,animDuration:.45+i*.15,loopSpeed:.65+i*.13,exitDuration:.3+i*.08,zIndex:12,...extra(i)}),
 ]}))});
 // Varied main and companion objects, framing, motion, tempo and
 // backgrounds — but an extra object sits in the identical box at
 // the identical size every scene.
 assert.ok(reviewProject(make(()=>({x:74,y:58,width:16,height:16}))).some(i=>i.title==='Same extra-object framing every scene'),'one extra-object box across varied scenes is a finding');
 // Extra placement that follows the line is the design.
 assert.ok(!reviewProject(make(i=>({x:60-i*7,y:52-i*4,width:14+i*2,height:14+i}))).some(i=>i.title==='Same extra-object framing every scene'),'varied extra-object framing is not a finding');
 // Her own hand-placed or added extra object is her choice.
 assert.ok(!reviewProject(make(()=>({x:74,y:58,width:16,height:16,manualFields:['x']}))).some(i=>i.title==='Same extra-object framing every scene'),'her hand-placed extra object is her choice');
 assert.ok(!reviewProject(make(()=>({x:74,y:58,width:16,height:16,manualAdded:true}))).some(i=>i.title==='Same extra-object framing every scene'),'her own added extra object is her choice');
});
test('owner verdict: review sees same extra-object motion every scene, not varied, quiet or hand-set extra motion',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Ships','Stalls','Grain','Rice','Harbour'];
 const extras=['Lantern','Crate','Basket','Kettle','Sack','Drum'];
 const captions=['The boat crossed the wide river at dawn','The lighthouse guided the ships through fog','The market opened under the morning shade','The train carried grain toward the north','The farmers gathered rice from wet fields','The bell rang over the quiet harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['slide-down-out','fade-out','slide-left-out','rotate-out','slide-right-out','zoom-out'] as const;
 const motionTitles=['Same extra-object motion every scene','Same extra-object entrance every scene','Same extra-object living motion every scene','Same extra-object exit every scene'];
 const make=(motion:(i:number)=>Partial<CanvasElement>,second=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'m'+i,type:'image',label:'Director subject visual: '+n,x:6+i*5,y:24+i*2,width:36+i*2,height:36,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.3+i*.17,animDuration:.5+i*.13,loopSpeed:.7+i*.11,exitDuration:.32+i*.07,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director companion visual: '+companions[i],x:52-i*4,y:18+i*5,width:24+i,height:26,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.8+i*.23,animDuration:.62+i*.09,loopSpeed:.85+i*.07,exitDuration:.4+i*.05,zIndex:11}),
  layer({id:'x'+i,type:'image',label:'Director extra visual: '+extras[i],x:60-i*7,y:52-i*4,width:14+i*2,height:14+i,delay:1.4+i*.19,animDuration:.45+i*.15,loopSpeed:.65+i*.13,exitDuration:.3+i*.08,zIndex:12,...motion(i)}),
  ...(second?[layer({id:'y'+i,type:'image',label:'Director extra visual: Pebble '+i,x:4+i*3,y:64-i*2,width:12,height:12,animation:entrances[(i+1)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+4)%6],delay:2+i*.11,animDuration:.5+i*.1,loopSpeed:.75+i*.09,exitDuration:.35+i*.06,zIndex:13})]:[]),
 ]}))});
 // Varied main and companion objects, framing, motion and tempo,
 // and a varied extra identity, framing and tempo — but the extra
 // object enters, lives and leaves the identical way every scene.
 assert.ok(reviewProject(make(()=>({animation:'slide-up',loopAnimation:'bob',exitAnimation:'slide-down-out'}))).some(i=>i.title==='Same extra-object motion every scene'),'one extra-object motion across varied scenes is a finding');
 // One lockstep extra among varied extra objects still counts.
 assert.ok(reviewProject(make(()=>({animation:'slide-up',loopAnimation:'bob',exitAnimation:'slide-down-out'}),true)).some(i=>i.title==='Same extra-object motion every scene'),'one lockstep extra among varied extras is a finding');
 // One frozen channel behind varied others is still said.
 const entranceOnly=reviewProject(make(i=>({animation:'slide-up',loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6]})));
 assert.ok(entranceOnly.some(i=>i.title==='Same extra-object entrance every scene'),'one extra-object entrance across varied scenes is a finding');
 assert.ok(!entranceOnly.some(i=>i.title==='Same extra-object motion every scene'),'varied extra loop and exit are not a full-motion finding');
 // Extra motion that follows the object and line is the design.
 assert.ok(!reviewProject(make(i=>({animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6]}))).some(i=>motionTitles.includes(i.title)),'varied extra-object motion is not a finding');
 // Quiet stillness is not a repeated animation.
 assert.ok(!reviewProject(make(()=>({animation:'fade',loopAnimation:'none',exitAnimation:'fade-out'}))).some(i=>motionTitles.includes(i.title)),'quiet extra stillness is not a motion finding');
 // Her own hand-set or added extra motion is her choice.
 assert.ok(!reviewProject(make(()=>({animation:'slide-up',loopAnimation:'bob',exitAnimation:'slide-down-out',manualFields:['animation','loopAnimation','exitAnimation']}))).some(i=>motionTitles.includes(i.title)),'her hand-set extra motion is her choice');
 assert.ok(!reviewProject(make(()=>({animation:'slide-up',loopAnimation:'bob',exitAnimation:'slide-down-out',manualAdded:true}))).some(i=>motionTitles.includes(i.title)),'her own added extra object motion is her choice');
});
test('owner verdict: review sees same typography motion every scene, not varied, quiet or hand-set type motion',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const heads=['Wide River','Ships Home','Stalls Open','Rice North','Jute Gathered','Boats Wait'];
 const eyes=['RIVER ROAD','FIRST LIGHT','MORNING HAAT','GRAIN LINE','WET FIELDS','HARBOUR SOUND'];
 const subs=['Crossing before the light','Guiding ships through fog','Stalls under morning shade','Grain moving north','Rice gathered from wet fields','Sound over the harbour'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships','The market opened early','The train carried grain','The farmers gathered rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const effects=['rise','slide','scale','wipe','focus','orbit'] as const;
 const typeMotion=(effect:typeof effects[number]|'fade',i:number)=>({effect,split:'word' as const,duration:.5+i*.09,stagger:.04+i*.012,distance:24+i*7,reverse:false,accent:'#FF784B',startValue:0});
 const make=(head:(i:number)=>Partial<CanvasElement>,eye:(i:number)=>Partial<CanvasElement>=i=>({typeMotion:typeMotion(effects[(i+2)%6],i)}),sub:(i:number)=>Partial<CanvasElement>=i=>({typeMotion:typeMotion(effects[(i+4)%6],i)})):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:42+i*2,width:30+i*2,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],x:8+i*7,y:14+i*2,width:44+i*5,height:12+i,fontSize:46+i*6,animation:'fade',zIndex:20,...head(i)}),
  layer({id:'e'+i,type:'body',label:'Eyebrow',text:eyes[i],x:6+i*8,y:5+i,width:30+i*6,height:5+i,fontSize:18+i*3,animation:'fade',zIndex:21,...eye(i)}),
  layer({id:'u'+i,type:'body',label:'Type Motion / subline',text:subs[i],x:6+i*8,y:29+i,width:36+i*6,height:6+i,fontSize:20+i*3,animation:'fade',zIndex:21,...sub(i)}),
 ]}))});
 const motionTitles=['Same typography motion every scene','Same eyebrow motion every scene','Same support-text motion every scene'];
 // Varied words, placement, objects, object motion and backgrounds,
 // and varied eyebrow/support type motion — but the headline reveals
 // with the identical type effect and split every scene.
 assert.ok(reviewProject(make(i=>({typeMotion:typeMotion('rise',i)}))).some(i=>i.title==='Same typography motion every scene'),'one headline type motion across varied scenes is a finding');
 // A varied headline does not hide a lockstep eyebrow or support line.
 assert.ok(reviewProject(make(i=>({typeMotion:typeMotion(effects[i],i)}),i=>({typeMotion:typeMotion('slide',i)}))).some(i=>i.title==='Same eyebrow motion every scene'),'one eyebrow type motion behind varied headlines is a finding');
 assert.ok(reviewProject(make(i=>({typeMotion:typeMotion(effects[i],i)}),i=>({typeMotion:typeMotion(effects[(i+2)%6],i)}),i=>({typeMotion:typeMotion('wipe',i)}))).some(i=>i.title==='Same support-text motion every scene'),'one support type motion behind varied headline and eyebrow is a finding');
 // Type motion that follows the line is the design.
 assert.ok(!reviewProject(make(i=>({typeMotion:typeMotion(effects[i],i)}))).some(i=>motionTitles.includes(i.title)),'varied typography motion is not a finding');
 // A quiet fade reveal is not a repeated animation.
 assert.ok(!reviewProject(make(i=>({typeMotion:typeMotion('fade',i)}))).some(i=>motionTitles.includes(i.title)),'quiet typography fade is not a motion finding');
 // Her own hand-set or added type motion is her choice.
 assert.ok(!reviewProject(make(i=>({typeMotion:typeMotion('rise',i),manualFields:['typeMotion']}))).some(i=>motionTitles.includes(i.title)),'her hand-set type motion is her choice');
 assert.ok(!reviewProject(make(i=>({typeMotion:typeMotion('rise',i),manualAdded:true}))).some(i=>motionTitles.includes(i.title)),'her own added headline motion is her choice');
});
test('owner verdict: review sees same typography motion tempo every scene, not varied, quiet, grief or hand-set type tempo',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const heads=['Wide River','Ships Home','Stalls Open','Rice North','Jute Gathered','Boats Wait'];
 const eyes=['RIVER ROAD','FIRST LIGHT','MORNING HAAT','GRAIN LINE','WET FIELDS','HARBOUR SOUND'];
 const subs=['Crossing before the light','Guiding ships through fog','Stalls under morning shade','Grain moving north','Rice gathered from wet fields','Sound over the harbour'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships','The market opened early','The train carried grain','The farmers gathered rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const effects=['rise','slide','scale','wipe','focus','orbit'] as const;
 const varied=(effect:typeof effects[number]|'fade',i:number)=>({effect,split:'word' as const,duration:.5+i*.09,stagger:.04+i*.012,distance:24+i*7,reverse:false,accent:'#FF784B',startValue:0});
 const fixed=(effect:typeof effects[number]|'fade')=>({effect,split:'word' as const,duration:.65,stagger:.065,distance:35,reverse:false,accent:'#FF784B',startValue:0});
 const make=(head:(i:number)=>Partial<CanvasElement>,eye:(i:number)=>Partial<CanvasElement>=i=>({typeMotion:varied(effects[(i+2)%6],i)}),sub:(i:number)=>Partial<CanvasElement>=i=>({typeMotion:varied(effects[(i+4)%6],i)}),caps=captions):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+i,caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:42+i*2,width:30+i*2,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],x:8+i*7,y:14+i*2,width:44+i*5,height:12+i,fontSize:46+i*6,animation:'fade',zIndex:20,...head(i)}),
  layer({id:'e'+i,type:'body',label:'Eyebrow',text:eyes[i],x:6+i*8,y:5+i,width:30+i*6,height:5+i,fontSize:18+i*3,animation:'fade',zIndex:21,...eye(i)}),
  layer({id:'u'+i,type:'body',label:'Type Motion / subline',text:subs[i],x:6+i*8,y:29+i,width:36+i*6,height:6+i,fontSize:20+i*3,animation:'fade',zIndex:21,...sub(i)}),
 ]}))});
 const tempoTitles=['Same typography motion tempo every scene','Same eyebrow motion tempo every scene','Same support-text motion tempo every scene'];
 // Varied words, placement, objects, backgrounds and headline effect —
 // but every headline reveal runs on the identical clock.
 assert.ok(reviewProject(make(i=>({typeMotion:fixed(effects[i])}))).some(i=>i.title==='Same typography motion tempo every scene'),'one headline type tempo behind varied effects is a finding');
 // A varied headline tempo does not hide a lockstep eyebrow or support line.
 assert.ok(reviewProject(make(i=>({typeMotion:varied(effects[i],i)}),i=>({typeMotion:fixed(effects[(i+1)%6])}))).some(i=>i.title==='Same eyebrow motion tempo every scene'),'one eyebrow type tempo behind varied headlines is a finding');
 assert.ok(reviewProject(make(i=>({typeMotion:varied(effects[i],i)}),i=>({typeMotion:varied(effects[(i+2)%6],i)}),i=>({typeMotion:fixed(effects[(i+3)%6])}))).some(i=>i.title==='Same support-text motion tempo every scene'),'one support type tempo behind varied headline and eyebrow is a finding');
 // The same effect on the same clock is already said once, not twice.
 const lockstep=reviewProject(make(()=>({typeMotion:fixed('rise')})));
 assert.ok(lockstep.some(i=>i.title==='Same typography motion every scene')&&!lockstep.some(i=>tempoTitles.includes(i.title)),'same effect and tempo is one finding, not a duplicate');
 // Type tempo that follows the line is the design.
 assert.ok(!reviewProject(make(i=>({typeMotion:varied(effects[i],i)}))).some(i=>tempoTitles.includes(i.title)),'varied typography tempo is not a finding');
 // A quiet fade reveal has no tempo to judge.
 assert.ok(!reviewProject(make(()=>({typeMotion:fixed('fade')}))).some(i=>tempoTitles.includes(i.title)),'quiet typography fade tempo is not a finding');
 // Grief lines may hold one quiet type tempo.
 assert.ok(!reviewProject(make(i=>({typeMotion:fixed(effects[i])}),undefined,undefined,captions.map(c=>c+' in grief'))).some(i=>tempoTitles.includes(i.title)),'grief typography tempo is not a finding');
 // Her own hand-set or added type motion is her choice.
 assert.ok(!reviewProject(make(i=>({typeMotion:fixed(effects[i]),manualFields:['typeMotion']}))).some(i=>tempoTitles.includes(i.title)),'her hand-set type tempo is her choice');
 assert.ok(!reviewProject(make(i=>({typeMotion:fixed(effects[i]),manualAdded:true}))).some(i=>tempoTitles.includes(i.title)),'her own added headline tempo is her choice');
});
test('owner verdict: review sees same typography arrival timing every scene, not varied, similar-line, grief or hand-timed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const heads=['Wide River','Ships Home','Stalls Open','Rice North','Jute Gathered','Boats Wait'];
 const eyes=['RIVER ROAD','FIRST LIGHT','MORNING HAAT','GRAIN LINE','WET FIELDS','HARBOUR SOUND'];
 const subs=['Crossing before the light','Guiding ships through fog','Stalls under morning shade','Grain moving north','Rice gathered from wet fields','Sound over the harbour'];
 const captions=['Boat crossed river','The lighthouse guided the small ships safely through the thick morning fog','Market opened early','The train carried grain and rice toward the distant northern city markets','Farmers gathered rice','The bell rang over the quiet harbour before the fishing boats returned home'];
 const similar=captions.map((_,i)=>'The '+names[i].toLowerCase()+' crossed the wide river today');
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const effects=['rise','slide','scale','wipe','focus','orbit'] as const;
 const typeMotion=(effect:typeof effects[number],i:number)=>({effect,split:'word' as const,duration:.5+i*.09,stagger:.04+i*.012,distance:24+i*7,reverse:false,accent:'#FF784B',startValue:0});
 const make=(head:(i:number)=>Partial<CanvasElement>,eye:(i:number)=>Partial<CanvasElement>=i=>({delay:.15+i*.13}),sub:(i:number)=>Partial<CanvasElement>=i=>({delay:1.1+i*.17}),caps=captions,durations=[2.5,6,3,6.5,3.5,7]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:durations[i],caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:42+i*2,width:30+i*2,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],x:8+i*7,y:14+i*2,width:44+i*5,height:12+i,fontSize:46+i*6,animation:'fade',typeMotion:typeMotion(effects[i],i),zIndex:20,...head(i)}),
  layer({id:'e'+i,type:'body',label:'Eyebrow',text:eyes[i],x:6+i*8,y:5+i,width:30+i*6,height:5+i,fontSize:18+i*3,animation:'fade',typeMotion:typeMotion(effects[(i+2)%6],i),zIndex:21,...eye(i)}),
  layer({id:'u'+i,type:'body',label:'Type Motion / subline',text:subs[i],x:6+i*8,y:29+i,width:36+i*6,height:6+i,fontSize:20+i*3,animation:'fade',typeMotion:typeMotion(effects[(i+4)%6],i),zIndex:21,...sub(i)}),
 ]}))});
 const arrivalTitles=['Same typography arrival timing every scene','Same eyebrow arrival timing every scene','Same support-text arrival timing every scene'];
 // Varied words, placement, type effect and tempo, objects and
 // backgrounds, fragment and long lines — but every headline lands
 // at the identical instant, not on the word that calls it.
 assert.ok(reviewProject(make(()=>({delay:.85}))).some(i=>i.title==='Same typography arrival timing every scene'),'one headline arrival clock across varied lines is a finding');
 // A word-timed headline does not hide a lockstep eyebrow or support line.
 assert.ok(reviewProject(make(i=>({delay:.35+i*.22}),()=>({delay:.3}))).some(i=>i.title==='Same eyebrow arrival timing every scene'),'one eyebrow arrival clock behind varied headlines is a finding');
 assert.ok(reviewProject(make(i=>({delay:.35+i*.22}),i=>({delay:.15+i*.13}),()=>({delay:1.25}))).some(i=>i.title==='Same support-text arrival timing every scene'),'one support arrival clock behind varied headline and eyebrow is a finding');
 // Typography arriving on its spoken word is the design.
 assert.ok(!reviewProject(make(i=>({delay:.35+i*.22}))).some(i=>arrivalTitles.includes(i.title)),'varied typography arrival timing is not a finding');
 // Similar-length lines in similar-duration scenes may establish
 // type at a similar moment.
 assert.ok(!reviewProject(make(()=>({delay:.85}),undefined,undefined,similar,[5,5,5,5,5,5])).some(i=>arrivalTitles.includes(i.title)),'similar lines at a similar duration are not a template clock');
 // Grief lines may hold one quiet arrival.
 assert.ok(!reviewProject(make(()=>({delay:.85}),undefined,undefined,captions.map(c=>c+' in grief'))).some(i=>arrivalTitles.includes(i.title)),'grief typography arrival timing is not a finding');
 // A reality marker eyebrow is needed type in a steady place.
 assert.ok(!reviewProject(make(i=>({delay:.35+i*.22}),i=>({delay:.3,text:['IF','EXAMPLE','AS IF','IMAGINED','PLANNED','NEVER'][i]}))).some(i=>arrivalTitles.includes(i.title)),'reality marker eyebrow timing is not a finding');
 // Her own hand-timed or added typography is her choice.
 assert.ok(!reviewProject(make(()=>({delay:.85,manualFields:['delay']}))).some(i=>arrivalTitles.includes(i.title)),'her hand-timed typography is her choice');
 assert.ok(!reviewProject(make(()=>({delay:.85,manualAdded:true}))).some(i=>arrivalTitles.includes(i.title)),'her own added headline timing is her choice');
});
test('owner verdict: review sees same transition tempo every earned cut, not varied, hand-set or already-said transitions',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell','Ferry','School','Harbour','Orchard'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour','The ferry waited by jetty','The school bell rang early','The harbour lights came on','The orchard filled with mangoes'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in','zoom-in','slide-down','rotate-in','pop'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob','float','sway','pulse','shimmer'] as const;
 const kinds=['slide','dip-black','wipe','zoom','slide-up'] as const;
 const make=(transition:(i:number)=>Partial<VideoProject['scenes'][number]>):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:3+(i%5),caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51','#274156','#4A3520','#203A3A','#3A2A4A'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],transitionDuration:0,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:8+(i%5)*7,y:38+(i%4)*4,width:28+(i%4)*4,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.25+(i%5)*.19,animDuration:.48+(i%5)*.13,loopSpeed:.68+(i%5)*.11,exitDuration:.3+(i%5)*.07,zIndex:10}),
 ],...transition(i)}))});
 const earned=(duration:(j:number)=>number,extra:Partial<VideoProject['scenes'][number]>={})=>(i:number)=>i%2===1?{transition:kinds[(i-1)/2],transitionDuration:duration((i-1)/2),...extra}:{};
 const tempoTitle='Same transition tempo every scene';
 // Sparse earned transitions, five different kinds, varied scenes —
 // but every bridge runs on the identical clock.
 assert.ok(reviewProject(make(earned(()=>.55))).some(i=>i.title===tempoTitle),'one transition duration behind varied kinds is a finding');
 // Transition tempo that follows the moment is the design.
 assert.ok(!reviewProject(make(earned(j=>.35+j*.15))).some(i=>i.title===tempoTitle),'varied transition tempo is not a finding');
 // Her own hand-set transition duration is her choice.
 assert.ok(!reviewProject(make(earned(()=>.55,{manualFields:['transitionDuration']}))).some(i=>i.title===tempoTitle),'her hand-set transition tempo is her choice');
 assert.ok(!reviewProject(make(earned(()=>.55,{transitionSource:'manual'}))).some(i=>i.title===tempoTitle),'her manual transition tempo is her choice');
 // One repeated kind is already said once, not as a tempo duplicate.
 const repeated=reviewProject(make(i=>i%2===1?{transition:'slide' as const,transitionDuration:.55}:{}));
 assert.ok(repeated.some(i=>i.title==='Same transition every scene')&&!repeated.some(i=>i.title===tempoTitle),'same transition kind and tempo is one finding, not a duplicate');
 // A transition on every cut is already said once, not as tempo too.
 const every=reviewProject(make(i=>({transition:kinds[i%5],transitionDuration:.55})));
 assert.ok(every.some(i=>i.title==='Transition on every cut')&&!every.some(i=>i.title===tempoTitle),'transition on every cut is one finding, not a duplicate');
});
test('owner verdict: review sees a scene starting or ending empty, not early type, a holding layer or her hand timing',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:30,y:35,width:30,height:30,animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const scene=(elements:CanvasElement[],o:Record<string,unknown>={})=>({...project(elements),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],duration:5,caption:'The boat crossed the wide river at dawn',backgroundColor:'#1E5B4A',elements,...o}]});
 const backdrop=obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'none',fullBleed:true,zIndex:1});
 const boat=(o:Partial<CanvasElement>={})=>obj({id:'boat',label:'Director subject visual: Boat',...o});
 const head=(o:Partial<CanvasElement>={})=>layer({id:'head',label:'Headline',text:'Wide River',x:20,y:12,width:40,height:12,zIndex:10,...o});
 // Nothing carries the line for the first 1.6s: bare backdrop while
 // she is already speaking, however good the object is when it lands.
 assert.ok(reviewProject(scene([backdrop,boat({delay:1.6})])).some(i=>i.title==='Scene starts empty'),'late first content leaves the opening bare');
 // Everything leaves by 3.2s of a 5s scene: a bare tail before the cut.
 assert.ok(reviewProject(scene([backdrop,boat({delay:.3,clipWindow:{start:.3,end:3.2}})])).some(i=>i.title==='Scene ends empty'),'content gone long before the cut leaves a bare tail');
 // Subject establishing early and holding to the cut is the design.
 const held=reviewProject(scene([backdrop,boat({delay:.4})]));
 assert.ok(!held.some(i=>i.title==='Scene starts empty'||i.title==='Scene ends empty'),'early subject holding to the cut is not empty');
 // Earned typography early carries the opening while the object
 // arrives on its spoken word later.
 assert.ok(!reviewProject(scene([backdrop,head({delay:.2}),boat({delay:1.8})])).some(i=>i.title==='Scene starts empty'),'early typography carries the opening');
 // One layer leaving early is word-level life while another holds.
 assert.ok(!reviewProject(scene([backdrop,boat({delay:.3,clipWindow:{start:.3,end:3.2}}),head({delay:.2})])).some(i=>i.title==='Scene ends empty'),'a holding layer carries the ending');
 // Her own hand timing and hand-added scene are her choice.
 assert.ok(!reviewProject(scene([backdrop,boat({delay:1.6,manualFields:['delay']})])).some(i=>i.title==='Scene starts empty'),'her hand-timed arrival is her choice');
 assert.ok(!reviewProject(scene([backdrop,boat({delay:.3,clipWindow:{start:.3,end:3.2},manualFields:['clipWindow']})])).some(i=>i.title==='Scene ends empty'),'her hand-timed leave is her choice');
 assert.ok(!reviewProject(scene([backdrop,boat({delay:1.6})],{manualAdded:true})).some(i=>i.title==='Scene starts empty'),'her own added scene is her choice');
});
test('owner verdict: review sees content sitting low every scene, not varied height, upper type, setting or hand placement',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(topY:(i:number)=>number,extra:(i:number)=>CanvasElement[]=()=>[],hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:4+(i%3),caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:6+(i%3)*9,y:topY(i),width:24+(i%3)*5,height:20,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.17,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['y']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:58+(i%2)*12,y:topY(i)+3,width:18+(i%2)*6,height:18,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.6+i*.23,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:10,...(hand?{manualFields:['y']}:{})}),
  ...extra(i),
 ]}))});
 const lowTitle='Content sits low every scene';
 // Varied objects, motion and backgrounds — but every scene's
 // content sits in the lower half, top half bare.
 assert.ok(reviewProject(make(i=>52+(i%3)*3)).some(i=>i.title===lowTitle),'content in the lower half every scene is a finding');
 // Composition that uses the frame at varied heights is the design.
 assert.ok(!reviewProject(make(i=>[18,52,26,58,22,50][i])).some(i=>i.title===lowTitle),'varied composition height is not a finding');
 // A few low horizon scenes among composed ones are not a strip.
 assert.ok(!reviewProject(make(i=>[54,20,56,24,58,28][i])).some(i=>i.title===lowTitle),'some low scenes are not every scene');
 // Earned typography in the upper frame carries the top while the
 // objects sit low.
 assert.ok(!reviewProject(make(i=>52+(i%3)*3,i=>[layer({id:'h'+i,label:'Headline',text:names[i],x:10+i*6,y:10+(i%3)*4,width:30+i*3,height:12,fontSize:36+i*4,delay:.15+i*.21,zIndex:20})])).some(i=>i.title===lowTitle),'upper typography carries the top of the frame');
 // A setting plane occupying the top is the upper frame, not bare.
 assert.ok(!reviewProject(make(i=>52+(i%3)*3,i=>[layer({id:'set'+i,type:'image',label:'Director setting: mountains'+i,x:5,y:8,width:80,height:30,animation:'fade',zIndex:5})])).some(i=>i.title===lowTitle),'an upper setting plane carries the top of the frame');
 // Her own hand-placed content is her choice.
 assert.ok(!reviewProject(make(i=>52+(i%3)*3,()=>[],true)).some(i=>i.title===lowTitle),'her hand-placed content is her choice');
});
test('owner verdict: review sees content crowded to one side every scene, not balanced, alternating, side type, setting or hand placement',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(side:(i:number)=>'left'|'right'|'balanced',extra:(i:number)=>CanvasElement[]=()=>[],hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const s=side(i);const mainX=s==='right'?64+(i%2)*4:5+(i%3)*3;const compX=s==='balanced'?64+(i%2)*5:s==='right'?55+(i%2)*3:28+(i%2)*4;
  return {...project([]).scenes[0],id:'s'+i,duration:4+(i%3),caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mainX,y:16+(i%3)*13,width:20+(i%3)*3,height:20,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.17,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:compX,y:22+(i%2)*18,width:14+(i%2)*3,height:18,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.6+i*.23,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  ...extra(i),
 ]};})});
 const sideTitle='Content crowded to one side every scene';
 assert.ok(reviewProject(make(()=>'left')).some(i=>i.title===sideTitle),'all content in the left half every scene is a finding');
 assert.ok(reviewProject(make(()=>'right')).some(i=>i.title===sideTitle),'all content in the right half every scene is a finding');
 assert.ok(!reviewProject(make(()=>'balanced')).some(i=>i.title===sideTitle),'content using both sides is the design');
 assert.ok(!reviewProject(make(i=>i%2?'right':'left')).some(i=>i.title===sideTitle),'alternating side by line is composition, not crowding');
 assert.ok(!reviewProject(make(i=>[ 'left','balanced','left','balanced','left','balanced'][i] as 'left'|'balanced')).some(i=>i.title===sideTitle),'some one-sided scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'left',i=>[layer({id:'h'+i,label:'Headline',text:names[i],x:58+i*2,y:10+(i%3)*4,width:30,height:12,fontSize:36+i*4,delay:.15+i*.21,zIndex:20})])).some(i=>i.title===sideTitle),'earned typography on the other side carries that half');
 assert.ok(!reviewProject(make(()=>'left',i=>[layer({id:'set'+i,type:'image',label:'Director setting: mountains'+i,x:55,y:14,width:40,height:34,animation:'fade',zIndex:5})])).some(i=>i.title===sideTitle),'a setting plane on the other side carries that half');
 assert.ok(!reviewProject(make(()=>'left',()=>[],true)).some(i=>i.title===sideTitle),'her hand-placed content is her choice');
});
test('owner verdict: review sees content in a centre strip every scene, not wide, side type, setting or hand placement',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'strip'|'wide',extra:(i:number)=>CanvasElement[]=()=>[],hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const strip=mode(i)==='strip';const mainX=strip?34+(i%3)*2:6+(i%3)*3;const compX=strip?52+(i%2)*3:64+(i%2)*5;
  return {...project([]).scenes[0],id:'s'+i,duration:4+(i%3),caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mainX,y:16+(i%3)*13,width:16+(i%3)*2,height:20,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.17,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:compX,y:22+(i%2)*18,width:12+(i%2)*3,height:18,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.6+i*.23,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  ...extra(i),
 ]};})});
 const stripTitle='Content in a centre strip every scene';
 assert.ok(reviewProject(make(()=>'strip')).some(i=>i.title===stripTitle),'all content in a narrow centre column every scene is a finding');
 assert.ok(!reviewProject(make(()=>'wide')).some(i=>i.title===stripTitle),'content using the width of the frame is the design');
 assert.ok(!reviewProject(make(i=>i%2?'wide':'strip')).some(i=>i.title===stripTitle),'some centre-strip scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'strip',i=>[layer({id:'h'+i,label:'Headline',text:names[i],x:8+i*2,y:8+(i%3)*3,width:34,height:12,fontSize:36+i*4,delay:.15+i*.21,zIndex:20})])).some(i=>i.title===stripTitle),'earned typography reaching a side carries that side');
 assert.ok(!reviewProject(make(()=>'strip',i=>[layer({id:'set'+i,type:'image',label:'Director setting: mountains'+i,x:55,y:14,width:40,height:34,animation:'fade',zIndex:5})])).some(i=>i.title===stripTitle),'a setting plane reaching a side carries that side');
 assert.ok(!reviewProject(make(()=>'strip',()=>[],true)).some(i=>i.title===stripTitle),'her hand-placed content is her choice');
});
test('owner verdict: review sees content too small every scene, not proper scale, large type, setting or hand placement',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const spots=[[8,10],[62,12],[10,52],[64,50],[36,28],[18,58]] as const;
 const make=(mode:(i:number)=>'small'|'large',extra:(i:number)=>CanvasElement[]=()=>[],hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const large=mode(i)==='large';const mainX=large?8+(i%3)*4:spots[i][0];const mainY=large?14+(i%3)*5:spots[i][1];
  return {...project([]).scenes[0],id:'s'+i,duration:4+(i%3),caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mainX,y:mainY,width:large?42+(i%3)*4:16+(i%3)*2,height:large?38:14,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.17,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['width']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:large?62+(i%2)*6:spots[i][0]+18,y:large?20+(i%2)*16:spots[i][1]+4,width:large?24:12,height:large?26:12,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.6+i*.23,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:10,...(hand?{manualFields:['width']}:{})}),
  ...extra(i),
 ]};})});
 const smallTitle='Content too small every scene';
 assert.ok(reviewProject(make(()=>'small')).some(i=>i.title===smallTitle),'a small cluster moved around the frame every scene is a finding');
 assert.ok(!reviewProject(make(()=>'large')).some(i=>i.title===smallTitle),'content at proper scale is the design');
 assert.ok(!reviewProject(make(i=>i%2?'large':'small')).some(i=>i.title===smallTitle),'some small scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'small',i=>[layer({id:'h'+i,label:'Headline',text:names[i],x:8+i*2,y:6+(i%3)*3,width:64,height:14,fontSize:44+i*4,delay:.15+i*.21,zIndex:20})])).some(i=>i.title===smallTitle),'earned typography at scale carries the frame');
 assert.ok(!reviewProject(make(()=>'small',i=>[layer({id:'set'+i,type:'image',label:'Director setting: mountains'+i,x:5,y:12,width:85,height:48,animation:'fade',zIndex:5})])).some(i=>i.title===smallTitle),'a large setting plane carries the frame');
 assert.ok(!reviewProject(make(()=>'small',()=>[],true)).some(i=>i.title===smallTitle),'her hand-sized content is her choice');
});
test('owner verdict: review sees content sitting high every scene, not varied height, lower type, setting or hand placement',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'high'|'varied',extra:(i:number)=>CanvasElement[]=()=>[],hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const high=mode(i)==='high';const mainY=high?6+(i%3)*4:14+(i%3)*16;const compY=high?10+(i%2)*8:30+(i%2)*18;
  return {...project([]).scenes[0],id:'s'+i,duration:4+(i%3),caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:6+(i%3)*5,y:mainY,width:32+(i%3)*4,height:24,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.17,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['y']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:58+(i%2)*7,y:compY,width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.6+i*.23,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:10,...(hand?{manualFields:['y']}:{})}),
  ...extra(i),
 ]};})});
 const highTitle='Content sits high every scene';
 assert.ok(reviewProject(make(()=>'high')).some(i=>i.title===highTitle),'all content in the upper half every scene is a finding');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===highTitle),'composition using the height of the frame is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'high')).some(i=>i.title===highTitle),'some high scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'high',i=>[layer({id:'h'+i,label:'Headline',text:names[i],x:10+i*3,y:60+(i%3)*3,width:36,height:12,fontSize:36+i*4,delay:.15+i*.21,zIndex:20})])).some(i=>i.title===highTitle),'earned typography in the lower frame carries it');
 assert.ok(!reviewProject(make(()=>'high',i=>[layer({id:'set'+i,type:'image',label:'Director setting: riverbank'+i,x:5,y:56,width:85,height:34,animation:'fade',zIndex:5})])).some(i=>i.title===highTitle),'a setting plane occupying the lower frame carries it');
 assert.ok(!reviewProject(make(()=>'high',()=>[],true)).some(i=>i.title===highTitle),'her hand-placed content is her choice');
});
test('owner verdict: review sees objects overlapping every scene, not separated, slight, setting, disjoint or hand-placed objects',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'overlap'|'clear'|'slight'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const mainX=6+(i%4)*4;const mainY=14+(i%3)*6;const kind=mode(i);
  const compX=kind==='clear'?62+(i%2)*6:mainX+(kind==='slight'?30:16);
  const compY=kind==='clear'?18+(i%2)*14:mainY+(kind==='slight'?20:10);
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mainX,y:mainY,width:36,height:30,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.17,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:kind==='setting'?'Director setting: riverbank'+i:'Director relation visual: Shore'+i,x:compX,y:compY,width:30,height:26,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:kind==='disjoint'?2.2:.6+i*.23,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const overlapTitle='Objects overlap every scene';
 assert.ok(reviewProject(make(()=>'overlap')).some(i=>i.title===overlapTitle),'main and companion half-covering each other every scene is a finding');
 assert.ok(!reviewProject(make(()=>'clear')).some(i=>i.title===overlapTitle),'composed objects each in their own place is the design');
 assert.ok(!reviewProject(make(i=>i%2?'clear':'overlap')).some(i=>i.title===overlapTitle),'some overlapping scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'slight')).some(i=>i.title===overlapTitle),'a slight depth overlap is layering, not crowding');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===overlapTitle),'an object resting on its setting plane is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===overlapTitle),'objects that never share the screen do not overlap');
 assert.ok(!reviewProject(make(()=>'overlap',true)).some(i=>i.title===overlapTitle),'her hand-placed objects are her choice');
});
test('owner verdict: review sees main object touching the frame edge every scene, not margin, accent, setting or hand placement',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[0,16],[40,12],[18,0],[12,58],[0,30],[46,20]];
 const sizes=[[58,42],[60,40],[62,44],[56,42],[60,38],[54,56]];
 const make=(mode:(i:number)=>'edge'|'margin'|'accent'|'setting',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[w,h]=sizes[i];
  const edgeX=pos[i][0],edgeY=pos[i][1];
  const mainX=kind==='edge'?edgeX:edgeX===0?6:edgeX+w>=100?94-w:edgeX;
  const mainY=kind==='edge'?edgeY:edgeY===0?6:edgeY+h>=100?88-h:edgeY;
  const comp=kind==='accent'?{x:0,y:8,width:12,height:12,label:'Director relation visual: Shore'+i}
   :kind==='setting'?{x:0,y:70,width:100,height:30,label:'Director setting: riverbank'+i}
   :{x:mainX<20?74:6,y:mainY<30?64:8,width:18,height:16,label:'Director relation visual: Shore'+i};
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mainX,y:mainY,width:w,height:h,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.17,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',...comp,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.6+i*.23,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
 ]};})});
 const edgeTitle='Main object touches the frame edge every scene';
 assert.ok(reviewProject(make(()=>'edge')).some(i=>i.title===edgeTitle),'main object pressed to a frame edge every scene is a finding');
 assert.ok(!reviewProject(make(()=>'margin')).some(i=>i.title===edgeTitle),'main object inside the frame with margin is the design');
 assert.ok(!reviewProject(make(i=>i%2?'margin':'edge')).some(i=>i.title===edgeTitle),'some edge-touching scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===edgeTitle),'a small accent at the edge beside a composed main object is layering');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===edgeTitle),'a setting plane reaching the edge is the ground, not the object');
 assert.ok(!reviewProject(make(()=>'edge',true)).some(i=>i.title===edgeTitle),'her hand-placed main object is her choice');
});
test('owner verdict: review sees companion in the same slot relative to the main object every scene, not varied, accent, setting, disjoint or hand-placed companions',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[6,8],[44,8],[40,34],[8,34],[30,8],[30,36]];
 const varied=[[36,30],[14,32],[10,12],[38,12],[34,38],[34,8]];
 const make=(mode:(i:number)=>'same'|'varied'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);
  const compX=kind==='varied'?varied[i][0]:pos[i][0]+30;
  const compY=kind==='varied'?varied[i][1]:pos[i][1]+22;
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:pos[i][0],y:pos[i][1],width:34,height:28,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:kind==='setting'?'Director setting: riverbank'+i:'Director relation visual: Shore'+i,x:compX,y:compY,width:kind==='accent'?12:26,height:kind==='accent'?12:22,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:kind==='disjoint'?2.2:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const slotTitle='Same companion placement every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===slotTitle),'companion always at the lower right of the main object is a finding, wherever the pair sits');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===slotTitle),'companion placed as each line relates it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===slotTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===slotTitle),'a small accent beside the main object is layering, not a companion slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===slotTitle),'an object resting by its setting plane is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===slotTitle),'objects that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===slotTitle),'her hand-placed objects are her choice');
});
test('owner verdict: review sees content in a thin band every scene, not tall, type, setting, lone wide or hand-placed content',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'band'|'tall'|'type'|'setting'|'single',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const mainLeft=i%2===0;const tall=kind==='tall';
  const elements=[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:kind==='single'?10+i:mainLeft?8+i:56-i,y:tall?14+i*2:38+(i%3)*2,width:kind==='single'?76-i*2:34,height:tall?44:24,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  ...(kind==='single'?[]:[layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:mainLeft?58-i:10+i,y:tall?30-i*2:40+((i+1)%3)*2,width:28,height:tall?36:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['x']}:{})})]),
  ...(kind==='type'?[layer({id:'h'+i,label:'Headline',text:n+' at dawn',x:12+i*3,y:10,width:34,height:10,fontSize:30+i*2,zIndex:12})]:[]),
  ...(kind==='setting'?[layer({id:'g'+i,type:'image',label:'Director setting: riverbank'+i,x:0,y:72,width:100,height:28,animation:'fade',loopAnimation:'none',zIndex:5})]:[]),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements};
 })});
 const bandTitle='Content in a thin band every scene';
 assert.ok(reviewProject(make(()=>'band')).some(i=>i.title===bandTitle),'composed layers flattened into a middle strip every scene is a finding');
 assert.ok(!reviewProject(make(()=>'tall')).some(i=>i.title===bandTitle),'a composition using the frame height is the design');
 assert.ok(!reviewProject(make(i=>i%2?'tall':'band')).some(i=>i.title===bandTitle),'some band scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'type')).some(i=>i.title===bandTitle),'earned typography above the band carries the height');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===bandTitle),'a setting plane occupying the bottom carries the height');
 assert.ok(!reviewProject(make(()=>'single')).some(i=>i.title===bandTitle),'a lone wide subject is its own shape, not a flattened composition');
 assert.ok(!reviewProject(make(()=>'band',true)).some(i=>i.title===bandTitle),'her hand-placed content is her choice');
});
test('owner verdict: review sees content in a thin column every scene, not wide, type, setting, lone tall or hand-placed content',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'column'|'wide'|'type'|'setting'|'single',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const left=i%2===0;const colX=left?8+i:64-i;
  const elements=[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:kind==='wide'?8+i:kind==='single'?colX+2:colX,y:8+(i%3)*2,width:kind==='wide'?34:26,height:kind==='single'?76-i*2:34,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  ...(kind==='single'?[]:[layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:kind==='wide'?58-i:colX+2,y:48-((i+1)%3)*2,width:kind==='wide'?28:24,height:30,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['x']}:{})})]),
  ...(kind==='type'?[layer({id:'h'+i,label:'Headline',text:n+' at dawn',x:left?56:10,y:12,width:34,height:10,fontSize:30+i*2,zIndex:12})]:[]),
  ...(kind==='setting'?[layer({id:'g'+i,type:'image',label:'Director setting: harbour wall'+i,x:left?60:0,y:0,width:40,height:100,animation:'fade',loopAnimation:'none',zIndex:5})]:[]),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements};
 })});
 const columnTitle='Content in a thin column every scene';
 assert.ok(reviewProject(make(()=>'column')).some(i=>i.title===columnTitle),'composed layers squeezed into a tall narrow column every scene is a finding, wherever the column sits');
 assert.ok(!reviewProject(make(()=>'wide')).some(i=>i.title===columnTitle),'a composition using the frame width is the design');
 assert.ok(!reviewProject(make(i=>i%2?'wide':'column')).some(i=>i.title===columnTitle),'some column scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'type')).some(i=>i.title===columnTitle),'earned typography beside the column carries the width');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===columnTitle),'a setting plane occupying the other side carries the width');
 assert.ok(!reviewProject(make(()=>'single')).some(i=>i.title===columnTitle),'a lone tall subject is its own shape, not a squeezed composition');
 assert.ok(!reviewProject(make(()=>'column',true)).some(i=>i.title===columnTitle),'her hand-placed content is her choice');
});
test('owner verdict: review sees extra object in the same slot relative to the main object every scene, not varied, accent, setting, disjoint or hand-placed extras',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[34,30],[38,36],[42,28],[36,42],[40,32],[34,38]];
 const variedExtra=[[70,8],[8,8],[72,64],[8,64],[70,10],[10,66]];
 const make=(mode:(i:number)=>'same'|'varied'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];
  const compPos=i%3===0?[mx-28,my+8]:i%3===1?[mx-4,my+30]:[mx+32,my+14];
  const extraPos=kind==='varied'?variedExtra[i]:[mx+32,my-16];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:compPos[0],y:compPos[1],width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
  layer({id:'e'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+extras[i],x:extraPos[0],y:extraPos[1],width:kind==='accent'?10:18,height:kind==='accent'?10:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:kind==='disjoint'?2.2:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const slotTitle='Same extra-object placement every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===slotTitle),'extra object always at the upper right of the main object is a finding, wherever the cast sits and however the companion moves');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===slotTitle),'extra object placed as each line relates it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===slotTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===slotTitle),'a small accent beside the main object is layering, not an extra-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===slotTitle),'a setting plane by the main object is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===slotTitle),'objects that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===slotTitle),'her hand-placed objects are her choice');
});
test('owner verdict: review sees headline in the same slot relative to the main object every scene, not varied, label, disjoint or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[38,36],[42,40],[36,42],[44,34],[40,38],[34,40]];
 const variedHead=[[-24,-20],[28,-18],[-26,30],[28,28],[0,-24],[-28,4]];
 const make=(mode:(i:number)=>'same'|'varied'|'label'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];
  const headPos=kind==='varied'?[mx+variedHead[i][0],my+variedHead[i][1]]:[mx-24,my-20];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:`Why did the ${n.toLowerCase()} matter in ${1900+i*7}?`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:i%2?mx+34:mx-30,y:my+16,width:22,height:18,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
  layer({id:'h'+i,label:'Headline',text:n+'?',x:headPos[0],y:headPos[1],width:kind==='label'?12:30,height:kind==='label'?6:10,fontSize:30+i*2,animation:entrances[(i+1)%6],delay:kind==='disjoint'?2.2:.3+i*.08,animDuration:.4+i*.05,zIndex:12,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const slotTitle='Same typography placement every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===slotTitle),'headline always at the upper left of the main object is a finding, wherever the pair sits and even where the question earns the type');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===slotTitle),'headline placed as each line and composition need it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===slotTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'label')).some(i=>i.title===slotTitle),'a small label beside the main object is layering, not a headline slot');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===slotTitle),'type and object that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===slotTitle),'her hand-placed type and object are her choice');
});
test('owner verdict: review sees content cornered every scene, not spread, type, setting, lone or hand-placed content',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 // Cluster bounding box ~48x46 in a rotating corner: never low,
 // high, one-sided or centred twice, and wider/taller than the
 // small-cluster, band and column checks can see.
 const corners=[[6,6],[46,6],[46,48],[6,48],[8,8],[44,46]];
 const make=(mode:(i:number)=>'corner'|'spread'|'type'|'setting'|'single',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[cx,cy]=corners[i];const spread=kind==='spread';
  const elements=[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:spread?8+i:cx,y:spread?10+i*2:cy,width:30,height:28,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  ...(kind==='single'?[]:[layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:spread?60-i:cx+24,y:spread?44-i*2:cy+24,width:24,height:22,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['x']}:{})})]),
  ...(kind==='type'?[layer({id:'h'+i,label:'Headline',text:n+' at dawn',x:cx<25?58:8,y:cy<25?66:10,width:34,height:10,fontSize:30+i*2,zIndex:12})]:[]),
  ...(kind==='setting'?[layer({id:'g'+i,type:'image',label:'Director setting: riverbank'+i,x:0,y:cy<25?58:0,width:100,height:42,animation:'fade',loopAnimation:'none',zIndex:5})]:[]),
  ];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements};
 })});
 const cornerTitle='Content cornered every scene';
 assert.ok(reviewProject(make(()=>'corner')).some(i=>i.title===cornerTitle),'composed layers gathered into one corner quadrant every scene is a finding, wherever the corner sits');
 assert.ok(!reviewProject(make(()=>'spread')).some(i=>i.title===cornerTitle),'a composition using the frame is the design');
 assert.ok(!reviewProject(make(i=>i%2?'spread':'corner')).some(i=>i.title===cornerTitle),'some cornered scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'type')).some(i=>i.title===cornerTitle),'earned typography across the frame carries the rest');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===cornerTitle),'a setting plane occupying the rest of the frame carries it');
 assert.ok(!reviewProject(make(()=>'single')).some(i=>i.title===cornerTitle),'a lone subject in a corner is its own placement, not a cornered composition');
 assert.ok(!reviewProject(make(()=>'corner',true)).some(i=>i.title===cornerTitle),'her hand-placed content is her choice');
});
test('owner verdict: review sees main object at same scale every scene, not varied scale, same subject, setting or hand-sized content',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[8,10],[58,14],[14,48],[62,46],[34,8],[40,52]];
 const sizes=[[22,18],[38,34],[26,40],[44,22],[24,24],[38,36]];
 const make=(mode:(i:number)=>'same'|'varied'|'subject'|'setting',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];const[w,h]=kind==='varied'?sizes[i]:[32,28];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director subject visual: '+(kind==='subject'?'Boat':n),x:mx,y:my,width:w,height:h,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['width']}:{})}),
  layer({id:'c'+i,type:'image',label:kind==='setting'?'Director setting: shore'+i:'Director relation visual: Shore'+i,x:(mx+38)%68,y:(my+34)%58,width:18+i,height:14+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
 ]};})});
 const scaleTitle='Same main-object scale every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===scaleTitle),'different main objects at identical size every scene is a finding, wherever they sit');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===scaleTitle),'scale following each subject and line is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===scaleTitle),'some same-scale scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'subject')).some(i=>i.title===scaleTitle),'the same recurring subject keeping its scale is consistency');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===scaleTitle),'a setting plane is the ground, not the main object scale');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===scaleTitle),'her hand-sized object is her choice');
});
test('owner verdict: review sees companion at same scale every scene, not varied scale, same companion, setting or hand-sized content',()=>{
 const mains=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Ships','Stalls','Grain','Rice','Harbour'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market stalls opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[6,8],[54,12],[10,44],[52,42],[30,6],[36,48]];
 const mainSizes=[[36,30],[42,26],[30,34],[46,24],[32,32],[38,28]];
 const compPos=[[58,52],[8,52],[58,8],[6,10],[62,48],[8,14]];
 const compSizes=[[16,12],[24,18],[18,20],[26,14],[15,15],[22,19]];
 const make=(mode:(i:number)=>'same'|'varied'|'subject'|'setting',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:mains.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[mw,mh]=mainSizes[i];const[cx,cy]=compPos[i];const[cw,ch]=kind==='varied'?compSizes[i]:[20,16];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:mw,height:mh,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10}),
  layer({id:'c'+i,type:'image',label:kind==='setting'?'Director setting: shore'+i:'Director relation visual: '+(kind==='subject'?'River':companions[i]),x:cx,y:cy,width:cw,height:ch,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['width']}:{})}),
 ]};})});
 const scaleTitle='Same companion scale every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===scaleTitle),'different companion objects at identical size every scene is a finding, wherever they sit');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===scaleTitle),'companion scale following each object and line is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===scaleTitle),'some same-scale companion scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'subject')).some(i=>i.title===scaleTitle),'the same recurring companion keeping its scale is consistency');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===scaleTitle),'a setting plane is the ground, not the companion scale');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===scaleTitle),'her hand-sized companion is her choice');
});
test('owner verdict: review sees extra object at same scale every scene, not varied scale, same extra, setting, accent or hand-sized content',()=>{
 const mains=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Ships','Stalls','Grain','Rice','Harbour'];
 const extras=['Basket','Lantern','Crates','Sacks','Tools','Rope'];
 const captions=['The boat crossed the wide river with a basket','The lighthouse guided ships home by lantern light','The market stalls opened beside stacked crates','The train carried grain north in sacks','The farmers gathered wet rice with tools','The bell rang over harbour ropes'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[5,7],[52,9],[8,42],[50,40],[28,5],[34,46]];
 const mainSizes=[[40,32],[44,28],[34,36],[46,26],[36,34],[42,30]];
 const compPos=[[56,50],[7,52],[58,7],[5,9],[62,46],[7,13]];
 const compSizes=[[26,18],[24,20],[28,16],[25,19],[27,17],[23,21]];
 const extraPos=[[48,14],[34,58],[14,12],[66,58],[10,58],[70,12]];
 const extraSizes=[[15,14],[20,13],[16,17],[21,12],[14,16],[19,15]];
 const make=(mode:(i:number)=>'same'|'varied'|'subject'|'setting'|'accent',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:mains.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[mw,mh]=mainSizes[i];const[cx,cy]=compPos[i];const[cw,ch]=compSizes[i];const[ex,ey]=extraPos[i];const[ew,eh]=kind==='varied'?extraSizes[i]:kind==='accent'?[10,9]:[16,12];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:mw,height:mh,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:cx,y:cy,width:cw,height:ch,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
  layer({id:'e'+i,type:'image',label:kind==='setting'?'Director setting: shore'+i:'Director relation visual: '+(kind==='subject'?'Basket':extras[i]),x:ex,y:ey,width:ew,height:eh,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.11,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12,...(hand?{manualFields:['width']}:{})}),
 ]};})});
 const scaleTitle='Same extra-object scale every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===scaleTitle),'different extra objects at identical size every scene is a finding, wherever they sit');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===scaleTitle),'extra-object scale following each object and line is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===scaleTitle),'some same-scale extra-object scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'subject')).some(i=>i.title===scaleTitle),'the same recurring extra object keeping its scale is consistency');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===scaleTitle),'a setting plane is the ground, not the extra-object scale');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===scaleTitle),'a small accent beside the cast is not the extra-object scale');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===scaleTitle),'her hand-sized extra object is her choice');
});
test('owner verdict: review sees companion and extra object at same size ratio to the main object every scene, not varied ratio, same cast, setting, accent or hand-sized content',()=>{
 const mains=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Ships','Stalls','Grain','Rice','Harbour'];
 const extras=['Basket','Lantern','Crates','Sacks','Tools','Rope'];
 const captions=['The boat crossed the wide river with a basket','The lighthouse guided ships home by lantern light','The market stalls opened beside stacked crates','The train carried grain north in sacks','The farmers gathered wet rice with tools','The bell rang over harbour ropes'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[5,7],[52,9],[8,42],[50,40],[28,5],[34,46]];
 const mainSizes=[[30,24],[38,30],[34,36],[46,28],[32,32],[42,34]];
 const compPos=[[56,50],[7,52],[58,7],[5,9],[62,46],[7,13]];
 const compVaried=[[16,20],[28,15],[18,26],[24,22],[26,16],[20,28]];
 const extraPos=[[48,14],[34,58],[14,12],[66,58],[10,58],[70,12]];
 const extraVaried=[[20,11],[14,18],[22,13],[15,20],[21,12],[13,17]];
 const make=(mode:(i:number)=>'same'|'varied'|'subject'|'setting'|'accent',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:mains.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[mw,mh]=mainSizes[i];const[cx,cy]=compPos[i];const[ex,ey]=extraPos[i];
  const[cw,ch]=kind==='varied'||kind==='accent'?compVaried[i]:[mw*.6,mh*.6];
  const[ew,eh]=kind==='varied'?extraVaried[i]:kind==='accent'?[10,9]:[mw*.45,mh*.45];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+(kind==='subject'?'Boat':n),x:mx,y:my,width:mw,height:mh,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10}),
  layer({id:'c'+i,type:'image',label:kind==='setting'?'Director setting: shore'+i:'Director relation visual: '+(kind==='subject'?'River':companions[i]),x:cx,y:cy,width:cw,height:ch,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['width']}:{})}),
  layer({id:'e'+i,type:'image',label:kind==='setting'?'Director setting: bank'+i:'Director relation visual: '+(kind==='subject'?'Basket':extras[i]),x:ex,y:ey,width:ew,height:eh,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.11,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12,...(hand?{manualFields:['width']}:{})}),
 ]};})});
 const companionTitle='Same companion size ratio every scene';
 const extraTitle='Same extra-object size ratio every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===companionTitle),'different companions always drawn at the same fraction of the main object is a finding, even when both scales travel together');
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===extraTitle),'different extra objects always drawn at the same fraction of the main object is a finding, even when both scales travel together');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===companionTitle||i.title===extraTitle),'size hierarchy following each object and line is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===companionTitle||i.title===extraTitle),'some same-ratio scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'subject')).some(i=>i.title===companionTitle||i.title===extraTitle),'the same recurring cast keeping its size hierarchy is consistency');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===companionTitle||i.title===extraTitle),'a setting plane is the ground, not a size ratio');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===companionTitle||i.title===extraTitle),'a small accent beside the cast is not the extra-object ratio');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===companionTitle||i.title===extraTitle),'her hand-sized companion and extra object are her choice');
});
test('owner verdict: review sees same scene duration across fragment and long lines, not varied duration, similar lines or hand-set duration',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const captions=['The boat crossed','The lighthouse guided the ships safely home through the dark water','Market opened','The train carried grain and rice and salt toward the northern villages before dawn','Farmers gathered rice','The harbour bell rang while ferries waited beside the crowded jetty for morning passengers'];
 const similar=['The boat crossed the wide river','The lighthouse guided ships home safely','The market opened before dawn today','The train carried grain north slowly','The farmers gathered wet rice together','The bell rang over the harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[6,8],[56,10],[12,42],[58,40],[30,6],[36,44]];
 const sizes=[[24,20],[36,30],[28,34],[40,24],[26,26],[34,30]];
 const durations=[2.2,4.6,2,5.8,2.4,5.6];
 const make=(mode:(i:number)=>'same'|'varied'|'similar',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];const[w,h]=sizes[i];
  return {...project([]).scenes[0],id:'s'+i,duration:kind==='varied'?durations[i]:4,caption:kind==='similar'?similar[i]:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,...(hand?{manualFields:['duration']}:{}),elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:w,height:h,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:(mx+42)%70,y:(my+36)%54,width:16+i,height:13+i,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
 ]};})});
 const clockTitle='Same scene duration every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===clockTitle),'fragment and long lines cut on the identical scene clock is a finding, however varied the composition');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===clockTitle),'scene duration following the spoken line is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===clockTitle),'some same-duration scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'similar')).some(i=>i.title===clockTitle),'similar-length lines running a similar length is honest pacing');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===clockTitle),'her hand-set scene duration is her choice');
});
test('owner verdict: review sees eyebrow and support line in the same slot relative to the main object every scene, not varied, label, marker, disjoint or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[38,36],[42,40],[36,42],[44,34],[40,38],[34,40]];
 const variedEye=[[-24,-20],[30,-18],[-26,30],[30,28],[2,-24],[-28,4]];
 const variedSup=[[30,28],[-26,30],[28,-20],[-24,-22],[32,2],[0,32]];
 const make=(mode:(i:number)=>'eyebrow'|'support'|'varied'|'label'|'marker'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];
  const eyePos=kind==='eyebrow'||kind==='label'||kind==='marker'||kind==='disjoint'?[mx-26,my-16]:[mx+variedEye[i][0],my+variedEye[i][1]];
  const supPos=kind==='support'?[mx-1,my+32]:[mx+variedSup[i][0],my+variedSup[i][1]];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:`Why did the ${n.toLowerCase()} matter in ${1900+i*7}?`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: Shore'+i,x:i%2?mx+34:mx-30,y:my+16,width:22,height:18,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
  layer({id:'e'+i,type:'body',label:'Eyebrow',text:kind==='marker'?'IF':`Chapter ${i+1} crossing`,x:eyePos[0],y:eyePos[1],width:kind==='label'?10:20,height:5,fontSize:14+i,animation:entrances[(i+1)%6],delay:kind==='disjoint'?2.2:.25+i*.07,animDuration:.35+i*.04,zIndex:12,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'u'+i,type:'body',label:'Support line',text:`${n} detail ${i+1}`,x:supPos[0],y:supPos[1],width:30,height:6,fontSize:16+i,animation:entrances[(i+3)%6],delay:.4+i*.06,animDuration:.4+i*.05,zIndex:13,...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const eyeTitle='Same eyebrow placement every scene';
 const supTitle='Same support-text placement every scene';
 assert.ok(reviewProject(make(()=>'eyebrow')).some(i=>i.title===eyeTitle),'eyebrow always at the upper left of the main object is a finding, wherever the pair sits');
 assert.ok(reviewProject(make(()=>'support')).some(i=>i.title===supTitle),'support line always below the main object is a finding, wherever the pair sits');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===eyeTitle||i.title===supTitle),'eyebrow and support placed as each line and composition need them is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'eyebrow')).some(i=>i.title===eyeTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'label')).some(i=>i.title===eyeTitle),'a small label beside the main object is layering, not an eyebrow slot');
 assert.ok(!reviewProject(make(()=>'marker')).some(i=>i.title===eyeTitle),'a reality marker keeping its place is a marker, not choreography');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===eyeTitle),'type and object that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'eyebrow',true)).some(i=>i.title===eyeTitle),'her hand-placed type and object are her choice');
 assert.ok(!reviewProject(make(()=>'support',true)).some(i=>i.title===supTitle),'her hand-placed support line is her choice');
});
test('owner verdict: review sees fourth object in the same slot relative to the main object every scene, not varied, accent, setting, disjoint or hand-placed fourths',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const fourths=['Rope','Crates','Sacks','Tools','Net','Lamp'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[36,34],[40,38],[38,32],[42,40],[34,36],[38,42]];
 const variedExtra=[[-30,-14],[32,24],[-32,22],[30,-20],[-28,26],[34,18]];
 const variedFourth=[[72,66],[6,8],[74,10],[8,68],[70,64],[10,10]];
 const make=(mode:(i:number)=>'same'|'varied'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];
  const compPos=i%3===0?[mx-30,my+10]:i%3===1?[mx-2,my+30]:[mx+34,my+12];
  const extraPos=[mx+variedExtra[i][0],my+variedExtra[i][1]];
  const fourthPos=kind==='varied'?variedFourth[i]:[mx+34,my-18];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:compPos[0],y:compPos[1],width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
  layer({id:'e'+i,type:'image',label:'Director relation visual: '+extras[i],x:extraPos[0],y:extraPos[1],width:20,height:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12}),
  layer({id:'f'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+fourths[i],x:fourthPos[0],y:fourthPos[1],width:kind==='accent'?10:17,height:kind==='accent'?10:14,animation:entrances[(i+1)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:kind==='disjoint'?2.2:1.05+i*.08,animDuration:.6+i*.05,loopSpeed:1+i*.06,exitDuration:.45+i*.03,zIndex:13,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const slotTitle='Same fourth-object placement every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===slotTitle),'fourth object always at the upper right of the main object is a finding, wherever the cast sits and however the companion and extra move');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===slotTitle),'fourth object placed as each line relates it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===slotTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===slotTitle),'a small accent beside the main object is layering, not a fourth-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===slotTitle),'a setting plane by the main object is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===slotTitle),'objects that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===slotTitle),'her hand-placed objects are her choice');
});
test('owner verdict: review sees fifth object in the same slot relative to the main object every scene, not varied, accent, setting, disjoint or hand-placed fifths',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const fourths=['Rope','Crates','Sacks','Tools','Net','Lamp'];
 const fifths=['Paddle','Shells','Ledger','Ticket','Sickle','Candle'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[36,34],[40,38],[38,32],[42,40],[34,36],[38,42]];
 const variedExtra=[[-30,-14],[32,24],[-32,22],[30,-20],[-28,26],[34,18]];
 const variedFourth=[[72,66],[6,8],[74,10],[8,68],[70,64],[10,10]];
 const variedFifth=[[6,70],[76,70],[8,8],[78,8],[6,42],[80,44]];
 const make=(mode:(i:number)=>'same'|'varied'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];
  const compPos=i%3===0?[mx-30,my+10]:i%3===1?[mx-2,my+30]:[mx+34,my+12];
  const extraPos=[mx+variedExtra[i][0],my+variedExtra[i][1]];
  const fifthPos=kind==='varied'?variedFifth[i]:[mx-24,my+28];
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:compPos[0],y:compPos[1],width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
  layer({id:'e'+i,type:'image',label:'Director relation visual: '+extras[i],x:extraPos[0],y:extraPos[1],width:20,height:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12}),
  layer({id:'f'+i,type:'image',label:'Director relation visual: '+fourths[i],x:variedFourth[i][0],y:variedFourth[i][1],width:17,height:14,animation:entrances[(i+1)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:1.05+i*.08,animDuration:.6+i*.05,loopSpeed:1+i*.06,exitDuration:.45+i*.03,zIndex:13}),
  layer({id:'v'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+fifths[i],x:fifthPos[0],y:fifthPos[1],width:kind==='accent'?10:15,height:kind==='accent'?9:12,animation:entrances[(i+3)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+4)%6],delay:kind==='disjoint'?2.2:1.3+i*.07,animDuration:.5+i*.06,loopSpeed:.85+i*.05,exitDuration:.38+i*.04,zIndex:14,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const slotTitle='Same fifth-object placement every scene';
 assert.ok(reviewProject(make(()=>'same')).some(i=>i.title===slotTitle),'fifth object always at the lower left of the main object is a finding, wherever the cast sits and however the earlier objects move');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===slotTitle),'fifth object placed as each line relates it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'same')).some(i=>i.title===slotTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===slotTitle),'a small accent beside the main object is layering, not a fifth-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===slotTitle),'a setting plane by the main object is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===slotTitle),'objects that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'same',true)).some(i=>i.title===slotTitle),'her hand-placed objects are her choice');
});
test('owner verdict: review sees sixth and later objects in the same slot or on the same ring relative to the main object every scene, not varied, accent, setting, disjoint or hand-placed late cast',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const fourths=['Rope','Crates','Sacks','Tools','Net','Lamp'];
 const fifths=['Paddle','Shells','Ledger','Ticket','Sickle','Candle'];
 const sixths=['Anchor','Window','Scale','Wheel','Sack','Chain'];
 const sevenths=['Oar','Mirror','Broom','Bellows','Spade','Ribbon'];
 const captions=['The boat crossed the wide river','The lighthouse guided ships home','The market opened before dawn','The train carried grain north','The farmers gathered wet rice','The bell rang over harbour'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const pos=[[36,34],[40,38],[38,32],[42,40],[34,36],[38,42]];
 const variedExtra=[[-30,-14],[32,24],[-32,22],[30,-20],[-28,26],[34,18]];
 const variedFourth=[[72,66],[6,8],[74,10],[8,68],[70,64],[10,10]];
 const variedFifth=[[6,70],[76,70],[8,8],[78,8],[6,42],[80,44]];
 const variedSixth=[[76,62],[6,62],[78,34],[4,34],[72,8],[8,76]];
 const variedSeventh=[[4,8],[78,8],[6,76],[76,76],[82,40],[2,44]];
 const ringSixth=[[39,7],[-25,7],[7,40],[7,-25],[30,31],[-16,-16]];
 const make=(mode:(i:number)=>'sixth'|'seventh'|'ring'|'varied'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=pos[i];
  const compPos=i%3===0?[mx-30,my+10]:i%3===1?[mx-2,my+30]:[mx+34,my+12];
  const sixthPos=kind==='sixth'||kind==='accent'||kind==='setting'||kind==='disjoint'?[mx-24,my+28]:kind==='ring'?[mx+ringSixth[i][0],my+ringSixth[i][1]]:variedSixth[i];
  const seventhPos=kind==='seventh'?[mx+34,my-18]:variedSeventh[i];
  const lateSmall=kind==='accent'||kind==='setting';
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:compPos[0],y:compPos[1],width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11}),
  layer({id:'e'+i,type:'image',label:'Director relation visual: '+extras[i],x:mx+variedExtra[i][0],y:my+variedExtra[i][1],width:20,height:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12}),
  layer({id:'f'+i,type:'image',label:'Director relation visual: '+fourths[i],x:variedFourth[i][0],y:variedFourth[i][1],width:17,height:14,animation:entrances[(i+1)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:1.05+i*.08,animDuration:.6+i*.05,loopSpeed:1+i*.06,exitDuration:.45+i*.03,zIndex:13}),
  layer({id:'v'+i,type:'image',label:'Director relation visual: '+fifths[i],x:variedFifth[i][0],y:variedFifth[i][1],width:15,height:12,animation:entrances[(i+3)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+4)%6],delay:1.3+i*.07,animDuration:.5+i*.06,loopSpeed:.85+i*.05,exitDuration:.38+i*.04,zIndex:14}),
  layer({id:'x'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+sixths[i],x:sixthPos[0],y:sixthPos[1],width:kind==='accent'?10:14,height:kind==='accent'?9:11,animation:entrances[(i+5)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:kind==='disjoint'?2.2:1.55+i*.06,animDuration:.55+i*.05,loopSpeed:.95+i*.04,exitDuration:.42+i*.03,zIndex:15,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'y'+i,type:'image',label:'Director relation visual: '+sevenths[i],x:seventhPos[0],y:seventhPos[1],width:lateSmall?9:13,height:lateSmall?8:10,animation:entrances[(i+2)%6],loopAnimation:loops[(i+5)%6],exitAnimation:exits[(i+1)%6],delay:1.8+i*.05,animDuration:.48+i*.04,loopSpeed:1.05+i*.03,exitDuration:.36+i*.03,zIndex:16,...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const sixthTitle='Same sixth-object placement every scene';
 const seventhTitle='Same seventh-object placement every scene';
 const ringTitle='Same sixth-object distance every scene';
 assert.ok(reviewProject(make(()=>'sixth')).some(i=>i.title===sixthTitle),'sixth object always at the lower left of the main object is a finding, wherever the cast sits and however the earlier objects move');
 assert.ok(reviewProject(make(()=>'seventh')).some(i=>i.title===seventhTitle),'seventh object always at the upper right of the main object is a finding behind a varied sixth');
 assert.ok(reviewProject(make(()=>'ring')).some(i=>i.title===ringTitle),'sixth object circling the main object at one fixed distance is a finding however its direction changes');
 assert.ok(!reviewProject(make(()=>'ring')).some(i=>i.title===sixthTitle),'a ring with varied direction is not a fixed slot');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===sixthTitle||i.title===seventhTitle||i.title===ringTitle),'late cast placed as each line relates it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'sixth')).some(i=>i.title===sixthTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===sixthTitle),'a small accent beside the main object is layering, not a sixth-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===sixthTitle),'a setting plane by the main object is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===sixthTitle),'objects that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'sixth',true)).some(i=>i.title===sixthTitle),'her hand-placed objects are her choice');
});
test('owner verdict: review sees typography in the same slot relative to the companion object every scene, not varied, label, marker, accent, setting, disjoint or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[8,38],[42,8],[36,42],[48,34],[10,10],[40,44]];
 const compPos=[[46,40],[24,38],[72,18],[24,18],[50,44],[26,18]];
 const variedType=[[76,62],[4,62],[44,36],[58,38],[28,28],[62,42]];
 const make=(mode:(i:number)=>'headline'|'eyebrow'|'support'|'varied'|'label'|'marker'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[cx,cy]=compPos[i];
  const typePos=kind==='varied'?variedType[i]:[cx-20,cy-14];
  const typeKind=kind==='eyebrow'||kind==='marker'?'eyebrow':kind==='support'?'support':'headline';
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:`Why did the ${n.toLowerCase()} matter in ${1900+i*7}?`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+companions[i],x:cx,y:cy,width:kind==='accent'?10:24,height:kind==='accent'?9:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'t'+i,type:typeKind==='headline'?'heading':'body',label:typeKind==='headline'?'Headline':typeKind==='eyebrow'?'Eyebrow':'Support line',text:kind==='marker'?'IF':typeKind==='headline'?`${n} ${1900+i*7}`:typeKind==='eyebrow'?`Chapter ${i+1} crossing`:`${n} detail ${i+1}`,x:typePos[0],y:typePos[1],width:kind==='label'?10:typeKind==='eyebrow'?20:typeKind==='support'?30:24,height:typeKind==='headline'?7:typeKind==='eyebrow'?5:6,fontSize:20+i*2,animation:entrances[(i+1)%6],delay:kind==='disjoint'?2.2:.25+i*.07,animDuration:.35+i*.04,zIndex:12,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const headTitle='Same typography placement beside the companion every scene';
 const eyeTitle='Same eyebrow placement beside the companion every scene';
 const supTitle='Same support-text placement beside the companion every scene';
 assert.ok(reviewProject(make(()=>'headline')).some(i=>i.title===headTitle),'headline always at the upper left of the companion object is a finding, however it sits beside the main object');
 assert.ok(reviewProject(make(()=>'eyebrow')).some(i=>i.title===eyeTitle),'eyebrow always at the upper left of the companion object is a finding');
 assert.ok(reviewProject(make(()=>'support')).some(i=>i.title===supTitle),'support line always at the upper left of the companion object is a finding');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===headTitle),'typography placed as each line and composition need it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'headline')).some(i=>i.title===headTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'label')).some(i=>i.title===headTitle),'a small label beside the companion is layering, not a typography slot');
 assert.ok(!reviewProject(make(()=>'marker')).some(i=>i.title===eyeTitle),'a reality marker keeping its place is a marker, not choreography');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===headTitle),'a small accent beside the headline is layering, not a companion slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===headTitle),'a setting plane by the headline is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===headTitle),'type and companion that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'headline',true)).some(i=>i.title===headTitle),'her hand-placed type and objects are her choice');
});
test('owner verdict: review sees typography in the same slot relative to the extra object every scene, not varied, label, marker, accent, setting, disjoint or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[8,38],[42,8],[36,42],[48,34],[10,10],[40,44]];
 const compPos=[[70,60],[4,60],[44,62],[58,60],[76,10],[62,62]];
 const extraPos=[[46,40],[24,38],[72,18],[24,18],[50,44],[26,18]];
 const variedType=[[76,62],[64,8],[8,62],[70,62],[8,62],[70,62]];
 const make=(mode:(i:number)=>'headline'|'eyebrow'|'support'|'varied'|'label'|'marker'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[cx,cy]=compPos[i];const[ex,ey]=extraPos[i];
  const typePos=kind==='varied'?variedType[i]:[ex-20,ey-14];
  const typeKind=kind==='eyebrow'||kind==='marker'?'eyebrow':kind==='support'?'support':'headline';
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:`Why did the ${n.toLowerCase()} matter in ${1900+i*7}?`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:cx,y:cy,width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['x']}:{})}),
  layer({id:'e'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+extras[i],x:ex,y:ey,width:kind==='accent'?10:20,height:kind==='accent'?9:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'t'+i,type:typeKind==='headline'?'heading':'body',label:typeKind==='headline'?'Headline':typeKind==='eyebrow'?'Eyebrow':'Support line',text:kind==='marker'?'IF':typeKind==='headline'?`${n} ${1900+i*7}`:typeKind==='eyebrow'?`Chapter ${i+1} crossing`:`${n} detail ${i+1}`,x:typePos[0],y:typePos[1],width:kind==='label'?10:typeKind==='eyebrow'?20:typeKind==='support'?30:24,height:typeKind==='headline'?7:typeKind==='eyebrow'?5:6,fontSize:20+i*2,animation:entrances[(i+1)%6],delay:kind==='disjoint'?2.2:.25+i*.07,animDuration:.35+i*.04,zIndex:13,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const headTitle='Same typography placement beside the extra object every scene';
 const eyeTitle='Same eyebrow placement beside the extra object every scene';
 const supTitle='Same support-text placement beside the extra object every scene';
 assert.ok(reviewProject(make(()=>'headline')).some(i=>i.title===headTitle),'headline always at the upper left of the extra object is a finding, however it sits beside the main and companion objects');
 assert.ok(reviewProject(make(()=>'eyebrow')).some(i=>i.title===eyeTitle),'eyebrow always at the upper left of the extra object is a finding');
 assert.ok(reviewProject(make(()=>'support')).some(i=>i.title===supTitle),'support line always at the upper left of the extra object is a finding');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===headTitle),'typography placed as each line and composition need it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'headline')).some(i=>i.title===headTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'label')).some(i=>i.title===headTitle),'a small label beside the extra object is layering, not a typography slot');
 assert.ok(!reviewProject(make(()=>'marker')).some(i=>i.title===eyeTitle),'a reality marker keeping its place is a marker, not choreography');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===headTitle),'a small accent beside the headline is layering, not an extra-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===headTitle),'a setting plane by the headline is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===headTitle),'type and extra object that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'headline',true)).some(i=>i.title===headTitle),'her hand-placed type and objects are her choice');
});
test('owner verdict: review sees typography in the same slot relative to the fourth object every scene, not varied, label, marker, accent, setting, disjoint or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const fourths=['Rope','Window','Scale','Wheel','Sack','Chain'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[6,40],[58,8],[34,48],[64,42],[8,12],[44,60]];
 const compPos=[[68,58],[6,58],[70,10],[36,62],[52,62],[8,34]];
 const extraPos=[[46,62],[70,44],[8,14],[8,44],[76,16],[68,62]];
 const fourthPos=[[48,26],[30,34],[62,40],[28,18],[44,38],[70,24]];
 const variedType=[[76,62],[64,8],[8,62],[70,62],[8,62],[70,62]];
 const make=(mode:(i:number)=>'headline'|'eyebrow'|'support'|'varied'|'label'|'marker'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[cx,cy]=compPos[i];const[ex,ey]=extraPos[i];const[fx,fy]=fourthPos[i];
  const typePos=kind==='varied'?variedType[i]:[fx-20,fy-14];
  const typeKind=kind==='eyebrow'||kind==='marker'?'eyebrow':kind==='support'?'support':'headline';
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:`Why did the ${n.toLowerCase()} matter in ${1900+i*7}?`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:cx,y:cy,width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['x']}:{})}),
  layer({id:'e'+i,type:'image',label:'Director relation visual: '+extras[i],x:ex,y:ey,width:20,height:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12,...(hand?{manualFields:['x']}:{})}),
  layer({id:'f'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+fourths[i],x:fx,y:fy,width:kind==='accent'?10:18,height:kind==='accent'?9:14,animation:entrances[(i+3)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+4)%6],delay:.9+i*.08,animDuration:.5+i*.05,loopSpeed:.85+i*.06,exitDuration:.38+i*.04,zIndex:12,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'t'+i,type:typeKind==='headline'?'heading':'body',label:typeKind==='headline'?'Headline':typeKind==='eyebrow'?'Eyebrow':'Support line',text:kind==='marker'?'IF':typeKind==='headline'?`${n} ${1900+i*7}`:typeKind==='eyebrow'?`Chapter ${i+1} crossing`:`${n} detail ${i+1}`,x:typePos[0],y:typePos[1],width:kind==='label'?10:typeKind==='eyebrow'?20:typeKind==='support'?30:24,height:typeKind==='headline'?7:typeKind==='eyebrow'?5:6,fontSize:20+i*2,animation:entrances[(i+1)%6],delay:kind==='disjoint'?2.2:.25+i*.07,animDuration:.35+i*.04,zIndex:13,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const headTitle='Same typography placement beside the fourth object every scene';
 const eyeTitle='Same eyebrow placement beside the fourth object every scene';
 const supTitle='Same support-text placement beside the fourth object every scene';
 assert.ok(reviewProject(make(()=>'headline')).some(i=>i.title===headTitle),'headline always at the upper left of the fourth object is a finding, however it sits beside the main, companion and extra objects');
 assert.ok(reviewProject(make(()=>'eyebrow')).some(i=>i.title===eyeTitle),'eyebrow always at the upper left of the fourth object is a finding');
 assert.ok(reviewProject(make(()=>'support')).some(i=>i.title===supTitle),'support line always at the upper left of the fourth object is a finding');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===headTitle),'typography placed as each line and composition need it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'headline')).some(i=>i.title===headTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'label')).some(i=>i.title===headTitle),'a small label beside the fourth object is layering, not a typography slot');
 assert.ok(!reviewProject(make(()=>'marker')).some(i=>i.title===eyeTitle),'a reality marker keeping its place is a marker, not choreography');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===headTitle),'a small accent beside the headline is layering, not a fourth-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===headTitle),'a setting plane by the headline is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===headTitle),'type and fourth object that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'headline',true)).some(i=>i.title===headTitle),'her hand-placed type and objects are her choice');
});
test('owner verdict: review sees typography in the same slot relative to the fifth object every scene, not varied, label, marker, accent, setting, disjoint or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const fourths=['Rope','Window','Scale','Wheel','Sack','Chain'];
 const fifths=['Anchor','Shell','Coin','Ticket','Seed','Key'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[6,40],[58,8],[34,48],[64,42],[8,12],[44,60]];
 const compPos=[[68,58],[6,58],[70,10],[36,62],[52,62],[8,34]];
 const extraPos=[[46,62],[70,44],[8,14],[8,44],[76,16],[68,62]];
 const fourthPos=[[76,10],[8,10],[76,64],[8,64],[68,34],[6,58]];
 const fifthPos=[[48,26],[30,34],[62,40],[28,18],[44,38],[70,24]];
 const variedType=[[76,62],[64,8],[8,62],[70,62],[8,62],[70,62]];
 const make=(mode:(i:number)=>'headline'|'eyebrow'|'support'|'varied'|'label'|'marker'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[cx,cy]=compPos[i];const[ex,ey]=extraPos[i];const[fx,fy]=fourthPos[i];const[vx,vy]=fifthPos[i];
  const typePos=kind==='varied'?variedType[i]:[vx-20,vy-14];
  const typeKind=kind==='eyebrow'||kind==='marker'?'eyebrow':kind==='support'?'support':'headline';
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:`Why did the ${n.toLowerCase()} matter in ${1900+i*7}?`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...(hand?{manualFields:['x']}:{})}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:cx,y:cy,width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...(hand?{manualFields:['x']}:{})}),
  layer({id:'e'+i,type:'image',label:'Director relation visual: '+extras[i],x:ex,y:ey,width:20,height:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12,...(hand?{manualFields:['x']}:{})}),
  layer({id:'f'+i,type:'image',label:'Director relation visual: '+fourths[i],x:fx,y:fy,width:17,height:14,animation:entrances[(i+3)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+4)%6],delay:.9+i*.08,animDuration:.5+i*.05,loopSpeed:.85+i*.06,exitDuration:.38+i*.04,zIndex:12,...(hand?{manualFields:['x']}:{})}),
  layer({id:'v'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+fifths[i],x:vx,y:vy,width:kind==='accent'?10:16,height:kind==='accent'?9:13,animation:entrances[(i+5)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:1.05+i*.07,animDuration:.48+i*.05,loopSpeed:.88+i*.05,exitDuration:.36+i*.04,zIndex:12,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})}),
  layer({id:'t'+i,type:typeKind==='headline'?'heading':'body',label:typeKind==='headline'?'Headline':typeKind==='eyebrow'?'Eyebrow':'Support line',text:kind==='marker'?'IF':typeKind==='headline'?`${n} ${1900+i*7}`:typeKind==='eyebrow'?`Chapter ${i+1} crossing`:`${n} detail ${i+1}`,x:typePos[0],y:typePos[1],width:kind==='label'?10:typeKind==='eyebrow'?20:typeKind==='support'?30:24,height:typeKind==='headline'?7:typeKind==='eyebrow'?5:6,fontSize:20+i*2,animation:entrances[(i+1)%6],delay:kind==='disjoint'?2.2:.25+i*.07,animDuration:.35+i*.04,zIndex:13,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})}),
 ]};})});
 const headTitle='Same typography placement beside the fifth object every scene';
 const eyeTitle='Same eyebrow placement beside the fifth object every scene';
 const supTitle='Same support-text placement beside the fifth object every scene';
 assert.ok(reviewProject(make(()=>'headline')).some(i=>i.title===headTitle),'headline always at the upper left of the fifth object is a finding, however it sits beside the main, companion, extra and fourth objects');
 assert.ok(reviewProject(make(()=>'eyebrow')).some(i=>i.title===eyeTitle),'eyebrow always at the upper left of the fifth object is a finding');
 assert.ok(reviewProject(make(()=>'support')).some(i=>i.title===supTitle),'support line always at the upper left of the fifth object is a finding');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===headTitle),'typography placed as each line and composition need it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'headline')).some(i=>i.title===headTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'label')).some(i=>i.title===headTitle),'a small label beside the fifth object is layering, not a typography slot');
 assert.ok(!reviewProject(make(()=>'marker')).some(i=>i.title===eyeTitle),'a reality marker keeping its place is a marker, not choreography');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===headTitle),'a small accent beside the headline is layering, not a fifth-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===headTitle),'a setting plane by the headline is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===headTitle),'type and fifth object that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'headline',true)).some(i=>i.title===headTitle),'her hand-placed type and objects are her choice');
});
test('owner verdict: review sees typography in the same slot or on the same ring beside sixth and later objects every scene, not varied, label, marker, accent, setting, disjoint or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['Shore','Harbour','Stall','Station','Field','Tower'];
 const extras=['Kite','Lantern','Basket','Drum','Garland','Bucket'];
 const fourths=['Rope','Window','Scale','Wheel','Sack','Chain'];
 const fifths=['Paddle','Shells','Ledger','Ticket','Sickle','Candle'];
 const sixths=['Anchor','Shell','Coin','Key','Seed','Hook'];
 const sevenths=['Oar','Mirror','Broom','Bellows','Spade','Ribbon'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const mainPos=[[6,40],[58,8],[34,48],[64,42],[8,12],[44,60]];
 const compPos=[[68,58],[6,58],[70,10],[36,62],[52,62],[8,34]];
 const extraPos=[[46,62],[70,44],[8,14],[8,44],[76,16],[68,62]];
 const fourthPos=[[76,10],[8,10],[76,64],[8,64],[68,34],[6,58]];
 const fifthPos=[[76,62],[64,8],[8,62],[70,62],[8,62],[70,62]];
 const latePos=[[48,26],[30,34],[62,40],[28,18],[44,38],[70,24]];
 const variedSixth=[[76,62],[6,62],[78,34],[4,34],[72,8],[8,76]];
 const variedSeventh=[[4,8],[78,8],[6,76],[76,76],[82,40],[2,44]];
 const ring=[[28,0],[-20,20],[0,28],[20,-20],[-28,0],[0,-28]];
 const variedType=[[76,62],[64,8],[8,62],[70,62],[8,62],[70,62]];
 const make=(mode:(i:number)=>'headline'|'eyebrow'|'support'|'seventh'|'ring'|'varied'|'label'|'marker'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>{
  const kind=mode(i);const[mx,my]=mainPos[i];const[cx,cy]=compPos[i];const[ex,ey]=extraPos[i];const[fx,fy]=fourthPos[i];const[vx,vy]=fifthPos[i];
  const sixthPos=kind==='seventh'?variedSixth[i]:latePos[i];
  const seventhPos=kind==='seventh'?latePos[i]:variedSeventh[i];
  const typePos=kind==='varied'?variedType[i]:kind==='ring'?[sixthPos[0]+7+ring[i][0]-12,sixthPos[1]+5.5+ring[i][1]-3.5]:[latePos[i][0]-20,latePos[i][1]-14];
  const typeKind=kind==='eyebrow'||kind==='marker'?'eyebrow':kind==='support'?'support':'headline';
  const handMark=hand?{manualFields:['x']}:{};
  return {...project([]).scenes[0],id:'s'+i,duration:5,caption:`Why did the ${n.toLowerCase()} matter in ${1900+i*7}?`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:mx,y:my,width:28,height:26,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.15+i*.1,animDuration:.45+i*.09,loopSpeed:.7+i*.1,exitDuration:.3+i*.06,zIndex:10,...handMark}),
  layer({id:'c'+i,type:'image',label:'Director relation visual: '+companions[i],x:cx,y:cy,width:24,height:20,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.45+i*.12,animDuration:.5+i*.07,loopSpeed:.8+i*.08,exitDuration:.35+i*.05,zIndex:11,...handMark}),
  layer({id:'e'+i,type:'image',label:'Director relation visual: '+extras[i],x:ex,y:ey,width:20,height:16,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:.75+i*.09,animDuration:.55+i*.06,loopSpeed:.9+i*.07,exitDuration:.4+i*.04,zIndex:12,...handMark}),
  layer({id:'f'+i,type:'image',label:'Director relation visual: '+fourths[i],x:fx,y:fy,width:17,height:14,animation:entrances[(i+3)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+4)%6],delay:.9+i*.08,animDuration:.5+i*.05,loopSpeed:.85+i*.06,exitDuration:.38+i*.04,zIndex:13,...handMark}),
  layer({id:'v'+i,type:'image',label:'Director relation visual: '+fifths[i],x:vx,y:vy,width:15,height:12,animation:entrances[(i+5)%6],loopAnimation:loops[(i+4)%6],exitAnimation:exits[(i+2)%6],delay:1.05+i*.07,animDuration:.48+i*.05,loopSpeed:.88+i*.05,exitDuration:.36+i*.04,zIndex:14,...handMark}),
  layer({id:'x'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+sixths[i],x:sixthPos[0],y:sixthPos[1],width:kind==='accent'?10:14,height:kind==='accent'?9:11,animation:entrances[(i+1)%6],loopAnimation:loops[(i+5)%6],exitAnimation:exits[(i+3)%6],delay:1.2+i*.06,animDuration:.46+i*.04,loopSpeed:.92+i*.04,exitDuration:.34+i*.03,zIndex:15,...(kind==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...handMark}),
  layer({id:'y'+i,type:'image',label:'Director relation visual: '+sevenths[i],x:seventhPos[0],y:seventhPos[1],width:13,height:10,animation:entrances[(i+2)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+4)%6],delay:1.35+i*.05,animDuration:.44+i*.04,loopSpeed:.96+i*.03,exitDuration:.32+i*.03,zIndex:16,...handMark}),
  layer({id:'t'+i,type:typeKind==='headline'?'heading':'body',label:typeKind==='headline'?'Headline':typeKind==='eyebrow'?'Eyebrow':'Support line',text:kind==='marker'?'IF':typeKind==='headline'?`${n} ${1900+i*7}`:typeKind==='eyebrow'?`Chapter ${i+1} crossing`:`${n} detail ${i+1}`,x:typePos[0],y:typePos[1],width:kind==='label'?10:typeKind==='eyebrow'?20:typeKind==='support'?30:24,height:typeKind==='headline'?7:typeKind==='eyebrow'?5:6,fontSize:20+i*2,animation:entrances[(i+1)%6],delay:kind==='disjoint'?2.2:.25+i*.07,animDuration:.35+i*.04,zIndex:17,...(kind==='disjoint'?{clipWindow:{start:2.2,end:5}}:{}),...handMark}),
 ]};})});
 const headTitle='Same typography placement beside the sixth object every scene';
 const eyeTitle='Same eyebrow placement beside the sixth object every scene';
 const supTitle='Same support-text placement beside the sixth object every scene';
 const seventhTitle='Same typography placement beside the seventh object every scene';
 const ringTitle='Same typography distance beside the sixth object every scene';
 assert.ok(reviewProject(make(()=>'headline')).some(i=>i.title===headTitle),'headline always at the upper left of the sixth object is a finding, however it sits beside the earlier cast');
 assert.ok(reviewProject(make(()=>'eyebrow')).some(i=>i.title===eyeTitle),'eyebrow always at the upper left of the sixth object is a finding');
 assert.ok(reviewProject(make(()=>'support')).some(i=>i.title===supTitle),'support line always at the upper left of the sixth object is a finding');
 assert.ok(reviewProject(make(()=>'seventh')).some(i=>i.title===seventhTitle),'headline always at the upper left of the seventh object is a finding behind a varied sixth');
 assert.ok(reviewProject(make(()=>'ring')).some(i=>i.title===ringTitle),'headline circling the sixth object at one fixed distance is a finding however its direction changes');
 assert.ok(!reviewProject(make(()=>'ring')).some(i=>i.title===headTitle),'a ring with varied direction is not a fixed slot');
 assert.ok(!reviewProject(make(()=>'headline')).some(i=>i.title===ringTitle),'a fixed slot already said is not repeated as a ring');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===headTitle||i.title===seventhTitle||i.title===ringTitle),'typography placed as each line and composition need it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'headline')).some(i=>i.title===headTitle),'some same-slot scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'label')).some(i=>i.title===headTitle),'a small label beside the sixth object is layering, not a typography slot');
 assert.ok(!reviewProject(make(()=>'marker')).some(i=>i.title===eyeTitle),'a reality marker keeping its place is a marker, not choreography');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===headTitle),'a small accent beside the headline is layering, not a sixth-object slot');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===headTitle),'a setting plane by the headline is the design');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===headTitle),'type and sixth object that never share the screen have no slot relation');
 assert.ok(!reviewProject(make(()=>'headline',true)).some(i=>i.title===headTitle),'her hand-placed type and objects are her choice');
});
test('owner verdict: review sees objects lined up in a row or column every scene, not varied, accent, setting, disjoint or hand-placed cast',()=>{
 const names=[['Boat','Shore','Kite'],['Lighthouse','Harbour','Lantern'],['Market','Stall','Basket'],['Train','Station','Drum'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const slots=[[16,50,84],[84,16,50],[50,84,16],[16,84,50],[84,50,16],[50,16,84]];
 const sizes=[[[28,40],[18,30],[20,26]],[[24,34],[20,38],[13,24]],[[30,44],[16,28],[21,20]],[[22,36],[19,33],[12,22]],[[27,42],[23,24],[19,35]],[[25,38],[14,26],[18,31]]];
 const make=(mode:(i:number)=>'row'|'column'|'varied-row'|'varied-column'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  return {...project([]).scenes[0],id:'s'+i,duration:4.2+i*.35,caption:`The ${ns[0].toLowerCase()} and the ${ns[1].toLowerCase()} met the ${ns[2].toLowerCase()} at dawn`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:ns.map((n,j)=>{
   const[w0,h0]=sizes[i][j];
   const column=kind==='column'||kind==='varied-column';
   const w=column?h0:w0,h=column?w0:h0;
   const cx=column?(kind==='varied-column'?34+((i+j*2)%3)*16:50):slots[i][j];
   const cy=column?slots[i][j]:(kind==='varied-row'?34+((i+j*2)%3)*16:50);
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j===2?'Director setting: skyline'+i:'Director relation visual: '+n,x:cx-w/2,y:cy-h/2,width:kind==='accent'&&j===2?10:w,height:kind==='accent'&&j===2?9:h,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:.15+j*.3+i*.05,animDuration:.45+i*.07+j*.05,loopSpeed:.7+i*.08+j*.06,exitDuration:.3+i*.05,zIndex:10+j,...(kind==='disjoint'?{clipWindow:j===2?{start:0,end:2}:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})});
  })};
 })});
 const rowTitle='Objects in a row every scene';
 const columnTitle='Objects in a column every scene';
 assert.ok(reviewProject(make(()=>'row')).some(i=>i.title===rowTitle),'cast centres on one horizontal line every scene is a finding, however objects swap places and sizes inside the row');
 assert.ok(reviewProject(make(()=>'column')).some(i=>i.title===columnTitle),'cast centres on one vertical line every scene is a finding, however objects swap places and sizes inside the column');
 assert.ok(!reviewProject(make(()=>'varied-row')).some(i=>i.title===rowTitle),'objects set at the heights their lines earn are the design');
 assert.ok(!reviewProject(make(()=>'varied-column')).some(i=>i.title===columnTitle),'objects set across the frame as their lines earn are the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied-row':'row')).some(i=>i.title===rowTitle),'some row scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===rowTitle),'a small accent in the line is layering, not a cast row');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===rowTitle),'a setting plane in the line is the ground, not a cast row');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===rowTitle),'objects that never share the screen have no line between them');
 assert.ok(!reviewProject(make(()=>'row',true)).some(i=>i.title===rowTitle),'her hand-placed cast is her choice');
});
test('owner verdict: review sees objects lined up on a diagonal every scene, not varied, accent, setting, disjoint or hand-placed cast',()=>{
 const names=[['Boat','Shore','Kite'],['Lighthouse','Harbour','Lantern'],['Market','Stall','Basket'],['Train','Station','Drum'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const slots=[[0,1,2],[2,0,1],[1,2,0],[2,1,0],[0,2,1],[1,0,2]];
 const sizes=[[[26,30],[20,24],[18,22]],[[24,28],[21,25],[16,20]],[[28,32],[18,22],[20,24]],[[23,27],[20,26],[15,19]],[[27,31],[22,23],[19,25]],[[25,29],[17,21],[18,24]]];
 const make=(mode:(i:number)=>'down'|'up'|'varied'|'accent'|'setting'|'disjoint',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  return {...project([]).scenes[0],id:'s'+i,duration:4.2+i*.35,caption:`The ${ns[0].toLowerCase()} and the ${ns[1].toLowerCase()} met the ${ns[2].toLowerCase()} at dawn`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:ns.map((n,j)=>{
   const[w,h]=sizes[i][j];const k=slots[i][j];
   const cx=18+k*32;
   let cy=kind==='up'?78-k*28:22+k*28;
   if(kind==='varied'&&k===1)cy+=i%2?-20:20;
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j===2?'Director setting: skyline'+i:'Director relation visual: '+n,x:cx-w/2,y:cy-h/2,width:kind==='accent'&&j===2?10:w,height:kind==='accent'&&j===2?9:h,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:.15+j*.3+i*.05,animDuration:.45+i*.07+j*.05,loopSpeed:.7+i*.08+j*.06,exitDuration:.3+i*.05,zIndex:10+j,...(kind==='disjoint'?{clipWindow:j===2?{start:0,end:2}:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})});
  })};
 })});
 const title='Objects on a diagonal every scene';
 assert.ok(reviewProject(make(()=>'down')).some(i=>i.title===title),'cast centres on one descending diagonal every scene is a finding, however objects swap places and sizes along it');
 assert.ok(reviewProject(make(()=>'up')).some(i=>i.title===title),'cast centres on one ascending diagonal every scene is a finding');
 assert.ok(reviewProject(make(i=>i%2?'up':'down')).some(i=>i.title===title),'alternating diagonal direction is still a diagonal template every scene');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'objects set off the line as their lines earn are the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'down')).some(i=>i.title===title),'some diagonal scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'a small accent on the diagonal is layering, not a cast diagonal');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane on the diagonal is the ground, not a cast diagonal');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===title),'objects that never share the screen have no diagonal between them');
 assert.ok(!reviewProject(make(()=>'down',true)).some(i=>i.title===title),'her hand-placed cast is her choice');
});
test('owner verdict: review sees the same composition box every scene, not varied, lone, setting, disjoint, typography-carried or hand-placed cast',()=>{
 const names=[['Boat','Shore','Kite'],['Lighthouse','Harbour','Lantern'],['Market','Stall','Basket'],['Train','Station','Drum'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const corners=[['tl','br','tr'],['br','tl','bl'],['tr','bl','tl'],['bl','tr','br'],['tl','bl','br'],['br','tr','tl']];
 const sizes=[[[30,34],[22,28],[20,26]],[[26,30],[24,32],[17,23]],[[32,36],[20,26],[23,29]],[[28,32],[23,30],[18,24]],[[31,35],[21,27],[21,27]],[[27,31],[25,33],[16,22]]];
 const make=(mode:(i:number)=>'boxed'|'varied'|'lone'|'setting'|'disjoint'|'typed',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const minX=kind==='varied'?8+i*3:14,maxX=kind==='varied'?92-i*2:86,minY=kind==='varied'?8+i*2:14,maxY=kind==='varied'?82-i*2:78;
  const cast=ns.map((n,j)=>{
   const[w,h]=sizes[i][j];const c=corners[i][j];
   return layer({id:`o${i}-${j}`,type:'image',label:'Director relation visual: '+n,x:c.includes('l')?minX:maxX-w,y:c.startsWith('t')?minY:maxY-h,width:w,height:h,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:.15+j*.3+i*.05,animDuration:.45+i*.07+j*.05,loopSpeed:.7+i*.08+j*.06,exitDuration:.3+i*.05,zIndex:10+j,...(kind==='disjoint'?{clipWindow:j===2?{start:0,end:2}:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})});
  });
  const elements=kind==='lone'?cast.slice(0,1):kind==='setting'?[...cast,layer({id:'set'+i,type:'image',label:'Director setting: skyline'+i,x:2,y:2,width:60,height:40,animation:'fade',zIndex:5})]:kind==='typed'?[...cast,layer({id:'head'+i,type:'heading',label:'Headline',text:'Dawn',x:20+i*4,y:2+i*1.5,width:40,height:8,zIndex:20})]:cast;
  return {...project([]).scenes[0],id:'s'+i,duration:4.2+i*.35,caption:`The ${ns[0].toLowerCase()} and the ${ns[1].toLowerCase()} met the ${ns[2].toLowerCase()} at dawn`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements};
 })});
 const title='Same composition box every scene';
 assert.ok(reviewProject(make(()=>'boxed')).some(i=>i.title===title),'every layer inside one identical rectangle every scene is a finding, however the cast swaps corners and sizes inside it');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'a composition rectangle sized and placed as each line earns it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'boxed')).some(i=>i.title===title),'some boxed scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'lone')).some(i=>i.title===title),'a lone subject is its own framing, not a composition box');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane carrying the rest of the frame breaks the rectangle');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===title),'layers that never share the screen compose no box together');
 assert.ok(!reviewProject(make(()=>'typed')).some(i=>i.title===title),'earned typography carrying an edge at a changing height is the design');
 assert.ok(!reviewProject(make(()=>'boxed',true)).some(i=>i.title===title),'her hand-placed cast is her choice');
});
test('owner verdict: review sees the same visual centre every scene, not varied, lone, setting, disjoint, typography-carried or hand-placed cast',()=>{
 const names=[['Boat','Shore','Kite'],['Lighthouse','Harbour','Lantern'],['Market','Stall','Basket'],['Train','Station','Drum'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const shapes=[[[28,20],[20,28],[35,16]],[[20,28],[35,16],[28,20]],[[35,16],[28,20],[20,28]],[[28,20],[35,16],[20,28]],[[20,28],[28,20],[35,16]],[[35,16],[20,28],[28,20]]];
 const make=(mode:(i:number)=>'centred'|'varied'|'lone'|'setting'|'disjoint'|'typed',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const tx=kind==='varied'?36+i*5:46,ty=kind==='varied'?38+i*3:46;
  const cast=ns.map((n,j)=>{
   const[w,h]=shapes[i][j];const a=(i*37+j*120)*Math.PI/180;
   const cx=tx+Math.cos(a)*(23+i),cy=ty+Math.sin(a)*(17+i*.8);
   return layer({id:`o${i}-${j}`,type:'image',label:'Director relation visual: '+n,x:cx-w/2,y:cy-h/2,width:w,height:h,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:.15+j*.3+i*.05,animDuration:.45+i*.07+j*.05,loopSpeed:.7+i*.08+j*.06,exitDuration:.3+i*.05,zIndex:10+j,...(kind==='disjoint'?{clipWindow:j===2?{start:0,end:2}:{start:2.2,end:5}}:{}),...(hand?{manualFields:['x']}:{})});
  });
  const elements=kind==='lone'?cast.slice(0,1):kind==='setting'?[...cast,layer({id:'set'+i,type:'image',label:'Director setting: skyline'+i,x:2,y:2,width:60,height:40,animation:'fade',zIndex:5})]:kind==='typed'?[...cast,layer({id:'head'+i,type:'heading',label:'Headline',text:'Dawn',x:5+i*10,y:2,width:40,height:8,zIndex:20})]:cast;
  return {...project([]).scenes[0],id:'s'+i,duration:4.2+i*.35,caption:`The ${ns[0].toLowerCase()} and the ${ns[1].toLowerCase()} met the ${ns[2].toLowerCase()} at dawn`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements};
 })});
 const title='Same visual centre every scene';
 assert.ok(reviewProject(make(()=>'centred')).some(i=>i.title===title),'area-weighted centre at the identical point every scene is a finding, however the cast rotates, swaps shapes and the composition box changes around it');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'visual weight placed as each line earns it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'centred')).some(i=>i.title===title),'some centred scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'lone')).some(i=>i.title===title),'a lone subject is its own framing, not a visual centre');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a large setting plane carries visual weight the object centroid cannot judge');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===title),'layers that never share the screen compose no centre together');
 assert.ok(!reviewProject(make(()=>'typed')).some(i=>i.title===title),'earned typography carrying weight at a changing place is the design');
 assert.ok(!reviewProject(make(()=>'centred',true)).some(i=>i.title===title),'her hand-placed cast is her choice');
});
test('owner verdict: review sees the same departure timing every scene, not varied, holding, similar, accent, setting, typed or hand-timed cast',()=>{
 const names=[['Boat','Shore','Kite'],['Lighthouse','Harbour','Lantern'],['Market','Stall','Basket'],['Train','Station','Drum'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const captions=['Boat crossed','The lighthouse guided boats safely home','Market women sold baskets of mangoes before the rain arrived','Train left','Farmers in the wide field hung garlands along the fence at dawn','The bell rang over the tower while children carried buckets home'];
 const durations=[4,5.2,6.8,4.4,6.2,5.6];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'varied'|'hold'|'similar'|'one'|'accent'|'setting'|'pair'|'typed'|'all-early',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const duration=kind==='similar'?5:durations[i];
  const cast=ns.map((n,j)=>{
   const start=.2+j*.55+i*.13;
   const end=kind==='hold'?duration:kind==='varied'||kind==='typed'?[1.7+i*.35,2.6+i*.45,duration][j]:kind==='one'?[2.1,duration,duration][j]:kind==='all-early'?[2.1,3,3.6][j]:[2.1,3,duration][j];
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j===2?'Director setting: skyline'+i:'Director relation visual: '+n,x:8+j*30+((i+j)%3)*3,y:14+((i*2+j*3)%4)*12,width:kind==='accent'&&j===2?10:30-j*4+(i%3),height:kind==='accent'&&j===2?9:34-j*4,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:start,clipWindow:{start,end},animDuration:.45+i*.07+j*.05,loopSpeed:.7+i*.08+j*.06,exitDuration:.3+i*.05,zIndex:10+j,...(hand?{manualFields:['clipWindow']}:{})});
  });
  const elements=kind==='pair'?cast.slice(0,2):kind==='typed'?[...cast,layer({id:'head'+i,type:'heading',label:'Headline',text:'Dawn',x:20+i*4,y:4,width:36,height:8,delay:.3,clipWindow:{start:.3,end:2.1},zIndex:20})]:cast;
  return {...project([]).scenes[0],id:'s'+i,duration,caption:kind==='similar'?`The ${ns[0].toLowerCase()} and the ${ns[1].toLowerCase()} met the ${ns[2].toLowerCase()} at dawn`:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements};
 })});
 const title='Same departure timing every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'comparable objects leaving at 2.1s and 3.0s every scene is a finding, however their arrivals, objects and lines differ');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'objects leaving as each line lets them go is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'fixed')).some(i=>i.title===title),'some fixed-departure scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'hold')).some(i=>i.title===title),'holding to the cut is the resting choice, not a departure schedule');
 assert.ok(!reviewProject(make(()=>'similar')).some(i=>i.title===title),'similar-length lines at a similar duration may honestly compose a similar leaving');
 assert.ok(!reviewProject(make(()=>'one')).some(i=>i.title===title),'one object leaving on its word is not a schedule');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'a small accent leaving on a clock is layering, not a cast departure');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane leaving is the ground changing, not a cast departure');
 assert.ok(!reviewProject(make(()=>'pair')).some(i=>i.title===title),'a pair is not a composed cast departure schedule');
 assert.ok(!reviewProject(make(()=>'typed')).some(i=>i.title===title),'typography leaving on a clock does not make the objects templated');
 assert.ok(!reviewProject(make(()=>'all-early')).some(i=>i.title===title),'everything leaving early is already said as the bare tail');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
});
test('owner verdict: review sees same typography departure timing every scene, not varied, holding, similar-line, grief, marker or hand-timed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const heads=['Wide River','Ships Home','Stalls Open','Rice North','Jute Gathered','Boats Wait'];
 const eyes=['RIVER ROAD','FIRST LIGHT','MORNING HAAT','GRAIN LINE','WET FIELDS','HARBOUR SOUND'];
 const subs=['Crossing before the light','Guiding ships through fog','Stalls under morning shade','Grain moving north','Rice gathered from wet fields','Sound over the harbour'];
 const captions=['Boat crossed river','The lighthouse guided the small ships safely through the thick morning fog','Market opened early','The train carried grain and rice toward the distant northern city markets','Farmers gathered rice','The bell rang over the quiet harbour before the fishing boats returned home'];
 const similar=captions.map((_,i)=>'The '+names[i].toLowerCase()+' crossed the wide river today');
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const effects=['rise','slide','scale','wipe','focus','orbit'] as const;
 const typeMotion=(effect:typeof effects[number],i:number)=>({effect,split:'word' as const,duration:.5+i*.09,stagger:.04+i*.012,distance:24+i*7,reverse:false,accent:'#FF784B',startValue:0});
 const timed=(delay:number,end:number):Partial<CanvasElement>=>({delay,clipWindow:{start:delay,end}});
 const make=(head:(i:number)=>Partial<CanvasElement>,eye:(i:number)=>Partial<CanvasElement>=i=>timed(.15+i*.13,1.7+i*.4),sub:(i:number)=>Partial<CanvasElement>=i=>timed(1.1+i*.17,2.9+i*.35),caps=captions,durations=[4,6,4.5,6.5,5,7]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:durations[i],caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:42+i*2,width:30+i*2,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],x:8+i*7,y:14+i*2,width:44+i*5,height:12+i,fontSize:46+i*6,animation:'fade',typeMotion:typeMotion(effects[i],i),zIndex:20,...head(i)}),
  layer({id:'e'+i,type:'body',label:'Eyebrow',text:eyes[i],x:6+i*8,y:5+i,width:30+i*6,height:5+i,fontSize:18+i*3,animation:'fade',typeMotion:typeMotion(effects[(i+2)%6],i),zIndex:21,...eye(i)}),
  layer({id:'u'+i,type:'body',label:'Type Motion / subline',text:subs[i],x:6+i*8,y:29+i,width:36+i*6,height:6+i,fontSize:20+i*3,animation:'fade',typeMotion:typeMotion(effects[(i+4)%6],i),zIndex:21,...sub(i)}),
 ]}))});
 const departureTitles=['Same typography departure timing every scene','Same eyebrow departure timing every scene','Same support-text departure timing every scene'];
 // Varied words, placement, reveal, arrival, objects and lines —
 // but every headline leaves at the identical instant, not as the
 // line lets it go.
 assert.ok(reviewProject(make(i=>timed(.35+i*.22,2.4))).some(i=>i.title==='Same typography departure timing every scene'),'one headline departure clock across varied lines is a finding');
 // A headline leaving with its line does not hide a lockstep eyebrow or support line.
 assert.ok(reviewProject(make(i=>timed(.35+i*.22,1.8+i*.45),i=>timed(.15+i*.13,2.1))).some(i=>i.title==='Same eyebrow departure timing every scene'),'one eyebrow departure clock behind varied headlines is a finding');
 assert.ok(reviewProject(make(i=>timed(.35+i*.22,1.8+i*.45),i=>timed(.15+i*.13,1.7+i*.4),i=>timed(1.1+i*.17,3.1))).some(i=>i.title==='Same support-text departure timing every scene'),'one support departure clock behind varied headline and eyebrow is a finding');
 // Both fixed is said once, for the headline channel.
 assert.ok(!reviewProject(make(i=>timed(.35+i*.22,2.4),i=>timed(.15+i*.13,2.1))).some(i=>i.title==='Same eyebrow departure timing every scene'),'a fixed headline departure already says the type schedule');
 // Typography leaving as its line lets it go is the design.
 assert.ok(!reviewProject(make(i=>timed(.35+i*.22,1.8+i*.45))).some(i=>departureTitles.includes(i.title)),'varied typography departure timing is not a finding');
 assert.ok(!reviewProject(make(i=>i%2?timed(.35+i*.22,1.8+i*.45):timed(.35+i*.22,2.4))).some(i=>departureTitles.includes(i.title)),'some fixed-departure scenes are not every scene');
 // Holding to the cut is the resting choice, not a departure.
 assert.ok(!reviewProject(make(i=>({delay:.35+i*.22}))).some(i=>departureTitles.includes(i.title)),'typography holding to the cut is not a departure schedule');
 // Similar-length lines in similar-duration scenes may let type go together.
 assert.ok(!reviewProject(make(i=>timed(.35+i*.22,2.4),undefined,undefined,similar,[5,5,5,5,5,5])).some(i=>departureTitles.includes(i.title)),'similar lines at a similar duration are not a template clock');
 // Grief lines may hold one quiet departure.
 assert.ok(!reviewProject(make(i=>timed(.35+i*.22,2.4),undefined,undefined,captions.map(c=>c+' in grief'))).some(i=>departureTitles.includes(i.title)),'grief typography departure timing is not a finding');
 // A reality marker eyebrow is needed type in a steady place.
 assert.ok(!reviewProject(make(i=>timed(.35+i*.22,1.8+i*.45),i=>({...timed(.15+i*.13,2.1),text:['IF','EXAMPLE','AS IF','IMAGINED','PLANNED','NEVER'][i]}))).some(i=>departureTitles.includes(i.title)),'reality marker eyebrow timing is not a finding');
 // A barely-there flash has no departure to judge.
 assert.ok(!reviewProject(make(()=>timed(2.2,2.4))).some(i=>departureTitles.includes(i.title)),'a typography flash is not a departure schedule');
 // Her own hand-timed or added typography is her choice.
 assert.ok(!reviewProject(make(i=>({...timed(.35+i*.22,2.4),manualFields:['clipWindow']}))).some(i=>departureTitles.includes(i.title)),'her hand-timed typography is her choice');
 assert.ok(!reviewProject(make(i=>({...timed(.35+i*.22,2.4),manualAdded:true}))).some(i=>departureTitles.includes(i.title)),'her own added headline timing is her choice');
});
test('owner verdict: review sees same typography screen time every scene, not varied, holding, similar-line, grief, marker or hand-timed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const heads=['Wide River','Ships Home','Stalls Open','Rice North','Jute Gathered','Boats Wait'];
 const eyes=['RIVER ROAD','FIRST LIGHT','MORNING HAAT','GRAIN LINE','WET FIELDS','HARBOUR SOUND'];
 const subs=['Crossing before the light','Guiding ships through fog','Stalls under morning shade','Grain moving north','Rice gathered from wet fields','Sound over the harbour'];
 const captions=['Boat crossed river','The lighthouse guided the small ships safely through the thick morning fog','Market opened early','The train carried grain and rice toward the distant northern city markets','Farmers gathered rice','The bell rang over the quiet harbour before the fishing boats returned home'];
 const similar=captions.map((_,i)=>'The '+names[i].toLowerCase()+' crossed the wide river today');
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const effects=['rise','slide','scale','wipe','focus','orbit'] as const;
 const typeMotion=(effect:typeof effects[number],i:number)=>({effect,split:'word' as const,duration:.5+i*.09,stagger:.04+i*.012,distance:24+i*7,reverse:false,accent:'#FF784B',startValue:0});
 const timed=(delay:number,end:number):Partial<CanvasElement>=>({delay,clipWindow:{start:delay,end}});
 const make=(head:(i:number)=>Partial<CanvasElement>,eye:(i:number)=>Partial<CanvasElement>=i=>timed(.15+i*.13,.9+i*.47),sub:(i:number)=>Partial<CanvasElement>=i=>timed(1.1+i*.17,2+i*.52),caps=captions,durations=[4,6,4.5,6.5,5,7]):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((n,i)=>({...project([]).scenes[0],id:'s'+i,duration:durations[i],caption:caps[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as VideoProject['scenes'][number]['transition'],elements:[
  layer({id:'o'+i,type:'image',label:'Director subject visual: '+n,x:10+i*6,y:42+i*2,width:30+i*2,height:30,animation:entrances[i],loopAnimation:loops[i],delay:.3+i*.2,animDuration:.55+i*.11,loopSpeed:.72+i*.09,exitDuration:.34+i*.06,zIndex:10}),
  layer({id:'h'+i,type:'heading',label:'Headline',text:heads[i],x:8+i*7,y:14+i*2,width:44+i*5,height:12+i,fontSize:46+i*6,animation:'fade',typeMotion:typeMotion(effects[i],i),zIndex:20,...head(i)}),
  layer({id:'e'+i,type:'body',label:'Eyebrow',text:eyes[i],x:6+i*8,y:5+i,width:30+i*6,height:5+i,fontSize:18+i*3,animation:'fade',typeMotion:typeMotion(effects[(i+2)%6],i),zIndex:21,...eye(i)}),
  layer({id:'u'+i,type:'body',label:'Type Motion / subline',text:subs[i],x:6+i*8,y:29+i,width:36+i*6,height:6+i,fontSize:20+i*3,animation:'fade',typeMotion:typeMotion(effects[(i+4)%6],i),zIndex:21,...sub(i)}),
 ]}))});
 const dwellTitles=['Same typography screen time every scene','Same eyebrow screen time every scene','Same support-text screen time every scene'];
 // Varied words, placement, reveal, arrival and departure — but
 // every headline stays on screen for the identical 1.8s span.
 assert.ok(reviewProject(make(i=>timed(.3+i*.28,2.1+i*.28))).some(i=>i.title==='Same typography screen time every scene'),'one headline screen time across varied lines is a finding');
 // A headline shown as long as its line needs does not hide a lockstep eyebrow or support line.
 assert.ok(reviewProject(make(i=>timed(.3+i*.28,1.5+i*.63),i=>timed(.15+i*.13,1.35+i*.13))).some(i=>i.title==='Same eyebrow screen time every scene'),'one eyebrow screen time behind varied headlines is a finding');
 assert.ok(reviewProject(make(i=>timed(.3+i*.28,1.5+i*.63),i=>timed(.15+i*.13,.9+i*.47),i=>timed(1.1+i*.17,2.5+i*.17))).some(i=>i.title==='Same support-text screen time every scene'),'one support screen time behind varied headline and eyebrow is a finding');
 // Both fixed is said once, for the headline channel.
 assert.ok(!reviewProject(make(i=>timed(.3+i*.28,2.1+i*.28),i=>timed(.15+i*.13,1.35+i*.13))).some(i=>i.title==='Same eyebrow screen time every scene'),'a fixed headline screen time already says the type schedule');
 // A fixed departure clock already says it; the dwell it implies is not said again.
 assert.ok(!reviewProject(make(i=>timed(.35+i*.22,2.4))).some(i=>dwellTitles.includes(i.title)),'a fixed departure clock is not also a screen-time finding');
 // Typography shown for as long as its line needs is the design.
 assert.ok(!reviewProject(make(i=>timed(.3+i*.28,1.5+i*.63))).some(i=>dwellTitles.includes(i.title)),'varied typography screen time is not a finding');
 assert.ok(!reviewProject(make(i=>i%2?timed(.3+i*.28,1.5+i*.63):timed(.3+i*.28,2.1+i*.28))).some(i=>dwellTitles.includes(i.title)),'some fixed screen-time scenes are not every scene');
 // Holding to the cut is the resting choice, not a dwell.
 assert.ok(!reviewProject(make(i=>({delay:.3+i*.28}))).some(i=>dwellTitles.includes(i.title)),'typography holding to the cut is not a screen-time schedule');
 // Similar-length lines in similar-duration scenes may show type for a similar span.
 assert.ok(!reviewProject(make(i=>timed(.3+i*.28,2.1+i*.28),undefined,undefined,similar,[5,5,5,5,5,5])).some(i=>dwellTitles.includes(i.title)),'similar lines at a similar duration are not a template screen time');
 // Grief lines may hold one quiet dwell.
 assert.ok(!reviewProject(make(i=>timed(.3+i*.28,2.1+i*.28),undefined,undefined,captions.map(c=>c+' in grief'))).some(i=>dwellTitles.includes(i.title)),'grief typography screen time is not a finding');
 // A reality marker eyebrow is needed type in a steady place.
 assert.ok(!reviewProject(make(i=>timed(.3+i*.28,1.5+i*.63),i=>({...timed(.15+i*.13,1.35+i*.13),text:['IF','EXAMPLE','AS IF','IMAGINED','PLANNED','NEVER'][i]}))).some(i=>dwellTitles.includes(i.title)),'reality marker eyebrow screen time is not a finding');
 // A barely-there flash has no dwell to judge.
 assert.ok(!reviewProject(make(i=>timed(.3+i*.28,.55+i*.28))).some(i=>dwellTitles.includes(i.title)),'a typography flash is not a screen-time schedule');
 // Her own hand-timed or added typography is her choice.
 assert.ok(!reviewProject(make(i=>({...timed(.3+i*.28,2.1+i*.28),manualFields:['clipWindow']}))).some(i=>dwellTitles.includes(i.title)),'her hand-timed typography screen time is her choice');
 assert.ok(!reviewProject(make(i=>({...timed(.3+i*.28,2.1+i*.28),manualAdded:true}))).some(i=>dwellTitles.includes(i.title)),'her own added headline screen time is her choice');
});
test('owner verdict: review sees the same object screen time every scene, not varied, holding, similar, accent, setting, typed, flash or hand-timed cast',()=>{
 const names=[['Boat','Shore','Kite'],['Lighthouse','Harbour','Lantern'],['Market','Stall','Basket'],['Train','Station','Drum'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const captions=['Boat crossed','The lighthouse guided boats safely home','Market women sold baskets of mangoes before the rain arrived','Train left','Farmers in the wide field hung garlands along the fence at dawn','The bell rang over the tower while children carried buckets home'];
 const durations=[4,5.2,6.8,4.4,6.2,5.6];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'varied'|'hold'|'similar'|'one'|'accent'|'setting'|'pair'|'typed'|'flash'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const duration=kind==='similar'?5:durations[i];
  const cast=ns.map((n,j)=>{
   const start=kind==='clock'?.2+j*.55:.2+j*.55+i*.13;
   const span=kind==='hold'?duration-start:kind==='varied'||kind==='typed'?[1.3+i*.32,2.1+i*.38,duration-start][j]:kind==='one'?[1.8,2.1+i*.38,duration-start][j]:kind==='flash'?[.25,.3,duration-start][j]:[1.8,2.6,duration-start][j];
   const end=start+span;
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j===2?'Director setting: skyline'+i:'Director relation visual: '+n,x:8+j*30+((i+j)%3)*3,y:14+((i*2+j*3)%4)*12,width:kind==='accent'&&j===2?10:30-j*4+(i%3),height:kind==='accent'&&j===2?9:34-j*4,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:start,clipWindow:{start,end},animDuration:.45+i*.07+j*.05,loopSpeed:.7+i*.08+j*.06,exitDuration:.3+i*.05,zIndex:10+j,...(hand?{manualFields:['clipWindow']}:{})});
  });
  const elements=kind==='pair'?cast.slice(0,2):kind==='typed'?[...cast,layer({id:'head'+i,type:'heading',label:'Headline',text:'Dawn',x:20+i*4,y:4,width:36,height:8,delay:.3+i*.2,clipWindow:{start:.3+i*.2,end:2.1+i*.2},zIndex:20})]:cast;
  return {...project([]).scenes[0],id:'s'+i,duration,caption:kind==='similar'?`The ${ns[0].toLowerCase()} and the ${ns[1].toLowerCase()} met the ${ns[2].toLowerCase()} at dawn`:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements};
 })});
 const title='Same object screen time every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'comparable objects staying 1.8s and 2.6s every scene is a finding, however their arrivals, departures, objects and lines differ');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'objects shown for as long as each line needs them is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'fixed')).some(i=>i.title===title),'some fixed screen-time scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'hold')).some(i=>i.title===title),'holding to the cut is the resting choice, not a screen-time schedule');
 assert.ok(!reviewProject(make(()=>'similar')).some(i=>i.title===title),'similar-length lines at a similar duration may honestly compose a similar screen time');
 assert.ok(!reviewProject(make(()=>'one')).some(i=>i.title===title),'one object shown for its word span is not a schedule');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'a small accent shown on a span is layering, not a cast screen time');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane shown for a span is the ground, not a cast screen time');
 assert.ok(!reviewProject(make(()=>'pair')).some(i=>i.title===title),'a pair is not a composed cast screen-time schedule');
 assert.ok(!reviewProject(make(()=>'typed')).some(i=>i.title===title),'typography shown on a span does not make the objects templated');
 assert.ok(!reviewProject(make(()=>'flash')).some(i=>i.title===title),'a barely-there object flash has no screen time to judge');
 assert.ok(!reviewProject(make(()=>'clock')).some(i=>i.title===title),'a fixed arrival and departure clock already says the schedule, not also its screen time');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
});
test('owner verdict: review sees companion at the same distance from the main object every scene, not varied, same pair, accent, setting, disjoint, same slot or hand-placed cast',()=>{
 const names=[['Boat','Shore'],['Lighthouse','Harbour'],['Market','Stall'],['Train','Station'],['Farmers','Field'],['Bell','Tower']];
 const captions=['Boat crossed','The lighthouse guided boats safely home','Market women sold baskets of mangoes before the rain arrived','Train left','Farmers in the wide field hung garlands along the fence at dawn','The bell rang over the tower while children carried buckets home'];
 const centres=[[42,48],[58,42],[50,58],[56,52],[44,56],[48,44]];
 const offsets=[[34,0],[17,29.44],[-17,29.44],[-34,0],[-17,-29.44],[17,-29.44]];
 const mainSizes=[[34,30],[30,34],[36,28],[28,36],[32,32],[38,26]];
 const compSizes=[[24,22],[22,24],[26,20],[20,26],[24,24],[28,20]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'varied'|'same-pair'|'accent'|'setting'|'disjoint'|'slot',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const scale=kind==='varied'?[.72,.9,1.08,.8,1.16,.94][i]:1;
  const [dx,dy]=kind==='slot'?[34,0]:[offsets[i][0]*scale,offsets[i][1]*scale];
  const pair=kind==='same-pair'?names[0]:ns;
  const main=layer({id:'m'+i,type:'image',label:'Director subject visual: '+pair[0],x:centres[i][0]-mainSizes[i][0]/2,y:centres[i][1]-mainSizes[i][1]/2,width:mainSizes[i][0],height:mainSizes[i][1],animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.15,clipWindow:{start:.2+i*.15,end:3.6+i*.3},animDuration:.45+i*.07,loopSpeed:.7+i*.08,exitDuration:.3+i*.05,zIndex:10});
  const cw=kind==='accent'?10:compSizes[i][0],ch=kind==='accent'?9:compSizes[i][1];
  const companion=layer({id:'c'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director relation visual: '+pair[1],x:centres[i][0]+dx-cw/2,y:centres[i][1]+dy-ch/2,width:cw,height:ch,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:kind==='disjoint'?4.4:.7+i*.18,clipWindow:kind==='disjoint'?{start:4.4,end:5.4}:{start:.7+i*.18,end:4.1+i*.25},animDuration:.5+i*.06,loopSpeed:.75+i*.07,exitDuration:.35+i*.04,zIndex:11,...(hand?{manualFields:['x']}:{})});
  return {...project([]).scenes[0],id:'s'+i,duration:5.6+i*.3,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[main,companion]};
 })});
 const title='Same companion distance every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'companion circling the main object at exactly the same distance every scene is a finding, however its direction, objects, sizes and lines differ');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'companion placed nearer or farther as each line relates it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'fixed')).some(i=>i.title===title),'some fixed-distance scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'same-pair')).some(i=>i.title===title),'the same pair keeping its distance is continuity, not a template');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'a small accent at a distance is layering, not cast spacing');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane at a distance is the ground, not cast spacing');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===title),'objects that never share the screen have no spacing to judge');
 const slot=reviewProject(make(()=>'slot'));
 assert.ok(slot.some(i=>i.title==='Same companion placement every scene')&&!slot.some(i=>i.title===title),'a fixed slot already says the arrangement, not also its distance');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand-placed companion distance is her choice');
});
test('owner verdict: review sees extra object at the same distance from the main object every scene, not varied, same pair, accent, setting, disjoint, same slot or hand-placed cast',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const captions=['Boat crossed','The lighthouse guided boats safely home','Market women sold baskets of mangoes before the rain arrived','Train left','Farmers in the wide field hung garlands along the fence at dawn','The bell rang over the tower while children carried buckets home'];
 const centres=[[48,50],[52,48],[50,52],[54,50],[46,52],[50,46]];
 const extraOffsets=[[36,0],[18,31.18],[-18,31.18],[-36,0],[-18,-31.18],[18,-31.18]];
 const compOffsets=[[-19,-7],[8,-23],[27,7],[-6,31],[-21,5],[13,27]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'varied'|'same-pair'|'accent'|'setting'|'disjoint'|'slot',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const scale=kind==='varied'?[.7,.88,1.06,.78,1.14,.94][i]:1;
  const [dx,dy]=kind==='slot'?[36,0]:[extraOffsets[i][0]*scale,extraOffsets[i][1]*scale];
  const trio=kind==='same-pair'?[names[0][0],ns[1],names[0][2]]:ns;
  const main=layer({id:'m'+i,type:'image',label:'Director subject visual: '+trio[0],x:centres[i][0]-17,y:centres[i][1]-15,width:34,height:30,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.15,clipWindow:{start:.2+i*.15,end:3.6+i*.3},animDuration:.45+i*.07,loopSpeed:.7+i*.08,exitDuration:.3+i*.05,zIndex:10});
  const companion=layer({id:'c'+i,type:'image',label:'Director relation visual: '+trio[1],x:centres[i][0]+compOffsets[i][0]-12,y:centres[i][1]+compOffsets[i][1]-11,width:24,height:22,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:.7+i*.18,clipWindow:{start:.7+i*.18,end:4.1+i*.25},animDuration:.5+i*.06,loopSpeed:.75+i*.07,exitDuration:.35+i*.04,zIndex:11});
  const ew=kind==='accent'?10:20,eh=kind==='accent'?9:18;
  const extra=layer({id:'e'+i,type:'image',label:kind==='setting'?'Director setting: skyline'+i:'Director extra visual: '+trio[2],x:centres[i][0]+dx-ew/2,y:centres[i][1]+dy-eh/2,width:ew,height:eh,animation:entrances[(i+4)%6],loopAnimation:loops[(i+1)%6],exitAnimation:exits[(i+3)%6],delay:kind==='disjoint'?4.4:1.1+i*.16,clipWindow:kind==='disjoint'?{start:4.4,end:5.4}:{start:1.1+i*.16,end:4.4+i*.2},animDuration:.55+i*.05,loopSpeed:.8+i*.06,exitDuration:.4+i*.03,zIndex:12,...(hand?{manualFields:['x']}:{})});
  return {...project([]).scenes[0],id:'s'+i,duration:5.6+i*.3,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[main,companion,extra]};
 })});
 const title='Same extra-object distance every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'extra object circling the main object at exactly the same distance every scene is a finding, however its direction, the companion, objects and lines differ');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'extra object placed nearer or farther as each line relates it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'fixed')).some(i=>i.title===title),'some fixed-distance scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'same-pair')).some(i=>i.title===title),'the same pair keeping its distance is continuity, not a template');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'a small accent at a distance is layering, not cast spacing');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane at a distance is the ground, not cast spacing');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===title),'objects that never share the screen have no spacing to judge');
 const slot=reviewProject(make(()=>'slot'));
 assert.ok(slot.some(i=>i.title==='Same extra-object placement every scene')&&!slot.some(i=>i.title===title),'a fixed slot already says the arrangement, not also its distance');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand-placed extra-object distance is her choice');
});
test('owner verdict: review sees typography at the same distance from the main object every scene, not varied, same pair, small label, marker, disjoint, same slot or hand-placed type',()=>{
 const names=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const words=['Crossing','Guiding Light','Morning Market','Departure','Garlands','Tower Bell'];
 const captions=['Boat crossed','The lighthouse guided boats safely home','Market women sold baskets of mangoes before the rain arrived','Train left','Farmers in the wide field hung garlands along the fence at dawn','The bell rang over the tower while children carried buckets home'];
 const centres=[[50,50],[52,48],[48,52],[54,50],[46,52],[50,46]];
 const offsets=[[32,0],[16,27.71],[-16,27.71],[-32,0],[-16,-27.71],[16,-27.71]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'varied'|'same-pair'|'small'|'marker'|'disjoint'|'slot',channel:'headline'|'eyebrow'|'support'='headline',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((name,i)=>{
  const kind=mode(i);
  const scale=kind==='varied'?[.68,.86,1.04,.76,1.12,.94][i]:1;
  const [dx,dy]=kind==='slot'?[32,0]:[offsets[i][0]*scale,offsets[i][1]*scale];
  const mainName=kind==='same-pair'?names[0]:name;
  const text=kind==='marker'?'EXPECTED':kind==='same-pair'?words[0]:words[i];
  const main=layer({id:'m'+i,type:'image',label:'Director subject visual: '+mainName,x:centres[i][0]-15,y:centres[i][1]-14,width:30,height:28,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.15,clipWindow:{start:.2+i*.15,end:3.6+i*.3},animDuration:.45+i*.07,loopSpeed:.7+i*.08,exitDuration:.3+i*.05,zIndex:10});
  const tw=kind==='small'?12:28,th=kind==='small'?5:8;
  const type=layer({id:'t'+i,type:channel==='headline'?'heading':'body',label:channel==='headline'?'Headline':channel==='eyebrow'?'Eyebrow':'Support line',text,x:centres[i][0]+dx-tw/2,y:centres[i][1]+dy-th/2,width:tw,height:th,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:kind==='disjoint'?4.4:.7+i*.18,clipWindow:kind==='disjoint'?{start:4.4,end:5.4}:{start:.7+i*.18,end:4.1+i*.25},animDuration:.5+i*.06,loopSpeed:.75+i*.07,exitDuration:.35+i*.04,zIndex:20,...(hand?{manualFields:['x']}:{})});
  return {...project([]).scenes[0],id:'s'+i,duration:5.6+i*.3,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[main,type]};
 })});
 const title='Same typography distance every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'headline circling the main object at exactly the same distance every scene is a finding, however its direction, words, objects and lines differ');
 assert.ok(reviewProject(make(()=>'fixed','eyebrow')).some(i=>i.title==='Same eyebrow distance every scene'),'eyebrow circling the main object at one fixed distance is the same template');
 assert.ok(reviewProject(make(()=>'fixed','support')).some(i=>i.title==='Same support-text distance every scene'),'support line circling the main object at one fixed distance is the same template');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'typography placed nearer or farther as each line and composition need it is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'fixed')).some(i=>i.title===title),'some fixed-distance scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'same-pair')).some(i=>i.title===title),'the same subject and headline keeping their distance is continuity, not a template');
 assert.ok(!reviewProject(make(()=>'small')).some(i=>i.title===title),'a small label at a distance is layering, not typography spacing');
 assert.ok(!reviewProject(make(()=>'marker','eyebrow')).some(i=>i.title==='Same eyebrow distance every scene'),'a reality marker keeping its place is meaning, not a template');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===title),'type and object that never share the screen have no spacing to judge');
 const slot=reviewProject(make(()=>'slot'));
 assert.ok(slot.some(i=>i.title==='Same typography placement every scene')&&!slot.some(i=>i.title===title),'a fixed slot already says the arrangement, not also its distance');
 assert.ok(!reviewProject(make(()=>'fixed','headline',true)).some(i=>i.title===title),'her hand-placed typography distance is her choice');
});
test('owner verdict: review sees typography at the same distance beside the companion every scene, not varied, same pair, small label, marker, disjoint, same slot or hand-placed type',()=>{
 const mains=['Boat','Lighthouse','Market','Train','Farmers','Bell'];
 const companions=['River','Harbour','Baskets','Platform','Fence','Tower'];
 const words=['Crossing','Guiding Light','Morning Market','Departure','Garlands','Tower Bell'];
 const captions=['Boat crossed','The lighthouse guided boats safely home','Market women sold baskets of mangoes before the rain arrived','Train left','Farmers in the wide field hung garlands along the fence at dawn','The bell rang over the tower while children carried buckets home'];
 const centres=[[50,50],[52,48],[48,52],[54,50],[46,52],[50,46]];
 const mainCentres=[[20,20],[85,30],[25,85],[80,85],[15,60],[85,45]];
 const offsets=[[32,0],[16,27.71],[-16,27.71],[-32,0],[-16,-27.71],[16,-27.71]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'varied'|'same-pair'|'small'|'marker'|'disjoint'|'slot',channel:'headline'|'eyebrow'|'support'='headline',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:mains.map((name,i)=>{
  const kind=mode(i);
  const scale=kind==='varied'?[.68,.86,1.04,.76,1.12,.94][i]:1;
  const [dx,dy]=kind==='slot'?[32,0]:[offsets[i][0]*scale,offsets[i][1]*scale];
  const compName=kind==='same-pair'?companions[0]:companions[i];
  const text=kind==='marker'?'EXPECTED':kind==='same-pair'?words[0]:words[i];
  const mw=[34,36,33,35,37,32][i],mh=[30,28,31,29,27,32][i];
  const main=layer({id:'m'+i,type:'image',label:'Director subject visual: '+name,x:mainCentres[i][0]-mw/2,y:mainCentres[i][1]-mh/2,width:mw,height:mh,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:.2+i*.15,clipWindow:{start:.2+i*.15,end:3.6+i*.3},animDuration:.45+i*.07,loopSpeed:.7+i*.08,exitDuration:.3+i*.05,zIndex:10});
  const cw=[24,25,23,26,24,22][i],chh=[22,21,23,20,23,24][i];
  const companion=layer({id:'c'+i,type:'image',label:'Director relation visual: '+compName,x:centres[i][0]-cw/2,y:centres[i][1]-chh/2,width:cw,height:chh,animation:entrances[(i+1)%6],loopAnimation:loops[(i+2)%6],exitAnimation:exits[(i+3)%6],delay:.45+i*.13,clipWindow:{start:.45+i*.13,end:3.9+i*.27},animDuration:.52+i*.06,loopSpeed:.78+i*.07,exitDuration:.34+i*.04,zIndex:11});
  const tw=kind==='small'?12:[28,30,26,29,27,31][i],th=kind==='small'?5:8;
  const type=layer({id:'t'+i,type:channel==='headline'?'heading':'body',label:channel==='headline'?'Headline':channel==='eyebrow'?'Eyebrow':'Support line',text,x:centres[i][0]+dx-tw/2,y:centres[i][1]+dy-th/2,width:tw,height:th,animation:entrances[(i+2)%6],loopAnimation:loops[(i+3)%6],exitAnimation:exits[(i+1)%6],delay:kind==='disjoint'?4.4:.7+i*.18,clipWindow:kind==='disjoint'?{start:4.4,end:5.4}:{start:.7+i*.18,end:4.1+i*.25},animDuration:.5+i*.06,loopSpeed:.75+i*.07,exitDuration:.35+i*.04,zIndex:20,...(hand?{manualFields:['x']}:{})});
  return {...project([]).scenes[0],id:'s'+i,duration:5.6+i*.3,caption:captions[i],backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[main,companion,type]};
 })});
 const title='Same typography distance beside the companion every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'headline circling the companion at exactly the same distance every scene is a finding, however its direction, words, cast and lines differ');
 assert.ok(reviewProject(make(()=>'fixed','eyebrow')).some(i=>i.title==='Same eyebrow distance beside the companion every scene'),'eyebrow circling the companion at one fixed distance is the same template');
 assert.ok(reviewProject(make(()=>'fixed','support')).some(i=>i.title==='Same support-text distance beside the companion every scene'),'support line circling the companion at one fixed distance is the same template');
 assert.ok(!reviewProject(make(()=>'varied')).some(i=>i.title===title),'typography placed nearer or farther from the companion as each line needs is the design');
 assert.ok(!reviewProject(make(i=>i%2?'varied':'fixed')).some(i=>i.title===title),'some fixed-distance scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'same-pair')).some(i=>i.title===title),'the same companion and headline keeping their distance is continuity, not a template');
 assert.ok(!reviewProject(make(()=>'small')).some(i=>i.title===title),'a small label at a distance is layering, not typography spacing');
 assert.ok(!reviewProject(make(()=>'marker','eyebrow')).some(i=>i.title==='Same eyebrow distance beside the companion every scene'),'a reality marker keeping its place is meaning, not a template');
 assert.ok(!reviewProject(make(()=>'disjoint')).some(i=>i.title===title),'type and companion that never share the screen have no spacing to judge');
 const slot=reviewProject(make(()=>'slot'));
 assert.ok(slot.some(i=>i.title==='Same typography placement beside the companion every scene')&&!slot.some(i=>i.title===title),'a fixed slot beside the companion already says the arrangement, not also its distance');
 assert.ok(!reviewProject(make(()=>'fixed','headline',true)).some(i=>i.title===title),'her hand-placed typography distance is her choice');
});
test('owner verdict: review sees the same arrival order every scene, not word order, honest order, accent, setting, pair, unnamed, same cast, fixed clock or hand-timed cast',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const captions=[
  'The lantern beside the shore guided the boat home before dawn',
  'The harbour net waited below the lighthouse through the morning',
  'A basket crossed the market toward the stall before noon',
  'The station watched the train pass the signal at dusk',
  'A garland across the field welcomed the farmers at dawn',
  'The tower bucket answered the bell over the village',
 ];
 const orders=[[2,1,0],[1,2,0],[2,0,1],[1,0,2],[2,1,0],[1,2,0]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'word'|'honest'|'accent'|'setting'|'pair'|'unnamed'|'same-cast'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const trio=kind==='same-cast'?names[0]:ns;
  const caption=kind==='honest'?`The ${trio[0].toLowerCase()} met the ${trio[1].toLowerCase()} beside the ${trio[2].toLowerCase()} before the village woke`:captions[i];
  const rankStarts=kind==='clock'?[.2,.85,1.5]:[.15+i*.11,.78+i*.17,1.48+i*.13];
  const starts=[0,0,0];
  if(kind==='word')orders[i].forEach((rank,pos)=>{starts[rank]=rankStarts[pos];});
  else rankStarts.forEach((start,rank)=>{starts[rank]=start;});
  const sizes=[[34,30],[24,22],[20,18]];
  const spots=[[8,16],[48,12],[72,42]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: '];
  const cast=trio.map((name,j)=>{
   const w=kind==='accent'&&j===2?10:sizes[j][0]+(i%3),h=kind==='accent'&&j===2?9:sizes[j][1]-(i%2);
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j===2?'Director setting: skyline'+i:labels[j]+(kind==='unnamed'?`Thing${j}`:name),x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*4,width:w,height:h,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:4.3+i*.28+j*.17},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j,...(hand?{manualFields:['delay']}:{})});
  });
  return {...project([]).scenes[0],id:'s'+i,duration:4.9+i*.45,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:kind==='pair'?cast.slice(0,2):cast};
 })});
 const title='Same arrival order every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'main, companion and extra arriving in cast order every scene is a finding, however the spoken order and arrival clock change');
 assert.ok(!reviewProject(make(()=>'word')).some(i=>i.title===title),'objects arriving in the order the line names them is word-level timing');
 assert.ok(!reviewProject(make(i=>i%2?'word':'fixed')).some(i=>i.title===title),'some cast-order scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'honest')).some(i=>i.title===title),'cast order that is also the spoken order is honest timing');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'a small accent arriving last is layering, not cast order');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane arriving last is the ground, not cast order');
 assert.ok(!reviewProject(make(()=>'pair')).some(i=>i.title===title),'a pair has no composed cast arrival order to judge');
 assert.ok(!reviewProject(make(()=>'unnamed')).some(i=>i.title===title),'objects the line never names have no spoken order to contradict');
 assert.ok(!reviewProject(make(()=>'same-cast')).some(i=>i.title===title),'the same recurring cast keeping its arrival order is continuity');
 const clock=reviewProject(make(()=>'clock'));
 assert.ok(clock.some(i=>i.title==='Same arrival timing every scene')&&!clock.some(i=>i.title===title),'a fixed arrival clock already says the schedule, not also its order');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
});
test('owner verdict: review sees fourth and fifth objects arriving last every scene, not word order, honest order, accent, setting, unnamed, same cast or hand-timed cast',()=>{
 const names=[['Boat','Shore','Net','Lantern','Garland'],['Lighthouse','Harbour','Basket','Signal','Bucket'],['Market','Stall','Cart','Awning','Scale'],['Train','Station','Bridge','Ticket','Suitcase'],['Farmers','Field','Well','Plough','Basket'],['Bell','Tower','Gate','Drum','Banner']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'word'|'honest'|'accent'|'setting'|'unnamed'|'same-cast',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const castNames=kind==='same-cast'?names[0]:ns;
  const low=castNames.map(n=>n.toLowerCase());
  const caption=kind==='honest'?`The ${low[0]} met the ${low[1]} beside the ${low[2]} with the ${low[3]} and ${low[4]} before dawn`:`The ${low[3]} and ${low[4]} waited while the ${low[0]} crossed toward the ${low[1]} beside the ${low[2]} before dawn`;
  const rankStarts=[0,1,2,3,4].map(rank=>.15+i*.09+rank*(.55+i*.05));
  const starts=[0,0,0,0,0];
  if(kind==='word')[3,4,0,1,2].forEach((rank,pos)=>{starts[rank]=rankStarts[pos];});
  else rankStarts.forEach((start,rank)=>{starts[rank]=start;});
  const sizes=[[34,30],[26,24],[22,20],[20,18],[18,16]];
  const spots=[[6,14],[42,10],[68,36],[14,52],[56,56]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: ','Director extra visual: ','Director extra visual: '];
  const cast=castNames.map((name,j)=>{
   const small=kind==='accent'&&j>=3;
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j>=3?'Director setting: skyline'+i+j:labels[j]+(kind==='unnamed'&&j>=3?`Thing${j}`:name),x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:small?10:sizes[j][0]+(i%3),height:small?9:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:4.6+i*.24+j*.13},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j,...(hand?{manualFields:['delay']}:{})});
  });
  return {...project([]).scenes[0],id:'s'+i,duration:5.4+i*.4,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:cast};
 })});
 const title='Same late-cast arrival order every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'fourth and fifth objects named first yet arriving last in cast order every scene is a finding, however the first three follow the line');
 assert.ok(!reviewProject(make(()=>'word')).some(i=>i.title===title),'late-cast objects arriving when the line names them is word-level timing');
 assert.ok(!reviewProject(make(i=>i%2?'word':'fixed')).some(i=>i.title===title),'some late-cast scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'honest')).some(i=>i.title===title),'late-cast objects named last and arriving last is honest timing');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'small accents arriving last are layering, not cast order');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'setting planes arriving last are the ground, not cast order');
 assert.ok(!reviewProject(make(()=>'unnamed')).some(i=>i.title===title),'objects the line never names have no spoken order to contradict');
 assert.ok(!reviewProject(make(()=>'same-cast')).some(i=>i.title===title),'the same recurring cast keeping its arrival order is continuity');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
});
test('owner verdict: review sees the same departure order every scene, not word order, honest order, accent, setting, pair, unnamed, same cast, holding, fixed clock or hand-timed cast',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const captions=[
  'The boat carried the lantern toward the shore before dawn',
  'The harbour net waited below the lighthouse through the morning',
  'A basket crossed the market toward the stall before noon',
  'The station watched the train pass the signal at dusk',
  'The farmers carried a garland across the field at dawn',
  'The bucket answered the bell below the tower over the village',
 ];
 const orders=[[0,2,1],[1,2,0],[2,0,1],[1,0,2],[0,2,1],[2,0,1]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'word'|'honest'|'accent'|'setting'|'pair'|'unnamed'|'same-cast'|'holding'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const trio=kind==='same-cast'?names[0]:ns;
  const low=trio.map(n=>n.toLowerCase());
  const spoken=kind==='honest'?[2,1,0]:orders[i];
  const caption=kind==='honest'?`The ${low[2]} beside the ${low[1]} guided the ${low[0]} home before dawn`:kind==='same-cast'?`The ${spoken.map(rank=>low[rank]).join(' met the ')} before the village woke`:kind==='clock'?`${spoken.map(rank=>low[rank]).join(' ')} ${'softly '.repeat(i*2)}`:captions[i];
  const rankStarts=[.15+i*.11,.78+i*.17,1.48+i*.13];
  const starts=[0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=rankStarts[pos];});
  const leaveClock=kind==='clock'?[2.2,3,3.8]:[2.2+i*.35,3+i*.42,3.8+i*.5];
  const ends=[0,0,0];
  if(kind==='word')spoken.forEach((rank,pos)=>{ends[rank]=leaveClock[pos];});
  else [2,1,0].forEach((rank,pos)=>{ends[rank]=leaveClock[pos];});
  const duration=ends[0]+.5;
  if(kind==='holding')ends[0]=duration;
  const sizes=[[34,30],[24,22],[20,18]];
  const spots=[[8,16],[48,12],[72,42]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: '];
  const cast=trio.map((name,j)=>{
   const w=kind==='accent'&&j===2?10:sizes[j][0]+(i%3),h=kind==='accent'&&j===2?9:sizes[j][1]-(i%2);
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j===2?'Director setting: skyline'+i:labels[j]+(kind==='unnamed'?`Thing${j}`:name),x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*4,width:w,height:h,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:ends[j]},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j,...(hand?{manualFields:['clipWindow']}:{})});
  });
  return {...project([]).scenes[0],id:'s'+i,duration,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:kind==='pair'?cast.slice(0,2):cast};
 })});
 const title='Same departure order every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'extra, companion and main leaving in reverse cast order every scene is a finding, however the spoken order and departure clock change');
 assert.ok(!reviewProject(make(()=>'word')).some(i=>i.title===title),'objects leaving in the order the line names them is word-level timing');
 assert.ok(!reviewProject(make(i=>i%2?'word':'fixed')).some(i=>i.title===title),'some reverse-cast scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'honest')).some(i=>i.title===title),'reverse cast order that is also the spoken order is honest timing');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'a small accent leaving first is layering, not cast order');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'a setting plane leaving first is the ground, not cast order');
 assert.ok(!reviewProject(make(()=>'pair')).some(i=>i.title===title),'a pair has no composed cast departure order to judge');
 assert.ok(!reviewProject(make(()=>'unnamed')).some(i=>i.title===title),'objects the line never names have no spoken order to contradict');
 assert.ok(!reviewProject(make(()=>'same-cast')).some(i=>i.title===title),'the same recurring cast keeping its departure order is continuity');
 assert.ok(!reviewProject(make(()=>'holding')).some(i=>i.title===title),'the main object holding to the cut is the resting choice, not a departure order');
 const clock=reviewProject(make(()=>'clock'));
 assert.ok(clock.some(i=>i.title==='Same departure timing every scene')&&!clock.some(i=>i.title===title),'a fixed departure clock already says the schedule, not also its order');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
});
test('owner verdict: review sees fourth and fifth objects leaving first every scene, not word order, honest order, accent, setting, unnamed, same cast, holding, fixed clock or hand-timed cast',()=>{
 const names=[['Boat','Shore','Net','Lantern','Garland'],['Lighthouse','Harbour','Basket','Signal','Bucket'],['Market','Stall','Cart','Awning','Scale'],['Train','Station','Bridge','Ticket','Suitcase'],['Farmers','Field','Well','Plough','Basket'],['Bell','Tower','Gate','Drum','Banner']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'word'|'honest'|'accent'|'setting'|'unnamed'|'same-cast'|'holding'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const castNames=kind==='same-cast'?names[0]:ns;
  const low=castNames.map(n=>n.toLowerCase());
  const spoken=kind==='honest'?[4,3,2,1,0]:[2,1,0,3,4];
  const caption=kind==='clock'?`${spoken.map(rank=>low[rank]).join(' ')} ${'softly '.repeat(i*3)}`:`The ${spoken.map(rank=>low[rank]).join(' met the ')} before the village woke`;
  const startClock=kind==='clock'?[.1,.35,.6,.85,1.1]:[.15+i*.09,.7+i*.13,1.25+i*.11,1.8+i*.15,2.35+i*.12];
  const starts=[0,0,0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=startClock[pos];});
  const leaveClock=kind==='clock'?[2,2.5,3,3.5,4]:[0,1,2,3,4].map(pos=>3.1+i*.28+pos*(.42+i*.05));
  const ends=[0,0,0,0,0];
  const leaveOrder=kind==='word'?spoken:[4,3,2,1,0];
  leaveOrder.forEach((rank,pos)=>{ends[rank]=leaveClock[pos];});
  const duration=Math.max(...ends)+.5;
  if(kind==='holding'){ends[3]=duration;ends[4]=duration;}
  const sizes=[[34,30],[26,24],[22,20],[20,18],[18,16]];
  const spots=[[6,14],[42,10],[68,36],[14,52],[56,56]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: ','Director extra visual: ','Director extra visual: '];
  const cast=castNames.map((name,j)=>{
   const small=kind==='accent'&&j>=3;
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j>=3?'Director setting: skyline'+i+j:labels[j]+(kind==='unnamed'&&j>=3?`Thing${j}`:name),x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:small?10:sizes[j][0]+(i%3),height:small?9:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:ends[j]},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j,...(hand?{manualFields:['clipWindow']}:{})});
  });
  return {...project([]).scenes[0],id:'s'+i,duration,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:cast};
 })});
 const title='Same late-cast departure order every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'fourth and fifth objects named last yet leaving first in reverse cast order every scene is a finding, however the first three follow the line');
 assert.ok(!reviewProject(make(()=>'word')).some(i=>i.title===title),'late-cast objects leaving in the order the line names them is word-level timing');
 assert.ok(!reviewProject(make(i=>i%2?'word':'fixed')).some(i=>i.title===title),'some late-cast scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'honest')).some(i=>i.title===title),'late-cast objects named first and leaving first is honest timing');
 assert.ok(!reviewProject(make(()=>'accent')).some(i=>i.title===title),'small accents leaving first are layering, not cast order');
 assert.ok(!reviewProject(make(()=>'setting')).some(i=>i.title===title),'setting planes leaving first are the ground, not cast order');
 assert.ok(!reviewProject(make(()=>'unnamed')).some(i=>i.title===title),'objects the line never names have no spoken order to contradict');
 assert.ok(!reviewProject(make(()=>'same-cast')).some(i=>i.title===title),'the same recurring cast keeping its departure order is continuity');
 assert.ok(!reviewProject(make(()=>'holding')).some(i=>i.title===title),'late-cast objects holding to the cut are the resting choice, not a departure order');
 const clock=reviewProject(make(()=>'clock'));
 assert.ok(clock.some(i=>i.title==='Same departure timing every scene')&&!clock.some(i=>i.title===title),'a fixed departure clock already says the schedule, not also its late-cast order');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
});
test('owner verdict: review sees headline arriving before every object every scene, not word order, honest order, small type, unnamed, same cast, fixed clock or hand-timed type',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const headlines=['Quiet Dawn','Morning Tide','Busy Noon','Evening Line','Green Harvest','Village Sound'];
 const orders=[[2,1,0],[1,2,0],[2,0,1],[1,0,2],[2,1,0],[1,2,0]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(mode:(i:number)=>'fixed'|'between'|'word'|'honest'|'small'|'unnamed'|'same-cast'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const trio=kind==='same-cast'?names[0]:ns;
  const headline=kind==='same-cast'?headlines[0]:headlines[i];
  const low=trio.map(n=>n.toLowerCase());
  const spoken=kind==='same-cast'?orders[i]:orders[i];
  const caption=(kind==='honest'?`${headline} watched the ${spoken.map(rank=>low[rank]).join(' beside the ')} before the village woke`:kind==='between'?`The ${low[spoken[0]]} waited under ${headline.toLowerCase()} beside the ${low[spoken[1]]} and the ${low[spoken[2]]} before the village woke`:`The ${spoken.map(rank=>low[rank]).join(' beside the ')} waited under ${headline.toLowerCase()} before the village woke`)+(kind==='clock'?' '+'softly '.repeat(i*2):'');
  const objectClock=[.85+i*.12,1.45+i*.16,2.1+i*.14];
  const starts=[0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=objectClock[pos];});
  const headStart=kind==='word'?2.75+i*.15:kind==='clock'?.2:.12+i*.08;
  const sizes=[[34,30],[24,22],[20,18]];
  const spots=[[8,30],[48,24],[72,48]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: '];
  const cast=trio.map((name,j)=>layer({id:`o${i}-${j}`,type:'image',label:labels[j]+name,x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:sizes[j][0]+(i%3),height:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:4.4+i*.24+j*.15},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j}));
  const head=layer({id:`h${i}`,type:'heading',label:'Headline',text:kind==='unnamed'?'Unspoken Words':headline,x:10+((i*7)%35),y:6+((i*3)%10),width:kind==='small'?12:34+(i%3)*4,height:kind==='small'?5:10+(i%2)*2,fontSize:44+i*3,animation:entrances[i%6],delay:headStart,clipWindow:{start:headStart,end:4.6+i*.22},animDuration:.5+i*.05,exitAnimation:exits[i%6],exitDuration:.35+i*.04,zIndex:30,...(hand?{manualFields:['delay']}:{})});
  return {...project([]).scenes[0],id:'s'+i,duration:kind==='clock'?4.6+i*.55:5.2+i*.35,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[...cast,head]};
 })});
 const title='Same headline arrival order every scene';
 assert.ok(reviewProject(make(()=>'fixed')).some(i=>i.title===title),'headline named last yet arriving before every object every scene is a finding, however its clock and the spoken object order change');
 assert.ok(reviewProject(make(()=>'between')).some(i=>i.title===title),'headline spoken between the objects yet arriving before every object every scene is a finding, not hidden by the later object names');
 assert.ok(!reviewProject(make(()=>'word')).some(i=>i.title===title),'headline arriving when its words are spoken is word-level timing');
 assert.ok(!reviewProject(make(i=>i%2?'word':'fixed')).some(i=>i.title===title),'some headline-first scenes are not every scene');
 assert.ok(!reviewProject(make(()=>'honest')).some(i=>i.title===title),'headline words spoken first and arriving first is honest timing');
 assert.ok(!reviewProject(make(()=>'small')).some(i=>i.title===title),'a small label arriving first is layering, not headline order');
 assert.ok(!reviewProject(make(()=>'unnamed')).some(i=>i.title===title),'headline words the line never says have no spoken order to contradict');
 assert.ok(!reviewProject(make(()=>'same-cast')).some(i=>i.title===title),'the same recurring cast and headline keeping their order is continuity');
 const clock=reviewProject(make(()=>'clock'));
 assert.ok(clock.some(i=>i.title==='Same typography arrival timing every scene')&&!clock.some(i=>i.title===title),'a fixed typography arrival clock already says the schedule, not also its order');
 assert.ok(!reviewProject(make(()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
});
test('owner verdict: review sees eyebrow and support line arriving before every object every scene, not word order, honest order, small type, unnamed, marker, same cast, fixed clock or hand-timed type',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const phrases=['Quiet Dawn','Morning Tide','Busy Noon','Evening Line','Green Harvest','Village Sound'];
 const orders=[[2,1,0],[1,2,0],[2,0,1],[1,0,2],[2,1,0],[1,2,0]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(channel:'eyebrow'|'support'|'both',mode:(i:number)=>'fixed'|'between'|'word'|'honest'|'small'|'unnamed'|'marker'|'same-cast'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const trio=kind==='same-cast'?names[0]:ns;
  const phrase=kind==='same-cast'?phrases[0]:phrases[i];
  const low=trio.map(n=>n.toLowerCase());
  const spoken=orders[i];
  const caption=(kind==='honest'?`${phrase} watched the ${spoken.map(rank=>low[rank]).join(' beside the ')} before the village woke`:kind==='between'?`The ${low[spoken[0]]} waited under ${phrase.toLowerCase()} beside the ${low[spoken[1]]} and the ${low[spoken[2]]} before the village woke`:`The ${spoken.map(rank=>low[rank]).join(' beside the ')} waited under ${phrase.toLowerCase()} before the village woke`)+(kind==='clock'?' '+'softly '.repeat(i*2):'');
  const objectClock=[.85+i*.12,1.45+i*.16,2.1+i*.14];
  const starts=[0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=objectClock[pos];});
  const typeStart=kind==='word'?2.75+i*.15:kind==='clock'?.2:.12+i*.08;
  const sizes=[[34,30],[24,22],[20,18]];
  const spots=[[8,30],[48,24],[72,48]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: '];
  const cast=trio.map((name,j)=>layer({id:`o${i}-${j}`,type:'image',label:labels[j]+name,x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:sizes[j][0]+(i%3),height:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:4.4+i*.24+j*.15},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j}));
  const typeLayer=(which:'eyebrow'|'support',start:number)=>layer({id:`${which}${i}`,type:'body',label:which==='eyebrow'?'Eyebrow':'Support line',text:kind==='unnamed'?'Unspoken Words':kind==='marker'&&which==='eyebrow'?'IF':phrase,x:10+((i*7)%35),y:which==='eyebrow'?6+((i*3)%8):68+((i*2)%6),width:kind==='small'?(which==='eyebrow'?12:16):which==='eyebrow'?28+(i%3)*4:38+(i%3)*4,height:kind==='small'?(which==='eyebrow'?3:4):which==='eyebrow'?6+(i%2):7+(i%2),fontSize:which==='eyebrow'?20+i:22+i,animation:entrances[i%6],delay:start,clipWindow:{start,end:4.6+i*.22},animDuration:.5+i*.05,exitAnimation:exits[i%6],exitDuration:.35+i*.04,zIndex:30,...(hand?{manualFields:['delay']}:{})});
  const typeLayers=channel==='both'?[typeLayer('eyebrow',2.75+i*.15),typeLayer('support',typeStart)]:[typeLayer(channel,typeStart)];
  return {...project([]).scenes[0],id:'s'+i,duration:kind==='clock'?4.6+i*.55:5.2+i*.35,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[...cast,...typeLayers]};
 })});
 const eyeTitle='Same eyebrow arrival order every scene';
 const supportTitle='Same support-text arrival order every scene';
 assert.ok(reviewProject(make('eyebrow',()=>'fixed')).some(i=>i.title===eyeTitle),'eyebrow named last yet arriving before every object every scene is a finding, however its clock and the spoken object order change');
 assert.ok(reviewProject(make('support',()=>'fixed')).some(i=>i.title===supportTitle),'support line named last yet arriving before every object every scene is a finding, however its clock and the spoken object order change');
 assert.ok(reviewProject(make('eyebrow',()=>'between')).some(i=>i.title===eyeTitle),'eyebrow spoken between the objects yet arriving before every object every scene is a finding, not hidden by the later object names');
 assert.ok(reviewProject(make('support',()=>'between')).some(i=>i.title===supportTitle),'support line spoken between the objects yet arriving before every object every scene is a finding, not hidden by the later object names');
 const both=reviewProject(make('both',()=>'fixed'));
 assert.ok(both.some(i=>i.title===supportTitle)&&!both.some(i=>i.title===eyeTitle),'a word-timed eyebrow does not hide a support line arriving before every object');
 for(const channel of ['eyebrow','support'] as const){
  const title=channel==='eyebrow'?eyeTitle:supportTitle;
  assert.ok(!reviewProject(make(channel,()=>'word')).some(i=>i.title===title),'type arriving when its words are spoken is word-level timing');
  assert.ok(!reviewProject(make(channel,i=>i%2?'word':'fixed')).some(i=>i.title===title),'some type-first scenes are not every scene');
  assert.ok(!reviewProject(make(channel,()=>'honest')).some(i=>i.title===title),'type words spoken first and arriving first is honest timing');
  assert.ok(!reviewProject(make(channel,()=>'small')).some(i=>i.title===title),'small type arriving first is layering, not type order');
  assert.ok(!reviewProject(make(channel,()=>'unnamed')).some(i=>i.title===title),'type words the line never says have no spoken order to contradict');
  assert.ok(!reviewProject(make(channel,()=>'same-cast')).some(i=>i.title===title),'the same recurring cast and type keeping their order is continuity');
  const clock=reviewProject(make(channel,()=>'clock'));
  assert.ok(clock.some(i=>i.title===(channel==='eyebrow'?'Same eyebrow arrival timing every scene':'Same support-text arrival timing every scene'))&&!clock.some(i=>i.title===title),'a fixed type arrival clock already says the schedule, not also its order');
  assert.ok(!reviewProject(make(channel,()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
 }
 assert.ok(!reviewProject(make('eyebrow',()=>'marker')).some(i=>i.title===eyeTitle),'a reality marker keeping its place is meaning, not a template');
});
test('owner verdict: review sees headline, eyebrow and support line arriving after every object every scene, not word order, honest order, small type, unnamed, marker, same cast, fixed clock or hand-timed type',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const phrases=['Quiet Dawn','Morning Tide','Busy Noon','Evening Line','Green Harvest','Village Sound'];
 const orders=[[2,1,0],[1,2,0],[2,0,1],[1,0,2],[2,1,0],[1,2,0]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(channel:'headline'|'eyebrow'|'support'|'both',mode:(i:number)=>'fixed'|'between'|'word'|'honest'|'small'|'unnamed'|'marker'|'same-cast'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const trio=kind==='same-cast'?names[0]:ns;
  const phrase=kind==='same-cast'?phrases[0]:phrases[i];
  const low=trio.map(n=>n.toLowerCase());
  const spoken=orders[i];
  const caption=(kind==='honest'?`The ${spoken.map(rank=>low[rank]).join(' beside the ')} waited under ${phrase.toLowerCase()} before the village woke`:kind==='between'?`The ${low[spoken[0]]} waited under ${phrase.toLowerCase()} beside the ${low[spoken[1]]} and the ${low[spoken[2]]} before the village woke`:`${phrase} watched the ${spoken.map(rank=>low[rank]).join(' beside the ')} before the village woke`)+(kind==='clock'?' '+'softly '.repeat(i*2):'');
  const objectClock=[.35+i*.1,.95+i*.13,1.6+i*.11];
  const starts=[0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=objectClock[pos];});
  const typeStart=kind==='word'?.12+i*.06:kind==='clock'?2.9:2.55+i*.16;
  const sizes=[[34,30],[24,22],[20,18]];
  const spots=[[8,30],[48,24],[72,48]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: '];
  const cast=trio.map((name,j)=>layer({id:`o${i}-${j}`,type:'image',label:labels[j]+name,x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:sizes[j][0]+(i%3),height:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:4.4+i*.24+j*.15},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j}));
  const typeLayer=(which:'headline'|'eyebrow'|'support',start:number)=>layer({id:`${which}${i}`,type:which==='headline'?'heading':'body',label:which==='headline'?'Headline':which==='eyebrow'?'Eyebrow':'Support line',text:kind==='unnamed'?'Unspoken Words':kind==='marker'&&which==='eyebrow'?'IF':phrase,x:10+((i*7)%35),y:which==='support'?68+((i*2)%6):6+((i*3)%8),width:kind==='small'?(which==='eyebrow'?12:16):which==='eyebrow'?28+(i%3)*4:36+(i%3)*4,height:kind==='small'?(which==='eyebrow'?3:which==='headline'?5:4):which==='eyebrow'?6+(i%2):8+(i%2),fontSize:which==='headline'?44+i*3:20+i,animation:entrances[i%6],delay:start,clipWindow:{start,end:4.8+i*.22},animDuration:.5+i*.05,exitAnimation:exits[i%6],exitDuration:.35+i*.04,zIndex:30,...(hand?{manualFields:['delay']}:{})});
  const typeLayers=channel==='both'?[typeLayer('eyebrow',.12+i*.06),typeLayer('support',typeStart)]:[typeLayer(channel,typeStart)];
  return {...project([]).scenes[0],id:'s'+i,duration:kind==='clock'?4.6+i*.55:5.4+i*.35,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[...cast,...typeLayers]};
 })});
 const titles={headline:'Same headline late arrival order every scene',eyebrow:'Same eyebrow late arrival order every scene',support:'Same support-text late arrival order every scene'} as const;
 const timingTitles={headline:'Same typography arrival timing every scene',eyebrow:'Same eyebrow arrival timing every scene',support:'Same support-text arrival timing every scene'} as const;
 for(const channel of ['headline','eyebrow','support'] as const){
  const title=titles[channel];
  assert.ok(reviewProject(make(channel,()=>'fixed')).some(i=>i.title===title),`${channel} spoken first yet arriving after every object every scene is a finding, however its clock and the spoken object order change`);
  assert.ok(reviewProject(make(channel,()=>'between')).some(i=>i.title===title),`${channel} spoken between the objects yet arriving after every object every scene is a finding, not hidden by the earlier object name`);
  assert.ok(!reviewProject(make(channel,()=>'word')).some(i=>i.title===title),'type arriving when its words are spoken is word-level timing');
  assert.ok(!reviewProject(make(channel,i=>i%2?'word':'fixed')).some(i=>i.title===title),'some type-last scenes are not every scene');
  assert.ok(!reviewProject(make(channel,()=>'honest')).some(i=>i.title===title),'type words spoken last and arriving last is honest timing');
  assert.ok(!reviewProject(make(channel,()=>'small')).some(i=>i.title===title),'small type arriving last is layering, not type order');
  assert.ok(!reviewProject(make(channel,()=>'unnamed')).some(i=>i.title===title),'type words the line never says have no spoken order to contradict');
  assert.ok(!reviewProject(make(channel,()=>'same-cast')).some(i=>i.title===title),'the same recurring cast and type keeping their order is continuity');
  const clock=reviewProject(make(channel,()=>'clock'));
  assert.ok(clock.some(i=>i.title===timingTitles[channel])&&!clock.some(i=>i.title===title),'a fixed type arrival clock already says the schedule, not also its order');
  assert.ok(!reviewProject(make(channel,()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
 }
 const both=reviewProject(make('both',()=>'fixed'));
 assert.ok(both.some(i=>i.title===titles.support)&&!both.some(i=>i.title===titles.eyebrow),'a word-timed eyebrow does not hide a support line arriving after every object');
 assert.ok(!reviewProject(make('eyebrow',()=>'marker')).some(i=>i.title===titles.eyebrow),'a reality marker keeping its place is meaning, not a template');
});
test('owner verdict: review sees headline, eyebrow and support line leaving before every object every scene, not word order, honest order, small type, unnamed, marker, same cast, holding, fixed clock or hand-timed type',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const phrases=['Quiet Dawn','Morning Tide','Busy Noon','Evening Line','Green Harvest','Village Sound'];
 const orders=[[2,1,0],[1,2,0],[2,0,1],[1,0,2],[2,1,0],[1,2,0]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(channel:'headline'|'eyebrow'|'support'|'both',mode:(i:number)=>'fixed'|'between'|'word'|'honest'|'small'|'unnamed'|'marker'|'same-cast'|'holding'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const trio=kind==='same-cast'?names[0]:ns;
  const phrase=kind==='same-cast'?phrases[0]:phrases[i];
  const low=trio.map(n=>n.toLowerCase());
  const spoken=orders[i];
  const caption=kind==='clock'?`${low.join(' ')} ${phrase.toLowerCase()}${' softly'.repeat(i*3)}`:(kind==='honest'?`${phrase} watched the ${spoken.map(rank=>low[rank]).join(' beside the ')} before the village woke`:kind==='between'?`The ${low[spoken[0]]} waited under ${phrase.toLowerCase()} beside the ${low[spoken[1]]} and the ${low[spoken[2]]} before the village woke`:`The ${spoken.map(rank=>low[rank]).join(' beside the ')} waited under ${phrase.toLowerCase()} before the village woke`);
  const objectClock=[.35+i*.1,.95+i*.13,1.6+i*.11];
  const starts=[0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=objectClock[pos];});
  const duration=5.15+i*.25;
  const typeEnd=kind==='word'?4.75+i*.25:kind==='clock'?2.8:kind==='holding'?duration:2.4+i*.16;
  const sizes=[[34,30],[24,22],[20,18]];
  const spots=[[8,30],[48,24],[72,48]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: '];
  const cast=trio.map((name,j)=>layer({id:`o${i}-${j}`,type:'image',label:labels[j]+name,x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:sizes[j][0]+(i%3),height:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:4.1+i*.25+j*.25},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j}));
  const typeLayer=(which:'headline'|'eyebrow'|'support',end:number)=>layer({id:`${which}${i}`,type:which==='headline'?'heading':'body',label:which==='headline'?'Headline':which==='eyebrow'?'Eyebrow':'Support line',text:kind==='unnamed'?'Unspoken Words':kind==='marker'&&which==='eyebrow'?'IF':phrase,x:10+((i*7)%35),y:which==='support'?68+((i*2)%6):6+((i*3)%8),width:kind==='small'?(which==='eyebrow'?12:16):which==='eyebrow'?28+(i%3)*4:36+(i%3)*4,height:kind==='small'?(which==='eyebrow'?3:which==='headline'?5:4):which==='eyebrow'?6+(i%2):8+(i%2),fontSize:which==='headline'?44+i*3:20+i,animation:entrances[i%6],delay:1.9+i*.08,clipWindow:{start:1.9+i*.08,end},animDuration:.5+i*.05,exitAnimation:exits[i%6],exitDuration:.35+i*.04,zIndex:30,...(hand?{manualFields:['clipWindow']}:{})});
  const typeLayers=channel==='both'?[typeLayer('eyebrow',4.75+i*.25),typeLayer('support',typeEnd)]:[typeLayer(channel,typeEnd)];
  return {...project([]).scenes[0],id:'s'+i,duration,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[...cast,...typeLayers]};
 })});
 const titles={headline:'Same headline departure order every scene',eyebrow:'Same eyebrow departure order every scene',support:'Same support-text departure order every scene'} as const;
 const timingTitles={headline:'Same typography departure timing every scene',eyebrow:'Same eyebrow departure timing every scene',support:'Same support-text departure timing every scene'} as const;
 for(const channel of ['headline','eyebrow','support'] as const){
  const title=titles[channel];
  assert.ok(reviewProject(make(channel,()=>'fixed')).some(i=>i.title===title),`${channel} spoken after the objects yet leaving before every object every scene is a finding, however its clock and the spoken object order change`);
  assert.ok(reviewProject(make(channel,()=>'between')).some(i=>i.title===title),`${channel} spoken between the objects yet leaving before every object every scene is a finding, not hidden by the later object names`);
  assert.ok(!reviewProject(make(channel,()=>'word')).some(i=>i.title===title),'type leaving after the objects its words follow is word-level timing');
  assert.ok(!reviewProject(make(channel,i=>i%2?'word':'fixed')).some(i=>i.title===title),'some type-first-leaving scenes are not every scene');
  assert.ok(!reviewProject(make(channel,()=>'honest')).some(i=>i.title===title),'type words spoken first and leaving first is honest timing');
  assert.ok(!reviewProject(make(channel,()=>'small')).some(i=>i.title===title),'small type leaving first is layering, not type order');
  assert.ok(!reviewProject(make(channel,()=>'unnamed')).some(i=>i.title===title),'type words the line never says have no spoken order to contradict');
  assert.ok(!reviewProject(make(channel,()=>'same-cast')).some(i=>i.title===title),'the same recurring cast and type keeping their order is continuity');
  assert.ok(!reviewProject(make(channel,()=>'holding')).some(i=>i.title===title),'type holding to the cut is the resting choice, not a departure order');
  const clock=reviewProject(make(channel,()=>'clock'));
  assert.ok(clock.some(i=>i.title===timingTitles[channel])&&!clock.some(i=>i.title===title),'a fixed type departure clock already says the schedule, not also its order');
  assert.ok(!reviewProject(make(channel,()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
 }
 const both=reviewProject(make('both',()=>'fixed'));
 assert.ok(both.some(i=>i.title===titles.support)&&!both.some(i=>i.title===titles.eyebrow),'an eyebrow leaving on its words does not hide a support line leaving before every object');
 assert.ok(!reviewProject(make('eyebrow',()=>'marker')).some(i=>i.title===titles.eyebrow),'a reality marker keeping its place is meaning, not a template');
});
test('owner verdict: review sees headline, eyebrow and support line leaving after every object every scene, not word order, honest order, small type, unnamed, marker, same cast, holding, fixed clock or hand-timed type',()=>{
 const names=[['Boat','Shore','Lantern'],['Lighthouse','Harbour','Net'],['Market','Stall','Basket'],['Train','Station','Signal'],['Farmers','Field','Garland'],['Bell','Tower','Bucket']];
 const phrases=['Quiet Dawn','Morning Tide','Busy Noon','Evening Line','Green Harvest','Village Sound'];
 const orders=[[2,1,0],[1,2,0],[2,0,1],[1,0,2],[2,1,0],[1,2,0]];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const make=(channel:'headline'|'eyebrow'|'support'|'both',mode:(i:number)=>'fixed'|'between'|'word'|'honest'|'small'|'unnamed'|'marker'|'same-cast'|'holding'|'clock',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const trio=kind==='same-cast'?names[0]:ns;
  const phrase=kind==='same-cast'?phrases[0]:phrases[i];
  const low=trio.map(n=>n.toLowerCase());
  const spoken=orders[i];
  const caption=kind==='clock'?`${phrase.toLowerCase()} ${low.join(' ')}${' softly'.repeat(i*3)}`:(kind==='honest'?`The ${spoken.map(rank=>low[rank]).join(' beside the ')} waited under ${phrase.toLowerCase()} before the village woke`:kind==='between'?`The ${low[spoken[0]]} waited under ${phrase.toLowerCase()} beside the ${low[spoken[1]]} and the ${low[spoken[2]]} before the village woke`:`${phrase} watched the ${spoken.map(rank=>low[rank]).join(' beside the ')} before the village woke`);
  const objectClock=[.35+i*.1,.95+i*.13,1.6+i*.11];
  const starts=[0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=objectClock[pos];});
  const duration=5.6+i*.3;
  const typeEnd=kind==='word'?2.9+i*.15:kind==='clock'?5.2:kind==='holding'?duration:5.05+i*.18;
  const sizes=[[34,30],[24,22],[20,18]];
  const spots=[[8,30],[48,24],[72,48]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: '];
  const cast=trio.map((name,j)=>layer({id:`o${i}-${j}`,type:'image',label:labels[j]+name,x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:sizes[j][0]+(i%3),height:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:3.7+i*.2+j*.25},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j}));
  const typeLayer=(which:'headline'|'eyebrow'|'support',end:number)=>layer({id:`${which}${i}`,type:which==='headline'?'heading':'body',label:which==='headline'?'Headline':which==='eyebrow'?'Eyebrow':'Support line',text:kind==='unnamed'?'Unspoken Words':kind==='marker'&&which==='eyebrow'?'IF':phrase,x:10+((i*7)%35),y:which==='support'?68+((i*2)%6):6+((i*3)%8),width:kind==='small'?(which==='eyebrow'?12:16):which==='eyebrow'?28+(i%3)*4:36+(i%3)*4,height:kind==='small'?(which==='eyebrow'?3:which==='headline'?5:4):which==='eyebrow'?6+(i%2):8+(i%2),fontSize:which==='headline'?44+i*3:20+i,animation:entrances[i%6],delay:.2+i*.07,clipWindow:{start:.2+i*.07,end},animDuration:.5+i*.05,exitAnimation:exits[i%6],exitDuration:.35+i*.04,zIndex:30,...(hand?{manualFields:['clipWindow']}:{})});
  const typeLayers=channel==='both'?[typeLayer('eyebrow',2.9+i*.15),typeLayer('support',typeEnd)]:[typeLayer(channel,typeEnd)];
  return {...project([]).scenes[0],id:'s'+i,duration,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[...cast,...typeLayers]};
 })});
 const titles={headline:'Same headline late departure order every scene',eyebrow:'Same eyebrow late departure order every scene',support:'Same support-text late departure order every scene'} as const;
 const timingTitles={headline:'Same typography departure timing every scene',eyebrow:'Same eyebrow departure timing every scene',support:'Same support-text departure timing every scene'} as const;
 for(const channel of ['headline','eyebrow','support'] as const){
  const title=titles[channel];
  assert.ok(reviewProject(make(channel,()=>'fixed')).some(i=>i.title===title),`${channel} spoken before the objects yet leaving after every object every scene is a finding, however its clock and the spoken object order change`);
  assert.ok(reviewProject(make(channel,()=>'between')).some(i=>i.title===title),`${channel} spoken between the objects yet leaving after every object every scene is a finding, not hidden by the earlier object name`);
  assert.ok(!reviewProject(make(channel,()=>'word')).some(i=>i.title===title),'type leaving before the objects its words precede is word-level timing');
  assert.ok(!reviewProject(make(channel,i=>i%2?'word':'fixed')).some(i=>i.title===title),'some type-last-leaving scenes are not every scene');
  assert.ok(!reviewProject(make(channel,()=>'honest')).some(i=>i.title===title),'type words spoken last and leaving last is honest timing');
  assert.ok(!reviewProject(make(channel,()=>'small')).some(i=>i.title===title),'small type leaving last is layering, not type order');
  assert.ok(!reviewProject(make(channel,()=>'unnamed')).some(i=>i.title===title),'type words the line never says have no spoken order to contradict');
  assert.ok(!reviewProject(make(channel,()=>'same-cast')).some(i=>i.title===title),'the same recurring cast and type keeping their order is continuity');
  assert.ok(!reviewProject(make(channel,()=>'holding')).some(i=>i.title===title),'type holding to the cut is the resting choice, not a departure order');
  const clock=reviewProject(make(channel,()=>'clock'));
  assert.ok(clock.some(i=>i.title===timingTitles[channel])&&!clock.some(i=>i.title===title),'a fixed type departure clock already says the schedule, not also its order');
  assert.ok(!reviewProject(make(channel,()=>'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
 }
 const both=reviewProject(make('both',()=>'fixed'));
 assert.ok(both.some(i=>i.title===titles.support)&&!both.some(i=>i.title===titles.eyebrow),'an eyebrow leaving on its words does not hide a support line leaving after every object');
 assert.ok(!reviewProject(make('eyebrow',()=>'marker')).some(i=>i.title===titles.eyebrow),'a reality marker keeping its place is meaning, not a template');
});
test('owner verdict: review sees a sixth object arriving last and leaving in reverse cast order every scene, not word order, honest order, accent, setting, unnamed, same cast, holding or hand-timed cast',()=>{
 const names=[['Boat','Shore','Net','Lantern','Garland','Bucket'],['Lighthouse','Harbour','Basket','Signal','Banner','Drum'],['Market','Stall','Cart','Awning','Scale','Crate'],['Train','Station','Bridge','Ticket','Suitcase','Lantern'],['Farmers','Field','Well','Plough','Basket','Garland'],['Bell','Tower','Gate','Drum','Banner','Bucket']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const sizes=[[34,30],[26,24],[22,20],[20,18],[18,16],[16,14]];
 const spots=[[6,12],[42,10],[68,30],[10,50],[38,54],[64,56]];
 const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: ','Director extra visual: ','Director extra visual: ','Director extra visual: '];
 const makeArrival=(mode:(i:number)=>'fixed'|'word'|'honest'|'accent'|'setting'|'unnamed'|'same-cast',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const castNames=kind==='same-cast'?names[0]:ns;
  const low=castNames.map(n=>n.toLowerCase());
  const caption=kind==='honest'?`The ${low[0]} crossed toward the ${low[1]} beside the ${low[2]} with the ${low[3]} and ${low[4]} and ${low[5]} before dawn`:`The ${low[5]} waited while the ${low[0]} crossed toward the ${low[1]} beside the ${low[2]} with the ${low[3]} and ${low[4]} before dawn`;
  const clock=[0,1,2,3,4,5].map(pos=>.15+i*.09+pos*(.5+i*.04));
  const starts=[0,0,0,0,0,0];
  (kind==='word'?[5,0,1,2,3,4]:[0,1,2,3,4,5]).forEach((rank,pos)=>{starts[rank]=clock[pos];});
  const ends=[0,1,2,3,4,5].map(rank=>4.7+i*.18+rank*.1);
  const cast=castNames.map((name,j)=>{
   const small=kind==='accent'&&j>=3;
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j>=3?'Director setting: skyline'+i+j:labels[j]+(kind==='unnamed'&&j>=3?`Thing${j}`:name),x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:small?10:sizes[j][0]+(i%3),height:small?9:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:ends[j]},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j,...(hand&&j===5?{manualFields:['delay']}:{})});
  });
  return {...project([]).scenes[0],id:'s'+i,duration:Math.max(...ends)+.5,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:cast};
 })});
 const arrivalTitle='Same late-cast arrival order every scene';
 assert.ok(reviewProject(makeArrival(()=>'fixed')).some(i=>i.title===arrivalTitle),'a sixth object named first yet arriving last behind an honest first five every scene is a finding');
 assert.ok(!reviewProject(makeArrival(()=>'word')).some(i=>i.title===arrivalTitle),'a sixth object arriving when the line names it is word-level timing');
 assert.ok(!reviewProject(makeArrival(i=>i%2?'word':'fixed')).some(i=>i.title===arrivalTitle),'some sixth-object scenes are not every scene');
 assert.ok(!reviewProject(makeArrival(()=>'honest')).some(i=>i.title===arrivalTitle),'a sixth object named last and arriving last is honest timing');
 assert.ok(!reviewProject(makeArrival(()=>'accent')).some(i=>i.title===arrivalTitle),'small late accents arriving last are layering, not cast order');
 assert.ok(!reviewProject(makeArrival(()=>'setting')).some(i=>i.title===arrivalTitle),'late setting planes arriving last are the ground, not cast order');
 assert.ok(!reviewProject(makeArrival(()=>'unnamed')).some(i=>i.title===arrivalTitle),'late objects the line never names have no spoken order to contradict');
 assert.ok(!reviewProject(makeArrival(()=>'same-cast')).some(i=>i.title===arrivalTitle),'the same recurring cast keeping its arrival order is continuity');
 assert.ok(!reviewProject(makeArrival(()=>'fixed',true)).some(i=>i.title===arrivalTitle),'her hand timing is her choice');
 const makeDeparture=(mode:(i:number)=>'fixed'|'sixth'|'word'|'honest'|'accent'|'setting'|'unnamed'|'same-cast'|'holding'|'out-of-order',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const kind=mode(i);
  const castNames=kind==='same-cast'?names[0]:ns;
  const low=castNames.map(n=>n.toLowerCase());
  const spoken=kind==='honest'?[5,4,3,2,1,0]:kind==='sixth'?[3,4,2,1,0,5]:[2,1,0,3,4,5];
  const caption=`The ${spoken.map(rank=>low[rank]).join(' met the ')} before the village woke`;
  const startClock=[0,1,2,3,4,5].map(pos=>.15+i*.09+pos*(.45+i*.04));
  const starts=[0,0,0,0,0,0];
  spoken.forEach((rank,pos)=>{starts[rank]=startClock[pos];});
  const leaveClock=[0,1,2,3,4,5].map(pos=>3.2+i*.22+pos*(.38+i*.04));
  const ends=[0,0,0,0,0,0];
  (kind==='word'?spoken:kind==='out-of-order'?[4,3,5,2,1,0]:[5,4,3,2,1,0]).forEach((rank,pos)=>{ends[rank]=leaveClock[pos];});
  const duration=Math.max(...ends)+.5;
  if(kind==='holding')ends[5]=duration;
  const cast=castNames.map((name,j)=>{
   const small=kind==='accent'&&j>=3;
   return layer({id:`o${i}-${j}`,type:'image',label:kind==='setting'&&j>=3?'Director setting: skyline'+i+j:labels[j]+(kind==='unnamed'&&j>=3?`Thing${j}`:name),x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:small?10:sizes[j][0]+(i%3),height:small?9:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:ends[j]},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j,...(hand&&j===5?{manualFields:['clipWindow']}:{})});
  });
  return {...project([]).scenes[0],id:'s'+i,duration,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:cast};
 })});
 const departureTitle='Same late-cast departure order every scene';
 assert.ok(reviewProject(makeDeparture(()=>'fixed')).some(i=>i.title===departureTitle),'fourth, fifth and sixth objects named last yet leaving first in reverse cast order every scene is a finding');
 assert.ok(reviewProject(makeDeparture(()=>'sixth')).some(i=>i.title===departureTitle),'a sixth object named last yet leaving first behind an honest first five every scene is a finding');
 assert.ok(!reviewProject(makeDeparture(()=>'out-of-order')).some(i=>i.title===departureTitle),'a sixth object leaving out of reverse cast order is not the late-cast template');
 assert.ok(!reviewProject(makeDeparture(()=>'word')).some(i=>i.title===departureTitle),'late-cast objects leaving in the order the line names them is word-level timing');
 assert.ok(!reviewProject(makeDeparture(i=>i%2?'word':'fixed')).some(i=>i.title===departureTitle),'some late-cast scenes are not every scene');
 assert.ok(!reviewProject(makeDeparture(()=>'honest')).some(i=>i.title===departureTitle),'late-cast objects named first and leaving first is honest timing');
 assert.ok(!reviewProject(makeDeparture(()=>'accent')).some(i=>i.title===departureTitle),'small late accents leaving first are layering, not cast order');
 assert.ok(!reviewProject(makeDeparture(()=>'setting')).some(i=>i.title===departureTitle),'late setting planes leaving first are the ground, not cast order');
 assert.ok(!reviewProject(makeDeparture(()=>'unnamed')).some(i=>i.title===departureTitle),'late objects the line never names have no spoken order to contradict');
 assert.ok(!reviewProject(makeDeparture(()=>'same-cast')).some(i=>i.title===departureTitle),'the same recurring cast keeping its departure order is continuity');
 assert.ok(!reviewProject(makeDeparture(()=>'holding')).some(i=>i.title===departureTitle),'a sixth object holding to the cut is the resting choice, not a departure order');
 assert.ok(!reviewProject(makeDeparture(()=>'fixed',true)).some(i=>i.title===departureTitle),'her hand timing is her choice');
});
test('owner verdict: review sees typography order against the fourth object every scene, not word order, honest order, small type, unnamed, marker, same cast or hand-timed type',()=>{
 const names=[['Boat','Shore','Net','Lantern'],['Lighthouse','Harbour','Basket','Signal'],['Market','Stall','Cart','Awning'],['Train','Station','Bridge','Ticket'],['Farmers','Field','Well','Plough'],['Bell','Tower','Gate','Drum']];
 const phrases=['Quiet Dawn','Morning Tide','Busy Noon','Evening Line','Green Harvest','Village Sound'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 type Channel='headline'|'eyebrow'|'support';
 type Mode='arrival-first'|'late-arrival'|'departure-first'|'late-departure';
 const make=(channel:Channel,mode:Mode,kind:'fixed'|'word'|'honest'|'small'|'unnamed'|'marker'|'same-cast',hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const castNames=kind==='same-cast'?names[0]:ns;
  const phrase=kind==='same-cast'?phrases[0]:phrases[i];
  const low=castNames.map(n=>n.toLowerCase());
  const earlyType=mode==='arrival-first'||mode==='departure-first';
  const caption=earlyType
   ?(kind==='honest'?`${phrase} watched the ${low[3]} beside the ${low[0]} and the ${low[1]} and the ${low[2]} before dawn`:`The ${low[3]} waited under ${phrase.toLowerCase()} beside the ${low[0]} and the ${low[1]} and the ${low[2]} before dawn`)
   :(kind==='honest'?`The ${low[0]} beside the ${low[1]} and the ${low[2]} with the ${low[3]} waited under ${phrase.toLowerCase()} before dawn`:`The ${low[0]} beside the ${low[1]} and the ${low[2]} waited under ${phrase.toLowerCase()} with the ${low[3]} before dawn`);
  const starts=[.7+i*.11,1.25+i*.13,1.8+i*.12,2.35+i*.1];
  const ends=[3.6+i*.2,3.85+i*.2,4.1+i*.2,4.35+i*.2];
  const sizes=[[34,30],[26,24],[22,20],[20,18]];
  const spots=[[6,30],[42,24],[68,42],[14,56]];
  const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: ','Director extra visual: '];
  const cast=castNames.map((name,j)=>layer({id:`o${i}-${j}`,type:'image',label:labels[j]+name,x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:sizes[j][0]+(i%3),height:sizes[j][1]-(i%2),animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:starts[j],clipWindow:{start:starts[j],end:ends[j]},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j}));
  const typeStart=mode==='arrival-first'?(kind==='word'?2.9+i*.12:.12+i*.08):mode==='late-arrival'?(kind==='word'?2.05+i*.11:2.95+i*.14):.2+i*.07;
  const typeEnd=mode==='departure-first'?(kind==='word'?4.7+i*.2:3.05+i*.16):mode==='late-departure'?(kind==='word'?3.1+i*.14:4.85+i*.2):4.6+i*.2;
  const type=layer({id:`type${i}`,type:channel==='headline'?'heading':'body',label:channel==='headline'?'Headline':channel==='eyebrow'?'Eyebrow':'Support line',text:kind==='unnamed'?'Unspoken Words':kind==='marker'&&channel==='eyebrow'?'IF':phrase,x:10+((i*7)%35),y:channel==='support'?68+((i*2)%6):6+((i*3)%8),width:kind==='small'?(channel==='eyebrow'?12:16):channel==='eyebrow'?28+(i%3)*4:36+(i%3)*4,height:kind==='small'?(channel==='eyebrow'?3:channel==='headline'?5:4):channel==='eyebrow'?6+(i%2):8+(i%2),fontSize:channel==='headline'?44+i*3:20+i,animation:entrances[i%6],delay:typeStart,clipWindow:{start:typeStart,end:typeEnd},animDuration:.5+i*.05,exitAnimation:exits[i%6],exitDuration:.35+i*.04,zIndex:30,...(hand?{manualFields:['delay','clipWindow']}:{})});
  return {...project([]).scenes[0],id:'s'+i,duration:Math.max(typeEnd,...ends)+.45,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[...cast,type]};
 })});
 const titles:Record<Mode,Record<Channel,string>>={
  'arrival-first':{headline:'Same headline arrival order every scene',eyebrow:'Same eyebrow arrival order every scene',support:'Same support-text arrival order every scene'},
  'late-arrival':{headline:'Same headline late arrival order every scene',eyebrow:'Same eyebrow late arrival order every scene',support:'Same support-text late arrival order every scene'},
  'departure-first':{headline:'Same headline departure order every scene',eyebrow:'Same eyebrow departure order every scene',support:'Same support-text departure order every scene'},
  'late-departure':{headline:'Same headline late departure order every scene',eyebrow:'Same eyebrow late departure order every scene',support:'Same support-text late departure order every scene'},
 };
 for(const mode of ['arrival-first','late-arrival','departure-first','late-departure'] as const){
  for(const channel of ['headline','eyebrow','support'] as const){
   const title=titles[mode][channel];
   assert.ok(reviewProject(make(channel,mode,'fixed')).some(i=>i.title===title),`${channel} order against the fourth object every scene is a finding (${mode})`);
   assert.ok(!reviewProject(make(channel,mode,'word')).some(i=>i.title===title),'type timed on its words against the fourth object is word-level timing');
   assert.ok(!reviewProject(make(channel,mode,'honest')).some(i=>i.title===title),'type spoken in the order it moves against the fourth object is honest timing');
   assert.ok(!reviewProject(make(channel,mode,'small')).some(i=>i.title===title),'small type against the fourth object is layering, not type order');
   assert.ok(!reviewProject(make(channel,mode,'unnamed')).some(i=>i.title===title),'type words the line never says have no spoken order to contradict');
   assert.ok(!reviewProject(make(channel,mode,'same-cast')).some(i=>i.title===title),'the same recurring cast and type keeping their order is continuity');
   assert.ok(!reviewProject(make(channel,mode,'fixed',true)).some(i=>i.title===title),'her hand timing is her choice');
  }
 }
 assert.ok(!reviewProject(make('eyebrow','arrival-first','marker')).some(i=>i.title===titles['arrival-first'].eyebrow),'a reality marker keeping its place is meaning, not a template');
});
test('owner verdict: review sees fourth and later objects on the same arrival, departure and screen-time clock every scene, not varied, similar-line, holding or hand-timed deep cast',()=>{
 const names=[['Boat','Shore','Net','Lantern','Garland','Bucket','Drum'],['Lighthouse','Harbour','Basket','Signal','Banner','Crate','Bell'],['Market','Stall','Cart','Awning','Scale','Ledger','Lamp'],['Train','Station','Bridge','Ticket','Suitcase','Signal','Clock'],['Farmers','Field','Well','Plough','Basket','Garland','Sickle'],['Bell','Tower','Gate','Drum','Banner','Bucket','Lantern']];
 const captions=['The boat waited','The lighthouse guided the ships home','The market opened before the whole village woke up','The train carried grain and rice toward the distant city','The farmers gathered rice and jute from the wet green fields','The bell rang over the harbour while boats and ferries waited along the shore'];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in','slide-up'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob','float'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out','zoom-out'] as const;
 const sizes=[[34,30],[26,24],[22,20],[20,18],[18,16],[16,14],[15,13]];
 const spots=[[6,12],[42,10],[68,30],[10,50],[38,54],[64,56],[78,12]];
 const labels=['Director subject visual: ','Director relation visual: ','Director extra visual: ','Director extra visual: ','Director extra visual: ','Director extra visual: ','Director extra visual: '];
 type Mode='arrival'|'departure'|'dwell';
 // fixedFrom: sorted positions from here keep one clock; earlier
 // positions move with the scene. 3 = fourth object on, 5 = sixth
 // and seventh only, behind an honest first five.
 const make=(mode:Mode,kind:'fixed'|'varied'|'similar'|'holding',fixedFrom=3,hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const starts=ns.map((_,j)=>mode==='arrival'&&kind!=='varied'&&j>=fixedFrom?2.4+(j-fixedFrom)*.45:.15+i*.1+j*(.24+i*.03));
  const ends=ns.map((_,j)=>{
   if(mode==='departure')return kind==='holding'&&j>=fixedFrom?9-i*.3:kind!=='varied'&&j>=fixedFrom?5+(j-fixedFrom)*.45:starts[j]+1.5+i*.1+j*.12;
   if(mode==='dwell'){const span=kind!=='varied'&&j>=fixedFrom?1.9+(j-fixedFrom)*.4:.6+j*.22+i*.07;return starts[j]+span;}
   return 7+i*.45;
  });
  const duration=kind==='similar'?8:mode==='arrival'?7+i*.45:Math.max(...ends)+.5+i*.07;
  const cast=ns.map((name,j)=>layer({id:`o${i}-${j}`,type:'image',label:labels[j]+name,x:spots[j][0]+((i+j)%3)*2,y:spots[j][1]+((i*2+j)%4)*3,width:sizes[j][0]+(i%3),height:sizes[j][1]-(i%2),animation:entrances[(i+j)%7],loopAnimation:loops[(i+j*2)%7],exitAnimation:exits[(i+j)%7],delay:starts[j],clipWindow:{start:starts[j],end:ends[j]},animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.03,zIndex:10+j,...(hand&&j>=fixedFrom?{manualFields:['delay','clipWindow']}:{})}));
  const caption=kind==='similar'?'The '+ns[0].toLowerCase()+' crossed the wide river beside the village shore':captions[i];
  return {...project([]).scenes[0],id:'s'+i,duration,caption,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:cast};
 })});
 const titles:Record<Mode,string>={arrival:'Same arrival timing every scene',departure:'Same departure timing every scene',dwell:'Same object screen time every scene'};
 for(const mode of ['arrival','departure','dwell'] as const){
  const title=titles[mode];
  assert.ok(reviewProject(make(mode,'fixed')).some(i=>i.title===title),`fourth and later objects on one ${mode} clock behind varied first three every scene is a finding`);
  assert.ok(reviewProject(make(mode,'fixed',5)).some(i=>i.title===title),`sixth and seventh objects on one ${mode} clock behind an honest first five every scene is a finding`);
  assert.ok(!reviewProject(make(mode,'varied')).some(i=>i.title===title),`deep-cast ${mode} timing following the line is word-level timing`);
  assert.ok(!reviewProject(make(mode,'similar')).some(i=>i.title===title),`similar lines at a similar duration composing a similar deep-cast ${mode} clock are not a template`);
  assert.ok(!reviewProject(make(mode,'fixed',3,true)).some(i=>i.title===title),'her hand timing is her choice');
 }
 assert.ok(!reviewProject(make('departure','holding')).some(i=>i.title===titles.departure),'deep cast holding to the cut is the resting choice, not a departure clock');
});
test('owner verdict: review sees typography completing a row, column or diagonal with the objects every scene, not varied, small, marker, accent, setting, disjoint, pair or hand-placed type',()=>{
 const names=[['Boat','Shore'],['Lighthouse','Harbour'],['Market','Stall'],['Train','Station'],['Farmers','Field'],['Bell','Tower']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const slots=[[0,1,2],[2,0,1],[1,2,0],[2,1,0],[0,2,1],[1,0,2]];
 const sizes=[[[28,40],[18,30]],[[24,34],[20,38]],[[30,44],[16,28]],[[22,36],[19,33]],[[27,42],[23,24]],[[25,38],[14,26]]];
 type Channel='headline'|'eyebrow'|'support';
 type Mode='row'|'column'|'diagonal';
 type Kind='fixed'|'varied'|'small'|'marker'|'accent'|'setting'|'disjoint'|'pair';
 const make=(channel:Channel,mode:Mode,kind:Kind|((i:number)=>Kind),hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const k=typeof kind==='function'?kind(i):kind;
  const centre=(layerIndex:number)=>{
   const slot=slots[i][layerIndex];
   let cx=mode==='row'?16+slot*34:mode==='column'?44+i*2:18+slot*32;
   let cy=mode==='row'?44+i*2:mode==='column'?16+slot*34:(i%2?78-slot*28:22+slot*28);
   if(k==='varied'&&layerIndex===0){if(mode==='row')cy+=i%2?18:-18;else if(mode==='column')cx+=i%2?18:-18;else cy+=i%2?-20:20;}
   return[cx,cy]as const;
  };
  const[typeW,typeH]=k==='small'?[12,4]:channel==='headline'?[30,10]:channel==='eyebrow'?[24,6]:[30,8];
  const[tcx,tcy]=centre(0);
  const type=layer({id:'type'+i,type:channel==='headline'?'heading':'body',label:channel==='headline'?'Headline':channel==='eyebrow'?'Eyebrow':'Support line',text:k==='marker'?'Imagined':ns[0],x:tcx-typeW/2,y:tcy-typeH/2,width:typeW,height:typeH,fontSize:channel==='headline'?44:28,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:k==='disjoint'?0:.15+i*.04,animDuration:.45+i*.05,loopSpeed:.72+i*.06,exitDuration:.32+i*.03,zIndex:20,...(k==='disjoint'?{clipWindow:{start:0,end:2}}:{}),...(hand?{manualFields:['x']}:{})});
  const objects=ns.map((n,j)=>{
   const[w0,h0]=sizes[i][j];
   const w=mode==='column'?h0:mode==='diagonal'?Math.min(w0,26):w0;
   const h=mode==='column'?w0:mode==='diagonal'?Math.min(h0,30):h0;
   const[cx,cy]=centre(j+1);
   return layer({id:`o${i}-${j}`,type:'image',label:k==='setting'&&j===1?'Director setting: skyline'+i:'Director relation visual: '+n,x:cx-(k==='accent'&&j===1?10:w)/2,y:cy-(k==='accent'&&j===1?9:h)/2,width:k==='accent'&&j===1?10:w,height:k==='accent'&&j===1?9:h,animation:entrances[(i+j+1)%6],loopAnimation:loops[(i+j*2+1)%6],exitAnimation:exits[(i+j+1)%6],delay:k==='disjoint'?2.2:.3+j*.28+i*.04,animDuration:.5+i*.06+j*.04,loopSpeed:.76+i*.07+j*.05,exitDuration:.34+i*.04+j*.02,zIndex:10+j,...(k==='disjoint'?{clipWindow:{start:2.2,end:6}}:{}),...(hand?{manualFields:['x']}:{})});
  });
  return{...project([]).scenes[0],id:'s'+i,duration:5+i*.3,caption:`The ${ns[0].toLowerCase()} met the ${ns[1].toLowerCase()} at dawn`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:k==='pair'?[type,objects[0]]:[type,...objects]};
 })});
 const titles:Record<Channel,Record<Mode,string>>={
  headline:{row:'Typography in a row every scene',column:'Typography in a column every scene',diagonal:'Typography on a diagonal every scene'},
  eyebrow:{row:'Eyebrow in a row every scene',column:'Eyebrow in a column every scene',diagonal:'Eyebrow on a diagonal every scene'},
  support:{row:'Support text in a row every scene',column:'Support text in a column every scene',diagonal:'Support text on a diagonal every scene'},
 };
 for(const channel of['headline','eyebrow','support']as const){
  for(const mode of['row','column','diagonal']as const){
   const title=titles[channel][mode];
   assert.ok(reviewProject(make(channel,mode,'fixed')).some(i=>i.title===title),`${channel} completing the object ${mode} every scene is a finding`);
   assert.ok(!reviewProject(make(channel,mode,'varied')).some(i=>i.title===title),`${channel} set off the object ${mode} as its line earns is the design`);
   assert.ok(!reviewProject(make(channel,mode,i=>i%2?'varied':'fixed')).some(i=>i.title===title),`some ${channel} ${mode} scenes are not every scene`);
   assert.ok(!reviewProject(make(channel,mode,'small')).some(i=>i.title===title),`small ${channel} in the ${mode} is layering, not typography alignment`);
   assert.ok(!reviewProject(make(channel,mode,'accent')).some(i=>i.title===title),`a small accent completing the ${channel} ${mode} is layering`);
   assert.ok(!reviewProject(make(channel,mode,'setting')).some(i=>i.title===title),`a setting plane in the ${channel} ${mode} is the ground`);
   assert.ok(!reviewProject(make(channel,mode,'disjoint')).some(i=>i.title===title),`${channel} and objects that never share the screen have no ${mode} between them`);
   assert.ok(!reviewProject(make(channel,mode,'pair')).some(i=>i.title===title),`${channel} aligned with one object is ordinary composition`);
   assert.ok(!reviewProject(make(channel,mode,'fixed',true)).some(i=>i.title===title),'her hand-placed type and objects are her choice');
  }
 }
 assert.ok(!reviewProject(make('eyebrow','row','marker')).some(i=>i.title===titles.eyebrow.row),'a reality marker in the row is meaning, not choreography');
});
test('owner verdict: review sees an aligned subset behind an off-line cast every scene, not varied, accent, setting, disjoint, pair or hand-placed layers',()=>{
 const names=[['Boat','Shore','Kite','Lantern'],['Lighthouse','Harbour','Drum','Basket'],['Market','Stall','Garland','Bucket'],['Train','Station','Bell','Tower'],['Farmers','Field','Net','Cart'],['Ferry','Jetty','Sack','Lamp']];
 const entrances=['slide-up','slide-left','pop','rotate-in','slide-right','bounce-in'] as const;
 const loops=['float','bob','sway','pulse','shimmer','bob'] as const;
 const exits=['fade-out','slide-down-out','zoom-out','slide-right-out','fade-out','slide-left-out'] as const;
 const sizes=[[[28,36],[18,28],[20,24],[16,22]],[[24,32],[20,34],[15,22],[18,26]],[[30,40],[16,26],[21,20],[17,24]],[[22,34],[19,30],[14,20],[20,28]],[[27,38],[22,24],[18,26],[15,21]],[[25,34],[15,24],[19,28],[17,23]]];
 type Mode='row'|'column'|'diagonal';
 type Kind='fixed'|'varied'|'accent'|'setting'|'disjoint'|'pair';
 // Three aligned centres per mode; the fourth comparable object sits
 // off the line at a place that moves scene to scene.
 const aligned=(mode:Mode,i:number):[number,number][]=>{
  const slots=[[0,1,2],[2,0,1],[1,2,0],[2,1,0],[0,2,1],[1,0,2]][i];
  return slots.map(slot=>mode==='row'?[16+slot*34,46+i*2] as [number,number]:mode==='column'?[44+i*2,16+slot*34] as [number,number]:[18+slot*32,i%2?78-slot*28:22+slot*28] as [number,number]);
 };
 const offLine=(mode:Mode,i:number):[number,number]=>mode==='row'?[24+i*10,14+(i%2)*8]:mode==='column'?[82-(i%2)*10,22+i*9]:[82-(i%3)*30,i%2?18:82];
 const makeObjects=(mode:Mode,kind:Kind|((i:number)=>Kind),hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const k=typeof kind==='function'?kind(i):kind;
  const centres=[...aligned(mode,i),offLine(mode,i)];
  if(k==='varied'){const c=centres[2];centres[2]=mode==='row'?[c[0],c[1]+(i%2?24:-24)]:mode==='column'?[c[0]+(i%2?24:-24),c[1]]:[c[0],c[1]+(i%2?-24:24)];}
  const count=k==='pair'?3:4;
  const used=k==='pair'?[centres[0],centres[1],centres[3]]:centres;
  return {...project([]).scenes[0],id:'s'+i,duration:4.6+i*.3,caption:`The ${ns[0].toLowerCase()} and the ${ns[1].toLowerCase()} met the ${ns[2].toLowerCase()} near the ${ns[3].toLowerCase()}`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:ns.slice(0,count).map((n,j)=>{
   const[w0,h0]=sizes[i][j];
   const accent=k==='accent'&&j===2;
   const w=accent?10:mode==='column'?h0:mode==='diagonal'?Math.min(w0,26):w0;
   const h=accent?9:mode==='column'?w0:mode==='diagonal'?Math.min(h0,30):h0;
   const[cx,cy]=used[j];
   return layer({id:`o${i}-${j}`,type:'image',label:k==='setting'&&j===2?'Director setting: skyline'+i:'Director relation visual: '+n,x:cx-w/2,y:cy-h/2,width:w,height:h,animation:entrances[(i+j)%6],loopAnimation:loops[(i+j*2)%6],exitAnimation:exits[(i+j)%6],delay:k==='disjoint'&&j===2?3:.15+j*.28+i*.04,animDuration:.45+i*.06+j*.04,loopSpeed:.72+i*.07+j*.05,exitDuration:.32+i*.04+j*.02,zIndex:10+j,...(k==='disjoint'?{clipWindow:j===2?{start:3,end:6}:{start:0,end:2.6}}:{}),...(hand&&j<3?{manualFields:['x']}:{})});
  })};
 })});
 const objectTitles:Record<Mode,string>={row:'Objects in a row every scene',column:'Objects in a column every scene',diagonal:'Objects on a diagonal every scene'};
 for(const mode of['row','column','diagonal']as const){
  const title=objectTitles[mode];
  assert.ok(reviewProject(makeObjects(mode,'fixed')).some(i=>i.title===title),`three objects on one ${mode} behind an off-line fourth every scene is a finding`);
  assert.ok(!reviewProject(makeObjects(mode,'varied')).some(i=>i.title===title),`only a pair left on the ${mode} is ordinary composition`);
  assert.ok(!reviewProject(makeObjects(mode,i=>i%2?'varied':'fixed')).some(i=>i.title===title),`some subset ${mode} scenes are not every scene`);
  assert.ok(!reviewProject(makeObjects(mode,'accent')).some(i=>i.title===title),`a small accent completing the subset ${mode} is layering`);
  assert.ok(!reviewProject(makeObjects(mode,'setting')).some(i=>i.title===title),`a setting plane in the subset ${mode} is the ground`);
  assert.ok(!reviewProject(makeObjects(mode,'disjoint')).some(i=>i.title===title),`subset layers that never share the screen have no ${mode} between them`);
  assert.ok(!reviewProject(makeObjects(mode,'pair')).some(i=>i.title===title),`two objects and an off-line third are not a ${mode} template`);
  assert.ok(!reviewProject(makeObjects(mode,'fixed',true)).some(i=>i.title===title),'her hand-placed aligned cast is her choice');
 }
 // Typography plus two objects on the line, a third comparable object
 // off it: the words still complete the template.
 type Channel='headline'|'eyebrow'|'support';
 const makeType=(channel:Channel,mode:Mode,kind:Kind|((i:number)=>Kind),hand=false):VideoProject=>({...project([]),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:names.map((ns,i)=>{
  const k=typeof kind==='function'?kind(i):kind;
  const centres=[...aligned(mode,i),offLine(mode,i)];
  if(k==='varied'){const c=centres[0];centres[0]=mode==='row'?[c[0],c[1]+(i%2?22:-22)]:mode==='column'?[c[0]+(i%2?22:-22),c[1]]:[c[0],c[1]+(i%2?-22:22)];}
  const[typeW,typeH]=channel==='headline'?[30,10]:channel==='eyebrow'?[24,6]:[30,8];
  const[tcx,tcy]=centres[0];
  const type=layer({id:'type'+i,type:channel==='headline'?'heading':'body',label:channel==='headline'?'Headline':channel==='eyebrow'?'Eyebrow':'Support line',text:ns[0],x:tcx-typeW/2,y:tcy-typeH/2,width:typeW,height:typeH,fontSize:channel==='headline'?44:28,animation:entrances[i],loopAnimation:loops[i],exitAnimation:exits[i],delay:k==='disjoint'?3:.15+i*.04,animDuration:.45+i*.05,loopSpeed:.72+i*.06,exitDuration:.32+i*.03,zIndex:20,...(k==='disjoint'?{clipWindow:{start:3,end:6}}:{}),...(hand?{manualFields:['x']}:{})});
  const count=k==='pair'?2:3;
  const used=k==='pair'?[centres[1],centres[3]]:centres.slice(1);
  const objects=ns.slice(0,count).map((n,j)=>{
   const[w0,h0]=sizes[i][j];
   const accent=k==='accent'&&j===1;
   const w=accent?10:mode==='column'?h0:mode==='diagonal'?Math.min(w0,26):w0;
   const h=accent?9:mode==='column'?w0:mode==='diagonal'?Math.min(h0,30):h0;
   const[cx,cy]=used[j];
   return layer({id:`o${i}-${j}`,type:'image',label:k==='setting'&&j===1?'Director setting: skyline'+i:'Director relation visual: '+n,x:cx-w/2,y:cy-h/2,width:w,height:h,animation:entrances[(i+j+1)%6],loopAnimation:loops[(i+j*2+1)%6],exitAnimation:exits[(i+j+1)%6],delay:k==='disjoint'?0:.3+j*.28+i*.04,animDuration:.5+i*.06+j*.04,loopSpeed:.76+i*.07+j*.05,exitDuration:.34+i*.04+j*.02,zIndex:10+j,...(k==='disjoint'?{clipWindow:{start:0,end:2.6}}:{}),...(hand?{manualFields:['x']}:{})});
  });
  return {...project([]).scenes[0],id:'s'+i,duration:5+i*.3,caption:`The ${ns[0].toLowerCase()} met the ${ns[1].toLowerCase()} near the ${ns[2].toLowerCase()}`,backgroundColor:['#1E5B4A','#2A3A63','#4d506d','#5B2A3A','#2e5348','#303d51'][i],transition:'cut' as const,elements:[type,...objects]};
 })});
 const typeTitles:Record<Channel,Record<Mode,string>>={
  headline:{row:'Typography in a row every scene',column:'Typography in a column every scene',diagonal:'Typography on a diagonal every scene'},
  eyebrow:{row:'Eyebrow in a row every scene',column:'Eyebrow in a column every scene',diagonal:'Eyebrow on a diagonal every scene'},
  support:{row:'Support text in a row every scene',column:'Support text in a column every scene',diagonal:'Support text on a diagonal every scene'},
 };
 for(const mode of['row','column','diagonal']as const){
  const title=typeTitles.headline[mode];
  assert.ok(reviewProject(makeType('headline',mode,'fixed')).some(i=>i.title===title),`headline and two objects on one ${mode} behind an off-line third every scene is a finding`);
  assert.ok(!reviewProject(makeType('headline',mode,'varied')).some(i=>i.title===title),`headline set off the object ${mode} is the design`);
  assert.ok(!reviewProject(makeType('headline',mode,i=>i%2?'varied':'fixed')).some(i=>i.title===title),`some headline subset ${mode} scenes are not every scene`);
  assert.ok(!reviewProject(makeType('headline',mode,'accent')).some(i=>i.title===title),`a small accent completing the headline subset ${mode} is layering`);
  assert.ok(!reviewProject(makeType('headline',mode,'setting')).some(i=>i.title===title),`a setting plane in the headline subset ${mode} is the ground`);
  assert.ok(!reviewProject(makeType('headline',mode,'disjoint')).some(i=>i.title===title),`headline and objects that never share the screen have no ${mode} between them`);
  assert.ok(!reviewProject(makeType('headline',mode,'pair')).some(i=>i.title===title),`headline aligned with one object beside an off-line second is ordinary composition`);
  assert.ok(!reviewProject(makeType('headline',mode,'fixed',true)).some(i=>i.title===title),'her hand-placed type and objects are her choice');
 }
 assert.ok(reviewProject(makeType('eyebrow','row','fixed')).some(i=>i.title===typeTitles.eyebrow.row),'eyebrow completing the subset row behind an off-line object is a finding');
 assert.ok(reviewProject(makeType('support','column','fixed')).some(i=>i.title===typeTitles.support.column),'support line completing the subset column behind an off-line object is a finding');
});
test('owner verdict: review sees content too faint to carry the line, not effect planes, named ghosts or her hand opacity',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:30,y:35,width:30,height:30,animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const scene=(elements:CanvasElement[])=>({...project(elements),scenes:[{...project(elements).scenes[0],duration:5,caption:'The boat crossed the wide river at dawn',backgroundColor:'#1E5B4A',elements}]});
 const faint=scene([
  obj({id:'boat',label:'Director subject visual: Boat',opacity:.12}),
  layer({id:'head',label:'Headline',text:'Wide River',x:20,y:12,width:40,height:12,opacity:.15,zIndex:12}),
 ]);
 const finding=reviewProject(faint).filter(i=>i.title==='Content too faint to see');
 assert.equal(finding.length,1,'faint subject and headline are one finding, not a bare scene');
 assert.match(finding[0].detail,/Boat at 12% opacity/);
 assert.match(finding[0].detail,/Headline at 15% opacity/);
 // Effect/setting planes sit back by design, a named ghost is a
 // meaning, and clearly seen content is not a finding.
 const designed=scene([
  obj({id:'fx',label:'Director background effect v11',type:'pattern-visual',x:-1.5,y:-1.5,width:103,height:103,opacity:.04}),
  obj({id:'ground',label:'Director setting: riverbank',x:0,y:70,width:100,height:30,opacity:.2}),
  obj({id:'ghost',label:'Director relation visual: memory ghost',x:65,y:20,width:18,height:24,opacity:.18}),
  obj({id:'boat',label:'Director subject visual: Boat',opacity:.92}),
 ]);
 assert.ok(!reviewProject(designed).some(i=>i.title==='Content too faint to see'),'faint planes and a named ghost are design');
 // Her own hand-set opacity is her choice.
 const hers=scene([obj({id:'boat',label:'Director subject visual: Boat',opacity:.12,manualFields:['opacity']})]);
 assert.ok(!reviewProject(hers).some(i=>i.title==='Content too faint to see'),'her hand-set opacity is her choice');
});
test('owner verdict: review sees typography unreadable on its real ground, not mixed or photo backdrops',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:30,y:35,width:30,height:30,animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const scene=(elements:CanvasElement[],o:Record<string,unknown>={})=>({...project(elements),scenes:[{...project(elements).scenes[0],duration:5,caption:'The boat crossed the wide river at dawn',backgroundColor:'#F7F1E4',elements,...o}]});
 const head=(o:Partial<CanvasElement>={})=>layer({id:'head',label:'Headline',text:'Wide River',x:20,y:20,width:40,height:12,color:'#FFFFFF',zIndex:10,...o});
 const svg=(fills:string[])=>'data:image/svg+xml;utf8,'+encodeURIComponent(`<svg viewBox="0 0 100 100">${fills.map(f=>`<rect width="100" height="100" fill="${f}"/>`).join('')}</svg>`);
 const backdrop=(o:Partial<CanvasElement>={})=>obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'none',fullBleed:true,zIndex:1,...o});
 const low=(p:VideoProject)=>reviewProject(p).some(i=>i.title==='Potential low contrast');
 // The covering backdrop is the ground she sees: white words on its
 // cream fills, and navy words on its navy/teal fills, do not read
 // however the hidden scene colour contrasts.
 assert.ok(low(scene([backdrop({imageUrl:svg(['#F7F1E4','#EDE4D0'])}),head()])),'white on cream backdrop fills is unreadable');
 assert.ok(low(scene([backdrop({imageUrl:svg(['#16283F','#1E5B4A'])}),head({color:'#16283F'})])),'navy on navy/teal backdrop fills is unreadable');
 assert.ok(low(scene([backdrop({bgColor:'#F7F1E4'}),head()])),'white on a cream backdrop surface is unreadable');
 // A heading bgColor is a surface channel, not a pill behind the
 // words, so it does not rescue white words on a cream scene.
 assert.ok(low(scene([head({bgColor:'#16283F'})])),'surface colour on the headline is not a ground behind it');
 // Translucent words blend toward the ground: white at 40% over a
 // deep scene no longer reads as white.
 assert.ok(low(scene([head({opacity:.4})],{backgroundColor:'#16283F'})),'blended white over deep ground is low contrast');
 // Controls: readable pairings, a mixed backdrop whose readable
 // region the words may sit on, a photo backdrop whose ground is
 // unknown, and near-opaque white over deep ground.
 assert.ok(!low(scene([backdrop({imageUrl:svg(['#16283F','#1E5B4A'])}),head()])),'white on deep backdrop reads');
 assert.ok(!low(scene([backdrop({imageUrl:svg(['#F7F1E4','#EDE4D0'])}),head({color:'#16283F'})])),'navy on cream backdrop reads');
 assert.ok(!low(scene([backdrop({imageUrl:svg(['#F7F1E4','#16283F'])}),head()])),'mixed backdrop region under the words is unknown');
 assert.ok(!low(scene([backdrop({imageUrl:'data:image/png;base64,AAAA'}),head()])),'photo backdrop ground is unknown');
 assert.ok(!low(scene([backdrop(),head()])),'backdrop with no known fill is not judged against the hidden scene');
 assert.ok(!low(scene([head({opacity:.95})],{backgroundColor:'#16283F'})),'near-opaque white over deep ground reads');
 // A backdrop stacked over the words buries them; contrast against
 // the hidden scene ground is not said twice.
 const buried=scene([head(),backdrop({zIndex:20,imageUrl:svg(['#16283F'])})]);
 assert.ok(reviewProject(buried).some(i=>i.title==='Background covers the scene'));
 assert.ok(!low(buried),'buried words are said once, not as contrast too');
});
test('owner verdict: review judges the rotated visible box, not the raw box, at the project aspect',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',x:20,y:45,width:60,height:10,animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const scene=(elements:CanvasElement[],aspectRatio:VideoProject['aspectRatio']='16:9',o:Record<string,unknown>={})=>({...project(elements),aspectRatio,showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],duration:5,caption:'The boat crossed the wide river at dawn',backgroundColor:'#1E5B4A',elements,...o}]});
 const titles=(p:VideoProject)=>reviewProject(p).map(i=>i.title);
 // Raw box inside the frame, turned upright its visible box is
 // cropped by the top and bottom edges.
 assert.ok(titles(scene([obj({id:'boat',label:'Director subject visual: Boat',rotation:90})])).includes('Outside canvas'),'rotated bar cropped by the frame is a finding');
 // Raw box spilling right, turned upright every visible corner
 // sits inside: not outside, and clear of the caption band.
 const inside=scene([obj({id:'boat',label:'Director subject visual: Boat',x:65,y:35,width:40,rotation:90})]);
 assert.ok(!titles(inside).includes('Outside canvas'),'visible box inside the frame is not outside');
 assert.ok(!titles(inside).includes('Object under caption'),'visible box clear of the caption band is not hidden by it');
 // The same bar in 9:16 is a different visible box: rotation is
 // judged at the aspect she chose, not a fixed landscape frame.
 assert.ok(!titles(scene([obj({id:'boat',label:'Director subject visual: Boat',rotation:90})],'9:16')).includes('Outside canvas'),'same bar fits the vertical frame');
 // A rotated object whose raw box sits above the caption pill
 // still crosses it with its visible end.
 assert.ok(titles(scene([obj({id:'boat',label:'Director subject visual: Boat',x:30,y:50,width:40,height:8,rotation:90})])).includes('Object under caption'),'visible end under the caption pill is hidden by it');
 // Rotated typography is judged by the words she sees: cropped
 // and at the frame edge, though its raw box sits inside.
 const head=scene([layer({id:'head',label:'Headline',text:'Wide River',x:20,y:45,width:60,height:10,rotation:90,zIndex:10})]);
 assert.ok(titles(head).includes('Outside canvas'),'rotated headline cropped by the frame is a finding');
 assert.ok(titles(head).includes('Text near edge'),'rotated headline at the frame edge is a finding');
 // Two headlines whose raw boxes never meet overlap once one is
 // turned; side-by-side unrotated type does not.
 const overlap=scene([
  layer({id:'a',label:'Headline',text:'Wide River',x:20,y:10,width:40,height:10,rotation:90,zIndex:10}),
  layer({id:'b',label:'Headline',text:'Morning Ferry',x:20,y:35,width:40,height:10,zIndex:11}),
 ]);
 assert.ok(titles(overlap).includes('Possible text overlap'),'rotated headline overlapping the next is a finding');
 const apart=scene([
  layer({id:'a',label:'Headline',text:'Wide River',x:20,y:10,width:40,height:10,zIndex:10}),
  layer({id:'b',label:'Headline',text:'Morning Ferry',x:20,y:35,width:40,height:10,zIndex:11}),
 ]);
 assert.ok(!titles(apart).includes('Possible text overlap'),'separate headlines are hierarchy, not overlap');
 // A rotated backdrop scaled so its corners stay covered is
 // full-bleed by design, and its fills are the ground the words
 // sit on; a diamond whose box spans the frame but whose corners
 // leave the frame corners bare is not a covering backdrop.
 const svg=(fills:string[])=>'data:image/svg+xml;utf8,'+encodeURIComponent(`<svg viewBox="0 0 100 100">${fills.map(f=>`<rect width="100" height="100" fill="${f}"/>`).join('')}</svg>`);
 const whiteHead=layer({id:'head',label:'Headline',text:'Wide River',x:20,y:20,width:40,height:12,color:'#FFFFFF',zIndex:10});
 const rotatedBackdrop=scene([
  obj({id:'bg',label:'Director backdrop: river',x:-21.31,y:-21.31,width:142.61,height:142.61,rotation:15,animation:'fade',loopAnimation:'none',fullBleed:true,zIndex:1,imageUrl:svg(['#F7F1E4','#EDE4D0'])}),
  whiteHead,
 ],'16:9',{backgroundColor:'#16283F'});
 assert.ok(!reviewProject(rotatedBackdrop).some(i=>i.layerId==='bg'&&i.title==='Outside canvas'),'rotated covering backdrop overscan is full-bleed design');
 assert.ok(titles(rotatedBackdrop).includes('Potential low contrast'),'white words on the rotated cream backdrop do not read');
 const diamond=scene([
  obj({id:'bg',label:'Director backdrop: river',x:5,y:5,width:90,height:90,rotation:45,animation:'fade',loopAnimation:'none',fullBleed:true,zIndex:1,imageUrl:svg(['#F7F1E4','#EDE4D0'])}),
  whiteHead,
 ],'16:9',{backgroundColor:'#16283F'});
 assert.ok(!titles(diamond).includes('Potential low contrast'),'diamond backdrop does not cover the frame corners, so it is not the ground');
});
test('owner verdict: review sees a rotated long thin subject as content, not a small accent',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const scene=(elements:CanvasElement[])=>({...project(elements),scenes:[{...project(elements).scenes[0],duration:5,caption:'The mast rose over the wide river at dawn today',backgroundColor:'#1E5B4A',elements}]});
 const titles=(p:VideoProject)=>reviewProject(p).map(i=>i.title);
 // A diagonal mast spans both axes on screen though its raw box
 // is narrow on one: at ghost opacity it is faint content, not a
 // small accent the review may skip.
 const faint=scene([obj({id:'mast',label:'Director subject visual: Mast',x:48,y:28,width:4,height:44,rotation:45,opacity:.12})]);
 assert.ok(titles(faint).includes('Content too faint to see'),'faint diagonal subject is content too faint to carry the line');
 // The same mast unrotated is a thin line accent, and a small
 // rotated buoy is still small: neither is faint content.
 const thin=scene([obj({id:'mast',label:'Director subject visual: Mast',x:48,y:28,width:4,height:44,opacity:.12})]);
 assert.ok(!titles(thin).includes('Content too faint to see'),'thin unrotated line is accent layering');
 const small=scene([obj({id:'buoy',label:'Director subject visual: Buoy',x:45,y:45,width:6,height:6,rotation:45,opacity:.12})]);
 assert.ok(!titles(small).includes('Content too faint to see'),'small rotated accent is still small');
 // Three diagonal objects landing in one instant are a dump, not
 // three accents arriving together; staggered, they evolve.
 const dump=scene([0,1,2].map(i=>obj({id:'m'+i,label:'Director subject visual: Mast'+i,x:15+i*30,y:35,width:6,height:30,rotation:45,delay:.5})));
 assert.ok(titles(dump).includes('All layers arrive at once'),'diagonal cast dumped in one instant is a finding');
 const accents=scene([0,1,2].map(i=>obj({id:'m'+i,label:'Director subject visual: Mast'+i,x:15+i*30,y:35,width:6,height:30,delay:.5})));
 assert.ok(!titles(accents).includes('All layers arrive at once'),'thin unrotated accents arriving together are layering');
 const staggered=scene([0,1,2].map(i=>obj({id:'m'+i,label:'Director subject visual: Mast'+i,x:15+i*30,y:35,width:6,height:30,rotation:45,delay:.4+i*.9})));
 assert.ok(!titles(staggered).includes('All layers arrive at once'),'diagonal cast arriving on its words evolves inside the line');
});
test('owner verdict: project template review counts a diagonal cast, not only per-scene review',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',animation:'slide-up',loopAnimation:'none',zIndex:10,...o});
 const caps=['The mast and the sail crossed the wide river at dawn','Women and children gathered beside the old ferry ghat today','Farmers and traders opened stalls along the narrow market lane','Boats and nets waited under the tall bridge all morning','Teachers and students crossed the field toward the school gate','Workers and drivers repaired the road beside the river bank'];
 const proj=(make:(i:number)=>CanvasElement[]):VideoProject=>({...project([]),scenes:caps.map((caption,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption,backgroundColor:'#1E5B4A',elements:make(i)}))});
 const titles=(p:VideoProject)=>reviewProject(p).map(i=>i.title);
 // One diagonal object, frozen, carrying every long joined line:
 // on screen it spans both axes, so the template findings that a
 // plain one-object video earns must not go silent just because
 // the raw box is narrow on one axis.
 const diagonal=proj(i=>[obj({id:'m'+i,label:'Director subject visual: Thing'+i,x:40,y:35,width:6,height:30,rotation:45})]);
 assert.ok(titles(diagonal).includes('Only one object every scene'),'diagonal lone object is still one object every scene');
 assert.ok(titles(diagonal).includes('No living motion in any scene'),'diagonal frozen object still sits frozen');
 // The same mast unrotated is a thin accent, not the cast.
 const thin=proj(i=>[obj({id:'m'+i,label:'Director subject visual: Thing'+i,x:40,y:35,width:6,height:30})]);
 assert.ok(!titles(thin).includes('Only one object every scene'),'thin unrotated accent is layering');
 assert.ok(!titles(thin).includes('No living motion in any scene'),'thin unrotated accent is not the frozen main object');
 // A composed diagonal cast that lives is not the template.
 const composed=proj(i=>[0,1,2].map(j=>obj({id:'m'+i+'-'+j,label:'Director subject visual: Thing'+i+'-'+j,x:12+j*30,y:30+(i%3)*8,width:6,height:30,rotation:45,loopAnimation:'float',delay:j*.8})));
 assert.ok(!titles(composed).includes('Only one object every scene'),'composed diagonal cast composes the line');
 assert.ok(!titles(composed).includes('No living motion in any scene'),'living diagonal cast lives');
});
test('owner verdict: composition bounds judge the visible box, not the raw box',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const caps=['The mast and the sail crossed the wide river at dawn','Women and children gathered beside the old ferry ghat today','Farmers and traders opened stalls along the narrow market lane','Boats and nets waited under the tall bridge all morning','Teachers and students crossed the field toward the school gate','Workers and drivers repaired the road beside the river bank'];
 const proj=(make:(i:number)=>CanvasElement[]):VideoProject=>({...project([]),scenes:caps.map((caption,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption,backgroundColor:'#1E5B4A',elements:make(i)}))});
 const titles=(p:VideoProject)=>reviewProject(p).map(i=>i.title);
 // Two upright bars are a thin column in the centre on screen,
 // though their raw boxes form a wide band across the middle:
 // the column and the centre strip are the findings, not a band.
 const column=proj(i=>[0,1].map(j=>obj({id:'b'+i+j,label:'Director subject visual: Bar'+i+j,x:20+j*24,y:46,width:36,height:8,rotation:90,delay:j*.8})));
 assert.ok(titles(column).includes('Content in a thin column every scene'),'upright bars are a visible column');
 assert.ok(titles(column).includes('Content in a centre strip every scene'),'upright bars leave both sides bare');
 assert.ok(!titles(column).includes('Content in a thin band every scene'),'upright bars are not a horizontal band');
 // The same bars flat really are the band, and upright bars wide
 // apart use the width, so neither squeeze is a finding.
 const band=proj(i=>[0,1].map(j=>obj({id:'b'+i+j,label:'Director subject visual: Bar'+i+j,x:20+j*24,y:46,width:36,height:8,delay:j*.8})));
 assert.ok(titles(band).includes('Content in a thin band every scene'),'flat bars are the band');
 assert.ok(!titles(band).includes('Content in a thin column every scene'),'flat bars are not a column');
 const wide=proj(i=>[0,1].map(j=>obj({id:'b'+i+j,label:'Director subject visual: Bar'+i+j,x:2+j*60,y:46,width:36,height:8,rotation:90,delay:j*.8})));
 assert.ok(!titles(wide).includes('Content in a thin band every scene'),'upright bars wide apart are not a band');
 assert.ok(!titles(wide).includes('Content in a thin column every scene'),'upright bars wide apart use the width');
 // A subject turned upright reaches the upper frame though its
 // raw box sits low; a subject whose visible box sits low is
 // low though its raw box starts in the upper half.
 const reachesUp=proj(i=>[obj({id:'b'+i,label:'Director subject visual: Bar'+i,x:32,y:55,width:36,height:10,rotation:90})]);
 assert.ok(!titles(reachesUp).includes('Content sits low every scene'),'visible box reaching up is not sitting low');
 const sitsLow=proj(i=>[obj({id:'b'+i,label:'Director subject visual: Bar'+i,x:47,y:42,width:6,height:34,rotation:90})]);
 assert.ok(titles(sitsLow).includes('Content sits low every scene'),'visible box in the lower half sits low');
 // Diagonal objects whose raw boxes never meet half-cover each
 // other on screen; upright bars whose raw boxes half-cover are
 // apart on screen.
 const diagOverlap=proj(i=>[0,1].map(j=>obj({id:'b'+i+j,label:'Director subject visual: Mast'+i+j,x:44+j*8,y:35,width:6,height:30,rotation:45,delay:j*.8})));
 assert.ok(titles(diagOverlap).includes('Objects overlap every scene'),'diagonal pair half-covering on screen overlaps');
 const apartVisible=proj(i=>[0,1].map(j=>obj({id:'b'+i+j,label:'Director subject visual: Bar'+i+j,x:20+j*18,y:46,width:36,height:8,rotation:90,delay:j*.8})));
 assert.ok(!titles(apartVisible).includes('Objects overlap every scene'),'upright bars apart on screen do not overlap');
});
test('owner verdict: diagonal companion ranks by visible extent, not raw area',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',animation:'slide-up',loopAnimation:'float',zIndex:10,...o});
 const caps=['The mast and the sail crossed the wide river at dawn','Women and children gathered beside the old ferry ghat today','Farmers and traders opened stalls along the narrow market lane','Boats and nets waited under the tall bridge all morning','Teachers and students crossed the field toward the school gate','Workers and drivers repaired the road beside the river bank'];
 const proj=(make:(i:number)=>CanvasElement[]):VideoProject=>({...project([]),scenes:caps.map((caption,i)=>({...project([]).scenes[0],id:'s'+i,duration:5,caption,backgroundColor:'#1E5B4A',elements:make(i)}))});
 const titles=(p:VideoProject)=>reviewProject(p).map(i=>i.title);
 // A diagonal companion spans both axes on screen though its raw
 // area is a fifth of the main object's: its fixed slot and fixed
 // scale are the same template the plain companion earns findings
 // for, not a small accent beside the subject.
 const diag=proj(i=>[obj({id:'m'+i,label:'Director subject visual: Main'+i,x:10+i*4,y:30,width:30,height:30}),obj({id:'c'+i,label:'Director subject visual: Mast'+i,x:48+i*4,y:30,width:6,height:30,rotation:45,delay:.8})]);
 assert.ok(titles(diag).includes('Same companion placement every scene'),'diagonal companion fixed slot is a finding');
 assert.ok(titles(diag).includes('Same companion scale every scene'),'diagonal companion fixed scale is a finding');
 // The same mast unrotated really is a thin accent.
 const thin=proj(i=>[obj({id:'m'+i,label:'Director subject visual: Main'+i,x:10+i*4,y:30,width:30,height:30}),obj({id:'c'+i,label:'Director subject visual: Mast'+i,x:48+i*4,y:30,width:6,height:30,delay:.8})]);
 assert.ok(!titles(thin).includes('Same companion placement every scene'),'thin unrotated accent slot is layering');
 assert.ok(!titles(thin).includes('Same companion scale every scene'),'thin unrotated accent scale is layering');
 // A diagonal companion placed as each line relates it is composition.
 const varied=proj(i=>[obj({id:'m'+i,label:'Director subject visual: Main'+i,x:35,y:30,width:30,height:30}),obj({id:'c'+i,label:'Director subject visual: Mast'+i,x:[70,5,70,5,38,38][i],y:[30,30,5,55,5,60][i],width:6,height:30,rotation:45,delay:.8})]);
 assert.ok(!titles(varied).includes('Same companion placement every scene'),'varied diagonal companion placement composes');
});
