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
/**
 * Compute a separate virtual camera for a depth plane; background keeps
 * normal camera framing.
 *
 * Depth scales what the eye perceives, at every instant of the move —
 * not just the endpoints. Perceived zoom rate is d(ln zoom)/dt and
 * perceived pan is the screen offset (50-focus)*zoom, so the plane
 * takes zoom^factor and a focus offset that keeps its screen offset
 * exactly factor times the camera's. The old linear form
 * (zoom 1+(z-1)*f, focus offset *f) drifted mid-move: at factor 2
 * under a 1->2 push-in the foreground screen offset grew 30->90
 * (3x) while the camera's grew 15->30 (2x), so foreground layers
 * rushed sideways and their zoom rate fell from 2x to 1.33x the
 * camera's; a far plane at 0.5 accelerated instead. Now both rates
 * hold at exactly factor times the camera's throughout, matching
 * the log-zoom / screen-space pan the camera itself uses.
 * Factor 0 stays screen-fixed and factor 1 stays identical.
 */
export function depthCamera(camera: CameraPose, factor: number): CameraPose {
  const f = depthFactor({factor});
  // Full-bleed always (owner 2026-12-24: the frame may move, but
  // the empty background behind it must never show). Zoom never
  // drops below 1 on ANY plane — factor 1 included: it used to
  // return the pose untouched, so a sub-1 zoom or an over-panned
  // focus on the normal plane shrank the whole frame inside the
  // stage and exposed the bare background around it. The focus
  // offset is clamped inside the overscan margin
  // (50 - 50/planeZoom) so a whole-frame background layer always
  // covers the frame edge to edge, at any pan. A valid pose
  // (zoom >= 1, focus inside the margin) passes through identical.
  const zoom = Number.isFinite(camera.zoom) ? Math.max(1, camera.zoom) : 1;
  const planeZoom = Math.max(1, Math.pow(zoom, f));
  // Focus offset in scene space that yields screen offset = f * camera's:
  // (50-xPlane)*planeZoom = f*(50-x)*zoom  =>  xPlane-50 = f*(x-50)*zoom/planeZoom.
  const offsetScale = f * zoom / planeZoom;
  const margin = 50 - 50 / planeZoom;
  const clampOffset = (v: number) => 50 + Math.max(-margin, Math.min(margin, (v - 50) * offsetScale));
  return {
    x: clampOffset(camera.x),
    y: clampOffset(camera.y),
    zoom: planeZoom,
  };
}
/** Applied inside the regular camera transform, before layer and parenting transforms. */
export function applyDepthMotion(ctx: Pick<CanvasRenderingContext2D,'translate'|'scale'>, camera: CameraPose, factor: number, width: number, height: number): void {
  if (factor === 1) return;
  const target=depthCamera(camera,factor), ratio=target.zoom/camera.zoom;
  ctx.translate(camera.x*width/100,camera.y*height/100);
  ctx.scale(ratio,ratio);
  ctx.translate(-target.x*width/100,-target.y*height/100);
}
