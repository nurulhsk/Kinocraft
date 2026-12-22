// Static inventory. PulseCut reaches every engine through the typed
// instruction contract in pulseEngineContract.ts; this file stays import-free.
export type EngineGroup = "visual" | "motion" | "editorial" | "audio";
export type DirectorAccess = "integrated" | "partial" | "narrow" | "manual" | "separate";
export interface EngineCapability { id:string; name:string; group:EngineGroup; module:string; entry:string; operation:string; input:string; output:string; director:DirectorAccess; limitation:string }
const registry: readonly EngineCapability[] = [
  {
    "id": "asset-vault",
    "name": "AssetVault",
    "group": "visual",
    "module": "assetVault",
    "entry": "layerToAsset",
    "operation": "asset selection",
    "input": "approved assets",
    "output": "library asset",
    "director": "integrated",
    "limitation": "Selection uses separate director index"
  },
  {
    "id": "vector-forge",
    "name": "VectorForge",
    "group": "visual",
    "module": "vectorForge",
    "entry": "createIllustration",
    "operation": "illustration construction",
    "input": "illustration ID and palette",
    "output": "vector document",
    "director": "integrated",
    "limitation": "PulseCut-directed staged scenes via contract; bounded subject families"
  },
  {
    "id": "vector-motion",
    "name": "VectorMotion",
    "group": "visual",
    "module": "vectorMotion",
    "entry": "drawVectorMotion",
    "operation": "animated vector rendering",
    "input": "graphic kind, time and style",
    "output": "canvas drawing",
    "director": "integrated",
    "limitation": "Exact template name"
  },
  {
    "id": "scene-builder",
    "name": "SceneBuilder",
    "group": "visual",
    "module": "sceneBuilder",
    "entry": "defaultParts",
    "operation": "modular scene composition",
    "input": "graphic kind",
    "output": "scene parts",
    "director": "integrated",
    "limitation": "Exact template name"
  },
  {
    "id": "data-motion",
    "name": "DataMotion",
    "group": "visual",
    "module": "dataMotion",
    "entry": "readData",
    "operation": "data visualization",
    "input": "graphic kind and CSV",
    "output": "parsed data",
    "director": "integrated",
    "limitation": "Explicit comparison only; no invented data"
  },
  {
    "id": "geo-motion",
    "name": "GeoMotion",
    "group": "visual",
    "module": "geoMotion",
    "entry": "readGeo",
    "operation": "geographic visualization",
    "input": "graphic kind and CSV",
    "output": "parsed geography",
    "director": "integrated",
    "limitation": "Explicit country maps only"
  },
  {
    "id": "motion-composer",
    "name": "Motion Composer",
    "group": "motion",
    "module": "motionComposer",
    "entry": "motionPose",
    "operation": "keyframe evaluation",
    "input": "layer, time and duration",
    "output": "motion pose",
    "director": "partial",
    "limitation": "Two library presets automatically selected"
  },
  {
    "id": "camera-motion",
    "name": "CameraMotion",
    "group": "motion",
    "module": "cameraMotion",
    "entry": "cameraAtTime",
    "operation": "camera evaluation",
    "input": "camera settings, time and duration",
    "output": "camera pose",
    "director": "partial",
    "limitation": "Restricted automatic camera plans"
  },
  {
    "id": "depth-motion",
    "name": "DepthMotion",
    "group": "motion",
    "module": "depthMotion",
    "entry": "depthCamera",
    "operation": "parallax",
    "input": "camera pose and depth factor",
    "output": "camera pose",
    "director": "integrated",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "physics-motion",
    "name": "PhysicsMotion",
    "group": "motion",
    "module": "physicsMotion",
    "entry": "physicsOffset",
    "operation": "procedural movement",
    "input": "physics settings and time",
    "output": "motion offset",
    "director": "integrated",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "particle-forge",
    "name": "ParticleForge",
    "group": "motion",
    "module": "particleForge",
    "entry": "particleFrame",
    "operation": "particle simulation",
    "input": "particle settings and time",
    "output": "particle frame",
    "director": "integrated",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "editorial-studio",
    "name": "Editorial Studio",
    "group": "editorial",
    "module": "editorialStudio",
    "entry": "drawEditorial",
    "operation": "editorial graphics",
    "input": "graphic kind and documentary data",
    "output": "canvas drawing",
    "director": "integrated",
    "limitation": "Attribution through documentary renderer"
  },
  {
    "id": "documentary-studio",
    "name": "Documentary Studio",
    "group": "editorial",
    "module": "documentaryStudio",
    "entry": "drawDocumentary",
    "operation": "documentary graphics",
    "input": "graphic kind, time and style",
    "output": "canvas drawing",
    "director": "integrated",
    "limitation": "Delegates editorial kinds"
  },
  {
    "id": "caption-studio",
    "name": "Caption Studio",
    "group": "editorial",
    "module": "captionEngine",
    "entry": "computeCaptionFrameAtTime",
    "operation": "caption evaluation",
    "input": "timed caption data and style",
    "output": "caption frame",
    "director": "integrated",
    "limitation": "Existing caption pipeline"
  },
  {
    "id": "type-motion",
    "name": "TypeMotion",
    "group": "editorial",
    "module": "typeMotion",
    "entry": "drawTypeMotion",
    "operation": "kinetic text",
    "input": "text, geometry, time and settings",
    "output": "canvas drawing",
    "director": "integrated",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "chroma-craft",
    "name": "ChromaCraft",
    "group": "editorial",
    "module": "chromaCraft",
    "entry": "effectiveGrade",
    "operation": "color grading",
    "input": "project and scene grade",
    "output": "color grade",
    "director": "integrated",
    "limitation": "PulseCut-directed via contract when script cues call for it"
  },
  {
    "id": "vox-score",
    "name": "VoxScore",
    "group": "audio",
    "module": "voxScoreEngine",
    "entry": "computeVoxScoreReactionAtTime",
    "operation": "voice-reactive music",
    "input": "voice envelope and music settings",
    "output": "music reaction",
    "director": "integrated",
    "limitation": "Existing music pipeline"
  },
  {
    "id": "kineti-foley",
    "name": "KinetiFoley",
    "group": "audio",
    "module": "kinetiFoley",
    "entry": "autoScoreSceneFoley",
    "operation": "automatic sound effects",
    "input": "scene and reservations",
    "output": "scored layers",
    "director": "integrated",
    "limitation": "Existing scoring policy"
  },
  {
    "id": "audio-master",
    "name": "AudioMaster",
    "group": "audio",
    "module": "audioMaster",
    "entry": "masterGains",
    "operation": "audio mixing",
    "input": "project and time",
    "output": "mix gains",
    "director": "integrated",
    "limitation": "Existing mixing pipeline"
  }
];
export function listEngineCapabilities(group?:EngineGroup):EngineCapability[]{return registry.filter(e=>!group||e.group===group).map(e=>({...e}));}
export function getEngineCapability(id:string):EngineCapability|undefined{return listEngineCapabilities().find(e=>e.id===id);}
