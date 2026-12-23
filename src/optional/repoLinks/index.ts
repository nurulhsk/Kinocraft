/**
 * OPTIONAL repo-link capabilities (owner 2026-12-23, re-added
 * isolated). Only the 16 repos Alisha sent; nothing else.
 * Wired one by one (owner 2026-12-23) into RepoLinksPanel only,
 * a non-PulseCut Production Tools tab. PulseCut scene building
 * never imports this module (test-enforced, diff gate vs 43872c2).
 * No ON/OFF: every tool is direct in that panel (owner 2026-12-23). No local model anywhere. Licence handling:
 * MIT/Apache ideas in original code with NOTICE; AGPL /
 * Sustainable Use / custom licences are ideas only.
 */
export * from './repoCapabilities';
export * from './cuePlan';
export * from './combinedPlan';
export * from './applyPlan';
export * from './qualityGate';
export interface RepoLinkCapability {
  repo: string; url: string; licence: string;
  capability: string; where: string; enabled: false;
}
export const REPO_LINK_CAPABILITIES: RepoLinkCapability[] = [
  { repo: 'rediumvex/ai-video-generator-claude', url: 'https://github.com/rediumvex/ai-video-generator-claude', licence: 'MIT', capability: 'transition/camera timing rules, camera presets, format templates', where: 'cuePlan.TRANSITION_PRESETS, repoCapabilities.CAMERA_PRESETS/formatTemplate', enabled: false },
  { repo: 'digitalsamba/agent-video-toolkit', url: 'https://github.com/digitalsamba/agent-video-toolkit', licence: 'MIT', capability: 'frame-deterministic cues, progress transitions, stagger plan', where: 'cuePlan.sceneCues/cueTransitionPlan', enabled: false },
  { repo: 'paperclipai/paperclip', url: 'https://github.com/paperclipai/paperclip', licence: 'MIT', capability: 'agent roles + owner approval gate', where: 'repoCapabilities.AGENT_ROLES', enabled: false },
  { repo: 'tt-a1i/archify', url: 'https://github.com/tt-a1i/archify', licence: 'Apache-2.0', capability: 'diagram kind by meaning, story/explainer clarity', where: 'repoCapabilities.diagramKindFor', enabled: false },
  { repo: 'code-yeongyu/oh-my-openagent', url: 'https://github.com/code-yeongyu/oh-my-openagent', licence: 'Sustainable Use (ideas only)', capability: 'parallel verify-and-retry idea', where: 'repoCapabilities.PRODUCTION_PIPELINE verify gate', enabled: false },
  { repo: 'heygen-com/hyperframes', url: 'https://github.com/heygen-com/hyperframes', licence: 'Apache-2.0', capability: 'deterministic frame timing idea', where: 'cuePlan.CUE_FPS/sceneCues', enabled: false },
  { repo: 'OpenMontageInc/OpenMontage', url: 'https://github.com/OpenMontageInc/OpenMontage', licence: 'AGPL-3.0 (ideas only)', capability: 'production pipeline + quality gates', where: 'repoCapabilities.PRODUCTION_PIPELINE', enabled: false },
  { repo: 'hypit-ai/hypit', url: 'https://github.com/hypit-ai/hypit', licence: 'custom (ideas only)', capability: 'word-anchored timing, variant plan', where: 'repoCapabilities.wordAnchor/keywordAnchor/variantPlan', enabled: false },
  { repo: 'ATH-MaaS/Pixelle-Video', url: 'https://github.com/ATH-MaaS/Pixelle-Video', licence: 'Apache-2.0', capability: 'topic template + provider slot (never required)', where: 'repoCapabilities.templateForTopic', enabled: false },
  { repo: 'HBAI-Ltd/Toonflow-app', url: 'https://github.com/HBAI-Ltd/Toonflow-app', licence: 'MIT (post-v1.1.8)', capability: 'storyboard cards + consistency bible', where: 'repoCapabilities.consistencyBible', enabled: false },
  { repo: 'nexu-io/openmotion', url: 'https://github.com/nexu-io/openmotion', licence: 'Apache-2.0', capability: 'Motion.md deterministic remake spec', where: 'repoCapabilities.motionSpecMarkdown', enabled: false },
  { repo: 'duixcom/Duix-Avatar', url: 'https://github.com/duixcom/Duix-Avatar', licence: 'custom (ideas only, heavy GPU)', capability: 'talking-avatar optional adapter slot, OFF', where: 'repoCapabilities.OPTIONAL_GPU_ADAPTER', enabled: false },
  { repo: 'krillinai/OpenCreator', url: 'https://github.com/krillinai/OpenCreator', licence: 'Apache-2.0', capability: 'translation/dubbing template + glossary memory', where: 'repoCapabilities.translationMemory', enabled: false },
  { repo: 'HKUDS/ViMax', url: 'https://github.com/HKUDS/ViMax', licence: 'MIT', capability: 'storyboard shot list (wide/medium/close, camera)', where: 'repoCapabilities.storyboardShots', enabled: false },
  { repo: 'zai-org/CogVideo', url: 'https://github.com/zai-org/CogVideo', licence: 'Apache-2.0 (2B, heavy GPU)', capability: 'text/image-to-video optional adapter slot, OFF', where: 'repoCapabilities.OPTIONAL_VIDEO_MODEL_ADAPTER', enabled: false },
  { repo: 'mutonby/openshorts', url: 'https://github.com/mutonby/openshorts', licence: 'MIT core (cloud excluded)', capability: 'shorts clip/reframe/caption plan + hook scores', where: 'repoCapabilities.shortsPlan/hookScores', enabled: false },
];
