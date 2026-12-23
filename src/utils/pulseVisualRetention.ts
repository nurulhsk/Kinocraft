import type {CanvasElement,Scene} from '../types/studio';

// Real raster/media images, not generated vector documents or SVG icons.
export function isRealPulsePhoto(e:Pick<CanvasElement,'type'|'imageUrl'|'vectorForge'|'vectorGraphic'>):boolean {
 return e.type==='image'&&typeof e.imageUrl==='string'&&!!e.imageUrl.trim()&&!e.vectorForge&&!e.vectorGraphic
  &&!/^data:image\/svg\+xml[;,]/i.test(e.imageUrl)&&!/\.svg(?:[?#]|$)/i.test(e.imageUrl);
}
export const isCompiledPulseIllustration=(e:CanvasElement):boolean=>!!e.fullBleed&&
 (e.label.startsWith('Sentence illustration /')||e.label.startsWith('Vector Forge /')||e.id.includes('-pulse-vf-'));
export const hasVisiblePulsePhoto=(scene:Scene):boolean=>!!scene.backgroundImage||scene.elements.some(e=>!e.hidden&&e.opacity>0&&(!e.clipWindow||(e.clipWindow.end>Math.max(0,e.clipWindow.start)&&e.clipWindow.start<scene.duration))&&isRealPulsePhoto(e));
