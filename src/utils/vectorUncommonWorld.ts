import { blob, limb, tube, eye, spark, ground, mix, grad, type Builder, type DrawingLike, type Parts } from './vectorBuilderKit';

/** Uncommon world subjects for the offline Vector Forge planner: volcanoes to
 * balance scales. Every builder stages a small layered scene (sky/water/ground
 * hints, depth layers, props) from 24-46 named, editable paths — illustrated,
 * never icon-flat. Deterministic procedural geometry; no AI, no network.
 * Canvas is 1000x1000; deep grading is auto-applied after planning. */

const op = (o: number) => ({ appearance: { opacity: o } });
type Pt = [number, number];

/* ---- shared staging helpers (each call emits the paths noted) ---- */
/** Sun with glow + highlight: 3 paths. */
function sky(d: DrawingLike, x: number, y: number, r: number, c = '#f0bd45') {
  d.oval('sky-glow', 'Sky / sun glow', x - r * 1.7, y - r * 1.7, r * 3.4, r * 3.4, mix(c, '#ffffff', .55), op(.35));
  d.oval('sky-sun', 'Sky / sun', x - r, y - r, r * 2, r * 2, c, { gradient: grad(mix(c, '#ffffff', .55), c, 120) });
  d.oval('sky-sun-hi', 'Sky / sun highlight', x - r * .55, y - r * .62, r * .8, r * .45, '#ffffff', op(.65));
}
/** One soft cloud blob per entry. */
function clouds(d: DrawingLike, list: [number, number, number][], c = '#eef4f8') {
  list.forEach(([x, y, r], i) => blob(d, 'cloud-' + i, 'Sky / cloud ' + (i + 1), x, y, r, c,
    { gradient: grad('#ffffff', mix(c, '#5d768c', .38)), appearance: { opacity: .92 } }));
}
/** One distant bird chevron per entry. */
function birds(d: DrawingLike, list: Pt[], c = '#33475b') {
  list.forEach(([x, y], i) => d.poly('bird-' + i, 'Sky / bird ' + (i + 1),
    [[x - 24, y], [x - 4, y - 13], [x, y - 4], [x + 5, y - 13], [x + 25, y], [x + 4, y + 3], [x, y + 8], [x - 5, y + 3]], c, op(.72)));
}
/** Leafy tree: trunk + two canopy blobs = 3 paths. */
function tree(d: DrawingLike, id: string, x: number, y: number, s: number, c = '#4d9161') {
  limb(d, id + '-trunk', 'Tree / trunk', x, y, x + s * .08, y - s * .85, s * .2, s * .11, '#6d4a33', { gradient: grad('#8a6248', '#54382a') });
  blob(d, id + '-canopy', 'Tree / canopy', x, y - s * 1.28, s * .72, c, { gradient: grad(mix(c, '#ffffff', .38), mix(c, '#102433', .34)) });
  blob(d, id + '-canopy-shade', 'Tree / canopy shade', x + s * .34, y - s * 1.02, s * .44, mix(c, '#102433', .3), op(.75));
}
/** Pine silhouette: 1 path. */
function pine(d: DrawingLike, id: string, x: number, y: number, s: number, c = '#33543e') {
  d.poly(id, 'Pine / tree', [[x, y - s], [x + s * .3, y - s * .58], [x + s * .14, y - s * .58], [x + s * .38, y - s * .2],
    [x + s * .1, y - s * .2], [x + s * .1, y], [x - s * .1, y], [x - s * .1, y - s * .2], [x - s * .38, y - s * .2],
    [x - s * .14, y - s * .58], [x - s * .3, y - s * .58]], c, { gradient: grad(mix(c, '#ffffff', .34), mix(c, '#102433', .3)) });
}
/** Standing person: head, hair, torso, arm, legs = 5 paths. */
function person(d: DrawingLike, id: string, name: string, x: number, y: number, s: number, shirt: string, skin = '#a9714b', pants = '#3c4a63') {
  d.poly(id + '-legs', name + ' / legs', [[x - s * .2, y], [x - s * .16, y - s * .52], [x - s * .02, y - s * .52], [x, y - s * .14],
    [x + s * .05, y - s * .52], [x + s * .2, y - s * .52], [x + s * .24, y], [x + s * .08, y], [x + s * .02, y - s * .3], [x - s * .05, y]], pants,
    { gradient: grad(mix(pants, '#ffffff', .25), mix(pants, '#102433', .3)) });
  d.box(id + '-torso', name + ' / torso', x - s * .27, y - s * 1.08, s * .54, s * .6, s * .16, shirt,
    { gradient: grad(mix(shirt, '#ffffff', .34), mix(shirt, '#102433', .28)) });
  limb(d, id + '-arm', name + ' / arm', x + s * .24, y - s * .98, x + s * .48, y - s * .58, s * .15, s * .11, skin);
  d.oval(id + '-head', name + ' / head', x - s * .21, y - s * 1.56, s * .42, s * .48, skin,
    { gradient: grad(mix(skin, '#ffffff', .3), mix(skin, '#102433', .22), 120) });
  d.path(id + '-hair', name + ' / hair', [{ x: x - s * .23, y: y - s * 1.32 }, { x: x - s * .2, y: y - s * 1.58, out: [x, y - s * 1.72] },
    { x: x + s * .23, y: y - s * 1.34, in: [x + s * .18, y - s * 1.62] }, { x: x + s * .1, y: y - s * 1.42 }, { x: x - s * .08, y: y - s * 1.44 }], '#2c211b');
}
/** Simple crowd figure: head + body = 2 paths. */
function figure(d: DrawingLike, id: string, name: string, x: number, y: number, s: number, shirt: string, skin = '#a9714b') {
  d.box(id + '-body', name + ' / body', x - s * .3, y - s * .72, s * .6, s * .72, s * .2, shirt,
    { gradient: grad(mix(shirt, '#ffffff', .32), mix(shirt, '#102433', .3)) });
  d.oval(id + '-head', name + ' / head', x - s * .22, y - s * 1.18, s * .44, s * .5, skin,
    { gradient: grad(mix(skin, '#ffffff', .3), mix(skin, '#102433', .2), 120) });
}
function rock(d: DrawingLike, id: string, x: number, y: number, w: number, c = '#8b98a3') {
  d.poly(id, 'Rock / stone', [[x - w / 2, y], [x - w * .28, y - w * .42], [x + w * .08, y - w * .55], [x + w / 2, y - w * .18],
    [x + w * .34, y]], c, { gradient: grad(mix(c, '#ffffff', .36), mix(c, '#102433', .32)) });
}
/** One grass tuft per entry. */
function grass(d: DrawingLike, list: Pt[], c = '#5d8a52') {
  list.forEach(([x, y], i) => d.poly('grass-' + i, 'Grass / tuft ' + (i + 1),
    [[x - 16, y], [x - 12, y - 34], [x - 5, y - 8], [x, y - 44], [x + 6, y - 10], [x + 13, y - 36], [x + 17, y]], c,
    { gradient: grad(mix(c, '#ffffff', .35), mix(c, '#102433', .3)) }));
}
/** One wavy water stroke per entry (180 wide). */
function waves(d: DrawingLike, name: string, list: Pt[], c = '#dceef7') {
  list.forEach(([x, y], i) => d.stroke('wave-' + i, name + ' / wave ' + (i + 1),
    [{ x, y, out: [x + 45, y - 15] }, { x: x + 90, y, in: [x + 48, y + 15], out: [x + 132, y - 15] }, { x: x + 180, y }], c, 7));
}
/** Grid of lit windows. */
function windows(d: DrawingLike, id: string, name: string, x: number, y: number, cols: number, rows: number,
  dx: number, dy: number, w: number, h: number, c = '#ffe3a1') {
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++)
    d.box(id + '-' + r + '-' + q, name + ' / window', x + q * dx, y + r * dy, w, h, 4, c,
      { gradient: grad(mix(c, '#ffffff', .4), c), appearance: { opacity: .92 } });
}
/** Toothed gear: rim + hub = 2 paths. */
function gear(d: DrawingLike, id: string, name: string, x: number, y: number, r: number, c: string) {
  const pts: Pt[] = [];
  for (let i = 0; i < 16; i++) { const t = i * Math.PI / 8, rr = i % 2 ? r * .8 : r; pts.push([x + rr * Math.cos(t), y + rr * Math.sin(t)]); }
  d.poly(id, name + ' / rim', pts, c, { gradient: grad(mix(c, '#ffffff', .4), mix(c, '#102433', .34), 120) });
  d.oval(id + '-hub', name + ' / hub', x - r * .3, y - r * .3, r * .6, r * .6, mix(c, '#102433', .42));
}
/** Spoked wheel: tyre, hub, two spoke strokes = 4 paths. */
function wheel(d: DrawingLike, id: string, name: string, x: number, y: number, r: number) {
  d.oval(id + '-tyre', name + ' / tyre', x - r, y - r, r * 2, r * 2, 'none', { stroke: '#2c3440', width: Math.max(9, r * .2) });
  d.stroke(id + '-spokes-a', name + ' / spokes', [{ x: x - r * .86, y }, { x: x + r * .86, y }], '#7d8b99', 6);
  d.stroke(id + '-spokes-b', name + ' / spokes upright', [{ x, y: y - r * .86 }, { x, y: y + r * .86 }], '#7d8b99', 6);
  d.oval(id + '-hub', name + ' / hub', x - r * .18, y - r * .18, r * .36, r * .36, '#54626f',
    { gradient: grad('#aebbc6', '#54626f', 120) });
}
/** Fish: body, tail, eye dot = 3 paths. flip=-1 faces left. */
function fish(d: DrawingLike, id: string, name: string, x: number, y: number, s: number, c: string, flip = 1) {
  d.poly(id + '-tail', name + ' / tail', [[x - flip * s * .42, y], [x - flip * s * .85, y - s * .34], [x - flip * s * .78, y + s * .34]],
    mix(c, '#102433', .22));
  d.oval(id + '-body', name + ' / body', x - s * .5, y - s * .3, s, s * .6, c,
    { gradient: grad(mix(c, '#ffffff', .42), mix(c, '#102433', .26), 110) });
  d.oval(id + '-eye', name + ' / eye', x + flip * s * .26 - 5, y - s * .14, 10, 10, '#1d2a33');
}
/** Erlenmeyer flask: neck, body, liquid = 3 paths. */
function flask(d: DrawingLike, id: string, name: string, x: number, y: number, s: number, c: string) {
  d.box(id + '-neck', name + ' / neck', x - s * .14, y - s * 1.15, s * .28, s * .5, 5, '#cfe3ec', op(.85));
  d.poly(id + '-body', name + ' / body', [[x - s * .14, y - s * .72], [x + s * .14, y - s * .72], [x + s * .52, y], [x - s * .52, y]],
    '#dcebf2', { gradient: grad('#f2f8fb', '#b9d2de'), appearance: { opacity: .9 } });
  d.poly(id + '-liquid', name + ' / liquid', [[x - s * .3, y - s * .34], [x + s * .3, y - s * .34], [x + s * .46, y - s * .04], [x - s * .46, y - s * .04]],
    c, { gradient: grad(mix(c, '#ffffff', .4), c) });
}

/* ---- nature: volcano, glacier, waterfall, desert, coral ---- */
function volcano(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 842, 700, 42);
  ground(d, 'Ground / ash plain', '#6b5a4e', 792);
  d.poly('peak-back', 'Volcano / back peak', [[470, 780], [688, 420], [884, 780]], '#7a6a5e', { gradient: grad('#a89484', '#5d4f44', 0) });
  d.poly('cone', 'Volcano / cone', [[150, 800], [408, 330], [452, 292], [548, 292], [592, 330], [850, 800]], '#5d4a3e',
    { gradient: grad('#96765c', '#46362c', 0) });
  d.poly('cone-facet', 'Volcano / cone facet', [[548, 292], [592, 330], [850, 800], [560, 800]], '#33261e', op(.34));
  d.poly('cone-ridge', 'Volcano / ridge light', [[408, 330], [452, 292], [470, 470], [420, 560]], '#c8a583', op(.5));
  d.oval('crater-rim', 'Volcano / crater rim', 428, 262, 144, 52, '#3c2d24', { gradient: grad('#6d5546', '#2e211a') });
  d.oval('lava-pool', 'Lava / crater pool', 452, 272, 96, 34, '#e86a2a', { gradient: grad('#ffc46b', '#d84e1e') });
  d.oval('lava-glow', 'Lava / glow', 372, 196, 256, 130, '#f08a3c', op(.28));
  tube(d, 'lava-flow-a', 'Lava / flow left', [[470, 318], [438, 452], [402, 596], [372, 742]], 34, '#e86a2a', { gradient: grad('#ffb35c', '#c63f16') });
  tube(d, 'lava-flow-b', 'Lava / flow centre', [[516, 322], [540, 478], [528, 636], [562, 786]], 26, '#f07f2e', { gradient: grad('#ffc46b', '#d84e1e') });
  tube(d, 'lava-flow-c', 'Lava / flow right', [[560, 330], [626, 470], [688, 622]], 20, a.base, { gradient: grad(a.light, a.dark) });
  tube(d, 'smoke-column', 'Ash cloud / column', [[500, 268], [476, 196], [512, 138]], 74, '#8d9299', op(.8));
  blob(d, 'ash-a', 'Ash cloud / plume', 452, 128, 92, '#9aa0a6', { gradient: grad('#c3c8cd', '#767d85') });
  blob(d, 'ash-b', 'Ash cloud / plume dark', 566, 104, 74, '#7e858d', { gradient: grad('#a9b0b7', '#626a72') });
  blob(d, 'ash-c', 'Ash cloud / drift', 660, 150, 54, '#a8aeb4', op(.85));
  [[392, 238], [612, 222], [540, 168], [440, 300]].forEach(([x, y], i) => spark(d, 'ember-' + i, 'Ember / spark ' + (i + 1), x, y, 17, '#f5a83c'));
  [[330, 196], [646, 288], [586, 356]].forEach(([x, y], i) =>
    d.oval('bomb-' + i, 'Ember / lava bomb ' + (i + 1), x, y, 26, 22, '#c63f16', { gradient: grad('#ffb35c', '#a83212', 120) }));
  rock(d, 'rock-a', 238, 826, 96, '#6d5b4c'); rock(d, 'rock-b', 742, 830, 110, '#61503f'); rock(d, 'rock-c', 640, 852, 70, '#756353');
  pine(d, 'pine-a', 196, 806, 118, '#3d4a3a'); pine(d, 'pine-b', 806, 800, 104, '#35422f');
  return [{ name: 'Volcano', minPaths: 5, minSpan: 403 }, { name: 'Lava', minPaths: 5 },
    { name: 'Ash cloud', minPaths: 4 }, { name: 'Ember', minPaths: 6 }];
}

function glacier(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(160, 848, 680, 40);
  sky(d, 812, 168, 46, '#f2d492');
  clouds(d, [[210, 150, 58], [420, 112, 44]]);
  d.poly('peak-back', 'Mountain / back peak', [[96, 640], [300, 300], [500, 640]], '#8fa9bc', { gradient: grad('#c2d6e4', '#6d8aa0', 0) });
  d.poly('peak-back-snow', 'Mountain / back snow', [[300, 300], [352, 398], [322, 378], [298, 410], [272, 376], [250, 396]], '#f4f9fd');
  d.path('ice-wall', 'Glacier / ice wall', [{ x: 300, y: 760 }, { x: 330, y: 430, out: [420, 356] }, { x: 560, y: 330, in: [486, 344], out: [680, 322] },
    { x: 800, y: 420, in: [748, 366] }, { x: 856, y: 760 }], '#bcd9ea', { gradient: grad('#eef7fc', '#8fb8d2', 100) });
  d.poly('ice-facet-a', 'Glacier / facet left', [[330, 430], [470, 356], [500, 760], [360, 760]], '#ffffff', op(.42));
  d.poly('ice-facet-b', 'Glacier / facet right', [[640, 344], [800, 420], [856, 760], [700, 760]], a.base, { gradient: grad(a.light, a.dark), appearance: { opacity: .3 } });
  d.poly('ice-facet-c', 'Glacier / facet centre', [[520, 352], [610, 760], [520, 760]], '#7fb0cc', op(.45));
  d.path('snow-crown', 'Glacier / snow crown', [{ x: 322, y: 452, out: [430, 356] }, { x: 560, y: 330, in: [490, 342], out: [676, 322] },
    { x: 798, y: 424, in: [742, 368] }, { x: 760, y: 470 }, { x: 640, y: 428 }, { x: 520, y: 462 }, { x: 410, y: 430 }], '#ffffff',
    { gradient: grad('#ffffff', '#d7e9f4') });
  [[452, 500, 486, 640], [612, 470, 588, 626], [716, 520, 748, 668]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('crevasse-' + i, 'Glacier / crevasse ' + (i + 1), [{ x: x1, y: y1, out: [(x1 + x2) / 2 + 26, (y1 + y2) / 2] }, { x: x2, y: y2 }], '#5d93b5', 9));
  d.path('water', 'Water / melt lake', [{ x: 96, y: 884 }, { x: 96, y: 772, out: [330, 742] }, { x: 640, y: 762, in: [500, 786], out: [790, 748] },
    { x: 904, y: 776, in: [862, 758] }, { x: 904, y: 884 }], '#3e7ca6', { gradient: grad('#79b3d4', '#2c5a7c', 95) });
  d.path('reflection', 'Water / ice reflection', [{ x: 380, y: 786 }, { x: 760, y: 782 }, { x: 720, y: 848 }, { x: 430, y: 850 }], '#cfe7f4', op(.34));
  [[196, 806, 120], [330, 842, 88], [742, 826, 132], [856, 796, 76]].forEach(([x, y, w], i) =>
    d.poly('berg-' + i, 'Iceberg / chunk ' + (i + 1), [[x - w / 2, y], [x - w * .22, y - w * .42], [x + w * .14, y - w * .52], [x + w / 2, y - w * .16], [x + w * .3, y]],
      '#e6f2f9', { gradient: grad('#ffffff', '#a9cadd') }));
  [[262, 832], [560, 856], [812, 852]].forEach(([x, y], i) => d.oval('foam-' + i, 'Water / foam ' + (i + 1), x, y, 74, 18, '#eef7fc', op(.85)));
  d.oval('seal-body', 'Seal / body', 664, 742, 92, 34, '#7d8b99', { gradient: grad('#aebbc6', '#5d6b78') });
  d.oval('seal-head', 'Seal / head', 742, 724, 36, 36, '#8b99a6', { gradient: grad('#bcc8d2', '#687684', 120) });
  birds(d, [[150, 250], [238, 206]]);
  return [{ name: 'Glacier', minPaths: 8, minSpan: 345 }, { name: 'Iceberg', minPaths: 4 },
    { name: 'Water', minPaths: 5 }, { name: 'Mountain', minPaths: 2 }];
}

function waterfall(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 850, 660, 40);
  sky(d, 150, 150, 42);
  clouds(d, [[820, 132, 52], [640, 96, 38]]);
  d.poly('cliff-left', 'Cliff / left wall', [[110, 800], [130, 300], [300, 238], [420, 300], [408, 800]], '#6d7c72', { gradient: grad('#97a894', '#4c5c50', 0) });
  d.poly('cliff-right', 'Cliff / right wall', [[592, 300], [712, 238], [884, 300], [896, 800], [604, 800]], '#5d6f63', { gradient: grad('#879a88', '#42544a', 0) });
  [[168, 420, 330], [150, 560, 360], [648, 440, 852], [640, 600, 866]].forEach(([x1, y, x2], i) =>
    d.stroke('strata-' + i, 'Cliff / rock strata ' + (i + 1), [{ x: x1, y, out: [(x1 + x2) / 2, y - 22] }, { x: x2, y: y + 8 }], '#3e4f44', 10));
  d.path('river-top', 'River / above falls', [{ x: 408, y: 308 }, { x: 470, y: 262 }, { x: 548, y: 262 }, { x: 604, y: 308 }, { x: 548, y: 330 }, { x: 464, y: 330 }],
    '#5da8cc', { gradient: grad('#a5d4ec', '#3e7ca6') });
  d.path('falls', 'Waterfall / main sheet', [{ x: 424, y: 316 }, { x: 588, y: 316 }, { x: 612, y: 560, in: [600, 450] }, { x: 636, y: 762 },
    { x: 376, y: 762 }, { x: 400, y: 560, in: [412, 450] }], '#cfeaf7', { gradient: grad('#ffffff', '#7fc0de', 95) });
  [[462, 330, 446, 740], [512, 330, 512, 748], [562, 330, 584, 740]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('falls-stripe-' + i, 'Waterfall / stripe ' + (i + 1), [{ x: x1, y: y1, out: [(x1 + x2) / 2 - 14, 540] }, { x: x2, y: y2 }], '#ffffff', 15));
  d.path('falls-shade', 'Waterfall / side shade', [{ x: 556, y: 316 }, { x: 588, y: 316 }, { x: 612, y: 560 }, { x: 636, y: 762 }, { x: 586, y: 762 }, { x: 566, y: 540 }],
    a.base, { gradient: grad(a.light, a.dark), appearance: { opacity: .28 } });
  d.path('pool', 'Pool / plunge pool', [{ x: 120, y: 884 }, { x: 120, y: 796, out: [340, 758] }, { x: 660, y: 766, in: [520, 792], out: [800, 760] },
    { x: 892, y: 800, in: [856, 782] }, { x: 892, y: 884 }], '#2f6d94', { gradient: grad('#6db1d4', '#245a7c', 95) });
  blob(d, 'mist-a', 'Mist / spray cloud', 448, 748, 74, '#f2f9fc', op(.88));
  blob(d, 'mist-b', 'Mist / spray cloud right', 572, 736, 62, '#e8f4fa', op(.82));
  blob(d, 'mist-c', 'Mist / rising mist', 508, 676, 46, '#ffffff', op(.55));
  [[300, 822], [470, 846], [640, 824], [760, 850]].forEach(([x, y], i) =>
    d.oval('foam-' + i, 'Pool / foam ring ' + (i + 1), x, y, 96, 22, '#eef8fd', op(.8)));
  [['#e86a5e', 0], ['#f0bd45', 26], ['#5da87c', 52]].forEach(([c, off], i) =>
    d.stroke('rainbow-' + i, 'Rainbow / arc ' + (i + 1),
      [{ x: 196 + (off as number), y: 760, out: [300, 470 + (off as number)] }, { x: 506, y: 392 + (off as number), in: [410, 420 + (off as number)], out: [610, 420 + (off as number)] },
       { x: 816 - (off as number), y: 760, in: [720, 470 + (off as number)] }], c as string, 13));
  tree(d, 'tree-a', 222, 330, 96); tree(d, 'tree-b', 786, 326, 88, '#3f7d54');
  rock(d, 'rock-a', 262, 836, 104); rock(d, 'rock-b', 748, 842, 92);
  birds(d, [[330, 168], [700, 196]]);
  return [{ name: 'Waterfall', minPaths: 5, minSpan: 273 }, { name: 'Cliff', minPaths: 6 },
    { name: 'Pool', minPaths: 5 }, { name: 'Mist', minPaths: 3 }, { name: 'Rainbow', minPaths: 3 }];
}

function desert(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 848, 660, 40);
  sky(d, 790, 176, 58, '#f5a83c');
  d.path('dune-back', 'Dune / back ridge', [{ x: 90, y: 640 }, { x: 90, y: 500, out: [330, 420] }, { x: 640, y: 486, in: [500, 540], out: [790, 452] },
    { x: 910, y: 520, in: [864, 486] }, { x: 910, y: 640 }], '#e3b877', { gradient: grad('#f2d29a', '#cf9c54', 95) });
  d.path('dune-mid', 'Dune / middle ridge', [{ x: 90, y: 770 }, { x: 90, y: 612, out: [300, 548] }, { x: 600, y: 600, in: [470, 656], out: [770, 566] },
    { x: 910, y: 630, in: [862, 600] }, { x: 910, y: 770 }], '#d9a65e', { gradient: grad('#eec98c', '#bd843f', 95) });
  d.path('dune-front', 'Dune / front sand', [{ x: 90, y: 886 }, { x: 90, y: 756, out: [360, 700] }, { x: 680, y: 742, in: [540, 786], out: [820, 716] },
    { x: 910, y: 762, in: [874, 740] }, { x: 910, y: 886 }], '#c98f45', { gradient: grad('#e3b877', '#a8742f', 95) });
  d.stroke('dune-crest', 'Dune / crest line', [{ x: 150, y: 626, out: [380, 566] }, { x: 640, y: 596, in: [520, 640] }], '#f7e3b4', 9);
  // Saguaro cactus with arms, ribs and a flower.
  d.box('cactus-trunk', 'Cactus / trunk', 238, 368, 64, 330, 30, '#4d8a5c', { gradient: grad('#74b183', '#38684a', 0) });
  limb(d, 'cactus-arm-l', 'Cactus / left arm', 244, 520, 182, 520, 40, 40, '#4d8a5c');
  d.box('cactus-arm-l-up', 'Cactus / left arm upright', 162, 420, 42, 122, 20, '#559468', { gradient: grad('#7cb98c', '#3c7050', 0) });
  limb(d, 'cactus-arm-r', 'Cactus / right arm', 298, 470, 356, 470, 38, 38, '#478257');
  d.box('cactus-arm-r-up', 'Cactus / right arm upright', 336, 376, 40, 112, 19, '#4d8a5c', { gradient: grad('#74b183', '#38684a', 0) });
  [256, 272, 288].forEach((x, i) => d.stroke('cactus-rib-' + i, 'Cactus / rib ' + (i + 1), [{ x, y: 392 }, { x, y: 676 }], '#38684a', 6));
  spark(d, 'cactus-flower', 'Cactus / flower', 270, 352, 24, '#e87a9a');
  d.box('cactus-small', 'Cactus / young barrel', 826, 646, 46, 96, 22, '#559468', { gradient: grad('#7cb98c', '#3c7050', 0) });
  spark(d, 'cactus-small-flower', 'Cactus / young flower', 849, 634, 16, '#f0bd45');
  // Camel crossing the front dune, accent saddle blanket.
  d.oval('camel-body', 'Camel / body', 500, 592, 216, 104, '#c08d54', { gradient: grad('#dcb07c', '#9a6c3a', 110) });
  d.oval('camel-hump', 'Camel / hump', 566, 548, 92, 72, '#c99a5e', { gradient: grad('#e6bc86', '#a5763f', 120) });
  tube(d, 'camel-neck', 'Camel / neck', [[696, 626], [748, 556], [782, 500]], 44, '#c08d54', { gradient: grad('#dcb07c', '#9a6c3a') });
  d.poly('camel-head', 'Camel / head', [[758, 472], [826, 486], [834, 516], [792, 532], [762, 516]], '#c99a5e', { gradient: grad('#e6bc86', '#a5763f') });
  d.oval('camel-eye', 'Camel / eye', 788, 492, 11, 11, '#2c211b');
  [[536, 752], [584, 758], [648, 756], [690, 748]].forEach(([x, y], i) =>
    limb(d, 'camel-leg-' + i, 'Camel / leg ' + (i + 1), x - 14, 678, x, y, 26, 17, i % 2 ? '#a5763f' : '#b9854c'));
  tube(d, 'camel-tail', 'Camel / tail', [[506, 624], [476, 682], [484, 726]], 15, '#9a6c3a');
  d.box('camel-saddle', 'Camel / saddle blanket', 574, 566, 84, 58, 10, a.base, { gradient: grad(a.light, a.dark) });
  rock(d, 'rock-a', 150, 830, 84, '#b9854c'); rock(d, 'rock-b', 880, 838, 72, '#a5763f');
  [[420, 812], [760, 826]].forEach(([x, y], i) => {
    limb(d, 'bush-' + i + 'a', 'Dry bush / twig', x, y, x - 34, y - 52, 9, 4, '#8a6a42');
    limb(d, 'bush-' + i + 'b', 'Dry bush / twig upright', x, y, x + 6, y - 64, 9, 4, '#96754a');
    limb(d, 'bush-' + i + 'c', 'Dry bush / twig right', x, y, x + 38, y - 46, 9, 4, '#8a6a42');
  });
  birds(d, [[300, 190], [392, 150]]);
  return [{ name: 'Dune', minPaths: 4, minSpan: 504 }, { name: 'Cactus', minPaths: 10 },
    { name: 'Camel', minPaths: 10 }, { name: 'Sky', minPaths: 3 }];
}

function coral(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(190, 856, 620, 36);
  d.box('sea-depth', 'Sea / deep water', 96, 120, 808, 740, 60, '#1d5a7c', { gradient: grad('#3e8ab5', '#123c56', 100) });
  [[250, 150], [470, 140], [680, 160]].forEach(([x, y], i) =>
    d.poly('ray-' + i, 'Sea / light ray ' + (i + 1), [[x, y], [x + 74, y], [x + 150, y + 470], [x + 40, y + 470]], '#bfe6f5', op(.16)));
  d.path('sand', 'Sea / sand bed', [{ x: 96, y: 884 }, { x: 96, y: 800, out: [340, 764] }, { x: 660, y: 782, in: [520, 812], out: [810, 766] },
    { x: 904, y: 806, in: [868, 788] }, { x: 904, y: 884 }], '#e3cf9e', { gradient: grad('#f2e3ba', '#c4a96e', 95) });
  // Branching staghorn corals in three colours.
  const branch = (id: string, x: number, y: number, s: number, c: string) => {
    tube(d, id + '-main', 'Coral / branch', [[x, y], [x + s * .1, y - s * .55], [x - s * .05, y - s]], s * .2, c,
      { gradient: grad(mix(c, '#ffffff', .42), mix(c, '#102433', .26)) });
    tube(d, id + '-left', 'Coral / branch left', [[x + s * .04, y - s * .42], [x - s * .42, y - s * .68], [x - s * .52, y - s * .98]], s * .15, mix(c, '#ffffff', .14));
    tube(d, id + '-right', 'Coral / branch right', [[x + s * .08, y - s * .6], [x + s * .44, y - s * .8], [x + s * .56, y - s * 1.08]], s * .15, mix(c, '#102433', .12));
  };
  branch('coral-a', 300, 812, 250, '#e87a6b');
  branch('coral-b', 560, 830, 196, a.base);
  branch('coral-c', 760, 806, 158, '#e8a13c');
  d.path('fan-coral', 'Coral / sea fan', [{ x: 452, y: 828 }, { x: 404, y: 700, out: [420, 640] }, { x: 500, y: 612, in: [452, 622], out: [552, 622] },
    { x: 596, y: 700, in: [580, 642] }, { x: 548, y: 828 }], '#b478c8', { gradient: grad('#d3a6e3', '#8c54a8'), appearance: { opacity: .82 } });
  blob(d, 'anemone', 'Anemone / body', 168, 796, 54, '#5db8a6', { gradient: grad('#93d8c8', '#3a8a78') });
  [[140, 762], [168, 750], [196, 764]].forEach(([x, y], i) =>
    d.oval('anemone-tip-' + i, 'Anemone / tentacle tip ' + (i + 1), x - 9, y - 9, 18, 18, '#a8e6d8'));
  fish(d, 'fish-a', 'Fish', 330, 330, 118, '#f0a83c');
  fish(d, 'fish-b', 'Fish', 640, 268, 96, '#e87a9a', -1);
  fish(d, 'fish-c', 'Fish', 742, 430, 82, '#5db8d8');
  fish(d, 'fish-d', 'Fish', 238, 486, 72, '#8cc86b', -1);
  [[420, 560], [452, 486], [486, 408], [660, 560], [694, 482]].forEach(([x, y], i) =>
    d.oval('bubble-' + i, 'Bubble / rising ' + (i + 1), x, y, 30 - i * 2, 30 - i * 2, '#dff2fa', op(.55)));
  [[150, 820], [862, 826], [640, 842]].forEach(([x, y], i) =>
    tube(d, 'seaweed-' + i, 'Seaweed / frond ' + (i + 1), [[x, y], [x - 22, y - 90], [x + 16, y - 176], [x - 8, y - 248]], 26,
      i % 2 ? '#3a8a5c' : '#4da86e', { gradient: grad('#74c88f', '#2c6b46') }));
  d.poly('starfish', 'Starfish / body', [[430, 796], [444, 826], [476, 828], [452, 848], [460, 878], [430, 860], [400, 878], [408, 848], [384, 828], [416, 826]],
    '#e8863c', { gradient: grad('#f5b06b', '#c86424') });
  rock(d, 'rock-a', 520, 852, 92, '#7d8b99');
  return [{ name: 'Coral', minPaths: 10, minSpan: 403 }, { name: 'Fish', minPaths: 12 },
    { name: 'Seaweed', minPaths: 3 }, { name: 'Bubble', minPaths: 5 }, { name: 'Sea', minPaths: 5 }];
}

/* ---- science: dna, atom, virus, telescope, microscope ---- */
function dna(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(300, 848, 400, 40);
  ground(d, 'Ground / lab bench', '#8d99a6', 806);
  d.oval('helix-glow', 'DNA / glow', 282, 150, 436, 620, a.light, op(.22));
  const rows = 7;
  for (let i = 0; i < rows; i++) {
    const y = 196 + i * 76, s = Math.sin(i * 0.92) * 158, x1 = 500 + s, x2 = 500 - s;
    limb(d, 'rung-' + i, 'DNA / rung ' + (i + 1), x1, y, x2, y, 17, 17, i % 2 ? '#5db8a6' : '#e8a13c',
      { gradient: grad('#ffffff', i % 2 ? '#3a8a78' : '#c47c24', 0) });
    d.oval('node-a-' + i, 'DNA / strand node', x1 - 27, y - 27, 54, 54, a.base, { gradient: grad(a.light, a.dark, 120) });
    d.oval('node-b-' + i, 'DNA / strand node pair', x2 - 27, y - 27, 54, 54, mix(a.base, '#102433', .34),
      { gradient: grad(mix(a.base, '#ffffff', .3), a.dark, 120) });
    d.oval('node-hi-' + i, 'DNA / node highlight', x1 - 14, y - 17, 18, 13, '#ffffff', op(.75));
  }
  flask(d, 'flask-a', 'Flask', 196, 836, 104, '#5db8a6');
  flask(d, 'flask-b', 'Flask', 812, 836, 84, a.base);
  [[176, 716], [204, 682], [796, 736]].forEach(([x, y], i) =>
    d.oval('flask-bubble-' + i, 'Flask / bubble ' + (i + 1), x, y, 17, 17, '#dff2fa', op(.8)));
  spark(d, 'spark-a', 'Sparkle / one', 252, 300, 24); spark(d, 'spark-b', 'Sparkle / two', 756, 392, 19);
  return [{ name: 'DNA', minPaths: 24, minSpan: 230 }, { name: 'Flask', minPaths: 9 },
    { name: 'Sparkle', minPaths: 2 }];
}

function atom(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(320, 852, 360, 38);
  d.box('backdrop', 'Backdrop / deep panel', 110, 110, 780, 730, 64, '#22364a', { gradient: grad('#33506b', '#162635', 110) });
  [[196, 220], [820, 200], [240, 700], [786, 690], [500, 168], [168, 460]].forEach(([x, y], i) =>
    spark(d, 'star-' + i, 'Star / distant ' + (i + 1), x, y, i % 2 ? 13 : 18, '#cfe3f2'));
  d.oval('orbit-wide', 'Orbit / wide ring', 172, 356, 656, 268, 'none', { stroke: a.light, width: 9 });
  d.oval('orbit-tall', 'Orbit / tall ring', 366, 162, 268, 656, 'none', { stroke: '#8fc8de', width: 9 });
  d.oval('orbit-mid', 'Orbit / tilted ring', 242, 262, 516, 456, 'none', { stroke: mix(a.base, '#ffffff', .3), width: 8 });
  d.oval('nucleus-glow', 'Nucleus / glow', 356, 346, 288, 288, a.light, op(.3));
  const cluster: [number, number, number, string][] = [
    [452, 442, 52, a.base], [540, 430, 48, '#aebbc6'], [498, 500, 56, a.base], [436, 522, 44, '#93a5b5'],
    [562, 516, 46, mix(a.base, '#ffffff', .18)], [500, 412, 40, '#c3ced6'], [496, 556, 42, a.dark]];
  cluster.forEach(([x, y, r, c], i) => d.oval('nucleus-' + i, 'Nucleus / particle ' + (i + 1), x - r, y - r, r * 2, r * 2, c,
    { gradient: grad(mix(c, '#ffffff', .45), mix(c, '#102433', .3), 120) }));
  [[436, 426], [484, 484], [546, 500]].forEach(([x, y], i) =>
    d.oval('nucleus-hi-' + i, 'Nucleus / highlight ' + (i + 1), x, y, 26, 17, '#ffffff', op(.7)));
  [[828, 490], [172, 490], [500, 162], [500, 818], [716, 300], [284, 680]].forEach(([x, y], i) => {
    d.oval('electron-' + i, 'Electron / particle ' + (i + 1), x - 25, y - 25, 50, 50, i % 2 ? '#f0bd45' : a.base,
      { gradient: grad('#ffffff', i % 2 ? '#d89a26' : a.dark, 120) });
    d.oval('electron-hi-' + i, 'Electron / highlight ' + (i + 1), x - 13, y - 16, 16, 12, '#ffffff', op(.85));
  });
  return [{ name: 'Nucleus', minPaths: 10, minSpan: 144 }, { name: 'Orbit', minPaths: 3, minSpan: 432 },
    { name: 'Electron', minPaths: 12 }, { name: 'Star', minPaths: 6 }];
}

function virus(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(300, 852, 400, 38);
  d.box('backdrop', 'Backdrop / culture dish', 110, 110, 780, 730, 70, '#2c4a42', { gradient: grad('#3f6b5e', '#1c332c', 110) });
  d.oval('dish-rim', 'Backdrop / dish rim', 168, 168, 664, 664, 'none', { stroke: '#93c8b8', width: 7 });
  const cx = 500, cy = 490;
  for (let i = 0; i < 10; i++) {
    const t = i * Math.PI / 5 + 0.31, x1 = cx + 196 * Math.cos(t), y1 = cy + 196 * Math.sin(t);
    const x2 = cx + 268 * Math.cos(t), y2 = cy + 268 * Math.sin(t);
    limb(d, 'spike-' + i, 'Spike / stalk ' + (i + 1), x1, y1, x2, y2, 30, 20, mix(a.base, '#102433', .18));
    d.oval('spike-knob-' + i, 'Spike / knob ' + (i + 1), x2 - 27, y2 - 27, 54, 54, a.base,
      { gradient: grad(a.light, a.dark, 120) });
  }
  d.oval('body', 'Virus / body', cx - 212, cy - 212, 424, 424, a.base, { gradient: grad(a.light, a.dark, 125) });
  d.oval('body-shade', 'Virus / body shade', cx - 60, cy + 30, 250, 170, a.dark, op(.3));
  d.oval('body-hi', 'Virus / body highlight', cx - 138, cy - 158, 150, 84, '#ffffff', op(.42));
  [[420, 420, 44], [580, 470, 36], [486, 580, 40], [606, 596, 28], [392, 548, 30], [540, 362, 26]].forEach(([x, y, r], i) =>
    d.oval('spot-' + i, 'Virus / surface spot ' + (i + 1), x - r, y - r, r * 2, r * 2, mix(a.base, '#ffffff', .34), op(.65)));
  tube(d, 'genome', 'Virus / genome strand', [[404, 520], [470, 452], [548, 528], [606, 462]], 17, '#f2e3ba', op(.9));
  // Two Y-shaped antibodies closing in.
  const antibody = (id: string, x: number, y: number, flip: number) => {
    limb(d, id + '-stem', 'Antibody / stem', x, y, x + flip * 34, y - 58, 19, 15, '#f0bd45');
    limb(d, id + '-arm-a', 'Antibody / arm', x + flip * 34, y - 58, x + flip * 6, y - 118, 15, 11, '#f5c95e');
    limb(d, id + '-arm-b', 'Antibody / arm pair', x + flip * 34, y - 58, x + flip * 74, y - 108, 15, 11, '#e8ae36');
  };
  antibody('antibody-a', 196, 820, 1);
  antibody('antibody-b', 812, 824, -1);
  [[238, 250], [776, 262], [706, 756]].forEach(([x, y], i) =>
    d.oval('debris-' + i, 'Backdrop / cell debris ' + (i + 1), x, y, 30, 30, '#93c8b8', op(.5)));
  return [{ name: 'Virus', minPaths: 10, minSpan: 288 }, { name: 'Spike', minPaths: 20 },
    { name: 'Antibody', minPaths: 6 }, { name: 'Backdrop', minPaths: 5 }];
}

function telescope(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(240, 852, 520, 40);
  d.box('night', 'Sky / night panel', 96, 96, 808, 700, 64, '#1d2c44', { gradient: grad('#2c4462', '#121f31', 110) });
  d.path('milkyway', 'Sky / milky way', [{ x: 180, y: 640, out: [360, 420] }, { x: 620, y: 210, in: [500, 300], out: [720, 150] },
    { x: 820, y: 130 }, { x: 560, y: 330, in: [660, 240] }, { x: 300, y: 700, in: [420, 500] }], '#cfe3f2', op(.16));
  [[210, 210], [360, 150], [700, 300], [828, 470], [180, 420], [620, 140]].forEach(([x, y], i) =>
    spark(d, 'star-' + i, 'Star / bright ' + (i + 1), x, y, i % 2 ? 14 : 20, '#f2e3ba'));
  d.oval('moon', 'Moon / disc', 726, 150, 118, 118, '#f2ead2', { gradient: grad('#fffaf0', '#d8cba6', 120) });
  [[762, 192, 26], [800, 226, 18], [752, 234, 14]].forEach(([x, y, r], i) =>
    d.oval('moon-crater-' + i, 'Moon / crater ' + (i + 1), x - r / 2, y - r / 2, r, r, '#cfc09c', op(.8)));
  ground(d, 'Ground / observatory hill', '#2c4438', 796);
  pine(d, 'pine-a', 176, 830, 150, '#1e3328'); pine(d, 'pine-b', 842, 824, 132, '#243d2f');
  // Main tube angled up to the moon, on a tripod mount.
  limb(d, 'tube-main', 'Telescope / main tube', 392, 618, 664, 356, 104, 88, a.base, { gradient: grad(a.light, a.dark, 0) });
  limb(d, 'tube-band-a', 'Telescope / tube band', 560, 452, 596, 418, 100, 100, mix(a.base, '#ffffff', .3));
  limb(d, 'tube-band-b', 'Telescope / rear band', 420, 592, 452, 562, 108, 108, a.dark);
  d.oval('tube-lens', 'Telescope / front lens', 636, 316, 76, 76, '#a5d4ec', { gradient: grad('#e6f4fc', '#5da8cc', 120) });
  limb(d, 'finder', 'Telescope / finder scope', 470, 520, 612, 384, 30, 24, '#54626f', { gradient: grad('#93a5b5', '#3c4a56', 0) });
  limb(d, 'eyepiece', 'Telescope / eyepiece', 392, 618, 338, 668, 34, 26, '#2c3440');
  d.box('mount', 'Telescope / mount head', 452, 612, 92, 76, 16, '#3c4a56', { gradient: grad('#687684', '#2c3842') });
  limb(d, 'leg-a', 'Telescope / tripod leg', 478, 682, 396, 838, 30, 20, '#54626f');
  limb(d, 'leg-b', 'Telescope / tripod leg centre', 500, 688, 504, 842, 30, 20, '#46545f');
  limb(d, 'leg-c', 'Telescope / tripod leg right', 524, 682, 612, 836, 30, 20, '#54626f');
  limb(d, 'leg-brace', 'Telescope / leg brace', 438, 764, 570, 762, 13, 13, '#7d8b99');
  person(d, 'observer', 'Observer', 268, 848, 128, '#c84b54', '#c98d64', '#2c3a52');
  return [{ name: 'Telescope', minPaths: 11, minSpan: 302 }, { name: 'Star', minPaths: 6 },
    { name: 'Moon', minPaths: 4 }, { name: 'Observer', minPaths: 5 }];
}

function microscope(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(220, 852, 560, 40);
  ground(d, 'Ground / lab bench', '#7d8b99', 812);
  d.oval('cell-inset', 'Cell / magnified view', 648, 128, 238, 238, '#f7e8d8', { gradient: grad('#fff6ea', '#ecd2b4', 120) });
  d.oval('cell-rim', 'Cell / view rim', 648, 128, 238, 238, 'none', { stroke: a.dark, width: 9 });
  blob(d, 'cell-a', 'Cell / body', 742, 232, 62, '#e8a13c', { gradient: grad('#f5c95e', '#c47c24') });
  d.oval('cell-nucleus', 'Cell / nucleus', 722, 212, 44, 44, a.base, { gradient: grad(a.light, a.dark, 120) });
  blob(d, 'cell-b', 'Cell / neighbour', 826, 306, 36, '#5db8a6', op(.85));
  blob(d, 'cell-c', 'Cell / neighbour small', 678, 316, 27, '#e87a9a', op(.8));
  d.box('base', 'Microscope / base', 330, 782, 300, 48, 18, '#3c4a56', { gradient: grad('#687684', '#2c3842') });
  tube(d, 'arm', 'Microscope / curved arm', [[596, 786], [648, 620], [620, 452], [548, 360]], 52, a.base,
    { gradient: grad(a.light, a.dark) });
  d.box('stage', 'Microscope / stage', 348, 618, 252, 30, 8, '#54626f', { gradient: grad('#93a5b5', '#3c4a56') });
  d.box('slide', 'Microscope / glass slide', 414, 598, 118, 20, 6, '#cfeaf7', op(.92));
  d.oval('slide-sample', 'Microscope / sample drop', 458, 596, 34, 24, '#e87a6b');
  limb(d, 'tube-main', 'Microscope / main tube', 452, 560, 540, 330, 74, 64, '#46545f', { gradient: grad('#8b99a6', '#2c3842', 0) });
  limb(d, 'tube-band', 'Microscope / tube band', 500, 442, 524, 382, 72, 72, a.base);
  d.box('eyepiece', 'Microscope / eyepiece', 516, 272, 62, 66, 14, '#2c3440', { gradient: grad('#54626f', '#1d242c', 0) });
  [[428, 574], [468, 588], [506, 574]].forEach(([x, y], i) =>
    limb(d, 'objective-' + i, 'Microscope / objective lens ' + (i + 1), x, y - 34, x + 6, y + 16, 26, 19, i === 1 ? '#f0bd45' : '#93a5b5'));
  d.oval('knob-a', 'Microscope / focus knob', 612, 540, 54, 54, '#2c3440', { gradient: grad('#54626f', '#1d242c', 120) });
  d.oval('knob-b', 'Microscope / fine knob', 626, 616, 40, 40, '#3c4a56', { gradient: grad('#687684', '#2c3842', 120) });
  d.oval('mirror', 'Microscope / light mirror', 446, 700, 64, 64, '#f2e3ba', { gradient: grad('#fffaf0', '#d8b96b', 120) });
  limb(d, 'mirror-stem', 'Microscope / mirror stem', 478, 760, 478, 786, 16, 16, '#54626f');
  flask(d, 'flask-a', 'Flask', 196, 840, 108, '#5db8d8');
  d.box('book-a', 'Book / lower volume', 700, 796, 168, 34, 7, '#8c54a8', { gradient: grad('#b478c8', '#6b3d84', 0) });
  d.box('book-b', 'Book / upper volume', 716, 762, 140, 34, 7, '#c84b54', { gradient: grad('#e07a82', '#9c3840', 0) });
  d.box('book-pages', 'Book / page block', 726, 770, 120, 18, 4, '#f7efdc');
  spark(d, 'spark-a', 'Sparkle / one', 300, 330, 20); spark(d, 'spark-b', 'Sparkle / two', 640, 420, 15);
  return [{ name: 'Microscope', minPaths: 15, minSpan: 316 }, { name: 'Cell', minPaths: 6 },
    { name: 'Flask', minPaths: 3 }, { name: 'Book', minPaths: 3 }];
}

function dam(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 852, 700, 40);
  sky(d, 140, 148, 42);
  clouds(d, [[800, 130, 54], [600, 96, 38]]);
  d.poly('cliff-left', 'Cliff / left abutment', [[96, 820], [120, 360], [286, 300], [330, 820]], '#6d7c72', { gradient: grad('#97a894', '#4c5c50', 0) });
  d.poly('cliff-right', 'Cliff / right abutment', [[676, 300], [850, 360], [900, 820], [672, 820]], '#5d6f63', { gradient: grad('#879a88', '#42544a', 0) });
  d.path('reservoir', 'Reservoir / held water', [{ x: 250, y: 336 }, { x: 420, y: 292 }, { x: 610, y: 292 }, { x: 762, y: 336 },
    { x: 610, y: 362 }, { x: 420, y: 362 }], '#4d9ac4', { gradient: grad('#93cde8', '#2f6d94') });
  waves(d, 'Reservoir', [[330, 330], [540, 322]], '#e6f4fc');
  d.path('wall', 'Dam / curved wall', [{ x: 292, y: 352 }, { x: 720, y: 352 }, { x: 756, y: 800 }, { x: 256, y: 800 }],
    '#aebbc6', { gradient: grad('#d3dde4', '#7d8b99', 95) });
  d.path('wall-shade', 'Dam / wall shade', [{ x: 580, y: 352 }, { x: 720, y: 352 }, { x: 756, y: 800 }, { x: 620, y: 800 }], '#54626f', op(.3));
  [452, 560, 668].forEach((y, i) => d.stroke('wall-course-' + i, 'Dam / concrete course ' + (i + 1),
    [{ x: 276 + i * 8, y, out: [500, y + 26] }, { x: 736 - i * 8, y }], '#7d8b99', 8));
  d.box('crest', 'Dam / crest road', 272, 322, 468, 34, 10, '#54626f', { gradient: grad('#7d8b99', '#3c4a56', 0) });
  for (let i = 0; i < 6; i++) d.box('rail-' + i, 'Dam / railing post ' + (i + 1), 300 + i * 82, 288, 11, 38, 4, a.base);
  d.stroke('rail-top', 'Dam / railing rail', [{ x: 292, y: 292 }, { x: 724, y: 292 }], a.dark, 8);
  [[408, 430], [506, 442], [604, 430]].forEach(([x, y], i) =>
    d.path('spill-' + i, 'Spillway / falling water ' + (i + 1),
      [{ x: x - 34, y }, { x: x + 34, y }, { x: x + 52, y: 792 }, { x: x - 52, y: 792 }],
      '#cfeaf7', { gradient: grad('#ffffff', '#7fc0de', 95), appearance: { opacity: .92 } }));
  d.path('river', 'River / below dam', [{ x: 110, y: 886 }, { x: 110, y: 806, out: [360, 776] }, { x: 660, y: 790, in: [520, 816], out: [810, 782] },
    { x: 900, y: 812, in: [864, 796] }, { x: 900, y: 886 }], '#2f6d94', { gradient: grad('#6db1d4', '#245a7c', 95) });
  [[330, 822], [478, 838], [626, 822]].forEach(([x, y], i) =>
    d.oval('foam-' + i, 'Spillway / foam ' + (i + 1), x, y, 110, 24, '#eef8fd', op(.88)));
  d.box('powerhouse', 'Powerhouse / hall', 742, 668, 148, 116, 10, '#c8b294', { gradient: grad('#e3d2b4', '#a68d68', 0) });
  d.poly('powerhouse-roof', 'Powerhouse / roof', [[730, 672], [816, 612], [902, 672]], a.base, { gradient: grad(a.light, a.dark) });
  windows(d, 'power-win', 'Powerhouse', 764, 700, 3, 1, 42, 0, 28, 42, '#bfe3ee');
  limb(d, 'pylon-a', 'Pylon / leg left', 150, 700, 196, 500, 15, 11, '#46545f');
  limb(d, 'pylon-b', 'Pylon / leg right', 252, 700, 216, 500, 15, 11, '#46545f');
  limb(d, 'pylon-cross', 'Pylon / cross arm', 140, 528, 276, 528, 13, 13, '#54626f');
  d.stroke('wire-a', 'Pylon / power line', [{ x: 148, y: 532, out: [420, 610] }, { x: 740, y: 640 }], '#2c3842', 6);
  tree(d, 'tree-a', 168, 806, 84);
  return [{ name: 'Dam', minPaths: 12, minSpan: 316 }, { name: 'Spillway', minPaths: 6 },
    { name: 'Reservoir', minPaths: 3 }, { name: 'Powerhouse', minPaths: 5 }, { name: 'Pylon', minPaths: 4 }];
}

function windturbine(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 852, 700, 40);
  sky(d, 848, 156, 48);
  clouds(d, [[210, 140, 56], [520, 104, 40]]);
  birds(d, [[350, 220], [660, 250]]);
  d.oval('hill-back', 'Hill / back slope', 60, 560, 880, 320, '#7fae72', { gradient: grad('#a8c894', '#5d8a52', 100) });
  ground(d, 'Ground / meadow', '#5d8a52', 770);
  const turbine = (id: string, x: number, yBase: number, s: number, ang: number, c: string) => {
    limb(d, id + '-tower', 'Turbine / tower', x, yBase, x, yBase - s * 1.9, s * .17, s * .1, '#e6edf2',
      { gradient: grad('#ffffff', '#b4c2cc', 0) });
    d.box(id + '-nacelle', 'Turbine / nacelle', x - s * .1, yBase - s * 2.02, s * .52, s * .24, s * .1, c,
      { gradient: grad(mix(c, '#ffffff', .36), mix(c, '#102433', .26), 0) });
    for (let i = 0; i < 3; i++) {
      const t = ang + i * Math.PI * 2 / 3, hx = x, hy = yBase - s * 1.9;
      const tx = hx + s * 1.02 * Math.cos(t), ty = hy + s * 1.02 * Math.sin(t);
      const px = -Math.sin(t), py = Math.cos(t);
      d.poly(id + '-blade-' + i, 'Turbine / blade', [[hx + px * s * .09, hy + py * s * .09], [tx, ty],
        [hx - px * s * .09, hy - py * s * .09]], '#f2f6f9', { gradient: grad('#ffffff', '#c3d2dc', ((Math.round(t * 180 / Math.PI) % 360) + 360) % 360) });
    }
    d.oval(id + '-hub', 'Turbine / hub', x - s * .13, yBase - s * 2.03, s * .26, s * .26, c,
      { gradient: grad(mix(c, '#ffffff', .42), mix(c, '#102433', .3), 120) });
  };
  turbine('turbine-main', 470, 828, 196, -Math.PI / 2 + 0.4, a.base);
  turbine('turbine-left', 196, 786, 118, -Math.PI / 2 - 0.5, mix(a.base, '#ffffff', .2));
  turbine('turbine-right', 768, 800, 132, -Math.PI / 2 + 1.1, mix(a.base, '#102433', .14));
  d.path('track', 'Ground / service track', [{ x: 420, y: 886 }, { x: 462, y: 800 }, { x: 496, y: 800 }, { x: 560, y: 886 }], '#e3d2b4', op(.9));
  for (let i = 0; i < 5; i++) d.box('fence-' + i, 'Fence / post ' + (i + 1), 120 + i * 66, 806 + (i % 2) * 8, 11, 46, 4, '#8a6248');
  d.stroke('fence-rail', 'Fence / rail', [{ x: 112, y: 822 }, { x: 404, y: 830 }], '#a5763f', 8);
  grass(d, [[640, 856], [716, 838], [300, 862]]);
  d.oval('sheep-body', 'Sheep / body', 606, 788, 76, 48, '#f2ede2', { gradient: grad('#ffffff', '#d8cfba') });
  d.oval('sheep-head', 'Sheep / head', 672, 800, 30, 28, '#54626f');
  return [{ name: 'Turbine', minPaths: 18, minSpan: 460 }, { name: 'Hill', minPaths: 1 },
    { name: 'Fence', minPaths: 6 }, { name: 'Sheep', minPaths: 2 }];
}

function solarpanel(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 852, 700, 40);
  sky(d, 156, 158, 56);
  clouds(d, [[560, 124, 50], [820, 170, 42]]);
  d.oval('hill-back', 'Hill / back slope', 40, 580, 920, 300, '#8ab87c', { gradient: grad('#b4d49e', '#68945c', 100) });
  ground(d, 'Ground / field', '#639254', 786);
  const panel = (id: string, x: number, y: number, w: number, h: number) => {
    limb(d, id + '-leg-a', 'Solar panel / support leg', x + w * .22, y + h * .8, x + w * .18, y + h * 1.42, 17, 13, '#54626f');
    limb(d, id + '-leg-b', 'Solar panel / support leg pair', x + w * .8, y + h * .62, x + w * .84, y + h * 1.42, 17, 13, '#46545f');
    d.poly(id + '-frame', 'Solar panel / frame', [[x, y + h * .34], [x + w * .16, y], [x + w, y - h * .18], [x + w * .86, y + h * .8]],
      '#2c4a6b', { gradient: grad('#4d7ca8', '#1d3550', 115) });
    d.poly(id + '-glass', 'Solar panel / cell glass', [[x + w * .05, y + h * .34], [x + w * .2, y + h * .07], [x + w * .94, y - h * .1], [x + w * .82, y + h * .7]],
      a.base, { gradient: grad(a.light, a.dark, 115), appearance: { opacity: .55 } });
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      d.stroke(id + '-cell-' + i, 'Solar panel / cell line ' + i,
        [{ x: x + w * (.05 + .77 * t), y: y + h * (.34 + .36 * t) }, { x: x + w * (.2 + .74 * t), y: y + h * (.07 - .17 * t) }], '#dceef7', 5);
    }
    d.stroke(id + '-shine', 'Solar panel / sun shine', [{ x: x + w * .18, y: y + h * .3 }, { x: x + w * .52, y: y - h * .02 }], '#ffffff', 13);
  };
  panel('panel-main', 250, 470, 430, 230);
  panel('panel-left', 96, 596, 268, 150);
  panel('panel-right', 648, 580, 288, 162);
  d.box('house-wall', 'House / wall', 756, 368, 128, 96, 8, '#f2e3c8', { gradient: grad('#fff6ea', '#dcc49c', 0) });
  d.poly('house-roof', 'House / roof', [[742, 374], [820, 312], [898, 374]], '#c8643c', { gradient: grad('#e08a5e', '#9c4a2a') });
  d.box('house-window', 'House / lit window', 796, 398, 44, 44, 5, '#ffe3a1', { gradient: grad('#fff3c8', '#f0bd45') });
  d.box('battery', 'Battery / storage unit', 128, 782, 92, 66, 12, '#3c4a56', { gradient: grad('#687684', '#2c3842', 0) });
  d.poly('battery-bolt', 'Battery / charge bolt', [[182, 790], [152, 828], [172, 828], [160, 846], [196, 812], [176, 812]], '#f0bd45',
    { gradient: grad('#ffe89a', '#dd9426') });
  grass(d, [[330, 862], [560, 848], [700, 866], [860, 852]]);
  tree(d, 'tree-a', 140, 470, 92);
  return [{ name: 'Solar panel', minPaths: 21, minSpan: 504 }, { name: 'House', minPaths: 3 },
    { name: 'Battery', minPaths: 2 }, { name: 'Sky', minPaths: 3 }];
}

function oilrig(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 856, 660, 36);
  sky(d, 142, 150, 44, '#f5a83c');
  clouds(d, [[790, 128, 52], [560, 96, 36]]);
  d.path('sea', 'Sea / open water', [{ x: 90, y: 886 }, { x: 90, y: 730, out: [340, 700] }, { x: 660, y: 718, in: [520, 746], out: [810, 706] },
    { x: 910, y: 736, in: [872, 720] }, { x: 910, y: 886 }], '#2c6b94', { gradient: grad('#5da3c8', '#1d4d6e', 95) });
  waves(d, 'Sea', [[140, 812], [620, 836], [380, 862]], '#bfe0f0');
  [[300, 640], [700, 640]].forEach(([x, y], i) =>
    d.oval('foam-' + i, 'Sea / foam at leg ' + (i + 1), x - 56, y + 96, 112, 22, '#e6f4fc', op(.8)));
  limb(d, 'leg-a', 'Rig / jacket leg', 300, 560, 268, 752, 30, 24, '#54626f');
  limb(d, 'leg-b', 'Rig / jacket leg pair', 700, 560, 736, 752, 30, 24, '#46545f');
  limb(d, 'brace-a', 'Rig / cross brace', 292, 612, 716, 706, 15, 15, '#687684');
  limb(d, 'brace-b', 'Rig / cross brace pair', 712, 612, 284, 706, 15, 15, '#5d6b78');
  d.box('deck', 'Rig / main deck', 238, 516, 524, 48, 10, '#3c4a56', { gradient: grad('#687684', '#2c3842', 0) });
  d.box('deck-edge', 'Rig / deck edge stripe', 238, 548, 524, 16, 6, a.base);
  // Derrick lattice tower.
  limb(d, 'derrick-a', 'Derrick / leg left', 420, 520, 472, 218, 20, 13, '#c8643c');
  limb(d, 'derrick-b', 'Derrick / leg right', 580, 520, 528, 218, 20, 13, '#b85734');
  [300, 384, 462].forEach((y, i) => limb(d, 'derrick-rung-' + i, 'Derrick / lattice rung ' + (i + 1),
    500 - (y - 200) * .26, y, 500 + (y - 200) * .26, y, 12, 12, '#d87a4e'));
  d.box('derrick-top', 'Derrick / crown block', 462, 188, 76, 38, 8, '#8c4526', { gradient: grad('#c8643c', '#6e341c', 0) });
  d.stroke('drill-line', 'Derrick / drill line', [{ x: 500, y: 226 }, { x: 500, y: 512 }], '#2c3842', 7);
  d.box('cabin', 'Rig / crew cabin', 262, 424, 132, 94, 10, '#e8e2d2', { gradient: grad('#fffaf0', '#c9bda2', 0) });
  windows(d, 'cabin-win', 'Rig', 282, 448, 3, 1, 38, 0, 26, 34, '#7fc0de');
  d.box('container-a', 'Rig / container', 614, 458, 118, 60, 7, a.base, { gradient: grad(a.light, a.dark, 0) });
  d.box('container-b', 'Rig / container stacked', 628, 402, 104, 56, 7, '#5d8a9c', { gradient: grad('#84adbd', '#42687a', 0) });
  limb(d, 'crane-mast', 'Crane / mast', 716, 518, 716, 356, 22, 16, '#e8a13c');
  limb(d, 'crane-jib', 'Crane / jib', 716, 366, 876, 292, 17, 11, '#f0b04e');
  d.stroke('crane-cable', 'Crane / hoist cable', [{ x: 852, y: 302 }, { x: 852, y: 416 }], '#2c3842', 6);
  d.box('crane-load', 'Crane / lifted crate', 812, 416, 80, 56, 7, '#a5763f', { gradient: grad('#c99a5e', '#7d5a2e', 0) });
  limb(d, 'flare-stack', 'Flare / stack', 330, 424, 306, 300, 17, 12, '#687684');
  d.poly('flare-flame', 'Flare / burning gas', [[306, 252], [330, 306], [306, 330], [284, 302]], '#f07f2e',
    { gradient: grad('#ffc46b', '#d84e1e') });
  d.oval('heli-body', 'Helicopter / body', 636, 196, 96, 48, '#e8e2d2', { gradient: grad('#ffffff', '#c9bda2') });
  limb(d, 'heli-tail', 'Helicopter / tail boom', 724, 216, 800, 196, 15, 9, '#d8cfba');
  d.stroke('heli-rotor', 'Helicopter / rotor', [{ x: 606, y: 188 }, { x: 766, y: 182 }], '#2c3842', 8);
  return [{ name: 'Rig', minPaths: 12, minSpan: 374 }, { name: 'Derrick', minPaths: 7 },
    { name: 'Sea', minPaths: 6 }, { name: 'Crane', minPaths: 4 }, { name: 'Helicopter', minPaths: 3 }];
}

function submarine(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(190, 858, 620, 34);
  d.box('sea-depth', 'Sea / deep water', 96, 110, 808, 750, 60, '#173f5c', { gradient: grad('#2c6b94', '#0f2c42', 100) });
  [[240, 140], [520, 130], [730, 150]].forEach(([x, y], i) =>
    d.poly('ray-' + i, 'Sea / light ray ' + (i + 1), [[x, y], [x + 66, y], [x + 128, y + 420], [x + 34, y + 420]], '#bfe6f5', op(.14)));
  d.path('sand', 'Sea / seabed', [{ x: 96, y: 886 }, { x: 96, y: 812, out: [350, 778] }, { x: 660, y: 796, in: [520, 824], out: [812, 780] },
    { x: 904, y: 818, in: [870, 800] }, { x: 904, y: 886 }], '#c9b384', { gradient: grad('#e3d2a8', '#a68d5e', 95) });
  d.path('hull', 'Submarine / hull', [{ x: 168, y: 540, out: [210, 452] }, { x: 420, y: 412, in: [320, 420], out: [600, 412] },
    { x: 792, y: 500, in: [720, 440], out: [836, 540] }, { x: 792, y: 596, in: [836, 560] }, { x: 420, y: 664, in: [600, 664], out: [320, 656] },
    { x: 168, y: 572, in: [196, 630] }], a.base, { gradient: grad(a.light, a.dark, 100) });
  d.path('hull-shade', 'Submarine / hull shade', [{ x: 220, y: 606, out: [420, 656] }, { x: 640, y: 640, in: [540, 660], out: [740, 620] },
    { x: 792, y: 570 }, { x: 760, y: 626, in: [700, 664] }, { x: 420, y: 664, in: [600, 664] }], a.dark, op(.4));
  d.path('hull-stripe', 'Submarine / hull stripe', [{ x: 196, y: 500, out: [460, 448] }, { x: 760, y: 478, in: [620, 452] },
    { x: 768, y: 506 }, { x: 210, y: 532, in: [460, 480] }], '#f2e3ba', op(.85));
  d.box('sail', 'Submarine / conning tower', 430, 300, 150, 128, 34, mix(a.base, '#102433', .16),
    { gradient: grad(a.light, a.dark, 0) });
  limb(d, 'periscope', 'Submarine / periscope mast', 512, 306, 512, 216, 22, 18, '#54626f');
  d.box('periscope-head', 'Submarine / periscope head', 512, 196, 58, 34, 10, '#3c4a56', { gradient: grad('#687684', '#2c3842', 0) });
  d.oval('periscope-lens', 'Submarine / periscope lens', 552, 204, 17, 17, '#a5d4ec');
  [300, 392, 484, 576, 668].forEach((x, i) => {
    d.oval('porthole-' + i, 'Submarine / porthole ' + (i + 1), x - 26, 532, 52, 52, '#ffe9a8',
      { gradient: grad('#fff6d8', '#e8b84e', 120) });
    d.oval('porthole-rim-' + i, 'Submarine / porthole rim ' + (i + 1), x - 26, 532, 52, 52, 'none', { stroke: a.dark, width: 7 });
  });
  d.poly('fin-top', 'Submarine / stern fin', [[196, 512], [128, 430], [176, 420], [238, 492]], mix(a.base, '#102433', .22));
  d.poly('fin-bottom', 'Submarine / lower fin', [[200, 584], [140, 664], [190, 672], [244, 606]], mix(a.base, '#102433', .3));
  d.poly('prop-a', 'Submarine / propeller blade', [[150, 540], [104, 478], [132, 466], [168, 526]], '#c9a44e', { gradient: grad('#e8cc82', '#a87f34') });
  d.poly('prop-b', 'Submarine / propeller blade pair', [[150, 556], [106, 618], [134, 630], [168, 570]], '#b8933f', { gradient: grad('#dcbc6e', '#96702a') });
  d.oval('prop-hub', 'Submarine / propeller hub', 142, 528, 36, 36, '#7d5f24');
  [[812, 430], [844, 356], [822, 282], [858, 210]].forEach(([x, y], i) =>
    d.oval('bubble-' + i, 'Bubble / rising ' + (i + 1), x, y, 34 - i * 3, 34 - i * 3, '#dff2fa', op(.55)));
  fish(d, 'fish-a', 'Fish', 268, 300, 92, '#f0a83c');
  fish(d, 'fish-b', 'Fish', 712, 724, 80, '#5db8d8', -1);
  [[170, 842], [856, 848]].forEach(([x, y], i) =>
    tube(d, 'seaweed-' + i, 'Seaweed / frond ' + (i + 1), [[x, y], [x - 20, y - 84], [x + 14, y - 162]], 24, '#3a8a5c',
      { gradient: grad('#74c88f', '#2c6b46') }));
  rock(d, 'rock-a', 420, 858, 96, '#7d8b99');
  return [{ name: 'Submarine', minPaths: 20, minSpan: 460 }, { name: 'Bubble', minPaths: 4 },
    { name: 'Fish', minPaths: 6 }, { name: 'Sea', minPaths: 5 }];
}

function lighthouse(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 854, 660, 38);
  d.box('dusk', 'Sky / dusk panel', 96, 96, 808, 640, 60, '#33486b', { gradient: grad('#4d6b94', '#22344e', 110) });
  [[200, 200], [330, 150], [760, 180], [850, 300]].forEach(([x, y], i) =>
    spark(d, 'star-' + i, 'Star / evening ' + (i + 1), x, y, 14, '#f2e3ba'));
  d.oval('moon', 'Moon / disc', 792, 138, 84, 84, '#f2ead2', { gradient: grad('#fffaf0', '#d8cba6', 120) });
  d.poly('beam-left', 'Beam / light beam left', [[470, 252], [128, 150], [128, 330]], '#ffe9a8', op(.34));
  d.poly('beam-right', 'Beam / light beam right', [[532, 252], [880, 168], [880, 348]], '#ffe9a8', op(.3));
  d.path('sea', 'Sea / night water', [{ x: 90, y: 886 }, { x: 90, y: 756, out: [340, 726] }, { x: 660, y: 742, in: [520, 770], out: [810, 730] },
    { x: 910, y: 762, in: [872, 744] }, { x: 910, y: 886 }], '#1d4d6e', { gradient: grad('#3a7ca6', '#143a56', 95) });
  waves(d, 'Sea', [[150, 820], [620, 842]], '#9fd0e8');
  d.poly('rock-island', 'Rock / island', [[330, 810], [392, 700], [612, 700], [676, 810], [596, 842], [404, 842]], '#54626f',
    { gradient: grad('#7d8b99', '#3c4a56') });
  d.poly('tower', 'Lighthouse / tower', [[432, 716], [462, 330], [540, 330], [572, 716]], '#f2ede2',
    { gradient: grad('#ffffff', '#cfc4ae', 0) });
  [[462, 420], [454, 540], [446, 652]].forEach(([x, y], i) =>
    d.poly('stripe-' + i, 'Lighthouse / painted stripe ' + (i + 1),
      [[x, y], [x + 84 - i * 2, y], [x + 90 - i * 2, y + 62], [x - 6, y + 62]], a.base, { gradient: grad(a.light, a.dark, 0) }));
  d.box('gallery', 'Lighthouse / gallery deck', 438, 300, 128, 34, 10, '#2c3842', { gradient: grad('#54626f', '#1d2830', 0) });
  d.box('lamp-room', 'Lighthouse / lamp room', 460, 222, 84, 82, 12, '#ffe9a8', { gradient: grad('#fff6d8', '#e8b84e') });
  d.oval('lamp', 'Lighthouse / lamp', 478, 238, 48, 48, '#fff3c8', { gradient: grad('#ffffff', '#f0bd45', 120) });
  d.poly('roof', 'Lighthouse / roof', [[448, 228], [502, 158], [556, 228]], a.dark, { gradient: grad(a.base, a.dark) });
  d.oval('roof-finial', 'Lighthouse / finial', 490, 138, 24, 24, a.base);
  d.box('door', 'Lighthouse / door', 478, 632, 48, 84, 20, '#3c2d24');
  [[486, 486], [490, 596]].forEach(([x, y], i) =>
    d.box('tower-window-' + i, 'Lighthouse / window ' + (i + 1), x, y, 30, 42, 13, '#ffe3a1', { gradient: grad('#fff3c8', '#f0bd45') }));
  d.box('cottage', 'Cottage / keeper house', 596, 636, 140, 92, 9, '#e8dcc2', { gradient: grad('#fff6ea', '#c9b48e', 0) });
  d.poly('cottage-roof', 'Cottage / roof', [[584, 642], [666, 584], [748, 642]], '#8c4a34', { gradient: grad('#b4684a', '#6e3826') });
  d.box('cottage-window', 'Cottage / lit window', 640, 664, 42, 42, 6, '#ffe3a1', { gradient: grad('#fff3c8', '#f0bd45') });
  d.path('boat-hull', 'Boat / small hull', [{ x: 168, y: 796 }, { x: 330, y: 796 }, { x: 296, y: 842 }, { x: 202, y: 842 }], '#8c4a34',
    { gradient: grad('#b4684a', '#6e3826') });
  limb(d, 'boat-mast', 'Boat / mast', 250, 796, 250, 676, 11, 8, '#6d4a33');
  d.poly('boat-sail', 'Boat / sail', [[258, 686], [258, 788], [322, 788]], '#f2ede2', { gradient: grad('#ffffff', '#d8cfba') });
  [[356, 826], [648, 838]].forEach(([x, y], i) => d.oval('foam-' + i, 'Sea / foam ' + (i + 1), x, y, 92, 20, '#dceef7', op(.8)));
  return [{ name: 'Lighthouse', minPaths: 12, minSpan: 374 }, { name: 'Beam', minPaths: 2, minSpan: 504 },
    { name: 'Sea', minPaths: 5 }, { name: 'Cottage', minPaths: 3 }, { name: 'Boat', minPaths: 3 }];
}

/* ---- travel & machines: balloon, drone, robot ---- */
function balloon(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(330, 862, 340, 34);
  sky(d, 150, 156, 46);
  clouds(d, [[806, 150, 58], [640, 96, 38], [196, 360, 44], [838, 420, 48]]);
  birds(d, [[330, 180], [700, 240]]);
  d.path('fields', 'Field / patchwork below', [{ x: 90, y: 886 }, { x: 90, y: 792, out: [360, 756] }, { x: 660, y: 776, in: [520, 804], out: [812, 762] },
    { x: 910, y: 798, in: [874, 782] }, { x: 910, y: 886 }], '#7fae62', { gradient: grad('#a8c884', '#5d8a46', 95) });
  d.poly('field-a', 'Field / golden plot', [[150, 886], [210, 806], [420, 796], [400, 886]], '#e3c26b', op(.9));
  d.poly('field-b', 'Field / green plot', [[600, 886], [640, 800], [850, 806], [880, 886]], '#5d9a52', op(.9));
  tube(d, 'river', 'Field / winding river', [[470, 886], [520, 838], [486, 796]], 26, '#6db1d4', op(.9));
  d.box('farmhouse', 'Farmhouse / walls', 716, 744, 76, 54, 6, '#f2e3c8');
  d.poly('farmhouse-roof', 'Farmhouse / roof', [[708, 748], [754, 712], [800, 748]], '#c8643c');
  // Striped envelope built from layered gore panels.
  d.path('envelope', 'Balloon / envelope', [{ x: 500, y: 128, out: [640, 128] }, { x: 716, y: 300, in: [690, 200], out: [700, 430] },
    { x: 580, y: 560, in: [640, 516] }, { x: 420, y: 560, in: [360, 516] }, { x: 284, y: 300, in: [300, 430], out: [310, 200] }],
    a.base, { gradient: grad(a.light, a.dark, 105) });
  d.path('gore-a', 'Balloon / centre gore', [{ x: 500, y: 128, out: [566, 210] }, { x: 556, y: 420, in: [566, 320], out: [544, 510] },
    { x: 528, y: 560 }, { x: 472, y: 560 }, { x: 456, y: 420, in: [434, 320], out: [434, 210] }], '#f2e3ba', op(.92));
  d.path('gore-b', 'Balloon / side gore left', [{ x: 396, y: 160, out: [356, 280] }, { x: 372, y: 470, in: [362, 380], out: [392, 530] },
    { x: 420, y: 560 }, { x: 448, y: 556 }, { x: 428, y: 380, in: [420, 270] }], mix(a.base, '#ffffff', .34), op(.8));
  d.path('gore-c', 'Balloon / side gore right', [{ x: 604, y: 160, out: [580, 270] }, { x: 572, y: 380, in: [580, 470] },
    { x: 552, y: 556 }, { x: 580, y: 560 }, { x: 628, y: 470, in: [638, 380], out: [644, 280] }], mix(a.base, '#102433', .2), op(.55));
  d.path('envelope-band', 'Balloon / equator band', [{ x: 292, y: 372, out: [500, 420] }, { x: 708, y: 372, in: [500, 420] },
    { x: 694, y: 424 }, { x: 306, y: 424, in: [500, 470] }], a.dark, op(.45));
  d.oval('envelope-hi', 'Balloon / highlight', 372, 196, 110, 170, '#ffffff', op(.34));
  d.poly('mouth', 'Balloon / mouth', [[440, 556], [560, 556], [536, 606], [464, 606]], '#3c2d24');
  d.poly('burner-flame', 'Balloon / burner flame', [[500, 566], [524, 618], [500, 640], [478, 616]], '#f07f2e',
    { gradient: grad('#ffc46b', '#d84e1e') });
  [[452, 600, 442, 676], [548, 600, 558, 676], [476, 606, 470, 676], [524, 606, 530, 676]].forEach(([x1, y1, x2, y2], i) =>
    limb(d, 'rope-' + i, 'Basket / rigging rope ' + (i + 1), x1, y1, x2, y2, 9, 9, '#6d4a33'));
  d.oval('passenger-a', 'Passenger / head', 462, 634, 38, 42, '#c98d64', { gradient: grad('#e3b48c', '#a9714b', 120) });
  d.oval('passenger-b', 'Passenger / head pair', 508, 640, 36, 40, '#8a5a3c', { gradient: grad('#b9854c', '#6e452a', 120) });
  d.box('basket', 'Basket / woven basket', 428, 676, 144, 104, 16, '#a5763f', { gradient: grad('#c99a5e', '#7d5a2e', 95) });
  [706, 736].forEach((y, i) => d.stroke('basket-weave-' + i, 'Basket / weave band ' + (i + 1),
    [{ x: 436, y }, { x: 564, y }], '#7d5a2e', 8));
  d.oval('sandbag-a', 'Basket / sandbag', 404, 706, 40, 56, '#8a7a5e', { gradient: grad('#b4a482', '#6e6046') });
  d.oval('sandbag-b', 'Basket / sandbag pair', 558, 706, 40, 56, '#7d6e54', { gradient: grad('#a89474', '#5d5040') });
  return [{ name: 'Balloon', minPaths: 8, minSpan: 345 }, { name: 'Basket', minPaths: 9 },
    { name: 'Field', minPaths: 4 }, { name: 'Passenger', minPaths: 2 }];
}

function drone(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(300, 856, 400, 36);
  sky(d, 848, 150, 46);
  clouds(d, [[196, 140, 54]]);
  birds(d, [[330, 230]]);
  // Rooftops far below for altitude.
  d.poly('roof-a', 'Rooftop / house roof', [[110, 886], [110, 800], [300, 748], [470, 800], [470, 886]], '#8c5a44',
    { gradient: grad('#b47a5e', '#6e452f', 100) });
  d.poly('roof-b', 'Rooftop / tiled roof', [[520, 886], [540, 812], [716, 762], [892, 816], [892, 886]], '#7a4a3a',
    { gradient: grad('#a46852', '#5d382a', 100) });
  windows(d, 'roof-win', 'Rooftop', 196, 822, 2, 1, 76, 0, 40, 44, '#ffe3a1');
  pine(d, 'tree-a', 492, 880, 120, '#3f6b46');
  // Quadcopter body with four arms and blurred rotor discs.
  const cx = 500, cy = 452;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy], i) => {
    const mx = cx + sx * 238, my = cy + sy * 108;
    limb(d, 'arm-' + i, 'Drone / arm ' + (i + 1), cx + sx * 70, cy + sy * 26, mx, my, 34, 26, mix(a.base, '#102433', .2));
    d.oval('rotor-disc-' + i, 'Rotor / blurred disc ' + (i + 1), mx - 104, my - 30, 208, 60, '#c3d2dc', op(.42));
    d.stroke('rotor-blade-' + i, 'Rotor / blade ' + (i + 1), [{ x: mx - 96, y: my }, { x: mx + 96, y: my }], '#46545f', 10);
    d.oval('motor-' + i, 'Drone / motor ' + (i + 1), mx - 24, my - 24, 48, 48, '#2c3842',
      { gradient: grad('#687684', '#1d2830', 120) });
  });
  d.box('body', 'Drone / body shell', cx - 128, cy - 62, 256, 124, 52, a.base, { gradient: grad(a.light, a.dark, 100) });
  d.box('body-top', 'Drone / top shell', cx - 82, cy - 96, 164, 52, 26, mix(a.base, '#ffffff', .22),
    { gradient: grad(mix(a.base, '#ffffff', .45), a.base, 0) });
  d.oval('body-hi', 'Drone / shell highlight', cx - 86, cy - 46, 104, 40, '#ffffff', op(.45));
  [[cx - 66, cy + 8], [cx + 40, cy + 8]].forEach(([x, y], i) =>
    d.oval('sensor-' + i, 'Drone / obstacle sensor ' + (i + 1), x, y, 28, 28, '#1d2830'));
  d.oval('gimbal', 'Camera / gimbal ball', cx - 40, cy + 52, 80, 80, '#2c3842', { gradient: grad('#687684', '#1d2830', 120) });
  d.oval('lens', 'Camera / lens', cx - 23, cy + 70, 46, 46, '#5da8cc', { gradient: grad('#cfeaf7', '#2c6b94', 120) });
  d.oval('lens-glint', 'Camera / lens glint', cx - 14, cy + 78, 15, 15, '#ffffff', op(.9));
  limb(d, 'leg-a', 'Drone / landing leg', cx - 88, cy + 52, cx - 104, cy + 150, 18, 13, '#46545f');
  limb(d, 'leg-b', 'Drone / landing leg pair', cx + 88, cy + 52, cx + 104, cy + 150, 18, 13, '#46545f');
  limb(d, 'string-a', 'Package / carry string', cx - 30, cy + 128, cx - 52, cy + 196, 8, 8, '#6d4a33');
  limb(d, 'string-b', 'Package / carry string pair', cx + 30, cy + 128, cx + 52, cy + 196, 8, 8, '#6d4a33');
  d.box('package', 'Package / delivery box', cx - 72, cy + 196, 144, 104, 10, '#c99a5e', { gradient: grad('#e3bc82', '#a5763f', 95) });
  d.box('package-tape', 'Package / tape stripe', cx - 13, cy + 196, 26, 104, 4, '#f2e3ba', op(.9));
  [[cx - 170, cy - 190, 120], [cx + 60, cy - 226, 150]].forEach(([x, y, w], i) =>
    d.stroke('signal-' + i, 'Signal / arc ' + (i + 1),
      [{ x, y: y + 44, out: [x + w * .3, y - 12] }, { x: x + w / 2, y, in: [x + w * .32, y - 6], out: [x + w * .68, y - 6] },
       { x: x + w, y: y + 44, in: [x + w * .7, y - 12] }], a.dark, 9));
  return [{ name: 'Drone', minPaths: 14, minSpan: 403 }, { name: 'Rotor', minPaths: 8 },
    { name: 'Package', minPaths: 4 }, { name: 'Camera', minPaths: 3 }, { name: 'Rooftop', minPaths: 4 }];
}

function robot(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(290, 850, 420, 42);
  ground(d, 'Ground / workshop floor', '#7d8b99', 812);
  gear(d, 'gear-a', 'Gear', 196, 300, 76, '#93a5b5');
  gear(d, 'gear-b', 'Gear', 816, 392, 58, '#c9a44e');
  [[176, 560, 268, 560], [176, 560, 176, 648], [732, 620, 828, 620], [828, 620, 828, 700]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('circuit-' + i, 'Circuit / trace ' + (i + 1), [{ x: x1, y: y1 }, { x: x2, y: y2 }], a.dark, 8));
  [[268, 560], [732, 620]].forEach(([x, y], i) => d.oval('circuit-node-' + i, 'Circuit / node ' + (i + 1), x - 13, y - 13, 26, 26, a.base));
  limb(d, 'leg-a', 'Robot / leg left', 442, 700, 430, 812, 52, 42, '#687684', { gradient: grad('#aebbc6', '#54626f', 0) });
  limb(d, 'leg-b', 'Robot / leg right', 560, 700, 574, 812, 52, 42, '#5d6b78', { gradient: grad('#9fb0bc', '#46545f', 0) });
  d.box('foot-a', 'Robot / foot left', 376, 806, 112, 36, 16, '#2c3842');
  d.box('foot-b', 'Robot / foot right', 520, 806, 112, 36, 16, '#2c3842');
  limb(d, 'arm-a', 'Robot / arm left', 372, 500, 272, 620, 48, 38, '#7d8b99', { gradient: grad('#b4c2cc', '#5d6b78', 0) });
  limb(d, 'arm-b', 'Robot / arm right raised', 630, 492, 742, 392, 48, 38, '#7d8b99', { gradient: grad('#b4c2cc', '#5d6b78', 0) });
  d.oval('hand-a', 'Robot / hand left', 232, 606, 66, 66, a.base, { gradient: grad(a.light, a.dark, 120) });
  d.oval('hand-b', 'Robot / hand right', 716, 330, 66, 66, a.base, { gradient: grad(a.light, a.dark, 120) });
  d.box('torso', 'Robot / torso shell', 356, 452, 290, 268, 58, a.base, { gradient: grad(a.light, a.dark, 100) });
  d.box('chest-panel', 'Robot / chest panel', 412, 508, 178, 150, 30, '#22364a', { gradient: grad('#33506b', '#162635', 110) });
  d.path('core', 'Robot / heart core', [{ x: 501, y: 626, out: [452, 586] }, { x: 446, y: 540, in: [442, 556], out: [446, 518] },
    { x: 486, y: 526, in: [468, 520], out: [498, 536] }, { x: 501, y: 548 }, { x: 516, y: 526, in: [504, 536], out: [534, 520] },
    { x: 556, y: 540, in: [556, 518], out: [560, 556] }, { x: 501, y: 626, in: [550, 586] }], '#e86a7a',
    { gradient: grad('#f5a3ae', '#c84b5e') });
  [[448, 690, '#f0bd45'], [501, 690, '#5db8a6'], [554, 690, '#5da8cc']].forEach(([x, y, c], i) =>
    d.oval('button-' + i, 'Robot / chest button ' + (i + 1), (x as number) - 15, (y as number) - 15, 30, 30, c as string));
  d.box('neck', 'Robot / neck ring', 462, 420, 78, 40, 12, '#54626f');
  d.box('head', 'Robot / head shell', 362, 196, 278, 232, 78, mix(a.base, '#ffffff', .14),
    { gradient: grad(mix(a.base, '#ffffff', .5), a.base, 100) });
  d.box('face-screen', 'Robot / face screen', 396, 240, 210, 146, 58, '#162635', { gradient: grad('#2c4462', '#101c28', 110) });
  eye(d, 'eye-a', 'Robot / eye left', 458, 306, 21, '#8fe3f2');
  eye(d, 'eye-b', 'Robot / eye right', 546, 306, 21, '#8fe3f2');
  d.stroke('mouth', 'Robot / smile', [{ x: 466, y: 348, out: [501, 372] }, { x: 538, y: 348, in: [501, 372] }], '#8fe3f2', 9);
  d.oval('cheek-a', 'Robot / cheek glow', 416, 336, 40, 24, '#e87a9a', op(.55));
  d.oval('cheek-b', 'Robot / cheek glow pair', 548, 336, 40, 24, '#e87a9a', op(.55));
  limb(d, 'antenna', 'Robot / antenna', 501, 200, 501, 124, 15, 11, '#54626f');
  d.oval('antenna-ball', 'Robot / antenna light', 476, 84, 50, 50, '#f0bd45', { gradient: grad('#ffe89a', '#dd9426', 120) });
  d.oval('ear-a', 'Robot / ear disc left', 326, 286, 44, 76, '#54626f', { gradient: grad('#93a5b5', '#3c4a56', 0) });
  d.oval('ear-b', 'Robot / ear disc right', 632, 286, 44, 76, '#54626f', { gradient: grad('#93a5b5', '#3c4a56', 0) });
  spark(d, 'spark-a', 'Sparkle / one', 760, 210, 20); spark(d, 'spark-b', 'Sparkle / two', 238, 452, 15);
  return [{ name: 'Robot', minPaths: 24, minSpan: 331 }, { name: 'Gear', minPaths: 4 },
    { name: 'Circuit', minPaths: 6 }];
}

/* ---- heritage: temple, pyramid, hut ---- */
function temple(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 852, 700, 40);
  sky(d, 140, 150, 44);
  clouds(d, [[824, 132, 52]]);
  ground(d, 'Ground / temple courtyard', '#a8a284', 800);
  tree(d, 'tree-a', 150, 806, 108, '#4d7d4a');
  d.box('step-a', 'Temple / lowest step', 238, 788, 524, 34, 8, '#9c8a72', { gradient: grad('#c2ae92', '#7d6c56', 0) });
  d.box('step-b', 'Temple / middle step', 272, 754, 456, 34, 8, '#a89478', { gradient: grad('#cbb69a', '#87745c', 0) });
  d.box('platform', 'Temple / platform', 306, 716, 388, 40, 8, '#b4a082', { gradient: grad('#d3be9e', '#94805f', 0) });
  d.box('sanctum', 'Temple / sanctum wall', 386, 470, 228, 250, 10, '#c8a87e', { gradient: grad('#e3cba4', '#a8875e', 0) });
  d.path('doorway', 'Temple / doorway arch', [{ x: 452, y: 720 }, { x: 452, y: 566, out: [452, 512] }, { x: 500, y: 512, in: [470, 512], out: [530, 512] },
    { x: 548, y: 566, in: [548, 512] }, { x: 548, y: 720 }], '#3a2a1e', { gradient: grad('#5d4630', '#241a12', 95) });
  [330, 396, 578, 644].forEach((x, i) => {
    d.box('pillar-' + i, 'Pillar / carved column ' + (i + 1), x, 520, 34, 200, 10, '#d8bc94',
      { gradient: grad('#f0dcba', '#b09468', 0) });
    d.box('pillar-cap-' + i, 'Pillar / capital ' + (i + 1), x - 8, 496, 50, 28, 8, '#b09468');
  });
  d.box('entablature', 'Temple / entablature', 306, 462, 388, 38, 9, '#a8875e', { gradient: grad('#c8a87e', '#877052', 0) });
  // Stepped shikhara tower with finial and flag.
  [[392, 404, 216, 62], [418, 348, 164, 60], [442, 296, 116, 56], [464, 250, 72, 50]].forEach(([x, y, w, h], i) =>
    d.poly('shikhara-' + i, 'Shikhara / tier ' + (i + 1), [[x, y + h], [x + 18, y], [x + w - 18, y], [x + w, y + h]],
      i % 2 ? '#c09a6e' : '#cda87c', { gradient: grad('#e8d0a8', '#a37f52', 0) }));
  d.oval('finial', 'Shikhara / golden finial', 478, 206, 44, 44, '#e8b84e', { gradient: grad('#ffe89a', '#c8922e', 120) });
  limb(d, 'flag-pole', 'Temple / flag pole', 500, 210, 500, 138, 9, 7, '#6d4a33');
  d.poly('flag', 'Temple / pennant flag', [[500, 138], [574, 156], [500, 180]], a.base, { gradient: grad(a.light, a.dark) });
  [[214, 640], [716, 640]].forEach(([x, y], i) => {
    d.box('shrine-' + i, 'Shrine / side shrine ' + (i + 1), x, y, 86, 84, 8, '#c8a87e', { gradient: grad('#e3cba4', '#a8875e', 0) });
    d.poly('shrine-roof-' + i, 'Shrine / shrine roof ' + (i + 1), [[x - 8, y + 4], [x + 43, y - 52], [x + 94, y + 4]], '#a37f52',
      { gradient: grad('#cda87c', '#7d5f3a') });
  });
  for (let i = 0; i < 5; i++) {
    const t = i / 4, x = 438 + t * 124, y = 540 - Math.sin(t * Math.PI) * 44;
    d.oval('garland-' + i, 'Garland / marigold ' + (i + 1), x - 12, y - 12, 24, 24, i % 2 ? '#e87a3c' : '#f0bd45');
  }
  [[398, 772], [586, 772]].forEach(([x, y], i) => {
    d.poly('diya-' + i, 'Lamp / clay diya ' + (i + 1), [[x - 30, y], [x + 30, y], [x + 16, y + 20], [x - 16, y + 20]], '#a85a34');
    d.oval('diya-flame-' + i, 'Lamp / diya flame ' + (i + 1), x - 9, y - 30, 18, 30, '#f5a83c',
      { gradient: grad('#ffe89a', '#e87a1e') });
  });
  birds(d, [[300, 190]]);
  return [{ name: 'Temple', minPaths: 8, minSpan: 360 }, { name: 'Shikhara', minPaths: 5 },
    { name: 'Pillar', minPaths: 8 }, { name: 'Garland', minPaths: 5 }, { name: 'Lamp', minPaths: 4 }];
}

function pyramid(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 850, 700, 40);
  sky(d, 146, 156, 50, '#f5a83c');
  clouds(d, [[812, 136, 48]]);
  d.path('dune-back', 'Dune / back ridge', [{ x: 90, y: 700 }, { x: 90, y: 596, out: [340, 536] }, { x: 660, y: 578, in: [520, 628], out: [812, 552] },
    { x: 910, y: 606, in: [874, 584] }, { x: 910, y: 700 }], '#e3b877', { gradient: grad('#f2d29a', '#cf9c54', 95) });
  ground(d, 'Ground / desert sand', '#d9a65e', 786);
  d.poly('pyramid-small', 'Pyramid / smaller pyramid', [[596, 760], [742, 470], [888, 760]], '#dcb07c',
    { gradient: grad('#f0d0a0', '#bd8f52', 0) });
  d.poly('pyramid-small-facet', 'Pyramid / smaller facet', [[742, 470], [888, 760], [756, 760]], '#a87f46', op(.5));
  d.poly('pyramid-main', 'Pyramid / great pyramid', [[150, 786], [452, 268], [754, 786]], '#e8c184',
    { gradient: grad('#f7e0b0', '#c99a5e', 0) });
  d.poly('pyramid-facet', 'Pyramid / shaded facet', [[452, 268], [754, 786], [486, 786]], a.base,
    { gradient: grad(a.light, a.dark), appearance: { opacity: .26 } });
  d.poly('capstone', 'Pyramid / golden capstone', [[452, 268], [486, 330], [418, 330]], '#e8b84e',
    { gradient: grad('#ffe89a', '#c8922e') });
  [420, 520, 620, 712].forEach((y, i) => {
    const half = (y - 268) * 0.583;
    d.stroke('course-' + i, 'Pyramid / stone course ' + (i + 1), [{ x: 452 - half, y }, { x: 452 + half, y }], '#b98d52', 7);
  });
  d.poly('entrance', 'Pyramid / entrance passage', [[428, 786], [452, 700], [478, 786]], '#5d4630');
  // Sphinx guardian in front.
  d.poly('sphinx-body', 'Sphinx / lion body', [[596, 850], [620, 762], [800, 752], [852, 800], [852, 850]], '#d8b47e',
    { gradient: grad('#eed09e', '#b08a52', 100) });
  d.box('sphinx-paws', 'Sphinx / front paws', 560, 822, 150, 34, 14, '#cda86e', { gradient: grad('#e8cc96', '#a87f46', 0) });
  d.box('sphinx-head', 'Sphinx / head', 624, 640, 84, 108, 26, '#e3bc82', { gradient: grad('#f5dcac', '#bd9258', 0) });
  d.poly('sphinx-headdress', 'Sphinx / striped headdress', [[606, 664], [624, 606], [708, 606], [728, 664], [714, 756], [676, 724], [656, 756], [618, 756]],
    '#4d7ca8', { gradient: grad('#74a3c8', '#35587c') });
  d.oval('sphinx-eye', 'Sphinx / eye', 678, 678, 13, 13, '#2c211b');
  const palm = (id: string, x: number, y: number, s: number) => {
    tube(d, id + '-trunk', 'Palm / trunk', [[x, y], [x + s * .12, y - s * .55], [x + s * .3, y - s]], s * .13, '#8a6248');
    [[-1, .5], [-.55, .95], [.15, 1.1], [.8, .8], [1.05, .3]].forEach(([fx, fy], i) =>
      d.stroke(id + '-frond-' + i, 'Palm / frond ' + (i + 1),
        [{ x: x + s * .3, y: y - s, out: [x + s * (.3 + fx * .5), y - s * (1 + fy * .42)] },
         { x: x + s * (.3 + fx * .92), y: y - s * (0.86 + fy * .3) }], '#4d8a52', 11));
  };
  palm('palm-a', 196, 848, 150);
  palm('palm-b', 812, 838, 104);
  rock(d, 'rock-a', 330, 852, 78, '#c99a5e'); rock(d, 'rock-b', 520, 862, 60, '#bd8f52');
  birds(d, [[330, 190], [640, 160]]);
  return [{ name: 'Pyramid', minPaths: 10, minSpan: 403 }, { name: 'Sphinx', minPaths: 5 },
    { name: 'Palm', minPaths: 12 }, { name: 'Dune', minPaths: 1 }];
}

function hut(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 850, 660, 40);
  sky(d, 816, 152, 46);
  clouds(d, [[220, 138, 52]]);
  ground(d, 'Ground / village yard', '#8aa86b', 792);
  tree(d, 'tree-a', 158, 812, 150, '#4d8a52');
  [[118, 636], [168, 600]].forEach(([x, y], i) =>
    d.oval('fruit-' + i, 'Tree / mango ' + (i + 1), x, y, 24, 30, '#f0a83c', { gradient: grad('#ffc46b', '#d87f1e', 120) }));
  d.box('walls', 'Hut / mud walls', 330, 520, 360, 262, 18, '#d8b48c', { gradient: grad('#eed2ac', '#b48d5e', 95) });
  d.box('wall-band', 'Hut / painted wall band', 330, 692, 360, 34, 8, a.base, { gradient: grad(a.light, a.dark, 0) });
  d.poly('thatch-main', 'Thatch roof / main layer', [[282, 548], [510, 318], [738, 548], [676, 548], [510, 392], [344, 548]],
    '#b8934e', { gradient: grad('#dcbc74', '#96702e', 95) });
  d.poly('thatch-mid', 'Thatch roof / middle layer', [[316, 500], [510, 330], [704, 500], [656, 500], [510, 388], [364, 500]],
    '#c9a44e', { gradient: grad('#e8cc82', '#a37f34', 95) });
  d.poly('thatch-top', 'Thatch roof / ridge cap', [[420, 402], [510, 312], [600, 402], [556, 402], [510, 354], [464, 402]],
    '#a87f34', { gradient: grad('#dcbc74', '#7d5f24', 95) });
  [452, 512].forEach((y, i) => d.stroke('thatch-line-' + i, 'Thatch roof / straw line ' + (i + 1),
    [{ x: 510 - (y - 300) * .78, y }, { x: 510 + (y - 300) * .78, y }], '#8a6a2a', 7));
  d.box('door', 'Hut / wooden door', 462, 612, 96, 170, 12, '#6d4a33', { gradient: grad('#8a6248', '#4c3222', 0) });
  d.stroke('door-plank', 'Hut / door plank line', [{ x: 510, y: 622 }, { x: 510, y: 772 }], '#3c281a', 7);
  d.oval('door-knob', 'Hut / door knob', 530, 694, 16, 16, '#e8b84e');
  d.box('window', 'Hut / window', 594, 596, 76, 76, 10, '#ffe3a1', { gradient: grad('#fff3c8', '#e8b84e') });
  d.stroke('window-cross-a', 'Hut / window frame', [{ x: 632, y: 600 }, { x: 632, y: 668 }], '#6d4a33', 8);
  d.stroke('window-cross-b', 'Hut / window frame bar', [{ x: 598, y: 634 }, { x: 666, y: 634 }], '#6d4a33', 8);
  d.box('window-left', 'Hut / side window', 362, 596, 62, 62, 10, '#5d4630', { gradient: grad('#7d5f42', '#3c2d1e') });
  [[356, 812], [664, 812]].forEach(([x, y], i) =>
    limb(d, 'porch-post-' + i, 'Hut / porch post ' + (i + 1), x, y, x, y - 210, 17, 14, '#7d5a3a'));
  d.path('path', 'Ground / footpath', [{ x: 462, y: 886 }, { x: 486, y: 788 }, { x: 538, y: 788 }, { x: 586, y: 886 }], '#e3d2b4', op(.92));
  [[612, 806, 52], [668, 818, 42], [396, 822, 44]].forEach(([x, y, s], i) =>
    d.oval('pot-' + i, 'Clay pot / water pot ' + (i + 1), x - s / 2, y - s, s, s, i === 1 ? '#b4684a' : '#a85a34',
      { gradient: grad('#d08a5e', '#7d4026', 120) }));
  for (let i = 0; i < 4; i++) d.box('fence-' + i, 'Fence / bamboo post ' + (i + 1), 724 + i * 56, 730, 12, 92, 5, '#a8a06b');
  d.stroke('fence-rail-a', 'Fence / rail', [{ x: 716, y: 756 }, { x: 906, y: 756 }], '#8a8252', 9);
  d.stroke('fence-rail-b', 'Fence / lower rail', [{ x: 716, y: 792 }, { x: 906, y: 792 }], '#8a8252', 9);
  // Goat grazing by the fence.
  d.oval('goat-body', 'Goat / body', 738, 806, 104, 58, '#e8e2d2', { gradient: grad('#ffffff', '#c9bda2') });
  d.poly('goat-head', 'Goat / head', [[832, 812], [884, 838], [872, 866], [828, 850]], '#ddd2ba', { gradient: grad('#f2ead6', '#b8a888') });
  limb(d, 'goat-leg-a', 'Goat / leg', 762, 856, 758, 896, 15, 11, '#c9bda2');
  limb(d, 'goat-leg-b', 'Goat / leg pair', 816, 856, 820, 896, 15, 11, '#b8a888');
  d.stroke('goat-horn', 'Goat / horn', [{ x: 838, y: 810, out: [822, 782] }, { x: 798, y: 786 }], '#8a7a5e', 9);
  grass(d, [[268, 856], [640, 862]]);
  return [{ name: 'Hut', minPaths: 11, minSpan: 302 }, { name: 'Thatch roof', minPaths: 5 },
    { name: 'Fence', minPaths: 6 }, { name: 'Goat', minPaths: 5 }, { name: 'Clay pot', minPaths: 3 }];
}

/* ---- village life: rickshaw, bullock cart, fishing boat, tea, paddy, flood ---- */
function rickshaw(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(160, 852, 680, 40);
  sky(d, 142, 148, 42);
  d.box('building-a', 'Building / shop house', 640, 330, 150, 330, 10, '#d8a87e', { gradient: grad('#eed2ac', '#b4845a', 0) });
  d.box('building-b', 'Building / town house', 806, 262, 116, 398, 10, '#a8b8c4', { gradient: grad('#c8d6e0', '#7d94a6', 0) });
  windows(d, 'building-win', 'Building', 668, 376, 2, 1, 62, 86, 38, 52, '#bfe3ee');
  pine(d, 'tree-a', 168, 716, 190, '#3f6b46');
  d.path('road', 'Road / street', [{ x: 90, y: 886 }, { x: 90, y: 778, out: [360, 752] }, { x: 660, y: 766, in: [520, 790], out: [812, 754] },
    { x: 910, y: 782, in: [874, 766] }, { x: 910, y: 886 }], '#6b7683', { gradient: grad('#8d99a6', '#4c565f', 95) });
  [190, 520].forEach((x, i) => d.box('road-dash-' + i, 'Road / centre dash ' + (i + 1), x, 826, 96, 15, 7, '#f2e3ba', op(.9)));
  // Passenger bench with folded canopy behind, driver up front.
  d.path('canopy', 'Rickshaw / canopy hood', [{ x: 196, y: 560, out: [200, 392] }, { x: 330, y: 322, in: [256, 348], out: [420, 322] },
    { x: 492, y: 470, in: [478, 390] }, { x: 452, y: 560 }, { x: 300, y: 520 }, { x: 232, y: 560 }], a.base,
    { gradient: grad(a.light, a.dark, 105) });
  d.path('canopy-shade', 'Rickshaw / canopy shade', [{ x: 420, y: 330, out: [478, 390] }, { x: 492, y: 470 }, { x: 452, y: 560 },
    { x: 400, y: 540 }, { x: 402, y: 420 }], a.dark, op(.4));
  [[346, 340, 336, 542]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('canopy-rib-' + i, 'Rickshaw / canopy rib ' + (i + 1),
      [{ x: x1, y: y1, out: [(x1 + x2) / 2 - 26, (y1 + y2) / 2] }, { x: x2, y: y2 }], a.dark, 8));
  d.box('bench', 'Rickshaw / passenger bench', 262, 556, 228, 52, 18, '#8c4a34', { gradient: grad('#b4684a', '#6e3826', 0) });
  d.box('bench-back', 'Rickshaw / bench backrest', 246, 462, 52, 116, 18, '#7d4030', { gradient: grad('#a85a44', '#5d2e20', 0) });
  d.box('footboard', 'Rickshaw / footboard', 300, 668, 220, 26, 9, '#54626f', { gradient: grad('#7d8b99', '#3c4a56', 0) });
  tube(d, 'frame-a', 'Rickshaw / frame tube', [[386, 640], [560, 646], [688, 612]], 20, '#2c6b6e', { gradient: grad('#4d9a9e', '#1d4a4e') });
  tube(d, 'frame-b', 'Rickshaw / seat tube', [[560, 646], [596, 540]], 19, '#2c6b6e');
  tube(d, 'frame-c', 'Rickshaw / fork tube', [[688, 612], [740, 700]], 17, '#256065');
  d.box('saddle', 'Rickshaw / driver saddle', 556, 512, 92, 30, 14, '#3c2d24');
  d.stroke('handlebar', 'Rickshaw / handlebar', [{ x: 640, y: 508, out: [700, 486] }, { x: 738, y: 516, in: [716, 500] }], '#2c3842', 12);
  limb(d, 'stem', 'Rickshaw / handlebar stem', 700, 504, 692, 612, 16, 14, '#46545f');
  wheel(d, 'wheel-back', 'Wheel', 330, 726, 104);
  wheel(d, 'wheel-front', 'Wheel', 752, 736, 92);
  d.oval('chainring', 'Rickshaw / chain ring', 534, 624, 54, 54, 'none', { stroke: '#7d8b99', width: 10 });
  limb(d, 'pedal-a', 'Rickshaw / pedal crank', 561, 651, 612, 700, 12, 10, '#46545f');
  d.oval('lantern', 'Rickshaw / front lantern', 712, 556, 40, 48, '#ffe3a1', { gradient: grad('#fff3c8', '#e8b84e', 120) });
  // Driver pedalling, passenger seated under the canopy.
  d.oval('driver-head', 'Driver / head', 584, 398, 54, 60, '#8a5a3c', { gradient: grad('#b9854c', '#6e452a', 120) });
  d.path('driver-cap', 'Driver / cap', [{ x: 580, y: 424 }, { x: 588, y: 392, out: [612, 378] }, { x: 640, y: 400, in: [632, 384] }, { x: 662, y: 420 }, { x: 618, y: 416 }],
    '#e8a13c', { gradient: grad('#f5c95e', '#c47c24') });
  limb(d, 'driver-torso', 'Driver / torso', 606, 462, 592, 548, 62, 52, '#4d7ca8', { gradient: grad('#74a3c8', '#35587c', 0) });
  limb(d, 'driver-arm', 'Driver / arm to handlebar', 616, 478, 696, 510, 24, 18, '#8a5a3c');
  limb(d, 'driver-leg-a', 'Driver / pedalling leg', 592, 552, 614, 694, 32, 22, '#3c4a63');
  limb(d, 'driver-leg-b', 'Driver / leg pair', 580, 556, 524, 648, 32, 22, '#33405a');
  d.oval('passenger-head', 'Passenger / head', 352, 436, 52, 58, '#c98d64', { gradient: grad('#e3b48c', '#a9714b', 120) });
  d.path('passenger-hair', 'Passenger / hair', [{ x: 348, y: 470 }, { x: 352, y: 434, out: [380, 420] }, { x: 406, y: 446, in: [398, 428] },
    { x: 404, y: 486 }, { x: 380, y: 462 }], '#2c211b');
  limb(d, 'passenger-torso', 'Passenger / torso', 380, 498, 388, 570, 58, 50, '#c84b7a', { gradient: grad('#e07aa3', '#9c3860', 0) });
  return [{ name: 'Rickshaw', minPaths: 14, minSpan: 403 }, { name: 'Wheel', minPaths: 8 },
    { name: 'Driver', minPaths: 6 }, { name: 'Passenger', minPaths: 3 }, { name: 'Building', minPaths: 4 }];
}

function bullockcart(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 854, 700, 40);
  sky(d, 146, 150, 44);
  d.oval('hill-back', 'Hill / distant slope', 40, 540, 920, 320, '#9ab87c', { gradient: grad('#c2d49e', '#74945c', 100) });
  ground(d, 'Ground / dirt track', '#c9a86e', 788);
  pine(d, 'tree-a', 862, 806, 170, '#3f6b46');
  // Cart bed heaped with hay and sacks.
  d.box('bed', 'Cart / wooden bed', 168, 540, 340, 44, 10, '#8a6248', { gradient: grad('#b0855e', '#6e4c34', 0) });
  limb(d, 'rail-a', 'Cart / side rail', 182, 540, 182, 446, 14, 11, '#7d5a3a');
  limb(d, 'rail-top', 'Cart / rail top bar', 182, 452, 494, 452, 13, 13, '#8a6a42');
  blob(d, 'hay-a', 'Hay / main heap', 318, 452, 118, '#e3c26b', { gradient: grad('#f5dc96', '#c49a42') });
  [[300, 416], [392, 436]].forEach(([x, y], i) =>
    d.stroke('hay-strand-' + i, 'Hay / loose strand ' + (i + 1), [{ x, y, out: [x + 30, y - 26] }, { x: x + 66, y: y - 6 }], '#c49a42', 8));
  d.oval('sack-b', 'Sack / grain sack pair', 452, 486, 66, 72, a.base, { gradient: grad(a.light, a.dark) });
  wheel(d, 'wheel-a', 'Wheel', 252, 716, 112);
  wheel(d, 'wheel-b', 'Wheel', 452, 716, 112);
  limb(d, 'axle', 'Cart / axle', 252, 716, 452, 716, 20, 20, '#5d4030');
  limb(d, 'shaft-a', 'Cart / pulling shaft', 500, 576, 664, 620, 17, 13, '#7d5a3a');
  limb(d, 'shaft-b', 'Cart / pulling shaft pair', 500, 612, 660, 664, 17, 13, '#6e4c34');
  // Bullock in harness.
  d.oval('bullock-body', 'Bullock / body', 620, 560, 216, 118, '#e8e2d2', { gradient: grad('#ffffff', '#c4b8a0', 110) });
  d.oval('bullock-hump', 'Bullock / hump', 760, 522, 76, 62, '#ddd2ba', { gradient: grad('#f2ead6', '#b8a888', 120) });
  d.poly('bullock-head', 'Bullock / head', [[820, 566], [898, 606], [886, 668], [824, 650]], '#e3d8c2', { gradient: grad('#f7efdc', '#bcae94') });
  d.stroke('bullock-horn-a', 'Bullock / horn', [{ x: 838, y: 568, out: [842, 518] }, { x: 886, y: 500 }], '#a89474', 13);
  d.stroke('bullock-horn-b', 'Bullock / horn pair', [{ x: 822, y: 578, out: [806, 532] }, { x: 760, y: 522 }], '#b8a888', 13);
  d.oval('bullock-ear', 'Bullock / ear', 806, 586, 44, 26, '#c9bda2');
  d.oval('bullock-eye', 'Bullock / eye', 852, 606, 13, 13, '#2c211b');
  d.oval('bullock-bell', 'Bullock / neck bell', 800, 664, 30, 36, '#e8b84e', { gradient: grad('#ffe89a', '#c8922e', 120) });
  [[664, 812], [712, 818], [778, 816], [816, 808]].forEach(([x, y], i) =>
    limb(d, 'bullock-leg-' + i, 'Bullock / leg ' + (i + 1), x - 12, 662, x, y, 30, 20, i % 2 ? '#c4b8a0' : '#d8ccb0'));
  tube(d, 'bullock-tail', 'Bullock / tail', [[626, 596], [596, 672], [606, 738]], 16, '#b8a888');
  limb(d, 'yoke', 'Bullock / wooden yoke', 742, 560, 838, 592, 20, 17, '#7d5a3a');
  // Driver perched on the cart front.
  d.oval('driver-head', 'Driver / head', 492, 392, 50, 56, '#8a5a3c', { gradient: grad('#b9854c', '#6e452a', 120) });
  d.path('driver-turban', 'Driver / turban', [{ x: 486, y: 420 }, { x: 494, y: 388, out: [518, 374] }, { x: 546, y: 394, in: [538, 380] },
    { x: 550, y: 422 }, { x: 516, y: 412 }], '#e87a3c', { gradient: grad('#f5a35e', '#c45e24') });
  limb(d, 'driver-torso', 'Driver / torso', 516, 452, 506, 540, 56, 48, '#5d8a9c', { gradient: grad('#84adbd', '#42687a', 0) });
  limb(d, 'driver-arm', 'Driver / arm with reins', 528, 472, 640, 540, 22, 16, '#8a5a3c');
  d.stroke('reins', 'Driver / reins', [{ x: 636, y: 542, out: [740, 566] }, { x: 846, y: 622 }], '#5d4030', 7);
  return [{ name: 'Cart', minPaths: 6, minSpan: 302 }, { name: 'Bullock', minPaths: 14 },
    { name: 'Wheel', minPaths: 8 }, { name: 'Hay', minPaths: 3 }, { name: 'Driver', minPaths: 5 }];
}

function fishingboat(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(180, 856, 640, 36);
  sky(d, 816, 156, 50, '#f5a83c');
  clouds(d, [[230, 138, 54], [500, 100, 38]]);
  birds(d, [[360, 210], [620, 180], [700, 250]]);
  d.poly('distant-boat', 'Distant boat / hull', [[120, 560], [268, 560], [236, 592], [150, 592]], '#5d7a8c', op(.75));
  d.poly('distant-sail', 'Distant boat / sail', [[196, 552], [196, 462], [258, 552]], '#e8eef2', op(.85));
  d.path('sea', 'Sea / fishing water', [{ x: 90, y: 886 }, { x: 90, y: 646, out: [350, 616] }, { x: 660, y: 632, in: [520, 660], out: [812, 618] },
    { x: 910, y: 652, in: [874, 634] }, { x: 910, y: 886 }], '#2f7ca6', { gradient: grad('#63a9cc', '#1f5a7c', 95) });
  waves(d, 'Sea', [[130, 820], [600, 844], [360, 862]], '#bfe0f0');
  d.path('hull', 'Boat / wooden hull', [{ x: 210, y: 640 }, { x: 796, y: 640 }, { x: 716, y: 782, in: [770, 726] },
    { x: 330, y: 782, in: [430, 800] }, { x: 248, y: 700 }], a.base, { gradient: grad(a.light, a.dark, 100) });
  d.path('hull-stripe', 'Boat / hull stripe', [{ x: 226, y: 676 }, { x: 782, y: 676 }, { x: 756, y: 712 }, { x: 256, y: 712 }],
    '#f2e3ba', op(.92));
  d.poly('prow', 'Boat / raised prow', [[772, 648], [848, 566], [862, 584], [806, 668]], mix(a.base, '#102433', .24));
  limb(d, 'mast', 'Boat / mast', 500, 648, 500, 300, 20, 14, '#6d4a33', { gradient: grad('#8a6248', '#4c3222', 0) });
  d.path('sail-main', 'Sail / main sail', [{ x: 518, y: 322, out: [640, 420] }, { x: 676, y: 620, in: [660, 540] }, { x: 518, y: 620 }],
    '#f7efdc', { gradient: grad('#fffaf0', '#dccba6', 105) });
  d.path('sail-shade', 'Sail / sail shade', [{ x: 518, y: 322, out: [570, 440] }, { x: 586, y: 620 }, { x: 518, y: 620 }], '#c9b48e', op(.55));
  d.path('sail-jib', 'Sail / front jib', [{ x: 482, y: 348, out: [400, 460] }, { x: 356, y: 620, in: [386, 548] }, { x: 482, y: 620 }],
    '#f2e3c8', { gradient: grad('#fff6ea', '#d3ba92', 100) });
  d.poly('flag', 'Boat / pennant flag', [[500, 300], [576, 320], [500, 346]], '#e86a5e', { gradient: grad('#f59a8e', '#c84b40') });
  [[500, 312, 838, 580], [500, 312, 262, 636], [500, 470, 700, 636]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('rigging-' + i, 'Boat / rigging line ' + (i + 1), [{ x: x1, y: y1 }, { x: x2, y: y2 }], '#3c4a56', 6));
  // Fisherman hauling a net full of fish over the side.
  d.oval('fisher-head', 'Fisherman / head', 316, 508, 52, 58, '#8a5a3c', { gradient: grad('#b9854c', '#6e452a', 120) });
  d.poly('fisher-hat', 'Fisherman / straw hat', [[292, 522], [342, 478], [392, 522], [362, 534], [322, 534]], '#e3c26b',
    { gradient: grad('#f5dc96', '#c49a42') });
  limb(d, 'fisher-torso', 'Fisherman / torso', 342, 568, 330, 652, 58, 50, '#4d8a7c', { gradient: grad('#74b3a3', '#35685a', 0) });
  limb(d, 'fisher-arm', 'Fisherman / hauling arm', 356, 584, 446, 640, 24, 18, '#8a5a3c');
  d.path('net', 'Net / cast net', [{ x: 446, y: 640, out: [520, 700] }, { x: 586, y: 796, in: [560, 760] }, { x: 470, y: 830, in: [520, 836] },
    { x: 400, y: 748, in: [412, 690] }], '#dce8d8', { gradient: grad('#f2f7ee', '#b4c8ae'), appearance: { opacity: .72 } });
  [[452, 676, 520, 812], [410, 724, 566, 780], [500, 664, 470, 824]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('net-mesh-' + i, 'Net / mesh line ' + (i + 1), [{ x: x1, y: y1 }, { x: x2, y: y2 }], '#8aa888', 5));
  [[478, 748], [528, 786], [448, 796]].forEach(([x, y], i) =>
    d.oval('net-fish-' + i, 'Net / caught fish ' + (i + 1), x - 30, y - 14, 60, 28, i % 2 ? '#f0a83c' : '#a8c8d8',
      { gradient: grad('#ffffff', i % 2 ? '#d87f1e' : '#6d94a8', 110) }));
  d.box('crate-a', 'Crate / fish crate', 612, 586, 92, 58, 8, '#a5763f', { gradient: grad('#c99a5e', '#7d5a2e', 0) });
  d.box('crate-b', 'Crate / stacked crate', 626, 534, 78, 52, 8, '#96754a', { gradient: grad('#bd9258', '#6e5230', 0) });
  d.oval('lantern', 'Boat / stern lantern', 238, 566, 36, 44, '#ffe3a1', { gradient: grad('#fff3c8', '#e8b84e', 120) });
  [[300, 806], [640, 822]].forEach(([x, y], i) => d.oval('foam-' + i, 'Sea / bow foam ' + (i + 1), x, y, 104, 22, '#eef8fd', op(.85)));
  return [{ name: 'Boat', minPaths: 9, minSpan: 403 }, { name: 'Sail', minPaths: 3 },
    { name: 'Net', minPaths: 7 }, { name: 'Fisherman', minPaths: 4 }, { name: 'Sea', minPaths: 6 }];
}

function teagarden(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 852, 700, 40);
  sky(d, 148, 150, 44);
  clouds(d, [[810, 132, 52]]);
  birds(d, [[340, 190]]);
  d.path('hill-back', 'Hill / far ridge', [{ x: 90, y: 560 }, { x: 90, y: 430, out: [340, 362] }, { x: 660, y: 412, in: [520, 472], out: [812, 384] },
    { x: 910, y: 446, in: [874, 420] }, { x: 910, y: 560 }], '#6d9a5e', { gradient: grad('#97bc84', '#4c7442', 100) });
  d.path('hill-mid', 'Hill / tea slope', [{ x: 90, y: 740 }, { x: 90, y: 576, out: [330, 516] }, { x: 640, y: 556, in: [500, 612], out: [792, 526] },
    { x: 910, y: 586, in: [874, 562] }, { x: 910, y: 740 }], '#558550', { gradient: grad('#7fae72', '#3c6638', 100) });
  ground(d, 'Ground / garden foreground', '#477a44', 780);
  // Contoured rows of clipped tea bushes following the slope.
  const rows: [number, number, number, number][] = [
    [170, 560, 5, 118], [210, 636, 5, 122], [170, 716, 4, 132], [240, 800, 4, 140]];
  rows.forEach(([x0, y, n, dx], r) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * dx + (r % 2) * 34, yy = y + Math.sin(i * 1.3 + r) * 12;
      blob(d, 'bush-' + r + '-' + i, 'Tea bush / clipped bush', x, yy, 52 - r * 3,
        r % 2 ? '#3f7d46' : '#4d8a52', { gradient: grad('#74b183', '#2c5c34') });
    }
  });
  tree(d, 'shade-tree-a', 806, 640, 132, '#3c6638');
  tree(d, 'shade-tree-b', 150, 520, 96, '#477a44');
  d.box('bungalow', 'Bungalow / estate house', 700, 372, 132, 84, 9, '#f2e3c8', { gradient: grad('#fff6ea', '#dcc49c', 0) });
  d.poly('bungalow-roof', 'Bungalow / roof', [[688, 378], [766, 318], [844, 378]], '#8c4a34', { gradient: grad('#b4684a', '#6e3826') });
  tube(d, 'path', 'Ground / garden path', [[452, 886], [500, 800], [462, 720], [520, 648]], 34, '#e3d2b4', op(.92));
  // Picker with a back basket among the bushes.
  person(d, 'picker', 'Picker', 560, 856, 132, a.base, '#8a5a3c', '#7a4a6b');
  d.poly('basket', 'Picker / leaf basket', [[492, 700], [552, 700], [540, 786], [504, 786]], '#a5763f',
    { gradient: grad('#c99a5e', '#7d5a2e', 95) });
  blob(d, 'basket-leaves', 'Picker / gathered leaves', 522, 692, 34, '#5da86e', { gradient: grad('#8cc88f', '#3f7d4c') });
  d.stroke('basket-strap', 'Picker / basket strap', [{ x: 522, y: 706, out: [566, 664] }, { x: 588, y: 716 }], '#6d4a33', 9);
  return [{ name: 'Tea bush', minPaths: 18, minSpan: 460 }, { name: 'Picker', minPaths: 8 },
    { name: 'Hill', minPaths: 2 }, { name: 'Bungalow', minPaths: 2 }];
}

function ricepaddy(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 852, 700, 40);
  sky(d, 820, 150, 48);
  clouds(d, [[230, 136, 52], [500, 100, 36]]);
  birds(d, [[360, 196], [640, 222]]);
  d.path('hill-back', 'Hill / far ridge', [{ x: 90, y: 470 }, { x: 90, y: 380, out: [340, 318] }, { x: 660, y: 362, in: [520, 414], out: [812, 336] },
    { x: 910, y: 392, in: [874, 370] }, { x: 910, y: 470 }], '#7fae72', { gradient: grad('#a8c894', '#5d8a52', 100) });
  // Flooded terraces stepping down, each with sky reflection.
  const terraces: [number, string, string][] = [
    [452, '#8fd0c0', '#5da894'], [548, '#a8dcb4', '#74b884'], [652, '#8fd0c0', '#4d9a8c'], [764, '#b8e4c0', '#7cbc8c']];
  terraces.forEach(([y, c1, c2], i) => {
    d.path('terrace-' + i, 'Paddy / flooded terrace ' + (i + 1),
      [{ x: 96, y: y + 96 }, { x: 96, y: y + 26, out: [360, y - 8] }, { x: 660, y: y + 12, in: [520, y + 44], out: [812, y - 4] },
       { x: 904, y: y + 30, in: [870, y + 12] }, { x: 904, y: y + 96 }],
      c1, { gradient: grad(mix(c1, '#ffffff', .4), c2, 95) });
    d.stroke('bund-' + i, 'Paddy / earthen bund ' + (i + 1),
      [{ x: 110, y: y + 34, out: [380, y] }, { x: 660, y: y + 20, in: [540, y + 48], out: [800, y + 4] }, { x: 896, y: y + 36 }],
      '#8a7a4e', 11);
  });
  waves(d, 'Paddy reflection', [[220, 520], [560, 612], [300, 716]], '#eef8f2');
  // Seedling tufts in neat rows.
  const tufts: Pt[] = [[210, 606], [330, 596], [460, 606], [590, 596], [720, 606], [260, 714], [420, 726], [580, 714], [740, 726], [340, 832], [560, 840]];
  tufts.forEach(([x, y], i) => d.poly('seedling-' + i, 'Seedling / rice tuft ' + (i + 1),
    [[x - 17, y], [x - 12, y - 40], [x - 5, y - 10], [x, y - 52], [x + 6, y - 12], [x + 14, y - 42], [x + 18, y]],
    '#4da86e', { gradient: grad('#8cc88f', '#357a4c') }));
  // Farmer bent over transplanting, conical hat.
  limb(d, 'farmer-leg-a', 'Farmer / leg in water', 452, 788, 440, 868, 30, 22, '#5d6b52');
  limb(d, 'farmer-leg-b', 'Farmer / leg pair', 492, 788, 508, 868, 30, 22, '#4c5a44');
  limb(d, 'farmer-torso', 'Farmer / bent torso', 472, 792, 556, 700, 58, 48, a.base, { gradient: grad(a.light, a.dark, 0) });
  limb(d, 'farmer-arm', 'Farmer / planting arm', 548, 712, 612, 806, 24, 17, '#8a5a3c');
  d.oval('farmer-head', 'Farmer / head', 556, 648, 50, 56, '#8a5a3c', { gradient: grad('#b9854c', '#6e452a', 120) });
  d.poly('farmer-hat', 'Farmer / conical hat', [[510, 664], [582, 596], [654, 664], [612, 680], [552, 680]], '#e3c26b',
    { gradient: grad('#f5dc96', '#c49a42') });
  d.poly('seedling-bundle', 'Farmer / seedling bundle', [[600, 812], [612, 768], [624, 812], [634, 774], [640, 814]], '#5db87c');
  d.box('hut-walls', 'Hut / field hut', 138, 352, 104, 76, 8, '#d8b48c', { gradient: grad('#eed2ac', '#b48d5e', 0) });
  d.poly('hut-roof', 'Hut / thatch roof', [[122, 358], [190, 296], [258, 358]], '#b8934e', { gradient: grad('#dcbc74', '#96702e') });
  tree(d, 'tree-a', 866, 560, 104, '#4d8a52');
  return [{ name: 'Paddy', minPaths: 8, minSpan: 547 }, { name: 'Seedling', minPaths: 11 },
    { name: 'Farmer', minPaths: 7 }, { name: 'Paddy reflection', minPaths: 3 }];
}

function flood(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 856, 660, 36);
  blob(d, 'storm-a', 'Storm cloud / dark mass', 300, 170, 104, '#5d6b7c', { gradient: grad('#7d8b9c', '#42505e') });
  blob(d, 'storm-b', 'Storm cloud / heavy mass', 540, 138, 118, '#4c5a6b', { gradient: grad('#687684', '#34424f') });
  blob(d, 'storm-c', 'Storm cloud / trailing mass', 770, 176, 92, '#5d6b7c', { gradient: grad('#7d8b9c', '#42505e') });
  d.poly('lightning', 'Storm cloud / lightning bolt', [[586, 238], [516, 392], [564, 392], [526, 500], [646, 348], [590, 348], [640, 238]],
    '#f0bd45', { gradient: grad('#ffe89a', '#dd9426') });
  // Half-submerged house with people waiting on the roof.
  d.box('house-walls', 'House / submerged walls', 300, 470, 300, 220, 12, '#e8dcc2', { gradient: grad('#fff6ea', '#c9b48e', 95) });
  d.poly('house-roof', 'House / roof refuge', [[272, 482], [450, 356], [628, 482]], '#8c4a34', { gradient: grad('#b4684a', '#6e3826') });
  d.box('house-window', 'House / upper window', 336, 516, 62, 74, 8, '#7fc0de', { gradient: grad('#bfe6f5', '#4d94bc') });
  d.box('house-window-b', 'House / upper window pair', 502, 516, 62, 74, 8, '#ffe3a1', { gradient: grad('#fff3c8', '#e8b84e') });
  figure(d, 'roof-person-a', 'Stranded family', 408, 452, 74, a.base, '#8a5a3c');
  figure(d, 'roof-person-b', 'Stranded family', 492, 446, 66, '#c84b7a', '#c98d64');
  limb(d, 'pole', 'Pole / tilted power pole', 742, 700, 700, 420, 20, 14, '#5d4630');
  limb(d, 'pole-cross', 'Pole / cross arm', 636, 462, 768, 440, 14, 14, '#6d5440');
  d.stroke('pole-wire', 'Pole / sagging wire', [{ x: 642, y: 466, out: [560, 560] }, { x: 470, y: 540 }], '#2c3842', 6);
  tree(d, 'tree-a', 176, 720, 128, '#3f6b46');
  // Floodwater covering the lower half of everything.
  d.path('water', 'Flood water / risen river', [{ x: 90, y: 886 }, { x: 90, y: 668, out: [340, 636] }, { x: 660, y: 656, in: [520, 686], out: [812, 640] },
    { x: 910, y: 676, in: [874, 658] }, { x: 910, y: 886 }], '#3a6b7c', { gradient: grad('#5d94a6', '#244a56', 95) });
  waves(d, 'Flood water', [[140, 740], [560, 780], [330, 838]], '#cfe6ee');
  d.path('water-foam', 'Flood water / foam line', [{ x: 96, y: 684, out: [360, 650] }, { x: 660, y: 668, in: [520, 696], out: [810, 654] },
    { x: 904, y: 688 }, { x: 904, y: 712 }, { x: 660, y: 692, in: [810, 678] }, { x: 96, y: 708, in: [360, 674] }], '#e6f2f6', op(.75));
  // Rescue boat rowing toward the house.
  d.path('boat-hull', 'Rescue boat / hull', [{ x: 560, y: 756 }, { x: 856, y: 756 }, { x: 796, y: 830 }, { x: 622, y: 830 }],
    '#e87a3c', { gradient: grad('#f5a35e', '#c45e24', 100) });
  d.box('boat-stripe', 'Rescue boat / hull stripe', 584, 756, 248, 20, 8, '#f2e3ba');
  figure(d, 'rescuer', 'Rescuer', 668, 758, 92, '#e8b84e', '#8a5a3c');
  figure(d, 'rescued', 'Rescued child', 772, 762, 70, '#5da8cc', '#c98d64');
  limb(d, 'oar', 'Rescue boat / oar', 700, 700, 606, 812, 15, 11, '#8a6248');
  d.poly('oar-blade', 'Rescue boat / oar blade', [[606, 812], [574, 856], [606, 868], [630, 830]], '#a5763f');
  [[220, 780, -8], [360, 824, 6], [150, 852, 4]].forEach(([x, y, tilt], i) =>
    d.poly('debris-' + i, 'Debris / floating plank ' + (i + 1),
      [[x - 66, y + tilt], [x + 66, y - tilt], [x + 60, y + 20 - tilt], [x - 60, y + 20 + tilt]], '#a8845e',
      { gradient: grad('#c9a878', '#82643e', 0) }));
  d.box('barrel', 'Debris / floating barrel', 452, 776, 58, 72, 20, '#5d8a9c', { gradient: grad('#84adbd', '#42687a', 0) });
  for (let i = 0; i < 8; i++) {
    const x = 150 + i * 104, y = 300 + (i % 3) * 66;
    d.stroke('rain-' + i, 'Rain / falling streak ' + (i + 1), [{ x, y }, { x: x - 20, y: y + 58 }], '#9fd0e8', 7);
  }
  return [{ name: 'Flood water', minPaths: 5, minSpan: 547 }, { name: 'House', minPaths: 4 },
    { name: 'Rescue boat', minPaths: 4 }, { name: 'Storm cloud', minPaths: 4 }, { name: 'Rain', minPaths: 8 }];
}

/* ---- disaster & civic: drought, wildfire, earthquake, crowd, parliament, court, hospital ---- */
function drought(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 852, 660, 40);
  sky(d, 500, 190, 76, '#f5a83c');
  [[392, 120], [608, 120], [368, 252], [632, 252]].forEach(([x, y], i) =>
    d.stroke('heat-' + i, 'Sun / heat ray ' + (i + 1), [{ x, y }, { x: x + (x < 500 ? -44 : 44), y: y + (y < 190 ? -30 : 34) }], '#f0a83c', 11));
  d.path('hills', 'Hill / parched ridge', [{ x: 90, y: 620 }, { x: 90, y: 520, out: [340, 464] }, { x: 660, y: 500, in: [520, 552], out: [812, 476] },
    { x: 910, y: 530, in: [874, 508] }, { x: 910, y: 620 }], '#d9b47e', { gradient: grad('#eed09e', '#b89258', 100) });
  ground(d, 'Ground / cracked earth', '#c9a86e', 640);
  // Branching cracks across the dry lakebed.
  const cracks: [number, number, number, number][] = [
    [180, 760, 380, 720], [380, 720, 520, 776], [520, 776, 740, 736], [300, 836, 520, 800],
    [520, 800, 760, 844], [420, 700, 460, 800], [640, 700, 600, 806]];
  cracks.forEach(([x1, y1, x2, y2], i) =>
    d.stroke('crack-' + i, 'Crack / fissure ' + (i + 1),
      [{ x: x1, y: y1, out: [(x1 + x2) / 2 + 24, (y1 + y2) / 2 - 18] }, { x: (x1 + x2) / 2, y: (y1 + y2) / 2 + 10 },
       { x: x2, y: y2 }], '#6e5230', 9));
  [[260, 716], [580, 724], [700, 800]].forEach(([x, y], i) =>
    d.poly('plate-' + i, 'Crack / curled mud plate ' + (i + 1),
      [[x - 56, y], [x - 20, y - 26], [x + 44, y - 18], [x + 58, y + 12], [x, y + 22]], '#dcbc82',
      { gradient: grad('#f0d8a8', '#b89258') }));
  // Dead tree, dry well, bones.
  tube(d, 'dead-trunk', 'Dead tree / trunk', [[226, 760], [238, 620], [230, 500]], 40, '#7d6a54', { gradient: grad('#a89474', '#5d4c3a') });
  limb(d, 'dead-branch-a', 'Dead tree / bare branch', 234, 560, 140, 462, 22, 9, '#6e5c46');
  limb(d, 'dead-branch-b', 'Dead tree / bare branch pair', 232, 528, 330, 438, 20, 8, '#7d6a54');
  limb(d, 'dead-branch-c', 'Dead tree / twig', 176, 500, 140, 420, 12, 5, '#6e5c46');
  limb(d, 'dead-branch-d', 'Dead tree / twig pair', 286, 480, 348, 410, 12, 5, '#7d6a54');
  d.oval('well-ring', 'Well / stone ring', 640, 724, 190, 64, '#9c8a72', { gradient: grad('#c2ae92', '#7d6c56') });
  d.oval('well-mouth', 'Well / dry mouth', 664, 734, 142, 42, '#3a2f24');
  limb(d, 'well-post-a', 'Well / post', 656, 740, 656, 592, 18, 14, '#7d5a3a');
  limb(d, 'well-post-b', 'Well / post pair', 814, 740, 814, 592, 18, 14, '#6e4c34');
  d.poly('well-roof', 'Well / little roof', [[624, 600], [735, 522], [846, 600]], a.base, { gradient: grad(a.light, a.dark) });
  d.stroke('well-rope', 'Well / rope', [{ x: 735, y: 596 }, { x: 735, y: 680 }], '#5d4630', 7);
  d.poly('well-bucket', 'Well / empty bucket', [[706, 680], [764, 680], [754, 732], [716, 732]], '#8a6248',
    { gradient: grad('#b0855e', '#6e4c34', 95) });
  [[420, 848], [462, 856], [504, 848]].forEach(([x, y], i) =>
    d.stroke('rib-' + i, 'Bones / rib ' + (i + 1),
      [{ x, y, out: [x + 8, y - 52] }, { x: x + 44, y: y - 6, in: [x + 34, y - 48] }], '#f2ead6', 11));
  d.poly('skull', 'Bones / skull', [[540, 820], [596, 812], [614, 846], [580, 868], [546, 856]], '#efe6d2',
    { gradient: grad('#fffaf0', '#d3c4a4') });
  d.oval('pot-tipped', 'Clay pot / empty tipped pot', 330, 812, 64, 52, '#a85a34', { gradient: grad('#d08a5e', '#7d4026', 120) });
  blob(d, 'dust-a', 'Dust / haze cloud', 820, 420, 56, '#e3cfa4', op(.5));
  blob(d, 'dust-b', 'Dust / drifting haze', 180, 380, 44, '#e8d8b4', op(.45));
  birds(d, [[330, 300], [700, 330]], '#6e5230');
  return [{ name: 'Crack', minPaths: 10, minSpan: 403 }, { name: 'Dead tree', minPaths: 5 },
    { name: 'Well', minPaths: 7 }, { name: 'Bones', minPaths: 4 }, { name: 'Sun', minPaths: 4 }];
}

function wildfire(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 854, 700, 40);
  d.box('smoky-sky', 'Sky / smoke-filled panel', 96, 96, 808, 620, 60, '#6b4a3a', { gradient: grad('#96684e', '#463026', 110) });
  d.oval('hazy-sun', 'Sky / hazy sun', 742, 142, 104, 104, '#f5c95e', op(.75));
  d.path('hill', 'Hill / burning ridge', [{ x: 90, y: 760 }, { x: 90, y: 600, out: [340, 540] }, { x: 660, y: 580, in: [520, 636], out: [812, 556] },
    { x: 910, y: 616, in: [874, 594] }, { x: 910, y: 760 }], '#4c3a30', { gradient: grad('#6e5444', '#33261e', 100) });
  ground(d, 'Ground / scorched earth', '#3a2c24', 788);
  const pines: [number, number, number, string][] = [
    [196, 726, 240, '#2c3a2c'], [330, 706, 286, '#24301f'], [500, 716, 262, '#2c3a2c'],
    [668, 700, 296, '#1e2a1c'], [812, 722, 232, '#2c3a2c']];
  pines.forEach(([x, y, s, c], i) => pine(d, 'pine-' + i, x, y, s, c));
  // Layered flame tongues climbing the trees.
  const flames: [number, number, number][] = [[330, 640, 150], [500, 656, 132], [668, 632, 164], [240, 700, 96], [760, 692, 104], [420, 716, 88]];
  flames.forEach(([x, y, s], i) => {
    d.poly('flame-' + i, 'Flame / fire tongue ' + (i + 1),
      [[x - s * .34, y], [x - s * .12, y - s * .62], [x + s * .06, y - s], [x + s * .2, y - s * .58], [x + s * .36, y]],
      '#e86a2a', { gradient: grad('#ffc46b', '#c63f16', 95) });
    d.poly('flame-core-' + i, 'Flame / bright core ' + (i + 1),
      [[x - s * .17, y], [x - s * .04, y - s * .44], [x + s * .08, y - s * .66], [x + s * .18, y]], '#f5c95e',
      { gradient: grad('#fff3c8', '#e8a13c', 95) });
  });
  d.path('fire-front', 'Flame / ground fire front', [{ x: 110, y: 838, out: [340, 786] }, { x: 660, y: 800, in: [520, 836], out: [812, 790] },
    { x: 900, y: 826 }, { x: 900, y: 866 }, { x: 110, y: 866 }], '#d84e1e', { gradient: grad('#f5a83c', '#a83212', 95), appearance: { opacity: .9 } });
  blob(d, 'smoke-a', 'Smoke / dark plume', 360, 300, 104, '#4c423c', { gradient: grad('#6e6058', '#332c28') });
  blob(d, 'smoke-b', 'Smoke / rising plume', 560, 238, 118, '#3e3630', { gradient: grad('#5d524c', '#2a2420') });
  blob(d, 'smoke-c', 'Smoke / drifting plume', 740, 322, 88, '#55483f', op(.9));
  blob(d, 'smoke-d', 'Smoke / low haze', 210, 420, 72, '#5d4c42', op(.8));
  [[280, 520], [452, 470], [620, 512], [786, 470], [540, 600]].forEach(([x, y], i) =>
    spark(d, 'ember-' + i, 'Ember / flying spark ' + (i + 1), x, y, 16, '#f5a83c'));
  // Deer fleeing the fire line.
  d.oval('deer-body', 'Deer / body', 596, 756, 150, 74, '#a8764e', { gradient: grad('#c99a68', '#7d5636', 110) });
  tube(d, 'deer-neck', 'Deer / neck', [[730, 776], [776, 716]], 38, '#a8764e');
  d.poly('deer-head', 'Deer / head', [[756, 684], [824, 700], [830, 732], [776, 744]], '#b9855a', { gradient: grad('#dcb07c', '#8a6240') });
  d.stroke('deer-antler', 'Deer / antlers', [{ x: 772, y: 688, out: [756, 640] }, { x: 722, y: 624 }], '#6e4c34', 10);
  [[624, 876], [668, 882], [706, 878], [734, 868]].forEach(([x, y], i) =>
    limb(d, 'deer-leg-' + i, 'Deer / running leg ' + (i + 1), x - 16, 816, x, y, 22, 13, i % 2 ? '#8a6240' : '#9c7048'));
  d.oval('deer-eye', 'Deer / eye', 792, 710, 11, 11, '#2c211b');
  birds(d, [[220, 240], [330, 196], [820, 420]], '#2c211b');
  void a;
  return [{ name: 'Flame', minPaths: 13, minSpan: 460 }, { name: 'Pine', minPaths: 5 },
    { name: 'Smoke', minPaths: 4 }, { name: 'Deer', minPaths: 9 }, { name: 'Ember', minPaths: 5 }];
}

function earthquake(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 856, 700, 40);
  sky(d, 140, 148, 42, '#e8c88a');
  clouds(d, [[820, 140, 56,], [560, 104, 40]] as [number, number, number][]);
  birds(d, [[330, 210], [430, 168], [700, 230]]);
  // Two leaning, cracked buildings.
  d.poly('building-a', 'Building / leaning block', [[168, 760], [196, 330], [420, 306], [436, 760]], '#c8b294',
    { gradient: grad('#e3d2b4', '#a68d68', 95) });
  d.poly('building-a-roof', 'Building / tilted roof', [[182, 336], [308, 262], [434, 312], [420, 344], [196, 368]], '#8c4a34',
    { gradient: grad('#b4684a', '#6e3826') });
  windows(d, 'building-a-win', 'Building', 232, 420, 2, 3, 92, 104, 52, 66, '#7fc0de');
  d.stroke('building-a-crack', 'Building / wall crack',
    [{ x: 330, y: 360, out: [300, 470] }, { x: 348, y: 540, in: [318, 520], out: [322, 640] }, { x: 366, y: 748 }], '#5d4630', 10);
  d.poly('building-b', 'Building / cracked block', [[596, 760], [574, 420], [792, 448], [824, 760]], '#a8b8c4',
    { gradient: grad('#c8d6e0', '#7d94a6', 95) });
  d.poly('building-b-roof', 'Building / slipped roof', [[560, 430], [690, 366], [810, 438], [792, 468], [574, 452]], '#5d6b7c',
    { gradient: grad('#7d8b9c', '#42505e') });
  windows(d, 'building-b-win', 'Building', 626, 516, 2, 2, 88, 104, 50, 64, '#ffe3a1');
  d.stroke('building-b-crack', 'Building / diagonal crack',
    [{ x: 612, y: 470, out: [690, 560] }, { x: 664, y: 640, in: [700, 610] }, { x: 730, y: 752 }], '#42505e', 10);
  // Split ground with a jagged fissure between the halves.
  d.path('ground-left', 'Ground / lifted slab left', [{ x: 90, y: 886 }, { x: 90, y: 776, out: [280, 748] }, { x: 452, y: 766, in: [380, 790] },
    { x: 430, y: 886 }], '#8d99a6', { gradient: grad('#b4c2cc', '#687684', 95) });
  d.path('ground-right', 'Ground / dropped slab right', [{ x: 556, y: 886 }, { x: 574, y: 796, out: [700, 776] }, { x: 910, y: 800, in: [836, 786] },
    { x: 910, y: 886 }], '#7d8b99', { gradient: grad('#a8b8c4', '#5d6b78', 95) });
  d.poly('fissure', 'Crack / ground fissure', [[452, 766], [500, 812], [472, 846], [516, 886], [556, 886], [528, 838], [562, 800], [520, 772], [574, 796]],
    '#241a12', { gradient: grad('#4c3a2a', '#140e08', 95) });
  d.poly('fissure-glow', 'Crack / fissure depth', [[492, 820], [516, 886], [540, 886], [522, 832]], a.base, op(.5));
  [[470, 700, 64], [560, 640, 52], [420, 600, 44], [620, 724, 58]].forEach(([x, y, s], i) =>
    d.poly('debris-' + i, 'Debris / falling rubble ' + (i + 1),
      [[x - s / 2, y], [x - s * .1, y - s * .5], [x + s / 2, y - s * .2], [x + s * .3, y + s * .4], [x - s * .3, y + s * .42]],
      '#9c8a72', { gradient: grad('#c2ae92', '#7d6c56') }));
  blob(d, 'dust-a', 'Dust / collapse cloud', 470, 768, 66, '#c9bda6', op(.82));
  blob(d, 'dust-b', 'Dust / rising cloud', 610, 792, 54, '#b8a888', op(.78));
  blob(d, 'dust-c', 'Dust / drifting cloud', 330, 796, 48, '#d3c6ac', op(.72));
  limb(d, 'lamp-post', 'Lamp post / leaning post', 856, 810, 792, 560, 17, 12, '#3c4a56');
  d.oval('lamp-head', 'Lamp post / lamp head', 758, 520, 52, 52, '#ffe3a1', { gradient: grad('#fff3c8', '#e8b84e', 120) });
  limb(d, 'tree-trunk', 'Tree / leaning trunk', 128, 810, 176, 668, 30, 20, '#6d4a33');
  blob(d, 'tree-canopy', 'Tree / shaken canopy', 196, 612, 76, '#4d7d4a', { gradient: grad('#74a86b', '#35603a') });
  figure(d, 'runner-a', 'Resident', 262, 872, 96, a.base, '#8a5a3c');
  figure(d, 'runner-b', 'Resident', 700, 878, 88, '#4d7ca8', '#c98d64');
  return [{ name: 'Building', minPaths: 16, minSpan: 446 }, { name: 'Crack', minPaths: 2 },
    { name: 'Debris', minPaths: 4 }, { name: 'Dust', minPaths: 3 }, { name: 'Resident', minPaths: 4 }];
}

function crowd(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 856, 700, 38);
  sky(d, 846, 146, 44);
  d.box('building-a', 'Building / city block', 110, 300, 170, 360, 10, '#a8b8c4', { gradient: grad('#c8d6e0', '#7d94a6', 0) });
  d.box('building-b', 'Building / city block pair', 716, 262, 168, 398, 10, '#d8a87e', { gradient: grad('#eed2ac', '#b4845a', 0) });
  windows(d, 'building-win-a', 'Building', 140, 344, 2, 2, 68, 92, 42, 56, '#bfe3ee');
  windows(d, 'building-win-b', 'Building', 748, 310, 2, 2, 68, 92, 42, 56, '#ffe3a1');
  ground(d, 'Ground / city plaza', '#a8a294', 706);
  // Banner poles and bunting over the gathering (no text).
  limb(d, 'pole-a', 'Banner / pole left', 300, 700, 300, 300, 15, 11, '#54626f');
  limb(d, 'pole-b', 'Banner / pole right', 700, 700, 700, 300, 15, 11, '#54626f');
  d.path('banner', 'Banner / blank banner cloth', [{ x: 300, y: 306, out: [440, 344] }, { x: 700, y: 306, in: [560, 344] },
    { x: 700, y: 420 }, { x: 300, y: 420, in: [500, 458] }], a.base, { gradient: grad(a.light, a.dark, 95) });
  d.oval('banner-emblem', 'Banner / round emblem', 456, 330, 88, 88, '#f2e3ba', { gradient: grad('#fff6d8', '#dcc49c', 120) });
  d.stroke('bunting-line', 'Bunting / string', [{ x: 130, y: 470, out: [500, 560] }, { x: 872, y: 470, in: [500, 560] }], '#5d4630', 6);
  const buntColors = ['#e86a5e', '#f0bd45', '#5da87c', '#5da8cc', '#b478c8'];
  buntColors.forEach((c, i) => {
    const x = 232 + i * 134, y = 492 + Math.sin(i / 4 * Math.PI) * 44;
    d.poly('bunting-' + i, 'Bunting / pennant ' + (i + 1), [[x - 34, y], [x + 34, y], [x, y + 62]], c,
      { gradient: grad(mix(c, '#ffffff', .36), c) });
  });
  // Three depth rows of people, larger toward the viewer.
  const shirts = ['#c84b54', '#4d7ca8', '#5da87c', '#e8a13c', '#8c61b7', '#4d9a9e', '#e87a9a', '#7a9a4d'];
  const skins = ['#8a5a3c', '#c98d64', '#a9714b', '#6e452a'];
  void skins;
  const silhouette = (id: string, x: number, y: number, s: number, c: string) =>
    d.path(id, 'Crowd / person', [{ x: x - s * .34, y }, { x: x - s * .3, y: y - s * .62, out: [x - s * .3, y - s * .8] },
      { x: x - s * .2, y: y - s * .86, in: [x - s * .24, y - s * 1.14], out: [x + s * .24, y - s * 1.14] },
      { x: x + s * .3, y: y - s * .62, in: [x + s * .3, y - s * .8] }, { x: x + s * .34, y }],
      c, { gradient: grad(mix(c, '#ffffff', .34), mix(c, '#102433', .3), 100) });
  const row = (y: number, s: number, xs: number[], off: number) => xs.forEach((x, i) =>
    silhouette('person-' + y + '-' + i, x, y, s, shirts[(i + off) % shirts.length]));
  row(726, 74, [240, 340, 440, 540, 640, 740], 0);
  row(806, 96, [196, 320, 448, 576, 700, 812], 3);
  row(892, 118, [268, 428, 592, 748], 5);
  [[300, 600], [500, 566], [700, 606]].forEach(([x, y], i) =>
    spark(d, 'confetti-' + i, 'Confetti / falling piece ' + (i + 1), x, y, 13, buntColors[i % buntColors.length]));
  return [{ name: 'Crowd', minPaths: 16, minSpan: 460 }, { name: 'Building', minPaths: 10 },
    { name: 'Banner', minPaths: 4 }, { name: 'Bunting', minPaths: 6 }];
}

function parliament(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(140, 852, 720, 40);
  sky(d, 138, 148, 44);
  clouds(d, [[824, 134, 52], [600, 98, 36]]);
  ground(d, 'Ground / parliament lawn', '#6d9a5e', 796);
  tree(d, 'tree-a', 138, 812, 112, '#4d7d4a');
  tree(d, 'tree-b', 872, 806, 104, '#558550');
  d.box('step-a', 'Parliament / lowest step', 222, 790, 556, 32, 8, '#9c8a72', { gradient: grad('#c2ae92', '#7d6c56', 0) });
  d.box('step-b', 'Parliament / upper step', 258, 758, 484, 32, 8, '#a89478', { gradient: grad('#cbb69a', '#87745c', 0) });
  d.box('wing-left', 'Parliament / left wing', 196, 540, 168, 222, 10, '#d8c4a4', { gradient: grad('#f0e0c2', '#b49c78', 0) });
  d.box('wing-right', 'Parliament / right wing', 636, 540, 168, 222, 10, '#d8c4a4', { gradient: grad('#f0e0c2', '#b49c78', 0) });
  windows(d, 'wing-win-l', 'Parliament', 226, 584, 2, 1, 66, 92, 40, 58, '#7fc0de');
  windows(d, 'wing-win-r', 'Parliament', 666, 584, 2, 1, 66, 92, 40, 58, '#7fc0de');
  d.box('portico-back', 'Parliament / portico wall', 364, 500, 272, 262, 10, '#e3d2b4', { gradient: grad('#f7ecd2', '#c2a87e', 0) });
  d.path('main-door', 'Parliament / main doorway', [{ x: 462, y: 762 }, { x: 462, y: 610, out: [462, 562] }, { x: 500, y: 562, in: [480, 562], out: [520, 562] },
    { x: 538, y: 610, in: [538, 562] }, { x: 538, y: 762 }], '#4c3a2a', { gradient: grad('#6e5440', '#33261a', 95) });
  [352, 416, 480, 544, 608].forEach((x, i) =>
    d.box('column-' + i, 'Column / portico column ' + (i + 1), x, 500, 36, 262, 12, '#f2e8d2',
      { gradient: grad('#fffaf0', '#cbb69a', 0) }));
  d.box('entablature', 'Parliament / entablature', 318, 448, 364, 40, 9, '#c2a87e', { gradient: grad('#e3d2b4', '#a68d68', 0) });
  d.box('drum', 'Dome / drum ring', 408, 392, 184, 60, 12, '#d8c4a4', { gradient: grad('#f0e0c2', '#b49c78', 0) });
  d.path('dome', 'Dome / main dome', [{ x: 396, y: 400 }, { x: 420, y: 272, out: [436, 330] }, { x: 500, y: 226, in: [462, 240], out: [538, 240] },
    { x: 580, y: 272, in: [564, 330] }, { x: 604, y: 400 }], a.base, { gradient: grad(a.light, a.dark, 100) });
  [[452, 268, 440, 396], [500, 240, 500, 396], [548, 268, 560, 396]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('dome-rib-' + i, 'Dome / rib ' + (i + 1), [{ x: x1, y: y1, out: [(x1 + x2) / 2 + (x1 - 500) * .3, 330] }, { x: x2, y: y2 }],
      a.dark, 8));
  d.oval('finial', 'Dome / golden finial', 480, 192, 40, 40, '#e8b84e', { gradient: grad('#ffe89a', '#c8922e', 120) });
  limb(d, 'flag-pole', 'Parliament / flag pole', 500, 196, 500, 118, 9, 7, '#6d4a33');
  d.poly('flag', 'Parliament / national flag', [[500, 118], [584, 138], [500, 164]], '#e87a3c', { gradient: grad('#f5a35e', '#c45e24') });
  figure(d, 'visitor-a', 'Visitor', 420, 858, 72, '#4d7ca8', '#8a5a3c');
  figure(d, 'visitor-b', 'Visitor', 584, 862, 76, '#c84b7a', '#c98d64');
  return [{ name: 'Parliament', minPaths: 12, minSpan: 432 }, { name: 'Dome', minPaths: 6 },
    { name: 'Column', minPaths: 5 }, { name: 'Visitor', minPaths: 4 }];
}

function court(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 852, 700, 40);
  sky(d, 140, 150, 44);
  clouds(d, [[820, 132, 52]]);
  ground(d, 'Ground / courthouse lawn', '#7fae72', 798);
  tree(d, 'tree-a', 146, 812, 116, '#4d7d4a');
  tree(d, 'tree-b', 866, 806, 106, '#558550');
  d.box('step-a', 'Courthouse / lowest step', 236, 790, 528, 32, 8, '#8d99a6', { gradient: grad('#b4c2cc', '#687684', 0) });
  d.box('step-b', 'Courthouse / upper step', 272, 758, 456, 32, 8, '#9fb0bc', { gradient: grad('#c3d2dc', '#7d8b99', 0) });
  d.box('facade', 'Courthouse / facade wall', 316, 470, 368, 292, 10, '#e8e2d2', { gradient: grad('#fffaf0', '#c9bda2', 0) });
  [[368, 560], [596, 560]].forEach(([x, y], i) =>
    d.box('side-window-' + i, 'Courthouse / tall window ' + (i + 1), x, y, 56, 118, 24, '#7fc0de',
      { gradient: grad('#bfe6f5', '#4d94bc') }));
  d.path('main-door', 'Courthouse / main doorway', [{ x: 458, y: 762 }, { x: 458, y: 596, out: [458, 546] }, { x: 500, y: 546, in: [478, 546], out: [522, 546] },
    { x: 542, y: 596, in: [542, 546] }, { x: 542, y: 762 }], '#3a2a1e', { gradient: grad('#5d4630', '#241a12', 95) });
  [330, 404, 478, 552, 626].forEach((x, i) =>
    d.box('column-' + i, 'Column / courthouse column ' + (i + 1), x, 474, 34, 288, 11, '#f7f2e4',
      { gradient: grad('#ffffff', '#d3c6ac', 0) }));
  d.box('entablature', 'Courthouse / entablature', 300, 424, 400, 38, 9, '#c9bda2', { gradient: grad('#e8e2d2', '#a89474', 0) });
  d.poly('pediment', 'Courthouse / triangular pediment', [[286, 430], [500, 296], [714, 430]], '#e3d8c2',
    { gradient: grad('#f7efdc', '#bcae94') });
  d.poly('pediment-inner', 'Courthouse / pediment field', [[356, 416], [500, 332], [644, 416]], '#d3c6ac', op(.8));
  // Scales emblem carved in the pediment.
  limb(d, 'emblem-post', 'Scales emblem / post', 500, 356, 500, 412, 11, 9, a.dark);
  limb(d, 'emblem-beam', 'Scales emblem / beam', 442, 366, 558, 366, 9, 9, a.dark);
  d.poly('emblem-pan-a', 'Scales emblem / pan left', [[416, 398], [468, 398], [452, 418], [432, 418]], a.base);
  d.poly('emblem-pan-b', 'Scales emblem / pan right', [[532, 398], [584, 398], [568, 418], [548, 418]], a.base);
  d.oval('emblem-finial', 'Scales emblem / finial', 488, 336, 24, 24, '#e8b84e');
  // Foreground gavel resting on law books.
  d.box('book-a', 'Law book / lower volume', 178, 812, 196, 40, 8, '#6b3d5e', { gradient: grad('#8c5480', '#4c2a42', 0) });
  d.box('book-b', 'Law book / upper volume', 196, 772, 168, 40, 8, '#2c5a6e', { gradient: grad('#427a94', '#1d4050', 0) });
  d.box('book-pages', 'Law book / page block', 208, 780, 144, 22, 5, '#f7efdc');
  limb(d, 'gavel-handle', 'Gavel / handle', 700, 842, 816, 724, 26, 20, '#8a6248', { gradient: grad('#b0855e', '#6e4c34', 0) });
  limb(d, 'gavel-head', 'Gavel / head', 762, 668, 856, 762, 66, 66, '#6d4a33', { gradient: grad('#96754a', '#4c3222', 0) });
  limb(d, 'gavel-band', 'Gavel / brass band', 796, 702, 822, 728, 70, 70, '#e8b84e');
  d.oval('sound-block', 'Gavel / sound block', 624, 820, 132, 40, '#5d4030', { gradient: grad('#82604a', '#402a1e') });
  figure(d, 'advocate', 'Advocate', 500, 880, 84, '#2c3440', '#8a5a3c');
  birds(d, [[320, 190], [690, 210]]);
  return [{ name: 'Courthouse', minPaths: 9, minSpan: 403 }, { name: 'Column', minPaths: 5 },
    { name: 'Scales emblem', minPaths: 5 }, { name: 'Gavel', minPaths: 4 }, { name: 'Law book', minPaths: 3 }];
}

function hospital(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(140, 852, 720, 40);
  sky(d, 140, 148, 44);
  clouds(d, [[824, 134, 52]]);
  ground(d, 'Ground / hospital forecourt', '#9ab87c', 800);
  tree(d, 'tree-a', 140, 812, 110, '#4d7d4a');
  d.box('wing', 'Hospital / side wing', 640, 452, 196, 310, 12, '#dbe6ee', { gradient: grad('#f2f7fb', '#aec2d2', 0) });
  d.box('main-block', 'Hospital / main block', 268, 330, 400, 432, 14, '#eef4f8', { gradient: grad('#ffffff', '#c3d2dc', 95) });
  d.box('roof-band', 'Hospital / roof band', 252, 300, 432, 40, 12, a.base, { gradient: grad(a.light, a.dark, 0) });
  d.box('sign-panel', 'Hospital / sign panel', 408, 196, 120, 120, 20, '#ffffff', { gradient: grad('#ffffff', '#dce8f0') });
  d.box('cross-v', 'Cross / vertical bar', 448, 216, 40, 80, 9, '#d84e5e', { gradient: grad('#f07a88', '#b83848', 0) });
  d.box('cross-h', 'Cross / horizontal bar', 428, 236, 80, 40, 9, '#d84e5e', { gradient: grad('#f07a88', '#b83848', 0) });
  windows(d, 'main-win', 'Hospital', 312, 396, 4, 2, 92, 96, 54, 62, '#7fc0de');
  windows(d, 'wing-win', 'Hospital', 676, 504, 2, 1, 78, 104, 46, 60, '#a5d4ec');
  d.box('canopy', 'Hospital / entrance canopy', 404, 652, 192, 26, 10, a.dark);
  d.box('door-a', 'Hospital / entrance door', 436, 678, 58, 84, 8, '#5da8cc', { gradient: grad('#93cde8', '#357a9c', 0) });
  d.box('door-b', 'Hospital / entrance door pair', 506, 678, 58, 84, 8, '#4d94bc', { gradient: grad('#7fc0de', '#2c6b8c', 0) });
  d.path('road', 'Road / ambulance bay', [{ x: 90, y: 886 }, { x: 90, y: 812, out: [360, 792] }, { x: 660, y: 800, in: [520, 820], out: [812, 792] },
    { x: 910, y: 816, in: [874, 800] }, { x: 910, y: 886 }], '#6b7683', { gradient: grad('#8d99a6', '#4c565f', 95) });
  // Ambulance at the entrance.
  d.box('amb-body', 'Ambulance / body', 150, 700, 252, 108, 18, '#f7fafc', { gradient: grad('#ffffff', '#cdd9e2', 95) });
  d.poly('amb-cab', 'Ambulance / cab', [[402, 716], [478, 744], [492, 808], [402, 808]], '#eef4f8',
    { gradient: grad('#ffffff', '#c3d2dc', 95) });
  d.poly('amb-window', 'Ambulance / cab window', [[416, 726], [464, 746], [470, 776], [416, 776]], '#7fc0de');
  d.box('amb-stripe', 'Ambulance / side stripe', 150, 766, 252, 22, 8, '#d84e5e');
  d.box('amb-cross-v', 'Ambulance / cross vertical', 256, 716, 22, 52, 6, '#d84e5e');
  d.box('amb-cross-h', 'Ambulance / cross horizontal', 241, 731, 52, 22, 6, '#d84e5e');
  d.oval('amb-light', 'Ambulance / roof light', 428, 692, 40, 26, '#e86a5e', { gradient: grad('#f59a8e', '#c84b40', 120) });
  [[222, 818], [428, 818]].forEach(([x, y], i) => {
    d.oval('amb-wheel-' + i, 'Ambulance wheel / tyre ' + (i + 1), x - 36, y - 36, 72, 72, '#2c3440',
      { gradient: grad('#54626f', '#1d242c', 120) });
    d.oval('amb-hub-' + i, 'Ambulance wheel / hub ' + (i + 1), x - 14, y - 14, 28, 28, '#aebbc6');
  });
  figure(d, 'nurse', 'Nurse', 640, 866, 92, '#5db8a6', '#c98d64');
  figure(d, 'visitor', 'Visitor', 736, 870, 88, '#e8a13c', '#8a5a3c');
  return [{ name: 'Hospital', minPaths: 16, minSpan: 403 }, { name: 'Cross', minPaths: 2 },
    { name: 'Ambulance', minPaths: 7 }, { name: 'Ambulance wheel', minPaths: 4 }];
}

/* ---- market & metaphor: bazaar, vault, crash, hourglass, domino, puzzle ---- */
function bazaar(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 854, 700, 38);
  sky(d, 848, 146, 44);
  d.box('building-a', 'Building / old town house', 104, 286, 176, 330, 10, '#d8a87e', { gradient: grad('#eed2ac', '#b4845a', 0) });
  d.box('building-b', 'Building / old town house pair', 724, 252, 168, 364, 10, '#c4a484', { gradient: grad('#e3cba4', '#9c7c5c', 0) });
  windows(d, 'building-win', 'Building', 136, 336, 2, 1, 72, 96, 44, 60, '#ffe3a1');
  windows(d, 'building-win-b', 'Building', 756, 306, 2, 1, 72, 96, 44, 60, '#bfe3ee');
  ground(d, 'Ground / market square', '#c9b48e', 740);
  // Two striped stalls heaped with produce and fabrics.
  const stall = (id: string, x: number, awning: string, goods: string[]) => {
    limb(d, id + '-post-a', 'Stall / post', x + 18, 742, x + 18, 512, 15, 12, '#6d4a33');
    limb(d, id + '-post-b', 'Stall / post pair', x + 262, 742, x + 262, 512, 15, 12, '#5d4030');
    d.box(id + '-counter', 'Stall / counter', x, 648, 282, 96, 10, '#8a6248', { gradient: grad('#b0855e', '#6e4c34', 95) });
    d.poly(id + '-awning', 'Stall / striped awning', [[x - 26, 536], [x + 52, 442], [x + 230, 442], [x + 308, 536], [x + 240, 560], [x + 140, 536], [x + 42, 560]],
      awning, { gradient: grad(mix(awning, '#ffffff', .38), mix(awning, '#102433', .28), 95) });
    [0.32, 0.68].forEach((t, i) =>
      d.poly(id + '-stripe-' + i, 'Stall / awning stripe ' + (i + 1),
        [[x + 282 * t - 20, 452], [x + 282 * t + 20, 452], [x + 282 * t + 34, 548], [x + 282 * t - 34, 548]],
        '#f7efdc', op(.85)));
    goods.forEach((c, i) => blob(d, id + '-goods-' + i, 'Goods / produce pile ' + (i + 1), x + 58 + i * 84, 636, 44, c,
      { gradient: grad(mix(c, '#ffffff', .4), mix(c, '#102433', .26)) }));
  };
  stall('stall-left', 128, a.base, ['#e86a3c', '#f0bd45', '#c84b54']);
  stall('stall-right', 590, '#4d8a9c', ['#5da87c', '#b478c8', '#e87a9a']);
  d.stroke('lantern-string', 'Lantern / string', [{ x: 160, y: 430, out: [500, 500] }, { x: 844, y: 430, in: [500, 500] }], '#5d4630', 6);
  [[280, 478, '#e86a5e'], [420, 502, '#f0bd45'], [560, 502, '#5db8a6'], [700, 478, '#e87a9a']].forEach(([x, y, c], i) => {
    d.oval('lantern-' + i, 'Lantern / paper lantern ' + (i + 1), (x as number) - 27, y as number, 54, 66, c as string,
      { gradient: grad(mix(c as string, '#ffffff', .45), c as string, 110) });
  });
  figure(d, 'vendor', 'Vendor', 500, 726, 104, '#e8a13c', '#8a5a3c');
  figure(d, 'shopper-a', 'Shopper', 356, 858, 104, '#4d7ca8', '#c98d64');
  figure(d, 'shopper-b', 'Shopper', 648, 862, 108, '#c84b7a', '#8a5a3c');
  d.box('shopper-bag', 'Shopper / market bag', 690, 790, 52, 62, 9, '#5da87c', { gradient: grad('#84c894', '#3f7d4c', 95) });
  d.oval('spice-a', 'Goods / spice mound', 452, 800, 76, 40, '#d84e2e', { gradient: grad('#f08a5e', '#a83a1e') });
  d.oval('spice-b', 'Goods / turmeric mound', 528, 806, 68, 36, '#e8b84e', { gradient: grad('#f5d88a', '#c8922e') });
  return [{ name: 'Stall', minPaths: 12, minSpan: 518 }, { name: 'Lantern', minPaths: 5 },
    { name: 'Goods', minPaths: 8 }, { name: 'Shopper', minPaths: 5 }, { name: 'Building', minPaths: 6 }];
}

function vault(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(220, 852, 560, 40);
  d.box('wall', 'Wall / bank wall', 110, 110, 780, 700, 36, '#5d6b78', { gradient: grad('#7d8b99', '#42505e', 105) });
  d.box('wall-panel-a', 'Wall / panel left', 142, 142, 150, 636, 20, '#54626f', op(.7));
  d.box('wall-panel-b', 'Wall / panel right', 708, 142, 150, 636, 20, '#54626f', op(.7));
  ground(d, 'Ground / vault floor', '#46545f', 806);
  // Massive circular door with spokes, bolts and a wheel handle.
  d.oval('door-outer', 'Vault door / outer ring', 252, 172, 496, 496, '#93a5b5', { gradient: grad('#c3d2dc', '#687684', 120) });
  d.oval('door-face', 'Vault door / face', 292, 212, 416, 416, a.base, { gradient: grad(a.light, a.dark, 120) });
  d.oval('door-ring', 'Vault door / inner ring', 336, 256, 328, 328, 'none', { stroke: a.dark, width: 12 });
  d.oval('door-hi', 'Vault door / sheen', 356, 252, 170, 92, '#ffffff', op(.32));
  for (let i = 0; i < 8; i++) {
    const t = i * Math.PI / 4 + 0.39, x = 500 + 208 * Math.cos(t), y = 420 + 208 * Math.sin(t);
    d.oval('bolt-' + i, 'Vault door / locking bolt ' + (i + 1), x - 21, y - 21, 42, 42, '#d3dde4',
      { gradient: grad('#ffffff', '#8b99a6', 120) });
  }
  [[500, 420, 500, 286], [500, 420, 634, 420], [500, 420, 500, 554], [500, 420, 366, 420]].forEach(([x1, y1, x2, y2], i) =>
    limb(d, 'spoke-' + i, 'Vault door / spoke ' + (i + 1), x1, y1, x2, y2, 30, 24, mix(a.base, '#ffffff', .24)));
  d.oval('hub', 'Vault door / centre hub', 448, 368, 104, 104, '#d3dde4', { gradient: grad('#ffffff', '#8b99a6', 120) });
  d.oval('wheel', 'Vault door / handle wheel', 466, 386, 68, 68, 'none', { stroke: '#46545f', width: 13 });
  d.box('keypad', 'Keypad / panel', 716, 420, 96, 140, 14, '#2c3842', { gradient: grad('#46545f', '#1d2830', 100) });
  [[742, 452], [782, 452], [742, 496], [782, 496]].forEach(([x, y], i) =>
    d.oval('key-' + i, 'Keypad / key ' + (i + 1), x - 12, y - 12, 24, 24, i === 3 ? '#5db8a6' : '#93a5b5'));
  // Gold bars, coin stacks and money sacks in front.
  const bar = (id: string, x: number, y: number) =>
    d.poly(id, 'Gold bar / ingot', [[x - 62, y], [x - 40, y - 34], [x + 40, y - 34], [x + 62, y]], '#e8b84e',
      { gradient: grad('#ffe89a', '#c8922e', 95) });
  bar('bar-a', 300, 848); bar('bar-b', 428, 848); bar('bar-c', 364, 812); bar('bar-d', 640, 848); bar('bar-e', 704, 812);
  [[540, 836], [540, 812], [540, 788], [596, 836]].forEach(([x, y], i) =>
    d.oval('coin-' + i, 'Coin / stacked coin ' + (i + 1), x - 34, y - 13, 68, 26, '#f0c95e',
      { gradient: grad('#ffeeb0', '#d8a83c') }));
  blob(d, 'sack-a', 'Sack / money sack', 196, 790, 56, '#8a9a6b', { gradient: grad('#b4c48c', '#64744a') });
  d.box('sack-tie-a', 'Sack / tied neck', 178, 720, 36, 22, 8, '#6e7c52');
  blob(d, 'sack-b', 'Sack / money sack pair', 812, 796, 50, '#7d8c5e', { gradient: grad('#a8ba84', '#576842') });
  spark(d, 'spark-a', 'Sparkle / one', 300, 250, 19); spark(d, 'spark-b', 'Sparkle / two', 712, 300, 15);
  return [{ name: 'Vault door', minPaths: 18, minSpan: 345 }, { name: 'Gold bar', minPaths: 5 },
    { name: 'Coin', minPaths: 4 }, { name: 'Sack', minPaths: 3 }, { name: 'Keypad', minPaths: 5 }];
}

function crash(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 852, 660, 40);
  blob(d, 'storm-a', 'Storm cloud / dark mass', 268, 158, 86, '#5d6b7c', { gradient: grad('#7d8b9c', '#42505e') });
  blob(d, 'storm-b', 'Storm cloud / heavy mass', 740, 146, 94, '#4c5a6b', { gradient: grad('#687684', '#34424f') });
  ground(d, 'Ground / trading floor', '#8d99a6', 806);
  d.box('board', 'Chart / board panel', 170, 210, 660, 540, 26, '#22364a', { gradient: grad('#33506b', '#162635', 110) });
  [330, 450, 570].forEach((y, i) => d.stroke('grid-' + i, 'Chart / grid line ' + (i + 1),
    [{ x: 216, y }, { x: 788, y }], '#4d6b84', 6));
  d.stroke('axis-y', 'Chart / vertical axis', [{ x: 240, y: 268 }, { x: 240, y: 690 }], '#cfe3f2', 10);
  d.stroke('axis-x', 'Chart / horizontal axis', [{ x: 240, y: 690 }, { x: 788, y: 690 }], '#cfe3f2', 10);
  // Bars shrinking toward the collapse.
  const bars: [number, number, string][] = [
    [286, 356, '#5da87c'], [392, 300, '#7cbc8c'], [498, 238, '#e8b84e'], [604, 158, '#e87a3c'], [710, 84, '#d84e5e']];
  bars.forEach(([x, h, c], i) => {
    d.box('bar-' + i, 'Chart bar / bar ' + (i + 1), x, 690 - h, 72, h, 9, c,
      { gradient: grad(mix(c, '#ffffff', .4), mix(c, '#102433', .26), 95) });
    d.box('bar-top-' + i, 'Chart bar / bar cap ' + (i + 1), x, 690 - h, 72, 20, 9, mix(c, '#ffffff', .34));
  });
  // The falling arrow smashing through the last bar.
  tube(d, 'arrow-shaft', 'Arrow / falling shaft', [[300, 300], [470, 396], [618, 540], [712, 668]], 40, '#d84e5e',
    { gradient: grad('#f07a88', '#a83242') });
  d.poly('arrow-head', 'Arrow / arrow head', [[712, 712], [636, 664], [706, 618], [742, 686]], '#b83848',
    { gradient: grad('#e86a7a', '#8c2a38') });
  [[668, 700, 56], [760, 724, 44], [600, 736, 38]].forEach(([x, y, s], i) =>
    d.poly('shard-' + i, 'Debris / broken shard ' + (i + 1),
      [[x - s / 2, y], [x, y - s * .6], [x + s / 2, y - s * .1], [x + s * .2, y + s * .4]], '#a8c8d8',
      { gradient: grad('#dceef7', '#7da6ba') }));
  d.stroke('crack-a', 'Crack / board crack', [{ x: 712, y: 668, out: [760, 600] }, { x: 796, y: 540 }], '#0f1c28', 9);
  d.stroke('crack-b', 'Crack / board crack pair', [{ x: 700, y: 680, out: [640, 740] }, { x: 584, y: 756 }], '#0f1c28', 8);
  [[352, 520], [452, 600], [560, 500], [660, 420]].forEach(([x, y], i) =>
    d.oval('coin-' + i, 'Coin / falling coin ' + (i + 1), x - 26, y - 26, 52, 52, '#f0c95e',
      { gradient: grad('#ffeeb0', '#d8a83c', 120) }));
  [[352, 520], [560, 500]].forEach(([x, y], i) => spark(d, 'coin-spark-' + i, 'Coin / glint ' + (i + 1), x + 30, y - 34, 14));
  // Trader clutching his head beside the board.
  figure(d, 'trader', 'Trader', 876, 856, 118, a.base, '#c98d64');
  limb(d, 'trader-arm-a', 'Trader / arm to head', 848, 776, 852, 716, 20, 15, '#c98d64');
  limb(d, 'trader-arm-b', 'Trader / arm pair', 904, 776, 902, 716, 20, 15, '#b9854c');
  d.poly('paper-a', 'Paper / scattered sheet', [[240, 836], [330, 822], [344, 862], [254, 876]], '#f7efdc', op(.95));
  d.poly('paper-b', 'Paper / scattered sheet pair', [[420, 848], [506, 860], [492, 892], [408, 880]], '#efe6d2', op(.95));
  return [{ name: 'Chart bar', minPaths: 10, minSpan: 345 }, { name: 'Arrow', minPaths: 2, minSpan: 302 },
    { name: 'Coin', minPaths: 6 }, { name: 'Trader', minPaths: 4 }, { name: 'Chart', minPaths: 6 }];
}

function hourglass(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(290, 852, 420, 40);
  d.oval('backdrop-arch', 'Backdrop / arch glow', 262, 120, 476, 640, a.light, op(.24));
  ground(d, 'Ground / wooden table', '#8a6248', 812);
  gear(d, 'gear-a', 'Gear', 196, 640, 66, '#c9a44e');
  gear(d, 'gear-b', 'Gear', 816, 560, 52, '#93a5b5');
  d.box('frame-top', 'Hourglass / top frame', 330, 196, 340, 44, 16, '#6d4a33', { gradient: grad('#96754a', '#4c3222', 0) });
  d.box('frame-bottom', 'Hourglass / bottom frame', 330, 756, 340, 44, 16, '#6d4a33', { gradient: grad('#96754a', '#4c3222', 0) });
  d.box('frame-trim-top', 'Hourglass / brass trim', 330, 232, 340, 14, 6, '#e8b84e');
  d.box('frame-trim-bottom', 'Hourglass / brass trim pair', 330, 750, 340, 14, 6, '#e8b84e');
  [[356, 240], [644, 240]].forEach(([x, y], i) => {
    limb(d, 'pillar-' + i, 'Hourglass / pillar ' + (i + 1), x, y, x, 756, 30, 30, '#7d5a3a',
      { gradient: grad('#a87f52', '#5d4030', 0) });
    d.oval('finial-' + i, 'Hourglass / pillar finial ' + (i + 1), x - 19, 158, 38, 38, '#e8b84e',
      { gradient: grad('#ffe89a', '#c8922e', 120) });
  });
  d.path('glass-top', 'Hourglass / upper glass', [{ x: 396, y: 246 }, { x: 604, y: 246 }, { x: 604, y: 330, in: [604, 300], out: [596, 420] },
    { x: 524, y: 492, in: [556, 452] }, { x: 476, y: 492, in: [444, 452] }, { x: 396, y: 330, in: [404, 420], out: [396, 300] }],
    '#cfeaf7', { gradient: grad('#eef8fc', '#a5d4ec', 110), appearance: { opacity: .62 } });
  d.path('glass-bottom', 'Hourglass / lower glass', [{ x: 476, y: 508 }, { x: 524, y: 508 }, { x: 604, y: 670, in: [596, 580], out: [604, 700] },
    { x: 604, y: 754 }, { x: 396, y: 754 }, { x: 396, y: 670, in: [396, 700], out: [404, 580] }],
    '#cfeaf7', { gradient: grad('#eef8fc', '#a5d4ec', 110), appearance: { opacity: .62 } });
  d.path('sand-top', 'Sand / upper sand', [{ x: 420, y: 300 }, { x: 580, y: 300 }, { x: 566, y: 396, in: [576, 352], out: [548, 448] },
    { x: 518, y: 486 }, { x: 482, y: 486 }, { x: 452, y: 448, in: [424, 396] }, { x: 434, y: 396, in: [424, 352] }],
    a.base, { gradient: grad(a.light, a.dark, 95) });
  d.stroke('sand-stream', 'Sand / falling stream', [{ x: 500, y: 492 }, { x: 500, y: 664 }], a.base, 9);
  d.path('sand-pile', 'Sand / gathered pile', [{ x: 404, y: 754 }, { x: 452, y: 686, out: [476, 664] }, { x: 500, y: 656, in: [488, 656], out: [514, 656] },
    { x: 552, y: 690, in: [528, 664] }, { x: 596, y: 754 }], a.base, { gradient: grad(a.light, a.dark, 95) });
  [[486, 560], [514, 600], [492, 632]].forEach(([x, y], i) =>
    d.oval('grain-' + i, 'Sand / falling grain ' + (i + 1), x - 6, y - 6, 12, 12, a.dark));
  d.path('glass-hi', 'Hourglass / glass highlight', [{ x: 428, y: 282, out: [420, 380] }, { x: 458, y: 462, in: [440, 430] },
    { x: 482, y: 440 }, { x: 456, y: 300, in: [448, 360] }], '#ffffff', op(.55));
  d.box('book-a', 'Book / lower volume', 150, 812, 178, 38, 8, '#8c54a8', { gradient: grad('#b478c8', '#6b3d84', 0) });
  d.box('book-b', 'Book / upper volume', 166, 776, 150, 36, 8, '#c84b54', { gradient: grad('#e07a82', '#9c3840', 0) });
  d.box('candle', 'Candle / wax candle', 742, 726, 54, 112, 12, '#f7efdc', { gradient: grad('#fffaf0', '#dccba6', 0) });
  d.poly('candle-flame', 'Candle / flame', [[769, 648], [792, 700], [769, 726], [748, 698]], '#f5a83c',
    { gradient: grad('#ffe89a', '#e87a1e') });
  d.oval('candle-glow', 'Candle / glow', 716, 622, 106, 106, '#f5c95e', op(.3));
  [[262, 330], [738, 300], [700, 452]].forEach(([x, y], i) =>
    d.poly('petal-' + i, 'Petal / falling petal ' + (i + 1),
      [[x, y - 30], [x + 24, y], [x, y + 34], [x - 24, y]], '#e87a9a', { gradient: grad('#f5b3c8', '#c85a82') }));
  spark(d, 'spark-a', 'Sparkle / one', 300, 520, 16);
  return [{ name: 'Hourglass', minPaths: 11, minSpan: 403 }, { name: 'Sand', minPaths: 6 },
    { name: 'Gear', minPaths: 4 }, { name: 'Candle', minPaths: 3 }, { name: 'Petal', minPaths: 3 }];
}

function domino(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(150, 854, 700, 38);
  d.box('backdrop', 'Backdrop / wall panel', 96, 130, 808, 560, 48, '#e8e2d2', { gradient: grad('#f7f2e4', '#d3c6ac', 105) });
  d.path('floor', 'Floor / polished floor', [{ x: 90, y: 886 }, { x: 90, y: 716, out: [360, 688] }, { x: 660, y: 702, in: [520, 728], out: [812, 692] },
    { x: 910, y: 720, in: [874, 704] }, { x: 910, y: 886 }], '#a89474', { gradient: grad('#c9b48e', '#826c4e', 95) });
  // A row of tiles, each tipping further than the last.
  const tiles = 9;
  for (let i = 0; i < tiles; i++) {
    const x = 196 + i * 76, h = 216 - i * 6, lean = i * 13, w = 46;
    const baseY = 812 - Math.abs(i - 4) * 4;
    const c = i % 3 === 0 ? a.base : i % 3 === 1 ? '#f7f2e4' : mix(a.base, '#ffffff', .42);
    d.poly('tile-' + i, 'Domino / tile ' + (i + 1),
      [[x - w / 2, baseY], [x - w / 2 + lean, baseY - h], [x + w / 2 + lean, baseY - h], [x + w / 2, baseY]],
      c, { gradient: grad(mix(c, '#ffffff', .38), mix(c, '#102433', .26), 95) });
    const dots = (i % 3) + 1;
    for (let j = 0; j < dots; j++) {
      const dy = baseY - h * (0.72 - j * 0.2), dx = x + lean * (0.72 - j * 0.2) + (j % 2 ? 9 : -9);
      d.oval('dot-' + i + '-' + j, 'Domino / pip', dx - 8, dy - 8, 16, 16, mix(c, '#102433', .55));
    }
  }
  // Finger that started the chain, ball and flag at the end.
  limb(d, 'finger', 'Hand / pushing finger', 120, 470, 196, 606, 44, 34, '#c98d64', { gradient: grad('#e3b48c', '#a9714b', 0) });
  d.oval('hand', 'Hand / palm', 66, 402, 104, 96, '#c98d64', { gradient: grad('#e3b48c', '#a9714b', 120) });
  limb(d, 'thumb', 'Hand / thumb', 140, 462, 196, 520, 34, 26, '#b9854c');
  d.oval('ball', 'Ball / target ball', 828, 756, 76, 76, '#d84e5e', { gradient: grad('#f59a9e', '#a83242', 120) });
  d.oval('ball-hi', 'Ball / highlight', 846, 770, 24, 17, '#ffffff', op(.8));
  limb(d, 'flag-pole', 'Flag / pole', 892, 812, 892, 620, 11, 8, '#6d4a33');
  d.poly('flag', 'Flag / finish flag', [[892, 620], [958, 646], [892, 676]], a.base, { gradient: grad(a.light, a.dark) });
  [[820, 640], [772, 592]].forEach(([x, y], i) => spark(d, 'impact-' + i, 'Sparkle / impact ' + (i + 1), x, y, 17));
  return [{ name: 'Domino', minPaths: 26, minSpan: 460 }, { name: 'Hand', minPaths: 3 },
    { name: 'Ball', minPaths: 2 }, { name: 'Flag', minPaths: 2 }];
}

function puzzle(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(170, 852, 660, 40);
  ground(d, 'Ground / table top', '#a8845e', 800);
  d.box('board', 'Board / puzzle board', 210, 300, 520, 470, 24, '#e8e2d2', { gradient: grad('#f7f2e4', '#cfc0a2', 105) });
  // Assembled corner of the picture: sky, sun and hills across pieces.
  d.box('picture-sky', 'Picture / sky area', 238, 328, 464, 200, 16, '#a5d4ec', { gradient: grad('#cfeaf7', '#74b3d4', 100) });
  sky(d, 620, 420, 44);
  d.path('picture-hill', 'Picture / green hill', [{ x: 238, y: 742 }, { x: 238, y: 600, out: [380, 540] }, { x: 560, y: 576, in: [480, 624], out: [650, 552] },
    { x: 702, y: 596, in: [682, 578] }, { x: 702, y: 742 }], '#6da86b', { gradient: grad('#97c894', '#4c7d4a', 100) });
  tree(d, 'picture-tree', 340, 700, 96, '#4d8a52');
  // Jigsaw seams over the picture.
  [392, 548].forEach((x, i) => d.stroke('seam-v-' + i, 'Board / jigsaw seam ' + (i + 1),
    [{ x, y: 332, out: [x + 34, 470] }, { x, y: 560, in: [x - 34, 500], out: [x + 30, 650] }, { x, y: 738 }], '#8a7a5e', 8));
  [470, 614].forEach((y, i) => d.stroke('seam-h-' + i, 'Board / jigsaw seam across ' + (i + 1),
    [{ x: 242, y, out: [400, y - 34] }, { x: 470, y, in: [430, y + 30], out: [580, y - 30] }, { x: 698, y }], '#8a7a5e', 8));
  // The missing slot and the piece being lowered into it.
  d.path('slot', 'Board / missing slot', [{ x: 470, y: 470 }, { x: 548, y: 470 }, { x: 548, y: 614 }, { x: 470, y: 614 }],
    '#b8a888', { gradient: grad('#d3c6ac', '#948468', 100) });
  d.oval('piece-shadow', 'Piece / piece shadow', 486, 520, 150, 44, '#5d4c3a', op(.3));
  const piece = (id: string, name: string, x: number, y: number, s: number, c: string) => {
    d.box(id, name + ' / body', x, y, s, s * .92, 16, c, { gradient: grad(mix(c, '#ffffff', .4), mix(c, '#102433', .26), 110) });
    d.oval(id + '-knob', name + ' / knob', x + s * .36, y - s * .2, s * .28, s * .28, c,
      { gradient: grad(mix(c, '#ffffff', .45), c, 120) });
    d.oval(id + '-notch', name + ' / notch shade', x + s * .88, y + s * .34, s * .24, s * .24, mix(c, '#102433', .34), op(.65));
  };
  piece('piece-main', 'Piece', 492, 372, 128, a.base);
  spark(d, 'spark-a', 'Sparkle / one', 470, 350, 19); spark(d, 'spark-b', 'Sparkle / two', 652, 392, 15);
  // Hand lowering the piece.
  limb(d, 'arm', 'Hand / arm', 806, 220, 648, 368, 52, 40, '#c98d64', { gradient: grad('#e3b48c', '#a9714b', 0) });
  d.oval('hand', 'Hand / palm', 596, 330, 84, 72, '#c98d64', { gradient: grad('#e3b48c', '#a9714b', 120) });
  limb(d, 'finger-a', 'Hand / finger', 616, 392, 596, 452, 24, 17, '#b9854c');
  limb(d, 'finger-b', 'Hand / finger pair', 656, 388, 648, 450, 24, 17, '#c98d64');
  piece('piece-loose-a', 'Loose piece', 128, 790, 104, '#e87a3c');
  piece('piece-loose-b', 'Loose piece', 770, 796, 96, '#5da87c');
  d.box('box-lid', 'Box / puzzle box lid', 120, 470, 150, 200, 16, a.dark, { gradient: grad(a.base, a.dark, 105) });
  d.oval('box-art', 'Box / lid artwork', 148, 506, 94, 94, '#f2e3ba', { gradient: grad('#fff6d8', '#dcc49c', 120) });
  spark(d, 'box-star', 'Box / lid star', 195, 553, 26, a.dark);
  return [{ name: 'Piece', minPaths: 4 }, { name: 'Board', minPaths: 6, minSpan: 345 },
    { name: 'Picture', minPaths: 2 }, { name: 'Hand', minPaths: 4 }, { name: 'Loose piece', minPaths: 6 }];
}

/* ---- objects & emblems: magnet, anchor, crown, mask, scales ---- */
function magnet(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(270, 852, 460, 40);
  d.oval('backdrop-glow', 'Backdrop / glow', 240, 140, 520, 560, a.light, op(.22));
  ground(d, 'Ground / work bench', '#7d8b99', 812);
  // Field arcs radiating from the poles.
  [[300, 560, 700, 560, 300], [252, 620, 748, 620, 380], [356, 520, 644, 520, 220]].forEach(([x1, y1, x2, y2, lift], i) =>
    d.stroke('field-' + i, 'Field line / arc ' + (i + 1),
      [{ x: x1, y: y1, out: [x1 + 60, y1 - lift] }, { x: 500, y: y1 - lift * .72, in: [420, y1 - lift], out: [580, y1 - lift] },
       { x: x2, y: y2, in: [x2 - 60, y2 - lift] }], a.dark, 8));
  // Horseshoe magnet: outer body, inner cut-out, silver pole tips.
  d.path('magnet-body', 'Magnet / horseshoe body',
    [{ x: 330, y: 620 }, { x: 330, y: 400, out: [330, 280] }, { x: 500, y: 232, in: [400, 232], out: [600, 232] },
     { x: 670, y: 400, in: [670, 280] }, { x: 670, y: 620 }, { x: 552, y: 620 }, { x: 552, y: 420, in: [552, 362] },
     { x: 500, y: 348, in: [524, 348], out: [476, 348] }, { x: 448, y: 420, in: [448, 362] }, { x: 448, y: 620 }],
    '#d84e5e', { gradient: grad('#f07a88', '#a83242', 100) });
  d.path('magnet-shade', 'Magnet / body shade',
    [{ x: 596, y: 268, out: [660, 320] }, { x: 670, y: 420 }, { x: 670, y: 620 }, { x: 596, y: 620 }, { x: 600, y: 400 }],
    '#7c2432', op(.42));
  d.path('magnet-hi', 'Magnet / highlight', [{ x: 366, y: 560 }, { x: 366, y: 410, out: [370, 330] }, { x: 430, y: 280 },
    { x: 452, y: 308 }, { x: 404, y: 400, in: [398, 470] }, { x: 404, y: 560 }], '#ffffff', op(.4));
  d.box('pole-left', 'Magnet / pole tip left', 330, 560, 118, 62, 10, '#d3dde4', { gradient: grad('#ffffff', '#93a5b5', 95) });
  d.box('pole-right', 'Magnet / pole tip right', 552, 560, 118, 62, 10, '#c3d2dc', { gradient: grad('#f2f7fb', '#7d94a6', 95) });
  // Attracted metal: nails, paperclips, coins, a key and a gear.
  [[300, 700, 372, 640], [420, 736, 452, 652], [580, 736, 552, 652], [700, 700, 630, 640]].forEach(([x1, y1, x2, y2], i) => {
    limb(d, 'nail-' + i, 'Nail / attracted nail ' + (i + 1), x1, y1, x2, y2, 15, 6, '#93a5b5');
    d.oval('nail-head-' + i, 'Nail / nail head ' + (i + 1), x1 - 15, y1 - 11, 30, 22, '#687684');
  });
  [[238, 780], [762, 786], [500, 800]].forEach(([x, y], i) =>
    d.oval('clip-' + i, 'Paperclip / clip ' + (i + 1), x - 20, y - 34, 40, 68, 'none', { stroke: '#7d94a6', width: 10 }));
  [[330, 812], [668, 818], [500, 852]].forEach(([x, y], i) =>
    d.oval('coin-' + i, 'Coin / attracted coin ' + (i + 1), x - 30, y - 30, 60, 60, '#f0c95e',
      { gradient: grad('#ffeeb0', '#d8a83c', 120) }));
  d.oval('key-ring', 'Key / key ring', 150, 640, 62, 62, 'none', { stroke: '#c9a44e', width: 13 });
  limb(d, 'key-shaft', 'Key / shaft', 204, 686, 292, 756, 19, 15, '#c9a44e');
  d.poly('key-teeth', 'Key / teeth', [[262, 728], [292, 756], [268, 782], [244, 752]], '#b8933f');
  gear(d, 'gear-a', 'Gear', 826, 668, 54, '#93a5b5');
  for (let i = 0; i < 8; i++) {
    const x = 360 + i * 40, y = 660 + (i % 2) * 26;
    d.oval('filing-' + i, 'Filing / iron filing ' + (i + 1), x - 6, y - 6, 12, 12, '#46545f');
  }
  spark(d, 'spark-a', 'Sparkle / one', 262, 300, 18); spark(d, 'spark-b', 'Sparkle / two', 752, 330, 15);
  void a;
  return [{ name: 'Magnet', minPaths: 5, minSpan: 316 }, { name: 'Field line', minPaths: 3, minSpan: 345 },
    { name: 'Nail', minPaths: 8 }, { name: 'Filing', minPaths: 8 }, { name: 'Key', minPaths: 3 }];
}

function anchor(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(300, 856, 400, 34);
  d.box('sea-depth', 'Sea / deep water', 96, 110, 808, 750, 60, '#1d5a7c', { gradient: grad('#3e8ab5', '#123c56', 100) });
  [[250, 140], [620, 130]].forEach(([x, y], i) =>
    d.poly('ray-' + i, 'Sea / light ray ' + (i + 1), [[x, y], [x + 68, y], [x + 134, y + 440], [x + 36, y + 440]], '#bfe6f5', op(.15)));
  d.path('sand', 'Sea / seabed', [{ x: 96, y: 886 }, { x: 96, y: 806, out: [350, 772] }, { x: 660, y: 790, in: [520, 818], out: [812, 774] },
    { x: 904, y: 812, in: [870, 794] }, { x: 904, y: 886 }], '#e3cf9e', { gradient: grad('#f2e3ba', '#c4a96e', 95) });
  // Chain descending to the anchor ring.
  [[700, 150], [652, 224], [606, 296], [562, 366]].forEach(([x, y], i) =>
    d.oval('chain-' + i, 'Chain / link ' + (i + 1), x - 30, y - 40, 60, 80, 'none', { stroke: '#54626f', width: 15 }));
  d.oval('ring', 'Anchor / top ring', 448, 392, 104, 104, 'none', { stroke: a.dark, width: 24 });
  limb(d, 'shank', 'Anchor / shank', 500, 492, 500, 764, 46, 40, a.base, { gradient: grad(a.light, a.dark, 0) });
  limb(d, 'stock', 'Anchor / cross stock', 356, 540, 644, 540, 34, 34, mix(a.base, '#102433', .2),
    { gradient: grad(mix(a.base, '#ffffff', .3), a.dark, 95) });
  d.oval('stock-end-a', 'Anchor / stock end', 326, 512, 56, 56, a.dark);
  d.oval('stock-end-b', 'Anchor / stock end pair', 618, 512, 56, 56, a.dark);
  tube(d, 'arms', 'Anchor / curved arms', [[268, 636], [340, 756], [500, 800], [660, 756], [732, 636]], 44, a.base,
    { gradient: grad(a.light, a.dark) });
  d.poly('fluke-left', 'Anchor / fluke left', [[268, 636], [196, 700], [300, 724]], mix(a.base, '#102433', .18),
    { gradient: grad(a.light, a.dark) });
  d.poly('fluke-right', 'Anchor / fluke right', [[732, 636], [804, 700], [700, 724]], mix(a.base, '#102433', .18),
    { gradient: grad(a.light, a.dark) });
  tube(d, 'rope', 'Rope / coiled rope', [[500, 500], [428, 580], [512, 656], [440, 730]], 20, '#c9a86e',
    { gradient: grad('#e3c88e', '#a8845e') });
  d.oval('rope-coil', 'Rope / rope coil', 700, 800, 120, 52, 'none', { stroke: '#b8935e', width: 17 });
  fish(d, 'fish-a', 'Fish', 268, 330, 104, '#f0a83c');
  fish(d, 'fish-b', 'Fish', 742, 470, 84, '#5db8d8', -1);
  [[360, 560], [392, 478], [650, 600], [684, 522]].forEach(([x, y], i) =>
    d.oval('bubble-' + i, 'Bubble / rising ' + (i + 1), x, y, 30 - i * 2, 30 - i * 2, '#dff2fa', op(.55)));
  [[168, 842], [856, 848]].forEach(([x, y], i) =>
    tube(d, 'seaweed-' + i, 'Seaweed / frond ' + (i + 1), [[x, y], [x - 20, y - 88], [x + 14, y - 168]], 24, '#3a8a5c',
      { gradient: grad('#74c88f', '#2c6b46') }));
  blob(d, 'coral', 'Coral / small coral', 806, 790, 46, '#e87a6b', { gradient: grad('#f5a894', '#c85a4a') });
  rock(d, 'rock-a', 300, 856, 88, '#7d8b99');
  return [{ name: 'Anchor', minPaths: 8, minSpan: 374 }, { name: 'Chain', minPaths: 4 },
    { name: 'Fish', minPaths: 6 }, { name: 'Bubble', minPaths: 4 }, { name: 'Rope', minPaths: 2 }];
}

function crown(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(260, 852, 480, 42);
  d.path('drape-left', 'Drape / curtain left', [{ x: 110, y: 110 }, { x: 300, y: 110, out: [260, 360] }, { x: 240, y: 700, in: [250, 540] },
    { x: 110, y: 700 }], '#6b2a3e', { gradient: grad('#8c3d54', '#4c1c2c', 0) });
  d.path('drape-right', 'Drape / curtain right', [{ x: 700, y: 110 }, { x: 890, y: 110 }, { x: 890, y: 700 }, { x: 760, y: 700, in: [750, 540] },
    { x: 740, y: 360, in: [730, 220] }], '#6b2a3e', { gradient: grad('#8c3d54', '#4c1c2c', 0) });
  d.oval('backdrop-glow', 'Backdrop / halo glow', 270, 150, 460, 460, '#f5d88a', op(.32));
  d.box('pedestal', 'Pedestal / display stand', 300, 800, 400, 56, 14, '#4c3a2a', { gradient: grad('#6e5440', '#33261a', 0) });
  // Velvet cushion with tassels.
  d.box('cushion', 'Cushion / velvet cushion', 268, 682, 464, 128, 54, '#8c2a42', { gradient: grad('#b43d5c', '#5e1a2c', 100) });
  d.stroke('cushion-trim', 'Cushion / gold trim', [{ x: 292, y: 722, out: [500, 752] }, { x: 708, y: 722, in: [500, 752] }], '#e8b84e', 10);
  [[268, 756], [732, 756]].forEach(([x, y], i) =>
    d.poly('tassel-' + i, 'Cushion / tassel ' + (i + 1), [[x - 16, y], [x + 16, y], [x + 8, y + 62], [x - 8, y + 62]], '#e8b84e',
      { gradient: grad('#ffe89a', '#c8922e', 95) }));
  // Crown points with orbs, arches and a jewelled band.
  const points: [number, number][] = [[322, 470], [412, 386], [500, 338], [588, 386], [678, 470]];
  points.forEach(([x, y], i) => {
    d.poly('point-' + i, 'Crown / point ' + (i + 1), [[x - 52, 620], [x, y], [x + 52, 620]], '#e8b84e',
      { gradient: grad('#ffe89a', '#c8922e', 95) });
    d.oval('orb-' + i, 'Crown / orb ' + (i + 1), x - 26, y - 52, 52, 52, '#f0c95e',
      { gradient: grad('#fff3c8', '#d8a83c', 120) });
  });
  d.path('arch-a', 'Crown / arch left', [{ x: 330, y: 600, out: [380, 420] }, { x: 500, y: 330, in: [440, 360] },
    { x: 512, y: 356 }, { x: 420, y: 470, in: [452, 410] }, { x: 386, y: 600, in: [400, 540] }], '#dcb04e', op(.92));
  d.path('arch-b', 'Crown / arch right', [{ x: 670, y: 600, out: [620, 420] }, { x: 500, y: 330, in: [560, 360] },
    { x: 488, y: 356 }, { x: 580, y: 470, in: [548, 410] }, { x: 614, y: 600, in: [600, 540] }], '#cfa63f', op(.92));
  d.path('band', 'Crown / jewelled band', [{ x: 288, y: 606 }, { x: 712, y: 606 }, { x: 696, y: 706, in: [600, 730] },
    { x: 304, y: 706, in: [400, 730] }], '#dcb04e', { gradient: grad('#ffe89a', '#b8862a', 95) });
  d.stroke('band-line', 'Crown / band engraving', [{ x: 300, y: 636, out: [500, 662] }, { x: 700, y: 636, in: [500, 662] }], '#a87a28', 8);
  const jewels: [number, string][] = [[360, '#5da8cc'], [440, '#d84e5e'], [500, a.base], [560, '#5db87c'], [640, '#b478c8']];
  jewels.forEach(([x, c], i) => {
    d.oval('jewel-' + i, 'Jewel / band jewel ' + (i + 1), x - 27, 646, 54, 54, c,
      { gradient: grad(mix(c, '#ffffff', .5), mix(c, '#102433', .3), 120) });
    d.oval('jewel-hi-' + i, 'Jewel / jewel glint ' + (i + 1), x - 14, 656, 17, 13, '#ffffff', op(.9));
  });
  [[412, 470, '#d84e5e'], [500, 428, '#5da8cc'], [588, 470, '#5db87c']].forEach(([x, y, c], i) =>
    d.oval('point-jewel-' + i, 'Jewel / point jewel ' + (i + 1), (x as number) - 20, (y as number) - 20, 40, 40, c as string,
      { gradient: grad('#ffffff', c as string, 120) }));
  spark(d, 'spark-a', 'Sparkle / one', 300, 330, 22); spark(d, 'spark-b', 'Sparkle / two', 706, 300, 18);
  spark(d, 'spark-c', 'Sparkle / three', 500, 196, 16);
  return [{ name: 'Crown', minPaths: 14, minSpan: 316 }, { name: 'Jewel', minPaths: 13 },
    { name: 'Cushion', minPaths: 4 }, { name: 'Drape', minPaths: 2 }, { name: 'Sparkle', minPaths: 3 }];
}

function mask(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(220, 854, 560, 38);
  // Stage curtains and floor with footlights.
  d.path('curtain-left', 'Curtain / left curtain', [{ x: 96, y: 96 }, { x: 292, y: 96, out: [240, 360] }, { x: 216, y: 760, in: [226, 580] },
    { x: 96, y: 760 }], '#7c2438', { gradient: grad('#a83a52', '#541826', 0) });
  d.path('curtain-right', 'Curtain / right curtain', [{ x: 708, y: 96 }, { x: 904, y: 96 }, { x: 904, y: 760 }, { x: 784, y: 760, in: [774, 580] },
    { x: 760, y: 360, in: [750, 220] }], '#7c2438', { gradient: grad('#a83a52', '#541826', 0) });
  d.path('valance', 'Curtain / top valance', [{ x: 96, y: 96 }, { x: 904, y: 96 }, { x: 904, y: 196 }, { x: 700, y: 150, in: [800, 196] },
    { x: 500, y: 196, in: [600, 150] }, { x: 300, y: 150, in: [400, 196] }, { x: 96, y: 196 }], '#8c2a42',
    { gradient: grad('#b43d5c', '#5e1a2c', 95) });
  [[170, 220, 160, 700], [830, 220, 842, 700]].forEach(([x1, y1, x2, y2], i) =>
    d.stroke('curtain-fold-' + i, 'Curtain / fold ' + (i + 1),
      [{ x: x1, y: y1, out: [(x1 + x2) / 2 + (i ? 26 : -26), 470] }, { x: x2, y: y2 }], '#541826', 12));
  ground(d, 'Ground / stage floor', '#6e4c34', 800);
  [250, 380, 500, 620, 750].forEach((x, i) => {
    d.oval('footlight-' + i, 'Footlight / stage light ' + (i + 1), x - 24, 812, 48, 48, '#ffe9a8',
      { gradient: grad('#fff6d8', '#e8b84e', 120) });
    d.oval('footlight-glow-' + i, 'Footlight / light glow ' + (i + 1), x - 44, 792, 88, 88, '#f5d88a', op(.28));
  });
  // Comedy mask (smiling) in front, tragedy mask behind.
  const face = (id: string, name: string, cx: number, cy: number, s: number, c: string, happy: boolean) => {
    d.path(id, name + ' / face', [{ x: cx, y: cy - s, out: [cx + s * .72, cy - s] }, { x: cx + s * .78, y: cy - s * .1, in: [cx + s * .8, cy - s * .6], out: [cx + s * .72, cy + s * .5] },
      { x: cx, y: cy + s * 1.02, in: [cx + s * .4, cy + s * .94], out: [cx - s * .4, cy + s * .94] },
      { x: cx - s * .78, y: cy - s * .1, in: [cx - s * .72, cy + s * .5], out: [cx - s * .8, cy - s * .6] }],
      c, { gradient: grad(mix(c, '#ffffff', .42), mix(c, '#102433', .24), 115) });
    d.oval(id + '-eye-a', name + ' / eye hole left', cx - s * .46, cy - s * .34, s * .3, s * .2, '#241a20');
    d.oval(id + '-eye-b', name + ' / eye hole right', cx + s * .16, cy - s * .34, s * .3, s * .2, '#241a20');
    d.stroke(id + '-brow-a', name + ' / brow left',
      [{ x: cx - s * .5, y: cy - s * (happy ? .52 : .4), out: [cx - s * .3, cy - s * (happy ? .66 : .34)] },
       { x: cx - s * .12, y: cy - s * (happy ? .5 : .56) }], mix(c, '#102433', .5), 10);
    d.stroke(id + '-brow-b', name + ' / brow right',
      [{ x: cx + s * .12, y: cy - s * (happy ? .5 : .56), out: [cx + s * .3, cy - s * (happy ? .66 : .34)] },
       { x: cx + s * .5, y: cy - s * (happy ? .52 : .4) }], mix(c, '#102433', .5), 10);
    d.poly(id + '-nose', name + ' / nose', [[cx - s * .09, cy + s * .18], [cx + s * .02, cy - s * .16], [cx + s * .13, cy + s * .18]],
      mix(c, '#102433', .18));
    if (happy) {
      d.path(id + '-mouth', name + ' / smiling mouth',
        [{ x: cx - s * .42, y: cy + s * .34, out: [cx - s * .2, cy + s * .72] }, { x: cx, y: cy + s * .76, in: [cx - s * .12, cy + s * .76], out: [cx + s * .12, cy + s * .76] },
         { x: cx + s * .42, y: cy + s * .34, in: [cx + s * .2, cy + s * .72] }, { x: cx, y: cy + s * .52, in: [cx + s * .2, cy + s * .46], out: [cx - s * .2, cy + s * .46] }],
        '#7c2a38', { gradient: grad('#a83a4a', '#5e1a28', 95) });
      d.oval(id + '-cheek-a', name + ' / cheek blush', cx - s * .62, cy + s * .14, s * .3, s * .2, '#e87a9a', op(.6));
      d.oval(id + '-cheek-b', name + ' / cheek blush pair', cx + s * .32, cy + s * .14, s * .3, s * .2, '#e87a9a', op(.6));
    } else {
      d.stroke(id + '-mouth', name + ' / sorrowful mouth',
        [{ x: cx - s * .34, y: cy + s * .62, out: [cx, cy + s * .34] }, { x: cx + s * .34, y: cy + s * .62, in: [cx, cy + s * .34] }],
        '#3a2a44', 13);
      d.oval(id + '-tear', name + ' / tear drop', cx + s * .24, cy - s * .02, s * .13, s * .2, '#7fc0de', op(.9));
    }
  };
  face('mask-sad', 'Tragedy mask', 646, 470, 168, '#b8c4d4', false);
  face('mask-happy', 'Comedy mask', 402, 500, 190, a.base, true);
  tube(d, 'ribbon-a', 'Ribbon / mask ribbon', [[268, 620], [220, 720], [262, 800]], 22, '#c84b7a',
    { gradient: grad('#e07aa3', '#9c3860') });
  tube(d, 'ribbon-b', 'Ribbon / mask ribbon pair', [[772, 596], [826, 692], [788, 782]], 22, '#5da8cc',
    { gradient: grad('#93cde8', '#357a9c') });
  spark(d, 'spark-a', 'Sparkle / one', 500, 268, 20); spark(d, 'spark-b', 'Sparkle / two', 316, 300, 15);
  return [{ name: 'Comedy mask', minPaths: 9, minSpan: 244 }, { name: 'Tragedy mask', minPaths: 8 },
    { name: 'Curtain', minPaths: 5 }, { name: 'Footlight', minPaths: 10 }, { name: 'Ribbon', minPaths: 2 }];
}

function scales(d: DrawingLike): Parts {
  const a = d.brief.accent;
  d.shadow(250, 852, 500, 40);
  d.oval('backdrop-arch', 'Backdrop / arch glow', 252, 110, 496, 660, a.light, op(.24));
  [[196, 300], [804, 300]].forEach(([x, y], i) => {
    d.box('column-' + i, 'Column / hall column ' + (i + 1), x - 30, y, 60, 470, 14, '#d8cbb2',
      { gradient: grad('#f2e8d2', '#b4a284', 0) });
    d.box('column-cap-' + i, 'Column / capital ' + (i + 1), x - 44, y - 36, 88, 38, 10, '#b4a284');
  });
  ground(d, 'Ground / marble floor', '#a8a294', 800);
  // Stepped base and central pillar.
  d.box('base-a', 'Scales / lowest step', 330, 788, 340, 40, 12, '#6e5c46', { gradient: grad('#967c5e', '#4c3e30', 0) });
  d.box('base-b', 'Scales / upper step', 378, 748, 244, 42, 12, '#7d6a52', { gradient: grad('#a88c68', '#574636', 0) });
  limb(d, 'pillar', 'Scales / central pillar', 500, 752, 500, 330, 44, 34, '#c9a44e', { gradient: grad('#e8cc82', '#a37f34', 0) });
  d.oval('pillar-collar', 'Scales / pillar collar', 462, 560, 76, 40, '#b8933f', { gradient: grad('#dcbc6e', '#8c6c2a') });
  d.poly('fulcrum', 'Scales / fulcrum', [[462, 356], [538, 356], [500, 292]], '#a37f34', { gradient: grad('#dcbc6e', '#7d5f24') });
  // Slightly tilted beam: justice weighing, not perfectly level.
  limb(d, 'beam', 'Scales / balance beam', 238, 292, 762, 348, 30, 30, '#dcb04e', { gradient: grad('#ffe89a', '#b8862a', 0) });
  d.oval('beam-finial', 'Scales / beam finial', 472, 258, 56, 56, '#e8b84e', { gradient: grad('#fff3c8', '#c8922e', 120) });
  spark(d, 'finial-spark', 'Sparkle / finial glint', 500, 228, 17);
  d.oval('beam-end-a', 'Scales / beam end left', 214, 270, 46, 46, '#c9a44e');
  d.oval('beam-end-b', 'Scales / beam end right', 740, 326, 46, 46, '#c9a44e');
  // Chains and pans; left pan lower under its weights.
  const pan = (id: string, cx: number, topY: number, panY: number) => {
    limb(d, id + '-chain-a', 'Pan / chain left', cx, topY, cx - 86, panY, 9, 7, '#6e5c46');
    limb(d, id + '-chain-b', 'Pan / chain right', cx, topY, cx + 86, panY, 9, 7, '#6e5c46');
    limb(d, id + '-chain-c', 'Pan / chain centre', cx, topY, cx, panY - 6, 8, 7, '#7d6a52');
    d.path(id, 'Pan / weighing pan', [{ x: cx - 118, y: panY }, { x: cx + 118, y: panY },
      { x: cx + 74, y: panY + 58, in: [cx + 104, panY + 44] }, { x: cx - 74, y: panY + 58, in: [cx - 104, panY + 44] }],
      '#dcb04e', { gradient: grad('#ffe89a', '#a87a28', 95) });
    d.stroke(id + '-rim', 'Pan / pan rim', [{ x: cx - 118, y: panY }, { x: cx + 118, y: panY }], '#8c6c2a', 10);
  };
  pan('pan-left', 250, 306, 560);
  pan('pan-right', 750, 362, 500);
  // Iron weights outweighing a heap of coins.
  d.box('weight-a', 'Weight / iron weight', 196, 486, 108, 76, 16, '#3c4a56', { gradient: grad('#687684', '#242e38', 95) });
  d.box('weight-b', 'Weight / smaller weight', 222, 424, 76, 64, 14, '#46545f', { gradient: grad('#7d8b99', '#2c3842', 95) });
  d.oval('weight-ring', 'Weight / lifting ring', 238, 388, 44, 44, 'none', { stroke: '#2c3842', width: 12 });
  [[706, 478], [756, 466], [800, 482], [732, 442]].forEach(([x, y], i) =>
    d.oval('coin-' + i, 'Coin / weighed coin ' + (i + 1), x - 30, y - 30, 60, 60, '#f0c95e',
      { gradient: grad('#ffeeb0', '#d8a83c', 120) }));
  d.box('book-a', 'Law book / lower volume', 150, 812, 172, 38, 8, '#6b3d5e', { gradient: grad('#8c5480', '#4c2a42', 0) });
  d.box('book-b', 'Law book / upper volume', 166, 776, 146, 36, 8, a.base, { gradient: grad(a.light, a.dark, 0) });
  tube(d, 'scroll', 'Scroll / rolled scroll', [[700, 836], [800, 822], [884, 838]], 40, '#f2e3c8',
    { gradient: grad('#fff6ea', '#d3ba92') });
  d.oval('scroll-end', 'Scroll / scroll end', 864, 812, 48, 48, '#e8d8b4', { gradient: grad('#fff6ea', '#c9b48e', 120) });
  return [{ name: 'Scales', minPaths: 9, minSpan: 403 }, { name: 'Pan', minPaths: 10 },
    { name: 'Weight', minPaths: 3 }, { name: 'Coin', minPaths: 4 }, { name: 'Column', minPaths: 4 }];
}

/** All uncommon world subjects, keyed by planner subject name. */
export const worldBuilders: Record<string, Builder> = {
  volcano, glacier, waterfall, desert, coral, dna, atom, virus, telescope, microscope,
  dam, windturbine, solarpanel, oilrig, submarine, lighthouse, balloon, drone, robot,
  temple, pyramid, hut, rickshaw, bullockcart, fishingboat, teagarden, ricepaddy, flood,
  drought, wildfire, earthquake, crowd, parliament, court, hospital, bazaar, vault,
  crash, hourglass, domino, puzzle, magnet, anchor, crown, mask, scales,
};
