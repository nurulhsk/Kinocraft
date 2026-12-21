import type { VectorDrawingInstruction } from './vectorDirectedDrawing';
import type { VectorPath } from './vectorForge';

/**
 * Phase 6 editorial style engine.
 *
 * Owner verdict on Phase 5: completely cartoonish, no professional design.
 * Diagnosis: glossy plastic grading (white highlight + dark shade + edge
 * stroke on every shape), saturated candy palette, sparkle/cheek decals,
 * toy proportions. This layer restyles every generated drawing — all 105
 * families and scene backgrounds inherit it — toward professional editorial
 * documentary illustration (Vox / NYT / Economist explainer standard):
 * muted print-like palette, tonal modelling instead of gloss, shape-defined
 * edges, no cute decals. Geometry, names, layer identity and animation
 * metadata are untouched, so every layer stays addressable.
 */

type Paint = Omit<VectorPath, 'name' | 'nodes' | 'closed' | 'contours' | 'pathId' | 'hidden' | 'locked'>;

const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const hexOf = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map(n => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0')).join('');

/** Muted editorial version of a colour: saturation pulled back hard,
 * value compressed slightly toward print tones, a whisper of warmth.
 * Near-white paper tones and near-black ink stay essentially themselves. */
export function editorialColor(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (l > .97) return '#f4efe4'; // paper white, never clinical white
  if (l < .03) return '#1e2426'; // ink, never pure black
  if (max === min) return hex;
  const d = max - min;
  let s = l > .5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  // Editorial muting: strong desaturation, gentle value compression.
  s *= .7;
  const ll = .02 + l * .96;
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = ll < .5 ? ll * (1 + s) : ll + s - ll * s;
  const p = 2 * ll - q;
  let rr = hue2rgb(p, q, h + 1 / 3), gg = hue2rgb(p, q, h), bb = hue2rgb(p, q, h - 1 / 3);
  // Warm paper cast: lift red a touch, cool blue down a touch.
  rr = Math.min(1, rr * 1.02 + .008); bb *= .985;
  return hexOf(rr, gg, bb);
}

const isWhiteish = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex) && rgb(hex).every(v => v > .92);

function styleGradient<T extends NonNullable<Paint['gradient']>>(g: T): T {
  if ('stops' in g) {
    return {
      ...g,
      stops: g.stops.map(stop => ({
        ...stop,
        color: editorialColor(stop.color),
        // Gloss control: white highlight washes become a faint tonal lift.
        ...(stop.opacity !== undefined
          ? { opacity: isWhiteish(stop.color) ? stop.opacity * .3 : stop.opacity * .72 }
          : {}),
      })),
    };
  }
  return { ...g, from: editorialColor(g.from), to: editorialColor(g.to) };
}

function stylePaint(style: Paint, name: string): Paint {
  const out: Paint = { ...style };
  if (out.fill && out.fill !== 'none') out.fill = editorialColor(out.fill);
  if (out.stroke && out.stroke !== 'none') out.stroke = editorialColor(out.stroke);
  if (out.gradient) out.gradient = styleGradient(out.gradient);
  if (out.paintStack) {
    out.paintStack = out.paintStack.map(layer => {
      if (layer.kind === 'gradient') return { ...layer, gradient: styleGradient(layer.gradient) };
      if (layer.kind === 'fill') return { ...layer, color: editorialColor(layer.color) };
      if (layer.kind === 'pattern') {
        return {
          ...layer,
          opacity: (layer.opacity ?? 1) * .45,
          pattern: {
            ...layer.pattern,
            foreground: layer.pattern.foreground === 'none' ? 'none' : editorialColor(layer.pattern.foreground),
            background: layer.pattern.background === 'none' ? 'none' : editorialColor(layer.pattern.background),
          },
        };
      }
      // Edge stroke: thin and quiet — shape, not outline, defines the form.
      return {
        ...layer,
        stroke: editorialColor(layer.stroke),
        width: Math.max(.7, layer.width * .42),
        ...(layer.strokeStyle
          ? { strokeStyle: { ...layer.strokeStyle, opacity: (layer.strokeStyle.opacity ?? 1) * .55 } }
          : {}),
      };
    });
  }
  // Cute decals are silenced, not deleted, so part/layer contracts hold.
  if (/rainbow/i.test(name)) {
    out.appearance = { ...out.appearance, opacity: Math.min(out.appearance?.opacity ?? 1, .22) };
  } else if (/sparkle|glint|sun spark|motif/i.test(name)) {
    out.appearance = { ...out.appearance, opacity: .04 };
  } else if (/cheek/i.test(name)) {
    out.appearance = { ...out.appearance, opacity: Math.min(out.appearance?.opacity ?? .45, .1) };
  }
  if (out.shadow) out.shadow = { ...out.shadow, opacity: out.shadow.opacity * .6, blur: out.shadow.blur * 1.4 };
  if (out.glow) out.glow = { ...out.glow, opacity: (out.glow.opacity ?? .5) * .45 };
  return out;
}

/** Restyle a whole drawing's commands in place (editorial pass). */
export function applyEditorialStyle(commands: VectorDrawingInstruction[]): void {
  for (const command of commands) {
    if (command.kind === 'primitive') {
      command.style = stylePaint(command.style as Paint, command.name) as typeof command.style;
    } else {
      const { name, nodes, closed, contours, fillRule, pathId, ...style } = command.path;
      const styled = stylePaint(style as Paint, name);
      // Hand-drawn-feel strokes (brows, mouths, seams) get finer, never bolder.
      if (!closed && styled.width) styled.width = Math.max(1.6, styled.width * .72);
      command.path = {
        name, nodes, closed,
        ...(contours ? { contours } : {}),
        ...(fillRule ? { fillRule } : {}),
        ...(pathId ? { pathId } : {}),
        ...styled,
      };
    }
  }
}
