import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GRADE_PRESETS, HARMONY_RULES, NEUTRAL_GRADE, adjacentRegions, addGlobalSwatch,
  addGradientStop, applyGradePreset, autoGradePalette, buildLivePaintRegions,
  colourGuide, contrastRatio, createSwatchLibrary, deleteGlobalSwatch,
  editGlobalSwatch, findLivePaintRegion, gradeColour, gradeGradient,
  gradePaletteStudio, gradeSwatchLibrary, gradientAcrossStroke,
  gradientAlongStroke, gradientFlatColour, gradientSvgStops, harmonyPalette,
  hexToHsl, hexToRgb, hslToHex, livePaintAll, livePaintBucket,
  livePaintSummary, luminance, makeFreeformGradient, makeGradePanel,
  makeLinearGradient, makeRadialGradient, mixColour, moveGradientStop,
  normalizeHex, paletteToSwatches, pointInPolygon, recolourArtwork,
  recolourShapes, recolourToHarmony, removeGradientStop, renameGlobalSwatch,
  resolveArtworkColours, resolveSwatch, reverseGradient, rotateGradient,
  rotatePalette, sampleGradient, sampleGradientAtPoint, sampleStops,
  saturationScale, setGradientAngle, setGradientLength, setStopColour,
  setStopMidpoint, shadeOf, shadeScale, swatchUsageCount, tintOf, tintScale,
  tintShadeToneScales, toneOf, toneScale, valueScale, type Pt,
} from './vectorColourStudio';

const hueGap = (a: string, b: string) => {
  const d = Math.abs(hexToHsl(a).h - hexToHsl(b).h) % 360;
  return Math.min(d, 360 - d);
};

describe('colour core', () => {
  it('normalizes and rejects bad hex', () => {
    assert.equal(normalizeHex('#ABC'), '#aabbcc');
    assert.equal(normalizeHex('FF8800'), '#ff8800');
    assert.throws(() => normalizeHex('red'), /Invalid colour/);
  });
  it('round-trips hex -> hsl -> hex', () => {
    for (const hex of ['#c0392b', '#2471a3', '#229954', '#808080'])
      assert.ok(Math.abs(hexToRgb(hslToHex(hexToHsl(hex))).r - hexToRgb(hex).r) <= 1);
  });
  it('luminance and contrast order correctly', () => {
    assert.ok(luminance('#ffffff') > luminance('#808080'));
    assert.ok(contrastRatio('#000000', '#ffffff') > 20);
  });
  it('mixColour endpoints and midpoint', () => {
    assert.equal(mixColour('#000000', '#ffffff', 0), '#000000');
    assert.equal(mixColour('#000000', '#ffffff', 1), '#ffffff');
    assert.equal(mixColour('#000000', '#ffffff', 0.5), '#808080');
  });
});

describe('tint / shade / tone scales', () => {
  it('tint lightens toward white, shade darkens toward black', () => {
    assert.equal(tintOf('#336699', 1), '#ffffff');
    assert.equal(shadeOf('#336699', 1), '#000000');
    assert.ok(luminance(tintOf('#336699', 0.5)) > luminance('#336699'));
    assert.ok(luminance(shadeOf('#336699', 0.5)) < luminance('#336699'));
  });
  it('tone desaturates toward grey', () => {
    assert.ok(hexToHsl(toneOf('#cc2222', 0.7)).s < hexToHsl('#cc2222').s);
  });
  it('scales start at base and move monotonically', () => {
    const tints = tintScale('#336699', 6);
    assert.equal(tints[0], '#336699');
    assert.equal(tints.length, 6);
    for (let i = 1; i < tints.length; i++)
      assert.ok(luminance(tints[i]) >= luminance(tints[i - 1]));
    const shades = shadeScale('#336699', 6);
    for (let i = 1; i < shades.length; i++)
      assert.ok(luminance(shades[i]) <= luminance(shades[i - 1]));
    assert.equal(toneScale('#336699', 4).length, 4);
  });
  it('combined scales and value/saturation rows', () => {
    const all = tintShadeToneScales('#7d3c98', 5);
    assert.equal(all.tints.length + all.shades.length + all.tones.length, 15);
    const values = valueScale('#7d3c98', 5);
    assert.ok(hexToHsl(values[0]).l < hexToHsl(values[4]).l);
    const sats = saturationScale('#7d3c98', 5);
    assert.ok(hexToHsl(sats[0]).s < hexToHsl(sats[4]).s);
  });
});

describe('colour guide harmony rules', () => {
  it('every rule returns a palette containing the base', () => {
    for (const rule of HARMONY_RULES) {
      const guide = colourGuide('#c0392b', rule);
      assert.ok(guide.palette.length >= 3, rule);
      assert.ok(guide.palette.includes('#c0392b'), rule);
      for (const c of guide.colours) {
        assert.equal(c.valueVariants.length, 5);
        assert.equal(c.saturationVariants.length, 5);
      }
    }
  });
  it('complementary hue sits opposite, triadic at 120s', () => {
    const comp = colourGuide('#c0392b', 'complementary');
    const opposite = comp.colours.find(c => c.hueOffset === 180)!;
    assert.ok(Math.abs(hueGap('#c0392b', opposite.hex) - 180) < 2);
    const tri = colourGuide('#c0392b', 'triadic');
    assert.deepEqual(tri.colours.map(c => c.hueOffset), [0, 120, 240]);
  });
  it('analogous stays near base and spread widens it', () => {
    const narrow = colourGuide('#2471a3', 'analogous', { spread: 0.5 });
    const wide = colourGuide('#2471a3', 'analogous', { spread: 2 });
    assert.ok(Math.max(...narrow.colours.map(c => Math.abs(c.hueOffset))) < 25);
    assert.ok(Math.max(...wide.colours.map(c => Math.abs(c.hueOffset))) > 60);
  });
  it('monochromatic keeps one hue across values', () => {
    for (const hex of harmonyPalette('#229954', 'monochromatic'))
      assert.ok(hueGap(hex, '#229954') < 3, hex);
  });
  it('value variants darken-to-lighten, saturation variants mute-to-vivid', () => {
    const [column] = colourGuide('#b7950b', 'triadic').colours;
    assert.ok(luminance(column.valueVariants[0]) < luminance(column.valueVariants[4]));
    assert.ok(hexToHsl(column.saturationVariants[0]).s
      < hexToHsl(column.saturationVariants[4]).s);
  });
  it('rotatePalette moves hues together, greys stay', () => {
    const rotated = rotatePalette(['#c0392b', '#808080'], 120);
    assert.ok(Math.abs(hueGap('#c0392b', rotated[0]) - 120) < 2);
    assert.equal(rotated[1], '#808080');
  });
});

describe('global swatches', () => {
  const lib = () => createSwatchLibrary([
    { id: 'leaf', name: 'Leaf', hex: '#229954' },
    { id: 'sky', name: 'Sky', hex: '#5dade2' },
  ]);
  const shapes = () => [
    { id: 'a', fillRef: { swatchId: 'leaf' } },
    { id: 'b', fillRef: { swatchId: 'leaf', tint: 0.5 }, strokeRef: { swatchId: 'sky' } },
    { id: 'c', fill: '#111111' },
  ];
  it('edit once updates every referencing shape, tints re-derive', () => {
    const before = resolveArtworkColours(shapes(), lib());
    assert.equal(before[0].fill, '#229954');
    const edited = editGlobalSwatch(lib(), 'leaf', '#7d3c98');
    const after = resolveArtworkColours(shapes(), edited);
    assert.equal(after[0].fill, '#7d3c98');
    assert.equal(after[1].fill, mixColour('#ffffff', '#7d3c98', 0.5));
    assert.equal(after[2].fill, '#111111'); // local colour untouched
  });
  it('tint 1 is full colour, tint 0 is white', () => {
    assert.equal(resolveSwatch(lib(), { swatchId: 'sky' }), '#5dade2');
    assert.equal(resolveSwatch(lib(), { swatchId: 'sky', tint: 0 }), '#ffffff');
    assert.throws(() => resolveSwatch(lib(), { swatchId: 'nope' }), /Unknown/);
  });
  it('add / rename / duplicate guard / usage count', () => {
    const grown = addGlobalSwatch(lib(), { id: 'sun', name: 'Sun', hex: '#f1c40f' });
    assert.equal(grown.swatches.length, 3);
    assert.throws(() => addGlobalSwatch(grown, { id: 'sun', name: 'X', hex: '#000000' }), /already/);
    assert.equal(renameGlobalSwatch(grown, 'sun', 'Marigold').swatches[2].name, 'Marigold');
    assert.equal(swatchUsageCount(shapes(), 'leaf'), 2);
  });
  it('deleting converts uses to local colour, artwork keeps its look', () => {
    const { library, shapes: detached } = deleteGlobalSwatch(lib(), shapes(), 'leaf');
    assert.equal(library.swatches.length, 1);
    assert.equal(detached[0].fill, '#229954');
    assert.equal(detached[0].fillRef, undefined);
    assert.equal(detached[1].fill, mixColour('#ffffff', '#229954', 0.5));
  });
  it('palette promotes to named swatches', () => {
    const swatches = paletteToSwatches(['#111111', '#222222'], 'Village');
    assert.deepEqual(swatches.map(s => s.id), ['village-1', 'village-2']);
  });
});

describe('gradient tool', () => {
  const linear = () => makeLinearGradient([
    { offset: 0, colour: '#000000' }, { offset: 1, colour: '#ffffff' },
  ], 0);
  it('validates stops and sorts them', () => {
    assert.throws(() => makeLinearGradient([{ offset: 0, colour: '#000000' }]), /two/);
    const g = makeLinearGradient([
      { offset: 1, colour: '#ffffff' }, { offset: 0, colour: '#000000' }]);
    assert.equal(g.stops[0].offset, 0);
  });
  it('samples endpoints and midpoint blend', () => {
    assert.equal(sampleGradient(linear(), 0), '#000000');
    assert.equal(sampleGradient(linear(), 1), '#ffffff');
    assert.equal(sampleGradient(linear(), 0.5), '#808080');
  });
  it('midpoint control shifts where the 50% blend falls', () => {
    const early = setStopMidpoint(linear(), 0, 0.25);
    assert.equal(sampleGradient(early, 0.25), '#808080');
    assert.ok(luminance(sampleGradient(early, 0.5)) > luminance('#808080'));
    const late = setStopMidpoint(linear(), 0, 0.75);
    assert.ok(luminance(sampleGradient(late, 0.5)) < luminance('#808080'));
  });
  it('add / move / recolour / remove stops with floor of two', () => {
    let g = addGradientStop(linear(), { offset: 0.5, colour: '#ff0000' });
    assert.equal(g.stops.length, 3);
    assert.equal(sampleGradient(g, 0.5), '#ff0000');
    g = setStopColour(g, 1, '#00ff00');
    assert.equal(sampleGradient(g, 0.5), '#00ff00');
    g = moveGradientStop(g, 1, 0.25);
    assert.equal(sampleGradient(g, 0.25), '#00ff00');
    g = removeGradientStop(g, 1);
    assert.equal(g.stops.length, 2);
    assert.throws(() => removeGradientStop(g, 0), /at least two/);
  });
  it('angle and length editing change point sampling', () => {
    const east = linear(); // angle 0: dark left, light right
    assert.ok(luminance(sampleGradientAtPoint(east, 0.9, 0.5))
      > luminance(sampleGradientAtPoint(east, 0.1, 0.5)));
    const north = setGradientAngle(east, 90);
    assert.ok(luminance(sampleGradientAtPoint(north, 0.5, 0.9))
      > luminance(sampleGradientAtPoint(north, 0.5, 0.1)));
    assert.equal(rotateGradient(east, 370).angleDeg, 10);
    const stretched = setGradientLength(east, 4);
    assert.ok(Math.abs(luminance(sampleGradientAtPoint(stretched, 0.9, 0.5)) - 0.32) < 0.06);
  });
  it('reverse flips the ramp', () => {
    const g = reverseGradient(linear());
    assert.equal(sampleGradient(g, 0), '#ffffff');
    assert.equal(sampleGradient(g, 1), '#000000');
  });
  it('radial samples centre vs edge, ellipse respected', () => {
    const g = makeRadialGradient([
      { offset: 0, colour: '#ffffff' }, { offset: 1, colour: '#000000' },
    ], [0.5, 0.5], 0.5, 0.25);
    assert.equal(sampleGradientAtPoint(g, 0.5, 0.5), '#ffffff');
    assert.equal(sampleGradientAtPoint(g, 1, 0.5), '#000000');
    assert.equal(sampleGradientAtPoint(g, 0.5, 0.75), '#000000'); // shorter radius
    assert.ok(luminance(sampleGradientAtPoint(g, 0.75, 0.5)) > 0.1);
  });
  it('freeform points blend by distance and spread', () => {
    const g = makeFreeformGradient([
      { x: 0, y: 0.5, colour: '#ff0000' },
      { x: 1, y: 0.5, colour: '#0000ff' },
    ]);
    assert.equal(sampleGradientAtPoint(g, 0, 0.5), '#ff0000');
    const mid = hexToRgb(sampleGradientAtPoint(g, 0.5, 0.5));
    assert.ok(Math.abs(mid.r - mid.b) <= 1);
    const spread = makeFreeformGradient([
      { x: 0, y: 0.5, colour: '#ff0000', spread: 4 },
      { x: 1, y: 0.5, colour: '#0000ff', spread: 0.1 },
    ]);
    assert.ok(hexToRgb(sampleGradientAtPoint(spread, 0.5, 0.5)).r > 200);
    assert.throws(() => makeFreeformGradient([{ x: 0, y: 0, colour: '#ff0000' }]), /two/);
  });
  it('flat-safe colour is a solid mid, svg stops export', () => {
    assert.equal(gradientFlatColour(linear()), '#808080');
    assert.deepEqual(gradientSvgStops(linear()).map(s => s.offset), ['0%', '100%']);
  });
  it('gradient along stroke travels the centreline by arc length', () => {
    const path: Pt[] = [[0, 0], [100, 0], [100, 100]];
    const segs = gradientAlongStroke(linear(), path, 10);
    assert.equal(segs.length, 10);
    assert.ok(luminance(segs[0].colour) < luminance(segs[9].colour));
    assert.deepEqual(segs[0].from, [0, 0]);
    assert.deepEqual(segs[9].to, [100, 100]);
    // Half the arc length is the corner.
    assert.ok(Math.abs(segs[4].to[0] - 100) < 0.01 && Math.abs(segs[4].to[1]) < 0.01);
  });
  it('gradient across stroke bands edge to edge', () => {
    const bands = gradientAcrossStroke(linear(), 20, 5);
    assert.equal(bands[0].offset, -10);
    assert.equal(bands[4].offset, 10);
    assert.equal(bands[0].colour, '#000000');
    assert.equal(bands[4].colour, '#ffffff');
  });
  it('hard transition at duplicate offsets', () => {
    const stops = [
      { offset: 0, colour: '#ff0000' }, { offset: 0.5, colour: '#ff0000' },
      { offset: 0.5, colour: '#0000ff' }, { offset: 1, colour: '#0000ff' },
    ];
    assert.equal(sampleStops(stops, 0.49), '#ff0000');
    assert.equal(sampleStops(stops, 0.51), '#0000ff');
  });
});

describe('recolour artwork', () => {
  const source = ['#1a1a2e', '#c0392b', '#e67e22', '#f5e6c8', '#808080'];
  it('preserves value structure: light stays light, dark stays dark', () => {
    const { palette } = recolourArtwork(source, harmonyPalette('#2471a3', 'triadic'));
    const before = source.map(hex => hexToHsl(hex).l);
    const after = palette.map(hex => hexToHsl(hex).l);
    for (let i = 0; i < source.length; i++)
      assert.ok(Math.abs(before[i] - after[i]) < 0.02, `${source[i]} -> ${palette[i]}`);
  });
  it('neutrals stay neutral, mapping covers distinct colours', () => {
    const { mapping, palette } = recolourArtwork(
      [...source, '#c0392b'], ['#2471a3', '#229954', '#f1c40f']);
    assert.equal(mapping.length, 5);
    assert.equal(palette.length, 6);
    assert.equal(palette[1], palette[5]); // same source, same result
    assert.ok(hexToHsl(palette[4]).s < 0.02);
  });
  it('without preserveValue it lands exactly on target colours', () => {
    const { palette } = recolourArtwork(['#c0392b'], ['#2471a3'],
      { preserveValue: false });
    assert.equal(palette[0], '#2471a3');
  });
  it('recolour to harmony takes the new hue family', () => {
    const { palette } = recolourToHarmony(['#c0392b', '#e67e22'], '#2471a3', 'analogous');
    for (const hex of palette) assert.ok(hueGap(hex, '#2471a3') < 70, hex);
  });
  it('recolourShapes swaps fills and strokes via mapping', () => {
    const { mapping } = recolourArtwork(['#c0392b'], ['#2471a3'], { preserveValue: false });
    const [shape] = recolourShapes(
      [{ id: 'a', fill: '#c0392b', stroke: '#000000' }], mapping);
    assert.equal(shape.fill, '#2471a3');
    assert.equal(shape.stroke, '#000000');
  });
});

describe('colour grading panel', () => {
  it('neutral panel is identity', () => {
    for (const hex of ['#c0392b', '#2471a3', '#f5e6c8', '#808080'])
      assert.equal(gradeColour(hex, NEUTRAL_GRADE), hex);
  });
  it('temperature warms/cools, tint goes magenta/green', () => {
    const warm = hexToRgb(gradeColour('#808080', makeGradePanel({ temperature: 80 })));
    assert.ok(warm.r > warm.b);
    const cool = hexToRgb(gradeColour('#808080', makeGradePanel({ temperature: -80 })));
    assert.ok(cool.b > cool.r);
    const magenta = hexToRgb(gradeColour('#808080', makeGradePanel({ tint: 80 })));
    assert.ok(magenta.r > magenta.g && magenta.b > magenta.g);
    const green = hexToRgb(gradeColour('#808080', makeGradePanel({ tint: -80 })));
    assert.ok(green.g > green.r);
  });
  it('exposure brightens/darkens by stops, contrast spreads values', () => {
    assert.ok(luminance(gradeColour('#606060', makeGradePanel({ exposure: 1 })))
      > luminance('#606060'));
    assert.ok(luminance(gradeColour('#606060', makeGradePanel({ exposure: -1 })))
      < luminance('#606060'));
    const panel = makeGradePanel({ contrast: 60 });
    assert.ok(luminance(gradeColour('#c0c0c0', panel)) > luminance('#c0c0c0'));
    assert.ok(luminance(gradeColour('#404040', panel)) < luminance('#404040'));
  });
  it('shadows lift darks more than lights; highlights the reverse', () => {
    const lift = makeGradePanel({ shadows: 80 });
    const darkGain = luminance(gradeColour('#202020', lift)) - luminance('#202020');
    const lightGain = luminance(gradeColour('#e0e0e0', lift)) - luminance('#e0e0e0');
    assert.ok(darkGain > lightGain);
    const high = makeGradePanel({ highlights: -80 });
    assert.ok(luminance(gradeColour('#e8e8e8', high)) < luminance('#e8e8e8'));
    assert.ok(Math.abs(luminance(gradeColour('#181818', high)) - luminance('#181818')) < 0.01);
  });
  it('vibrance boosts muted colours more than vivid ones', () => {
    const panel = makeGradePanel({ vibrance: 90 });
    const mutedGain = hexToHsl(gradeColour('#8a6d5c', panel)).s - hexToHsl('#8a6d5c').s;
    const vividGain = hexToHsl(gradeColour('#e02020', panel)).s - hexToHsl('#e02020').s;
    assert.ok(mutedGain > vividGain, `${mutedGain} vs ${vividGain}`);
    assert.ok(hexToHsl(gradeColour('#e02020', makeGradePanel({ saturation: -90 }))).s < 0.2);
  });
  it('split-toning tints shadows and highlights separately', () => {
    const panel = makeGradePanel({
      splitTone: {
        shadowColour: '#1c3f8a', highlightColour: '#f2a541',
        shadowStrength: 80, highlightStrength: 80, balance: 0,
      },
    });
    const dark = hexToRgb(gradeColour('#2a2a2a', panel));
    assert.ok(dark.b > dark.r, 'shadows go blue');
    const light = hexToRgb(gradeColour('#e8e8e8', panel));
    assert.ok(light.r > light.b, 'highlights go warm');
  });
  it('palette grades coherently, presets differ, order preserved', () => {
    const palette = ['#1a1a2e', '#c0392b', '#f5e6c8'];
    const graded = gradePaletteStudio(palette, GRADE_PRESETS['warm-paper']);
    assert.equal(graded.length, 3);
    assert.ok(luminance(graded[0]) < luminance(graded[1]));
    assert.ok(luminance(graded[1]) < luminance(graded[2]));
    assert.notDeepEqual(applyGradePreset(palette, 'cool-daylight'), graded);
    assert.ok(luminance(applyGradePreset(['#404040'], 'faded-print')[0])
      > luminance('#404040')); // faded lifts blacks
  });
  it('grades gradients and swatch libraries through the same panel', () => {
    const panel = makeGradePanel({ temperature: 60 });
    const g = gradeGradient(makeLinearGradient([
      { offset: 0, colour: '#808080' }, { offset: 1, colour: '#c0c0c0' }]), panel);
    assert.ok(hexToRgb(g.stops[0].colour).r > hexToRgb(g.stops[0].colour).b);
    const lib = gradeSwatchLibrary(
      createSwatchLibrary([{ id: 'a', name: 'A', hex: '#808080' }]), panel);
    assert.equal(lib.swatches[0].hex, g.stops[0].colour);
  });
  it('auto-grade lifts a murky palette, leaves balanced near neutral', () => {
    const murky = autoGradePalette(['#14181f', '#1d2129', '#232830']);
    assert.ok(murky.exposure > 0.3 && murky.shadows > 0);
    const balanced = autoGradePalette(['#101010', '#808080', '#f0f0f0']);
    assert.ok(Math.abs(balanced.exposure) < 0.35);
  });
});

describe('live paint bucket', () => {
  const square = (id: string, x: number, y: number, size: number) => ({
    id, points: [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]] as Pt[],
  });
  it('point-in-polygon inside/outside/boundary', () => {
    const poly: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    assert.ok(pointInPolygon([5, 5], poly));
    assert.ok(!pointInPolygon([15, 5], poly));
    assert.ok(pointInPolygon([0, 5], poly));
  });
  it('bucket fills only the clicked enclosed region', () => {
    const { regions } = buildLivePaintRegions([square('left', 0, 0, 10), square('right', 10, 0, 10)]);
    const result = livePaintBucket(regions, [15, 5], '#c0392b');
    assert.equal(result.filledRegionId, 'right');
    assert.equal(result.regions.find(r => r.id === 'right')!.fill, '#c0392b');
    assert.equal(result.regions.find(r => r.id === 'left')!.fill, null);
    assert.equal(result.previousFill, null);
  });
  it('click outside every face fills nothing', () => {
    const { regions } = buildLivePaintRegions([square('a', 0, 0, 10)]);
    const result = livePaintBucket(regions, [50, 50], '#c0392b');
    assert.equal(result.filledRegionId, null);
    assert.equal(result.regions, regions);
  });
  it('nested face paints independently of its parent (hole handling)', () => {
    const { regions } = buildLivePaintRegions(
      [square('head', 0, 0, 100), square('eye', 40, 40, 20)]);
    assert.equal(findLivePaintRegion(regions, [50, 50])!.id, 'eye');
    assert.equal(findLivePaintRegion(regions, [10, 10])!.id, 'head');
    const painted = livePaintBucket(regions, [50, 50], '#111111').regions;
    assert.equal(painted.find(r => r.id === 'head')!.fill, null);
  });
  it('gap tolerance closes nearly-meeting paths, open paths skipped', () => {
    const nearlyClosed = {
      id: 'gap', points: [[0, 0], [10, 0], [10, 10], [0, 10], [0, 1]] as Pt[],
    };
    const open = { id: 'open', points: [[0, 0], [10, 0], [10, 10]] as Pt[] };
    const strict = buildLivePaintRegions([nearlyClosed, open], 0);
    assert.deepEqual(strict.skipped.sort(), ['gap', 'open']);
    const tolerant = buildLivePaintRegions([nearlyClosed, open], 2);
    assert.deepEqual(tolerant.regions.map(r => r.id), ['gap']);
    assert.deepEqual(tolerant.skipped, ['open']);
  });
  it('paint all unfilled, adjacency and summary', () => {
    const { regions } = buildLivePaintRegions(
      [square('left', 0, 0, 10), square('right', 10, 0, 10), square('far', 100, 100, 10)]);
    assert.deepEqual(adjacentRegions(regions, 'left'), ['right']);
    const one = livePaintBucket(regions, [5, 5], '#229954').regions;
    const rest = livePaintAll(one, '#f5e6c8');
    assert.equal(rest.find(r => r.id === 'left')!.fill, '#229954');
    const summary = livePaintSummary(rest);
    assert.deepEqual(
      { total: summary.total, painted: summary.painted, unpainted: summary.unpainted },
      { total: 3, painted: 3, unpainted: 0 });
    assert.equal(summary.colours.length, 2);
  });
});
