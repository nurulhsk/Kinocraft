import type { CanvasElement } from '../types/studio';
import { markManualFields } from './manualEdit';

/**
 * Owner architecture verdict 2026-12-24: every layer is separate
 * and she can move it herself. Layer order on stage is paint
 * order — zIndex first, and for equal zIndex the element array
 * order (CSS z ties paint in DOM order, last on top). The old
 * bring-forward/send-back was `zIndex ± 1` floored at 1, which
 * broke on real generated scenes: compiled/bridge layers live at
 * negative z (backdrop -12, planes 10+), so pressing send-back
 * on the backdrop RAISED it to z=1, a z=1 layer could never go
 * lower, and the bridge type trio (eyebrow/headline/body, all
 * z=20) jumped two steps per press. The Layers panel also sorted
 * by zIndex alone, so equal-z rows read in the opposite order to
 * the stage. One paint-order definition now drives the panel,
 * the timeline rows and the move itself.
 */

/** Bottom-to-top as painted: zIndex, ties by array order. */
export function paintOrder(elements: readonly CanvasElement[]): CanvasElement[] {
  return elements
    .map((el, index) => ({ el, index }))
    .sort((a, b) => a.el.zIndex - b.el.zIndex || a.index - b.index)
    .map(({ el }) => el);
}

/** Top-to-bottom for the Layers panel / layer timeline rows. */
export function panelOrder(elements: readonly CanvasElement[]): CanvasElement[] {
  return paintOrder(elements).reverse();
}

/**
 * Move one layer exactly one step in paint order. The layer and
 * its immediate neighbour exchange paint keys (array position and
 * zIndex), so the total order changes by that one transposition
 * and nothing else — negative-z setting layers, equal-z type
 * layers and wide z gaps all step once, never jump or stick.
 * Both zIndex values are marked as her field-level choice, so
 * Build Scenes regeneration lands the regenerated layers under
 * her order. Already at the edge, locked, or unknown id: the
 * same array back, no change. A locked neighbour is never
 * crossed either: swapping with it would change the locked
 * layer's own order and mark it as her choice.
 *
 * Equal zIndex needs more than the swap: both layers keep the
 * shared z, so the new order lived only in array position —
 * and regeneration rebuilds the array in generated order, so
 * her equal-z move (headline below eyebrow, both z=20) silently
 * reverted on the next Build Scenes. The whole equal-z group
 * therefore gets tiny fractional rank z values around the
 * shared z, in the desired order, each marked as her
 * field-level choice: regeneration carries those z values onto
 * the regenerated layers and her order stands whatever array
 * order generation rebuilds. The ranks stay inside the gap to
 * the nearest distinct z on either side, so no other layer's
 * relative order changes.
 */
export function moveLayerOrder(
  elements: readonly CanvasElement[],
  elementId: string,
  direction: 'up' | 'down',
): CanvasElement[] {
  const order = paintOrder(elements);
  const pos = order.findIndex(el => el.id === elementId);
  if (pos < 0 || order[pos].locked) return elements as CanvasElement[];
  const neighbourPos = direction === 'up' ? pos + 1 : pos - 1;
  if (neighbourPos < 0 || neighbourPos >= order.length) return elements as CanvasElement[];
  const target = order[pos];
  const neighbour = order[neighbourPos];
  if (neighbour.locked) return elements as CanvasElement[];
  const targetIndex = elements.indexOf(target);
  const neighbourIndex = elements.indexOf(neighbour);
  const next = [...elements];
  next[targetIndex] = neighbour;
  next[neighbourIndex] = target;
  if (target.zIndex !== neighbour.zIndex) {
    next[targetIndex] = markManualFields(neighbour, { zIndex: target.zIndex });
    next[neighbourIndex] = markManualFields(target, { zIndex: neighbour.zIndex });
    return next;
  }
  const shared = target.zIndex;
  const desired = [...order];
  [desired[pos], desired[neighbourPos]] = [desired[neighbourPos], desired[pos]];
  const group = desired.filter(el => el.zIndex === shared);
  // The rank encoding rewrites every group member's z, so a
  // locked member anywhere in the group blocks the move rather
  // than having its z rewritten under the lock.
  if (group.some(el => el.locked)) return elements as CanvasElement[];
  const groupStart = order.findIndex(el => el.zIndex === shared);
  const groupEnd = groupStart + group.length - 1;
  const gapBelow = groupStart > 0 ? shared - order[groupStart - 1].zIndex : 1;
  const gapAbove = groupEnd < order.length - 1 ? order[groupEnd + 1].zIndex - shared : 1;
  const halfSpan = Math.min(0.001, gapBelow / 2, gapAbove / 2);
  if (!(halfSpan > 0)) return elements as CanvasElement[];
  const rankZ = new Map(group.map((el, rank) => [
    el,
    shared - halfSpan + (2 * halfSpan * (rank + 1)) / (group.length + 1),
  ]));
  return next.map(el => rankZ.has(el)
    ? markManualFields(el, { zIndex: rankZ.get(el)! })
    : el);
}
