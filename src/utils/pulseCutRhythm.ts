import type { CanvasElement, Scene } from '../types/studio';

/**
 * Editorial cut rhythm (owner verdict 2026-12-23: content-rich sea
 * video had no emotion, entry motion then still, only 2-3 cuts in
 * 73s; PulseCut used to make very good cuts/scenes).
 * Long caption scenes are split into shots every few seconds at
 * clause/word boundaries aligned to the caption (SRT) timing, each
 * shot with continuous camera/light motion for its whole duration
 * (not entry-only) and an emotion read from the words: dread pushes
 * in slowly and darkens, wonder opens up, reveal punches closer,
 * calm drifts. Cuts are mostly hard cuts; dissolves/dips are earned
 * at chapter or emotion turns. VectorForge stays OFF.
 */
export type ShotEmotion = 'dread' | 'wonder' | 'reveal' | 'calm' | 'drive';
export function shotEmotion(caption: string): ShotEmotion {
  const c = caption.toLowerCase();
  if (/dark|gone|forever|never|lost|death|resting|silence|empty|alone|deepest|trench/.test(c)) return 'dread';
  if (/better maps|mars|wonder|beautiful|amazing|own light|glow|alive|discover/.test(c)) return 'wonder';
  if (/still|actually|but|yet|only|already|ever filmed|first/.test(c)) return 'reveal';
  if (/drift|float|calm|quiet|slow|gentle|rest/.test(c)) return 'calm';
  return 'drive';
}
const MAX_SHOT = 2.9, TARGET_SHOT = 2.02; // owner: this 73.9s audio = 36 scenes/cuts

/** Split caption into shot chunks at clause boundaries, word-timed. */
export function shotChunks(caption: string, duration: number): { text: string; startSec: number; endSec: number }[] {
  const words = caption.split(/\s+/).filter(Boolean);
  const shots = Math.max(1, Math.round(duration / TARGET_SHOT));
  if (shots === 1 || words.length < 2) return [{ text: caption, startSec: 0, endSec: duration }];
  // Prefer breaking after clause punctuation near even word splits.
  const breaks: number[] = [];
  for (let s = 1; s < shots; s++) {
    const ideal = Math.round((words.length * s) / shots);
    let best = ideal, bestScore = 1e9;
    for (let i = Math.max(1, ideal - 3); i <= Math.min(words.length - 1, ideal + 3); i++) {
      const punct = /[,;:—-]$/.test(words[i - 1]) ? -3 : /\.$/.test(words[i - 1]) ? -4 : 0;
      const score = Math.abs(i - ideal) + punct + (breaks.includes(i) ? 100 : 0);
      if (score < bestScore) { bestScore = score; best = i; }
    }
    if (!breaks.includes(best)) breaks.push(best);
  }
  breaks.sort((a, b) => a - b);
  const bounds = [0, ...breaks, words.length];
  // Equal time slices (caption/SRT timing), words assigned to the
  // nearest slice so no shot stretches waiting for sparse words.
  return bounds.slice(0, -1).map((start, i) => ({
    text: words.slice(start, bounds[i + 1]).join(' '),
    startSec: +(duration * i / (bounds.length - 1)).toFixed(3),
    endSec: +(duration * (i + 1) / (bounds.length - 1)).toFixed(3),
  }));
}

const roleOf = (e: CanvasElement) =>
  /far background/.test(e.label) ? 'far' : /mid environment/.test(e.label) ? 'mid'
  : /subject/.test(e.label) ? 'subject' : /props/.test(e.label) ? 'props'
  : /foreground|mote/.test(e.label) ? 'fg' : 'other';

/** Continuous whole-shot motion: camera scale journey + parallax pan
 *  + light breathing, amplitude/direction set by emotion and shot
 *  position (wide -> closer -> detail -> pull-back breathing room). */
function shotMotion(e: CanvasElement, emotion: ShotEmotion, shotIdx: number, shotCount: number): CanvasElement {
  const role = roleOf(e);
  const depth = { far: 0.25, mid: 0.5, subject: 1, props: 0.8, fg: 1.4, other: 0.6 }[role];
  const arc = shotCount <= 1 ? 0.5 : shotIdx / (shotCount - 1); // 0 wide .. 1 pull
  const push = emotion === 'dread' ? 0.16 : emotion === 'reveal' ? 0.13 : emotion === 'wonder' ? -0.05 : emotion === 'calm' ? 0.04 : 0.09;
  const base = 1 + arc * 0.1; // each cut lands closer than the last
  const scaleEnd = base + push * depth + (shotIdx === shotCount - 1 && shotCount > 1 ? -0.06 : 0);
  const panDir = shotIdx % 2 === 0 ? 1 : -1;
  const pan = (emotion === 'calm' ? 1.2 : 2.2) * depth * panDir;
  const light = emotion === 'dread' ? [1, 0.82] : emotion === 'wonder' ? [0.92, 1] : [0.97, 1];
  const keys = (a: number, b: number) => [
    { at: 0, value: +a.toFixed(4), easing: 'smooth' as const },
    { at: 0.55, value: +((a + b) / 2 + (b - a) * 0.12).toFixed(4), easing: 'smooth' as const },
    { at: 1, value: +b.toFixed(4), easing: 'smooth' as const },
  ];
  return {
    ...e,
    delay: Math.min(e.delay || 0, 0.25),
    animDuration: Math.min(e.animDuration || 0.7, 0.7),
    loopAnimation: e.loopAnimation && e.loopAnimation !== 'none' ? e.loopAnimation : (role === 'subject' || role === 'props' || role === 'fg' ? 'float' : e.loopAnimation),
    motionTracks: {
      scale: keys(base, scaleEnd),
      x: keys(50 - pan / 2, 50 + pan / 2),
      y: keys(50 + depth * (emotion === 'dread' ? 1.4 : 0.7), 50 - depth * (emotion === 'dread' ? 1.4 : 0.7)),
      ...(role === 'props' || role === 'subject' ? { opacity: keys(light[0] * (e.opacity ?? 1), light[1] * (e.opacity ?? 1)) } : {}),
    },
  };
}

export function applyPulseCutRhythm(scenes: Scene[]): { scenes: Scene[]; cuts: number; issues: string[] } {
  const out: Scene[] = [];
  let prevEmotion: ShotEmotion | null = null;
  for (const scene of scenes) {
    const emotion = shotEmotion(scene.caption);
    const chunks = scene.duration > MAX_SHOT ? shotChunks(scene.caption, scene.duration)
      : [{ text: scene.caption, startSec: 0, endSec: scene.duration }];
    chunks.forEach((chunk, i) => {
      const dur = +(chunk.endSec - chunk.startSec).toFixed(3);
      const chapterTurn = i === 0 && prevEmotion !== null && emotion !== prevEmotion;
      const earned = chapterTurn && (emotion === 'dread' || emotion === 'wonder');
      out.push({
        ...scene,
        id: chunks.length > 1 ? `${scene.id}-shot${i + 1}` : scene.id,
        title: `${scene.title} · ${emotion} shot ${i + 1}/${chunks.length}`,
        duration: dur,
        caption: chunk.text,
        captionWindow: { startSec: 0, endSec: dur },
        captionRows: [{ text: chunk.text, startSec: 0, endSec: dur }],
        transition: out.length === 0 ? scene.transition : earned ? (emotion === 'dread' ? 'dip-black' : 'blur-dissolve') : 'cut',
        transitionDuration: earned ? 0.55 : 0.2,
        transitionSource: 'smart',
        transitionReason: `editorial ${emotion} cut ${i + 1}/${chunks.length} at caption ${chunk.startSec}s`,
        elements: scene.elements.map(e => e.hidden ? e : shotMotion(structuredClone(e), emotion, i, chunks.length)),
      });
    });
    prevEmotion = emotion;
  }
  return { scenes: out, cuts: Math.max(0, out.length - 1), issues: verifyCutRhythm(out) };
}

export function verifyCutRhythm(scenes: Scene[]): string[] {
  const issues: string[] = [];
  const total = scenes.reduce((n, s) => n + s.duration, 0);
  scenes.forEach((s, i) => {
    if (s.duration > 3.4) issues.push(`shot ${i + 1}: ${s.duration.toFixed(1)}s too long, no cut`);
    const moving = s.elements.filter(e => !e.hidden && e.motionTracks?.scale && e.motionTracks?.x);
    if (moving.length < 3) issues.push(`shot ${i + 1}: only ${moving.length} continuously moving layers`);
    if (s.elements.some(e => !e.hidden && e.vectorForge)) issues.push(`shot ${i + 1}: VectorForge layer`);
  });
  if (total > 20 && scenes.length < total / 2.6) issues.push(`only ${scenes.length} shots in ${total.toFixed(0)}s`);
  return [...new Set(issues)];
}
export function cutRhythmScore(scenes: Scene[]): number {
  const total = scenes.reduce((n, s) => n + s.duration, 0) || 1;
  return Math.round(scenes.length * 10 + (scenes.length / total) * 100 - verifyCutRhythm(scenes).length * 25);
}
