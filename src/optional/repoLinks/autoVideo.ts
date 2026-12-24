/**
 * Auto-video pipeline plan (owner 2026-12-24: "একটা স্যাম্পেল
 * বানিয়ে দেখাও" — show one sample first).
 *
 * Owner style (2026-12-24): simple, plain icon-based design —
 * beautiful background, illustration where needed, typography
 * scenes, PNG-style objects, clean elements. Realistic visuals
 * are NOT needed and no realistic video model is used. This
 * module is the director: title/script in, per-line scene
 * plan out — visual subject, flat icon/illustration design,
 * motion direction, voice/caption timing — rendered by
 * Kinocraft's own layered-shape engines.
 *
 * Direct, no ON/OFF (owner 2026-12-23). PulseCut is not
 * touched: this reads text and returns a plan, nothing else.
 */

export type AutoVideoAspect = '16:9' | '9:16' | '1:1';

/** Layout recomposes for the chosen frame — never crop/stretch. */
export function layoutForAspect(aspect: AutoVideoAspect): string {
  switch (aspect) {
    case '9:16': return 'Vertical: badge + huge headline stacked, central icon, cards full-width, caption pill bottom';
    case '1:1': return 'Square: headline top, icon centre, cards two-column, caption pill bottom';
    default: return 'Horizontal: headline left, icon/cards right, caption pill bottom';
  }
}

export type SceneGrammar = 'hook' | 'comparison' | 'card-list' | 'counter-finale' | 'typography';
const GRAMMAR_ROTATION: SceneGrammar[] = ['hook', 'comparison', 'card-list', 'counter-finale'];

export interface AutoVideoScene {
  scene: number;
  grammar: SceneGrammar;
  line: string;
  /** What the viewer must see for this line, in plain words. */
  visual: string;
  /** Flat icon/illustration/typography design for this scene. */
  visualPrompt: string;
  motion: string;
  /** Estimated voice seconds for the line; caption shows for this span. */
  voiceSec: number;
  captionStartSec: number;
}

export interface AutoVideoPlan {
  title: string;
  aspect: AutoVideoAspect;
  layout: string;
  scenes: AutoVideoScene[];
  totalSec: number;
  provider: {
    status: 'icon-engine';
    label: string;
    note: string;
  };
}

/** Subject rules: Bengali + English, most specific first. */
const VISUALS: [RegExp, string, string, string][] = [
  [/এভারেস্ট|everest/i,
    'Mount Everest peak completely underwater, immense depth around it',
    'Flat explainer design: big Bengali typography, simple snow-peak mountain icon sinking into layered flat wave shapes, depth ruler with counter, bubbles as clean circles, deep teal gradient background',
    'Slow descending dolly past the submerged peak'],
  [/লাল আলো|red light/i,
    'Red light disappearing as the camera sinks into darkness, faint glowing plankton',
    'Flat explainer design: background gradient darkening with depth, one big red light dot fading out with a cross line, simple glowing fish icons, depth counter, bold typography',
    'Continuous descent from twilight into darkness'],
  [/টাইটানিক|titanic|shipwreck/i,
    'Titanic wreck on the dark ocean floor in a sweeping submersible light',
    'Flat explainer design: simple shipwreck icon with portholes and broken masts on a dark trench shape, sweeping light-beam cone, pale snailfish icon, strong depth typography',
    'Slow glide alongside the wreck as light sweeps it'],
  [/চ্যালেঞ্জার|challenger|trench|খাদ/i,
    'The deepest ocean trench falling away into blackness',
    'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
    'Slow push forward over the trench edge'],
  [/সমুদ্র|সাগর|sea|ocean/i,
    'Open ocean surface and waves under a wide sky',
    'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
    'Slow aerial push over the waves'],
  [/পাহাড়|mountain|peak/i,
    'Mountain peak above clouds at first light',
    'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
    'Slow orbit around the peak'],
  [/বন|জঙ্গল|forest|tree/i,
    'Dense green forest with light through the canopy',
    'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
    'Slow push through the trees'],
  [/গ্রাম|village/i,
    'Quiet Bengali village, mud houses and green fields',
    'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
    'Slow aerial drift over the village'],
  [/শহর|city/i,
    'City streets and buildings in evening light',
    'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
    'Slow aerial push through the city'],
  [/আকাশ|তারা|space|star|moon/i,
    'Night sky full of stars over a dark horizon',
    'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
    'Slow tilt up into the stars'],
];

const FALLBACK: [string, string, string] = [
  'A clear visual that shows exactly what this line is about',
  'Flat icon/illustration design on a beautiful gradient background, layered shapes, clean typography, smooth easing motion',
  'Slow smooth push-in',
];

/** Split a script into spoken lines (Bengali danda, ., !, ?). */
export function splitScriptLines(script: string): string[] {
  return script
    .split(/(?<=[।.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
}

/** Rough Bengali/English narration timing: ~2.2 words per second. */
export function estimateVoiceSec(line: string): number {
  const words = line.split(/\s+/).filter(Boolean).length;
  return Math.max(2.5, Math.round((words / 2.2) * 10) / 10);
}

export function planAutoVideo(
  title: string,
  script: string,
  aspect: AutoVideoAspect = '16:9',
): AutoVideoPlan {
  const lines = splitScriptLines(script);
  let clock = 0;
  const scenes: AutoVideoScene[] = lines.map((line, i) => {
    const hit = VISUALS.find(([rx]) => rx.test(line));
    const [visual, visualPrompt, motion] = hit
      ? [hit[1], hit[2], hit[3]]
      : FALLBACK;
    const voiceSec = estimateVoiceSec(line);
    const scene: AutoVideoScene = {
      scene: i + 1,
      grammar: GRAMMAR_ROTATION[i % GRAMMAR_ROTATION.length],
      line,
      visual,
      visualPrompt,
      motion,
      voiceSec,
      captionStartSec: Math.round(clock * 10) / 10,
    };
    clock += voiceSec;
    return scene;
  });
  return {
    title: title.trim(),
    aspect,
    layout: layoutForAspect(aspect),
    scenes,
    totalSec: Math.round(clock * 10) / 10,
    provider: {
      status: 'icon-engine',
      label: 'Kinocraft icon/illustration engine',
      note: 'Scenes are designed and animated by Kinocraft code — icons, illustration, typography, layered PNG-style objects. No realistic video model needed.',
    },
  };
}

export function autoVideoPlanText(plan: AutoVideoPlan): string {
  const head = `Auto-video plan: ${plan.title}\nAspect ${plan.aspect} — ${plan.layout}\n${plan.scenes.length} scenes · about ${plan.totalSec}s\nEngine: ${plan.provider.label} — ${plan.provider.note}`;
  const body = plan.scenes.map(s =>
    `\nScene ${s.scene} [${s.grammar}] (${s.captionStartSec}s, voice ${s.voiceSec}s)\n  Line: ${s.line}\n  Visual: ${s.visual}\n  Motion: ${s.motion}\n  Design: ${s.visualPrompt}`,
  ).join('\n');
  return head + '\n' + body;
}
