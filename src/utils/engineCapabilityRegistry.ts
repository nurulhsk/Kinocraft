// Canonical owner inventory with preserved native capability provenance.
// Old engine IDs exist only in the compatibility translator.
export type EngineGroup = "visual" | "motion" | "editorial" | "audio";
export type DirectorAccess = "integrated" | "partial" | "narrow" | "manual" | "separate";
export interface EngineSubModule { id:string; name:string; module:string; entry:string; operation:string; input:string; output:string; limitation:string }
export interface EngineCapability { id:string; name:string; group:EngineGroup; module:string; entry:string; operation:string; input:string; output:string; director:DirectorAccess; limitation:string; aliases:string[]; subModules:EngineSubModule[] }
const nativeModules:readonly EngineSubModule[]=[
  {
    "id": "asset-vault",
    "name": "AssetVault",
    "module": "assetVault",
    "entry": "layerToAsset",
    "operation": "asset selection",
    "input": "approved assets",
    "output": "library asset",
    "limitation": "Selection uses separate director index"
  },
  {
    "id": "vector-forge",
    "name": "VectorForge",
    "module": "vectorForge",
    "entry": "createIllustration",
    "operation": "illustration construction",
    "input": "illustration ID and palette",
    "output": "vector document",
    "limitation": "PulseCut-directed staged scenes via contract; bounded subject families"
  },
  {
    "id": "vector-motion",
    "name": "VectorMotion",
    "module": "vectorMotion",
    "entry": "drawVectorMotion",
    "operation": "animated vector rendering",
    "input": "graphic kind, time and style",
    "output": "canvas drawing",
    "limitation": "Exact template name"
  },
  {
    "id": "scene-builder",
    "name": "SceneBuilder",
    "module": "sceneBuilder",
    "entry": "defaultParts",
    "operation": "modular scene composition",
    "input": "graphic kind",
    "output": "scene parts",
    "limitation": "Exact template name"
  },
  {
    "id": "data-motion",
    "name": "DataMotion",
    "module": "dataMotion",
    "entry": "readData",
    "operation": "data visualization",
    "input": "graphic kind and CSV",
    "output": "parsed data",
    "limitation": "Explicit comparison only; no invented data"
  },
  {
    "id": "geo-motion",
    "name": "GeoMotion",
    "module": "geoMotion",
    "entry": "readGeo",
    "operation": "geographic visualization",
    "input": "graphic kind and CSV",
    "output": "parsed geography",
    "limitation": "Explicit country maps only"
  },
  {
    "id": "motion-composer",
    "name": "Motion Composer",
    "module": "motionComposer",
    "entry": "motionPose",
    "operation": "keyframe evaluation",
    "input": "layer, time and duration",
    "output": "motion pose",
    "limitation": "Two library presets automatically selected"
  },
  {
    "id": "physics-motion",
    "name": "PhysicsMotion",
    "module": "physicsMotion",
    "entry": "physicsOffset",
    "operation": "procedural movement",
    "input": "physics settings and time",
    "output": "motion offset",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "particle-forge",
    "name": "ParticleForge",
    "module": "particleForge",
    "entry": "particleFrame",
    "operation": "particle simulation",
    "input": "particle settings and time",
    "output": "particle frame",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "camera-motion",
    "name": "CameraMotion",
    "module": "cameraMotion",
    "entry": "cameraAtTime",
    "operation": "camera evaluation",
    "input": "camera settings, time and duration",
    "output": "camera pose",
    "limitation": "Restricted automatic camera plans"
  },
  {
    "id": "depth-motion",
    "name": "DepthMotion",
    "module": "depthMotion",
    "entry": "depthCamera",
    "operation": "parallax",
    "input": "camera pose and depth factor",
    "output": "camera pose",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "documentary-studio",
    "name": "Documentary Studio",
    "module": "documentaryStudio",
    "entry": "drawDocumentary",
    "operation": "documentary graphics",
    "input": "graphic kind, time and style",
    "output": "canvas drawing",
    "limitation": "Delegates editorial kinds"
  },
  {
    "id": "editorial-studio",
    "name": "Editorial Studio",
    "module": "editorialStudio",
    "entry": "drawEditorial",
    "operation": "editorial graphics",
    "input": "graphic kind and documentary data",
    "output": "canvas drawing",
    "limitation": "Attribution through documentary renderer"
  },
  {
    "id": "caption-studio",
    "name": "Caption Studio",
    "module": "captionEngine",
    "entry": "computeCaptionFrameAtTime",
    "operation": "caption evaluation",
    "input": "timed caption data and style",
    "output": "caption frame",
    "limitation": "Existing caption pipeline"
  },
  {
    "id": "type-motion",
    "name": "TypeMotion",
    "module": "typeMotion",
    "entry": "drawTypeMotion",
    "operation": "kinetic text",
    "input": "text, geometry, time and settings",
    "output": "canvas drawing",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "chroma-craft",
    "name": "ChromaCraft",
    "module": "chromaCraft",
    "entry": "effectiveGrade",
    "operation": "color grading",
    "input": "project and scene grade",
    "output": "color grade",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "vox-score",
    "name": "VoxScore",
    "module": "voxScoreEngine",
    "entry": "computeVoxScoreReactionAtTime",
    "operation": "voice-reactive music",
    "input": "voice envelope and music settings",
    "output": "music reaction",
    "limitation": "Existing music pipeline"
  },
  {
    "id": "kineti-foley",
    "name": "KinetiFoley",
    "module": "kinetiFoley",
    "entry": "autoScoreSceneFoley",
    "operation": "automatic sound effects",
    "input": "scene and reservations",
    "output": "scored layers",
    "limitation": "Existing scoring policy"
  },
  {
    "id": "audio-master",
    "name": "AudioMaster",
    "module": "audioMaster",
    "entry": "masterGains",
    "operation": "audio mixing",
    "input": "project and time",
    "output": "mix gains",
    "limitation": "Existing mixing pipeline"
  }
];
// Native capability inventory is retained; the public registry exposes
// exactly four actual owners. Old IDs resolve to owned operations.
import {PULSE_OWNERS,PULSE_OPERATION_IDS,PULSE_OPERATIONS,ownerOf,ownerTitle,resolvePulseOperation,type PulseOwner,type PulseOperationAccess} from './pulseOperationOwnership';
const publicRegistry:EngineCapability[]=PULSE_OWNERS.map(owner=>{
 const operations=PULSE_OPERATION_IDS.filter(op=>ownerOf(op)===owner);
 const subModules=operations.flatMap(op=>PULSE_OPERATIONS[op].modules.map(id=>nativeModules.find(m=>m.id===id)!));
 const first=subModules[0];
 return {id:owner,name:ownerTitle(owner),group:owner==='pulsecut'?'editorial':owner==='vector-forge'?'visual':'audio',
  module:owner==='pulsecut'?'pulseSceneApply':first.module,entry:owner==='pulsecut'?'applyPulseOperations':first.entry,
  operation:owner==='pulsecut'?'unified scene planning and internal operations':first.operation,input:owner==='pulsecut'?'narration, source clock, scene and approved assets':first.input,
  output:owner==='pulsecut'?'editable source-grounded scene':first.output,director:'integrated',
  limitation:owner==='pulsecut'?'native capabilities and source evidence; authored overrides preserved':first.limitation,
  aliases:[...new Set([owner,...operations.flatMap(op=>[PULSE_OPERATIONS[op].legacy,...PULSE_OPERATIONS[op].modules]),...(owner==='vox-score'?['vox-core','voxcore','VoxCore']:[])])],
  subModules};
});
export function listEngineCapabilities(group?:EngineGroup):EngineCapability[]{return publicRegistry.filter(e=>!group||e.group===group).map(e=>({...e,aliases:[...e.aliases],subModules:e.subModules.map(s=>({...s}))}));}
export function getEngineCapability(id:string):EngineCapability|undefined{const owner=PULSE_OWNERS.includes(id as PulseOwner)?id:resolvePulseOperation(id)?.engine;return listEngineCapabilities().find(e=>e.id===owner);}
export function resolveEngineId(id:string):PulseOperationAccess|undefined{return resolvePulseOperation(id);}
