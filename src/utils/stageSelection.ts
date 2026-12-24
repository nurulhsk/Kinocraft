import type { CanvasElement } from '../types/studio';

/**
 * Owner architecture verdict 2026-12-24: background and object are
 * separate layers. Full-frame decorative/effect layers (backdrop,
 * background pattern effect, grade, text scrim, song dim, particles,
 * letterbox) sit over or under the separate object layers — while
 * editing they must never swallow the click meant for an object.
 * They stay selectable in the Layers panel; once selected they are
 * interactive on stage, and clicking them again cycles selection to
 * the topmost real layer under the same point instead of trapping
 * her on a full-frame overlay with no way to reach the object.
 */
export function isDecorativeOverlay(el: Pick<CanvasElement, 'label'>): boolean {
  return /^Director (background|backdrop|grade overlay|text scrim|song dim|particles|letterbox)/.test(el.label)
    // Typographic scenes: colour-block ground is the still background and
    // pattern ground is the effect layer over it — same rule, the object
    // layers above them (badge, disc, card, bar) own the stage click.
    || el.label === 'Scene Template / colour-block ground'
    || el.label === 'Vector Forge / pattern ground';
}

/** Next layer to select when she clicks the already-selected layer
 * again at (px, py) in stage percent: the next real (non-decorative)
 * layer underneath, wrapping around. A selected decorative overlay
 * cycles to the topmost real layer under the point. Null = keep. */
export function cycleSelectionAt(
  elements: readonly CanvasElement[],
  currentId: string,
  px: number,
  py: number,
): string | null {
  const stack = elements
    .filter(item => !item.hidden && !isDecorativeOverlay(item)
      && px >= item.x && px <= item.x + item.width
      && py >= item.y && py <= item.y + item.height)
    .sort((a, b) => b.zIndex - a.zIndex);
  if (!stack.length) return null;
  const idx = stack.findIndex(item => item.id === currentId);
  if (idx >= 0) return stack.length > 1 ? stack[(idx + 1) % stack.length].id : null;
  // Current selection is a decorative overlay (or outside the stack):
  // hand the click to the topmost real object layer under it.
  return stack[0].id;
}
