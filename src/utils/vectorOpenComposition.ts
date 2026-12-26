import type {VectorGradient,VectorGraphic,VectorNode,VectorPath} from './vectorForge';
import {generatedArtworkFootprint} from './vectorComposition';
import {outlineVectorStroke} from './vectorStrokeOutline';
import type {VectorDrawingDirection,VectorPartDirection} from './vectorDirectedDrawing';

/**
 * Transparent, editable procedural illustration from a compositional description
 * rather than a subject catalog. A semantic object label is never itself a
 * geometric instruction. An unknown subject needs a structural description;
 * unsupported ambiguous descriptions abstain rather than drawing a stock icon.
 */
type Form = 'dome'|'ring'|'leaf'|'spire'|'terrace'|'vessel'|'pipe'|'panel'|'gear'|'arch'|'wing'|'ribbon'|'disc'|'beam'|'petal'|'capsule'|'custom';
type Relation = 'center'|'above'|'below'|'left'|'right'|'inside'|'around'|'either-side'|'over'|'behind'|'in-front'|'resting-on';
type Material='metal'|'glass'|'ceramic'|'organic'|'matte';
type LightDirection='upper-left'|'upper-right'|'lower-left'|'lower-right';
const MATERIALS:readonly Material[]=['metal','glass','ceramic','organic','matte'];
const LIGHT_ANGLES:Record<LightDirection,number>={'upper-left':45,'upper-right':135,'lower-left':315,'lower-right':225};
type Point = [number,number];
type Box = {x:number;y:number;w:number;h:number};
export type OpenVectorPart = {
  id:string; label:string; form:Form; color:string;
  target?:string; relation:Relation; count?:number;
  width?:number; height?:number; angle?:number; material?:Material; radial?:boolean;
  /** Internal structural joint: directional parts can be physically attached.
   * Ordinary spatial relations retain their separation by default. */
  attachment?:'joined';
  /** Arbitrary user-specified editable local contours in 0…100 coordinates. */
  custom?:{nodes:VectorNode[];closed:boolean;fill?:string;stroke?:string;width?:number}[];
};
export type OpenVectorBlueprint = {version:1;title:string;parts:OpenVectorPart[];lighting?:LightDirection};
export type OpenVectorResult = {ok:true;blueprint:OpenVectorBlueprint;direction:VectorDrawingDirection;semanticFidelity:{status:'structure-only'|'partial';issues:string[];visualRecognition:'not-assessed'}}|{ok:false;reason:string};
const FORMS:readonly Form[]=['dome','ring','leaf','spire','terrace','vessel','pipe','panel','gear','arch','wing','ribbon','disc','beam','petal','capsule','custom'];
const RELATIONS:readonly Relation[]=['center','above','below','left','right','inside','around','either-side','over','behind','in-front','resting-on'];
const HEX=/^#[0-9a-f]{6}$/i, ID=/^[a-z][a-z0-9-]{0,40}$/;
const colors:Record<string,string>={
  teal:'#319e98',turquoise:'#2caaac',navy:'#233b55',blue:'#527fa8',coral:'#de7263',red:'#c4515b',
  mint:'#94c9ad',green:'#5c967d',gold:'#d4ae62',copper:'#c3865b',orange:'#db925f',
  purple:'#8c78ad',violet:'#8b79b0',cream:'#f2e6cf',white:'#f1eee7',silver:'#9baeba',
  black:'#2a3343',grey:'#7f8994',gray:'#7f8994',pink:'#d7859d',yellow:'#dbb75e',brown:'#9b735e',
};
const ALIASES:Record<string,string>={
  'গম্বুজ':'dome','বলয়':'ring','রিং':'ring','পাতা':'leaf','স্তম্ভ':'spire','ধাপ':'terrace','পাত্র':'vessel','নল':'pipe','প্যানেল':'panel','গিয়ার':'gear','খিলান':'arch','ডানা':'wing','ফিতা':'ribbon','বৃত্ত':'disc','পাপড়ি':'petal',
  'गुंबद':'dome','वलय':'ring','पत्ती':'leaf','मीनार':'spire','सीढ़ी':'terrace','पात्र':'vessel','नली':'pipe','पैनल':'panel','गियर':'gear','मेहराब':'arch','पंख':'wing','फीता':'ribbon','वृत्त':'disc','पंखुड़ी':'petal',
  'নীল':'blue','সবুজ':'green','লাল':'red','সোনালি':'gold','তামা':'copper','গোলাপি':'pink','সাদা':'white','হলুদ':'yellow',
  'नीला':'blue','हरा':'green','लाल':'red','सुनहरा':'gold','तांबा':'copper','गुलाबी':'pink','सफेद':'white','पीला':'yellow',
  'ভিতরে':'inside','উপরে':'above','নিচে':'below','চারপাশে':'around','বামে':'left of','ডানে':'right of',
  'अंदर':'inside','ऊपर':'above','नीचे':'below','चारों ओर':'around','बाईं ओर':'left of','दाईं ओर':'right of',
  'পিছনে':'behind','সামনে':'in front of','উপর বসানো':'resting on','पीछे':'behind','सामने':'in front of','पर रखा':'resting on',
  'ধাতব':'metal','কাচের':'glass','মাটির':'ceramic','জৈব':'organic','ম্যাট':'matte','বিকিরিত':'radial',
  'धातु':'metal','कांच':'glass','मिट्टी':'ceramic','जैविक':'organic','मैट':'matte','रेडियल':'radial',
  'আলো':'lighting','উপর-ডান':'upper-right','উপর-বাম':'upper-left','নিচ-ডান':'lower-right','নিচ-বাম':'lower-left',
  'रोशनी':'lighting','ऊपर-दाएं':'upper-right','ऊपर-बाएं':'upper-left','नीचे-दाएं':'lower-right','नीचे-बाएं':'lower-left',
  'নামে':'named' ,'নামক':'named','दोनों ओर':'on either side of','नामक':'named','দুই পাশে':'on either side of',
};
const PLURALS:Record<string,Form>={domes:'dome',rings:'ring',leaves:'leaf',leafs:'leaf',spires:'spire',terraces:'terrace',vessels:'vessel',pipes:'pipe',panels:'panel',gears:'gear',arches:'arch',wings:'wing',ribbons:'ribbon',discs:'disc',beams:'beam',petals:'petal',capsules:'capsule'};
const words:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,'এক':1,'দুই':2,'তিন':3,'চার':4,'পাঁচ':5,'ছয়':6,'एक':1,'दो':2,'तीन':3,'चार':4,'पांच':5,'छह':6};
const DEFAULTS:Record<Form,[number,number]>={dome:[320,220],ring:[400,200],leaf:[90,145],spire:[90,200],terrace:[400,110],vessel:[240,280],pipe:[120,225],panel:[140,155],gear:[160,160],arch:[220,210],wing:[210,150],ribbon:[250,90],disc:[125,125],beam:[220,65],petal:[90,150],capsule:[140,185],custom:[180,180]};
const norm=(s:string)=>s.normalize('NFKC').trim().toLowerCase().replace(/[\u200b-\u200d]/g,'').replace(/[০-৯०-९]/gu,ch=>String(ch.charCodeAt(0)-(ch.charCodeAt(0)>=0x09e6?0x09e6:0x0966)));
const escape=(s:string)=>s.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');
const wordmatch=(text:string,word:string)=>new RegExp('(^|[^\\p{L}\\p{N}-])'+escape(word)+'(?=$|[^\\p{L}\\p{N}-])','u').test(text);
const titlecase=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
const palette=['#319e98','#d4ae62','#233b55','#de7263','#94c9ad','#8c78ad'];
const near=(a:number,b:number,tol=1e-6)=>Math.abs(a-b)<=tol;
const mix=(color:string,other:string,k:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(color.slice(i,i+2),16)*(1-k)+parseInt(other.slice(i,i+2),16)*k).toString(16).padStart(2,'0')).join('');
const shade=(c:string)=>mix(c,'#243446',.28), light=(c:string)=>mix(c,'#faf0d8',.47);
function finite(value:unknown,lo:number,hi:number):value is number{return typeof value==='number'&&Number.isFinite(value)&&value>=lo&&value<=hi}
function formOf(s:string):Form|undefined {
  for(const form of FORMS) if(form!=='custom'&&wordmatch(s,form))return form;
  return Object.entries(PLURALS).find(([word])=>wordmatch(s,word))?.[1];
}
/** Parse deliberate prose structural clauses. The title may be literally any
 * subject. The first form is the root; every later form must explicitly locate
 * itself relative to an earlier named part. No implicit unknown-subject shapes. */
/** Only explicit structural briefs enter the new grammar. A traditional
 * prompt such as 'a camera made of metal' keeps the existing catalogue path. */
export function requestsOpenVectorComposition(prompt:string):boolean{
  const marker=/\b(?:composed (?:of|from)|consisting of|built (?:from|with)|made (?:of|from)|compose:)\b|গঠিত|দিয়ে তৈরি|से बना|से बनी/iu;
  const relation=/\b(?:above|below|inside|within|around|over|left of|right of|on either side of|on both sides of|behind|in front of|resting on)\b|পিছনে|সামনে|উপর বসানো|पीछे|सामने|पर रखा|ভিতরে|উপরে|নিচে|চারপাশে|বামে|ডানে|अंदर|ऊपर|नीचे|चारों ओर|बाईं ओर|दाईं ओर/iu;
  if(marker.test(prompt)&&(/[;,]/u.test(prompt)||relation.test(prompt)||/compose:/iu.test(prompt)))return true;
  // Natural "with" brief opts into composition ONLY with an explicit named
  // structural root, multiple clauses and a spatial relation. Ordinary
  // catalogue prompts (dog with a collar) continue through the old parser.
  return /\bwith\b/iu.test(prompt)&&/\bnamed\s+[\p{L}\p{M}\p{N} -]+[;,]/iu.test(prompt)&&relation.test(prompt);
}
export function parseOpenVectorPrompt(prompt:string):OpenVectorBlueprint {
  const original=prompt.normalize('NFKC').trim();
  if(!original||original.length>6000)throw Error('Provide a bounded structural description.');
  const marker=/\b(?:composed (?:of|from)|consisting of|built (?:from|with)|made (?:of|from)|with|compose:)\b|(?:গঠিত|দিয়ে তৈরি|से बना|से बनी)/iu.exec(original);
  if(!marker)throw Error('Describe the new object using "composed of" and named editable parts with relative positions.');
  const title=original.slice(0,marker.index).replace(/^(?:make|create|draw|illustrate|design|compose)\s+(?:an?\s+|the\s+)?/i,'').trim().replace(/[:,-]+$/,'').trim();
  if(!title||title.length>100)throw Error('Give the illustration a short object name.');
  let source=norm(original.slice(marker.index+marker[0].length));
  for(const [from,to] of Object.entries(ALIASES).sort((a,b)=>b[0].length-a[0].length))
    source=source.replaceAll(from,to);
  let lighting:LightDirection|undefined;
  const lightingClause=/[;,]\s*lighting\s*:\s*([^;,]+)\s*$/u.exec(source);
  if(lightingClause){
    const direction=lightingClause[1].trim().replace(/\s+/g,'-') as LightDirection;
    if(!Object.prototype.hasOwnProperty.call(LIGHT_ANGLES,direction))throw Error('Lighting must be upper-left, upper-right, lower-left or lower-right.');
    lighting=direction;source=source.slice(0,lightingClause.index);
  }
  const clauses=source.split(/\s*;\s*|\s*,\s*|\s+and\s+(?=(?:(?:one|two|three|four|five|six|\d+)\s+)?(?:a |an |the )?(?:[a-z]+\s+)?(?:dome|ring|leaf|leaves|spire|terrace|vessel|pipe|panel|gear|arch|wing|ribbon|disc|beam|petal|capsule)s?\b)/u).map(s=>s.trim().replace(/^(?:and|with)\s+/,'')).filter(Boolean);
  if(clauses.length<2||clauses.length>12)throw Error('Use 2–12 clauses, separated by semicolons, with one independently positioned form in each.');
  const parts:OpenVectorPart[]=[];
  for(let index=0;index<clauses.length;index++){
    const clause=clauses[index];
    const match=/\b(on either side of|on both sides of|either side of|left of|right of|above|below|inside|within|around|over|on top of|behind|in front of|resting on)\b/u.exec(clause);
    const rawPartText=(match?clause.slice(0,match.index):clause).trim();
    const attachment=/\b(?:attached|joined)\s*(?:to\s*(?:the)?)?$/u.test(rawPartText)?'joined' as const:undefined;
    const partText=attachment?rawPartText.replace(/\b(?:attached|joined)\s*(?:to\s*(?:the)?)?$/u,'').trim():rawPartText;
    const labelMatch=/\b(?:named|as|called)\s+([\p{L}\p{M}\p{N} -]+)$/u.exec(partText);
    const descriptor=labelMatch?partText.slice(0,labelMatch.index):partText;
    const form=formOf(descriptor);
    if(!form)throw Error('Unsupported structural form in clause: '+descriptor.slice(0,90));
    if(index>0&&!match)throw Error('Locate each new part relative to an earlier named part: '+partText.slice(0,90));
    if(index===0&&match)throw Error('Start with the root form before placing related parts.');
    const label=(labelMatch?.[1]??form).trim(), id='part-'+(index+1);
    const material=MATERIALS.find(m=>wordmatch(descriptor,m));
    const radial=wordmatch(descriptor,'radial')||wordmatch(descriptor,'outward');
    if(parts.some(p=>norm(p.label)===norm(label)))throw Error('Give repeated form types distinct names (e.g. "panel named side panel").');
    const countMatch=descriptor.split(/\s+/).find(w=>words[w]!==undefined||/^\d+$/.test(w));
    let count=countMatch?words[countMatch]??Number(countMatch):1;
    const color=descriptor.match(/#[0-9a-f]{6}\b/i)?.[0]??Object.entries(colors).find(([word])=>wordmatch(descriptor,word))?.[1]??palette[index%palette.length];
    const relation:Relation=match?/either side|both sides/i.test(match[0])?'either-side':match[0]==='left of'?'left':match[0]==='right of'?'right':match[0]==='within'?'inside':match[0]==='on top of'?'above':match[0]==='in front of'?'in-front':match[0]==='resting on'?'resting-on':match[0] as Relation:'center';
    if(relation==='either-side'&&!countMatch)count=2;
    const targetText=match?clause.slice(match.index+match[0].length).replace(/^(?:the|a|an)\s+/,'').trim().replace(/[.。]$/,''):'';
    const target=match?parts.filter(p=>norm(p.label)===targetText||p.form===targetText):[];
    if(match&&target.length!==1)throw Error('Relative target must name one earlier part: '+targetText.slice(0,90));
    let [width,height]=DEFAULTS[form];
    if(/\bwide\b/.test(descriptor))width*=1.25;
    if(/\btall\b/.test(descriptor))height*=1.25;
    if(/\bsmall\b/.test(descriptor)){width*=.72;height*=.72;}
    if(/\blarge\b/.test(descriptor)){width*=1.2;height*=1.2;}
    parts.push({id,label,form,color,relation,count,width,height,...(material?{material}:{}),...(radial?{radial:true}:{}),...(attachment?{attachment}:{}),...(target[0]?{target:target[0].id}:{})});
  }
  return {version:1,title,parts,...(lighting?{lighting}:{})};
}
function validateBlueprint(bp:OpenVectorBlueprint){
  if(!bp||bp.version!==1||typeof bp.title!=='string'||!bp.title.trim()||bp.title.length>100||!Array.isArray(bp.parts)||bp.parts.length<2||bp.parts.length>12)
    throw Error('Composition needs 2–12 named parts.');
  if(bp.lighting!==undefined&&!Object.prototype.hasOwnProperty.call(LIGHT_ANGLES,bp.lighting))throw Error('Invalid lighting direction.');
  const ids=new Set<string>();const labels=new Set<string>();
  for(const [index,p] of bp.parts.entries()){
    if(!p||!ID.test(p.id)||ids.has(p.id)||typeof p.label!=='string'||!p.label.trim()||p.label.length>50||labels.has(norm(p.label))||!FORMS.includes(p.form)||!HEX.test(p.color)||!RELATIONS.includes(p.relation))
      throw Error('Invalid or duplicate structural part.');
    if(!Number.isInteger(p.count??1)||!finite(p.count??1,1,6)||p.width!==undefined&&!finite(p.width,20,600)||p.height!==undefined&&!finite(p.height,20,600)||p.angle!==undefined&&!finite(p.angle,-180,180))
      throw Error('Invalid part size, rotation or repetition count.');
    if(p.material!==undefined&&!MATERIALS.includes(p.material)||p.radial!==undefined&&typeof p.radial!=='boolean'||p.radial&&(p.relation!=='around'||(p.count??1)<2))
      throw Error('Radial orientation needs two or more surrounding parts; material must be supported.');
    if(index===0&&(p.relation!=='center'||p.target!==undefined||(p.count??1)!==1)||index>0&&(p.relation==='center'||!p.target||!ids.has(p.target))||p.relation==='either-side'&&(p.count??1)!==2)
      throw Error('A composition has one root and each following part addresses an earlier part; either-side needs two copies.');
    if(p.attachment!==undefined&&(p.attachment!=='joined'||!['above','below','left','right','either-side'].includes(p.relation)))throw Error('A structural attachment needs a directional relationship.');
    if(p.form==='custom'){
      if(!Array.isArray(p.custom)||p.custom.length<1||p.custom.length>12)throw Error('Custom part needs 1–12 authored contours.');
      for(const path of p.custom){
        if(typeof path.closed!=='boolean'||!Array.isArray(path.nodes)||path.nodes.length<(path.closed?3:2)||path.nodes.length>100||path.fill!==undefined&&path.fill!=='none'&&!HEX.test(path.fill)||path.stroke!==undefined&&path.stroke!=='none'&&!HEX.test(path.stroke)||path.width!==undefined&&!finite(path.width,0,15))throw Error('Invalid authored contour.');
        for(const n of path.nodes)if(!finite(n.x,0,100)||!finite(n.y,0,100)||[n.in,n.out].some(h=>h!==undefined&&(!Array.isArray(h)||h.length!==2||!h.every(v=>finite(v,0,100)))))throw Error('Custom nodes/handles must remain local to their form.');
      }
    }
    ids.add(p.id);labels.add(norm(p.label));
  }
}
type LocalPath={name:string;nodes:VectorNode[];closed:boolean;fill:string;stroke:string;width:number;contours?:VectorNode[][]};
const n=(x:number,y:number,inn?:Point,out?:Point):VectorNode=>({x,y,...(inn?{in:inn}:{}),...(out?{out}: {})});
const poly=(points:Point[])=>points.map(([x,y])=>n(x,y));
const ellipse=(cx:number,cy:number,rx:number,ry:number):VectorNode[]=>{
  const k=.5522847498;
  return [n(cx+rx,cy,[cx+rx,cy-k*ry],[cx+rx,cy+k*ry]),n(cx,cy+ry,[cx+k*rx,cy+ry],[cx-k*rx,cy+ry]),n(cx-rx,cy,[cx-rx,cy+k*ry],[cx-rx,cy-k*ry]),n(cx,cy-ry,[cx-k*rx,cy-ry],[cx+k*rx,cy-ry])];
};
const rect=(x:number,y:number,w:number,h:number)=>poly([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
const fill=(name:string,nodes:VectorNode[],color:string,contours?:VectorNode[][]):LocalPath=>({name,nodes,closed:true,fill:color,stroke:'none',width:0,...(contours?{contours}:{})});
const line=(name:string,nodes:VectorNode[],color:string,width:number):LocalPath=>({name,nodes,closed:false,fill:'none',stroke:color,width});
/** Reusable geometric morphology, not subject-specific recipes. Each form
 * supports arbitrary placement/scale/angle/repetition/palette. No backdrop. */
function drawForm(part:OpenVectorPart):LocalPath[]{
  const c=part.color,s=shade(c),l=light(c),ink=mix(c,'#243446',.52);
  switch(part.form){
    case 'dome': return [
      fill('curved shell',[n(4,88,[0,88],[4,37]),n(50,6,[21,6],[79,6]),n(96,88,[96,37],[100,88]),n(96,95),n(4,95)],c),
      fill('shade crescent',[n(50,6,[50,6],[79,6]),n(96,88,[96,37]),n(96,95),n(76,95,[74,92],[74,72]),n(50,6,[73,17])],s),
      line('glass rib',[n(28,84,undefined,[27,42]),n(49,15,[38,16],[60,16]),n(72,84,[73,42])],l,2.7),
      line('rim seam',[n(7,88),n(93,88)],ink,2.4),
      fill('rim',rect(3,91,94,7),s),
    ];
    case 'ring': return [
      fill('annular body',ellipse(50,50,49,47),c,[ellipse(50,50,33,29)]),
      fill('outer lower lip',[n(1,49,undefined,[1,77]),n(50,97,[22,97],[78,97]),n(99,49,[99,77]),n(88,62),n(50,85,[72,85],[28,85]),n(12,62)],s),
      line('upper reflected edge',[n(8,44,undefined,[12,24]),n(51,9,[30,9],[75,9]),n(92,44,[88,24])],l,3.1),
    ];
    case 'leaf': case 'petal': return [
      fill('organic blade',[n(48,97,undefined,[3,70]),n(14,30,[5,43],[28,10]),n(81,3,[50,9],[93,19]),n(87,54,[99,35],[75,83])],c),
      fill('fold',[n(48,97,undefined,[61,70]),n(81,3,[73,34],[93,19]),n(87,54,[99,35],[75,83])],s),
      line('midvein',[n(48,96,undefined,[59,69]),n(81,9,[70,35])],l,2.8),
      line('branch vein',[n(61,63),n(25,35)],l,1.7),
      line('branch vein 2',[n(69,45),n(85,34)],l,1.6),
    ];
    case 'spire':return [
      fill('tapered core',poly([[43,3],[57,3],[89,94],[11,94]]),c),
      fill('side bevel',poly([[57,3],[89,94],[65,94],[55,15]]),s),
      fill('crown',poly([[40,3],[60,3],[66,16],[34,16]]),l),
      fill('foot',rect(7,91,86,7),ink),
      line('centre light',[n(45,20),n(30,83)],l,2),
    ];
    case 'terrace':return [
      fill('lower plinth',rect(2,68,96,29),s),
      fill('mid tier',poly([[10,45],[90,45],[98,68],[2,68]]),c),
      fill('upper tier',poly([[23,14],[77,14],[90,45],[10,45]]),l),
      fill('face inset',rect(16,76,68,14),c),
      line('top rim',[n(23,14),n(77,14)],ink,2.2),
      line('base seam',[n(5,70),n(95,70)],ink,1.7),
    ];
    case 'vessel':case 'capsule':return [
      fill('contoured body',[n(24,8,undefined,[18,25]),n(7,64,[5,42],[6,98]),n(50,98,[24,98],[76,98]),n(93,64,[94,98],[95,42]),n(76,8,[82,25])],c),
      fill('shaded wall',[n(62,8,undefined,[88,64]),n(62,98,[85,94],[82,98]),n(93,64,[94,98],[95,42]),n(76,8,[82,25])],s),
      fill('mouth',ellipse(50,11,27,8),ink),
      line('lip',[n(25,11,undefined,[33,20]),n(75,11,[67,20])],l,2.8),
      line('specular edge',[n(22,32,undefined,[12,48]),n(18,75,[14,61])],l,2.1),
    ];
    case 'pipe':return [
      line('curved conduit',[n(14,94,undefined,[14,70]),n(14,42,[14,65],[14,16]),n(48,14,[22,14],[78,14]),n(86,52,[86,16],[86,72])],s,9.2),
      line('conduit enamel',[n(14,94,undefined,[14,70]),n(14,42,[14,65],[14,16]),n(48,14,[22,14],[78,14]),n(86,52,[86,16],[86,72])],c,6.8),
      line('conduit highlight',[n(12,82,undefined,[12,46]),n(19,30,[13,35],[24,17]),n(46,12,[32,12])],l,1.8),
      fill('lower collar',rect(3,86,22,10),ink),fill('outlet collar',rect(75,48,22,10),ink),
    ];
    case 'panel':return [
      fill('bevel board',poly([[5,12],[86,4],[96,88],[14,96]]),s),
      fill('inset board',poly([[11,17],[80,10],[90,83],[19,90]]),c),
      fill('display inset',poly([[21,27],[73,22],[80,66],[25,72]]),ink),
      line('display glint',[n(26,30),n(72,25)],l,2.2),
      fill('first indicator',ellipse(34,80,3,3),l),fill('second indicator',ellipse(48,79,3,3),l),
    ];
    case 'gear':{
      const outline:Point[]=[];for(let i=0;i<32;i++){const phase=i%4,a=(i/32)*2*Math.PI,r=phase===0||phase===3?40:48;outline.push([50+Math.cos(a)*r,50+Math.sin(a)*r]);}
      return [fill('toothed ring',poly(outline),c,[ellipse(50,50,19,19)]),line('machined rim',[n(50,15,undefined,[69,15]),n(85,50,[85,31],[85,69]),n(50,85,[69,85])],l,2.7),fill('hub inner rim',ellipse(50,50,24,24),s,[ellipse(50,50,19,19)])];
    }
    case 'arch': return [
      fill('arch masonry',[n(4,96),n(4,46,undefined,[4,14]),n(50,4,[20,4],[80,4]),n(96,46,[96,14]),n(96,96),n(75,96),n(75,46,undefined,[75,28]),n(50,24,[68,24],[32,24]),n(25,46,[25,28]),n(25,96)],c),
      fill('left footing',rect(1,89,28,8),s),fill('right footing',rect(72,89,27,8),s),
      line('outer stone seam',[n(11,46,undefined,[11,17]),n(50,12,[24,12],[76,12]),n(89,46,[89,17])],l,2.8),
    ];
    case 'wing':return [
      fill('swept membrane',[n(3,68,undefined,[20,6]),n(95,5,[72,4],[97,40]),n(68,61,[88,46],[68,80]),n(32,89,[52,75],[18,92])],c),
      fill('fold shadow',[n(3,68,undefined,[43,53]),n(95,5,[71,24],[97,40]),n(68,61,[88,46],[68,80]),n(32,89,[52,75],[18,92])],s),
      line('leading spar',[n(5,67,undefined,[40,18]),n(93,6,[71,8])],l,3.5),
      line('vein',[n(15,70,undefined,[35,59]),n(65,50,[49,53])],l,2),
      line('vein two',[n(32,77),n(70,60)],l,1.8),
    ];
    case 'ribbon':return [
      fill('flowing fabric',[n(2,29,undefined,[30,2]),n(52,29,[36,6],[75,52]),n(98,15,[85,41]),n(98,57,undefined,[78,94]),n(48,74,[64,94],[24,52]),n(2,70,[15,49])],c),
      fill('recessed fold',[n(52,29,undefined,[72,49]),n(78,39,[65,43],[71,72]),n(48,74,[64,94],[24,52]),n(27,49,[37,66])],s),
      line('fabric rim',[n(5,31,undefined,[27,8]),n(51,32,[36,9])],l,2.4),
    ];
    case 'disc':return [
      fill('disc body',ellipse(50,50,48,48),c),
      fill('lower crescent',[n(11,70,undefined,[30,88]),n(72,86,[51,95],[90,78]),n(97,49,[97,65],[98,78]),n(50,98,[84,98],[16,98]),n(3,49,[2,78],[1,56])],s),
      line('etched ring',[n(15,44,undefined,[17,23]),n(50,14,[31,14],[65,14]),n(85,44,[83,24])],l,2.7),
      fill('central medallion',ellipse(50,48,11,11),l),
    ];
    case 'beam':return [
      fill('long beam',poly([[0,18],[85,8],[100,37],[100,77],[14,93],[0,66]]),c),
      fill('visible face',poly([[0,66],[14,93],[100,77],[100,37],[14,54]]),s),
      fill('upper bevel',poly([[0,18],[85,8],[100,37],[14,54]]),l),
      line('fastener seam',[n(14,54),n(14,93)],ink,2.3),
    ];
    case 'custom':return (part.custom??[]).map((p,i)=>({...p,name:'authored contour '+(i+1),fill:p.closed?p.fill??c:'none',stroke:p.stroke??(p.closed?'none':s),width:p.width??(p.closed?0:2.5)}));
  }
}
/** Reusable material finish in native editable gradient stops. A gradient
 * refers to the actual part colour, never a catalogue-specific palette. */
function materialGradient(part:OpenVectorPart,lightDirection:LightDirection|undefined,path:LocalPath):VectorGradient|undefined{
 if((!part.material&&!lightDirection)||!path.closed||path.fill.toLowerCase()!==part.color.toLowerCase())return;
 const c=part.color,material=part.material??'matte',angle=LIGHT_ANGLES[lightDirection??'upper-left'];
 const highlight=(k:number)=>mix(c,'#faf3de',k),shadow=(k:number)=>mix(c,'#243447',k);
 switch(material){
  case 'metal':return {kind:'linear',angle,stops:[{offset:0,color:shadow(.25)},{offset:.16,color:highlight(.65)},{offset:.31,color:c},{offset:.56,color:shadow(.36)},{offset:.77,color:highlight(.34)},{offset:1,color:shadow(.46)}]};
  case 'glass':return {kind:'linear',angle,stops:[{offset:0,color:highlight(.64),opacity:.94},{offset:.24,color:highlight(.24),opacity:.62},{offset:.48,color:c,opacity:.52},{offset:.78,color:shadow(.11),opacity:.72},{offset:1,color:shadow(.32),opacity:.96}]};
  case 'ceramic':return {kind:'linear',angle,stops:[{offset:0,color:highlight(.45)},{offset:.38,color:c},{offset:.73,color:shadow(.13)},{offset:1,color:shadow(.32)}]};
  case 'organic':return {kind:'linear',angle,stops:[{offset:0,color:highlight(.47)},{offset:.48,color:c},{offset:.82,color:shadow(.22)},{offset:1,color:shadow(.40)}]};
  case 'matte':return {kind:'linear',angle,stops:[{offset:0,color:highlight(.25)},{offset:.52,color:c},{offset:1,color:shadow(.25)}]};
 }
}
function styledForms(part:OpenVectorPart,lighting:LightDirection|undefined):LocalPath[]{
 const rows=drawForm(part);
 if(!part.material&&!lighting)return rows;
 // Replace heavy decorative flat crescents, not rims/veins/structural geometry.
 const replaced=new Set(['shade crescent','shaded wall','lower crescent','fold shadow','recessed fold']);
 const styled=rows.filter(p=>!replaced.has(p.name));
 // A pipe's primary enamel is an open stroke; a native fill gradient
 // cannot be put on it. Outline that actual stroke rather than faking
 // a material witness or removing the validator.
 if(part.form==='pipe'){
  const i=styled.findIndex(p=>p.name==='conduit enamel');
  if(i>=0){
   const outline=outlineVectorStroke({title:'Conduit material',paths:[styled[i]]},0).paths[0];
   styled[i]={...styled[i],nodes:outline.nodes,closed:true,fill:outline.fill,stroke:outline.stroke,width:outline.width,...(outline.contours?{contours:outline.contours}:{})};
  }
 }
 return styled;
}
type Instance={part:OpenVectorPart;copy:number;box:Box;paths:LocalPath[];depth:number;angle:number};
/** Sample the actual cubic path, not nominal form width or rotated
 * rectangle. Bounds conservatively include visible stroke thickness. */
function paintedExtent(paths:readonly LocalPath[],box:Box,angle:number){
 const points:Point[]=[];
 for(const p of paths){
  const local:Point[]=[];
  const nodes=transformNodes(p.nodes,box,angle,1,0,0);
  for(let i=0;i<nodes.length;i++){
   const a=nodes[i],b=nodes[(i+1)%nodes.length];
   local.push([a.x,a.y]);
   if(i===nodes.length-1&&!p.closed)continue;
   const u=a.out??[a.x,a.y],v=b.in??[b.x,b.y];
   for(let j=1;j<16;j++){const t=j/16,q=1-t;local.push([q*q*q*a.x+3*q*q*t*u[0]+3*q*t*t*v[0]+t*t*t*b.x,q*q*q*a.y+3*q*q*t*u[1]+3*q*t*t*v[1]+t*t*t*b.y]);}
  }
  const pad=p.stroke!=='none'?p.width*Math.min(box.w,box.h)/200:0;
  for(const q of local){points.push([q[0]-pad,q[1]-pad],[q[0]+pad,q[1]+pad]);}
 }
 return {left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))};
}
function joinIncidence(target:ReturnType<typeof paintedExtent>,part:ReturnType<typeof paintedExtent>,kind:string,overlap:number){
 if(kind==='left')return {dx:target.left-part.right+overlap,dy:(target.top+target.bottom-part.top-part.bottom)/2};
 if(kind==='right')return {dx:target.right-part.left-overlap,dy:(target.top+target.bottom-part.top-part.bottom)/2};
 if(kind==='above')return {dx:(target.left+target.right-part.left-part.right)/2,dy:target.top-part.bottom+overlap};
 return {dx:(target.left+target.right-part.left-part.right)/2,dy:target.bottom-part.top-overlap};
}
function size(part:OpenVectorPart):[number,number]{return [part.width??DEFAULTS[part.form][0],part.height??DEFAULTS[part.form][1]]}
const bounds=(boxes:Box[])=>({left:Math.min(...boxes.map(b=>b.x-b.w/2)),right:Math.max(...boxes.map(b=>b.x+b.w/2)),top:Math.min(...boxes.map(b=>b.y-b.h/2)),bottom:Math.max(...boxes.map(b=>b.y+b.h/2))});
function layout(bp:OpenVectorBlueprint):Instance[]{
  const instances:Instance[]=[];
  for(const part of bp.parts){
    let [w,h]=size(part);const count=part.count??1;
    const related=instances.filter(v=>v.part.id===part.target);
    if(part.relation!=='center'&&related.length!==1)throw Error('Attach to an individual part, not a repeated group.');
    const target=related[0]?.box??{x:0,y:0,w:0,h:0};
    for(let i=0;i<count;i++){
      const b:Box={x:target.x,y:target.y,w,h};const gap=17;let angle=part.angle??0;
      const row=(i-(count-1)/2)*(w+gap),column=(i-(count-1)/2)*(h+gap);
      switch(part.relation){
        case 'center':break;
        case 'above':b.x+=row;b.y-=target.h/2+h/2+gap;break;
        case 'below':b.x+=row;b.y+=target.h/2+h/2+gap;break;
        case 'left':b.y+=column;b.x-=target.w/2+w/2+gap;break;
        case 'right':b.y+=column;b.x+=target.w/2+w/2+gap;break;
        case 'either-side':b.x+=(i===0?-1:1)*(target.w/2+w/2+gap);break;
        case 'inside':{
          const f=Math.min(1,target.w*.66/(w*count+gap*(count-1)),target.h*.53/h);
          b.w=w*f;b.h=h*f;b.x+=(i-(count-1)/2)*(b.w+gap*f);
          b.y+=target.h*.04;break;
        }
        case 'around':{
          if(count===1&&(part.form==='ring'||part.form==='gear')){
            // The annular form's actual inner contour needs to surround the
            // prior target, with margin, rather than occupy one orbit slot.
            b.w=Math.max(w,(target.w+gap*2)/.54);
            b.h=Math.max(h,(target.h+gap*2)/.48);
          }else{
            if(count===1)throw Error('A single surrounding part must be a ring/gear; use two or more orbiting parts or state a directional relation.');
            const a=(i/count)*Math.PI*2-Math.PI/2;
            b.x+=Math.cos(a)*(target.w/2+w/2+gap);b.y+=Math.sin(a)*(target.h/2+h/2+gap);
            if(part.radial)angle+=(a*180/Math.PI+90);
          }
          break;
        }
        case 'behind':{
          // Explicit depth uses a partially occluded, slightly smaller object
          // that projects above the target. It never becomes a canvas plate.
          b.w=w*.76;b.h=h*.76;
          b.x+=target.w*.40+row*.55;
          b.y-=target.h/2-b.h*.18;
          break;
        }
        case 'in-front':{
          const f=Math.min(1.08,target.w*.52/w,target.h*1.65/h);
          b.w=w*f;b.h=h*f;
          b.x-=target.w*.39-row*.55;
          b.y+=target.h/2-b.h*.16;
          break;
        }
        case 'resting-on':{
          // A contact relationship, distinct from the floating "above".
          b.x+=row;
          const targetTop=Math.min(...related[0].paths.flatMap(p=>transformNodes(p.nodes,target,related[0].angle,1,0,0).map(n=>n.y)));
          const baseY=Math.max(...drawForm(part).flatMap(p=>transformNodes(p.nodes,{...b,y:0},part.angle??0,1,0,0).map(n=>n.y)));
          // Use actual projected contour anchors rather than a nominal box.
          // A tiny overlap avoids an antialiasing hairline between surfaces.
          b.y=targetTop-baseY+Math.min(2,h*.01);
          break;
        }
        case 'over':{
          const f=Math.min(1,target.w*.65/(w*count+gap*(count-1)),target.h*.65/h);
          b.w=w*f;b.h=h*f;b.x+=(i-(count-1)/2)*(b.w+gap*f);break;
        }
      }
      const paths=styledForms(part,bp.lighting);
      if(part.attachment==='joined'){
       const reference=related[0],kind=part.relation==='either-side'?(i===0?'left':'right'):part.relation;
       const te=paintedExtent(reference.paths,reference.box,reference.angle),pe=paintedExtent(paths,b,angle);
       const horizontal=kind==='left'||kind==='right';
       const overlap=Math.min(horizontal?te.right-te.left:te.bottom-te.top,horizontal?pe.right-pe.left:pe.bottom-pe.top)*.22;
       const move=joinIncidence(te,pe,kind,overlap);b.x+=move.dx;b.y+=move.dy;
      }
      instances.push({part,copy:i,box:b,paths,angle,depth:(related[0]?.depth??0)+(part.relation==='behind'?-1:part.relation==='in-front'?1:0)});
    }
  }
  if(instances.length>20)throw Error('Illustration exceeds 20 independent native object layers.');
  return instances.sort((a,b)=>a.depth-b.depth);
}
function transformNodes(nodes:VectorNode[],box:Box,angle:number,scale:number,ox:number,oy:number):VectorNode[]{
 const a=angle*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a);
 const map=(x:number,y:number):Point=>{
  const dx=(x/100-.5)*box.w,dy=(y/100-.5)*box.h;
  return [(box.x+dx*cs-dy*sn)*scale+ox,(box.y+dx*sn+dy*cs)*scale+oy];
 };
 return nodes.map(node=>{const [x,y]=map(node.x,node.y);return n(x,y,node.in?map(...node.in):undefined,node.out?map(...node.out):undefined)});
}
function pathExtent(paths:readonly VectorPath[]){
 const points=paths.flatMap(p=>[p.nodes,...(p.contours??[])].flatMap(nodes=>nodes.flatMap(n=>[[n.x,n.y],...(n.in?[n.in]:[]),...(n.out?[n.out]:[])])));
 return {left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))};
}
function signedArea(nodes:VectorNode[]){
 return Math.abs(nodes.reduce((sum,p,i)=>{const q=nodes[(i+1)%nodes.length];return sum+p.x*q.y-q.x*p.y},0))/2;
}
/** Independent structural critique on actual compiled geometry, not on a
 * part-name list. Verifies all requested instances, visible paint and
 * geometry, holes, independent editable identity, and spatial relationships. */
export function critiqueOpenVectorDirection(bp:OpenVectorBlueprint,direction:VectorDrawingDirection):string[]{
 const errors:string[]=[]; const projected=bp.parts.some(p=>p.radial)?layout(bp):[]; const paths=direction.commands.flatMap(c=>c.kind==='path'?[c.path]:[]);
 const own=(id:string)=>paths.filter(p=>p.pathId?.startsWith(id+'-'));
 if(!paths.length||paths.length>220)errors.push('Path count exceeds bounded editable geometry.');
 const allIds=new Set<string>();
 for(const p of paths){
   if(!p.pathId||allIds.has(p.pathId))errors.push('Duplicate/missing editable identity');else allIds.add(p.pathId);
   const ext=pathExtent([p]);
   if(!Number.isFinite(ext.left)||ext.left<0||ext.top<0||ext.right>1000||ext.bottom>1000)errors.push('Geometry leaves artboard');
   const span=Math.hypot(ext.right-ext.left,ext.bottom-ext.top);
   if(span<.8||!generatedArtworkFootprint({title:bp.title,paths:[p]})||p.appearance?.opacity===0||p.hidden)errors.push('Invisible or degenerate paint');
   if(p.closed&&signedArea(p.nodes)<.25&&!p.nodes.some(n=>n.in||n.out))errors.push('Collapsed contour');
 }
 for(const part of bp.parts){
   const count=part.count??1;
   const groups=Array.from({length:count},(_,i)=>own(part.id+'-'+i));
   if(groups.some(g=>g.length===0||!generatedArtworkFootprint({title:bp.title,paths:g}))){errors.push('Missing visible structural instance '+part.id);continue;}
   // Compare with the requested colour/part identity, not the output's
   // self-reported palette or number of commands.
   for(const [i,g] of groups.entries()){
     const id=part.id+'-'+i;
     if(!direction.parts?.some(p=>p.id===id))errors.push('Missing independent identity '+id);
     const paints=new Set(g.filter(p=>generatedArtworkFootprint({title:bp.title,paths:[p]})).flatMap(p=>[p.fill,p.stroke].map(c=>c.toLowerCase())).filter(c=>c!=='none'));
     const required=part.form==='custom'?[...new Set((part.custom??[]).flatMap(p=>[p.closed?p.fill??part.color:undefined,p.stroke].filter((c):c is string=>typeof c==='string'&&c!=='none')))] : [part.color];
     if(required.some(c=>!paints.has(c.toLowerCase())))errors.push('Requested part colour missing: '+id);
     if(part.radial){
       const expected=projected.find(x=>x.part.id===part.id&&x.copy===i);
       const actual=g.find(p=>p.pathId===id+'-0');
       const local=expected?.paths[0]?.nodes;
       if(!expected||!actual||!local||local.length!==actual.nodes.length)errors.push('Radial orientation geometry missing: '+id);
       else{
         const first=local[0];
         const j=local.reduce((best,n,k)=>Math.hypot(n.x-first.x,n.y-first.y)>Math.hypot(local[best].x-first.x,local[best].y-first.y)?k:best,0);
         const goal=transformNodes(local,expected.box,expected.angle,1,0,0);
         const a=actual.nodes[0],b=actual.nodes[j],c=goal[0],d=goal[j];
         const ax=b.x-a.x,ay=b.y-a.y,gx=d.x-c.x,gy=d.y-c.y;
         const dot=(ax*gx+ay*gy)/(Math.hypot(ax,ay)*Math.hypot(gx,gy));
         if(!Number.isFinite(dot)||dot<Math.cos(6*Math.PI/180))errors.push('Radial orientation differs from requested orbit: '+id);
       }
     }
     if(part.material||bp.lighting){
       const base=g.filter(p=>p.closed&&p.fill.toLowerCase()===part.color.toLowerCase());
       const angle=LIGHT_ANGLES[bp.lighting??'upper-left'];
       if(!base.length||base.some(p=>p.gradient?.kind!=='linear'||p.gradient.angle!==angle||!p.gradient.stops.some(s=>s.color.toLowerCase()===part.color.toLowerCase())))
         errors.push('Requested native material/lighting missing: '+id);
       if(part.material==='glass'&&!base.some(p=>p.gradient?.kind==='linear'&&p.gradient.stops.some(s=>(s.opacity??1)<.8)))
         errors.push('Requested glass transmission missing: '+id);
     }
   }
   if(part.form==='ring'||part.form==='gear'){
      if(groups.some(g=>!g.some(p=>p.fillRule==='evenodd'&&p.contours?.length)))errors.push('Open annular form lost its hole');
   }
   if(!part.target)continue;
   const target=pathExtent(own(part.target+'-0'));
   const tc={x:(target.left+target.right)/2,y:(target.top+target.bottom)/2};
   for(const group of groups){
     const e=pathExtent(group), x=(e.left+e.right)/2,y=(e.top+e.bottom)/2;
     if(part.attachment==='joined'){
      const ix=Math.min(e.right,target.right)-Math.max(e.left,target.left),iy=Math.min(e.bottom,target.bottom)-Math.max(e.top,target.top);
      if(ix<=0||iy<=0)errors.push('Joined structural attachment disconnected: '+part.id);
     }
     switch(part.relation){
      case 'above':if(y>=tc.y)errors.push('Above relationship failed');break;
      case 'below':if(y<=tc.y)errors.push('Below relationship failed');break;
      case 'left':if(x>=tc.x)errors.push('Left relationship failed');break;
      case 'right':if(x<=tc.x)errors.push('Right relationship failed');break;
      case 'inside':if(e.left<target.left||e.top<target.top||e.right>target.right||e.bottom>target.bottom)errors.push('Contained form escapes target');break;
      case 'over':if(x<target.left||x>target.right||y<target.top||y>target.bottom)errors.push('Overlay centre escapes target');break;
      case 'behind':case 'in-front':{
        const id=group[0].pathId!.split('-').slice(0,-1).join('-');
        const ownZ=direction.parts?.find(p=>p.id===id)?.zIndex;
        const targetZ=direction.parts?.find(p=>p.id===part.target+'-0')?.zIndex;
        const originalTargetPaths=own(part.target+'-0');
        const a=paths.indexOf(group[0]),b=paths.indexOf(originalTargetPaths[0]);
        if(ownZ===undefined||targetZ===undefined||(part.relation==='behind'?(ownZ>=targetZ||a>=b):(ownZ<=targetZ||a<=b)))errors.push('Depth paint order failed');
        const overlapX=Math.min(e.right,target.right)-Math.max(e.left,target.left),overlapY=Math.min(e.bottom,target.bottom)-Math.max(e.top,target.top);
        if(overlapX<=0||overlapY<=0)errors.push('Depth relation has no projected overlap');
        if(part.relation==='behind'&&e.top>=target.top&&e.left>=target.left&&e.right<=target.right&&e.bottom<=target.bottom)errors.push('Rear object entirely occluded by target bounds');
        break;
      }
      case 'resting-on':{
        const gap=target.top-e.bottom;
        if(Math.abs(gap)>Math.max(12,(e.bottom-e.top)*.16)||Math.min(e.right,target.right)<=Math.max(e.left,target.left))errors.push('Resting contact relationship failed');
        break;
      }
      case 'around':
        if(count===1&&(part.form==='ring'||part.form==='gear')){
          const hole=group.find(p=>p.fillRule==='evenodd'&&p.contours?.length)?.contours?.[0];
          const opening=hole?pathExtent([{name:'opening',nodes:hole,closed:true,fill:'none',stroke:'none',width:0}]):undefined;
          if(!opening||opening.left>target.left||opening.right<target.right||opening.top>target.top||opening.bottom<target.bottom)
            errors.push('Surrounding annular opening does not enclose target');
        }else if(x>target.left&&x<target.right&&y>target.top&&y<target.bottom)errors.push('Orbit part lies inside target');
        break;
     }
   }
   if(part.relation==='either-side'){
      const a=pathExtent(groups[0]),b=pathExtent(groups[1]);
      if((a.left+a.right)/2>=tc.x||(b.left+b.right)/2<=tc.x)errors.push('Two-sided arrangement failed');
   }
 }
 if(direction.parts?.length!==bp.parts.reduce((sum,p)=>sum+(p.count??1),0))errors.push('Animation manifest missing independent layers');
 // No opaque full-canvas plates in object compositions.
 if(paths.some(p=>p.closed&&p.fill!=='none'&&(()=>{const e=pathExtent([p]);return e.left<=25&&e.top<=25&&e.right>=975&&e.bottom>=975})()))errors.push('Unexpected foreground background plate');
 return [...new Set(errors)];
}
export function compileOpenVectorBlueprint(bp:OpenVectorBlueprint):VectorDrawingDirection{
 validateBlueprint(bp);const instances=layout(bp);
 const enclosing=instances.map(i=>{const a=i.angle*Math.PI/180,cs=Math.abs(Math.cos(a)),sn=Math.abs(Math.sin(a));return {...i.box,w:i.box.w*cs+i.box.h*sn,h:i.box.w*sn+i.box.h*cs}});
 const e=bounds(enclosing),scale=Math.min(840/Math.max(1,e.right-e.left),840/Math.max(1,e.bottom-e.top)),ox=500-(e.left+e.right)*scale/2,oy=500-(e.top+e.bottom)*scale/2;
 const paths:VectorPath[]=[],parts:VectorPartDirection[]=[],groups:NonNullable<VectorGraphic['groups']>=[];
 for(const [z,i] of instances.entries()){
   const id=i.part.id+'-'+i.copy,name=titlecase(i.part.label)+(i.part.count&&i.part.count>1?' '+(i.copy+1):'');
   const rows=i.paths.map((p,j):VectorPath=>({
     name:name+' / '+p.name,pathId:id+'-'+j,nodes:transformNodes(p.nodes,i.box,i.angle,scale,ox,oy),closed:p.closed,fill:p.fill,stroke:p.stroke,...(materialGradient(i.part,bp.lighting,p)?{gradient:materialGradient(i.part,bp.lighting,p)}:{}),width:Math.max(0,Math.min(80,p.width*Math.min(i.box.w,i.box.h)*scale/100)),...(p.contours?{contours:p.contours.map(nodes=>transformNodes(nodes,i.box,i.angle,scale,ox,oy)),fillRule:'evenodd'}:{}),
   }));
   paths.push(...rows);
   if(rows.length>1)groups.push({id:'group-'+id,name,members:rows.map(p=>p.pathId!)});
   parts.push({id,name,role:i.part.id===bp.parts[0].id?'subject':'detail',zIndex:z,animation:{kind:i.part.id===bp.parts[0].id?'fade':'rise',delaySec:Math.min(.75,z*.06),durationSec:.32,easing:'ease-out'}});
 }
 const direction:VectorDrawingDirection={version:1,title:bp.title,description:'Transparent procedural illustration built from independently editable structural forms.',commands:paths.map(path=>({kind:'path',path})),parts,...(groups.length?{groups}:{})};
 const errors=critiqueOpenVectorDirection(bp,direction);if(errors.length)throw Error(errors.join('; '));
 return direction;
}
/** Safe public planner. Does not replace a known subject unless the prompt
 * explicitly describes compositional forms and their relationships. */
export function planOpenVectorComposition(prompt:string|OpenVectorBlueprint):OpenVectorResult{
 try{
  const bp=typeof prompt==='string'?parseOpenVectorPrompt(prompt):prompt;
  const direction=compileOpenVectorBlueprint(bp);
  // A title is not a semantic guarantee. We can verify explicitly described
  // forms, not that the assembled object is the intended named subject.
  const issues:string[]=[];
  if(/observator|মানমন্দির|वेधशाला/iu.test(bp.title)&&!bp.parts.some(p=>/telescope|দূরবীক্ষণ|दूरबीन/i.test(p.label)))
    issues.push('Observatory title implies a recognizable viewing instrument; described parts do not name its telescope.');
  direction.description=issues.length?'Partial structural draft: '+issues.join(' '):'Editable structural illustration; named real-world subject recognition not assessed.';
  return {ok:true,blueprint:bp,direction,semanticFidelity:{status:issues.length?'partial':'structure-only',issues,visualRecognition:'not-assessed'}};
 }catch(error){return {ok:false,reason:error instanceof Error?error.message:'Unsupported compositional specification'};}
}
