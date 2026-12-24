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
export function isDecorativeOverlay(
  el: Pick<CanvasElement, 'label' | 'x' | 'y' | 'width' | 'height' | 'manualAdded'>,
): boolean {
  // Her own added layer is never click-through, whatever she named it.
  if (el.manualAdded) return false;
  return /^Director (background|backdrop|grade overlay|text scrim|song dim|particles|letterbox)/.test(el.label)
    // Typographic scenes: colour-block ground is the still background and
    // pattern ground is the effect layer over it — same rule, the object
    // layers above them (badge, disc, card, bar) own the stage click.
    || el.label === 'Scene Template / colour-block ground'
    || el.label === 'Vector Forge / pattern ground'
    // VectorForge staged scenes: the still background part and the
    // atmosphere effect part (rain/clouds/stars/bunting on the 103%
    // overscan box) are setting, not objects — the subject parts
    // sharing the artwork box own the click.
    || /^Vector Forge \/ Background( effect)?\b/.test(el.label)
    // Compiled sentence illustration: paper grain and the foreground
    // frame are effect layers OVER the objects (grain sits topmost
    // with a box covering most of the frame), so a paused click on
    // the hero landed on grain and the object could not be reached
    // on stage at all. Effect may drift; it never owns the click.
    || /^Sentence illustration \/ .+ \/ (Paper grain|Foreground frame\b.*)( \(\d+\))?$/.test(el.label)
    // The compiled background plane is the one full-frame layer
    // (object planes own smaller boxes); like the Director backdrop
    // it is click-through while editing and selectable in the panel,
    // and click-cycling never traps her on it.
    || (el.label.startsWith('Sentence illustration /')
      && el.x <= 1 && el.y <= 1 && el.width >= 98 && el.height >= 98);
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
