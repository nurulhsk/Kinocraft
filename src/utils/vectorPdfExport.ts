import type { VectorGraphic, VectorPath } from './vectorForge';
import type { VectorPointText } from './vectorTextTool';

/**
 * Phase 9 artboard PDF export: a dependency-free PDF 1.4 writer emitting
 * real vector path operators (move/line/cubic curve, fill/stroke, opacity)
 * so artwork stays resolution-independent in print, like Illustrator's
 * PDF export. Honest limits: flat fills/strokes only (gradients/patterns
 * export as their first flat colour — the flat style's own look), no
 * clipping paths, and point text uses the standard Helvetica family, so
 * Bengali/Hindi text is omitted from PDF with a reported warning rather
 * than rendered wrong (SVG export carries it correctly).
 */
export interface VectorPdfResult {
  bytes: Uint8Array;
  warnings: string[];
}

const hex = /^#[\da-f]{6}$/i;
const rgbOp = (color: string, stroke: boolean): string => {
  const [r, g, b] = [1, 3, 5].map(i => (parseInt(color.slice(i, i + 2), 16) / 255).toFixed(4));
  return `${r} ${g} ${b} ${stroke ? 'RG' : 'rg'}`;
};
const num = (n: number) => Number(n.toFixed(2)).toString();

function contourOps(path: VectorPath, nodes: VectorPath['nodes'], height: number): string {
  if (!nodes.length) return '';
  const y = (v: number) => num(height - v);
  let ops = `${num(nodes[0].x)} ${y(nodes[0].y)} m\n`;
  const segments = path.closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segments; i++) {
    const from = nodes[i], to = nodes[(i + 1) % nodes.length];
    if (from.out || to.in) {
      const c1 = from.out ?? [from.x, from.y];
      const c2 = to.in ?? [to.x, to.y];
      ops += `${num(c1[0])} ${y(c1[1])} ${num(c2[0])} ${y(c2[1])} ${num(to.x)} ${y(to.y)} c\n`;
    } else {
      ops += `${num(to.x)} ${y(to.y)} l\n`;
    }
  }
  if (path.closed) ops += 'h\n';
  return ops;
}

function pathOps(path: VectorPath, height: number, warnings: Set<string>): string {
  if (path.hidden) return '';
  const geometry = [path.nodes, ...(path.contours ?? [])]
    .map(nodes => contourOps(path, nodes, height)).join('');
  if (!geometry) return '';
  const opacity = path.appearance?.opacity ?? 1;
  const gs = opacity < 1 ? `/GS${Math.round(opacity * 100)} gs\n` : '';
  const paints: { fill?: string; stroke?: string; width?: number }[] = [];
  if (path.paintStack?.length) {
    for (const layer of path.paintStack) {
      if (layer.enabled === false) continue;
      if (layer.kind === 'fill' && hex.test(layer.color)) paints.push({ fill: layer.color });
      else if (layer.kind === 'stroke' && hex.test(layer.stroke)) paints.push({ stroke: layer.stroke, width: layer.width });
      else if (layer.kind === 'gradient') {
        warnings.add('Gradient paints export to PDF as a flat colour.');
        const color = 'stops' in layer.gradient ? layer.gradient.stops[0]?.color : layer.gradient.from;
        if (color && hex.test(color)) paints.push({ fill: color });
      } else if (layer.kind === 'pattern') {
        warnings.add('Pattern paints export to PDF as a flat colour.');
        if (hex.test(layer.pattern.foreground)) paints.push({ fill: layer.pattern.foreground });
      }
    }
  } else {
    if (path.gradient) {
      warnings.add('Gradient paints export to PDF as a flat colour.');
      const color = 'stops' in path.gradient ? path.gradient.stops[0]?.color : path.gradient.from;
      if (color && hex.test(color)) paints.push({ fill: color });
    } else if (path.fill && hex.test(path.fill)) paints.push({ fill: path.fill });
    if (path.stroke && hex.test(path.stroke) && path.width > 0) {
      paints.push({ stroke: path.stroke, width: path.width });
    }
  }
  return paints.map(paint => {
    let ops = 'q\n' + gs;
    if (paint.fill) ops += rgbOp(paint.fill, false) + '\n' + geometry + 'f\n';
    if (paint.stroke) {
      ops += rgbOp(paint.stroke, true) + `\n${num(paint.width ?? 1)} w\n1 J 1 j\n` + geometry + 'S\n';
    }
    return ops + 'Q\n';
  }).join('');
}

const pdfEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export function createVectorPdf(
  graphic: VectorGraphic,
  options: { width?: number; height?: number; texts?: readonly VectorPointText[] } = {},
): VectorPdfResult {
  const width = options.width ?? 1000, height = options.height ?? 1000;
  const warnings = new Set<string>();
  let content = graphic.paths.map(path => pathOps(path, height, warnings)).join('');
  for (const text of options.texts ?? graphic.texts ?? []) {
    if (/[^\x20-\x7e\n]/.test(text.text)) {
      warnings.add('Bengali/Hindi point text is omitted from PDF (no embedded font); use SVG export for it.');
      continue;
    }
    if(text.align!=='left'||text.letterSpacing!==0)warnings.add('PDF point text uses left alignment without tracking; SVG retains the exact setting.');
    const font = text.fontWeight >= 700 ? 'F2' : 'F1';
    text.text.split('\n').forEach((line, i) => {
      const y = height - (text.y + i * text.fontSize * text.lineHeight);
      content += `BT /${font} ${num(text.fontSize)} Tf ${rgbOp(text.fill, false)} `
        + `${num(text.x)} ${num(y)} Td (${pdfEscape(line)}) Tj ET\n`;
    });
  }
  const opacities = [...new Set(graphic.paths
    .map(p => Math.round((p.appearance?.opacity ?? 1) * 100)).filter(o => o < 100))];
  const extGState = opacities.length
    ? '<< ' + opacities.map(o => `/GS${o} << /Type /ExtGState /ca ${(o / 100).toFixed(2)} /CA ${(o / 100).toFixed(2)} >>`).join(' ') + ' >>'
    : '<< >>';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R `
      + `/Resources << /Font << /F1 5 0 R /F2 6 0 R >> /ExtGState ${extGState} >> >>`,
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { bytes: new TextEncoder().encode(pdf), warnings: [...warnings] };
}

export function createVectorPdfFile(
  graphic: VectorGraphic,
  options: { width?: number; height?: number; texts?: readonly VectorPointText[] } = {},
): { blob: Blob; filename: string; warnings: string[] } {
  const { bytes, warnings } = createVectorPdf(graphic, options);
  const slug = graphic.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vector-forge';
  return {
    blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }),
    filename: slug + '.pdf',
    warnings,
  };
}
