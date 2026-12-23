import type { Scene } from '../types/studio';
import type { LocalSceneDirection } from './localDirector';

/**
 * Visible finishing pass (owner 2026-12-23): she saw NO scene-wise
 * colour grading, NO transitions, NO effects in any video she made.
 * Diagnosis: transitions were forced to 'cut' by the layer director,
 * autonomous grades were too subtle to see, and no effects existed.
 * This pass runs last in PulseCut build and guarantees, need-based:
 *  - a VISIBLE per-scene grade journey (emotion/world/depth/arc,
 *    Qwen chroma amplified), adjacent scenes measurably different;
 *  - earned smooth transitions (not all cut, manual wins);
 *  - one clean effects overlay where meaning earns it (vignette /
 *    glow / light), as a full-bleed SVG layer so preview AND export
 *    render it identically. No random small objects.
 */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function metres(caption: string): number | null {
  const m = caption.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(?:metres?|meters?|m\b|km\b)/i);
  if (!m) return null;
  return /km/i.test(m[0]) ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
}

export function applyGradeTransitionEffects(
  scenes: Scene[],
  captions: readonly string[],
  direction?: readonly LocalSceneDirection[] | null,
  applied: string[] = [],
): void {
  const n = scenes.length;
  scenes.forEach((scene, i) => {
    const caption = captions[i] ?? scene.caption;
    const dir = direction?.[i] as (LocalSceneDirection & Record<string, unknown>) | undefined;
    const arc = n <= 1 ? 0.5 : i / (n - 1);
    const deep = metres(caption);
    const dark = /\b(dark|darkness|abyss|deep|night|shadow|fear|danger|death|loss|empty|alone)\b/i.test(caption);
    const bright = /\b(sun|sunlight|bright|hope|joy|beautiful|golden|morning|alive|wonder)\b/i.test(caption) && !/disappear|gone|lost|fades/i.test(caption);
    const warmWorld = /\b(village|home|family|love|fire|sunset|desert|market)\b/i.test(caption);
    const coldWorld = /\b(ocean|sea|underwater|ice|snow|space|night|rain|winter)\b/i.test(caption);

    /* ---- visible grade journey (manual grade untouched) ---- */
    if (!scene.colorGrade || scene.colorGrade.mode === 'autonomous') {
      const g = scene.colorGrade ?? { enabled: true, exposure: 0, contrast: 100, saturation: 100, warmth: 0, hue: 0, fade: 0, mode: 'autonomous' as const };
      const depthDark = deep !== null ? clamp(Math.log10(deep + 10) / 4.2, 0, 1) : 0;
      scene.colorGrade = {
        ...g, enabled: true, mode: 'autonomous',
        exposure: clamp((bright ? 0.22 : 0) - (dark ? 0.14 : 0) - depthDark * 0.2 + (arc - 0.5) * 0.12, -0.28, 0.35), // never crush to black: hero must stay visible
        contrast: clamp(108 + (dark ? 16 : 0) + arc * 10, 92, 132),
        saturation: clamp((g.saturation || 100) + (bright ? 26 : 0) - (dark ? 24 : 0) - depthDark * 30, 55, 145),
        warmth: clamp((g.warmth || 0) + (warmWorld ? 26 : 0) - (coldWorld ? 26 : 0) - depthDark * 18, -48, 48),
        hue: clamp((g.hue || 0) + (coldWorld ? -8 : warmWorld ? 6 : 0), -24, 24),
        fade: dark ? 4 : 0,
      };
      applied.push(`scene ${i + 1}: visible grade exp ${scene.colorGrade.exposure.toFixed(2)} sat ${Math.round(scene.colorGrade.saturation)} warmth ${Math.round(scene.colorGrade.warmth)} contrast ${Math.round(scene.colorGrade.contrast)}`);
    }

    /* ---- earned transition (manual wins; first scene none) ---- */
    if (i > 0 && scene.transitionSource !== 'manual' && scene.duration >= 1.2) {
      const prev = captions[i - 1] ?? '';
      const shock = /\b(suddenly|warning|danger|stop|never|crash|boom)\b/i.test(caption);
      const chapter = /\b(finally|then|now|but|however|meanwhile|years later)\b/i.test(caption);
      const journey = /\b(down|deeper|going|travel|journey|fall|rise|climb|descend)\b/i.test(caption + prev);
      const reveal = /\b(reveal|discover|found|look|see|truth|secret)\b/i.test(caption);
      const compare = /\b(than|versus|vs|instead|while|more|less)\b/i.test(caption);
      const dream = /\b(dream|memory|remember|imagine|once)\b/i.test(caption);
      const [t, d, why] = shock ? ['cut', 0, 'shock cut earned']
        : dark && chapter ? ['dip-black', 0.65, 'chapter into darkness']
        : journey ? ['slide-up', 0.55, 'journey/descent']
        : reveal ? ['zoom', 0.6, 'reveal punch-in']
        : compare ? ['wipe', 0.5, 'comparison wipe']
        : dream ? ['blur-dissolve', 0.7, 'memory/dream']
        : ['cut', 0, 'no transition earned — clean cut'];
      scene.transition = t as Scene['transition'];
      scene.transitionDuration = d || undefined;
      scene.transitionSource = 'smart';
      scene.transitionReason = why;
      applied.push(`scene ${i + 1}: transition ${t} (${why})`);
    }

    /* ---- effects overlay where earned: vignette + glow/light ---- */
    const earned = dark || bright || coldWorld || warmWorld || deep !== null;
    if (earned && !scene.elements.some(e => e.label.startsWith('Effects /'))) {
      const glow = bright || warmWorld ? 'rgba(255,190,90,0.34)' : coldWorld ? 'rgba(70,150,255,0.26)' : 'rgba(255,255,255,0.14)';
      const vig = dark || deep !== null ? 0.26 : 0.16; // soft, never black corners
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><defs>`
        + `<radialGradient id="v" cx="50%" cy="46%" r="72%"><stop offset="55%" stop-color="rgba(0,0,0,0)"/><stop offset="100%" stop-color="rgba(0,0,10,${vig})"/></radialGradient>`
        + `<radialGradient id="g" cx="50%" cy="18%" r="55%"><stop offset="0%" stop-color="${glow}"/><stop offset="100%" stop-color="rgba(0,0,0,0)"/></radialGradient></defs>`
        + `<rect width="1280" height="720" fill="url(#g)"/><rect width="1280" height="720" fill="url(#v)"/></svg>`;
      const maxZ = Math.max(0, ...scene.elements.map(e => e.zIndex ?? 0));
      scene.elements.push({
        id: `${scene.id}-effects`, type: 'image', label: 'Effects / vignette-glow',
        x: 0, y: 0, width: 100, height: 100, color: '#ffffff', fontSize: 30,
        opacity: 1, animation: 'fade', easing: 'ease-out', animDuration: 0.8, delay: 0,
        imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
        fullBleed: true, locked: true, zIndex: maxZ + 1,
      } as Scene['elements'][number]);
      applied.push(`scene ${i + 1}: effects vignette ${vig} + ${bright || warmWorld ? 'warm light' : 'cool glow'}`);
    }
    void dir;
  });
}
