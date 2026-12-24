import type { NarrativeScene } from './pulseNarrative';
import type { CanvasElement } from '../types/studio';

// Conservative object grammar: only isolated image compositions,
// never data or captions. Background never moves (owner
// 2026-12-24 19:21 IST) — the old whole-frame camera push/pull
// dragged the background with it, so the same lean-in/lean-out
// now lives on the separate object layer itself as a gentle
// scale track. The background stays still; the object carries
// the movement and stays individually editable. A camera the
// user sets by hand is untouched by this plan.
export function planPulseObjectMotion(
  elements: readonly CanvasElement[],
  duration: number,
  context: Pick<NarrativeScene, 'role' | 'relation'>,
  text: string,
  previous?: readonly CanvasElement[],
): CanvasElement[] | undefined {
  if (!Number.isFinite(duration) || duration < 3 || elements.length !== 1
    || elements[0].type !== 'image' || context.relation === 'continuation'
    || context.relation === 'contrast') return undefined;
  const e = elements[0];
  if (e.hidden || e.locked || e.physicsMotion || e.depthMotion || e.layerLink
    || (e.loopAnimation && e.loopAnimation !== 'none') || (e.rotation ?? 0) !== 0
    || ![e.x, e.y, e.width, e.height].every(Number.isFinite)
    || e.width <= 0 || e.height <= 0) return undefined;
  if ((e.clipWindow?.start ?? 0) > .25
    || Object.values(e.motionTracks ?? {}).some(keys => keys.length > 0)) return undefined;
  const reflective = /\b(?:loss|grief|silence|lonely|remember|memory|peace|quiet|hope)\b/i.test(text);
  const urgent = /\b(?:danger|urgent|crisis|suddenly|threat|warning)\b/i.test(text);
  const pull = context.role === 'closing' || context.relation === 'conclusion' || reflective;
  const zoom = urgent && !reflective ? 1.055 : 1.035;
  const from = pull ? zoom : 1;
  const to = pull ? 1 : zoom;
  // Avoid repeating the identical object move on consecutive scenes.
  const prevScale = previous?.length === 1 ? previous[0].motionTracks?.scale : undefined;
  if (prevScale?.length === 2 && prevScale[0].value === from && prevScale[1].value === to) {
    return undefined;
  }
  // The scaled object layer must stay inside the frame at its
  // largest: expansion is centred, background untouched.
  const growX = (e.width * (zoom - 1)) / 2;
  const growY = (e.height * (zoom - 1)) / 2;
  if (e.x - growX < 0 || e.y - growY < 0
    || e.x + e.width + growX > 100 || e.y + e.height + growY > 100) return undefined;
  return [{
    ...e,
    motionTracks: {
      ...e.motionTracks,
      scale: [
        { at: .1, value: from, easing: 'smooth' as const },
        { at: .95, value: to, easing: 'smooth' as const },
      ],
    },
  }];
}
