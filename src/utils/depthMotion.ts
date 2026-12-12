import type { CanvasElement, Scene } from '../types/studio';
import type { CameraPose } from './cameraMotion';
import { parentChain } from './layerLink';

/** 0 = screen-fixed, 1 = normal camera plane, 2 = exaggerated foreground. */
export interface DepthMotion { factor: number }
export const depthFactor = (settings?: DepthMotion): number => Number.isFinite(settings?.factor) ? Math.max(0, Math.min(2, settings!.factor)) : 1;
export function layerDepthFactor(scene: Scene, element: CanvasElement): number {
  const root = parentChain(scene.elements, element.id)[0] ?? element;
  return depthFactor(root.depthMotion);
}
/** Compute a separate virtual camera for a depth plane; background keeps normal camera framing. */
export function depthCamera(camera: CameraPose, factor: number): CameraPose {
  const f = depthFactor({factor});
  return {x:50+(camera.x-50)*f, y:50+(camera.y-50)*f, zoom:1+(camera.zoom-1)*f};
}
/** Applied inside the regular camera transform, before layer and parenting transforms. */
export function applyDepthMotion(ctx: Pick<CanvasRenderingContext2D,'translate'|'scale'>, camera: CameraPose, factor: number, width: number, height: number): void {
  if (factor === 1) return;
  const target=depthCamera(camera,factor), ratio=target.zoom/camera.zoom;
  ctx.translate(camera.x*width/100,camera.y*height/100);
  ctx.scale(ratio,ratio);
  ctx.translate(-target.x*width/100,-target.y*height/100);
}
