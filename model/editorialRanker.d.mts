export type Route='illustration'|'comparison'|'data'|'map'|'mechanism'|'documentary'|'typography'|'abstract';
export type Motion='still'|'reveal'|'action'|'compare'|'chart-grow'|'trace'|'camera-push'|'type-emphasis';
export type Pace='quiet'|'steady'|'energetic';
export interface EditorialContext{previous?:string;next?:string;availableRoutes?:readonly string[]}
export interface Axis<T>{label:T|null;confidence:number;ranked:{label:T;confidence:number}[];accepted:boolean;candidateAccepted:boolean;threshold:number}
export interface Prediction{modelVersion:string;unknown:boolean;route:Axis<Route>;motion:Axis<Motion>;pace:Axis<Pace>}
export function predict(text:string,context?:EditorialContext,duration?:number):Prediction;
export function baselinePredict(text:string,context?:EditorialContext,duration?:number):{route:{label:Route|null};motion:{label:Motion};pace:{label:Pace}};
