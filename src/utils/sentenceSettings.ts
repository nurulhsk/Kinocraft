import type { D, Pt } from './sentenceDraw';
import type { VectorPath } from './vectorForge';

/**
 * Varied scene settings for sentence illustrations.
 *
 * Replaces the repeated arch/stage backdrop: every setting has its own
 * recognisable structure (stalls, counters, desks, shelves, a train...)
 * readable at thumbnail size, split into back / mid / front layers so a
 * hero can sit between mid and front.
 *
 * No fixed house style: every fill is derived from the supplied palette
 * (tints/shades are mixes of palette colours), so the same setting can
 * read sepia-archival, dark-cosmic, warm-earthy or stark depending on
 * the script/audio mood. See SETTING_PALETTE_PRESETS for starting points.
 * No text is ever drawn.
 */

export interface SettingPalette {
  sky: string;
  far: string;
  mid: string;
  ground: string;
  accent: string;
  wall: string;
}

/** Mood presets — style follows the script, not a house look. */
export const SETTING_PALETTE_PRESETS = {
  sepiaArchival: { sky: '#e8d5b0', far: '#b98d5e', mid: '#8a6238', ground: '#6e4f2a', accent: '#a33b2e', wall: '#dfc9a3' },
  darkCosmic: { sky: '#141a38', far: '#2a3468', mid: '#3d4a8f', ground: '#1d2347', accent: '#f2c14e', wall: '#232c56' },
  warmEarthy: { sky: '#f7e3b8', far: '#d9a05b', mid: '#b06a35', ground: '#7c4a26', accent: '#c94f30', wall: '#f0d7ae' },
  stark: { sky: '#f4f4f2', far: '#c9c9c7', mid: '#8f8f8d', ground: '#555552', accent: '#111111', wall: '#e6e6e3' },
  freshDaylight: { sky: '#bfe3f2', far: '#8fc7a8', mid: '#4e9a6b', ground: '#7a9a52', accent: '#e4572e', wall: '#f6ecd8' },
  duskViolet: { sky: '#4a3a6b', far: '#6b548f', mid: '#8a6bab', ground: '#382c52', accent: '#f0a35e', wall: '#5d4a7d' },
} as const satisfies Record<string, SettingPalette>;

export type SettingPalettePreset = keyof typeof SETTING_PALETTE_PRESETS;

export type SceneSetting =
  | 'home-interior' | 'street' | 'market' | 'office' | 'bank-hall' | 'kitchen'
  | 'field' | 'night-street' | 'rooftop' | 'riverbank' | 'classroom'
  | 'hospital-room' | 'workshop' | 'garden' | 'station' | 'library'
  // Subject settings (owner 2026-12-23: science != village != tech,
  // same background still): each village subject and the tech/science
  // worlds own a structurally different place.
  | 'tech-studio' | 'science-lab' | 'village-pond' | 'paddy-terrace'
  | 'courtyard' | 'dry-well' | 'canal-bank';

export interface SettingLayers {
  back: VectorPath[];
  mid: VectorPath[];
  front: VectorPath[];
  bg: string;
}

/* ---------- palette-derived colour helpers (mood stays palette-led) ---------- */

function mix(a: string, b: string, t: number): string {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16), nb = parseInt(pb[1], 16);
  const ch = (s: number) => Math.round(((na >> s) & 255) + (((nb >> s) & 255) - ((na >> s) & 255)) * t);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}
const tint = (c: string, t: number) => mix(c, '#ffffff', t);
const shade = (c: string, t: number) => mix(c, '#000000', t);

/** Deterministic jitter in [-amt, amt] from seed + index. */
function j(seed: number, i: number, amt: number): number {
  const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return ((x - Math.floor(x)) * 2 - 1) * amt;
}

type Painter = (d: D, p: SettingPalette, seed: number) => SettingLayers;

/** Full-width upper backdrop with a setting-specific lower silhouette. */
const backdrop = (d: D, name: string, color: string, profile: Pt[]): VectorPath =>
  d.poly(name, [[-0.3, -0.3], [1.3, -0.3], [1.3, profile[profile.length - 1][1]],
    ...[...profile].reverse(), [-0.3, profile[0][1]]], color);

const floorBand = (d: D, name: string, y: number, color: string): VectorPath =>
  d.rect(name, -0.3, y, 1.6, 1.3 - y, 0, color);

/* --------------------------------- settings -------------------------------- */

const homeInterior: Painter = (d, p, s) => ({
  bg: p.wall,
  back: [
    backdrop(d, 'Home wall with ceiling line', p.wall, [[-0.3, 0.8], [0.2, 0.8], [0.5, 0.76], [0.85, 0.8], [1.3, 0.8]]),
    d.rect('Home ceiling beam', -0.05, 0.06, 1.1, 0.035, 0.005, shade(p.wall, 0.25)),
    floorBand(d, 'Home floor band', 0.78, p.ground),
    d.rect('Home window frame', 0.06, 0.16, 0.2, 0.34, 0.01, shade(p.mid, 0.2)),
    d.rect('Home window glass', 0.085, 0.185, 0.15, 0.29, 0.005, tint(p.sky, 0.25)),
    d.line('Home window crossbar', [[0.16, 0.185], [0.16, 0.475]], shade(p.mid, 0.2), 0.008),
    d.poly('Home curtain left', [[0.045, 0.13], [0.1, 0.13], [0.085, 0.52], [0.05, 0.52]], p.accent),
    d.poly('Home curtain right', [[0.22, 0.13], [0.275, 0.13], [0.27, 0.52], [0.235, 0.52]], shade(p.accent, 0.15)),
    d.rect('Home picture frame', 0.62, 0.15, 0.17, 0.22, 0.008, shade(p.mid, 0.3)),
    d.rect('Home picture scene', 0.645, 0.175, 0.12, 0.17, 0.004, tint(p.far, 0.3)),
    d.ellipse('Home picture sun', 0.685, 0.23, 0.028, 0.028, p.accent),
    d.poly('Home picture hill', [[0.645, 0.345], [0.7, 0.27], [0.765, 0.345]], p.mid),
  ],
  mid: [
    d.rect('Home door', 0.86, 0.24, 0.13, 0.54, 0.01, shade(p.mid, 0.1)),
    d.rect('Home door panel', 0.885, 0.3, 0.08, 0.2, 0.006, tint(p.mid, 0.15)),
    d.ellipse('Home door knob', 0.885, 0.53, 0.012, 0.012, p.accent),
    d.rect('Home sofa back', 0.08, 0.56, 0.42, 0.16, 0.03, p.mid),
    d.rect('Home sofa seat', 0.06, 0.68, 0.46, 0.11, 0.03, tint(p.mid, 0.18)),
    d.rect('Home sofa arm left', 0.04, 0.6, 0.07, 0.2, 0.025, shade(p.mid, 0.15)),
    d.rect('Home sofa arm right', 0.47, 0.6, 0.07, 0.2, 0.025, shade(p.mid, 0.15)),
    d.rect('Home cushion accent', 0.14 + j(s, 1, 0.01), 0.6, 0.1, 0.1, 0.02, p.accent),
    d.rect('Home cushion pale', 0.32, 0.6, 0.1, 0.1, 0.02, tint(p.far, 0.45)),
    d.line('Home floor lamp stem', [[0.58, 0.78], [0.58, 0.42]], shade(p.ground, 0.3), 0.01),
    d.poly('Home floor lamp shade', [[0.535, 0.42], [0.625, 0.42], [0.605, 0.32], [0.555, 0.32]], tint(p.accent, 0.35)),
  ],
  front: [
    d.ellipse('Home rug', 0.5, 0.9, 0.34, 0.09, tint(p.accent, 0.45)),
    d.ellipse('Home rug inner', 0.5, 0.9, 0.24, 0.055, tint(p.wall, 0.3)),
    d.poly('Home plant pot', [[0.02, 0.86], [0.1, 0.86], [0.088, 0.98], [0.032, 0.98]], shade(p.accent, 0.2)),
    ...d.leaf('Home plant leaf', 0.06, 0.76, 0.16, p.far),
    d.rect('Home side table', 0.84, 0.84, 0.14, 0.03, 0.008, shade(p.mid, 0.25)),
    d.line('Home side table leg', [[0.86, 0.87], [0.86, 0.97], [0.96, 0.97], [0.96, 0.87]], shade(p.mid, 0.35), 0.01),
    d.rect('Home book on table', 0.87, 0.805, 0.08, 0.035, 0.005, p.accent),
  ],
});

const street: Painter = (d, p, s) => ({
  bg: p.sky,
  back: [
    backdrop(d, 'Street sky over rooftops', p.sky, [[-0.3, 0.42], [0.1, 0.3], [0.32, 0.38], [0.55, 0.26], [0.78, 0.36], [1.0, 0.3], [1.3, 0.4]]),
    d.ellipse('Street sun', 0.84 + j(s, 2, 0.02), 0.14, 0.055, 0.055, tint(p.accent, 0.3)),
    d.cloud('Street cloud', 0.24, 0.13, 0.9, tint(p.sky, 0.65)),
    d.poly('Street far buildings', [[-0.05, 0.62], [-0.05, 0.34], [0.12, 0.34], [0.12, 0.44], [0.3, 0.44], [0.3, 0.3], [0.48, 0.3], [0.48, 0.42], [0.66, 0.42], [0.66, 0.32], [0.84, 0.32], [0.84, 0.46], [1.05, 0.46], [1.05, 0.62]], p.far),
    ...[0.02, 0.36, 0.55, 0.72, 0.92].map((x, i) =>
      d.rect(`Street far window ${i + 1}`, x, 0.38 + (i % 2) * 0.07, 0.045, 0.06, 0.004, tint(p.sky, 0.5))),
  ],
  mid: [
    d.rect('Street shop left', -0.02, 0.46, 0.3, 0.34, 0.008, p.wall),
    d.poly('Street shop awning left', [[-0.04, 0.52], [0.3, 0.52], [0.26, 0.44], [0.0, 0.44]], p.accent),
    d.rect('Street shop window left', 0.03, 0.56, 0.14, 0.16, 0.006, tint(p.sky, 0.35)),
    d.rect('Street shop door left', 0.2, 0.56, 0.07, 0.24, 0.006, shade(p.mid, 0.2)),
    d.rect('Street shop right', 0.72, 0.46, 0.3, 0.34, 0.008, tint(p.wall, 0.15)),
    d.poly('Street shop awning right', [[0.7, 0.52], [1.04, 0.52], [1.0, 0.44], [0.74, 0.44]], shade(p.accent, 0.2)),
    d.rect('Street shop window right', 0.77, 0.56, 0.14, 0.16, 0.006, tint(p.sky, 0.35)),
    d.rect('Street shop door right', 0.94, 0.56, 0.07, 0.24, 0.006, shade(p.mid, 0.2)),
    d.rect('Street upper windows band', 0.34, 0.5, 0.32, 0.3, 0.008, tint(p.far, 0.25)),
    ...[0.38, 0.48, 0.58].map((x, i) => d.rect(`Street upper window ${i + 1}`, x, 0.55, 0.06, 0.09, 0.004, tint(p.sky, 0.45))),
  ],
  front: [
    floorBand(d, 'Street road band', 0.8, p.ground),
    d.rect('Street pavement', -0.05, 0.78, 1.1, 0.045, 0, tint(p.ground, 0.35)),
    ...[0.08, 0.3, 0.52, 0.74].map((x, i) => d.rect(`Street road dash ${i + 1}`, x, 0.9, 0.11, 0.022, 0.008, tint(p.wall, 0.4))),
    d.line('Street lamp post left', [[0.06, 0.82], [0.06, 0.48], [0.13, 0.48]], shade(p.ground, 0.45), 0.012),
    d.ellipse('Street lamp head left', 0.145, 0.5, 0.026, 0.026, tint(p.accent, 0.45)),
    d.line('Street lamp post right', [[0.95, 0.82], [0.95, 0.48], [0.88, 0.48]], shade(p.ground, 0.45), 0.012),
    d.ellipse('Street lamp head right', 0.865, 0.5, 0.026, 0.026, tint(p.accent, 0.45)),
  ],
});

const market: Painter = (d, p, s) => {
  const stall = (name: string, x: number, flip: number): VectorPath[] => [
    d.rect(`${name} counter`, x, 0.62, 0.34 * flip, 0.18, 0.008, shade(p.mid, 0.15)),
    d.line(`${name} post outer`, [[x + 0.02 * flip, 0.8], [x + 0.02 * flip, 0.4]], shade(p.ground, 0.35), 0.014),
    d.line(`${name} post inner`, [[x + 0.32 * flip, 0.8], [x + 0.32 * flip, 0.4]], shade(p.ground, 0.35), 0.014),
    d.poly(`${name} awning`, [[x - 0.03 * flip, 0.44], [x + 0.37 * flip, 0.44], [x + 0.31 * flip, 0.32], [x + 0.03 * flip, 0.32]], p.accent),
    ...[0, 1, 2].map((i) => d.poly(`${name} awning stripe ${i + 1}`,
      [[x + (0.06 + i * 0.11) * flip, 0.44], [x + (0.115 + i * 0.11) * flip, 0.44],
       [x + (0.1 + i * 0.105) * flip, 0.32], [x + (0.055 + i * 0.105) * flip, 0.32]], tint(p.wall, 0.35))),
    ...[0, 1, 2].map((i) => d.ellipse(`${name} produce heap ${i + 1}`,
      x + (0.08 + i * 0.1) * flip, 0.615, 0.045, 0.032, [p.far, tint(p.accent, 0.25), tint(p.mid, 0.3)][i])),
    d.rect(`${name} crate`, x + 0.04 * flip, 0.8, 0.11 * flip, 0.09, 0.006, tint(p.mid, 0.2)),
    d.rect(`${name} crate top`, x + 0.2 * flip, 0.8, 0.11 * flip, 0.09, 0.006, shade(p.mid, 0.05)),
  ];
  return {
    bg: p.sky,
    back: [
      backdrop(d, 'Market sky over stall roofs', p.sky, [[-0.3, 0.36], [0.05, 0.3], [0.3, 0.38], [0.55, 0.28], [0.8, 0.37], [1.3, 0.32]]),
      d.cloud('Market cloud', 0.5 + j(s, 3, 0.03), 0.12, 1, tint(p.sky, 0.65)),
      d.poly('Market distant rooftops', [[-0.05, 0.5], [-0.05, 0.38], [0.15, 0.3], [0.35, 0.38], [0.35, 0.5], [0.62, 0.5], [0.62, 0.36], [0.82, 0.28], [1.05, 0.36], [1.05, 0.5]], p.far),
      d.line('Market bunting string', [[0.02, 0.24], [0.5, 0.33], [0.98, 0.24]], shade(p.ground, 0.3), 0.006),
      ...[0.14, 0.3, 0.46, 0.62, 0.78].map((x, i) => d.poly(`Market bunting flag ${i + 1}`,
        [[x, 0.265 + Math.abs(x - 0.5) * -0.12], [x + 0.05, 0.26 + Math.abs(x - 0.5) * -0.12], [x + 0.025, 0.33 + Math.abs(x - 0.5) * -0.12]],
        [p.accent, tint(p.far, 0.2), tint(p.mid, 0.35)][i % 3])),
    ],
    mid: [...stall('Market stall left', 0.0, 1), ...stall('Market stall right', 1.0, -1)],
    front: [
      floorBand(d, 'Market ground band', 0.86, p.ground),
      d.poly('Market basket left', [[0.38, 0.86], [0.47, 0.86], [0.455, 0.95], [0.395, 0.95]], tint(p.mid, 0.25)),
      d.ellipse('Market basket produce', 0.425, 0.855, 0.045, 0.028, p.accent),
      d.poly('Market sack right', [[0.56, 0.95], [0.565, 0.85], [0.6, 0.82], [0.635, 0.85], [0.64, 0.95]], tint(p.wall, 0.1)),
      d.ellipse('Market sack opening', 0.6, 0.835, 0.032, 0.016, shade(p.mid, 0.2)),
      d.ellipse('Market ground shadow', 0.5, 0.97, 0.3, 0.035, shade(p.ground, 0.18)),
    ],
  };
};

const office: Painter = (d, p, s) => ({
  bg: p.wall,
  back: [
    backdrop(d, 'Office wall with window band', p.wall, [[-0.3, 0.78], [0.25, 0.78], [0.6, 0.74], [1.3, 0.78]]),
    floorBand(d, 'Office floor band', 0.78, p.ground),
    d.rect('Office window wall', 0.04, 0.1, 0.46, 0.42, 0.01, tint(p.sky, 0.3)),
    ...[0.155, 0.27, 0.385].map((x, i) => d.line(`Office window mullion ${i + 1}`, [[x, 0.1], [x, 0.52]], shade(p.mid, 0.25), 0.01)),
    d.line('Office window sill line', [[0.04, 0.31], [0.5, 0.31]], shade(p.mid, 0.25), 0.01),
    d.poly('Office skyline in window', [[0.05, 0.52], [0.05, 0.36], [0.14, 0.36], [0.14, 0.28], [0.24, 0.28], [0.24, 0.4], [0.34, 0.4], [0.34, 0.3], [0.44, 0.3], [0.44, 0.52]], tint(p.far, 0.35)),
    d.rect('Office chart board', 0.62, 0.12, 0.32, 0.34, 0.01, tint(p.wall, 0.55)),
    d.line('Office chart rising line', [[0.66, 0.4], [0.74, 0.33], [0.8, 0.36], [0.9, 0.2]], p.accent, 0.012),
    ...[0.68, 0.76, 0.84].map((x, i) => d.rect(`Office chart bar ${i + 1}`, x, 0.42 - i * 0.045, 0.035, 0.04 + i * 0.045, 0.004, tint(p.mid, 0.25))),
    d.ellipse('Office wall clock', 0.56, 0.16, 0.035, 0.035, tint(p.wall, 0.6)),
    d.line('Office clock hands', [[0.56, 0.16], [0.56, 0.135], [0.56, 0.16], [0.58, 0.17]], shade(p.ground, 0.4), 0.007),
  ],
  mid: [
    d.rect('Office desk top', 0.05, 0.64, 0.42, 0.035, 0.008, shade(p.mid, 0.2)),
    d.rect('Office desk body', 0.08, 0.675, 0.36, 0.12, 0.008, p.mid),
    d.rect('Office monitor', 0.13, 0.44, 0.2, 0.15, 0.01, shade(p.ground, 0.45)),
    d.rect('Office monitor screen', 0.145, 0.455, 0.17, 0.12, 0.006, tint(p.sky, 0.45)),
    d.line('Office screen chart line', [[0.16, 0.55], [0.21, 0.5], [0.25, 0.53], [0.3, 0.47]], p.accent, 0.009),
    d.line('Office monitor stand', [[0.23, 0.59], [0.23, 0.64]], shade(p.ground, 0.45), 0.014),
    d.rect('Office keyboard', 0.15, 0.615, 0.17, 0.025, 0.008, tint(p.wall, 0.3)),
    d.rect('Office chair back', 0.56, 0.52, 0.11, 0.2, 0.03, shade(p.accent, 0.1)),
    d.rect('Office chair seat', 0.54, 0.7, 0.15, 0.04, 0.015, p.accent),
    d.line('Office chair stem', [[0.615, 0.74], [0.615, 0.82]], shade(p.ground, 0.4), 0.012),
    d.poly('Office plant pot', [[0.88, 0.72], [0.97, 0.72], [0.955, 0.82], [0.895, 0.82]], shade(p.accent, 0.25)),
    ...d.leaf('Office plant leaf', 0.925, 0.62 + j(s, 4, 0.01), 0.2, p.far),
  ],
  front: [
    d.ellipse('Office rug', 0.48, 0.92, 0.36, 0.08, tint(p.far, 0.4)),
    d.rect('Office paper stack', 0.78, 0.88, 0.13, 0.05, 0.006, tint(p.wall, 0.65)),
    d.line('Office paper lines', [[0.8, 0.9], [0.89, 0.9], [0.8, 0.915], [0.87, 0.915]], tint(p.mid, 0.3), 0.006),
    d.rect('Office briefcase', 0.06, 0.86, 0.15, 0.1, 0.015, shade(p.ground, 0.25)),
    d.line('Office briefcase handle', [[0.11, 0.86], [0.11, 0.83], [0.16, 0.83], [0.16, 0.86]], shade(p.ground, 0.4), 0.01),
  ],
});

const bankHall: Painter = (d, p, s) => ({
  bg: p.wall,
  back: [
    backdrop(d, 'Bank hall wall under pediment', tint(p.wall, 0.1), [[-0.3, 0.8], [0.3, 0.8], [0.5, 0.75], [0.75, 0.8], [1.3, 0.8]]),
    d.poly('Bank pediment', [[0.08, 0.16], [0.5, 0.04], [0.92, 0.16]], shade(p.far, 0.1)),
    d.ellipse('Bank pediment medallion', 0.5, 0.125, 0.032, 0.032, p.accent),
    d.rect('Bank entablature', 0.05, 0.16, 0.9, 0.045, 0.005, tint(p.far, 0.25)),
    floorBand(d, 'Bank marble floor band', 0.8, tint(p.ground, 0.25)),
    ...[0.1, 0.32, 0.68, 0.9].map((x, i) => d.rect(`Bank column ${i + 1}`, x - 0.028, 0.21, 0.056, 0.59, 0.01, tint(p.wall, 0.35))),
    ...[0.1, 0.32, 0.68, 0.9].map((x, i) => d.rect(`Bank column capital ${i + 1}`, x - 0.04, 0.2, 0.08, 0.035, 0.005, shade(p.far, 0.05))),
    d.ellipse('Bank vault door', 0.5, 0.44, 0.13, 0.17, shade(p.mid, 0.25)),
    d.ellipse('Bank vault door inner', 0.5, 0.44, 0.095, 0.13, tint(p.mid, 0.2)),
    d.ellipse('Bank vault wheel', 0.5, 0.44, 0.04, 0.04, 'none', p.accent, 0.012),
    d.line('Bank vault spokes', [[0.465, 0.44], [0.535, 0.44], [0.5, 0.4], [0.5, 0.48]], p.accent, 0.009),
  ],
  mid: [
    d.rect('Bank counter front', 0.06, 0.64, 0.88, 0.17, 0.01, shade(p.mid, 0.2)),
    d.rect('Bank counter top', 0.03, 0.615, 0.94, 0.035, 0.008, tint(p.wall, 0.4)),
    ...[0.16, 0.38, 0.62, 0.84].map((x, i) => d.rect(`Bank counter panel ${i + 1}`, x - 0.07, 0.68, 0.14, 0.09, 0.008, tint(p.mid, 0.18))),
    ...[0.22, 0.5, 0.78].map((x, i) => d.line(`Bank teller screen post ${i + 1}`, [[x, 0.615], [x, 0.5]], shade(p.ground, 0.3), 0.009)),
    d.rect('Bank teller screen', 0.36, 0.47, 0.28, 0.14, 0.008, tint(p.sky, 0.55)),
    d.ellipse('Bank desk lamp glow', 0.18 + j(s, 5, 0.01), 0.58, 0.03, 0.03, tint(p.accent, 0.45)),
  ],
  front: [
    ...[0.18, 0.42, 0.66].map((x, i) => d.line(`Bank floor tile line ${i + 1}`, [[x, 0.82], [x - 0.06, 1.0]], shade(p.ground, 0.1), 0.007)),
    d.line('Bank queue rope', [[0.14, 0.88], [0.5, 0.93], [0.86, 0.88]], p.accent, 0.014),
    ...[0.14, 0.86].map((x, i) => d.line(`Bank queue post ${i + 1}`, [[x, 0.97], [x, 0.87]], shade(p.ground, 0.4), 0.014)),
    ...[0.14, 0.86].map((x, i) => d.ellipse(`Bank queue post knob ${i + 1}`, x, 0.865, 0.016, 0.016, tint(p.accent, 0.2))),
    d.poly('Bank plant pot', [[0.92, 0.86], [0.99, 0.86], [0.98, 0.97], [0.93, 0.97]], shade(p.mid, 0.2)),
    ...d.leaf('Bank plant leaf', 0.955, 0.78, 0.15, p.far, -1),
  ],
});

const kitchen: Painter = (d, p, s) => ({
  bg: p.wall,
  back: [
    backdrop(d, 'Kitchen tiled wall', p.wall, [[-0.3, 0.82], [0.4, 0.82], [0.7, 0.78], [1.3, 0.82]]),
    floorBand(d, 'Kitchen floor band', 0.82, p.ground),
    ...[0.18, 0.3, 0.42].map((y, i) => d.line(`Kitchen tile line ${i + 1}`, [[0.0, y], [1.0, y]], tint(p.far, 0.35), 0.005)),
    d.rect('Kitchen window frame', 0.38, 0.1, 0.24, 0.3, 0.01, shade(p.mid, 0.2)),
    d.rect('Kitchen window glass', 0.405, 0.125, 0.19, 0.25, 0.005, tint(p.sky, 0.3)),
    d.line('Kitchen window bars', [[0.5, 0.125], [0.5, 0.375], [0.405, 0.25], [0.595, 0.25]], shade(p.mid, 0.2), 0.009),
    d.ellipse('Kitchen window sun', 0.45, 0.18, 0.03, 0.03, tint(p.accent, 0.35)),
    d.rect('Kitchen shelf', 0.05, 0.3, 0.26, 0.025, 0.006, shade(p.mid, 0.25)),
    ...[0.08, 0.15, 0.22].map((x, i) => d.rect(`Kitchen shelf jar ${i + 1}`, x, 0.22 - (i % 2) * 0.02, 0.045, 0.08 + (i % 2) * 0.02, 0.01,
      [tint(p.accent, 0.3), tint(p.far, 0.25), tint(p.wall, 0.4)][i])),
    d.line('Kitchen pan rail', [[0.7, 0.16], [0.97, 0.16]], shade(p.ground, 0.4), 0.01),
    ...[0.75, 0.85, 0.94].map((x, i) => d.line(`Kitchen pan hook ${i + 1}`, [[x, 0.16], [x, 0.22]], shade(p.ground, 0.4), 0.007)),
    ...[0.75, 0.85, 0.94].map((x, i) => d.ellipse(`Kitchen hanging pan ${i + 1}`, x, 0.29 + (i % 2) * 0.02, 0.042, 0.052, shade(p.mid, 0.35 - i * 0.08))),
  ],
  mid: [
    d.rect('Kitchen counter cabinets', 0.02, 0.6, 0.96, 0.22, 0.01, p.mid),
    d.rect('Kitchen counter top', 0.0, 0.575, 1.0, 0.035, 0.008, tint(p.wall, 0.45)),
    ...[0.14, 0.34, 0.68, 0.86].map((x, i) => d.rect(`Kitchen cabinet door ${i + 1}`, x - 0.075, 0.64, 0.15, 0.14, 0.008, tint(p.mid, 0.16))),
    d.rect('Kitchen stove top', 0.08, 0.55, 0.2, 0.03, 0.006, shade(p.ground, 0.4)),
    d.ellipse('Kitchen pot on stove', 0.18, 0.515, 0.055, 0.038, shade(p.mid, 0.3)),
    d.line('Kitchen pot steam', [[0.16, 0.47], [0.145, 0.43], [0.17, 0.4]], tint(p.sky, 0.5), 0.008),
    d.rect('Kitchen sink basin', 0.42, 0.55, 0.2, 0.035, 0.008, tint(p.far, 0.3)),
    d.line('Kitchen tap', [[0.52, 0.55], [0.52, 0.47], [0.47, 0.47]], shade(p.ground, 0.35), 0.011),
    d.rect('Kitchen chopping board', 0.72 + j(s, 6, 0.01), 0.545, 0.13, 0.03, 0.008, tint(p.far, 0.2)),
    d.ellipse('Kitchen vegetables', 0.78, 0.535, 0.045, 0.025, p.accent),
  ],
  front: [
    d.ellipse('Kitchen rug runner', 0.5, 0.92, 0.34, 0.07, tint(p.accent, 0.5)),
    d.rect('Kitchen stool seat', 0.08, 0.86, 0.13, 0.03, 0.01, shade(p.mid, 0.2)),
    d.line('Kitchen stool legs', [[0.1, 0.89], [0.09, 0.98], [0.19, 0.98], [0.2, 0.89]], shade(p.ground, 0.3), 0.011),
    d.poly('Kitchen basket', [[0.82, 0.88], [0.93, 0.88], [0.915, 0.97], [0.835, 0.97]], tint(p.mid, 0.3)),
    d.ellipse('Kitchen basket fruit', 0.875, 0.875, 0.05, 0.028, tint(p.accent, 0.2)),
  ],
});

const field: Painter = (d, p, s) => ({
  bg: p.sky,
  back: [
    backdrop(d, 'Field sky over far hills', p.sky, [[-0.3, 0.44], [0.1, 0.36], [0.4, 0.42], [0.7, 0.34], [1.3, 0.42]]),
    d.ellipse('Field sun', 0.16, 0.14, 0.06, 0.06, tint(p.accent, 0.3)),
    d.cloud('Field cloud', 0.62 + j(s, 7, 0.03), 0.13, 1.1, tint(p.sky, 0.65)),
    ...d.birds('Field birds', 0.78, 0.2, 1, shade(p.far, 0.35)),
    d.poly('Field far hills', [[-0.05, 0.52], [-0.05, 0.42], [0.25, 0.34], [0.5, 0.44], [0.78, 0.35], [1.05, 0.44], [1.05, 0.52]], p.far),
    ...d.roundTree('Field lone tree', 0.88, 0.56, 0.3, shade(p.mid, 0.15), p.mid),
  ],
  mid: [
    d.ground('Field crop ground', 0.52, p.ground, 0.012, s),
    ...[-0.35, -0.12, 0.12, 0.35].map((o, i) => d.poly(`Field crop row ${i + 1}`,
      [[0.5 + o * 0.25, 0.54], [0.5 + o * 0.38, 0.54], [0.5 + o * 1.7, 1.02], [0.5 + o * 1.25, 1.02]],
      i % 2 ? tint(p.mid, 0.22) : shade(p.mid, 0.08))),
    d.line('Field fence rail top', [[0.0, 0.6], [0.34, 0.57]], shade(p.ground, 0.4), 0.011),
    d.line('Field fence rail low', [[0.0, 0.66], [0.34, 0.62]], shade(p.ground, 0.4), 0.011),
    ...[0.03, 0.13, 0.23, 0.33].map((x, i) => d.line(`Field fence post ${i + 1}`, [[x, 0.7 - x * 0.1], [x, 0.56 - x * 0.1]], shade(p.ground, 0.45), 0.014)),
    d.poly('Field haystack', [[0.66, 0.68], [0.72, 0.52], [0.8, 0.68]], tint(p.accent, 0.4)),
    d.line('Field haystack bands', [[0.685, 0.62], [0.775, 0.62], [0.7, 0.57], [0.76, 0.57]], shade(p.accent, 0.1), 0.007),
  ],
  front: [
    ...d.grass('Field foreground grass', 0.99, shade(p.mid, 0.2), s).slice(0, 10),
    d.poly('Field dirt path', [[0.44, 1.02], [0.49, 0.78], [0.53, 0.78], [0.62, 1.02]], tint(p.ground, 0.35)),
    d.ellipse('Field stone left', 0.14, 0.93, 0.045, 0.025, tint(p.far, 0.3)),
    d.ellipse('Field stone right', 0.9, 0.9, 0.055, 0.03, tint(p.far, 0.2)),
  ],
});

const nightStreet: Painter = (d, p, s) => {
  const night = shade(p.sky, 0.55);
  return {
    bg: night,
    back: [
      backdrop(d, 'Night sky over rooftops', night, [[-0.3, 0.4], [0.08, 0.3], [0.3, 0.38], [0.55, 0.28], [0.8, 0.37], [1.3, 0.34]]),
      d.ellipse('Night moon', 0.82, 0.15, 0.055, 0.055, tint(p.accent, 0.55)),
      d.ellipse('Night moon shadow bite', 0.85, 0.135, 0.048, 0.048, night),
      ...[0.1, 0.24, 0.4, 0.56, 0.68].map((x, i) =>
        d.sparkle(`Night star ${i + 1}`, x + j(s, 10 + i, 0.02), 0.08 + (i % 3) * 0.07, 0.016, tint(p.wall, 0.5))),
      d.poly('Night house silhouettes', [[-0.05, 0.66], [-0.05, 0.42], [0.1, 0.33], [0.25, 0.42], [0.25, 0.66], [0.4, 0.66], [0.4, 0.46], [0.55, 0.37], [0.7, 0.46], [0.7, 0.66], [0.82, 0.66], [0.82, 0.44], [0.95, 0.36], [1.05, 0.44], [1.05, 0.66]], shade(p.far, 0.35)),
      ...[0.06, 0.16, 0.47, 0.6, 0.88, 0.97].map((x, i) =>
        d.rect(`Night lit window ${i + 1}`, x, 0.48 + (i % 2) * 0.08, 0.04, 0.055, 0.004, tint(p.accent, 0.4))),
    ],
    mid: [
      d.rect('Night house left wall', -0.02, 0.54, 0.26, 0.28, 0.008, shade(p.wall, 0.35)),
      d.poly('Night house left roof', [[-0.05, 0.55], [0.11, 0.42], [0.27, 0.55]], shade(p.mid, 0.3)),
      d.rect('Night house left door', 0.08, 0.64, 0.07, 0.18, 0.006, shade(p.ground, 0.3)),
      d.rect('Night house right wall', 0.76, 0.54, 0.26, 0.28, 0.008, shade(p.wall, 0.3)),
      d.poly('Night house right roof', [[0.73, 0.55], [0.89, 0.42], [1.05, 0.55]], shade(p.mid, 0.35)),
      d.rect('Night house right door', 0.85, 0.64, 0.07, 0.18, 0.006, shade(p.ground, 0.3)),
      ...[0.32, 0.68].map((x, i) => d.line(`Night lamp post ${i + 1}`, [[x, 0.84], [x, 0.5]], shade(p.ground, 0.55), 0.013)),
      ...[0.32, 0.68].map((x, i) => d.ellipse(`Night lamp glow ${i + 1}`, x, 0.48, 0.07, 0.07, tint(p.accent, 0.55))),
      ...[0.32, 0.68].map((x, i) => d.ellipse(`Night lamp bulb ${i + 1}`, x, 0.48, 0.028, 0.028, tint(p.accent, 0.7))),
    ],
    front: [
      floorBand(d, 'Night road band', 0.82, shade(p.ground, 0.3)),
      d.ellipse('Night puddle reflection', 0.5, 0.92, 0.16, 0.032, tint(p.sky, 0.35)),
      d.line('Night puddle lamp streak', [[0.36, 0.92], [0.64, 0.92]], tint(p.accent, 0.45), 0.008),
      ...[0.04, 0.1, 0.9, 0.96].map((x, i) => d.line(`Night fence picket ${i + 1}`, [[x, 0.95], [x, 0.84]], shade(p.ground, 0.5), 0.012)),
    ],
  };
};

const rooftop: Painter = (d, p, s) => ({
  bg: p.sky,
  back: [
    backdrop(d, 'Rooftop sky over skyline', p.sky, [[-0.3, 0.38], [0.12, 0.3], [0.35, 0.4], [0.6, 0.28], [0.85, 0.38], [1.3, 0.32]]),
    d.ellipse('Rooftop sun', 0.14, 0.13, 0.05, 0.05, tint(p.accent, 0.35)),
    d.cloud('Rooftop cloud', 0.55 + j(s, 8, 0.03), 0.11, 0.95, tint(p.sky, 0.65)),
    d.poly('Rooftop distant skyline', [[-0.05, 0.58], [-0.05, 0.36], [0.08, 0.36], [0.08, 0.28], [0.2, 0.28], [0.2, 0.42], [0.34, 0.42], [0.34, 0.3], [0.48, 0.3], [0.48, 0.44], [0.62, 0.44], [0.62, 0.32], [0.76, 0.32], [0.76, 0.46], [0.9, 0.46], [0.9, 0.34], [1.05, 0.34], [1.05, 0.58]], p.far),
    ...[0.02, 0.26, 0.4, 0.68, 0.95].map((x, i) => d.rect(`Rooftop skyline window ${i + 1}`, x, 0.4 + (i % 2) * 0.06, 0.04, 0.05, 0.004, tint(p.sky, 0.5))),
    ...d.birds('Rooftop birds', 0.8, 0.18, 0.9, shade(p.far, 0.4)),
  ],
  mid: [
    d.rect('Rooftop parapet wall', -0.05, 0.56, 1.1, 0.09, 0.005, shade(p.wall, 0.12)),
    d.rect('Rooftop parapet cap', -0.05, 0.545, 1.1, 0.03, 0.005, tint(p.wall, 0.3)),
    d.rect('Rooftop water tank', 0.74, 0.3, 0.17, 0.2, 0.02, shade(p.mid, 0.15)),
    d.poly('Rooftop water tank lid', [[0.73, 0.31], [0.825, 0.24], [0.92, 0.31]], shade(p.mid, 0.35)),
    d.line('Rooftop tank stand', [[0.77, 0.5], [0.77, 0.56], [0.88, 0.56], [0.88, 0.5]], shade(p.ground, 0.35), 0.012),
    d.line('Rooftop antenna mast', [[0.12, 0.56], [0.12, 0.26]], shade(p.ground, 0.45), 0.01),
    d.line('Rooftop antenna bars', [[0.05, 0.32], [0.19, 0.32], [0.07, 0.4], [0.17, 0.4]], shade(p.ground, 0.45), 0.008),
    d.line('Rooftop clothes line', [[0.24, 0.42], [0.46, 0.47], [0.68, 0.42]], shade(p.ground, 0.3), 0.006),
    d.poly('Rooftop hanging cloth accent', [[0.32, 0.45], [0.42, 0.465], [0.42, 0.56], [0.32, 0.545]], p.accent),
    d.poly('Rooftop hanging cloth pale', [[0.5, 0.465], [0.59, 0.455], [0.59, 0.55], [0.5, 0.56]], tint(p.wall, 0.45)),
  ],
  front: [
    floorBand(d, 'Rooftop floor band', 0.65, p.ground),
    ...[0.15, 0.4, 0.65].map((x, i) => d.line(`Rooftop floor seam ${i + 1}`, [[x, 0.66], [x - 0.08, 1.0]], shade(p.ground, 0.15), 0.007)),
    d.poly('Rooftop plant pot left', [[0.04, 0.84], [0.13, 0.84], [0.115, 0.96], [0.055, 0.96]], shade(p.accent, 0.2)),
    ...d.leaf('Rooftop plant leaf', 0.085, 0.75, 0.17, p.mid),
    d.rect('Rooftop stair bulkhead', 0.84, 0.72, 0.16, 0.24, 0.01, tint(p.wall, 0.1)),
    d.rect('Rooftop bulkhead door', 0.885, 0.78, 0.07, 0.18, 0.006, shade(p.mid, 0.2)),
    d.line('Rooftop pipe', [[0.62, 0.96], [0.62, 0.8], [0.68, 0.8]], shade(p.ground, 0.4), 0.016),
  ],
});

const riverbank: Painter = (d, p, s) => ({
  bg: p.sky,
  back: [
    backdrop(d, 'Riverbank sky over treeline', p.sky, [[-0.3, 0.4], [0.15, 0.32], [0.45, 0.4], [0.75, 0.31], [1.3, 0.39]]),
    d.ellipse('Riverbank sun', 0.85, 0.13, 0.052, 0.052, tint(p.accent, 0.35)),
    d.cloud('Riverbank cloud', 0.3 + j(s, 9, 0.03), 0.12, 1, tint(p.sky, 0.65)),
    d.poly('Riverbank far treeline', [[-0.05, 0.5], [-0.05, 0.42], [0.08, 0.34], [0.2, 0.42], [0.33, 0.33], [0.47, 0.42], [0.6, 0.34], [0.74, 0.42], [0.87, 0.34], [1.05, 0.42], [1.05, 0.5]], p.far),
    ...d.birds('Riverbank birds', 0.58, 0.2, 0.9, shade(p.far, 0.4)),
  ],
  mid: [
    d.ground('Riverbank river band', 0.5, tint(p.sky, 0.15), 0.015, s + 2),
    ...[0.12, 0.38, 0.66].map((x, i) => d.line(`Riverbank ripple ${i + 1}`,
      [[x, 0.58 + i * 0.05], [x + 0.09, 0.565 + i * 0.05], [x + 0.18, 0.58 + i * 0.05]], tint(p.wall, 0.55), 0.008)),
    ...[0, 1, 2, 3].map((i) => d.rect(`Riverbank ghat step ${i + 1}`, 0.02 + i * 0.045, 0.62 + i * 0.055, 0.3 - i * 0.02, 0.045, 0.004,
      tint(p.ground, 0.15 + i * 0.08))),
  ],
  front: [
    d.ground('Riverbank near bank', 0.92, p.ground, 0.012, s + 5),
    ...[0.08, 0.14, 0.9, 0.96].map((x, i) => d.line(`Riverbank reed ${i + 1}`,
      [[x, 0.94], [x + (i % 2 ? 0.02 : -0.015), 0.76]], shade(p.mid, 0.15), 0.01)),
    ...[0.08, 0.96].map((x, i) => d.ellipse(`Riverbank reed head ${i + 1}`, x + (i ? 0.02 : -0.015), 0.75, 0.014, 0.03, shade(p.accent, 0.15))),
    d.ellipse('Riverbank stone', 0.42, 0.93, 0.06, 0.03, tint(p.far, 0.3)),
    d.poly('Riverbank clay pot', [[0.56, 0.88], [0.63, 0.88], [0.645, 0.95], [0.545, 0.95]], shade(p.accent, 0.1)),
  ],
});

const classroom: Painter = (d, p, s) => ({
  bg: p.wall,
  back: [
    backdrop(d, 'Classroom wall behind board', p.wall, [[-0.3, 0.8], [0.35, 0.8], [0.65, 0.76], [1.3, 0.8]]),
    floorBand(d, 'Classroom floor band', 0.8, p.ground),
    d.rect('Classroom board frame', 0.24, 0.1, 0.52, 0.36, 0.01, shade(p.mid, 0.3)),
    d.rect('Classroom board', 0.265, 0.125, 0.47, 0.31, 0.006, shade(p.mid, 0.45)),
    d.line('Classroom chalk diagram circle', [[0.36, 0.2], [0.42, 0.2], [0.42, 0.3], [0.36, 0.3], [0.36, 0.2]], tint(p.wall, 0.6), 0.007),
    d.line('Classroom chalk lines', [[0.5, 0.2], [0.68, 0.2], [0.5, 0.27], [0.63, 0.27], [0.5, 0.34], [0.7, 0.34]], tint(p.wall, 0.6), 0.007),
    d.line('Classroom chalk triangle', [[0.33, 0.4], [0.4, 0.34], [0.47, 0.4], [0.33, 0.4]], tint(p.accent, 0.45), 0.007),
    d.ellipse('Classroom wall clock', 0.86, 0.17, 0.04, 0.04, tint(p.wall, 0.6)),
    d.line('Classroom clock hands', [[0.86, 0.17], [0.86, 0.14], [0.86, 0.17], [0.885, 0.18]], shade(p.ground, 0.4), 0.007),
    d.rect('Classroom window', 0.04, 0.12, 0.14, 0.32, 0.008, tint(p.sky, 0.35)),
    d.line('Classroom window bars', [[0.11, 0.12], [0.11, 0.44], [0.04, 0.28], [0.18, 0.28]], shade(p.mid, 0.25), 0.008),
    d.rect('Classroom wall chart', 0.84, 0.3, 0.12, 0.16, 0.006, tint(p.far, 0.45)),
    d.ellipse('Classroom chart globe mark', 0.9, 0.38, 0.032, 0.032, tint(p.sky, 0.2)),
  ],
  mid: [
    d.rect('Classroom teacher desk', 0.38, 0.58, 0.26, 0.05, 0.01, shade(p.mid, 0.2)),
    d.rect('Classroom teacher desk body', 0.41, 0.63, 0.2, 0.13, 0.008, p.mid),
    d.rect('Classroom book on desk', 0.44 + j(s, 11, 0.01), 0.545, 0.09, 0.035, 0.005, p.accent),
    d.ellipse('Classroom globe', 0.6, 0.52, 0.04, 0.04, tint(p.sky, 0.1)),
    d.line('Classroom globe stand', [[0.6, 0.56], [0.6, 0.58]], shade(p.ground, 0.4), 0.01),
    ...[0.06, 0.78].map((x, i) => d.rect(`Classroom pupil desk ${i + 1}`, x, 0.66, 0.16, 0.04, 0.008, tint(p.mid, 0.15))),
    ...[0.06, 0.78].map((x, i) => d.line(`Classroom pupil desk legs ${i + 1}`, [[x + 0.02, 0.7], [x + 0.02, 0.8], [x + 0.14, 0.8], [x + 0.14, 0.7]], shade(p.ground, 0.3), 0.01)),
    ...[0.06, 0.78].map((x, i) => d.rect(`Classroom bench ${i + 1}`, x - 0.01, 0.74, 0.18, 0.03, 0.008, shade(p.mid, 0.1))),
  ],
  front: [
    d.ellipse('Classroom floor mat', 0.5, 0.92, 0.32, 0.07, tint(p.far, 0.4)),
    d.rect('Classroom book stack low', 0.1, 0.9, 0.12, 0.035, 0.005, tint(p.mid, 0.2)),
    d.rect('Classroom book stack top', 0.115, 0.868, 0.1, 0.032, 0.005, p.accent),
    d.poly('Classroom school bag', [[0.82, 0.97], [0.83, 0.86], [0.88, 0.83], [0.93, 0.86], [0.94, 0.97]], shade(p.accent, 0.15)),
    d.line('Classroom bag strap', [[0.85, 0.86], [0.88, 0.82], [0.91, 0.86]], shade(p.ground, 0.35), 0.009),
  ],
});

const hospitalRoom: Painter = (d, p, s) => ({
  bg: p.wall,
  back: [
    backdrop(d, 'Hospital room wall', tint(p.wall, 0.2), [[-0.3, 0.8], [0.3, 0.8], [0.55, 0.77], [1.3, 0.8]]),
    floorBand(d, 'Hospital floor band', 0.8, tint(p.ground, 0.3)),
    d.rect('Hospital window', 0.62, 0.1, 0.26, 0.34, 0.01, tint(p.sky, 0.4)),
    ...[0.16, 0.23, 0.3, 0.37].map((y, i) => d.line(`Hospital blind slat ${i + 1}`, [[0.62, y], [0.88, y]], tint(p.wall, 0.45), 0.009)),
    d.rect('Hospital cross plaque', 0.1, 0.12, 0.14, 0.14, 0.012, tint(p.wall, 0.65)),
    d.poly('Hospital cross mark', [[0.155, 0.14], [0.185, 0.14], [0.185, 0.175], [0.22, 0.175], [0.22, 0.205], [0.185, 0.205],
      [0.185, 0.24], [0.155, 0.24], [0.155, 0.205], [0.12, 0.205], [0.12, 0.175], [0.155, 0.175]], p.accent),
    d.line('Hospital curtain rail', [[0.3, 0.14], [0.58, 0.14]], shade(p.ground, 0.35), 0.01),
    d.poly('Hospital curtain', [[0.32, 0.15], [0.56, 0.15], [0.545, 0.62], [0.5, 0.58], [0.46, 0.63], [0.42, 0.58], [0.38, 0.63], [0.335, 0.6]], tint(p.far, 0.35)),
    ...[0.38, 0.44, 0.5].map((x, i) => d.line(`Hospital curtain fold ${i + 1}`, [[x, 0.17], [x - 0.01, 0.58]], tint(p.far, 0.1), 0.008)),
  ],
  mid: [
    d.rect('Hospital bed frame', 0.04, 0.62, 0.5, 0.06, 0.01, shade(p.mid, 0.25)),
    d.rect('Hospital bed headboard', 0.03, 0.42, 0.045, 0.26, 0.01, shade(p.mid, 0.35)),
    d.rect('Hospital mattress', 0.07, 0.56, 0.47, 0.07, 0.02, tint(p.wall, 0.6)),
    d.rect('Hospital pillow', 0.09, 0.5, 0.14, 0.07, 0.025, tint(p.wall, 0.75)),
    d.poly('Hospital blanket', [[0.26, 0.56], [0.54, 0.56], [0.54, 0.68], [0.26, 0.68]], tint(p.accent, 0.35)),
    d.line('Hospital bed legs', [[0.09, 0.68], [0.09, 0.8], [0.49, 0.8], [0.49, 0.68]], shade(p.ground, 0.35), 0.012),
    d.line('Hospital IV stand', [[0.62, 0.8], [0.62, 0.34], [0.58, 0.34]], shade(p.ground, 0.4), 0.01),
    d.rect('Hospital IV bag', 0.545, 0.35, 0.055, 0.1, 0.015, tint(p.sky, 0.5)),
    d.line('Hospital IV tube', [[0.57, 0.45], [0.55, 0.58], [0.45, 0.6]], tint(p.sky, 0.3), 0.006),
    d.rect('Hospital bedside cabinet', 0.78, 0.6, 0.15, 0.2, 0.01, p.mid),
    d.rect('Hospital cabinet drawer', 0.8, 0.63, 0.11, 0.06, 0.006, tint(p.mid, 0.2)),
    d.rect('Hospital medicine bottle', 0.83 + j(s, 12, 0.01), 0.53, 0.035, 0.07, 0.008, tint(p.accent, 0.25)),
  ],
  front: [
    d.ellipse('Hospital floor sheen', 0.5, 0.92, 0.34, 0.06, tint(p.wall, 0.45)),
    d.rect('Hospital stool seat', 0.66, 0.86, 0.12, 0.03, 0.01, shade(p.mid, 0.2)),
    d.line('Hospital stool legs', [[0.68, 0.89], [0.67, 0.98], [0.77, 0.98], [0.76, 0.89]], shade(p.ground, 0.35), 0.01),
    d.poly('Hospital visitor chair', [[0.06, 0.98], [0.06, 0.82], [0.09, 0.82], [0.09, 0.9], [0.19, 0.9], [0.19, 0.98], [0.16, 0.98], [0.16, 0.93], [0.09, 0.93]], tint(p.far, 0.2)),
  ],
});

const workshop: Painter = (d, p, s) => ({
  bg: p.wall,
  back: [
    backdrop(d, 'Workshop wall with pegboard', shade(p.wall, 0.08), [[-0.3, 0.82], [0.45, 0.82], [0.72, 0.78], [1.3, 0.82]]),
    floorBand(d, 'Workshop floor band', 0.82, p.ground),
    d.rect('Workshop pegboard', 0.3, 0.1, 0.42, 0.36, 0.01, tint(p.far, 0.3)),
    ...[0.36, 0.46, 0.56, 0.66].flatMap((x) => [0.16, 0.26, 0.36].map((y, i) =>
      d.ellipse(`Workshop peg hole ${x}-${i}`, x, y, 0.007, 0.007, shade(p.far, 0.25)))),
    d.line('Workshop hanging saw', [[0.36, 0.18], [0.36, 0.38], [0.42, 0.34], [0.42, 0.18]], shade(p.mid, 0.35), 0.016),
    d.line('Workshop hanging wrench', [[0.52, 0.16], [0.52, 0.36]], shade(p.ground, 0.45), 0.018),
    d.ellipse('Workshop wrench head', 0.52, 0.16, 0.025, 0.025, shade(p.ground, 0.45)),
    d.line('Workshop hanging hammer', [[0.64, 0.2], [0.64, 0.4]], shade(p.mid, 0.2), 0.016),
    d.rect('Workshop hammer head', 0.6, 0.15, 0.08, 0.045, 0.008, shade(p.ground, 0.5)),
    d.rect('Workshop window', 0.05, 0.12, 0.17, 0.28, 0.008, tint(p.sky, 0.35)),
    d.line('Workshop window bars', [[0.135, 0.12], [0.135, 0.4], [0.05, 0.26], [0.22, 0.26]], shade(p.mid, 0.3), 0.009),
    d.rect('Workshop shelf', 0.78, 0.28, 0.2, 0.025, 0.006, shade(p.mid, 0.3)),
    ...[0.8, 0.875, 0.94].map((x, i) => d.rect(`Workshop shelf box ${i + 1}`, x, 0.19 - (i % 2) * 0.02, 0.055, 0.09 + (i % 2) * 0.02, 0.008,
      [tint(p.accent, 0.3), tint(p.mid, 0.25), tint(p.far, 0.2)][i])),
  ],
  mid: [
    d.rect('Workshop bench top', 0.06, 0.6, 0.62, 0.045, 0.008, shade(p.mid, 0.25)),
    d.rect('Workshop bench body', 0.1, 0.645, 0.54, 0.16, 0.008, p.mid),
    ...[0.2, 0.42].map((x, i) => d.rect(`Workshop bench drawer ${i + 1}`, x - 0.08, 0.67, 0.16, 0.09, 0.008, tint(p.mid, 0.18))),
    d.rect('Workshop bench vice', 0.12, 0.52, 0.09, 0.08, 0.01, shade(p.ground, 0.45)),
    d.line('Workshop vice handle', [[0.1, 0.56], [0.24, 0.56]], shade(p.ground, 0.5), 0.01),
    d.rect('Workshop plank on bench', 0.32 + j(s, 13, 0.01), 0.565, 0.26, 0.035, 0.006, tint(p.far, 0.25)),
    d.line('Workshop lamp arm', [[0.82, 0.82], [0.82, 0.5], [0.72, 0.42]], shade(p.ground, 0.45), 0.012),
    d.poly('Workshop lamp shade', [[0.66, 0.46], [0.76, 0.38], [0.8, 0.44], [0.7, 0.52]], p.accent),
    d.ellipse('Workshop lamp glow', 0.7, 0.5, 0.045, 0.045, tint(p.accent, 0.55)),
    d.poly('Workshop leaning planks', [[0.9, 0.82], [0.95, 0.44], [0.99, 0.45], [0.96, 0.82]], tint(p.mid, 0.2)),
  ],
  front: [
    d.rect('Workshop toolbox', 0.12, 0.88, 0.17, 0.09, 0.012, shade(p.accent, 0.1)),
    d.line('Workshop toolbox handle', [[0.17, 0.88], [0.17, 0.84], [0.24, 0.84], [0.24, 0.88]], shade(p.ground, 0.4), 0.01),
    d.rect('Workshop stool seat', 0.58, 0.87, 0.13, 0.03, 0.01, shade(p.mid, 0.25)),
    d.line('Workshop stool legs', [[0.6, 0.9], [0.59, 0.99], [0.7, 0.99], [0.69, 0.9]], shade(p.ground, 0.35), 0.011),
    d.ellipse('Workshop floor sawdust', 0.42, 0.95, 0.14, 0.03, tint(p.far, 0.45)),
    d.line('Workshop floor cable', [[0.78, 0.97], [0.86, 0.92], [0.94, 0.96]], shade(p.ground, 0.5), 0.009),
  ],
});

const garden: Painter = (d, p, s) => ({
  bg: p.sky,
  back: [
    backdrop(d, 'Garden sky over hedge', p.sky, [[-0.3, 0.42], [0.2, 0.34], [0.5, 0.42], [0.8, 0.33], [1.3, 0.41]]),
    d.ellipse('Garden sun', 0.88, 0.13, 0.052, 0.052, tint(p.accent, 0.35)),
    d.cloud('Garden cloud', 0.3 + j(s, 14, 0.03), 0.12, 1, tint(p.sky, 0.65)),
    d.poly('Garden hedge', [[-0.05, 0.56], [-0.05, 0.46], [0.1, 0.4], [0.25, 0.46], [0.4, 0.4], [0.55, 0.46], [0.7, 0.4], [0.85, 0.46], [1.05, 0.42], [1.05, 0.56]], shade(p.mid, 0.1)),
    ...d.roundTree('Garden tree', 0.12, 0.62, 0.42, shade(p.mid, 0.2), p.mid),
    ...d.birds('Garden birds', 0.62, 0.18, 0.85, shade(p.far, 0.4)),
  ],
  mid: [
    d.ground('Garden lawn', 0.56, p.ground, 0.015, s + 3),
    d.line('Garden fence rail', [[0.3, 0.62], [0.98, 0.62]], tint(p.wall, 0.2), 0.012),
    ...[0.32, 0.42, 0.52, 0.62, 0.72, 0.82, 0.92].map((x, i) => d.poly(`Garden fence picket ${i + 1}`,
      [[x - 0.016, 0.72], [x - 0.016, 0.56], [x, 0.525], [x + 0.016, 0.56], [x + 0.016, 0.72]], tint(p.wall, 0.3))),
    d.ellipse('Garden flower bed left', 0.24, 0.74, 0.17, 0.055, shade(p.ground, 0.25)),
    d.ellipse('Garden flower bed right', 0.8, 0.74, 0.17, 0.055, shade(p.ground, 0.25)),
    ...[0.14, 0.22, 0.3, 0.7, 0.8, 0.9].map((x, i) => d.ellipse(`Garden bed flower ${i + 1}`,
      x + j(s, 20 + i, 0.012), 0.72 - (i % 2) * 0.025, 0.024, 0.024,
      [p.accent, tint(p.accent, 0.45), tint(p.wall, 0.55)][i % 3])),
    d.ellipse('Garden bush', 0.94, 0.64, 0.07, 0.06, tint(p.mid, 0.15)),
  ],
  front: [
    ...[0, 1, 2].map((i) => d.ellipse(`Garden stepping stone ${i + 1}`, 0.5 + (i - 1) * 0.03, 0.82 + i * 0.07, 0.075 - i * 0.008, 0.028, tint(p.far, 0.35))),
    ...d.grass('Garden foreground grass', 0.99, shade(p.mid, 0.15), s + 7).slice(0, 8),
    ...[0.08, 0.18, 0.86].map((x, i) => d.ellipse(`Garden foreground flower ${i + 1}`, x, 0.9 - (i % 2) * 0.04, 0.03, 0.03,
      [tint(p.accent, 0.2), tint(p.wall, 0.55), p.accent][i])),
    d.poly('Garden watering can', [[0.66, 0.9], [0.74, 0.9], [0.74, 0.97], [0.66, 0.97]], shade(p.mid, 0.25)),
    d.line('Garden watering can spout', [[0.66, 0.93], [0.6, 0.88]], shade(p.mid, 0.35), 0.014),
  ],
});

const station: Painter = (d, p, s) => ({
  bg: p.sky,
  back: [
    backdrop(d, 'Station sky behind canopy', p.sky, [[-0.3, 0.34], [0.2, 0.28], [0.5, 0.36], [0.8, 0.27], [1.3, 0.35]]),
    d.cloud('Station cloud', 0.78 + j(s, 15, 0.02), 0.1, 0.9, tint(p.sky, 0.65)),
    d.poly('Station canopy roof', [[-0.05, 0.3], [0.5, 0.18], [1.05, 0.3], [1.05, 0.35], [-0.05, 0.35]], shade(p.mid, 0.25)),
    ...[0.06, 0.3, 0.54, 0.78].map((x, i) => d.line(`Station canopy beam ${i + 1}`, [[x, 0.35], [x + 0.08, 0.24]], shade(p.ground, 0.35), 0.011)),
    d.rect('Station building behind', 0.02, 0.35, 0.2, 0.3, 0.008, p.wall),
    d.rect('Station building window', 0.06, 0.42, 0.12, 0.14, 0.006, tint(p.sky, 0.4)),
    d.ellipse('Station clock', 0.5, 0.3, 0.038, 0.038, tint(p.wall, 0.6)),
    d.line('Station clock hands', [[0.5, 0.3], [0.5, 0.272], [0.5, 0.3], [0.525, 0.31]], shade(p.ground, 0.4), 0.007),
  ],
  mid: [
    d.rect('Station train body', 0.26, 0.38, 0.76, 0.3, 0.03, shade(p.mid, 0.1)),
    d.rect('Station train stripe', 0.26, 0.58, 0.76, 0.05, 0, p.accent),
    d.poly('Station train nose', [[0.26, 0.42], [0.17, 0.52], [0.17, 0.68], [0.26, 0.68]], shade(p.mid, 0.25)),
    ...[0.34, 0.48, 0.62, 0.76, 0.9].map((x, i) => d.rect(`Station train window ${i + 1}`, x, 0.44, 0.09, 0.11, 0.012, tint(p.sky, 0.45))),
    d.rect('Station train door', 0.55, 0.44, 0.07, 0.24, 0.01, tint(p.mid, 0.25)),
    ...[0.36, 0.58, 0.86].map((x, i) => d.ellipse(`Station train wheel ${i + 1}`, x, 0.7, 0.038, 0.038, shade(p.ground, 0.5))),
    d.line('Station rail line', [[0.0, 0.735], [1.0, 0.735]], shade(p.ground, 0.45), 0.012),
    d.line('Station sign post', [[0.1, 0.82], [0.1, 0.48]], shade(p.ground, 0.4), 0.014),
    d.rect('Station blank sign board', 0.02, 0.4, 0.16, 0.09, 0.01, tint(p.wall, 0.5)),
    d.line('Station sign board stripe', [[0.035, 0.445], [0.165, 0.445]], p.accent, 0.012),
  ],
  front: [
    floorBand(d, 'Station platform band', 0.76, p.ground),
    d.rect('Station platform edge line', -0.05, 0.76, 1.1, 0.03, 0, tint(p.accent, 0.35)),
    ...[0.12, 0.36, 0.6, 0.84].map((x, i) => d.line(`Station platform slab line ${i + 1}`, [[x, 0.8], [x - 0.04, 1.0]], shade(p.ground, 0.15), 0.007)),
    d.rect('Station bench seat', 0.66, 0.86, 0.24, 0.035, 0.01, shade(p.mid, 0.2)),
    d.rect('Station bench back', 0.66, 0.79, 0.24, 0.03, 0.01, shade(p.mid, 0.1)),
    d.line('Station bench legs', [[0.69, 0.895], [0.69, 0.96], [0.87, 0.96], [0.87, 0.895]], shade(p.ground, 0.35), 0.011),
    d.rect('Station suitcase', 0.14, 0.86, 0.13, 0.11, 0.015, shade(p.accent, 0.15)),
    d.line('Station suitcase handle', [[0.18, 0.86], [0.18, 0.83], [0.23, 0.83], [0.23, 0.86]], shade(p.ground, 0.4), 0.01),
  ],
});

const library: Painter = (d, p, s) => {
  const shelf = (name: string, x: number): VectorPath[] => {
    const out: VectorPath[] = [d.rect(`${name} frame`, x, 0.08, 0.3, 0.72, 0.01, shade(p.mid, 0.3))];
    [0.14, 0.34, 0.54].forEach((y, row) => {
      out.push(d.rect(`${name} shelf board ${row + 1}`, x + 0.015, y + 0.15, 0.27, 0.022, 0.004, shade(p.mid, 0.45)));
      for (let i = 0; i < 6; i++) {
        const h = 0.11 + ((i * 7 + row * 3 + Math.abs(Math.round(s))) % 4) * 0.012;
        out.push(d.rect(`${name} book ${row + 1}-${i + 1}`, x + 0.03 + i * 0.042, y + 0.15 - h, 0.032, h, 0.003,
          [p.accent, tint(p.far, 0.15), tint(p.mid, 0.35), tint(p.wall, 0.35)][(i + row) % 4]));
      }
    });
    return out;
  };
  return {
    bg: p.wall,
    back: [
      backdrop(d, 'Library wall between shelves', shade(p.wall, 0.05), [[-0.3, 0.82], [0.4, 0.82], [0.62, 0.77], [1.3, 0.82]]),
      floorBand(d, 'Library floor band', 0.82, p.ground),
      d.rect('Library tall window', 0.42, 0.08, 0.16, 0.44, 0.01, tint(p.sky, 0.4)),
      d.line('Library window bars', [[0.5, 0.08], [0.5, 0.52], [0.42, 0.3], [0.58, 0.3]], shade(p.mid, 0.3), 0.009),
      d.ellipse('Library window sun', 0.465, 0.16, 0.026, 0.026, tint(p.accent, 0.4)),
      ...shelf('Library shelf left', 0.02),
      ...shelf('Library shelf right', 0.68),
    ],
    mid: [
      d.rect('Library reading table', 0.32, 0.66, 0.36, 0.04, 0.01, shade(p.mid, 0.25)),
      d.line('Library table legs', [[0.36, 0.7], [0.36, 0.82], [0.64, 0.82], [0.64, 0.7]], shade(p.ground, 0.35), 0.013),
      d.poly('Library open book left page', [[0.42, 0.66], [0.5, 0.635], [0.5, 0.66]], tint(p.wall, 0.65)),
      d.poly('Library open book right page', [[0.5, 0.635], [0.58, 0.66], [0.5, 0.66]], tint(p.wall, 0.5)),
      d.line('Library lamp stem', [[0.63, 0.66], [0.63, 0.52]], shade(p.ground, 0.4), 0.01),
      d.poly('Library lamp shade', [[0.585, 0.52], [0.675, 0.52], [0.655, 0.44], [0.605, 0.44]], tint(p.accent, 0.25)),
      d.rect('Library chair back', 0.24, 0.6, 0.04, 0.16, 0.01, shade(p.mid, 0.2)),
      d.rect('Library chair seat', 0.24, 0.72, 0.12, 0.03, 0.008, p.mid),
    ],
    front: [
      d.ellipse('Library rug', 0.5, 0.92, 0.34, 0.075, tint(p.accent, 0.5)),
      d.line('Library ladder rail left', [[0.9, 0.97], [0.97, 0.3]], shade(p.ground, 0.3), 0.013),
      d.line('Library ladder rail right', [[0.96, 0.97], [1.02, 0.3]], shade(p.ground, 0.3), 0.013),
      ...[0.82, 0.68, 0.54].map((y, i) => d.line(`Library ladder rung ${i + 1}`,
        [[0.9 + (0.97 - y) * 0.1, y], [0.96 + (0.97 - y) * 0.09, y]], shade(p.ground, 0.35), 0.009)),
      d.rect('Library book stack low', 0.08, 0.92, 0.13, 0.035, 0.005, tint(p.mid, 0.2)),
      d.rect('Library book stack top', 0.095, 0.887, 0.11, 0.033, 0.005, p.accent),
    ],
  };
};


/* -------- subject settings: genuinely different places -------- */

const techStudio: Painter = (d, p, s) => {
  const deep = '#232946', panel = mix(deep, '#ffffff', 0.16), edge = mix(deep, '#8ea2ff', 0.6);
  const flip = Math.abs(Math.round(s)) % 2 === 0;
  const px = flip ? 0.05 : 0.73;
  return {
    bg: deep,
    back: [
      backdrop(d, 'Tech studio indigo wall', deep, [[-0.3, 0.62], [0.3, 0.62], [0.6, 0.58], [1.3, 0.62]]),
      d.rect('Tech interface panel far', px, 0.09, 0.22, 0.36, 0.025, panel),
      d.rect('Tech interface panel edge', px, 0.09, 0.22, 0.36, 0.025, 'none', edge, 0.005),
      ...[0.16, 0.24, 0.32].map((y, i) => d.rect(`Tech interface row ${i + 1}`,
        px + 0.03, y, 0.16 - i * 0.035, 0.028, 0.014, tint(panel, 0.4))),
      d.ellipse('Tech preview disc', flip ? 0.87 : 0.13, 0.2, 0.07, 0.07, mix(deep, '#5ec8b4', 0.55)),
      d.ellipse('Tech preview ring', flip ? 0.87 : 0.13, 0.2, 0.105, 0.105, 'none', edge, 0.005),
      floorBand(d, 'Tech studio floor band', 0.62, shade(deep, 0.18)),
    ],
    mid: [
      ...[0.68, 0.77, 0.86].map((y, i) => d.rect(`Tech timeline track ${i + 1}`,
        0.05, y, 0.9, 0.045, 0.02, tint(deep, 0.12))),
      ...[0.68, 0.77, 0.86].map((y, i) => d.rect(`Tech timeline clip ${i + 1}`,
        0.08 + i * 0.17, y + 0.008, 0.3 - i * 0.05, 0.03, 0.014,
        [p.accent, '#5ec8b4', '#8ea2ff'][i])),
    ],
    front: [
      d.line('Tech timeline playhead', [[0.42 + j(s, 31, 0.12), 0.64], [0.42 + j(s, 31, 0.12), 0.94]], '#ffffff', 0.006),
      ...[0.14, 0.38, 0.62, 0.86].map((x, i) => d.ellipse(`Tech studio node ${i + 1}`,
        x, 0.1 + (i % 2) * 0.3, 0.009, 0.009, tint(deep, 0.8))),
      d.ellipse('Tech floor glow', 0.5, 0.96, 0.3, 0.035, tint(deep, 0.22)),
    ],
  };
};

const scienceLab: Painter = (d, p, s) => {
  const aqua = '#d9efe9', teal = '#2e7d74', glass = tint(aqua, 0.55);
  const flip = Math.abs(Math.round(s)) % 2 === 0;
  const mx = flip ? 0.16 : 0.84;
  return {
    bg: aqua,
    back: [
      backdrop(d, 'Science lab aqua wall', aqua, [[-0.3, 0.78], [0.3, 0.78], [0.6, 0.74], [1.3, 0.78]]),
      d.ellipse('Science molecule orbit wide', mx, 0.24, 0.17, 0.07, 'none', mix(aqua, teal, 0.55), 0.006),
      d.ellipse('Science molecule orbit tall', mx, 0.24, 0.07, 0.16, 'none', mix(aqua, teal, 0.45), 0.006),
      d.ellipse('Science molecule nucleus', mx, 0.24, 0.035, 0.035, teal),
      ...[[-0.16, 0], [0.16, 0.01], [0, -0.15], [0.02, 0.15]].map(([dx, dy], i) =>
        d.ellipse(`Science molecule electron ${i + 1}`, mx + dx, 0.24 + dy, 0.018, 0.018,
          i % 2 ? p.accent : '#5ec8b4')),
      d.rect('Science lab shelf', flip ? 0.68 : 0.06, 0.34, 0.26, 0.02, 0.008, mix(aqua, teal, 0.4)),
      ...[0, 1, 2].map((i) => {
        const x = (flip ? 0.71 : 0.09) + i * 0.085;
        return d.poly(`Science shelf flask ${i + 1}`,
          [[x, 0.34], [x + 0.012, 0.27], [x + 0.02, 0.24], [x + 0.04, 0.24], [x + 0.048, 0.27], [x + 0.06, 0.34]],
          i === 1 ? mix(aqua, p.accent, 0.55) : glass);
      }),
      floorBand(d, 'Science lab floor band', 0.78, mix(aqua, teal, 0.18)),
    ],
    mid: [
      d.rect('Science bench top', -0.05, 0.78, 1.1, 0.05, 0.008, mix(aqua, teal, 0.35)),
      ...[0.18, 0.5, 0.82].map((x, i) => d.line(`Science bench seam ${i + 1}`,
        [[x, 0.85], [x, 1.0]], mix(aqua, teal, 0.45), 0.005)),
    ],
    front: [
      d.poly('Science bench beaker', [[0.05, 0.78], [0.07, 0.64], [0.13, 0.64], [0.15, 0.78]], glass),
      d.poly('Science beaker liquid', [[0.062, 0.78], [0.075, 0.7], [0.125, 0.7], [0.138, 0.78]], mix(aqua, '#5ec8b4', 0.7)),
      d.ellipse('Science bench flask round', 0.92, 0.72, 0.045, 0.055, glass),
      d.rect('Science flask neck', 0.905, 0.6, 0.03, 0.09, 0.008, glass),
      d.ellipse('Science bench ground sheen', 0.5, 0.95, 0.32, 0.04, tint(aqua, 0.4)),
    ],
  };
};

const villagePondSetting: Painter = (d, p, s) => ({
  bg: '#b9cdd6',
  back: [
    backdrop(d, 'Pond monsoon sky', '#b9cdd6', [[-0.3, 0.5], [0.2, 0.44], [0.5, 0.5], [0.8, 0.43], [1.3, 0.5]]),
    d.poly('Pond far treeline', [[-0.05, 0.52], [-0.05, 0.42], [0.08, 0.36], [0.2, 0.43], [0.33, 0.35],
      [0.47, 0.43], [0.6, 0.36], [0.74, 0.43], [0.87, 0.36], [1.05, 0.42], [1.05, 0.52]], '#5e8a68'),
    d.ellipse('Pond mist band', 0.34 + j(s, 32, 0.04), 0.34, 0.28, 0.045, tint('#b9cdd6', 0.55)),
    d.ellipse('Pond mist band two', 0.72, 0.42, 0.22, 0.035, tint('#b9cdd6', 0.45)),
    floorBand(d, 'Pond water ground band', 0.52, '#6f9dab'),
  ],
  mid: [
    d.ellipse('Pond water light', 0.42, 0.72, 0.42, 0.16, '#a8cdd4'),
    ...[0.2, 0.45, 0.7, 0.86].map((x, i) => d.ellipse(`Pond ripple ${i + 1}`,
      x + j(s, 33 + i, 0.02), 0.62 + i * 0.09, 0.09, 0.02, 'none', tint('#b9cdd6', 0.7), 0.005)),
  ],
  front: [
    ...[0.04, 0.07, 0.93, 0.96].map((x, i) => d.line(`Pond reed ${i + 1}`,
      [[x, 1.0], [x + (i % 2 ? 0.02 : -0.015), 0.76]], '#4e7a4a', 0.009)),
    d.ellipse('Pond reed head left', 0.055, 0.74, 0.013, 0.032, '#8a6a42'),
    d.ellipse('Pond reed head right', 0.945, 0.74, 0.013, 0.032, '#8a6a42'),
    d.ellipse('Pond near bank ground', 0.5, 1.02, 0.55, 0.07, '#7cab57'),
  ],
});

const paddyTerrace: Painter = (d, p, s) => {
  const sunX = 0.24 + Math.abs(j(s, 34, 0.3));
  return {
    bg: '#f7ddae',
    back: [
      backdrop(d, 'Paddy dawn sky', '#f7ddae', [[-0.3, 0.46], [0.3, 0.42], [0.7, 0.46], [1.3, 0.42]]),
      d.ellipse('Paddy sun glow', sunX, 0.2, 0.12, 0.12, tint('#f7ddae', 0.35)),
      d.ellipse('Paddy sun disc', sunX, 0.2, 0.055, 0.055, '#f2b84b'),
      d.cloud('Paddy dawn cloud', 1 - sunX, 0.12, 0.85, tint('#f7ddae', 0.6)),
      floorBand(d, 'Paddy terrace ground band', 0.46, '#a9c47e'),
    ],
    mid: [
      ...[[0.58, '#93b96b'], [0.72, '#7cab57'], [0.88, '#679c49']].map(([y, c], i) =>
        d.poly(`Paddy terrace band ${i + 1}`,
          [[-0.05, y as number], [0.4, (y as number) - 0.015], [1.05, y as number], [1.05, 1.05], [-0.05, 1.05]],
          c as string)),
      ...[0.62, 0.76, 0.92].map((y, i) => d.poly(`Paddy water sheen ${i + 1}`,
        [[0.1 + i * 0.16, y], [0.5 + i * 0.1, y - 0.005], [0.54 + i * 0.1, y + 0.025], [0.14 + i * 0.16, y + 0.03]],
        '#dff0e2')),
    ],
    front: [
      d.poly('Paddy near bund ground', [[-0.05, 0.97], [0.4, 0.94], [1.05, 0.97], [1.05, 1.05], [-0.05, 1.05]], '#5d8f43'),
      ...d.grass('Paddy foreground grass', 0.99, '#4e7a3a', Math.round(s)).slice(0, 6),
    ],
  };
};

const courtyardSetting: Painter = (d, p, s) => {
  const wall = '#f3e2c2', archX = Math.abs(Math.round(s)) % 2 === 0 ? 0.5 : 0.38;
  return {
    bg: wall,
    back: [
      backdrop(d, 'Courtyard cream wall', wall, [[-0.3, 0.74], [0.3, 0.74], [0.6, 0.7], [1.3, 0.74]]),
      d.blob('Courtyard opening', [[archX - 0.24, 0.74], [archX - 0.24, 0.34], [archX - 0.12, 0.16],
        [archX + 0.12, 0.16], [archX + 0.24, 0.34], [archX + 0.24, 0.74]], '#d9b47e'),
      d.blob('Courtyard opening inner', [[archX - 0.19, 0.74], [archX - 0.19, 0.36], [archX - 0.09, 0.21],
        [archX + 0.09, 0.21], [archX + 0.19, 0.36], [archX + 0.19, 0.74]], '#c49a62'),
      d.poly('Courtyard thatch eave', [[-0.05, 0.1], [0.15, 0.14], [0.35, 0.1], [0.55, 0.14],
        [0.75, 0.1], [0.95, 0.14], [1.05, 0.1], [1.05, -0.05], [-0.05, -0.05]], '#c2a05e'),
      d.line('Courtyard lamp cord', [[0.84, 0.08], [0.84, 0.24]], '#8a6a42', 0.006),
      d.poly('Courtyard hanging lamp', [[0.8, 0.24], [0.88, 0.24], [0.865, 0.33], [0.815, 0.33]], '#d98a4a'),
      floorBand(d, 'Courtyard earth floor band', 0.74, '#d9c49a'),
    ],
    mid: [
      ...[0.1, 0.3, 0.5, 0.7, 0.9].map((x, i) => d.line(`Courtyard swept line ${i + 1}`,
        [[x, 0.76], [x - 0.04 + i * 0.02, 1.0]], '#b89a6e', 0.005)),
    ],
    front: [
      d.poly('Courtyard clay pot left', [[0.03, 0.86], [0.1, 0.86], [0.115, 0.97], [0.02, 0.97]], '#b06a45'),
      d.poly('Courtyard clay pot right', [[0.9, 0.88], [0.96, 0.88], [0.97, 0.98], [0.89, 0.98]], '#a85f4a'),
      d.ellipse('Courtyard ground mat', 0.5, 0.95, 0.3, 0.045, tint(wall, 0.25)),
    ],
  };
};

const dryWellSetting: Painter = (d, p, s) => ({
  bg: '#f2dfae',
  back: [
    backdrop(d, 'Dry well pale sky', '#f2dfae', [[-0.3, 0.54], [0.3, 0.5], [0.7, 0.54], [1.3, 0.5]]),
    d.ellipse('Dry well sun glow', 0.78, 0.16, 0.11, 0.11, tint('#f2dfae', 0.3)),
    d.ellipse('Dry well sun disc', 0.78, 0.16, 0.052, 0.052, '#eaa93d'),
    d.poly('Dry well far ridge', [[-0.05, 0.56], [0.2, 0.48], [0.5, 0.54], [0.8, 0.48], [1.05, 0.54], [1.05, 0.62], [-0.05, 0.62]], '#d9bc8a'),
    floorBand(d, 'Dry well cracked ground band', 0.56, '#e2cb9f'),
  ],
  mid: [
    d.poly('Dry well earth shade band', [[-0.05, 0.8], [0.4, 0.76], [1.05, 0.82], [1.05, 1.05], [-0.05, 1.05]], '#d3b57e'),
    ...[0.12, 0.38, 0.64, 0.84].map((x, i) => d.line(`Dry well crack ${i + 1}`,
      [[x, 0.68 + (i % 2) * 0.14], [x + 0.07, 0.7 + (i % 2) * 0.14], [x + 0.12, 0.67 + (i % 2) * 0.14]],
      '#b89a5e', 0.005)),
  ],
  front: [
    ...[0.1, 0.32, 0.56, 0.8].map((x, i) => d.line(`Dry well dry tuft ${i + 1}`,
      [[x, 0.99], [x - 0.02, 0.92], [x, 0.99], [x + 0.02, 0.91]], '#b89a5e', 0.006)),
    d.ellipse('Dry well stone left', 0.07, 0.95, 0.05, 0.028, '#c4a878'),
    d.ellipse('Dry well stone right', 0.94, 0.93, 0.06, 0.032, '#c4a878'),
  ],
});

const canalBankSetting: Painter = (d, p, s) => {
  const vx = Math.abs(Math.round(s)) % 2 === 0 ? 0.62 : 0.38;
  const chanX = vx < 0.5 ? 0.78 : 0.22;
  return {
    bg: '#c4e4dc',
    back: [
      backdrop(d, 'Canal morning sky', '#c4e4dc', [[-0.3, 0.46], [0.3, 0.42], [0.7, 0.46], [1.3, 0.42]]),
      d.ellipse('Canal morning sun', 1 - vx, 0.16, 0.05, 0.05, '#f2b84b'),
      d.cloud('Canal morning cloud', vx, 0.11, 0.85, tint('#c4e4dc', 0.6)),
      d.poly('Canal far bank line', [[-0.05, 0.48], [0.3, 0.43], [0.7, 0.47], [1.05, 0.44], [1.05, 0.52], [-0.05, 0.52]], '#7cab57'),
      floorBand(d, 'Canal field ground band', 0.46, '#8fbc66'),
    ],
    mid: [
      ...[-0.1, 0.14, 0.38, 0.62, 0.86, 1.1].map((x, i) => d.line(`Canal field row ${i + 1}`,
        [[vx + (x - vx) * 0.18, 0.47], [x, 1.02]], '#5d8f43', 0.007)),
      d.poly('Canal side channel', [[vx, 0.47], [vx + 0.05, 0.47], [chanX + 0.13, 1.05], [chanX - 0.13, 1.05]], '#7fb5b8'),
      d.poly('Canal side channel light', [[vx + 0.015, 0.47], [vx + 0.035, 0.47], [chanX + 0.045, 1.05], [chanX - 0.045, 1.05]], '#cfe8e2'),
    ],
    front: [
      d.poly('Canal near bank ground', [[-0.05, 0.97], [0.4, 0.94], [1.05, 0.97], [1.05, 1.05], [-0.05, 1.05]], '#679c49'),
      ...d.grass('Canal bank grass', 0.99, '#4e7a3a', Math.round(s) + 3).slice(0, 6),
    ],
  };
};

const PAINTERS: Record<SceneSetting, Painter> = {
  'home-interior': homeInterior,
  street,
  market,
  office,
  'bank-hall': bankHall,
  kitchen,
  field,
  'night-street': nightStreet,
  rooftop,
  riverbank,
  classroom,
  'hospital-room': hospitalRoom,
  workshop,
  garden,
  station,
  library,
  'tech-studio': techStudio,
  'science-lab': scienceLab,
  'village-pond': villagePondSetting,
  'paddy-terrace': paddyTerrace,
  courtyard: courtyardSetting,
  'dry-well': dryWellSetting,
  'canal-bank': canalBankSetting,
};

export function drawSetting(
  d: D, setting: SceneSetting, pal: SettingPalette, seed: number,
): SettingLayers {
  return PAINTERS[setting](d, pal, seed);
}

/* --------------------------- hero → settings --------------------------- */

const HERO_SETTINGS: Record<string, SceneSetting[]> = {
  'money-coins': ['bank-hall', 'kitchen', 'home-interior', 'office', 'market', 'library', 'street'],
  bank: ['bank-hall', 'office', 'street', 'home-interior'],
  smartphone: ['tech-studio', 'street', 'home-interior', 'office'],
  computer: ['tech-studio', 'office', 'home-interior', 'library'],
  'briefcase-office': ['office', 'bank-hall', 'street', 'station'],
  'chart-growth': ['office', 'bank-hall', 'market', 'library'],
  'chart-fall': ['office', 'market', 'bank-hall', 'street'],
  'farm-crop': ['field', 'garden', 'market'],
  'paddy-field': ['paddy-terrace', 'field', 'riverbank'],
  'paper-boats': ['village-pond', 'riverbank', 'garden'],
  'mother-cooking': ['courtyard', 'home-interior', 'kitchen'],
  'village-well': ['dry-well', 'field', 'garden'],
  'canal-field': ['canal-bank', 'field', 'riverbank'],
  'village-pond': ['village-pond', 'riverbank', 'field'],
  tractor: ['field', 'garden', 'street'],
  'cow-goat': ['field', 'garden', 'riverbank'],
  rocket: ['night-street', 'rooftop', 'field'],
  satellite: ['night-street', 'rooftop', 'office'],
  telescope: ['night-street', 'rooftop', 'garden'],
  planet: ['night-street', 'rooftop', 'library'],
  night: ['night-street', 'home-interior', 'rooftop'],
  'book-education': ['library', 'classroom', 'home-interior', 'garden'],
  school: ['classroom', 'library', 'street', 'garden'],
  'hospital-heart': ['hospital-room', 'home-interior', 'garden'],
  medicine: ['hospital-room', 'kitchen', 'home-interior'],
  heartbeat: ['hospital-room', 'home-interior', 'office'],
  'food-plate': ['kitchen', 'market', 'home-interior', 'garden'],
  'family-home': ['home-interior', 'kitchen', 'garden', 'street'],
  'village-home': ['field', 'riverbank', 'garden', 'home-interior'],
  train: ['station', 'street', 'field'],
  'car-road': ['street', 'station', 'night-street', 'market'],
  'ship-boat': ['riverbank'],
  'river-bend': ['riverbank'],
  'ocean-wave': ['riverbank'],
  'water-drop': ['riverbank', 'kitchen', 'garden', 'field'],
  'worker-tools': ['workshop', 'field', 'street'],
  'lightbulb-idea': ['workshop', 'office', 'library', 'home-interior'],
  'robot-ai': ['tech-studio', 'science-lab', 'office', 'workshop'],
  microscope: ['science-lab', 'classroom', 'library', 'hospital-room'],
  'camera-media': ['street', 'market', 'rooftop', 'station'],
  crowd: ['market', 'street', 'station', 'office'],
  city: ['street', 'rooftop', 'office', 'night-street'],
  'city-towers': ['rooftop', 'street', 'office'],
  'sun-heat': ['field', 'rooftop', 'garden', 'street'],
  sunrise: ['field', 'riverbank', 'rooftop', 'garden'],
  'storm-rain': ['field', 'riverbank', 'garden', 'street'],
  'fire-flame': ['kitchen', 'workshop', 'night-street', 'home-interior'],
  bird: ['garden', 'field', 'rooftop', 'riverbank'],
  elephant: ['field', 'garden', 'riverbank'],
  'guardian-nature': ['garden', 'field', 'riverbank'],
  'clock-time': ['office', 'station', 'classroom', 'home-interior'],
  'key-lock': ['home-interior', 'bank-hall', 'office', 'street'],
  handshake: ['office', 'market', 'street', 'bank-hall'],
  'speech-bubbles': ['office', 'classroom', 'home-interior', 'street'],
  'brain-mind': ['library', 'classroom', 'office', 'home-interior'],
  'map-globe': ['library', 'classroom', 'office', 'station'],
  airplane: ['rooftop', 'station', 'field', 'night-street'],
};

const DEFAULT_SETTINGS: SceneSetting[] = [
  'home-interior', 'street', 'market', 'garden', 'office', 'field',
  'library', 'rooftop', 'kitchen', 'station', 'riverbank', 'night-street',
];

/** Plausible, varied settings for a hero family; varied default otherwise. */
export function settingsForHero(hero: string | null): SceneSetting[] {
  if (!hero) return [...DEFAULT_SETTINGS];
  return [...(HERO_SETTINGS[hero] ?? DEFAULT_SETTINGS)];
}
