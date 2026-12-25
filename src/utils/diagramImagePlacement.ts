/** Match centered CSS object-fit for generated diagrams in canvas export.
 * Source crop rather than an oversized destination draw keeps a cover image
 * inside its transformed layer rectangle, exactly as the preview does. */
export interface DiagramImagePlacement {
  sx: number; sy: number; sw: number; sh: number;
  dx: number; dy: number; dw: number; dh: number;
}
export function diagramImagePlacement(
  sourceWidth: number, sourceHeight: number, width: number, height: number, fullBleed: boolean, fill = false,
): DiagramImagePlacement | null {
  if (![sourceWidth, sourceHeight, width, height].every(v => Number.isFinite(v) && v > 0)) return null;
  if (fullBleed) {
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const sw = Math.min(sourceWidth, width / scale);
    const sh = Math.min(sourceHeight, height / scale);
    return { sx: (sourceWidth - sw) / 2, sy: (sourceHeight - sh) / 2, sw, sh, dx: 0, dy: 0, dw: width, dh: height };
  }
  if (fill) return { sx: 0, sy: 0, sw: sourceWidth, sh: sourceHeight, dx: 0, dy: 0, dw: width, dh: height };
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  const dw = sourceWidth * scale, dh = sourceHeight * scale;
  return { sx: 0, sy: 0, sw: sourceWidth, sh: sourceHeight, dx: (width - dw) / 2, dy: (height - dh) / 2, dw, dh };
}

/** Actual Canvas draw path used by videoExporter for both ordinary diagrams
 * and full-bleed editable vector SVG layers. */
export function drawDiagramImage(ctx:CanvasRenderingContext2D,img:HTMLImageElement,
  x:number,y:number,width:number,height:number,fullBleed:boolean,fill=false):boolean {
  const place=diagramImagePlacement(img.naturalWidth||img.width,img.naturalHeight||img.height,width,height,fullBleed,fill);
  if(!place)return false;
  ctx.drawImage(img,place.sx,place.sy,place.sw,place.sh,x+place.dx,y+place.dy,place.dw,place.dh);
  return true;
}
