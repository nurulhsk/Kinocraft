import { blob, eye, grad, ground, limb, mix, spark, tube } from './vectorBuilderKit';
import type { Builder, DrawingLike, Parts } from './vectorBuilderKit';

/** Phase 5 animal families for the Vector Forge offline planner. Each builder
 * emits a rich, layered, scene-like illustration (body mass with facet and
 * shade overlays, jointed legs, detailed heads, markings and a hint of
 * habitat) as named, addressable paths. The planner deep-grades the paint
 * afterwards, so these builders concentrate on form, detail and naming.
 * Deterministic procedural geometry only: no AI, no network, no text. */

const op = (opacity: number) => ({ appearance: { opacity } });

/** Three tapered grass blades fanning from one root point. */
function tuft(d: DrawingLike, id: string, part: string, label: string, x: number, y: number, s: number, color: string) {
  [-1, 0, 1].forEach((k, i) => d.poly(`${id}-${i}`, `${part} / ${label} blade ${i + 1}`,
    [[x + k * 14 * s - 7 * s, y], [x + k * 30 * s, y - (64 - Math.abs(k) * 16) * s], [x + k * 14 * s + 7 * s, y]],
    color, { gradient: grad(mix(color, '#ffffff', .3), mix(color, '#102433', .25)) }));
}

/** Simple five-path flower: four petals around a seeded centre. */
function flower(d: DrawingLike, id: string, part: string, label: string, x: number, y: number, r: number, petal: string, centre: string) {
  [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], i) =>
    d.oval(`${id}-petal-${i}`, `${part} / ${label} petal ${i + 1}`, x + dx * r - r * .62, y + dy * r - r * .62, r * 1.24, r * 1.24, petal,
      { gradient: grad(mix(petal, '#ffffff', .45), petal, 120) }));
  d.oval(`${id}-centre`, `${part} / ${label} centre`, x - r * .42, y - r * .42, r * .84, r * .84, centre,
    { gradient: grad(mix(centre, '#ffffff', .4), mix(centre, '#102433', .25), 120) });
}

function elephant(d: DrawingLike): Parts {
  // Flat Illustrator construction: solid colour shapes only. No gradients,
  // no shade/highlight overlays, no shadow — form is carried by silhouette,
  // deliberate two-tone flat panels and patterned detail (ear, blanket).
  // Palette is graded as one set: slate hide, deep slate far side, dusty
  // rose inner ear, ivory tusk/toenails, accent blanket pulled toward deep
  // teal so any accent stays harmonised, gold pattern work.
  const a = d.brief.accent;
  const hide = '#7e8ca3', far = '#5d6a80', deep = '#46536a', panel = '#6d7c94';
  const rose = '#c98d84', roseDeep = '#a96f66', ivory = '#f3ead8', gold = '#e0b45c';
  const blanket = mix(a.base, '#17403c', .38), blanketDark = mix(a.dark, '#0f2e2c', .4);
  const grass = '#6f8f52', grassDark = '#52703e', earth = '#c2a06b';
  // Meadow: layered flat ground bands + dry-earth patch under the feet.
  d.path('ground', 'Meadow / ground', [
    { x: 40, y: 900, out: [40, 826] }, { x: 320, y: 806, in: [180, 818], out: [560, 800] },
    { x: 820, y: 818, in: [680, 806], out: [940, 826] }, { x: 960, y: 900, in: [960, 856] },
    { x: 640, y: 922, in: [820, 920], out: [420, 926] }, { x: 180, y: 918, in: [300, 924], out: [80, 916] }], grass);
  d.path('earth-patch', 'Meadow / dry earth patch', [
    { x: 150, y: 884, out: [260, 856] }, { x: 520, y: 850, in: [400, 852], out: [700, 852] },
    { x: 860, y: 880, in: [800, 862], out: [880, 900] }, { x: 540, y: 912, in: [720, 910], out: [320, 914] },
    { x: 180, y: 904, in: [240, 910], out: [150, 898] }], earth);
  // Hero scale: the elephant fills its frame (shape first, not a small icon
  // lost in the scene). All elephant parts draw through this transform.
  const S = 1.14, OX = -78, OY = -168;
  const px = (x: number) => x * S + OX, py = (y: number) => y * S + OY;
  const e: DrawingLike = {
    brief: d.brief,
    box: (id, name, x, y, w, h, r, fill, style) => d.box(id, name, px(x), py(y), w * S, h * S, r * S, fill, style),
    oval: (id, name, x, y, w, h, fill, style) => d.oval(id, name, px(x), py(y), w * S, h * S, fill, style),
    path: (id, name, nodes, fill, style) => d.path(id, name, nodes.map(n => ({
      x: px(n.x), y: py(n.y),
      ...(n.in ? { in: [px(n.in[0]), py(n.in[1])] as [number, number] } : {}),
      ...(n.out ? { out: [px(n.out[0]), py(n.out[1])] as [number, number] } : {}),
    })), fill, style),
    poly: (id, name, pts, fill, style) => d.poly(id, name, pts.map(([x, y]) => [px(x), py(y)] as [number, number]), fill, style),
    stroke: (id, name, nodes, color, width) => d.stroke(id, name, nodes.map(n => ({
      x: px(n.x), y: py(n.y),
      ...(n.in ? { in: [px(n.in[0]), py(n.in[1])] as [number, number] } : {}),
      ...(n.out ? { out: [px(n.out[0]), py(n.out[1])] as [number, number] } : {}),
    })), color, width * S),
    shadow: () => {},
  };
  // Far-side legs (one flat darker tone = designed depth, not shading).
  limb(e, 'leg-far-back', 'Leg / far back', 356, 566, 350, 838, 96, 84, far);
  limb(e, 'leg-far-front', 'Leg / far front', 650, 566, 658, 838, 96, 84, far);
  e.box('foot-far-back', 'Leg / far back foot', 306, 824, 104, 40, 16, deep);
  e.box('foot-far-front', 'Leg / far front foot', 610, 824, 104, 40, 16, deep);
  // Tail: slim curve with a flat tuft.
  tube(e, 'tail', 'Tail / tail', [[212, 452], [176, 580], [172, 700]], 22, deep);
  e.poly('tail-tuft', 'Tail / tuft', [[172, 694], [190, 738], [174, 782], [156, 740], [154, 708]], '#333d4f');
  // Body: one clean silhouette — arched back, deep chest, tucked belly.
  e.path('body', 'Body / flank', [
    { x: 208, y: 512, out: [200, 392] }, { x: 330, y: 300, in: [252, 330], out: [470, 272] },
    { x: 646, y: 318, in: [556, 282], out: [724, 356] }, { x: 748, y: 500, in: [740, 428], out: [738, 580] },
    { x: 640, y: 650, in: [700, 630], out: [540, 668] }, { x: 392, y: 656, in: [480, 664], out: [300, 652] },
    { x: 232, y: 600, in: [252, 640], out: [212, 560] }], hide);
  // Flat design panels: hip and shoulder in one deeper tone.
  e.path('hip-panel', 'Body / hip panel', [
    { x: 226, y: 520, out: [224, 420] }, { x: 300, y: 348, in: [258, 380], out: [348, 330] },
    { x: 392, y: 420, in: [368, 372], out: [400, 520] }, { x: 372, y: 636, in: [388, 580], out: [300, 648] },
    { x: 244, y: 596, in: [272, 628], out: [230, 560] }], panel);
  e.path('shoulder-panel', 'Body / shoulder panel', [
    { x: 596, y: 356, out: [664, 330] }, { x: 724, y: 428, in: [692, 372], out: [740, 500] },
    { x: 716, y: 612, in: [732, 562], out: [664, 640] }, { x: 612, y: 560, in: [640, 600], out: [590, 460] }], panel);
  // Flank wrinkle lines as flat strokes.
  [[300, 486, 452, 464], [596, 470, 690, 452]].forEach(([x1, y1, x2, y2], i) =>
    e.stroke(`wrinkle-${i}`, `Body / flank wrinkle ${i + 1}`,
      [{ x: x1, y: y1, out: [(x1 + x2) / 2, y1 + 30] }, { x: x2, y: y2 }], deep, 7));
  // Blanket: patterned textile — border bands, diamond row, fringe.
  e.path('blanket', 'Blanket / saddle blanket', [
    { x: 368, y: 316, out: [452, 288] }, { x: 574, y: 310, in: [512, 292], out: [592, 372] },
    { x: 586, y: 516, in: [590, 462], out: [492, 540] }, { x: 386, y: 524, in: [446, 542], out: [366, 424] }], blanket);
  e.path('blanket-band', 'Blanket / border band', [
    { x: 380, y: 478, out: [462, 500] }, { x: 584, y: 470, in: [528, 488], out: [586, 500] },
    { x: 586, y: 516, in: [588, 508], out: [492, 540] }, { x: 386, y: 524, in: [446, 542], out: [382, 502] }], blanketDark);
  [428, 486, 544].forEach((x, i) =>
    e.poly(`blanket-diamond-${i}`, `Blanket / diamond ${i + 1}`,
      [[x, 356], [x + 30, 398], [x, 440], [x - 30, 398]], gold));
    e.poly('blanket-fringe', 'Blanket / fringe',
    [[392, 528], [412, 528], [402, 566], [432, 532], [452, 532], [442, 570], [472, 536], [492, 536],
     [482, 572], [512, 536], [532, 534], [522, 570], [552, 530], [572, 526], [562, 562], [580, 520],
     [500, 544], [420, 540]], gold);
  e.stroke('blanket-trim', 'Blanket / trim',
    [{ x: 376, y: 340, out: [462, 314] }, { x: 578, y: 334 }], gold, 8);
  // Near legs: columnar, flat wrinkle bands, feet with toenails.
  limb(e, 'leg-near-back', 'Leg / near back', 292, 580, 286, 846, 122, 104, hide);
  limb(e, 'leg-near-front', 'Leg / near front', 606, 580, 612, 846, 122, 104, hide);
  [[240, 700, 340, 692], [558, 700, 660, 692]].forEach(([x1, y1, x2, y2], i) =>
    e.stroke(`leg-band-${i}`, `Leg / wrinkle band ${i + 1}`,
      [{ x: x1, y: y1, out: [(x1 + x2) / 2, y1 + 16] }, { x: x2, y: y2 }], deep, 7));
  e.box('foot-back', 'Leg / back foot', 230, 832, 122, 44, 18, panel);
  e.box('foot-front', 'Leg / front foot', 552, 832, 122, 44, 18, panel);
  [[266, 852], [312, 852], [588, 852], [634, 852]].forEach(([x, y], i) =>
    e.oval(`toenail-${i}`, `Leg / toenail ${i + 1}`, x, y, 28, 20, ivory));
  // Head: domed skull, flat cheek panel, tusk behind trunk.
  e.path('head', 'Head / skull', [
    { x: 668, y: 470, out: [660, 356] }, { x: 752, y: 292, in: [700, 308], out: [820, 300] },
    { x: 882, y: 420, in: [868, 352], out: [878, 500] }, { x: 806, y: 592, in: [848, 562], out: [742, 600] },
    { x: 682, y: 552, in: [692, 584], out: [670, 514] }], hide);
  e.path('cheek-panel', 'Head / cheek panel', [
    { x: 706, y: 500, out: [752, 468] }, { x: 812, y: 492, in: [782, 478], out: [838, 530] },
    { x: 796, y: 588, in: [826, 566], out: [748, 596] }, { x: 712, y: 562, in: [736, 584], out: [700, 532] }], panel);
  e.path('tusk', 'Head / tusk', [
    { x: 796, y: 548, out: [852, 572] }, { x: 900, y: 648, in: [872, 606], out: [908, 664] },
    { x: 876, y: 668, in: [884, 656], out: [824, 606] }, { x: 786, y: 580, in: [800, 592], out: [788, 564] }], ivory);
  // Ear: large scalloped fan with flat pattern — the signature detail.
  e.path('ear', 'Head / ear', [
    { x: 734, y: 326, out: [640, 300] }, { x: 562, y: 378, in: [606, 322], out: [532, 432] },
    { x: 548, y: 512, in: [534, 474], out: [566, 580] }, { x: 648, y: 640, in: [600, 618], out: [688, 632] },
    { x: 730, y: 548, in: [714, 600], out: [746, 486] }, { x: 748, y: 414, in: [750, 462], out: [746, 362] }], deep);
  e.path('inner-ear', 'Head / inner ear', [
    { x: 706, y: 366, out: [644, 348] }, { x: 600, y: 410, in: [628, 372], out: [580, 456] },
    { x: 596, y: 524, in: [584, 492], out: [610, 560] }, { x: 664, y: 578, in: [634, 570], out: [696, 580] },
    { x: 712, y: 500, in: [708, 544], out: [716, 430] }], rose);
  [[640, 448], [656, 522]].forEach(([x, y], i) =>
    e.stroke(`ear-arc-${i}`, `Head / ear pattern arc ${i + 1}`,
      [{ x: x - 34, y: y - 26, out: [x + 6, y - 40] }, { x: x + 30, y: y + 22 }], roseDeep, 7));
  [[682, 428], [664, 500]].forEach(([x, y], i) =>
    e.oval(`ear-dot-${i}`, `Head / ear pattern dot ${i + 1}`, x - 8, y - 8, 16, 16, gold));
  // Eye: almond with lid line and lashes; brow ridge above.
  e.oval('eye', 'Head / eye', 764, 428, 34, 26, '#26303f');
  e.oval('eye-light', 'Head / eye light', 776, 434, 10, 10, '#ffffff');
  e.stroke('eyelid', 'Head / eyelid', [{ x: 758, y: 436, out: [782, 418] }, { x: 806, y: 434 }], deep, 7);
  e.stroke('brow', 'Head / brow ridge', [{ x: 744, y: 404, out: [782, 388] }, { x: 818, y: 402 }], deep, 8);
  e.stroke('mouth', 'Head / mouth line', [{ x: 788, y: 572, out: [820, 586] }, { x: 848, y: 578 }], deep, 7);
  // Trunk: strong tapering curve, flat ring bands, curled tip.
  tube(e, 'trunk', 'Head / trunk', [[852, 452], [878, 540], [888, 630], [874, 712], [838, 766], [788, 786], [752, 772]], 82, hide);
  [[866, 576, 906, 564], [872, 668, 908, 654], [838, 748, 868, 726]].forEach(([x1, y1, x2, y2], i) =>
    e.stroke(`trunk-ring-${i}`, `Head / trunk ring ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], deep, 8));
  e.oval('trunk-tip', 'Head / trunk tip', 736, 748, 56, 48, panel);
  e.oval('trunk-nostril', 'Head / trunk nostril', 752, 764, 20, 14, deep);
  // Foreground detail: solid grass blades, flat flowers, stones.
  [[150, 896, 1], [880, 892, 1.05]].forEach(([x, y, s], t) =>
    [-1, 0, 1].forEach((k, i) => d.poly(`grass-${t}-${i}`, `Meadow / grass blade ${t * 3 + i + 1}`,
      [[x + k * 16 * s - 8 * s, y], [x + k * 34 * s, y - (76 - Math.abs(k) * 20) * s], [x + k * 16 * s + 8 * s, y]],
      i === 1 ? grassDark : grass)));
  [[756, 872]].forEach(([x, y], f) => {
    [0, 72, 144, 216, 288].forEach((deg, i) => {
      const r = deg * Math.PI / 180;
      d.oval(`flower-${f}-petal-${i}`, `Meadow / flower ${f + 1} petal ${i + 1}`,
        x + Math.cos(r) * 17 - 13, y + Math.sin(r) * 17 - 13, 26, 26, f ? '#d98a6a' : '#e5b7c8');
    });
    d.oval(`flower-${f}-centre`, `Meadow / flower ${f + 1} centre`, x - 10, y - 10, 20, 20, gold);
  });
  d.oval('stone-1', 'Meadow / stone 1', 96, 862, 64, 30, '#9aa3ad');
  d.oval('stone-2', 'Meadow / stone 2', 846, 856, 52, 26, '#8b95a1');
  return [
    { name: 'Body', minPaths: 5, minSpan: 420 }, { name: 'Head', minPaths: 14, minSpan: 260 },
    { name: 'Leg', minPaths: 12, minSpan: 300 }, { name: 'Tail', minPaths: 2, minSpan: 300 },
    { name: 'Blanket', minPaths: 7, minSpan: 180 }, { name: 'Meadow', minPaths: 12, minSpan: 700 },
  ];
}
function giraffe(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#e0aa5e', dark = '#b97e3c', spot = '#9c5a2e', cream = '#f4dfae';
  d.shadow(250, 840, 520, 38);
  ground(d, 'Savanna / ground', '#c9a869', 816);
  tube(d, 'tree-trunk', 'Savanna / acacia trunk', [[196, 820], [206, 660], [222, 540]], 34, '#7c5233', { gradient: grad('#a06c42', '#54351f', 0) });
  blob(d, 'tree-canopy-left', 'Savanna / acacia canopy left', 196, 452, 118, '#6d8a4e', { gradient: grad('#93b184', '#4c6838', 115) });
  blob(d, 'tree-canopy-right', 'Savanna / acacia canopy right', 300, 486, 88, '#7d9a58', { gradient: grad('#a8bd93', '#587440', 70) });
  tube(d, 'tail', 'Tail / tail', [[306, 452], [272, 580], [278, 700]], 20, dark, { gradient: grad(hide, dark, 0) });
  blob(d, 'tail-tuft', 'Tail / tuft', 280, 724, 26, '#5d3c20', { gradient: grad('#8a5f40', '#3f2716') });
  limb(d, 'leg-far-back', 'Leg / far back', 408, 540, 402, 820, 62, 42, dark, { gradient: grad(hide, dark, 0) });
  limb(d, 'leg-far-front', 'Leg / far front', 612, 540, 620, 820, 62, 42, dark, { gradient: grad(hide, dark, 0) });
  d.path('body', 'Body / flank', [
    { x: 306, y: 478, out: [300, 412] }, { x: 430, y: 392, in: [356, 398], out: [540, 392] },
    { x: 648, y: 452, in: [612, 404], out: [668, 512] }, { x: 612, y: 580, in: [640, 552], out: [520, 606] },
    { x: 392, y: 596, in: [480, 608], out: [330, 588] }, { x: 310, y: 540, in: [304, 572] }], hide,
    { gradient: grad(cream, dark, 105) });
  d.oval('belly-shade', 'Body / belly shade', 340, 528, 300, 76, dark, op(.3));
  [[368, 452, 44], [452, 428, 52], [540, 452, 46], [408, 512, 40], [500, 516, 48]].forEach(([x, y, r], i) =>
    blob(d, `body-spot-${i}`, `Body / spot ${i + 1}`, x, y, r, spot, { gradient: grad(mix(spot, '#ffffff', .25), spot, 120), ...op(.92) }));
  tube(d, 'neck', 'Neck / neck', [[596, 492], [664, 356], [728, 238]], 104, hide, { gradient: grad(cream, dark, 55) });
  d.poly('mane', 'Neck / mane', [[548, 452], [584, 420], [570, 392], [612, 356], [600, 326], [642, 288], [634, 256], [676, 214], [700, 238], [652, 300], [616, 380], [586, 462]], '#7a4a26',
    { gradient: grad('#a06c42', '#54351f', 40) });
  [[626, 420, 34], [664, 340, 32], [700, 272, 28], [600, 486, 30]].forEach(([x, y, r], i) =>
    blob(d, `neck-spot-${i}`, `Neck / spot ${i + 1}`, x, y, r, spot, { gradient: grad(mix(spot, '#ffffff', .25), spot, 120), ...op(.92) }));
  d.path('head', 'Head / skull', [
    { x: 712, y: 238, out: [706, 176] }, { x: 788, y: 142, in: [738, 148], out: [838, 152] },
    { x: 876, y: 216, in: [862, 184], out: [866, 258] }, { x: 800, y: 292, in: [840, 282], out: [752, 292] },
    { x: 720, y: 276, in: [716, 292] }], hide, { gradient: grad(cream, dark, 115) });
  d.oval('muzzle', 'Head / muzzle', 796, 208, 86, 66, cream, { gradient: grad('#fff3d6', '#dfc084', 110) });
  d.oval('nostril', 'Head / nostril', 850, 232, 18, 13, '#7a4a26');
  limb(d, 'ossicone-back', 'Head / back ossicone', 744, 156, 730, 104, 20, 15, dark, { gradient: grad(hide, dark, 0) });
  limb(d, 'ossicone-front', 'Head / front ossicone', 786, 148, 784, 94, 20, 15, dark, { gradient: grad(hide, dark, 0) });
  d.oval('ossicone-knob-back', 'Head / back ossicone knob', 712, 80, 36, 32, spot, { gradient: grad(mix(spot, '#ffffff', .3), spot) });
  d.oval('ossicone-knob-front', 'Head / front ossicone knob', 766, 70, 36, 32, spot, { gradient: grad(mix(spot, '#ffffff', .3), spot) });
  d.poly('ear', 'Head / ear', [[716, 190], [656, 168], [644, 208], [700, 236]], hide, { gradient: grad(cream, dark, 60) });
  d.poly('inner-ear', 'Head / inner ear', [[706, 196], [668, 184], [662, 206], [694, 222]], '#e8b48a', op(.9));
  eye(d, 'eye', 'Head / eye', 776, 198, 14);
  limb(d, 'leg-near-back', 'Leg / near back', 348, 552, 340, 820, 70, 46, hide, { gradient: grad(cream, dark, 0) });
  limb(d, 'leg-near-front', 'Leg / near front', 566, 552, 562, 820, 70, 46, hide, { gradient: grad(cream, dark, 0) });
  [[382, 812], [600, 812], [316, 812], [538, 812]].forEach(([x, y], i) =>
    d.box(`hoof-${i}`, `Leg / hoof ${i + 1}`, x, y, 50, 30, 10, '#5d3c20', { gradient: grad('#8a5f40', '#3f2716') }));
  tuft(d, 'grass', 'Savanna', 'dry grass', 736, 858, 1, '#a98a4e');
  flower(d, 'flower', 'Savanna', 'savanna flower', 452, 838, 17, a.light, '#e8bd62');
  return [
    { name: 'Body', minPaths: 7, minSpan: 237 }, { name: 'Neck', minPaths: 6, minSpan: 187 },
    { name: 'Head', minPaths: 11, minSpan: 144 }, { name: 'Leg', minPaths: 8, minSpan: 201 },
    { name: 'Tail', minPaths: 2, minSpan: 172 }, { name: 'Savanna', minPaths: 11, minSpan: 504 },
  ];
}

function tiger(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#e08a3c', dark = '#b45f22', stripe = '#33302c', cream = '#fdf3e0';
  d.shadow(210, 840, 580, 38);
  ground(d, 'Meadow / ground', '#7d9a58', 816);
  tube(d, 'tail', 'Tail / tail', [[262, 448], [182, 420], [146, 330], [176, 252]], 42, hide, { gradient: grad(mix(hide, '#ffffff', .3), dark, 30) });
  [[196, 402, 168, 376], [158, 322, 132, 306]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`tail-stripe-${i}`, `Tail / stripe ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], stripe, 13));
  d.oval('tail-tip', 'Tail / tip', 152, 224, 50, 46, cream, { gradient: grad('#ffffff', '#e3d3ae') });
  limb(d, 'leg-far-back', 'Leg / far back', 356, 556, 330, 812, 74, 54, dark, { gradient: grad(hide, dark, 0) });
  limb(d, 'leg-far-front', 'Leg / far front', 596, 556, 626, 812, 74, 54, dark, { gradient: grad(hide, dark, 0) });
  d.path('body', 'Body / flank', [
    { x: 256, y: 486, out: [248, 416] }, { x: 396, y: 384, in: [312, 392], out: [540, 380] },
    { x: 664, y: 448, in: [628, 396], out: [692, 512] }, { x: 640, y: 592, in: [668, 560], out: [540, 624] },
    { x: 384, y: 612, in: [478, 626], out: [304, 600] }, { x: 262, y: 552, in: [254, 588] }], hide,
    { gradient: grad(mix(hide, '#ffffff', .38), dark, 105) });
  d.path('belly', 'Body / white belly', [
    { x: 320, y: 566, out: [420, 606] }, { x: 560, y: 588, in: [490, 610], out: [616, 580] },
    { x: 600, y: 540, in: [612, 562], out: [470, 566] }, { x: 344, y: 540, in: [410, 562], out: [322, 550] }], cream,
    { gradient: grad('#ffffff', '#ecd9b8') });
  blob(d, 'chest-ruff', 'Body / chest ruff', 652, 520, 74, cream, { gradient: grad('#ffffff', '#e3d3ae', 110) });
  [[330, 408, 300, 512], [404, 392, 384, 520], [478, 388, 466, 516], [550, 396, 546, 512], [612, 420, 620, 516], [292, 440, 272, 528], [446, 392, 438, 470]].forEach(([x1, y1, x2, y2], i) =>
    d.poly(`stripe-${i}`, `Body / stripe ${i + 1}`, [[x1 - 13, y1], [x1 + 13, y1], [x2, y2]], stripe, op(.92)));
  limb(d, 'leg-near-back-upper', 'Leg / near back thigh', 330, 540, 300, 688, 104, 66, hide, { gradient: grad(mix(hide, '#ffffff', .3), dark, 0) });
  limb(d, 'leg-near-back-lower', 'Leg / near back shin', 300, 688, 316, 812, 58, 48, hide, { gradient: grad(mix(hide, '#ffffff', .25), dark, 0) });
  d.box('paw-back', 'Leg / back paw', 282, 800, 88, 38, 16, cream, { gradient: grad('#ffffff', '#e3d3ae') });
  limb(d, 'leg-near-front-upper', 'Leg / near front upper', 580, 552, 566, 692, 84, 60, hide, { gradient: grad(mix(hide, '#ffffff', .3), dark, 0) });
  limb(d, 'leg-near-front-lower', 'Leg / near front forearm', 566, 692, 596, 812, 56, 48, hide, { gradient: grad(mix(hide, '#ffffff', .25), dark, 0) });
  d.box('paw-front', 'Leg / front paw', 562, 800, 92, 38, 16, cream, { gradient: grad('#ffffff', '#e3d3ae') });
  d.stroke('toe-lines', 'Leg / toe lines', [{ x: 606, y: 806 }, { x: 606, y: 830 }], dark, 6);
  d.path('head', 'Head / skull', [
    { x: 644, y: 442, out: [640, 356] }, { x: 738, y: 322, in: [680, 326], out: [812, 340] },
    { x: 842, y: 438, in: [838, 384], out: [830, 512] }, { x: 746, y: 556, in: [798, 542], out: [680, 548] },
    { x: 652, y: 508, in: [644, 534] }], hide, { gradient: grad(mix(hide, '#ffffff', .38), dark, 115) });
  blob(d, 'cheek-ruff', 'Head / cheek ruff', 676, 500, 62, cream, { gradient: grad('#ffffff', '#e3d3ae', 110) });
  d.oval('muzzle', 'Head / muzzle', 736, 462, 108, 76, cream, { gradient: grad('#ffffff', '#ecd9b8', 110) });
  d.poly('nose', 'Head / nose', [[806, 466], [840, 466], [824, 492]], '#c96a6a', { gradient: grad('#e59a94', '#a34a4a') });
  d.stroke('mouth', 'Head / mouth', [{ x: 824, y: 492 }, { x: 822, y: 512 }, { x: 796, y: 524 }], '#7a4632', 7);
  d.oval('ear', 'Head / ear', 668, 318, 62, 58, dark, { gradient: grad(hide, dark) });
  d.oval('inner-ear', 'Head / inner ear', 684, 334, 32, 30, cream, op(.95));
  eye(d, 'eye', 'Head / eye', 752, 424, 15, '#4a3418');
  d.stroke('brow-stripe', 'Head / brow stripe', [{ x: 722, y: 392 }, { x: 754, y: 384 }, { x: 784, y: 394 }], stripe, 9);
  [[724, 344, 720, 382], [762, 340, 764, 378]].forEach(([x1, y1, x2, y2], i) =>
    d.poly(`forehead-stripe-${i}`, `Head / forehead stripe ${i + 1}`, [[x1 - 9, y1], [x1 + 9, y1], [x2, y2]], stripe, op(.92)));
  tuft(d, 'grass-left', 'Meadow', 'left grass', 176, 858, 1.05, '#587440');
  tuft(d, 'grass-right', 'Meadow', 'right grass', 820, 862, .95, '#6b8f4c');
  spark(d, 'pollen', 'Meadow / pollen spark', 726, 268, 20, a.light);
  return [
    { name: 'Body', minPaths: 10, minSpan: 288 }, { name: 'Head', minPaths: 12, minSpan: 144 },
    { name: 'Leg', minPaths: 9, minSpan: 187 }, { name: 'Tail', minPaths: 4, minSpan: 144 },
    { name: 'Meadow', minPaths: 8, minSpan: 504 },
  ];
}

function whale(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#4a7fa5', dark = '#2c5578', light = '#8fc3dd', belly = '#dceef5';
  d.shadow(220, 700, 560, 44);
  d.path('sea-back', 'Sea / back swell', [
    { x: 90, y: 880 }, { x: 90, y: 660, out: [280, 612] }, { x: 520, y: 648, in: [400, 678], out: [700, 620] },
    { x: 910, y: 652, in: [830, 632] }, { x: 910, y: 880 }], '#2e6b8f', { gradient: grad('#4a93b8', '#1d4a68', 95) });
  d.path('fluke-left', 'Tail / left fluke', [
    { x: 788, y: 420, out: [820, 344] }, { x: 884, y: 292, in: [852, 316], out: [900, 330] },
    { x: 852, y: 428, in: [872, 386], out: [824, 448] }, { x: 788, y: 452, in: [806, 446] }], hide,
    { gradient: grad(light, dark, 60) });
  d.path('fluke-right', 'Tail / right fluke', [
    { x: 788, y: 452, out: [836, 470] }, { x: 884, y: 540, in: [852, 512], out: [896, 500] },
    { x: 828, y: 486, in: [862, 492], out: [806, 478] }, { x: 784, y: 478, in: [798, 470] }], dark,
    { gradient: grad(hide, dark, 120) });
  d.oval('fluke-shade', 'Tail / fluke shade', 796, 420, 72, 44, dark, op(.35));
  d.path('body', 'Body / flank', [
    { x: 168, y: 470, out: [172, 386] }, { x: 330, y: 318, in: [238, 330], out: [520, 306] },
    { x: 730, y: 382, in: [640, 322], out: [790, 410] }, { x: 796, y: 468, in: [800, 444], out: [720, 540] },
    { x: 520, y: 606, in: [640, 586], out: [380, 620] }, { x: 238, y: 566, in: [310, 606], out: [182, 532] }], hide,
    { gradient: grad(light, dark, 100) });
  d.path('belly', 'Body / pale belly', [
    { x: 210, y: 540, out: [320, 606] }, { x: 540, y: 592, in: [430, 616], out: [640, 576] },
    { x: 620, y: 530, in: [632, 560], out: [440, 566] }, { x: 252, y: 506, in: [340, 550], out: [218, 524] }], belly,
    { gradient: grad('#ffffff', '#b9d9e8') });
  [0, 1, 2, 3, 4].forEach(i => {
    const x = 268 + i * 62;
    d.stroke(`pleat-${i}`, `Body / throat pleat ${i + 1}`, [{ x, y: 522 + i * 4, out: [x + 26, 566] }, { x: x + 44, y: 588 - i * 2 }], mix(belly, dark, .45), 7);
  });
  d.oval('back-highlight', 'Body / back highlight', 320, 330, 320, 56, '#ffffff', op(.32));
  [[420, 420], [520, 396], [612, 428], [470, 470]].forEach(([x, y], i) =>
    d.oval(`speckle-${i}`, `Body / speckle ${i + 1}`, x, y, 30, 18, light, op(.55)));
  eye(d, 'eye', 'Body / eye', 268, 470, 16, '#17303f');
  d.stroke('mouth', 'Body / mouth line', [{ x: 178, y: 512 }, { x: 268, y: 536 }, { x: 360, y: 540 }], dark, 8);
  d.oval('blowhole', 'Body / blowhole', 330, 322, 44, 16, dark, op(.8));
  d.stroke('spout-arc', 'Spout / spray arc', [{ x: 352, y: 316 }, { x: 352, y: 226 }, { x: 420, y: 168 }], light, 10);
  [[352, 196, 17], [310, 238, 13], [398, 226, 14], [352, 140, 12], [452, 190, 11], [282, 300, 10]].forEach(([x, y, r], i) =>
    d.oval(`droplet-${i}`, `Spout / droplet ${i + 1}`, x - r, y - r, r * 2, r * 2, a.light, { gradient: grad('#ffffff', a.base, 120), ...op(.9) }));
  d.path('pectoral-fin', 'Fin / pectoral fin', [
    { x: 452, y: 560, out: [500, 630] }, { x: 580, y: 700, in: [540, 672], out: [596, 684] },
    { x: 486, y: 612, in: [540, 636], out: [452, 596] }], dark, { gradient: grad(hide, dark, 70) });
  d.stroke('fin-ray', 'Fin / fin ray', [{ x: 472, y: 586 }, { x: 556, y: 672 }], light, 7);
  d.poly('dorsal-fin', 'Fin / dorsal fin', [[640, 356], [700, 300], [712, 376]], dark, { gradient: grad(hide, dark, 60) });
  d.path('sea-front', 'Sea / front wave', [
    { x: 90, y: 880 }, { x: 90, y: 736, out: [300, 692] }, { x: 560, y: 724, in: [430, 752], out: [720, 700] },
    { x: 910, y: 728, in: [840, 712] }, { x: 910, y: 880 }], '#3a84ad', { gradient: grad('#63a9c9', '#26597d', 95), ...op(.96) });
  [[220, 724], [420, 712], [640, 720], [820, 714]].forEach(([x, y], i) =>
    d.oval(`foam-${i}`, `Sea / foam crest ${i + 1}`, x - 52, y - 16, 104, 32, '#ffffff', op(.75)));
  [[716, 250, 20], [762, 196, 15], [700, 168, 12], [800, 262, 11], [664, 214, 9]].forEach(([x, y, r], i) =>
    d.oval(`bubble-${i}`, `Sea / bubble ${i + 1}`, x - r, y - r, r * 2, r * 2, '#ffffff', op(.4)));
  d.poly('small-fish', 'Sea / small fish', [[716, 806], [776, 782], [786, 806], [776, 830]], a.base, { gradient: grad(a.light, a.base, 60) });
  d.poly('small-fish-tail', 'Sea / small fish tail', [[716, 806], [684, 782], [684, 830]], a.dark, { gradient: grad(a.base, a.dark, 60) });
  return [
    { name: 'Body', minPaths: 15, minSpan: 403 }, { name: 'Tail', minPaths: 3, minSpan: 115 },
    { name: 'Fin', minPaths: 3, minSpan: 129 }, { name: 'Spout', minPaths: 7, minSpan: 122 },
    { name: 'Sea', minPaths: 13, minSpan: 547 },
  ];
}

function eagle(d: DrawingLike): Parts {
  const a = d.brief.accent, feather = '#6b4a2f', dark = '#42301f', light = '#9a7350', white = '#f7f2e6';
  d.shadow(300, 852, 400, 36);
  tube(d, 'branch', 'Branch / perch branch', [[168, 796], [420, 764], [700, 772], [844, 742]], 44, '#7c5233', { gradient: grad('#a06c42', '#54351f', 0) });
  tube(d, 'twig', 'Branch / side twig', [[700, 768], [792, 690], [846, 664]], 22, '#6b4630', { gradient: grad('#96683f', '#4a2f1c', 40) });
  [[196, 742], [262, 716], [806, 640]].forEach(([x, y], i) =>
    blob(d, `leaf-${i}`, `Branch / leaf cluster ${i + 1}`, x, y, 52, '#5d7f42', { gradient: grad('#93b184', '#46684a', 115) }));
  [-2, -1, 0, 1, 2].forEach((k, i) =>
    d.poly(`tail-feather-${i}`, `Tail / feather ${i + 1}`,
      [[500 + k * 26 - 17, 640], [500 + k * 26 + 17, 640], [500 + k * 52 + 20, 792], [500 + k * 52 - 20, 792]], white,
      { gradient: grad('#ffffff', '#d9cdb2', 90) }));
  d.path('wing-left', 'Wing / left wing', [
    { x: 452, y: 430, out: [330, 330] }, { x: 168, y: 252, in: [252, 272], out: [150, 330] },
    { x: 236, y: 520, in: [196, 450], out: [330, 586] }, { x: 452, y: 600, in: [386, 592], out: [462, 512] }], feather,
    { gradient: grad(light, dark, 125) });
  d.path('wing-right', 'Wing / right wing', [
    { x: 548, y: 430, out: [670, 330] }, { x: 832, y: 252, in: [748, 272], out: [850, 330] },
    { x: 764, y: 520, in: [804, 450], out: [670, 586] }, { x: 548, y: 600, in: [614, 592], out: [538, 512] }], feather,
    { gradient: grad(light, dark, 55) });
  [0, 1, 2, 3].forEach(i => {
    const t = i / 3;
    d.poly(`primary-left-${i}`, `Wing / left primary feather ${i + 1}`,
      [[300 - t * 90, 470 + t * 60], [196 - t * 34, 566 + t * 44], [252 - t * 30, 592 + t * 40], [336 - t * 84, 512 + t * 58]], dark,
      { gradient: grad(feather, dark, 120) });
    d.poly(`primary-right-${i}`, `Wing / right primary feather ${i + 1}`,
      [[700 + t * 90, 470 + t * 60], [804 + t * 34, 566 + t * 44], [748 + t * 30, 592 + t * 40], [664 + t * 84, 512 + t * 58]], dark,
      { gradient: grad(feather, dark, 60) });
  });
  d.oval('covert-left', 'Wing / left covert shade', 268, 356, 170, 96, dark, op(.28));
  d.oval('covert-right', 'Wing / right covert shade', 562, 356, 170, 96, dark, op(.28));
  d.path('body', 'Body / chest', [
    { x: 500, y: 392, out: [430, 398] }, { x: 414, y: 520, in: [420, 456], out: [424, 620] },
    { x: 500, y: 700, in: [452, 672], out: [548, 672] }, { x: 586, y: 520, in: [576, 620], out: [580, 456] },
    { x: 500, y: 392, in: [570, 398] }], feather, { gradient: grad(light, dark, 100) });
  [0, 1, 2].forEach(i => {
    const y = 500 + i * 58;
    d.stroke(`chest-scallop-${i}`, `Body / chest feather row ${i + 1}`,
      [{ x: 448, y }, { x: 500, y: y + 30 }, { x: 552, y }], dark, 8);
  });
  d.oval('belly-shade', 'Body / belly shade', 446, 596, 108, 76, dark, op(.3));
  d.path('head', 'Head / white head', [
    { x: 500, y: 216, out: [428, 222] }, { x: 414, y: 318, in: [420, 268], out: [428, 392] },
    { x: 500, y: 440, in: [458, 420], out: [542, 420] }, { x: 586, y: 318, in: [572, 392], out: [580, 268] },
    { x: 500, y: 216, in: [572, 222] }], white, { gradient: grad('#ffffff', '#d9cdb2', 115) });
  d.oval('cheek-shade', 'Head / cheek shade', 428, 330, 64, 76, '#cbbfa4', op(.45));
  d.poly('beak-upper', 'Head / hooked beak', [[462, 336], [538, 336], [528, 404], [500, 446], [472, 404]], '#e8a83c',
    { gradient: grad('#f6c96a', '#c47f22', 100) });
  d.poly('beak-lower', 'Head / lower beak', [[476, 404], [524, 404], [500, 442]], '#b97a24', { gradient: grad('#e8a83c', '#96631a') });
  d.oval('cere', 'Head / cere', 466, 322, 68, 26, a.base, { gradient: grad(a.light, a.base) });
  eye(d, 'eye-left', 'Head / left eye', 456, 314, 14, '#3a2a12');
  eye(d, 'eye-right', 'Head / right eye', 544, 314, 14, '#3a2a12');
  d.stroke('brow-left', 'Head / left brow ridge', [{ x: 424, y: 292 }, { x: 458, y: 302 }, { x: 484, y: 296 }], '#cbbfa4', 10);
  d.stroke('brow-right', 'Head / right brow ridge', [{ x: 576, y: 292 }, { x: 542, y: 302 }, { x: 516, y: 296 }], '#cbbfa4', 10);
  blob(d, 'thigh-left', 'Leg / left feathered thigh', 452, 700, 46, feather, { gradient: grad(light, dark, 110) });
  blob(d, 'thigh-right', 'Leg / right feathered thigh', 548, 700, 46, feather, { gradient: grad(light, dark, 70) });
  [[452, -1], [452, 1], [548, -1], [548, 1]].forEach(([x, k], i) =>
    d.stroke(`talon-${i}`, `Leg / talon ${i + 1}`, [{ x, y: 736 }, { x: x + k * 34, y: 772 }, { x: x + k * 44, y: 800 }], '#e8a83c', 13));
  return [
    { name: 'Wing', minPaths: 12, minSpan: 460 }, { name: 'Body', minPaths: 5, minSpan: 201 },
    { name: 'Head', minPaths: 11, minSpan: 122 }, { name: 'Tail', minPaths: 5, minSpan: 129 },
    { name: 'Leg', minPaths: 6, minSpan: 115 }, { name: 'Branch', minPaths: 5, minSpan: 446 },
  ];
}

function fish(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#e07a4a', dark = '#b34f28', light = '#f6b183', cream = '#fdeeda';
  d.shadow(280, 712, 440, 40);
  ground(d, 'Reef / sand bed', '#d9c08a', 820);
  tube(d, 'seaweed-left', 'Reef / left seaweed', [[168, 852], [138, 700], [176, 560], [148, 430]], 30, '#4c7a4e', { gradient: grad('#7fae72', '#33543a', 0) });
  tube(d, 'seaweed-right', 'Reef / right seaweed', [[838, 852], [868, 716], [832, 592]], 26, '#587f52', { gradient: grad('#8fbc82', '#3c5c40', 0) });
  [[742, 852, 716, 756], [776, 852, 782, 736], [812, 852, 846, 770]].forEach(([x1, y1, x2, y2], i) =>
    limb(d, `coral-${i}`, `Reef / coral branch ${i + 1}`, x1, y1, x2, y2, 34, 20, '#d96a7a', { gradient: grad('#f09aa6', '#b34a5c', 0) }));
  [[716, 748], [782, 728]].forEach(([x, y], i) =>
    d.oval(`coral-tip-${i}`, `Reef / coral tip ${i + 1}`, x - 17, y - 17, 34, 34, '#f2a7b4', { gradient: grad('#ffd3da', '#d96a7a') }));
  blob(d, 'rock', 'Reef / reef rock', 262, 830, 58, '#8b98a3', { gradient: grad('#c3ced6', '#5f7180', 115) });
  d.path('tail', 'Tail / flowing tail', [
    { x: 308, y: 452, out: [220, 380] }, { x: 138, y: 318, in: [176, 348], out: [128, 420] },
    { x: 196, y: 510, in: [160, 472], out: [150, 560] }, { x: 140, y: 688, in: [150, 624], out: [226, 650] },
    { x: 308, y: 566, in: [252, 606] }], hide, { gradient: grad(light, dark, 130) });
  d.path('tail-shade', 'Tail / tail shade', [
    { x: 292, y: 486, out: [220, 440] }, { x: 176, y: 410, in: [202, 426], out: [196, 500] },
    { x: 226, y: 596, in: [202, 552], out: [256, 584] }, { x: 300, y: 540, in: [292, 560] }], dark, op(.3));
  [[286, 478, 196, 408], [282, 512, 188, 512], [286, 544, 204, 618]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`tail-ray-${i}`, `Tail / fin ray ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], cream, 7));
  d.path('dorsal-fin', 'Fin / dorsal fin', [
    { x: 380, y: 382, out: [440, 288] }, { x: 580, y: 262, in: [510, 272], out: [640, 300] },
    { x: 646, y: 384, in: [646, 344], out: [520, 402] }, { x: 420, y: 398, in: [470, 404] }], dark,
    { gradient: grad(hide, dark, 100) });
  [[452, 374, 500, 292], [540, 376, 576, 292]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`dorsal-ray-${i}`, `Fin / dorsal ray ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], cream, 7));
  d.path('body', 'Body / flank', [
    { x: 292, y: 508, out: [300, 414] }, { x: 452, y: 356, in: [364, 366], out: [600, 352] },
    { x: 728, y: 452, in: [680, 386], out: [762, 500] }, { x: 706, y: 584, in: [742, 552], out: [620, 646] },
    { x: 452, y: 648, in: [560, 656], out: [360, 630] }, { x: 300, y: 572, in: [296, 604] }], hide,
    { gradient: grad(light, dark, 105) });
  d.path('belly', 'Body / pale belly', [
    { x: 348, y: 580, out: [470, 630] }, { x: 640, y: 606, in: [560, 634], out: [692, 588] },
    { x: 656, y: 544, in: [676, 570], out: [500, 576] }, { x: 380, y: 542, in: [460, 570], out: [352, 560] }], cream,
    { gradient: grad('#ffffff', '#f2d3ac') });
  d.path('side-stripe', 'Body / accent stripe', [
    { x: 330, y: 486, out: [480, 452] }, { x: 664, y: 478, in: [580, 458], out: [692, 490] },
    { x: 660, y: 520, in: [680, 508], out: [490, 516] }, { x: 344, y: 518, in: [420, 514], out: [326, 502] }], a.base,
    { gradient: grad(a.light, a.base, 90) });
  d.stroke('gill', 'Body / gill curve', [{ x: 612, y: 408 }, { x: 576, y: 500 }, { x: 606, y: 592 }], dark, 9);
  [[404, 448], [470, 430], [536, 448], [436, 540], [506, 552], [566, 536]].forEach(([x, y], i) =>
    d.stroke(`scale-${i}`, `Body / scale arc ${i + 1}`, [{ x: x - 26, y }, { x, y: y + 26 }, { x: x + 26, y }], mix(hide, '#ffffff', .55), 7));
  [[386, 500], [560, 410], [476, 596]].forEach(([x, y], i) =>
    d.oval(`speckle-${i}`, `Body / speckle ${i + 1}`, x, y, 26, 16, cream, op(.6)));
  eye(d, 'eye', 'Body / eye', 664, 462, 17, '#33241a');
  d.oval('lips', 'Body / lips', 720, 508, 46, 34, '#c95f4a', { gradient: grad('#e59a84', '#a34a38') });
  d.oval('nostril', 'Body / nostril', 700, 482, 13, 10, dark, op(.85));
  d.path('pectoral-fin', 'Fin / pectoral fin', [
    { x: 548, y: 536, out: [500, 606] }, { x: 438, y: 682, in: [478, 652], out: [424, 660] },
    { x: 512, y: 596, in: [468, 626], out: [532, 566] }], dark, { gradient: grad(hide, dark, 70), ...op(.94) });
  d.stroke('pectoral-ray', 'Fin / pectoral ray', [{ x: 532, y: 560 }, { x: 458, y: 652 }], cream, 7);
  d.poly('anal-fin', 'Fin / anal fin', [[380, 620], [452, 700], [500, 622]], dark, { gradient: grad(hide, dark, 80) });
  [[716, 372, 19], [762, 316, 14], [706, 292, 11], [796, 380, 10], [668, 330, 8]].forEach(([x, y, r], i) =>
    d.oval(`bubble-${i}`, `Bubble / bubble ${i + 1}`, x - r, y - r, r * 2, r * 2, '#ffffff', op(.45)));
  return [
    { name: 'Body', minPaths: 16, minSpan: 316 }, { name: 'Tail', minPaths: 5, minSpan: 230 },
    { name: 'Fin', minPaths: 6, minSpan: 187 }, { name: 'Reef', minPaths: 9, minSpan: 489 },
    { name: 'Bubble', minPaths: 5, minSpan: 86 },
  ];
}

function bee(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#f2b63c', dark = '#8a5a1e', stripe = '#3a2c1c', cream = '#fdf0d0';
  d.shadow(300, 856, 420, 36);
  ground(d, 'Meadow / ground', '#8aa864', 836);
  tube(d, 'flower-stem', 'Meadow / flower stem', [[612, 856], [600, 780], [612, 726]], 20, '#587440', { gradient: grad('#7fae72', '#3c5c40', 0) });
  d.poly('flower-leaf', 'Meadow / flower leaf', [[604, 806], [516, 772], [500, 812], [580, 838]], '#6b8f4c', { gradient: grad('#93b184', '#46684a', 60) });
  [0, 1, 2, 3, 4].forEach(i => {
    const t = i / 5 * Math.PI * 2 - Math.PI / 2, x = 612 + Math.cos(t) * 62, y = 688 + Math.sin(t) * 52;
    d.oval(`big-petal-${i}`, `Meadow / big flower petal ${i + 1}`, x - 44, y - 36, 88, 72, a.light, { gradient: grad(mix(a.light, '#ffffff', .5), a.base, 120) });
  });
  d.oval('big-flower-centre', 'Meadow / big flower centre', 576, 652, 72, 64, '#c47f22', { gradient: grad('#f6c96a', '#96631a', 120) });
  tuft(d, 'grass', 'Meadow', 'grass', 212, 872, .95, '#5d7f42');
  spark(d, 'pollen-1', 'Meadow / pollen spark 1', 318, 268, 20, '#e8bd62');
  spark(d, 'pollen-2', 'Meadow / pollen spark 2', 806, 560, 16, a.light);
  d.path('abdomen', 'Body / abdomen', [
    { x: 238, y: 520, out: [246, 416] }, { x: 396, y: 378, in: [306, 388], out: [504, 384] },
    { x: 566, y: 478, in: [548, 424], out: [574, 556] }, { x: 486, y: 650, in: [548, 620], out: [396, 672] },
    { x: 300, y: 630, in: [360, 660], out: [250, 590] }], hide, { gradient: grad(mix(hide, '#ffffff', .45), dark, 110) });
  [[318, 402, 300, 640], [408, 382, 398, 662], [494, 404, 496, 634]].forEach(([x1, y1, x2, y2], i) =>
    d.path(`stripe-${i}`, `Body / stripe ${i + 1}`, [
      { x: x1 - 26, y: y1, out: [x1 - 40, (y1 + y2) / 2] }, { x: x2 - 26, y: y2, in: [x2 - 40, (y1 + y2) / 2], out: [x2 + 8, y2 + 4] },
      { x: x2 + 30, y: y2 - 6, in: [x2 + 34, (y1 + y2) / 2], out: [x1 + 34, y1 + 2] }, { x: x1 + 28, y: y1, in: [x1 + 6, y1 - 6] }], stripe, op(.94)));
  d.poly('stinger', 'Body / stinger', [[248, 492], [178, 522], [248, 552]], stripe, { gradient: grad('#5d4a33', stripe, 60) });
  blob(d, 'thorax', 'Body / fuzzy thorax', 592, 482, 96, '#d99a2e', { gradient: grad(mix(hide, '#ffffff', .4), dark, 115) });
  [[548, 428], [600, 404], [640, 448]].forEach(([x, y], i) =>
    d.stroke(`fuzz-${i}`, `Body / thorax fuzz ${i + 1}`, [{ x, y }, { x: x + 12, y: y - 30 }], dark, 8));
  d.oval('neck', 'Body / neck', 660, 448, 44, 60, dark, op(.85));
  d.path('wing-far', 'Wing / far wing', [
    { x: 566, y: 420, out: [470, 300] }, { x: 352, y: 226, in: [420, 240], out: [322, 282] },
    { x: 452, y: 404, in: [392, 366], out: [516, 430] }, { x: 566, y: 452, in: [540, 440] }], '#cfe6f2',
    { gradient: grad('#ffffff', '#a8cadd', 120), ...op(.55) });
  d.path('wing-near', 'Wing / near wing', [
    { x: 606, y: 408, out: [560, 268] }, { x: 452, y: 168, in: [512, 190], out: [412, 216] },
    { x: 540, y: 392, in: [486, 330], out: [580, 416] }, { x: 630, y: 440, in: [616, 428] }], '#e4f2f9',
    { gradient: grad('#ffffff', '#b9d9e8', 120), ...op(.68) });
  [[596, 404, 500, 238], [612, 420, 548, 300], [580, 428, 478, 330]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`wing-vein-${i}`, `Wing / vein ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], '#8fb6c9', 6));
  d.oval('wing-highlight', 'Wing / highlight', 478, 212, 92, 34, '#ffffff', op(.5));
  [[520, 566, 478, 668], [588, 578, 566, 690], [648, 556, 650, 664]].forEach(([x1, y1, x2, y2], i) =>
    limb(d, `leg-${i}`, `Leg / leg ${i + 1}`, x1, y1, x2, y2, 30, 18, stripe, { gradient: grad('#5d4a33', stripe, 0) }));
  d.oval('head', 'Head / head', 636, 338, 196, 196, '#e8a83c', { gradient: grad(mix(hide, '#ffffff', .45), dark, 115) });
  eye(d, 'eye', 'Head / eye', 752, 424, 26, '#2c211b');
  d.oval('eye-far', 'Head / far eye', 664, 398, 26, 40, '#2c211b', op(.85));
  d.stroke('smile', 'Head / smile', [{ x: 726, y: 488 }, { x: 758, y: 508 }, { x: 792, y: 490 }], '#7a4a1e', 8);
  d.oval('cheek', 'Head / cheek blush', 700, 470, 48, 30, '#e59a7d', op(.55));
  tube(d, 'antenna-left', 'Head / left antenna', [[700, 356], [664, 282], [606, 252]], 13, stripe, { gradient: grad('#5d4a33', stripe, 40) });
  tube(d, 'antenna-right', 'Head / right antenna', [[762, 348], [770, 268], [826, 226]], 13, stripe, { gradient: grad('#5d4a33', stripe, 40) });
  d.oval('antenna-tip-left', 'Head / left antenna tip', 588, 234, 34, 34, stripe, { gradient: grad('#7a6448', stripe) });
  d.oval('antenna-tip-right', 'Head / right antenna tip', 810, 208, 34, 34, stripe, { gradient: grad('#7a6448', stripe) });
  return [
    { name: 'Body', minPaths: 9, minSpan: 273 }, { name: 'Wing', minPaths: 6, minSpan: 187 },
    { name: 'Head', minPaths: 10, minSpan: 144 }, { name: 'Leg', minPaths: 3, minSpan: 100 },
    { name: 'Meadow', minPaths: 13, minSpan: 460 },
  ];
}

function snake(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#5d8a4e', dark = '#37592e', light = '#9cc184', cream = '#eef0d2';
  d.shadow(250, 850, 500, 38);
  ground(d, 'Meadow / ground', '#7d9a58', 822);
  blob(d, 'rock', 'Meadow / rock', 196, 812, 54, '#8b98a3', { gradient: grad('#c3ced6', '#5f7180', 115) });
  d.path('hood', 'Hood / hood', [
    { x: 500, y: 196, out: [392, 200] }, { x: 322, y: 356, in: [338, 262], out: [316, 470] },
    { x: 404, y: 612, in: [350, 556], out: [452, 636] }, { x: 500, y: 644, in: [470, 640], out: [530, 640] },
    { x: 596, y: 612, in: [548, 636], out: [650, 556] }, { x: 678, y: 356, in: [684, 470], out: [662, 262] },
    { x: 500, y: 196, in: [608, 200] }], hide, { gradient: grad(light, dark, 100) });
  d.path('hood-inner', 'Hood / inner hood', [
    { x: 500, y: 252, out: [420, 258] }, { x: 374, y: 380, in: [386, 308], out: [372, 486] },
    { x: 438, y: 592, in: [402, 548], out: [470, 610] }, { x: 500, y: 616, in: [484, 612], out: [516, 612] },
    { x: 562, y: 592, in: [530, 610], out: [598, 548] }, { x: 626, y: 380, in: [628, 486], out: [614, 308] },
    { x: 500, y: 252, in: [580, 258] }], mix(hide, cream, .35), { gradient: grad(mix(light, '#ffffff', .3), hide, 100), ...op(.9) });
  [[412, 372], [588, 372], [500, 300]].forEach(([x, y], i) =>
    d.oval(`hood-mark-${i}`, `Hood / spectacle mark ${i + 1}`, x - 30, y - 38, 60, 76, a.base, { gradient: grad(a.light, a.dark, 110), ...op(.85) }));
  d.stroke('hood-edge', 'Hood / hood edge', [{ x: 356, y: 300 }, { x: 336, y: 460 }, { x: 404, y: 592 }], dark, 8);
  d.oval('coil-back', 'Body / back coil', 262, 640, 476, 128, dark, { gradient: grad(hide, dark, 95) });
  d.oval('coil-mid', 'Body / middle coil', 300, 700, 400, 116, hide, { gradient: grad(light, dark, 95) });
  d.path('coil-front', 'Body / front coil', [
    { x: 330, y: 806, out: [330, 748] }, { x: 500, y: 724, in: [410, 730], out: [590, 730] },
    { x: 670, y: 806, in: [670, 748], out: [660, 852] }, { x: 500, y: 866, in: [590, 862], out: [410, 862] },
    { x: 340, y: 852, in: [336, 832] }], hide, { gradient: grad(light, dark, 100) });
  [[330, 690, 430, 668], [500, 664, 600, 680], [368, 752, 468, 734], [540, 736, 632, 756]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`coil-shade-${i}`, `Body / coil shade arc ${i + 1}`, [{ x: x1, y: y1 }, { x: (x1 + x2) / 2, y: y1 + 22 }, { x: x2, y: y2 }], dark, 8));
  [[386, 716], [500, 706], [606, 720], [446, 800]].forEach(([x, y], i) =>
    d.oval(`scale-${i}`, `Body / scale speckle ${i + 1}`, x, y, 34, 20, cream, op(.5)));
  tube(d, 'neck', 'Body / raised neck', [[500, 700], [500, 560], [500, 420]], 104, hide, { gradient: grad(light, dark, 0) });
  [0, 1, 2].forEach(i => {
    const y = 470 + i * 62;
    d.stroke(`belly-band-${i}`, `Body / belly band ${i + 1}`, [{ x: 462, y }, { x: 500, y: y + 20 }, { x: 538, y }], cream, 10);
  });
  d.path('head', 'Head / head', [
    { x: 500, y: 196, out: [448, 200] }, { x: 428, y: 268, in: [432, 230], out: [434, 330] },
    { x: 500, y: 386, in: [464, 364], out: [536, 364] }, { x: 572, y: 268, in: [566, 330], out: [568, 230] },
    { x: 500, y: 196, in: [552, 200] }], hide, { gradient: grad(light, dark, 110) });
  d.oval('jaw', 'Head / pale jaw', 452, 318, 96, 56, cream, { gradient: grad('#ffffff', '#d5d9ae'), ...op(.92) });
  eye(d, 'eye-left', 'Head / left eye', 468, 282, 13, '#22331c');
  eye(d, 'eye-right', 'Head / right eye', 532, 282, 13, '#22331c');
  d.stroke('brow', 'Head / brow ridge', [{ x: 444, y: 258 }, { x: 500, y: 246 }, { x: 556, y: 258 }], dark, 8);
  d.oval('nostril', 'Head / nostril', 492, 338, 16, 11, dark, op(.85));
  d.stroke('tongue-left', 'Head / forked tongue left', [{ x: 500, y: 378 }, { x: 500, y: 424 }, { x: 474, y: 462 }], '#c94a5c', 9);
  d.stroke('tongue-right', 'Head / forked tongue right', [{ x: 500, y: 378 }, { x: 500, y: 424 }, { x: 528, y: 462 }], '#c94a5c', 9);
  tuft(d, 'grass-left', 'Meadow', 'left grass', 236, 866, 1, '#587440');
  tuft(d, 'grass-right', 'Meadow', 'right grass', 772, 866, 1, '#6b8f4c');
  flower(d, 'flower', 'Meadow', 'meadow flower', 806, 792, 19, a.light, '#e8bd62');
  return [
    { name: 'Body', minPaths: 13, minSpan: 316 }, { name: 'Hood', minPaths: 6, minSpan: 244 },
    { name: 'Head', minPaths: 9, minSpan: 115 }, { name: 'Meadow', minPaths: 13, minSpan: 489 },
  ];
}

function cow(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#f2ede2', dark = '#c9bda6', patch = '#6b4a33', pink = '#e8a7a0';
  d.shadow(230, 842, 540, 38);
  ground(d, 'Meadow / ground', '#8aa864', 816);
  [[150, 640], [248, 632]].forEach(([x, y], i) =>
    d.box(`fence-post-${i}`, `Meadow / fence post ${i + 1}`, x, y, 26, 196, 8, '#8a6a4a', { gradient: grad('#b08a5e', '#65492c', 0) }));
  d.box('fence-rail', 'Meadow / fence rail', 118, 688, 220, 24, 10, '#9a7852', { gradient: grad('#c09a6e', '#75552f') });
  tube(d, 'tail', 'Tail / tail', [[262, 430], [228, 560], [234, 686]], 22, dark, { gradient: grad(hide, dark, 0) });
  blob(d, 'tail-tuft', 'Tail / tuft', 236, 712, 30, patch, { gradient: grad('#8a6448', '#4a3220') });
  limb(d, 'leg-far-back', 'Leg / far back', 398, 566, 392, 814, 72, 54, dark, { gradient: grad(hide, dark, 0) });
  limb(d, 'leg-far-front', 'Leg / far front', 612, 566, 620, 814, 72, 54, dark, { gradient: grad(hide, dark, 0) });
  d.path('body', 'Body / flank', [
    { x: 262, y: 472, out: [254, 398] }, { x: 404, y: 352, in: [322, 360], out: [548, 352] },
    { x: 666, y: 434, in: [630, 376], out: [688, 512] }, { x: 640, y: 592, in: [664, 558], out: [536, 622] },
    { x: 396, y: 606, in: [486, 620], out: [314, 596] }, { x: 268, y: 544, in: [260, 578] }], hide,
    { gradient: grad('#ffffff', dark, 105) });
  [[356, 440, 66], [512, 420, 58], [448, 516, 52]].forEach(([x, y, r], i) =>
    blob(d, `patch-${i}`, `Body / patch ${i + 1}`, x, y, r, patch, { gradient: grad(mix(patch, '#ffffff', .28), patch, 120) }));
  d.oval('belly-shade', 'Body / belly shade', 316, 536, 320, 72, dark, op(.35));
  d.oval('udder', 'Body / udder', 336, 584, 104, 76, pink, { gradient: grad('#f6c9c2', '#cf847c', 105) });
  [[362, 652], [404, 652]].forEach(([x, y], i) =>
    d.oval(`teat-${i}`, `Body / teat ${i + 1}`, x, y, 22, 34, '#cf847c', { gradient: grad(pink, '#b06a62') }));
  limb(d, 'leg-near-back', 'Leg / near back', 336, 574, 328, 814, 80, 58, hide, { gradient: grad('#ffffff', dark, 0) });
  limb(d, 'leg-near-front', 'Leg / near front', 562, 574, 556, 814, 80, 58, hide, { gradient: grad('#ffffff', dark, 0) });
  [[366, 806], [594, 806], [298, 806], [526, 806]].forEach(([x, y], i) =>
    d.box(`hoof-${i}`, `Leg / hoof ${i + 1}`, x, y, 58, 34, 10, '#4a3a30', { gradient: grad('#6e584a', '#33261e') }));
  d.path('collar', 'Collar / collar band', [
    { x: 628, y: 392, out: [664, 470] }, { x: 668, y: 560, in: [664, 516], out: [700, 548] },
    { x: 716, y: 470, in: [708, 516], out: [700, 420] }, { x: 664, y: 380, in: [692, 384], out: [640, 384] }], a.base,
    { gradient: grad(a.light, a.base, 60) });
  d.oval('bell', 'Collar / bell', 652, 548, 52, 52, '#e8bd62', { gradient: grad('#f6dc96', '#c47f22', 120) });
  d.oval('bell-shine', 'Collar / bell shine', 664, 558, 16, 16, '#ffffff', op(.8));
  d.path('head', 'Head / skull', [
    { x: 664, y: 448, out: [660, 362] }, { x: 748, y: 322, in: [694, 326], out: [820, 344] },
    { x: 850, y: 446, in: [846, 392], out: [838, 526] }, { x: 754, y: 572, in: [806, 558], out: [692, 562] },
    { x: 668, y: 516, in: [660, 544] }], hide, { gradient: grad('#ffffff', dark, 115) });
  blob(d, 'head-patch', 'Head / forehead patch', 716, 392, 46, patch, { gradient: grad(mix(patch, '#ffffff', .28), patch, 120), ...op(.92) });
  d.oval('muzzle', 'Head / pink muzzle', 738, 478, 112, 84, pink, { gradient: grad('#f6c9c2', '#cf847c', 110) });
  d.oval('nostril', 'Head / nostril', 812, 510, 20, 15, '#a35a52');
  d.stroke('mouth', 'Head / mouth', [{ x: 782, y: 548 }, { x: 814, y: 544 }, { x: 838, y: 532 }], '#a35a52', 7);
  d.poly('ear-far', 'Head / far ear', [[690, 386], [616, 356], [606, 400], [676, 430]], dark, { gradient: grad(hide, dark, 60) });
  d.poly('ear-near', 'Head / near ear', [[700, 402], [622, 402], [618, 448], [688, 452]], hide, { gradient: grad('#ffffff', dark, 60) });
  d.poly('inner-ear', 'Head / inner ear', [[684, 414], [640, 414], [638, 438], [676, 440]], pink, op(.9));
  tube(d, 'horn-back', 'Head / back horn', [[706, 344], [668, 292], [612, 272]], 24, '#e3d3ae', { gradient: grad('#f7ecd2', '#c2ab7e', 40) });
  tube(d, 'horn-front', 'Head / front horn', [[772, 332], [782, 272], [828, 238]], 24, '#e3d3ae', { gradient: grad('#f7ecd2', '#c2ab7e', 40) });
  blob(d, 'forelock', 'Head / forelock', 742, 348, 42, patch, { gradient: grad('#8a6448', '#4a3220', 115) });
  eye(d, 'eye', 'Head / eye', 752, 438, 15, '#33241a');
  tuft(d, 'grass', 'Meadow', 'grass', 742, 860, 1, '#5d7f42');
  spark(d, 'butterfly-1', 'Meadow / butterfly spark 1', 806, 272, 18, a.light);
  spark(d, 'butterfly-2', 'Meadow / butterfly spark 2', 196, 420, 14, a.base);
  return [
    { name: 'Body', minPaths: 8, minSpan: 288 }, { name: 'Head', minPaths: 13, minSpan: 158 },
    { name: 'Leg', minPaths: 8, minSpan: 187 }, { name: 'Tail', minPaths: 2, minSpan: 187 },
    { name: 'Collar', minPaths: 3, minSpan: 108 }, { name: 'Meadow', minPaths: 9, minSpan: 489 },
  ];
}

function goat(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#e8e0d0', dark = '#b8a888', patch = '#8a6a4a', cream = '#faf4e6';
  d.shadow(280, 844, 460, 36);
  ground(d, 'Meadow / ground', '#93a86a', 820);
  blob(d, 'rock-left', 'Meadow / left rock', 232, 822, 62, '#9aa3ab', { gradient: grad('#cdd5db', '#6d7c88', 115) });
  blob(d, 'rock-right', 'Meadow / right rock', 772, 830, 52, '#8b98a3', { gradient: grad('#c3ced6', '#5f7180', 70) });
  tube(d, 'tail', 'Tail / raised tail', [[308, 452], [258, 392], [252, 322]], 30, hide, { gradient: grad(cream, dark, 30) });
  blob(d, 'tail-tuft', 'Tail / tuft', 254, 306, 28, patch, { gradient: grad(mix(patch, '#ffffff', .3), patch) });
  limb(d, 'leg-far-back', 'Leg / far back', 404, 560, 398, 820, 52, 36, dark, { gradient: grad(hide, dark, 0) });
  limb(d, 'leg-far-front', 'Leg / far front', 600, 560, 608, 820, 52, 36, dark, { gradient: grad(hide, dark, 0) });
  d.path('body', 'Body / flank', [
    { x: 306, y: 486, out: [300, 424] }, { x: 428, y: 400, in: [356, 406], out: [548, 400] },
    { x: 652, y: 462, in: [620, 414], out: [668, 524] }, { x: 622, y: 584, in: [644, 556], out: [530, 606] },
    { x: 404, y: 592, in: [486, 606], out: [336, 584] }, { x: 310, y: 544, in: [304, 572] }], hide,
    { gradient: grad(cream, dark, 105) });
  blob(d, 'patch', 'Body / patch', 420, 474, 62, patch, { gradient: grad(mix(patch, '#ffffff', .3), patch, 120) });
  blob(d, 'patch-small', 'Body / small patch', 566, 446, 38, patch, { gradient: grad(mix(patch, '#ffffff', .3), patch, 120), ...op(.9) });
  d.oval('belly-shade', 'Body / belly shade', 348, 532, 272, 62, dark, op(.32));
  d.oval('back-highlight', 'Body / back highlight', 372, 410, 240, 44, '#ffffff', op(.4));
  blob(d, 'chest-fur', 'Body / chest fur', 640, 540, 52, cream, { gradient: grad('#ffffff', dark, 110) });
  limb(d, 'leg-near-back-upper', 'Leg / near back thigh', 352, 556, 330, 690, 72, 44, hide, { gradient: grad(cream, dark, 0) });
  limb(d, 'leg-near-back-lower', 'Leg / near back shin', 330, 690, 344, 820, 42, 32, hide, { gradient: grad(cream, dark, 0) });
  limb(d, 'leg-near-front-upper', 'Leg / near front upper', 566, 562, 552, 692, 62, 42, hide, { gradient: grad(cream, dark, 0) });
  limb(d, 'leg-near-front-lower', 'Leg / near front shin', 552, 692, 572, 820, 42, 32, hide, { gradient: grad(cream, dark, 0) });
  [[376, 812], [586, 812], [320, 812], [548, 812]].forEach(([x, y], i) =>
    d.box(`hoof-${i}`, `Leg / hoof ${i + 1}`, x, y, 46, 30, 9, '#4a3a30', { gradient: grad('#6e584a', '#33261e') }));
  d.path('collar', 'Collar / collar band', [
    { x: 620, y: 420, out: [650, 486] }, { x: 648, y: 552, in: [646, 518], out: [678, 540] },
    { x: 692, y: 462, in: [686, 506], out: [678, 422] }, { x: 648, y: 408, in: [672, 412], out: [630, 412] }], a.base,
    { gradient: grad(a.light, a.base, 60) });
  d.oval('bell', 'Collar / bell', 636, 540, 44, 44, '#e8bd62', { gradient: grad('#f6dc96', '#c47f22', 120) });
  d.path('head', 'Head / skull', [
    { x: 652, y: 428, out: [646, 350] }, { x: 730, y: 296, in: [680, 302], out: [802, 314] },
    { x: 838, y: 412, in: [832, 360], out: [826, 486] }, { x: 744, y: 534, in: [792, 522], out: [682, 526] },
    { x: 656, y: 486, in: [648, 512] }], hide, { gradient: grad(cream, dark, 115) });
  d.oval('muzzle', 'Head / muzzle', 744, 444, 94, 70, cream, { gradient: grad('#ffffff', dark, 110) });
  d.oval('nose', 'Head / nose', 812, 470, 18, 14, '#8a6a5a');
  d.stroke('mouth', 'Head / mouth', [{ x: 786, y: 506 }, { x: 816, y: 500 }], '#8a6a5a', 7);
  d.poly('beard', 'Head / beard', [[724, 516], [772, 524], [752, 612], [730, 612]], patch, { gradient: grad(mix(patch, '#ffffff', .25), '#5d4430', 90) });
  d.poly('ear', 'Head / floppy ear', [[676, 372], [596, 400], [592, 472], [660, 452]], dark, { gradient: grad(hide, dark, 70) });
  d.poly('inner-ear', 'Head / inner ear', [[662, 392], [614, 412], [612, 452], [650, 436]], '#e8b8a8', op(.9));
  tube(d, 'horn-back', 'Head / back horn', [[700, 322], [636, 262], [556, 268], [512, 322]], 30, '#c9bda6', { gradient: grad('#f2e8d2', '#a08a68', 40) });
  tube(d, 'horn-front', 'Head / front horn', [[756, 306], [712, 232], [632, 222], [578, 268]], 30, '#d9cdb2', { gradient: grad('#faf2de', '#b09a74', 40) });
  eye(d, 'eye', 'Head / eye', 746, 404, 14, '#33241a');
  d.stroke('brow', 'Head / brow ridge', [{ x: 718, y: 378 }, { x: 748, y: 370 }, { x: 776, y: 380 }], dark, 8);
  tuft(d, 'grass-left', 'Meadow', 'left grass', 372, 862, .9, '#6b8f4c');
  tuft(d, 'grass-right', 'Meadow', 'right grass', 688, 864, .85, '#5d7f42');
  flower(d, 'flower', 'Meadow', 'meadow flower', 520, 842, 16, a.light, '#e8bd62');
  return [
    { name: 'Body', minPaths: 5, minSpan: 244 }, { name: 'Head', minPaths: 12, minSpan: 187 },
    { name: 'Leg', minPaths: 10, minSpan: 187 }, { name: 'Tail', minPaths: 2, minSpan: 115 },
    { name: 'Collar', minPaths: 2, minSpan: 93 }, { name: 'Meadow', minPaths: 13, minSpan: 460 },
  ];
}

function horse(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#9a6238', dark = '#6b4022', light = '#c68d55', mane = '#3c2a1c';
  d.shadow(220, 844, 560, 38);
  ground(d, 'Meadow / ground', '#8aa864', 818);
  d.path('tail', 'Tail / flowing tail', [
    { x: 282, y: 404, out: [196, 452] }, { x: 168, y: 640, in: [176, 552], out: [188, 740] },
    { x: 252, y: 800, in: [220, 782], out: [268, 700] }, { x: 300, y: 520, in: [286, 612], out: [296, 460] }], mane,
    { gradient: grad('#5d4430', '#2c1f14', 80) });
  [[238, 470, 206, 700]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`tail-strand-${i}`, `Tail / strand ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], light, 7));
  limb(d, 'leg-far-back', 'Leg / far back', 392, 548, 378, 820, 62, 40, dark, { gradient: grad(hide, dark, 0) });
  limb(d, 'leg-far-front', 'Leg / far front', 612, 548, 624, 820, 62, 40, dark, { gradient: grad(hide, dark, 0) });
  [[354, 812], [600, 812]].forEach(([x, y], i) =>
    d.box(`far-hoof-${i}`, `Leg / far hoof ${i + 1}`, x, y, 50, 30, 9, '#33261e', { gradient: grad('#57453a', '#241a14') }));
  d.path('body', 'Body / flank', [
    { x: 270, y: 470, out: [262, 398] }, { x: 412, y: 356, in: [330, 364], out: [552, 356] },
    { x: 668, y: 438, in: [632, 380], out: [688, 512] }, { x: 640, y: 584, in: [664, 552], out: [536, 612] },
    { x: 398, y: 596, in: [488, 610], out: [318, 586] }, { x: 276, y: 538, in: [268, 570] }], hide,
    { gradient: grad(light, dark, 105) });
  d.oval('belly-shade', 'Body / belly shade', 322, 526, 314, 70, dark, op(.32));
  d.poly('shoulder-facet', 'Body / shoulder facet', [[556, 386], [646, 444], [626, 580], [542, 536]], dark, op(.22));
  d.oval('back-highlight', 'Body / back highlight', 340, 366, 280, 48, '#ffffff', op(.3));
  tube(d, 'neck', 'Body / arched neck', [[612, 486], [692, 368], [756, 282]], 118, hide, { gradient: grad(light, dark, 50) });
  d.stroke('neck-shade', 'Body / neck shade', [{ x: 652, y: 500 }, { x: 726, y: 380 }, { x: 782, y: 306 }], dark, 12);
  d.path('blanket', 'Blanket / saddle blanket', [
    { x: 398, y: 372, out: [466, 348] }, { x: 552, y: 366, in: [512, 350], out: [568, 424] },
    { x: 556, y: 500, in: [564, 466], out: [476, 522] }, { x: 412, y: 504, in: [452, 518], out: [392, 436] }], a.base,
    { gradient: grad(a.light, a.base, 100) });
  d.stroke('blanket-trim', 'Blanket / trim', [{ x: 414, y: 488 }, { x: 484, y: 506 }, { x: 554, y: 484 }], a.dark, 10);
  spark(d, 'blanket-motif', 'Blanket / motif', 482, 428, 30, a.light);
  limb(d, 'leg-near-back-upper', 'Leg / near back thigh', 344, 540, 314, 686, 92, 54, hide, { gradient: grad(light, dark, 0) });
  limb(d, 'leg-near-back-lower', 'Leg / near back cannon', 314, 686, 330, 820, 46, 36, hide, { gradient: grad(light, dark, 0) });
  d.box('hoof-back', 'Leg / back hoof', 302, 812, 56, 32, 9, '#33261e', { gradient: grad('#57453a', '#241a14') });
  limb(d, 'leg-near-front-upper', 'Leg / near front forearm', 578, 552, 562, 690, 72, 50, hide, { gradient: grad(light, dark, 0) });
  limb(d, 'leg-near-front-lower', 'Leg / near front cannon', 562, 690, 578, 820, 46, 36, hide, { gradient: grad(light, dark, 0) });
  d.box('hoof-front', 'Leg / front hoof', 550, 812, 56, 32, 9, '#33261e', { gradient: grad('#57453a', '#241a14') });
  d.path('mane', 'Mane / flowing mane', [
    { x: 742, y: 232, out: [652, 262] }, { x: 574, y: 372, in: [620, 306], out: [548, 420] },
    { x: 600, y: 500, in: [574, 462], out: [636, 452] }, { x: 700, y: 330, in: [664, 392], out: [724, 282] }], mane,
    { gradient: grad('#5d4430', '#2c1f14', 60) });
  [[688, 300, 612, 452], [722, 272, 656, 420]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`mane-strand-${i}`, `Mane / strand ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], light, 7));
  d.path('head', 'Head / skull', [
    { x: 712, y: 330, out: [706, 252] }, { x: 792, y: 202, in: [742, 208], out: [852, 232] },
    { x: 886, y: 338, in: [876, 284], out: [880, 404] }, { x: 798, y: 456, in: [850, 440], out: [742, 442] },
    { x: 716, y: 400, in: [708, 428] }], hide, { gradient: grad(light, dark, 115) });
  d.oval('muzzle', 'Head / muzzle', 796, 368, 92, 70, dark, { gradient: grad(hide, '#4a2f1c', 110) });
  d.oval('nostril', 'Head / flared nostril', 852, 396, 20, 16, '#2c1f14');
  d.stroke('mouth', 'Head / mouth', [{ x: 824, y: 434 }, { x: 856, y: 428 }], '#3c2a1c', 7);
  d.poly('ear', 'Head / ear', [[748, 224], [726, 146], [772, 132], [788, 206]], dark, { gradient: grad(hide, dark, 40) });
  d.poly('inner-ear', 'Head / inner ear', [[752, 206], [740, 162], [762, 156], [772, 198]], '#c68d55', op(.9));
  eye(d, 'eye', 'Head / eye', 788, 302, 14, '#2c1f14');
  d.oval('jaw-shade', 'Head / jaw shade', 724, 372, 76, 58, dark, op(.28));
  blob(d, 'forelock', 'Head / forelock', 764, 222, 40, mane, { gradient: grad('#5d4430', '#2c1f14', 115) });
  tuft(d, 'grass-left', 'Meadow', 'left grass', 196, 862, 1, '#5d7f42');
  tuft(d, 'grass-right', 'Meadow', 'right grass', 812, 864, .95, '#6b8f4c');
  flower(d, 'flower', 'Meadow', 'meadow flower', 470, 844, 16, a.light, '#e8bd62');
  return [
    { name: 'Body', minPaths: 5, minSpan: 288 }, { name: 'Head', minPaths: 10, minSpan: 129 },
    { name: 'Leg', minPaths: 10, minSpan: 201 }, { name: 'Tail', minPaths: 2, minSpan: 273 },
    { name: 'Mane', minPaths: 3, minSpan: 172 }, { name: 'Blanket', minPaths: 3, minSpan: 108 },
    { name: 'Meadow', minPaths: 12, minSpan: 489 },
  ];
}

function monkey(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#8a6242', dark = '#5d4028', light = '#b98a5e', face = '#e8c39a';
  d.shadow(320, 856, 380, 34);
  tube(d, 'branch', 'Branch / perch branch', [[150, 760], [420, 724], [700, 736], [856, 700]], 46, '#7c5233', { gradient: grad('#a06c42', '#54351f', 0) });
  tube(d, 'twig', 'Branch / hanging twig', [[716, 728], [760, 560], [756, 420]], 24, '#6b4630', { gradient: grad('#96683f', '#4a2f1c', 0) });
  [[196, 700], [282, 664], [806, 640], [756, 392]].forEach(([x, y], i) =>
    blob(d, `leaf-${i}`, `Branch / leaf cluster ${i + 1}`, x, y, 54, '#5d7f42', { gradient: grad('#93b184', '#46684a', 115) }));
  tube(d, 'tail', 'Tail / curling tail', [[404, 660], [300, 700], [226, 640], [238, 540], [322, 512], [362, 576]], 34, hide, { gradient: grad(light, dark, 40) });
  d.oval('tail-tip', 'Tail / tail tip', 340, 552, 46, 46, face, { gradient: grad('#f6dcbc', '#c99a6a') });
  [[756, 448, 700, 560], [776, 452, 752, 576], [796, 448, 806, 560]].forEach(([x1, y1, x2, y2], i) =>
    tube(d, `banana-${i}`, `Banana / banana ${i + 1}`, [[x1, y1], [(x1 + x2) / 2 + 18, (y1 + y2) / 2], [x2, y2]], 34, '#f2c94c',
      { gradient: grad('#fbe08a', '#d9a52e', 60) }));
  d.box('banana-stem', 'Banana / bunch stem', 756, 416, 34, 40, 10, '#7a5a26', { gradient: grad('#a8843e', '#5d4430') });
  d.path('body', 'Body / torso', [
    { x: 500, y: 420, out: [414, 428] }, { x: 386, y: 560, in: [392, 492], out: [392, 664] },
    { x: 500, y: 726, in: [442, 706], out: [558, 706] }, { x: 614, y: 560, in: [608, 664], out: [608, 492] },
    { x: 500, y: 420, in: [586, 428] }], hide, { gradient: grad(light, dark, 105) });
  d.oval('belly', 'Body / pale belly', 430, 512, 140, 176, face, { gradient: grad('#f6dcbc', '#d9ae7e', 105) });
  d.oval('chest-shade', 'Body / chest shade', 452, 452, 96, 56, dark, op(.25));
  limb(d, 'leg-left', 'Leg / left leg', 448, 664, 368, 726, 76, 52, hide, { gradient: grad(light, dark, 40) });
  d.oval('foot-left', 'Leg / left foot', 312, 700, 76, 44, face, { gradient: grad('#f6dcbc', '#c99a6a', 80) });
  d.stroke('toes-left', 'Leg / left toes', [{ x: 330, y: 706 }, { x: 326, y: 734 }], dark, 6);
  limb(d, 'leg-right', 'Leg / right leg', 552, 664, 636, 722, 76, 52, hide, { gradient: grad(light, dark, 140) });
  d.oval('foot-right', 'Leg / right foot', 618, 696, 76, 44, face, { gradient: grad('#f6dcbc', '#c99a6a', 100) });
  d.stroke('toes-right', 'Leg / right toes', [{ x: 676, y: 702 }, { x: 682, y: 730 }], dark, 6);
  limb(d, 'arm-left-upper', 'Arm / left upper arm', 416, 486, 330, 592, 62, 46, hide, { gradient: grad(light, dark, 40) });
  limb(d, 'arm-left-fore', 'Arm / left forearm', 330, 592, 352, 706, 46, 36, hide, { gradient: grad(light, dark, 0) });
  d.oval('hand-left', 'Arm / left hand', 322, 692, 62, 50, face, { gradient: grad('#f6dcbc', '#c99a6a', 100) });
  limb(d, 'arm-right-upper', 'Arm / right upper arm', 584, 486, 672, 404, 62, 46, hide, { gradient: grad(light, dark, 140) });
  limb(d, 'arm-right-fore', 'Arm / right forearm', 672, 404, 736, 470, 46, 36, hide, { gradient: grad(light, dark, 120) });
  d.oval('hand-right', 'Arm / right hand', 708, 448, 62, 50, face, { gradient: grad('#f6dcbc', '#c99a6a', 80) });
  d.stroke('fingers', 'Arm / fingers', [{ x: 742, y: 462 }, { x: 758, y: 492 }], dark, 6);
  d.oval('ear-left', 'Head / left ear', 356, 300, 76, 76, hide, { gradient: grad(light, dark, 120) });
  d.oval('ear-right', 'Head / right ear', 568, 300, 76, 76, hide, { gradient: grad(light, dark, 60) });
  d.oval('inner-ear-left', 'Head / left inner ear', 376, 320, 38, 38, face, op(.95));
  d.oval('inner-ear-right', 'Head / right inner ear', 586, 320, 38, 38, face, op(.95));
  d.oval('head', 'Head / skull', 382, 196, 236, 236, hide, { gradient: grad(light, dark, 115) });
  d.path('face', 'Head / heart-shaped face', [
    { x: 500, y: 268, out: [452, 244] }, { x: 420, y: 316, in: [428, 278], out: [424, 386] },
    { x: 500, y: 436, in: [456, 420], out: [544, 420] }, { x: 580, y: 316, in: [576, 386], out: [572, 278] },
    { x: 500, y: 268, in: [548, 244] }], face, { gradient: grad('#fbe8cc', '#d9ae7e', 110) });
  d.oval('muzzle', 'Head / muzzle', 452, 356, 96, 62, mix(face, '#ffffff', .35), { gradient: grad('#fff3de', '#e3bc8e', 105) });
  d.oval('nose', 'Head / nose', 484, 366, 32, 20, '#a3744e');
  d.stroke('mouth', 'Head / grin', [{ x: 464, y: 402 }, { x: 500, y: 420 }, { x: 538, y: 402 }], '#7a4a2e', 8);
  eye(d, 'eye-left', 'Head / left eye', 462, 322, 15, '#33241a');
  eye(d, 'eye-right', 'Head / right eye', 538, 322, 15, '#33241a');
  d.stroke('brow', 'Head / brow ridge', [{ x: 436, y: 292 }, { x: 500, y: 280 }, { x: 564, y: 292 }], dark, 9);
  blob(d, 'hair-tuft', 'Head / hair tuft', 500, 204, 44, dark, { gradient: grad(hide, dark, 115) });
  spark(d, 'sparkle', 'Branch / canopy sparkle', 640, 268, 18, a.light);
  return [
    { name: 'Body', minPaths: 3, minSpan: 201 }, { name: 'Head', minPaths: 14, minSpan: 187 },
    { name: 'Arm', minPaths: 7, minSpan: 273 }, { name: 'Leg', minPaths: 6, minSpan: 244 },
    { name: 'Tail', minPaths: 2, minSpan: 129 }, { name: 'Branch', minPaths: 7, minSpan: 489 },
    { name: 'Banana', minPaths: 4, minSpan: 86 },
  ];
}

function camel(d: DrawingLike): Parts {
  const a = d.brief.accent, hide = '#d9a868', dark = '#a3743c', light = '#f0cd96', cream = '#f7e3bc';
  d.shadow(240, 846, 540, 38);
  d.path('dune-back', 'Desert / back dune', [
    { x: 90, y: 880 }, { x: 90, y: 742, out: [300, 676] }, { x: 600, y: 720, in: [460, 744], out: [760, 694] },
    { x: 910, y: 726, in: [850, 712] }, { x: 910, y: 880 }], '#e8c98e', { gradient: grad('#f7e3bc', '#d9ae6e', 95) });
  d.oval('sun', 'Desert / sun', 128, 118, 104, 104, '#f6c96a', { gradient: grad('#fbe08a', '#e8a83c', 120) });
  tube(d, 'cactus', 'Desert / cactus trunk', [[176, 852], [176, 700], [176, 606]], 54, '#5d8a5e', { gradient: grad('#86b184', '#3c5c40', 0) });
  tube(d, 'cactus-arm-left', 'Desert / cactus left arm', [[152, 712], [104, 700], [100, 628]], 34, '#548254', { gradient: grad('#7fae72', '#33543a', 0) });
  tube(d, 'cactus-arm-right', 'Desert / cactus right arm', [[200, 668], [248, 652], [252, 584]], 34, '#548254', { gradient: grad('#7fae72', '#33543a', 0) });
  flower(d, 'cactus-flower', 'Desert', 'cactus flower', 176, 578, 17, a.light, '#e8bd62');
  d.path('dune-front', 'Desert / front dune', [
    { x: 90, y: 880 }, { x: 90, y: 812, out: [340, 772] }, { x: 640, y: 800, in: [500, 824], out: [780, 786] },
    { x: 910, y: 806, in: [856, 798] }, { x: 910, y: 880 }], '#dcb878', { gradient: grad('#f0d49e', '#c69e58', 95) });
  tube(d, 'tail', 'Tail / tail', [[272, 452], [238, 572], [246, 676]], 22, dark, { gradient: grad(hide, dark, 0) });
  blob(d, 'tail-tuft', 'Tail / tuft', 248, 700, 28, '#6b4a26', { gradient: grad('#96683f', '#4a3220') });
  limb(d, 'leg-far-back', 'Leg / far back', 402, 562, 394, 826, 60, 42, dark, { gradient: grad(hide, dark, 0) });
  limb(d, 'leg-far-front', 'Leg / far front', 606, 562, 614, 826, 60, 42, dark, { gradient: grad(hide, dark, 0) });
  [[370, 818], [590, 818]].forEach(([x, y], i) =>
    d.box(`far-foot-${i}`, `Leg / far foot pad ${i + 1}`, x, y, 56, 28, 12, '#8a6238', { gradient: grad('#b98a55', '#65492c') }));
  d.path('body', 'Body / flank', [
    { x: 272, y: 478, out: [264, 410] }, { x: 404, y: 368, in: [328, 376], out: [540, 368] },
    { x: 656, y: 448, in: [622, 392], out: [676, 518] }, { x: 630, y: 590, in: [652, 558], out: [530, 616] },
    { x: 402, y: 600, in: [488, 614], out: [322, 590] }, { x: 278, y: 544, in: [270, 576] }], hide,
    { gradient: grad(light, dark, 105) });
  d.path('hump', 'Body / hump', [
    { x: 372, y: 402, out: [392, 300] }, { x: 486, y: 282, in: [432, 288], out: [540, 296] },
    { x: 566, y: 402, in: [552, 344], out: [470, 420] }, { x: 400, y: 414, in: [430, 420] }], hide,
    { gradient: grad(cream, dark, 100) });
  d.oval('belly-shade', 'Body / belly shade', 324, 532, 300, 68, dark, op(.3));
  [[430, 330, 414, 292]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`hump-fur-${i}`, `Body / hump fur ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], dark, 8));
  d.path('blanket', 'Blanket / saddle blanket', [
    { x: 398, y: 398, out: [466, 374] }, { x: 548, y: 392, in: [510, 376], out: [564, 450] },
    { x: 552, y: 524, in: [560, 490], out: [474, 546] }, { x: 410, y: 528, in: [450, 542], out: [392, 460] }], a.base,
    { gradient: grad(a.light, a.base, 100) });
  d.stroke('blanket-trim', 'Blanket / trim', [{ x: 412, y: 512 }, { x: 482, y: 530 }, { x: 550, y: 508 }], a.dark, 10);
  [[436, 534], [522, 534]].forEach(([x, y], i) =>
    d.poly(`tassel-${i}`, `Blanket / tassel ${i + 1}`, [[x - 13, y], [x + 13, y], [x, y + 44]], a.dark, { gradient: grad(a.base, a.dark) }));
  tube(d, 'neck', 'Body / curved neck', [[618, 512], [706, 532], [772, 442], [796, 352]], 88, hide, { gradient: grad(light, dark, 45) });
  d.stroke('throat-shade', 'Body / throat shade', [{ x: 664, y: 556 }, { x: 742, y: 486 }, { x: 788, y: 396 }], dark, 11);
  limb(d, 'leg-near-back-upper', 'Leg / near back thigh', 346, 556, 324, 692, 76, 50, hide, { gradient: grad(light, dark, 0) });
  limb(d, 'leg-near-back-lower', 'Leg / near back shin', 324, 692, 340, 826, 46, 36, hide, { gradient: grad(light, dark, 0) });
  d.oval('knee-back', 'Leg / back knee pad', 300, 668, 52, 46, dark, op(.45));
  limb(d, 'leg-near-front-upper', 'Leg / near front upper', 568, 562, 552, 694, 68, 48, hide, { gradient: grad(light, dark, 0) });
  limb(d, 'leg-near-front-lower', 'Leg / near front shin', 552, 694, 570, 826, 46, 36, hide, { gradient: grad(light, dark, 0) });
  d.oval('knee-front', 'Leg / front knee pad', 528, 670, 52, 46, dark, op(.45));
  [[312, 818], [542, 818]].forEach(([x, y], i) =>
    d.box(`foot-${i}`, `Leg / foot pad ${i + 1}`, x, y, 62, 30, 13, '#8a6238', { gradient: grad('#b98a55', '#65492c') }));
  d.path('head', 'Head / skull', [
    { x: 738, y: 352, out: [734, 282] }, { x: 806, y: 252, in: [764, 256], out: [862, 272] },
    { x: 890, y: 344, in: [884, 304], out: [884, 402] }, { x: 812, y: 440, in: [856, 428], out: [764, 432] },
    { x: 742, y: 400, in: [736, 422] }], hide, { gradient: grad(light, dark, 115) });
  d.oval('muzzle', 'Head / muzzle', 806, 356, 86, 62, cream, { gradient: grad('#fff3d6', '#dfc084', 110) });
  d.oval('nostril', 'Head / nostril', 860, 380, 18, 13, '#8a6238');
  d.stroke('mouth', 'Head / split lip', [{ x: 832, y: 414 }, { x: 862, y: 408 }, { x: 876, y: 392 }], '#8a6238', 7);
  d.poly('ear', 'Head / ear', [[758, 300], [702, 276], [696, 318], [744, 342]], dark, { gradient: grad(hide, dark, 60) });
  d.poly('inner-ear', 'Head / inner ear', [[748, 306], [716, 292], [712, 314], [740, 328]], '#e8b8a8', op(.9));
  eye(d, 'eye', 'Head / eye', 802, 330, 14, '#3a2a16');
  [[786, 310, 774, 292], [806, 306, 802, 286]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke(`eyelash-${i}`, `Head / eyelash ${i + 1}`, [{ x: x1, y: y1 }, { x: x2, y: y2 }], dark, 6));
  d.oval('jaw-shade', 'Head / jaw shade', 752, 380, 66, 48, dark, op(.26));
  return [
    { name: 'Body', minPaths: 5, minSpan: 288 }, { name: 'Head', minPaths: 11, minSpan: 115 },
    { name: 'Leg', minPaths: 12, minSpan: 201 }, { name: 'Tail', minPaths: 2, minSpan: 172 },
    { name: 'Blanket', minPaths: 4, minSpan: 108 }, { name: 'Desert', minPaths: 11, minSpan: 547 },
  ];
}

export const animalBuilders: Record<string, Builder> = {
  elephant, giraffe, tiger, whale, eagle, fish, bee, snake, cow, goat, horse, monkey, camel,
};
