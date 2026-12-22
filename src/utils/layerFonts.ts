import type { CanvasElement, CaptionFontFamily, VideoProject } from '../types/studio';
import { getCaptionFontCss } from './captionEngine';
import { requireCaptionFont, isCustomCaptionFont } from './captionFonts';

// The Inspector exposes font selection only for dedicated text layers.
export function showsLayerFontControl(type: CanvasElement['type']): boolean {
  return type === 'heading' || type === 'body';
}

// Retain existing rendering support for saved font overrides on older projects.
export function supportsLayerFont(type: CanvasElement['type']): boolean {
  return !['image', 'shape', 'graphic-shape', 'pattern-visual', 'animated-graphic'].includes(type);
}
export function layerFontCss(el: Pick<CanvasElement, 'type' | 'fontFamily'>): string | undefined {
  return supportsLayerFont(el.type) && el.fontFamily ? getCaptionFontCss(el.fontFamily) : undefined;
}
export function layerCanvasFont(el: Pick<CanvasElement, 'type' | 'fontFamily'>, original: string): string {
  const family = layerFontCss(el);
  return family ? original.replace(/^(.*?\b\d+(?:\.\d+)?px)\s+.*$/, `$1 ${family}`) : original;
}
export async function requireLayerFonts(project: Pick<VideoProject, 'scenes'>): Promise<void> {
  const ids = new Set<CaptionFontFamily>();
  for (const scene of project.scenes) for (const el of scene.elements) {
    if (!el.hidden && supportsLayerFont(el.type) && isCustomCaptionFont(el.fontFamily)) ids.add(el.fontFamily);
  }
  await Promise.all([...ids].map(requireCaptionFont));
}
