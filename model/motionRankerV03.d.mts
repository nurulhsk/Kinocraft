import type {Motion,Route} from './editorialRanker.d.mts';
export type MotionCandidateType='native-rig'|'editable-vector'|'structured-chart'|'structured-map'|'mechanism'|'authorized-photo'|'typography'|'unknown';
export interface MotionContext {route?:Route;candidateType?:MotionCandidateType;previous?:string;}
export function strongMotionBaseline(text:string,context?:MotionContext):Motion|null;
export function predictMotion(text:string,context?:MotionContext,duration?:number):{label:Motion|null;confidence:number;ranked:{label:Motion;confidence:number}[];threshold:number;unknown:boolean;candidateAccepted:boolean;accepted:boolean;modelVersion:string;baseline:Motion|null};
