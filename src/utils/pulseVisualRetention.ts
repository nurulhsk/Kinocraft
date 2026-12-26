import type {CanvasElement,Scene} from '../types/studio';

// Real raster/media images, not generated vector documents or SVG icons.
export function isRealPulsePhoto(e:Pick<CanvasElement,'type'|'imageUrl'|'vectorForge'|'vectorGraphic'>):boolean {
 return e.type==='image'&&typeof e.imageUrl==='string'&&!!e.imageUrl.trim()&&!e.vectorForge&&!e.vectorGraphic
  &&!/^data:image\/svg\+xml[;,]/i.test(e.imageUrl)&&!/\.svg(?:[?#]|$)/i.test(e.imageUrl);
}
export const isCompiledPulseIllustration=(e:CanvasElement):boolean=>!!e.fullBleed&&
 (e.label.startsWith('Sentence illustration /')||e.label.startsWith('Vector Forge /')||e.id.includes('-pulse-vf-'));
export const hasVisiblePulsePhoto=(scene:Scene):boolean=>{
 if(scene.backgroundType==='image'&&typeof scene.backgroundImage==='string'&&scene.backgroundImage.trim())return true;
 return scene.elements.some(e=>{
  const w=e.clipWindow??{start:0,end:scene.duration};
  return isRealPulsePhoto(e)&&!e.hidden&&[e.opacity,e.width,e.height,e.x,e.y,e.delay,w.start,w.end].every(Number.isFinite)&&
   e.opacity>.01&&e.width>0&&e.height>0&&e.x<100&&e.y<100&&e.x+e.width>0&&e.y+e.height>0&&
   Math.max(0,w.start)+Math.max(0,e.delay)<Math.min(scene.duration,w.end);
 });
};

/** Compiled diagram/typographic primary design (owner 2026-12-23):
 * designed type + diagram motif is the scene's visual, retained
 * exactly like a compiled illustration — never discarded for a
 * generic vault icon and then force-redrawn as illustration. */
export const isCompiledPulseDesign=(e:CanvasElement):boolean=>
 e.label.startsWith('Type Motion / headline')
 || e.label.startsWith('Scene Template / diagram')
 || e.label.startsWith('Scene Template / colour-block ground');
export const hasCompiledPulseDesign=(scene:Scene):boolean=>
 scene.elements.some(e=>!e.hidden&&e.label.startsWith('Type Motion / headline'))
 && scene.elements.some(e=>!e.hidden&&e.fullBleed
   && e.label.startsWith('Scene Template /'));
