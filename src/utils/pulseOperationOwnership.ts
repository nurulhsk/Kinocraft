/** Canonical ownership. A capability/operation is not an engine.
 * The 19 native capabilities remain implemented in small reusable files;
 * PulseCut owns all except the three explicitly independent producers. */
export const PULSE_OWNERS=['pulsecut','vector-forge','vox-score','kineti-foley'] as const;
export type PulseOwner=typeof PULSE_OWNERS[number];
export const PULSE_OPERATIONS={
 'asset-selection':{owner:'pulsecut',modules:['asset-vault'],legacy:'asset-vault',mode:'asset'},
 'vector-illustration':{owner:'vector-forge',modules:['vector-forge'],legacy:'vector-forge',mode:'contract'},
 'scene-composition':{owner:'pulsecut',modules:['vector-motion','scene-builder'],legacy:'scene-template',mode:'template'},
 'evidence':{owner:'pulsecut',modules:['data-motion','geo-motion'],legacy:'evidence',mode:'template'},
 'layer-motion':{owner:'pulsecut',modules:['motion-composer','physics-motion','particle-forge'],legacy:'motion-forge',mode:'motion'},
 'camera-framing':{owner:'pulsecut',modules:['camera-motion','depth-motion'],legacy:'camera-motion',mode:'motion'},
 'documentary':{owner:'pulsecut',modules:['documentary-studio','editorial-studio'],legacy:'documentary-studio',mode:'template'},
 'captions':{owner:'pulsecut',modules:['caption-studio'],legacy:'caption-studio',mode:'contract'},
 'kinetic-type':{owner:'pulsecut',modules:['type-motion'],legacy:'type-motion',mode:'contract'},
 'color-grade':{owner:'pulsecut',modules:['chroma-craft'],legacy:'chroma-craft',mode:'contract'},
 'audio-mix':{owner:'pulsecut',modules:['audio-master'],legacy:'audio-engine',mode:'contract'},
 'music-source':{owner:'vox-score',modules:['vox-score'],legacy:'vox-score',mode:'contract'},
 'foley-source':{owner:'kineti-foley',modules:['kineti-foley'],legacy:'kineti-foley',mode:'foley'},
} as const satisfies Record<string,{owner:PulseOwner;modules:readonly string[];legacy:string;mode:string}>;
export type PulseOperation=keyof typeof PULSE_OPERATIONS;
export const PULSE_OPERATION_IDS=Object.keys(PULSE_OPERATIONS) as PulseOperation[];
export const isPulseOperation=(id:string):id is PulseOperation=>Object.prototype.hasOwnProperty.call(PULSE_OPERATIONS,id);
export const ownerOf=(operation:PulseOperation):PulseOwner=>PULSE_OPERATIONS[operation].owner;
export const ownerTitle=(owner:PulseOwner)=>({pulsecut:'PulseCut','vector-forge':'VectorForge','vox-score':'VoxScore','kineti-foley':'KinetiFoley'}[owner]);
export interface PulseOperationAccess {engine:PulseOwner;operation:PulseOperation;subModule:string}
/** Legacy names are compatibility keys, never executable engine identities.
 * The old combined audio identity maps to master/mix; legacy full plans
 * split its explicitly named score and Foley tasks during translation. */
export function resolvePulseOperation(id:string):PulseOperationAccess|undefined{
 if(id==='vox-core'||id==='voxcore'||id==='VoxCore')id='vox-score';
 let operation:PulseOperation|undefined=isPulseOperation(id)?id:undefined;
 operation??=PULSE_OPERATION_IDS.find(op=>PULSE_OPERATIONS[op].legacy===id||PULSE_OPERATIONS[op].modules.some(m=>m===id));
 if(!operation)return;
 const spec=PULSE_OPERATIONS[operation];
 return {engine:spec.owner,operation,subModule:spec.modules.find(m=>m===id)??spec.modules[0]};
}
export function operationOwnsModule(operation:PulseOperation,id:string){return PULSE_OPERATIONS[operation].modules.some(m=>m===id);}

/** Actual entered operation boundary, distinct from planned readiness
 * or the report's surviving-output checks. Not serialized as project data. */
export interface PulseOperationDispatch {engine:PulseOwner;operation:PulseOperation;segmentIndex:number;phase:'initial'|'assembly'|'context'|'fallback'}
