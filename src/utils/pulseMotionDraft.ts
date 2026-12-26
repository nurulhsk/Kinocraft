import type {AspectRatio,CanvasElement,Scene} from '../types/studio';
import type {MotionKey} from './motionComposer';
import {editorialIsNegated} from './editorialLanguage';

// This is a source-selected editable storyboard, not stock illustration.
// A carrier represents an explicitly described conceptual stream/group; it
// remains the same set of parts across the narrated operation and recovery.
const carrier=/\b(?:signal|stream|flow|information|attention|focus|process|work|task|sequence|network|group|system|data packets?)s?\b/i;
const separate=/\b(?:split|splits|splitter|separate|separates|scatter|scatters|fragment|fragments|break apart|breaks apart|interrupt|interrupts|interruption|divide|divides)\b/i;
const reconnect=/\b(?:rejoin|rejoins|reunite|reunites|reassemble|reassembles|reconnect|reconnects|regroup|regroups|resume|resumes|restore|restores|come together|comes together)\b/i;
const uncertain=/[?？]|\b(?:might|may|could|if|whether)\b/i;
const mediaRequest=/\b(?:show|display|insert|use|cut to|look at|see)\s+(?:(?:us|the|a|an|some|actual|real|archival|original|close-up|wide)\s+)*(photo(?:graph)?s?|images?|pictures?|footage|video(?: clip)?s?|clips?|svg(?: illustrations?)?|illustrations?)\s+(?:of|showing|depicting|from)\s+([^.!?;]+?)(?=\s+(?:and then|then|and (?:show|display|insert|use|cut to))\b|[.!?;]|$)/gi;
const supported=(text:string)=>!editorialIsNegated(text)&&!uncertain.test(text);
const key=(at:number,value:number):MotionKey=>({at,value,easing:'smooth'});
export function planPulseMotionDraft(captions:readonly string[],i:number,id:string,duration:number,aspect:AspectRatio):Pick<Scene,'elements'|'backgroundColor'|'motionDraft'>|undefined {
 const text=captions[i];if(!text||!supported(text))return;
 const elements:CanvasElement[]=[];
 const add=(props:Partial<CanvasElement>&Pick<CanvasElement,'type'|'label'|'x'|'y'|'width'|'height'>)=>elements.push({id:`${id}-motion-draft-${elements.length}`,color:'#E8F1E6',opacity:1,fontSize:26,animation:'none',delay:0,zIndex:elements.length,...props});
 const requests=[...text.matchAll(mediaRequest)];
 if(requests.length){
  const cols=requests.length===1?1:aspect==='16:9'?2:1,rows=Math.ceil(requests.length/cols),w=(84-(cols-1)*4)/cols,h=(68-(rows-1)*4)/rows;
  requests.forEach((m,j)=>{const kind=/footage|video|clip/i.test(m[1])?'video':/svg/i.test(m[1])?'svg':'image';const subject=m[2].trim();const start=Math.min(.7,m.index!/Math.max(1,text.length));add({type:'image',label:`Media · ${subject}`,x:8+(j%cols)*(w+4),y:10+Math.floor(j/cols)*(h+4),width:w,height:h,reservedMedia:{kind,sourceText:m[0],subject},motionTracks:{opacity:[key(0,start?0:1),key(start,1)],scale:[key(0,.96),key(Math.min(1,start+.15),1)]}});});
  return {elements,backgroundColor:'#111922',motionDraft:'media'};
 }
 // Only adjacent narrated phases of one conceptual carrier qualify. A
 // literal broken bridge, unrelated cut, or generic word “split” alone
 // cannot launch this choreography.
 let first=i,last=i;
 while(first>0&&i-first<2&&supported(captions[first-1])&&(carrier.test(captions[first-1])||separate.test(captions[first-1])||reconnect.test(captions[first-1])))first--;
 while(last+1<captions.length&&last-i<2&&supported(captions[last+1])&&(carrier.test(captions[last+1])||separate.test(captions[last+1])||reconnect.test(captions[last+1])))last++;
 const group=captions.slice(first,last+1).join(' ');
 if(!carrier.test(group)||!separate.test(group)||!reconnect.test(group)||!/(?:stream|signal|attention|focus|information|data packets?|flow|work|task|process|group|sequence)\b/i.test(group))return;
 if(!carrier.test(text)&&!separate.test(text)&&!reconnect.test(text))return;
 const split=separate.test(text),join=reconnect.test(text),alreadySplit=captions.slice(first,i).some(t=>separate.test(t))&&!captions.slice(first,i).some(t=>reconnect.test(t));
 if(!split&&!join&&alreadySplit&&!carrier.test(text))return;
 const count=12,cols=4,rows=3,wide=aspect==='16:9';
 const tileW=wide?7:13,tileH=wide?12:7,gapX=1.35,gapY=1.65;
 const baseX=50-(cols*tileW+(cols-1)*gapX)/2,baseY=46-(rows*tileH+(rows-1)*gapY)/2;
 // Each column's group travels on a different route, then comes to
 // exactly the original pose. All 12 parts stay distinct and editable.
 for(let j=0;j<count;j++){
  const col=j%cols,row=Math.floor(j/cols),band=col<2?0:col===2?1:2;
  const dx=[wide?-21:-14,4,wide?22:14][band],dy=[-12,11,-6][band]+(row-1)*2;
  const onset=.17+band*.055,settled=.75-band*.035;
  const xs=split&&join?[key(0,0),key(onset,0),key(.50,dx),key(.65,dx),key(1,0)]:split?[key(0,0),key(onset,0),key(settled,dx),key(1,dx)]:join?[key(0,dx),key(onset,dx),key(settled,0),key(1,0)]:[key(0,alreadySplit?dx:0),key(1,alreadySplit?dx:0)];
  // MotionComposer position tracks are absolute stage percentages, not offsets.
  const x=baseX+col*(tileW+gapX),y=baseY+row*(tileH+gapY);
  const ys=xs.map(k=>({...k,value:y+(dx?k.value/dx*dy:0)}));
  add({type:'shape',shapeKind:'rect',label:`Carrier · part ${j+1}`,x,y,width:tileW,height:tileH,color:['#D6EC7D','#BBDC63','#E7F0BA'][band],motionTracks:{x:xs.map(k=>({...k,value:x+k.value})),y:ys}});
 }
 const heading=split&&join?'Disperse → reconnect':split?'Disperse':join?'Reconnect':alreadySplit?'Separate paths':'One connected flow';
 add({type:'heading',label:'Editorial phase',text:heading,x:8,y:9,width:84,height:13,fontSize:wide?52:44,color:'#EFF3EA',animation:'fade',animDuration:Math.min(.3,duration*.2)});
 return {elements,backgroundColor:'#111922',motionDraft:'choreography'};
}
