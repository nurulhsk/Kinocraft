// Static inventory. PulseCut reaches every engine through the typed
// instruction contract in pulseEngineContract.ts; this file stays import-free.
//
// Engine merge stage 1 (owner-approved 2026-12-22): 19 -> 15 engines
// under PulseCut. Merge = one PulseCut-facing engine identity with
// named sub-modules; no capability or code is deleted. Every old
// engine id survives as a sub-module id and as an alias, so saved
// projects, panels and presets keep working unchanged.
export type EngineGroup = "visual" | "motion" | "editorial" | "audio";
export type DirectorAccess = "integrated" | "partial" | "narrow" | "manual" | "separate";
export interface EngineSubModule { id:string; name:string; module:string; entry:string; operation:string; input:string; output:string; limitation:string }
export interface EngineCapability { id:string; name:string; group:EngineGroup; module:string; entry:string; operation:string; input:string; output:string; director:DirectorAccess; limitation:string; aliases:string[]; subModules:EngineSubModule[] }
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
    "limitation": "Selection uses separate director index",
    "aliases": [
      "asset-vault"
    ],
    "subModules": [
      {
        "id": "asset-vault",
        "name": "AssetVault",
        "module": "assetVault",
        "entry": "layerToAsset",
        "operation": "asset selection",
        "input": "approved assets",
        "output": "library asset",
        "limitation": "Selection uses separate director index"
      }
    ]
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
    "limitation": "PulseCut-directed staged scenes via contract; bounded subject families",
    "aliases": [
      "vector-forge"
    ],
    "subModules": [
      {
        "id": "vector-forge",
        "name": "VectorForge",
        "module": "vectorForge",
        "entry": "createIllustration",
        "operation": "illustration construction",
        "input": "illustration ID and palette",
        "output": "vector document",
        "limitation": "PulseCut-directed staged scenes via contract; bounded subject families"
      }
    ]
  },
  {
    "id": "scene-template",
    "name": "SceneTemplate (VectorMotion + SceneBuilder)",
    "group": "visual",
    "module": "vectorMotion",
    "entry": "drawVectorMotion",
    "operation": "template scene graphics (vector accents + modular scene parts)",
    "input": "graphic kind, time and style",
    "output": "canvas drawing",
    "director": "integrated",
    "limitation": "Exact template names; both sub-modules preserved, panels unchanged",
    "aliases": [
      "vector-motion",
      "scene-builder"
    ],
    "subModules": [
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
      }
    ]
  },
  {
    "id": "evidence",
    "name": "Evidence (DataMotion + GeoMotion)",
    "group": "visual",
    "module": "dataMotion",
    "entry": "readData",
    "operation": "evidence visualization (data charts + geography)",
    "input": "graphic kind and CSV",
    "output": "parsed data",
    "director": "integrated",
    "limitation": "Explicit literal data only; no invented data; separate validator per sub-module",
    "aliases": [
      "data-motion",
      "geo-motion"
    ],
    "subModules": [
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
      }
    ]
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
    "limitation": "Two library presets automatically selected",
    "aliases": [
      "motion-composer"
    ],
    "subModules": [
      {
        "id": "motion-composer",
        "name": "Motion Composer",
        "module": "motionComposer",
        "entry": "motionPose",
        "operation": "keyframe evaluation",
        "input": "layer, time and duration",
        "output": "motion pose",
        "limitation": "Two library presets automatically selected"
      }
    ]
  },
  {
    "id": "camera-motion",
    "name": "CameraMotion (+ DepthMotion parallax)",
    "group": "motion",
    "module": "cameraMotion",
    "entry": "cameraAtTime",
    "operation": "camera evaluation with parallax depth",
    "input": "camera settings, time and duration",
    "output": "camera pose",
    "director": "partial",
    "limitation": "Restricted automatic camera plans; depth is a parallax sub-module, flat layers only",
    "aliases": [
      "camera-motion",
      "depth-motion"
    ],
    "subModules": [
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
      }
    ]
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
    "limitation": "PulseCut-directed via contract when script cues call for it",
    "aliases": [
      "physics-motion"
    ],
    "subModules": [
      {
        "id": "physics-motion",
        "name": "PhysicsMotion",
        "module": "physicsMotion",
        "entry": "physicsOffset",
        "operation": "procedural movement",
        "input": "physics settings and time",
        "output": "motion offset",
        "limitation": "PulseCut-directed via contract when script cues call for it"
      }
    ]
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
    "limitation": "PulseCut-directed via contract when script cues call for it",
    "aliases": [
      "particle-forge"
    ],
    "subModules": [
      {
        "id": "particle-forge",
        "name": "ParticleForge",
        "module": "particleForge",
        "entry": "particleFrame",
        "operation": "particle simulation",
        "input": "particle settings and time",
        "output": "particle frame",
        "limitation": "PulseCut-directed via contract when script cues call for it"
      }
    ]
  },
  {
    "id": "documentary-studio",
    "name": "Documentary Studio (+ Editorial Studio)",
    "group": "editorial",
    "module": "documentaryStudio",
    "entry": "drawDocumentary",
    "operation": "documentary + editorial graphics",
    "input": "graphic kind, time and style",
    "output": "canvas drawing",
    "director": "integrated",
    "limitation": "Editorial kinds delegated to editorial sub-module, as before",
    "aliases": [
      "documentary-studio",
      "editorial-studio"
    ],
    "subModules": [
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
      }
    ]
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
    "limitation": "Existing caption pipeline",
    "aliases": [
      "caption-studio"
    ],
    "subModules": [
      {
        "id": "caption-studio",
        "name": "Caption Studio",
        "module": "captionEngine",
        "entry": "computeCaptionFrameAtTime",
        "operation": "caption evaluation",
        "input": "timed caption data and style",
        "output": "caption frame",
        "limitation": "Existing caption pipeline"
      }
    ]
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
    "limitation": "PulseCut-directed via contract when script cues call for it",
    "aliases": [
      "type-motion"
    ],
    "subModules": [
      {
        "id": "type-motion",
        "name": "TypeMotion",
        "module": "typeMotion",
        "entry": "drawTypeMotion",
        "operation": "kinetic text",
        "input": "text, geometry, time and settings",
        "output": "canvas drawing",
        "limitation": "PulseCut-directed via contract when script cues call for it"
      }
    ]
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
    "limitation": "PulseCut-directed via contract when script cues call for it",
    "aliases": [
      "chroma-craft"
    ],
    "subModules": [
      {
        "id": "chroma-craft",
        "name": "ChromaCraft",
        "module": "chromaCraft",
        "entry": "effectiveGrade",
        "operation": "color grading",
        "input": "project and scene grade",
        "output": "color grade",
        "limitation": "PulseCut-directed via contract when script cues call for it"
      }
    ]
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
    "limitation": "Existing music pipeline",
    "aliases": [
      "vox-score"
    ],
    "subModules": [
      {
        "id": "vox-score",
        "name": "VoxScore",
        "module": "voxScoreEngine",
        "entry": "computeVoxScoreReactionAtTime",
        "operation": "voice-reactive music",
        "input": "voice envelope and music settings",
        "output": "music reaction",
        "limitation": "Existing music pipeline"
      }
    ]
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
    "limitation": "Existing scoring policy",
    "aliases": [
      "kineti-foley"
    ],
    "subModules": [
      {
        "id": "kineti-foley",
        "name": "KinetiFoley",
        "module": "kinetiFoley",
        "entry": "autoScoreSceneFoley",
        "operation": "automatic sound effects",
        "input": "scene and reservations",
        "output": "scored layers",
        "limitation": "Existing scoring policy"
      }
    ]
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
    "limitation": "Existing mixing pipeline",
    "aliases": [
      "audio-master"
    ],
    "subModules": [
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
    ]
  }
];
export function listEngineCapabilities(group?:EngineGroup):EngineCapability[]{return registry.filter(e=>!group||e.group===group).map(e=>({...e,aliases:[...e.aliases],subModules:e.subModules.map(s=>({...s}))}));}
/** Resolve a current engine id or a pre-merge alias to its merged engine. */
export function getEngineCapability(id:string):EngineCapability|undefined{return listEngineCapabilities().find(e=>e.id===id||e.aliases.includes(id));}
/** Map any engine id (current or pre-merge alias) to {engine, subModule}. */
export function resolveEngineId(id:string):{engine:string;subModule:string}|undefined{const e=registry.find(x=>x.id===id||x.aliases.includes(id));if(!e)return undefined;const sub=e.subModules.find(s=>s.id===id);return {engine:e.id,subModule:sub?sub.id:e.subModules[0].id};}
