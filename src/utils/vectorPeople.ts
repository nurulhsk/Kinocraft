import { blob, eye, grad, ground, limb, mix, spark, tube } from './vectorBuilderKit';
import type { Builder, DrawingLike, Parts } from './vectorBuilderKit';

/** People family for the offline Vector Forge planner: nine uncommon video
 * subjects (woman, child, elderly, farmer, doctor, teacher, fisherman,
 * worker, scientist) as rich layered illustrations, never basic icons.
 * Deterministic procedural geometry only — no AI, no network, no text.
 * Canvas is 1000x1000, the subject fills the frame, every builder stages
 * its figure on a ground band with d.shadow() and a few environment hints.
 * Clothing carries d.brief.accent; deep grading is applied afterwards.
 *
 * A shared figure() helper owns the anatomy (tapered tube limbs, torso,
 * neck, ears, full face: eyes with glints, brows, nose, smile, cheeks,
 * and seven hair styles) so each builder only declares pose, clothing
 * colours and proportions, then layers its own costume details, props
 * and environment on top. figure() returns anchor points (hands, head,
 * shoulders, feet) so props can be placed exactly in a hand or on a head.
 * Path names use the planner's part-prefix convention ('Head / hair',
 * 'Torso / sash', 'Arm / left sleeve', ...) and each builder returns
 * part requirements whose names prefix-match the paths it emitted. */

type Pt = [number, number];

interface FigureOpts {
  /** Hip centre x; the head/shoulders shift by `lean` (stoop, stride). */
  cx: number;
  headY: number;
  headRx: number;
  headRy: number;
  skin: string;
  hair: string;
  hairStyle: 'long' | 'bun' | 'ponytail' | 'short' | 'curly' | 'sides' | 'wild';
  shoulderY: number;
  hipY: number;
  shoulderHalf: number;
  hipHalf: number;
  lean?: number;
  torso: string;
  sleeve: string;
  /** Fraction of the upper arm covered by the sleeve (rolled sleeves < .6). */
  sleeveLen?: number;
  legs: string;
  shoe: string;
  armW?: number;
  legW?: number;
  armL: { elbow: Pt; hand: Pt };
  armR: { elbow: Pt; hand: Pt };
  legL: { knee: Pt; foot: Pt };
  legR: { knee: Pt; foot: Pt };
  smile?: 'smile' | 'open' | 'gentle';
}

interface Anchors {
  head: Pt;
  headRx: number;
  headRy: number;
  shoulderL: Pt;
  shoulderR: Pt;
  handL: Pt;
  handR: Pt;
  hipL: Pt;
  hipR: Pt;
  footL: Pt;
  footR: Pt;
}

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Shared illustrated figure: legs, shoes, arms, sleeves, torso, neck,
 * ears, head, hair and a complete face. Emits 27-29 named paths
 * (ids: leg-*, arm-*, torso, neck, head, hair-*, eye-*, brow-*, nose,
 * smile, cheek-*); builders must not reuse those ids. */
function figure(d: DrawingLike, o: FigureOpts): Anchors {
  const lean = o.lean ?? 0;
  const hx = o.cx + lean;
  // Editorial proportions (Phase 6): no toy heads. Declared head size is
  // normalised down; the head sits higher so neck/shoulders read adult.
  const rx = o.headRx * .6, ry = o.headRy * .66;
  const headY = o.headY - (o.headRy - ry) * .12;
  o = { ...o, shoulderHalf: o.shoulderHalf * .82, hipHalf: o.hipHalf * .86 };
  const shoulderL: Pt = [hx - o.shoulderHalf, o.shoulderY];
  const shoulderR: Pt = [hx + o.shoulderHalf, o.shoulderY];
  const hipL: Pt = [o.cx - o.hipHalf, o.hipY];
  const hipR: Pt = [o.cx + o.hipHalf, o.hipY];
  const armW = (o.armW ?? 46) * .72;
  const legW = (o.legW ?? 66) * .76;
  const skinLight = mix(o.skin, '#f6e8d8', .16);
  const skinDark = mix(o.skin, '#5d3a24', .35);
  const hairGrad = { gradient: grad(mix(o.hair, '#e8dcc8', .14), o.hair, 115) };

  // Long hair falls behind the shoulders, so it is drawn first.
  if (o.hairStyle === 'long') {
    d.path('hair-back', 'Head / hair back', [
      { x: hx - rx - 16, y: o.shoulderY + 150, out: [hx - rx - 30, headY + 60] },
      { x: hx - rx + 6, y: headY - ry + 26, out: [hx - rx * .4, headY - ry - 22] },
      { x: hx + rx - 6, y: headY - ry + 26, in: [hx + rx * .4, headY - ry - 22], out: [hx + rx + 30, headY + 60] },
      { x: hx + rx + 16, y: o.shoulderY + 150, in: [hx + rx + 26, o.shoulderY + 60] },
      { x: hx + rx - 34, y: o.shoulderY + 118 },
      { x: hx - rx + 34, y: o.shoulderY + 118 },
    ], o.hair, hairGrad);
  }
  if (o.hairStyle === 'ponytail') {
    tube(d, 'hair-tail', 'Head / hair ponytail',
      [[hx + rx * .78, headY - ry * .6], [hx + rx + 42, headY + ry * .25], [hx + rx + 20, o.shoulderY + 96]],
      30, o.hair, hairGrad);
  }

  // Legs and shoes (tapered tubes read as trousers, dhoti or bare legs).
  const legGrad = { gradient: grad(mix(o.legs, '#f2ead8', .14), mix(o.legs, '#16242c', .2), 100) };
  tube(d, 'leg-left', 'Leg / left', [[o.cx - o.hipHalf * .55, o.hipY - 8], o.legL.knee, o.legL.foot], legW, o.legs, legGrad);
  tube(d, 'leg-right', 'Leg / right', [[o.cx + o.hipHalf * .55, o.hipY - 8], o.legR.knee, o.legR.foot], legW, o.legs,
    { gradient: grad(mix(o.legs, '#f2ead8', .08), mix(o.legs, '#16242c', .3), 80) });
  const shoeGrad = { gradient: grad(mix(o.shoe, '#f2ead8', .16), mix(o.shoe, '#16242c', .26)) };
  d.box('shoe-left', 'Leg / left shoe', o.legL.foot[0] - 42, o.legL.foot[1] - 4, 88, 26, 9, o.shoe, shoeGrad);
  d.box('shoe-right', 'Leg / right shoe', o.legR.foot[0] - 42, o.legR.foot[1] - 4, 88, 26, 9, o.shoe, shoeGrad);

  // Arms tucked behind the torso at the shoulder, sleeves over upper arms.
  const armGrad = { gradient: grad(skinLight, skinDark, 100) };
  const sleeveGrad = { gradient: grad(mix(o.sleeve, '#f2ead8', .15), mix(o.sleeve, '#16242c', .22), 95) };
  const sleeveLen = o.sleeveLen ?? .78;
  tube(d, 'arm-left', 'Arm / left', [shoulderL, o.armL.elbow, o.armL.hand], armW, o.skin, armGrad);
  tube(d, 'arm-right', 'Arm / right', [shoulderR, o.armR.elbow, o.armR.hand], armW, o.skin,
    { gradient: grad(skinDark, skinLight, 80) });
  limb(d, 'sleeve-left', 'Arm / left sleeve', shoulderL[0], shoulderL[1],
    ...lerp(shoulderL, o.armL.elbow, sleeveLen), armW + 15, armW + 8, o.sleeve, sleeveGrad);
  limb(d, 'sleeve-right', 'Arm / right sleeve', shoulderR[0], shoulderR[1],
    ...lerp(shoulderR, o.armR.elbow, sleeveLen), armW + 15, armW + 8, o.sleeve, sleeveGrad);
  d.oval('hand-left', 'Arm / left hand', o.armL.hand[0] - 15, o.armL.hand[1] - 20, 31, 42, o.skin, armGrad);
  d.oval('hand-right', 'Arm / right hand', o.armR.hand[0] - 15, o.armR.hand[1] - 20, 31, 42, o.skin, armGrad);

  // Neck, torso with a soft side shade, then the head over the neck.
  d.box('neck', 'Head / neck', hx - 19, headY + ry - 30, 38, 74, 12, skinDark,
    { gradient: grad(o.skin, skinDark, 0) });
  d.path('torso', 'Torso', [
    { x: shoulderL[0], y: o.shoulderY, out: [shoulderL[0] - 8, o.shoulderY + 130] },
    { x: hipL[0], y: o.hipY, in: [hipL[0] - 14, o.hipY - 90] },
    { x: hipR[0], y: o.hipY, out: [hipR[0] + 14, o.hipY - 90] },
    { x: shoulderR[0], y: o.shoulderY, in: [shoulderR[0] + 8, o.shoulderY + 130], out: [hx + o.shoulderHalf * .45, o.shoulderY - 26] },
    { x: hx, y: o.shoulderY + 13, in: [hx + o.shoulderHalf * .3, o.shoulderY + 2], out: [hx - o.shoulderHalf * .3, o.shoulderY + 2] },
    { x: shoulderL[0], y: o.shoulderY, in: [hx - o.shoulderHalf * .45, o.shoulderY - 26] },
  ], o.torso, { gradient: grad(mix(o.torso, '#f2ead8', .16), mix(o.torso, '#16242c', .2), 105) });
  d.poly('torso-shade', 'Torso / shade',
    [[hx + o.shoulderHalf * .52, o.shoulderY + 6], [shoulderR[0], o.shoulderY], [hipR[0], o.hipY], [o.cx + o.hipHalf * .45, o.hipY]],
    '#16242c', { appearance: { opacity: .1 } });

  d.oval('ear-left', 'Head / ear left', hx - rx - 8, headY - 4, 18, 30, o.skin, armGrad);
  d.oval('ear-right', 'Head / ear right', hx + rx - 10, headY - 4, 18, 30, o.skin, armGrad);
  d.oval('head', 'Head', hx - rx, headY - ry, rx * 2, ry * 2, o.skin,
    { gradient: grad(mix(o.skin, '#f6e8d8', .18), mix(o.skin, '#6e4230', .22), 125) });

  // Hair: cap styles share one swept hairline; curly/wild are blob tufts;
  // 'sides' leaves the crown to a hat, cap or helmet drawn by the builder.
  if (o.hairStyle === 'bun') {
    d.oval('hair-bun', 'Head / hair bun', hx + rx * .3, headY - ry - 24, 42, 38, o.hair, hairGrad);
  }
  if (o.hairStyle === 'curly' || o.hairStyle === 'wild') {
    const r = rx * (o.hairStyle === 'wild' ? .62 : .52);
    const lift = o.hairStyle === 'wild' ? 1.02 : .82;
    blob(d, 'hair-left', 'Head / hair left tuft', hx - rx * .6, headY - ry * lift, r, o.hair, hairGrad);
    blob(d, 'hair-top', 'Head / hair top tuft', hx, headY - ry * (lift + .22), r * 1.08, o.hair, hairGrad);
    blob(d, 'hair-right', 'Head / hair right tuft', hx + rx * .6, headY - ry * lift, r, o.hair, hairGrad);
  } else if (o.hairStyle === 'sides') {
    d.oval('hair-left', 'Head / hair left side', hx - rx - 8, headY - ry * .42, 34, 82, o.hair, hairGrad);
    d.oval('hair-right', 'Head / hair right side', hx + rx - 26, headY - ry * .42, 34, 82, o.hair, hairGrad);
  } else {
    d.path('hair', 'Head / hair', [
      { x: hx - rx + 2, y: headY + ry * .12, out: [hx - rx - 4, headY - ry * .72] },
      { x: hx, y: headY - ry - 8, in: [hx - rx * .55, headY - ry - 14], out: [hx + rx * .55, headY - ry - 14] },
      { x: hx + rx - 2, y: headY + ry * .12, in: [hx + rx + 4, headY - ry * .72], out: [hx + rx * .82, headY - ry * .3] },
      { x: hx + rx * .42, y: headY - ry * .46, in: [hx + rx * .62, headY - ry * .34], out: [hx + rx * .2, headY - ry * .56] },
      { x: hx - rx * .42, y: headY - ry * .46, in: [hx - rx * .2, headY - ry * .56], out: [hx - rx * .62, headY - ry * .34] },
    ], o.hair, hairGrad);
  }

  // Face: brows, eyes with glints, nose, cheeks, smile.
  const brow = mix(o.hair, '#2c211b', .45);
  d.stroke('brow-left', 'Head / brow left', [
    { x: hx - rx * .6, y: headY - ry * .28, out: [hx - rx * .42, headY - ry * .4] },
    { x: hx - rx * .18, y: headY - ry * .32, in: [hx - rx * .3, headY - ry * .38] },
  ], brow, 4.5);
  d.stroke('brow-right', 'Head / brow right', [
    { x: hx + rx * .18, y: headY - ry * .32, out: [hx + rx * .3, headY - ry * .38] },
    { x: hx + rx * .6, y: headY - ry * .28, in: [hx + rx * .42, headY - ry * .4] },
  ], brow, 4.5);
  const eyeR = Math.max(4.2, rx * .075);
  eye(d, 'eye-left', 'Head / eye left', hx - rx * .38, headY + ry * .02, eyeR);
  eye(d, 'eye-right', 'Head / eye right', hx + rx * .38, headY + ry * .02, eyeR);
  d.stroke('nose', 'Head / nose', [
    { x: hx + 3, y: headY + ry * .1, out: [hx + 9, headY + ry * .24] },
    { x: hx - 5, y: headY + ry * .32, in: [hx + 4, headY + ry * .34] },
  ], mix(o.skin, '#7a4632', .6), 6);
  const cheek = mix(o.skin, '#e58a6d', .55);
  d.oval('cheek-left', 'Head / cheek shade left', hx - rx * .8, headY + ry * .3, rx * .4, ry * .18, cheek,
    { appearance: { opacity: .12 } });
  d.oval('cheek-right', 'Head / cheek shade right', hx + rx * .4, headY + ry * .3, rx * .4, ry * .18, cheek,
    { appearance: { opacity: .12 } });
  if (o.smile === 'open') {
    d.path('smile', 'Head / open smile', [
      { x: hx - rx * .34, y: headY + ry * .4, out: [hx - rx * .2, headY + ry * .72] },
      { x: hx, y: headY + ry * .76, in: [hx - rx * .12, headY + ry * .76], out: [hx + rx * .12, headY + ry * .76] },
      { x: hx + rx * .34, y: headY + ry * .4, in: [hx + rx * .2, headY + ry * .72] },
    ], '#7a3b2e', { gradient: grad('#9a5240', '#5d2a20') });
    d.oval('tongue', 'Head / tongue', hx - rx * .12, headY + ry * .6, rx * .24, ry * .1, '#c08a7a',
      { appearance: { opacity: .35 } });
  } else {
    const dip = o.smile === 'gentle' ? .05 : .09;
    d.stroke('smile', 'Head / smile', [
      { x: hx - rx * .27, y: headY + ry * .46, out: [hx - rx * .14, headY + ry * (.46 + dip)] },
      { x: hx, y: headY + ry * (.47 + dip), in: [hx - rx * .1, headY + ry * (.47 + dip)], out: [hx + rx * .1, headY + ry * (.47 + dip)] },
      { x: hx + rx * .27, y: headY + ry * .46, in: [hx + rx * .14, headY + ry * (.46 + dip)] },
    ], '#6e4230', 4);
  }

  return {
    head: [hx, headY], headRx: rx, headRy: ry, shoulderL, shoulderR,
    handL: o.armL.hand, handR: o.armR.hand, hipL, hipR,
    footL: o.legL.foot, footR: o.legR.foot,
  };
}

/** Plus-shaped cross (medical badge / wall sign), centred on (cx, cy). */
function cross(d: DrawingLike, id: string, name: string, cx: number, cy: number, s: number, fill: string) {
  const t = s * .34;
  d.poly(id, name, [
    [cx - t / 2, cy - s / 2], [cx + t / 2, cy - s / 2], [cx + t / 2, cy - t / 2],
    [cx + s / 2, cy - t / 2], [cx + s / 2, cy + t / 2], [cx + t / 2, cy + t / 2],
    [cx + t / 2, cy + s / 2], [cx - t / 2, cy + s / 2], [cx - t / 2, cy + t / 2],
    [cx - s / 2, cy + t / 2], [cx - s / 2, cy - t / 2], [cx - t / 2, cy - t / 2],
  ], fill, { gradient: grad(mix(fill, '#ffffff', .4), mix(fill, '#102433', .25)) });
}

/** Woman walking in a sari-like drape, flower basket on one arm. */
function woman(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / garden path', '#93b47c', 805);
  d.shadow(290, 850, 440, 42);
  blob(d, 'bush-left', 'Backdrop / bush left', 148, 752, 98, '#6f9a5e',
    { gradient: grad('#a8c98e', '#4f7a44', 120) });
  blob(d, 'bush-right', 'Backdrop / bush right', 868, 738, 108, '#67915a',
    { gradient: grad('#9fc487', '#476f3e', 60) });
  const f = figure(d, {
    cx: 470, headY: 222, headRx: 84, headRy: 97, skin: '#b87a52', hair: '#2e2019',
    hairStyle: 'long', shoulderY: 352, hipY: 598, shoulderHalf: 112, hipHalf: 80, lean: 14,
    torso: a.dark, sleeve: a.dark, sleeveLen: .52, legs: a.dark, shoe: '#7a4a32',
    armL: { elbow: [332, 492], hand: [298, 606] },
    armR: { elbow: [612, 478], hand: [642, 578] },
    legL: { knee: [418, 716], foot: [382, 822] },
    legR: { knee: [548, 712], foot: [602, 818] },
  });
  // Sari skirt with a walking flare, gold hem, diagonal sash, pleats.
  d.path('sari-skirt', 'Sari drape / skirt', [
    { x: 392, y: 582, out: [352, 700] },
    { x: 326, y: 824, in: [336, 772] },
    { x: 452, y: 836, out: [512, 812] },
    { x: 612, y: 820, in: [566, 800], out: [606, 700] },
    { x: 552, y: 582, in: [566, 660] },
  ], a.base, { gradient: grad(a.light, a.dark, 100) });
  d.poly('sari-hem', 'Sari drape / gold hem',
    [[330, 792], [610, 788], [612, 820], [452, 836], [326, 824]], '#e3b65c',
    { gradient: grad('#f7dc9a', '#b98a34', 95) });
  d.poly('sari-sash', 'Torso / sash',
    [[566, 338], [618, 372], [428, 600], [372, 566]], a.base,
    { gradient: grad(a.light, a.base, 120) });
  d.poly('sari-sash-border', 'Torso / sash border',
    [[618, 372], [632, 388], [444, 612], [428, 600]], '#e3b65c',
    { gradient: grad('#f7dc9a', '#b98a34', 120) });
  d.stroke('sari-pleat-1', 'Sari drape / pleat 1',
    [{ x: 452, y: 606, out: [438, 700] }, { x: 430, y: 796, in: [434, 740] }], a.dark, 7);
  d.stroke('sari-pleat-2', 'Sari drape / pleat 2',
    [{ x: 502, y: 606, out: [508, 700] }, { x: 520, y: 792, in: [514, 740] }], a.dark, 7);
  d.oval('bindi', 'Head / bindi', f.head[0] - 7, f.head[1] - 44, 14, 14, '#8c2f39',
    { gradient: grad('#c4555f', '#6e2129') });
  d.oval('bangle', 'Arm / right bangle', f.handR[0] - 30, f.handR[1] - 44, 60, 60, 'none',
    { stroke: '#e3b65c', width: 9 });
  // Woven basket of flowers hanging from the right hand.
  blob(d, 'basket-flowers', 'Basket / flowers', 646, 596, 52, '#e58aa5',
    { gradient: grad('#f6c3d4', '#c25f83', 115) });
  d.poly('basket-body', 'Basket / body',
    [[584, 612], [708, 612], [686, 700], [606, 700]], '#b07a45',
    { gradient: grad('#d3a468', '#7d5527', 95) });
  d.box('basket-rim', 'Basket / rim', 576, 598, 140, 24, 11, '#8a5f33',
    { gradient: grad('#bd8d55', '#65431f') });
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 3 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Sari drape', minPaths: 4 }, { name: 'Basket', minPaths: 3 },
  ];
}

/** Child with big-head proportions, backpack, book and a striped ball. */
function child(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / playground', '#a9c47e', 810);
  d.shadow(280, 850, 450, 42);
  spark(d, 'sun-spark', 'Backdrop / sun sparkle', 138, 148, 44);
  blob(d, 'bush-right', 'Backdrop / bush', 852, 724, 112, '#6f9a5e',
    { gradient: grad('#a8c98e', '#4f7a44', 65) });
  d.stroke('grass-1', 'Backdrop / grass tuft', [
    { x: 168, y: 848, out: [156, 800] }, { x: 146, y: 768, in: [150, 806] },
  ], '#5d8a4c', 9);
  d.box('backpack', 'Backpack', 548, 452, 126, 198, 44, '#d96b4f',
    { gradient: grad('#f0946f', '#a8482f', 105) });
  const f = figure(d, {
    cx: 452, headY: 298, headRx: 102, headRy: 108, skin: '#d29a6b', hair: '#3a2a20',
    hairStyle: 'ponytail', shoulderY: 442, hipY: 622, shoulderHalf: 98, hipHalf: 72, lean: 8,
    torso: a.base, sleeve: a.dark, sleeveLen: .5, legs: '#d29a6b', shoe: '#d9534f',
    armW: 42, legW: 56, smile: 'open',
    armL: { elbow: [318, 556], hand: [362, 648] },
    armR: { elbow: [598, 540], hand: [646, 448] },
    legL: { knee: [402, 726], foot: [372, 822] },
    legR: { knee: [512, 722], foot: [556, 822] },
  });
  d.stroke('backpack-strap', 'Torso / backpack strap', [
    { x: f.shoulderR[0] - 16, y: f.shoulderR[1] + 6, out: [520, 540] },
    { x: 452, y: 624, in: [486, 596] },
  ], '#a8482f', 20);
  d.path('shorts', 'Leg / shorts', [
    { x: 376, y: 596, out: [368, 656] }, { x: 388, y: 692 }, { x: 452, y: 668 },
    { x: 520, y: 692 }, { x: 532, y: 596, in: [540, 656] },
  ], a.dark, { gradient: grad(a.base, a.dark, 100) });
  d.poly('shorts-stripe', 'Leg / shorts stripe',
    [[384, 664], [524, 664], [520, 692], [452, 668], [388, 692]], a.light,
    { gradient: grad(mix(a.light, '#ffffff', .4), a.light) });
  // Book tucked against the left hip, striped ball by the right foot.
  d.box('book-cover', 'Book / cover', 282, 606, 108, 140, 12, '#4f7fa8',
    { gradient: grad('#84aecb', '#33597c', 110) });
  d.box('book-pages', 'Book / pages', 296, 618, 86, 116, 8, '#f6efdd',
    { gradient: grad('#fffaf0', '#ddd0ae') });
  d.box('book-spine', 'Book / spine', 282, 606, 20, 140, 9, '#33597c',
    { gradient: grad('#5d8ab0', '#26455f', 0) });
  d.oval('ball', 'Ball', 618, 692, 158, 158, '#e2574c',
    { gradient: grad('#f6a08e', '#b83a30', 120) });
  d.path('ball-stripe', 'Ball / stripe', [
    { x: 624, y: 748, out: [688, 716] }, { x: 772, y: 742, in: [716, 714], out: [776, 782] },
    { x: 760, y: 812, in: [700, 790], out: [648, 800] }, { x: 630, y: 792, in: [622, 770] },
  ], '#f6efdd', { appearance: { opacity: .92 } });
  d.oval('ball-dot', 'Ball / dot', 678, 712, 38, 38, a.light,
    { gradient: grad(mix(a.light, '#ffffff', .5), a.base) });
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 2 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 5 },
    { name: 'Backpack', minPaths: 1 }, { name: 'Book', minPaths: 3 },
    { name: 'Ball', minPaths: 3 },
  ];
}

/** Elderly woman, stooped, grey bun, glasses, shawl and cane by a bench. */
function elderly(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / park path', '#a8b58a', 808);
  d.shadow(300, 850, 420, 42);
  d.box('bench-back', 'Bench / backrest', 96, 540, 308, 28, 12, '#8a5f3d',
    { gradient: grad('#b58557', '#65431f') });
  d.box('bench-seat', 'Bench / seat', 96, 638, 308, 26, 12, '#96683f',
    { gradient: grad('#c1915f', '#6e4a26') });
  d.box('bench-leg-left', 'Bench / leg left', 126, 664, 32, 150, 10, '#5d4630',
    { gradient: grad('#82644a', '#40301f', 0) });
  d.box('bench-leg-right', 'Bench / leg right', 342, 664, 32, 150, 10, '#54402a',
    { gradient: grad('#75593c', '#382a1a', 0) });
  const f = figure(d, {
    cx: 478, headY: 272, headRx: 80, headRy: 92, skin: '#c08a63', hair: '#cfd4d6',
    hairStyle: 'bun', shoulderY: 402, hipY: 612, shoulderHalf: 104, hipHalf: 78, lean: 72,
    torso: a.base, sleeve: a.dark, sleeveLen: .92, legs: a.dark, shoe: '#4a3a30',
    armW: 42, smile: 'gentle',
    armL: { elbow: [372, 540], hand: [392, 648] },
    armR: { elbow: [632, 518], hand: [660, 598] },
    legL: { knee: [436, 720], foot: [418, 822] },
    legR: { knee: [528, 718], foot: [556, 822] },
  });
  d.path('dress-skirt', 'Dress skirt', [
    { x: 404, y: 596, out: [372, 712] }, { x: 356, y: 826, in: [366, 776] },
    { x: 604, y: 826, in: [560, 806], out: [596, 706] }, { x: 556, y: 596, in: [572, 676] },
  ], a.dark, { gradient: grad(a.base, a.dark, 100) });
  d.poly('dress-hem', 'Dress skirt / hem',
    [[360, 792], [600, 792], [604, 826], [356, 826]], a.light,
    { gradient: grad(mix(a.light, '#ffffff', .4), a.light) });
  d.path('shawl', 'Shawl', [
    { x: 448, y: 386, out: [540, 356] }, { x: 646, y: 420, in: [610, 384], out: [620, 520] },
    { x: 520, y: 636, in: [580, 580], out: [452, 580] }, { x: 428, y: 470, in: [424, 420] },
  ], '#e8dcc4', { gradient: grad('#fbf4e2', '#c9b58e', 115) });
  d.poly('shawl-border', 'Shawl / border',
    [[520, 636], [428, 470], [452, 452], [548, 606]], a.light,
    { gradient: grad(mix(a.light, '#ffffff', .4), a.base, 120) });
  // Round glasses, a forehead wrinkle, and the cane in the right hand.
  const gy = f.head[1] + 2;
  d.oval('glasses-left', 'Glasses / lens left', f.head[0] - 40, gy - 21, 42, 42, 'none',
    { stroke: '#4a3a30', width: 4 });
  d.oval('glasses-right', 'Glasses / lens right', f.head[0] + 2, gy - 21, 42, 42, 'none',
    { stroke: '#4a3a30', width: 4 });
  d.stroke('glasses-bridge', 'Glasses / bridge', [
    { x: f.head[0] - 1, y: gy - 8 }, { x: f.head[0] + 4, y: gy - 8 },
  ], '#4a3a30', 4);
  d.stroke('wrinkle', 'Head / forehead wrinkle', [
    { x: f.head[0] - 34, y: f.head[1] - 52, out: [f.head[0], f.head[1] - 60] },
    { x: f.head[0] + 34, y: f.head[1] - 52, in: [f.head[0] + 14, f.head[1] - 58] },
  ], mix('#c08a63', '#7a4632', .5), 5);
  limb(d, 'cane-shaft', 'Cane / shaft', f.handR[0] + 6, f.handR[1] - 6, 694, 838, 17, 13, '#7d5527',
    { gradient: grad('#a87c46', '#5d3f1c', 0) });
  d.stroke('cane-handle', 'Cane / handle', [
    { x: 694, y: 592, out: [700, 548] }, { x: 660, y: 540, in: [688, 538], out: [636, 544] },
    { x: 640, y: 578, in: [634, 562] },
  ], '#5d3f1c', 16);
  d.box('cane-tip', 'Cane / tip', 682, 826, 26, 24, 8, '#3a2f28',
    { gradient: grad('#5d4c40', '#241c16') });
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 2 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Bench', minPaths: 4 }, { name: 'Shawl', minPaths: 2 },
    { name: 'Glasses', minPaths: 3 }, { name: 'Cane', minPaths: 3 },
  ];
}

/** Farmer in a straw hat with sickle and grain basket over field rows. */
function farmer(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / field', '#b59a63', 798);
  d.shadow(290, 850, 440, 42);
  d.poly('field-row-1', 'Field row / 1', [[96, 880], [286, 880], [392, 800], [330, 800]], '#8a6f42',
    { gradient: grad('#a8895a', '#6b5430') });
  d.poly('field-row-2', 'Field row / 2', [[404, 880], [584, 880], [548, 800], [478, 800]], '#967a4a',
    { gradient: grad('#b29464', '#755c34') });
  d.poly('field-row-3', 'Field row / 3', [[700, 880], [908, 880], [716, 800], [640, 800]], '#8a6f42',
    { gradient: grad('#a8895a', '#6b5430') });
  d.stroke('crop-1', 'Backdrop / crop tuft 1', [
    { x: 176, y: 806, out: [150, 748] }, { x: 132, y: 706, in: [142, 756] },
  ], '#c9a44e', 11);
  d.stroke('crop-2', 'Backdrop / crop tuft 2', [
    { x: 828, y: 806, out: [856, 748] }, { x: 878, y: 706, in: [866, 756] },
  ], '#c9a44e', 11);
  const f = figure(d, {
    cx: 472, headY: 238, headRx: 84, headRy: 96, skin: '#9c6540', hair: '#241812',
    hairStyle: 'sides', shoulderY: 368, hipY: 600, shoulderHalf: 118, hipHalf: 82, lean: 10,
    torso: a.base, sleeve: a.dark, sleeveLen: .45, legs: '#e6dcc4', shoe: '#7a4a32',
    armL: { elbow: [332, 506], hand: [302, 602] },
    armR: { elbow: [618, 498], hand: [668, 584] },
    legL: { knee: [424, 718], foot: [398, 822] },
    legR: { knee: [534, 716], foot: [566, 822] },
  });
  // Straw hat, shoulder towel, moustache.
  d.oval('hat-brim', 'Hat / brim', f.head[0] - 108, f.head[1] - 62, 216, 38, '#e0bd76',
    { gradient: grad('#f4dc9e', '#b98f42', 95) });
  d.path('hat-crown', 'Hat / crown', [
    { x: f.head[0] - 56, y: f.head[1] - 46, out: [f.head[0] - 54, f.head[1] - 96] },
    { x: f.head[0], y: f.head[1] - 104, in: [f.head[0] - 28, f.head[1] - 108], out: [f.head[0] + 28, f.head[1] - 108] },
    { x: f.head[0] + 56, y: f.head[1] - 46, in: [f.head[0] + 54, f.head[1] - 96] },
  ], '#e8c984', { gradient: grad('#f7e3aa', '#c49c4c', 110) });
  d.poly('hat-band', 'Hat / band',
    [[f.head[0] - 56, f.head[1] - 56], [f.head[0] + 56, f.head[1] - 56],
     [f.head[0] + 57, f.head[1] - 40], [f.head[0] - 57, f.head[1] - 40]], a.dark,
    { gradient: grad(a.base, a.dark) });
  d.poly('towel', 'Torso / shoulder towel',
    [[372, 352], [428, 338], [448, 520], [392, 536]], '#f2ead6',
    { gradient: grad('#fffaf0', '#d8c9a4', 100) });
  d.stroke('moustache', 'Head / moustache', [
    { x: f.head[0] - 23, y: f.head[1] + 27, out: [f.head[0] - 9, f.head[1] + 21] },
    { x: f.head[0], y: f.head[1] + 26, in: [f.head[0] - 4, f.head[1] + 23], out: [f.head[0] + 4, f.head[1] + 23] },
    { x: f.head[0] + 23, y: f.head[1] + 27, in: [f.head[0] + 9, f.head[1] + 21] },
  ], '#241812', 7);
  // Sickle raised in the right hand; grain basket at the left foot.
  limb(d, 'sickle-handle', 'Sickle / handle', f.handR[0] - 8, f.handR[1] + 26, f.handR[0] + 34, f.handR[1] - 52,
    20, 16, '#7d5527', { gradient: grad('#a87c46', '#5d3f1c', 0) });
  d.path('sickle-blade', 'Sickle / blade', [
    { x: f.handR[0] + 30, y: f.handR[1] - 48, out: [f.handR[0] + 118, f.handR[1] - 128] },
    { x: f.handR[0] + 168, y: f.handR[1] - 34, in: [f.handR[0] + 158, f.handR[1] - 96], out: [f.handR[0] + 120, f.handR[1] - 44] },
    { x: f.handR[0] + 52, y: f.handR[1] - 26, in: [f.handR[0] + 84, f.handR[1] - 30] },
  ], '#c7d2d9', { gradient: grad('#f2f7fa', '#8fa5b2', 120) });
  blob(d, 'basket-grain', 'Basket / grain', 238, 742, 56, '#e3b65c',
    { gradient: grad('#f7dc9a', '#b98a34', 115) });
  d.poly('basket-body', 'Basket / body',
    [[168, 758], [308, 758], [286, 846], [190, 846]], '#a87c46',
    { gradient: grad('#cfa76a', '#755c34', 95) });
  d.box('basket-rim', 'Basket / rim', 160, 744, 156, 26, 12, '#7d5527',
    { gradient: grad('#a87c46', '#5d3f1c') });
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 2 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Field row', minPaths: 3 }, { name: 'Hat', minPaths: 3 },
    { name: 'Sickle', minPaths: 2 }, { name: 'Basket', minPaths: 3 },
  ];
}

/** Doctor in a white coat with stethoscope, cross badge and clipboard. */
function doctor(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / clinic floor', '#b9c8cc', 812);
  d.shadow(290, 850, 440, 42);
  d.oval('sign-disc', 'Backdrop / wall sign disc', 748, 128, 132, 132, '#f4f6f7',
    { gradient: grad('#ffffff', '#c9d6da', 120) });
  cross(d, 'sign-cross', 'Backdrop / wall sign cross', 814, 194, 76, '#c6453f');
  figure(d, {
    cx: 472, headY: 224, headRx: 84, headRy: 97, skin: '#c68863', hair: '#33241b',
    hairStyle: 'short', shoulderY: 354, hipY: 600, shoulderHalf: 116, hipHalf: 82, lean: 6,
    torso: '#f4f6f7', sleeve: '#eef2f3', sleeveLen: .95, legs: '#3d4c63', shoe: '#2c3444',
    armL: { elbow: [336, 518], hand: [368, 622] },
    armR: { elbow: [616, 500], hand: [646, 408] },
    legL: { knee: [428, 718], foot: [406, 822] },
    legR: { knee: [528, 718], foot: [554, 822] },
  });
  // Coat: accent shirt V, lapels, skirt with centre slit, pocket, button.
  d.poly('shirt-v', 'Torso / shirt', [[436, 340], [520, 340], [478, 470]], a.base,
    { gradient: grad(a.light, a.base, 100) });
  d.poly('lapel-left', 'Torso / coat lapel left',
    [[436, 340], [478, 470], [446, 520], [402, 386]], '#e2e9eb',
    { gradient: grad('#ffffff', '#bccdd2', 110) });
  d.poly('lapel-right', 'Torso / coat lapel right',
    [[520, 340], [478, 470], [512, 520], [556, 386]], '#dbe4e7',
    { gradient: grad('#f4f8f9', '#aebfc6', 70) });
  d.path('coat-skirt', 'Torso / coat skirt', [
    { x: 392, y: 584 }, { x: 384, y: 742, out: [420, 756] }, { x: 468, y: 750 },
    { x: 478, y: 640 }, { x: 490, y: 750 }, { x: 574, y: 742, in: [540, 756] }, { x: 564, y: 584 },
  ], '#eef2f3', { gradient: grad('#ffffff', '#c2d0d5', 95) });
  d.box('coat-pocket', 'Torso / coat pocket', 508, 556, 58, 48, 8, '#dbe4e7',
    { gradient: grad('#f4f8f9', '#aebfc6') });
  d.oval('coat-button', 'Torso / coat button', 468, 528, 20, 20, '#8fa5b2',
    { gradient: grad('#d5e2e8', '#6b828f') });
  // Stethoscope looped round the neck, chestpiece on the coat.
  d.stroke('stethoscope-tube', 'Stethoscope / tube', [
    { x: 432, y: 344, out: [424, 448] }, { x: 478, y: 502, in: [440, 500], out: [516, 500] },
    { x: 530, y: 436, in: [532, 474] },
  ], '#37424e', 15);
  d.oval('stethoscope-chestpiece', 'Stethoscope / chestpiece', 504, 424, 56, 56, '#aebfc6',
    { gradient: grad('#e8f1f4', '#7d95a1', 120) });
  d.oval('stethoscope-diaphragm', 'Stethoscope / diaphragm', 518, 438, 28, 28, '#37424e',
    { gradient: grad('#5d6d7a', '#232c34') });
  d.oval('badge-disc', 'Cross badge / disc', 398, 452, 56, 56, '#ffffff',
    { gradient: grad('#ffffff', '#d5e2e8', 120) });
  cross(d, 'badge-cross', 'Cross badge / cross', 426, 480, 36, '#c6453f');
  // Clipboard held against the left side (ruled lines only, no letters).
  d.box('clipboard-board', 'Clipboard / board', 272, 566, 128, 172, 14, '#a87c46',
    { gradient: grad('#cfa76a', '#7d5527', 105) });
  d.box('clipboard-paper', 'Clipboard / paper', 286, 584, 100, 140, 8, '#fbf7ec',
    { gradient: grad('#ffffff', '#e3d9bd') });
  d.stroke('clipboard-lines', 'Clipboard / ruled lines', [
    { x: 302, y: 622 }, { x: 370, y: 622 }, { x: 370, y: 652 }, { x: 302, y: 652 },
    { x: 302, y: 682 }, { x: 358, y: 682 },
  ], '#9db4bd', 7);
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 6 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Stethoscope', minPaths: 3 }, { name: 'Cross badge', minPaths: 2 },
    { name: 'Clipboard', minPaths: 3 },
  ];
}

/** Teacher pointing at a chalk board, book in the other hand. */
function teacher(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / classroom floor', '#c2b299', 812);
  d.shadow(170, 850, 420, 42);
  d.box('board-frame', 'Board / frame', 540, 136, 392, 436, 18, '#8a5f3d',
    { gradient: grad('#b58557', '#65431f', 105) });
  d.box('board-face', 'Board / face', 562, 158, 348, 392, 10, '#2f5d50',
    { gradient: grad('#4a7d6c', '#1f4238', 115) });
  d.stroke('board-line-1', 'Board / chalk line 1', [{ x: 606, y: 232 }, { x: 806, y: 232 }], '#e8f2ec', 8);
  d.stroke('board-line-2', 'Board / chalk line 2', [{ x: 606, y: 282 }, { x: 756, y: 282 }], '#d7e8de', 8);
  d.stroke('board-line-3', 'Board / chalk line 3', [{ x: 606, y: 332 }, { x: 826, y: 332 }], '#e8f2ec', 8);
  d.oval('board-diagram', 'Board / chalk diagram', 640, 392, 118, 118, 'none',
    { stroke: '#f2e3b3', width: 8 });
  d.box('board-tray', 'Board / chalk tray', 576, 552, 320, 20, 9, '#75502f',
    { gradient: grad('#a87c46', '#54381c') });
  d.box('board-chalk', 'Board / chalk stick', 800, 538, 52, 14, 7, '#ffffff',
    { gradient: grad('#ffffff', '#d9d9d9') });
  const f = figure(d, {
    cx: 362, headY: 230, headRx: 84, headRy: 97, skin: '#a96f47', hair: '#2a1d15',
    hairStyle: 'bun', shoulderY: 360, hipY: 602, shoulderHalf: 112, hipHalf: 80, lean: 10,
    torso: a.base, sleeve: a.dark, sleeveLen: .82, legs: '#f0e6d2', shoe: '#5d4630',
    armL: { elbow: [232, 518], hand: [300, 618] },
    armR: { elbow: [522, 428], hand: [638, 362] },
    legL: { knee: [320, 720], foot: [296, 822] },
    legR: { knee: [416, 718], foot: [446, 822] },
  });
  d.poly('dupatta', 'Torso / dupatta sash',
    [[452, 346], [500, 380], [318, 604], [268, 568]], a.light,
    { gradient: grad(mix(a.light, '#ffffff', .35), a.light, 120) });
  limb(d, 'pointer', 'Pointer / stick', f.handR[0] - 14, f.handR[1] + 10, 742, 306, 15, 9, '#a87c46',
    { gradient: grad('#cfa76a', '#7d5527', 0) });
  spark(d, 'pointer-spark', 'Pointer / chalk sparkle', 756, 300, 30, '#f2e3b3');
  d.box('book-cover', 'Book / cover', 222, 592, 112, 146, 12, a.dark,
    { gradient: grad(a.base, a.dark, 110) });
  d.box('book-pages', 'Book / pages', 238, 604, 88, 122, 8, '#f6efdd',
    { gradient: grad('#fffaf0', '#ddd0ae') });
  d.box('book-spine', 'Book / spine', 222, 592, 22, 146, 10, mix(a.dark, '#102433', .3),
    { gradient: grad(a.dark, mix(a.dark, '#102433', .45), 0) });
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 2 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Board', minPaths: 7 }, { name: 'Book', minPaths: 3 },
    { name: 'Pointer', minPaths: 2 },
  ];
}

/** Fisherman with rod, caught fish, net bundle and a boat behind. */
function fisherman(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / water', '#5f96ad', 792);
  d.shadow(280, 850, 440, 42);
  d.stroke('wave-1', 'Backdrop / wave crest', [
    { x: 120, y: 842, out: [200, 818] }, { x: 300, y: 842, in: [240, 818], out: [360, 866] },
    { x: 470, y: 842, in: [420, 866] },
  ], '#dff0f6', 10);
  d.path('boat-hull', 'Boat / hull', [
    { x: 628, y: 686, out: [700, 700] }, { x: 934, y: 686, in: [860, 700], out: [902, 740] },
    { x: 872, y: 782, in: [820, 792] }, { x: 692, y: 782, in: [656, 750] },
  ], '#8a5f3d', { gradient: grad('#b58557', '#5d3f1c', 95) });
  d.poly('boat-rim', 'Boat / rim', [[620, 668], [942, 668], [934, 692], [628, 692]], '#65431f',
    { gradient: grad('#8a5f3d', '#46300f') });
  limb(d, 'boat-mast', 'Boat / mast', 792, 676, 792, 428, 17, 13, '#75502f',
    { gradient: grad('#a87c46', '#54381c', 0) });
  const f = figure(d, {
    cx: 452, headY: 240, headRx: 84, headRy: 96, skin: '#8f5a38', hair: '#20150f',
    hairStyle: 'sides', shoulderY: 370, hipY: 602, shoulderHalf: 118, hipHalf: 82, lean: 8,
    torso: a.base, sleeve: a.dark, sleeveLen: .48, legs: '#6b7c8c', shoe: '#5d4630',
    armL: { elbow: [318, 518], hand: [394, 600] },
    armR: { elbow: [592, 478], hand: [650, 386] },
    legL: { knee: [408, 718], foot: [382, 822] },
    legR: { knee: [516, 716], foot: [548, 822] },
  });
  // Cap, open vest panels, beard.
  d.path('cap-dome', 'Cap / dome', [
    { x: f.head[0] - 56, y: f.head[1] - 42, out: [f.head[0] - 54, f.head[1] - 94] },
    { x: f.head[0], y: f.head[1] - 102, in: [f.head[0] - 29, f.head[1] - 106], out: [f.head[0] + 29, f.head[1] - 106] },
    { x: f.head[0] + 56, y: f.head[1] - 42, in: [f.head[0] + 54, f.head[1] - 94] },
  ], '#c9a44e', { gradient: grad('#e8c984', '#9c7a30', 110) });
  d.oval('cap-brim', 'Cap / brim', f.head[0] - 72, f.head[1] - 54, 144, 28, '#a8843a',
    { gradient: grad('#d9b968', '#7d5f22') });
  d.poly('vest-left', 'Torso / vest left',
    [[368, 362], [438, 392], [446, 602], [372, 602]], '#5d4630',
    { gradient: grad('#82644a', '#40301f', 100) });
  d.poly('vest-right', 'Torso / vest right',
    [[560, 362], [492, 392], [486, 602], [560, 602]], '#54402a',
    { gradient: grad('#75593c', '#382a1a', 80) });
  d.path('beard', 'Head / beard', [
    { x: f.head[0] - 40, y: f.head[1] + 22, out: [f.head[0] - 38, f.head[1] + 64] },
    { x: f.head[0], y: f.head[1] + 78, in: [f.head[0] - 20, f.head[1] + 75], out: [f.head[0] + 20, f.head[1] + 75] },
    { x: f.head[0] + 40, y: f.head[1] + 22, in: [f.head[0] + 38, f.head[1] + 64], out: [f.head[0] + 26, f.head[1] + 39] },
    { x: f.head[0], y: f.head[1] + 42, in: [f.head[0] + 14, f.head[1] + 45], out: [f.head[0] - 14, f.head[1] + 45] },
    { x: f.head[0] - 26, y: f.head[1] + 39, in: [f.head[0] - 31, f.head[1] + 34] },
  ], '#20150f', { gradient: grad('#453126', '#150d08', 110) });
  // Rod from both hands to the upper right, line and fish dangling.
  limb(d, 'rod', 'Fishing rod / rod', 352, 642, 884, 176, 13, 6, '#8a6a42',
    { gradient: grad('#b8935a', '#654a26', 0) });
  d.stroke('rod-line', 'Fishing rod / line', [
    { x: 884, y: 176, out: [862, 300] }, { x: 848, y: 424, in: [850, 350] },
  ], '#e8f2f6', 5);
  d.path('fish-body', 'Fish / body', [
    { x: 848, y: 424, out: [892, 452] }, { x: 896, y: 522, in: [900, 486], out: [862, 520] },
    { x: 848, y: 560, out: [834, 520] }, { x: 802, y: 522, in: [798, 486], out: [806, 452] },
    { x: 848, y: 424, in: [826, 438] },
  ], '#9fc4d4', { gradient: grad('#d9edf4', '#5f8fa8', 115) });
  d.oval('fish-eye', 'Fish / eye', 836, 458, 18, 18, '#22303a',
    { gradient: grad('#5d7482', '#141f26') });
  // Net bundle pooled at the left foot.
  blob(d, 'net-bundle', 'Net / bundle', 240, 786, 84, '#d9e6da',
    { gradient: grad('#f2f7f0', '#9db4a2', 115), appearance: { opacity: .8 } });
  d.stroke('net-mesh', 'Net / mesh', [
    { x: 176, y: 748 }, { x: 306, y: 822 }, { x: 306, y: 748 }, { x: 176, y: 822 },
  ], '#7d9684', 6);
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 2 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Boat', minPaths: 3 }, { name: 'Cap', minPaths: 2 },
    { name: 'Fishing rod', minPaths: 2 }, { name: 'Fish', minPaths: 2 },
    { name: 'Net', minPaths: 2 },
  ];
}

/** Construction worker: helmet, hi-vis vest, wrench, scaffold and cone. */
function worker(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / site gravel', '#b8a88f', 808);
  d.shadow(290, 850, 440, 42);
  limb(d, 'scaffold-pole-1', 'Scaffold / pole 1', 150, 820, 150, 300, 20, 20, '#8fa5b2',
    { gradient: grad('#c3d2da', '#647c89', 0) });
  limb(d, 'scaffold-pole-2', 'Scaffold / pole 2', 322, 820, 322, 300, 20, 20, '#8499a6',
    { gradient: grad('#b4c6d0', '#576e7a', 0) });
  d.box('scaffold-plank', 'Scaffold / plank', 118, 428, 238, 26, 10, '#a87c46',
    { gradient: grad('#cfa76a', '#7d5527') });
  d.path('cone-body', 'Cone / body', [
    { x: 796, y: 652, out: [780, 742] }, { x: 756, y: 842 }, { x: 892, y: 842 },
    { x: 852, y: 742, in: [868, 742] },
  ], '#e06a3b', { gradient: grad('#f49a6b', '#b44a24', 105) });
  d.poly('cone-stripe', 'Cone / stripe',
    [[782, 734], [866, 734], [880, 786], [768, 786]], '#f6efdd',
    { gradient: grad('#fffaf0', '#ddd0ae') });
  const f = figure(d, {
    cx: 502, headY: 236, headRx: 84, headRy: 96, skin: '#b57a52', hair: '#2a1d15',
    hairStyle: 'sides', shoulderY: 366, hipY: 600, shoulderHalf: 120, hipHalf: 84, lean: 6,
    torso: '#7d8a99', sleeve: '#677583', sleeveLen: .72, legs: '#46566e', shoe: '#3a2f28',
    armL: { elbow: [368, 512], hand: [332, 614] },
    armR: { elbow: [652, 498], hand: [706, 588] },
    legL: { knee: [456, 718], foot: [428, 822] },
    legR: { knee: [562, 716], foot: [594, 822] },
  });
  // Hard hat with ridge and brim.
  d.path('helmet-dome', 'Helmet / dome', [
    { x: f.head[0] - 58, y: f.head[1] - 38, out: [f.head[0] - 57, f.head[1] - 98] },
    { x: f.head[0], y: f.head[1] - 108, in: [f.head[0] - 31, f.head[1] - 111], out: [f.head[0] + 31, f.head[1] - 111] },
    { x: f.head[0] + 58, y: f.head[1] - 38, in: [f.head[0] + 57, f.head[1] - 98] },
  ], '#f2b83b', { gradient: grad('#ffd97a', '#c98f1d', 115) });
  d.poly('helmet-ridge', 'Helmet / ridge',
    [[f.head[0] - 11, f.head[1] - 106], [f.head[0] + 11, f.head[1] - 106],
     [f.head[0] + 14, f.head[1] - 42], [f.head[0] - 14, f.head[1] - 42]], '#e0a52c',
    { gradient: grad('#f7cd66', '#b57f16', 0) });
  d.oval('helmet-brim', 'Helmet / brim', f.head[0] - 76, f.head[1] - 52, 152, 30, '#e8ac2e',
    { gradient: grad('#f9d976', '#b57f16') });
  // Hi-vis vest in the accent colour with a reflective band, tool belt.
  d.poly('vest-left', 'Torso / vest left',
    [[400, 360], [486, 394], [490, 602], [406, 602]], a.base,
    { gradient: grad(a.light, a.base, 100) });
  d.poly('vest-right', 'Torso / vest right',
    [[612, 360], [528, 394], [524, 602], [608, 602]], a.base,
    { gradient: grad(a.light, a.dark, 80) });
  d.poly('vest-stripe', 'Torso / reflective stripe',
    [[404, 508], [610, 508], [608, 546], [406, 546]], '#e8e4d2',
    { gradient: grad('#ffffff', '#c9c2a4'), appearance: { opacity: .92 } });
  d.box('tool-belt', 'Torso / tool belt', 404, 596, 206, 34, 12, '#5d4630',
    { gradient: grad('#82644a', '#40301f') });
  // Wrench in the gloved right hand.
  limb(d, 'wrench-handle', 'Wrench / handle', f.handR[0] - 16, f.handR[1] + 34, f.handR[0] + 52, f.handR[1] - 62,
    22, 18, '#aebfc6', { gradient: grad('#e8f1f4', '#7d95a1', 0) });
  d.path('wrench-head', 'Wrench / head', [
    { x: f.handR[0] + 44, y: f.handR[1] - 56, out: [f.handR[0] + 40, f.handR[1] - 112] },
    { x: f.handR[0] + 96, y: f.handR[1] - 128, in: [f.handR[0] + 66, f.handR[1] - 132], out: [f.handR[0] + 82, f.handR[1] - 104] },
    { x: f.handR[0] + 72, y: f.handR[1] - 82, in: [f.handR[0] + 78, f.handR[1] - 94], out: [f.handR[0] + 96, f.handR[1] - 70] },
    { x: f.handR[0] + 104, y: f.handR[1] - 44, in: [f.handR[0] + 104, f.handR[1] - 60], out: [f.handR[0] + 84, f.handR[1] - 30] },
    { x: f.handR[0] + 62, y: f.handR[1] - 40, in: [f.handR[0] + 74, f.handR[1] - 34] },
  ], '#c7d2d9', { gradient: grad('#f2f7fa', '#8fa5b2', 120) });
  d.oval('glove', 'Arm / right glove', f.handR[0] - 28, f.handR[1] - 30, 56, 62, '#c9853f',
    { gradient: grad('#e8b06b', '#9c6224', 110) });
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 4 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Scaffold', minPaths: 3 }, { name: 'Cone', minPaths: 2 },
    { name: 'Helmet', minPaths: 3 }, { name: 'Wrench', minPaths: 2 },
  ];
}

/** Scientist with wild hair, forehead goggles and a bubbling flask. */
function scientist(d: DrawingLike): Parts {
  const a = d.brief.accent;
  ground(d, 'Ground / lab floor', '#b7c4c9', 812);
  d.shadow(290, 850, 440, 42);
  d.box('shelf-board', 'Shelf / board', 96, 330, 248, 22, 9, '#8a5f3d',
    { gradient: grad('#b58557', '#65431f') });
  d.path('shelf-flask', 'Shelf / flask', [
    { x: 150, y: 196 }, { x: 182, y: 196 }, { x: 182, y: 252, out: [214, 282] },
    { x: 222, y: 330 }, { x: 110, y: 330 }, { x: 150, y: 252, in: [118, 282] },
  ], '#a8d4c8', { gradient: grad('#d9f2e8', '#6ba894', 110), appearance: { opacity: .85 } });
  const f = figure(d, {
    cx: 492, headY: 240, headRx: 84, headRy: 97, skin: '#d9a878', hair: '#6b5a4a',
    hairStyle: 'wild', shoulderY: 370, hipY: 602, shoulderHalf: 114, hipHalf: 82, lean: 8,
    torso: '#f4f6f7', sleeve: '#eef2f3', sleeveLen: .95, legs: '#4a4238', shoe: '#33291f',
    armL: { elbow: [356, 520], hand: [408, 614] },
    armR: { elbow: [644, 458], hand: [688, 356] },
    legL: { knee: [448, 720], foot: [424, 822] },
    legR: { knee: [548, 718], foot: [576, 822] },
  });
  // Goggles pushed up on the forehead, under the wild hairline.
  d.stroke('goggles-strap', 'Goggles / strap', [
    { x: f.head[0] - 84, y: f.head[1] - 58, out: [f.head[0], f.head[1] - 78] },
    { x: f.head[0] + 84, y: f.head[1] - 58, in: [f.head[0] + 40, f.head[1] - 74] },
  ], '#37424e', 13);
  d.box('goggles-lens', 'Goggles / lens', f.head[0] - 68, f.head[1] - 92, 136, 52, 24, '#bfe0ea',
    { gradient: grad('#eaf7fb', '#7fb4c9', 115), appearance: { opacity: .88 } });
  // Lab coat over an accent shirt.
  d.poly('shirt-v', 'Torso / shirt', [[458, 356], [542, 356], [500, 486]], a.base,
    { gradient: grad(a.light, a.base, 100) });
  d.poly('lapel-left', 'Torso / coat lapel left',
    [[458, 356], [500, 486], [468, 536], [424, 400]], '#e2e9eb',
    { gradient: grad('#ffffff', '#bccdd2', 110) });
  d.poly('lapel-right', 'Torso / coat lapel right',
    [[542, 356], [500, 486], [534, 536], [578, 400]], '#dbe4e7',
    { gradient: grad('#f4f8f9', '#aebfc6', 70) });
  d.path('coat-skirt', 'Torso / coat skirt', [
    { x: 414, y: 586 }, { x: 406, y: 744, out: [442, 758] }, { x: 490, y: 752 },
    { x: 500, y: 642 }, { x: 512, y: 752 }, { x: 596, y: 744, in: [562, 758] }, { x: 586, y: 586 },
  ], '#eef2f3', { gradient: grad('#ffffff', '#c2d0d5', 95) });
  // Erlenmeyer flask raised in the right hand, liquid and bubbles inside.
  const fx = f.handR[0] + 26;
  d.path('flask-body', 'Flask / body', [
    { x: fx - 24, y: 196 }, { x: fx + 24, y: 196 }, { x: fx + 24, y: 262, out: [fx + 78, 300] },
    { x: fx + 92, y: 356 }, { x: fx - 92, y: 356 }, { x: fx - 24, y: 262, in: [fx - 78, 300] },
  ], '#cfe8f0', { gradient: grad('#eef9fc', '#93c2d4', 110), appearance: { opacity: .82 } });
  d.path('flask-liquid', 'Flask / liquid', [
    { x: fx - 58, y: 300, out: [fx - 20, 286] }, { x: fx + 58, y: 300, in: [fx + 20, 286], out: [fx + 76, 326] },
    { x: fx + 84, y: 350 }, { x: fx - 84, y: 350 }, { x: fx - 76, y: 326, in: [fx - 66, 312] },
  ], a.base, { gradient: grad(a.light, a.dark, 95) });
  d.box('flask-rim', 'Flask / rim', fx - 32, 182, 64, 20, 9, '#a8ccd9',
    { gradient: grad('#e2f2f7', '#7fa9ba') });
  d.oval('flask-bubble', 'Flask / bubble', fx - 16, 312, 30, 30, '#ffffff',
    { appearance: { opacity: .75 } });
  // Test tube in the left hand.
  d.box('tube-glass', 'Test tube / glass', f.handL[0] - 20, f.handL[1] - 118, 42, 128, 20, '#cfe8f0',
    { gradient: grad('#eef9fc', '#93c2d4', 0), appearance: { opacity: .85 } });
  d.box('tube-liquid', 'Test tube / liquid', f.handL[0] - 14, f.handL[1] - 52, 30, 56, 14, '#e58aa5',
    { gradient: grad('#f6c3d4', '#c25f83') });
  return [
    { name: 'Head', minPaths: 10 }, { name: 'Torso', minPaths: 5 },
    { name: 'Arm', minPaths: 5 }, { name: 'Leg', minPaths: 4 },
    { name: 'Shelf', minPaths: 2 }, { name: 'Goggles', minPaths: 2 },
    { name: 'Flask', minPaths: 4 }, { name: 'Test tube', minPaths: 2 },
  ];
}

export const peopleBuilders: Record<string, Builder> = {
  woman, child, elderly, farmer, doctor, teacher, fisherman, worker, scientist,
};
