import type { CanvasElement } from '../types/studio';
import { isStillSettingLabel } from './storyMotion';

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
  el: Pick<CanvasElement, 'label' | 'x' | 'y' | 'width' | 'height' | 'manualAdded'>
    & Partial<Pick<CanvasElement, 'type'>>,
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
      && el.x <= 1 && el.y <= 1 && el.width >= 98 && el.height >= 98)
    // Offline/PulseCut editorial scenes: the full-frame decorative
    // pattern is a background effect over the solid ground, not an
    // object. It used to own every empty-area click, appear in the
    // click-cycle stack, and stagger like an object (gaining a
    // fade-out exit, so the effect left before the cut, and eating
    // the first stagger slot). An object-sized pattern-visual asset
    // she placed is a real layer and stays clickable.
    || (el.type === 'pattern-visual'
      && el.x <= 1 && el.y <= 1 && el.width >= 98 && el.height >= 98)
    // Compiled sentence illustration: the still setting pieces are
    // background architecture, not objects — the river/lawn band
    // (100x51), the wide foreground reed/foreground/road band and
    // setting-background pieces (shelf, skyline) carry mostly
    // transparent boxes that sat OVER the separate object layers,
    // so a paused click on the hero ship's centre landed on the
    // reed band, and the hospital detail's centre on the street
    // road band. Same classifier that keeps these pieces still
    // (isStillSettingLabel): atmosphere (sun/cloud/birds), living
    // midground (train/ripple/people) and narrow foreground
    // objects (a lamp she can grab) stay clickable, and every
    // setting piece stays selectable/editable from the Layers
    // panel — once selected it is interactive on stage again.
    // Stagger reads this too, so a foreground ground band no
    // longer gains a fade-out exit and leaves before the cut.
    || (el.label.startsWith('Sentence illustration /')
      && isStillSettingLabel(el.label, el.width));
}

/**
 * Is the stage-percent point inside the layer as she sees it?
 * Rotation turns the box around its centre in pixel space, where
 * x-percent and y-percent are different lengths — so the test
 * runs in height-normalised units (x scaled by the stage aspect)
 * and rotates the point back into the layer's own axes. The
 * unrotated box test put a 90°-rotated wide bar in the click
 * stack at points where nothing is drawn, and left it out where
 * its visual strip actually is, so cycling skipped or invented
 * it depending on where she clicked.
 */
export function pointInElement(
  el: Pick<CanvasElement, 'x' | 'y' | 'width' | 'height' | 'rotation'>,
  px: number,
  py: number,
  aspect = 16 / 9,
): boolean {
  const rot = el.rotation ?? 0;
  if (!rot) {
    return px >= el.x && px <= el.x + el.width
      && py >= el.y && py <= el.y + el.height;
  }
  const dx = px * aspect - (el.x + el.width / 2) * aspect;
  const dy = py - (el.y + el.height / 2);
  const rad = (-rot * Math.PI) / 180;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return Math.abs(lx) <= (el.width * aspect) / 2
    && Math.abs(ly) <= el.height / 2;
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
  aspect = 16 / 9,
): string | null {
  const stack = elements
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !item.hidden && !isDecorativeOverlay(item)
      && pointInElement(item, px, py, aspect))
    // Paint order, top first: zIndex, and for equal zIndex the
    // later element paints on top (DOM order) — cycling must
    // visit layers in the order she sees them stacked.
    .sort((a, b) => b.item.zIndex - a.item.zIndex || b.index - a.index)
    .map(({ item }) => item);
  if (!stack.length) return null;
  const idx = stack.findIndex(item => item.id === currentId);
  if (idx >= 0) return stack.length > 1 ? stack[(idx + 1) % stack.length].id : null;
  // Current selection is a decorative overlay (or outside the stack):
  // hand the click to the topmost real object layer under it.
  return stack[0].id;
}
