import type { CanvasElement } from '../types/studio';
/** Lock protects content; explicit visibility and unlock remain available. */
export function canPatchLayer(element: Pick<CanvasElement, 'locked'>, patch: Partial<CanvasElement>): boolean {
  return !element.locked || Object.keys(patch).every(key => key === 'locked' || key === 'hidden');
}
