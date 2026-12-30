import test from 'node:test';
import assert from 'node:assert/strict';
import {
  animatedSvgExport, cubicBezierEasing, deleteAnchorPoint, deleteKineticKeyframe,
  EASINGS, EASING_PRESETS, fallbackLetters, insertAnchorPoint, moveKineticKeyframe,
  parseKineticProject, pasteKineticKeyframe, sampleLetter, seedKineticKeyframes,
  serializeKineticProject, setKineticKeyframeProps, staggerKineticKeyframes,
  transformAnchorGroup, upsertKineticKeyframe,
  type KineticKeyframe, type KineticTextData, type PathPoint,
} from './kineticType';

const letters = fallbackLetters('HI');
const data: KineticTextData = { letters, keyframes: seedKineticKeyframes(letters, '#ffffff', 4), fill: '#ffffff', fontName: 'test' };

test('kinetic layer morphs between keyframes at scene time', () => {
  const at0 = sampleLetter(letters[0].base, '#ffffff', data.keyframes[0], 0);
  const atMid = sampleLetter(letters[0].base, '#ffffff', data.keyframes[0], 2);
  assert.notDeepEqual(atMid.points, at0.points);
  assert.equal(atMid.fill, '#ff784b');
});

test('drag warp upserts a keyframe at the playhead, move and delete work', () => {
  const warped = letters[0].base.map(p => ({ ...p, x: p.x + 20 }));
  const next = upsertKineticKeyframe(data, 0, { time: 1, points: warped, fill: '#ffffff', easing: 'bounce' });
  assert.equal(next.keyframes[0].length, 4);
  const moved = moveKineticKeyframe(next, 0, 1, 1.5);
  assert.ok(moved.keyframes[0].some(k => k.time === 1.5));
  const deleted = deleteKineticKeyframe(moved, 0, 1.5);
  assert.equal(deleted.keyframes[0].length, 3);
});

test('new easings and presets behave', () => {
  assert.ok(EASINGS.easeIn(0.5) < 0.5);
  assert.ok(EASINGS.easeOut(0.5) > 0.5);
  assert.ok(EASINGS.anticipation(0.5) < 0);
  assert.ok(EASINGS.overshoot(0.5) > 1);
  assert.equal(EASINGS.custom(0.37), 0.37);
  for (const name of ['easeIn', 'easeOut', 'anticipation', 'overshoot'] as const) {
    assert.equal(EASINGS[name](0), 0);
    assert.equal(EASINGS[name](1), 1);
  }
  assert.deepEqual(EASING_PRESETS.map(p => p.name),
    ['linear', 'easeIn', 'easeOut', 'easeInOut', 'anticipation', 'overshoot', 'bounce', 'elastic']);
  assert.ok(EASING_PRESETS.find(p => p.name === 'easeInOut')?.bezier);
  assert.equal(EASING_PRESETS.find(p => p.name === 'bounce')?.bezier, undefined);
});

test('cubicBezierEasing solves identity, symmetric and overshoot curves', () => {
  assert.equal(cubicBezierEasing(0, 0, 1, 1, 0), 0);
  assert.equal(cubicBezierEasing(0, 0, 1, 1, 1), 1);
  assert.ok(Math.abs(cubicBezierEasing(0, 0, 1, 1, 0.3) - 0.3) < 1e-6);
  assert.ok(Math.abs(cubicBezierEasing(0.42, 0, 0.58, 1, 0.5) - 0.5) < 1e-6);
  assert.ok(cubicBezierEasing(0.42, 0, 1, 1, 0.5) < 0.5); // ease-in lags
  assert.ok(cubicBezierEasing(0, 0, 0.58, 1, 0.5) > 0.5); // ease-out leads
  assert.ok(cubicBezierEasing(0.34, 1.56, 0.64, 1, 0.7) > 1); // overshoot
  let prev = -Infinity;
  for (let i = 0; i <= 20; i++) {
    const y = cubicBezierEasing(0.42, 0, 0.58, 1, i / 20);
    assert.ok(y >= prev, 'monotonic');
    prev = y;
  }
});

test('insertAnchorPoint adds the midpoint to base and every keyframe', () => {
  const next = insertAnchorPoint(data, 0, 1); // segment M(0,0) -> L(70,0)
  assert.equal(next.letters[0].base.length, 6);
  assert.deepEqual(next.letters[0].base[1], { type: 'L', x: 35, y: 0 });
  for (const kf of next.keyframes[0]) assert.equal(kf.points.length, 6);
  // Other letter untouched, original data not mutated.
  assert.equal(next.letters[1].base.length, 5);
  assert.equal(data.letters[0].base.length, 5);
  // Closing segment (index 0, previous anchor wraps) inserts before Z.
  const closed = insertAnchorPoint(data, 0, 0);
  assert.equal(closed.letters[0].base.length, 6);
  assert.equal(closed.letters[0].base[0].type, 'M');
  assert.deepEqual(closed.letters[0].base[4], { type: 'L', x: 0, y: -50 });
  assert.equal(closed.letters[0].base[5].type, 'Z');
  // Invalid segment / letter: unchanged.
  assert.equal(insertAnchorPoint(data, 0, 99), data);
  assert.equal(insertAnchorPoint(data, 9, 1), data);
});

test('insertAnchorPoint splits a cubic segment at its curve midpoint', () => {
  const base: PathPoint[] = [
    { type: 'M', x: 0, y: 0 },
    { type: 'C', x: 100, y: 0, x1: 0, y1: 100, x2: 100, y2: 100 },
    { type: 'Z', x: 0, y: 0 },
  ];
  const shifted = base.map(p => ({ ...p, x: p.x + 10, x1: p.x1 === undefined ? undefined : p.x1 + 10, x2: p.x2 === undefined ? undefined : p.x2 + 10 }));
  const curve: KineticTextData = {
    letters: [{ char: 'C', base }],
    keyframes: { 0: [{ time: 0, points: shifted, fill: '#ffffff', easing: 'linear' }] },
    fill: '#ffffff', fontName: 'test',
  };
  const next = insertAnchorPoint(curve, 0, 1);
  assert.equal(next.letters[0].base.length, 4);
  const inserted = next.letters[0].base[1];
  assert.equal(inserted.type, 'C');
  assert.equal(inserted.x, 50); // de Casteljau midpoint of this symmetric curve
  assert.equal(inserted.y, 75);
  assert.equal(next.keyframes[0][0].points.length, 4);
  assert.equal(next.keyframes[0][0].points[1].x, 60); // shifted copy split too
  assert.equal(next.keyframes[0][0].points[1].type, 'C');
});

test('deleteAnchorPoint removes from base and keyframes, with guards', () => {
  const inserted = insertAnchorPoint(data, 0, 1);
  const deleted = deleteAnchorPoint(inserted, 0, 1);
  assert.equal(deleted.letters[0].base.length, 5);
  for (const kf of deleted.keyframes[0]) assert.equal(kf.points.length, 5);
  assert.deepEqual(deleted.letters[0].base, data.letters[0].base);
  // M and Z anchors are refused.
  assert.equal(deleteAnchorPoint(data, 0, 0), data);
  assert.equal(deleteAnchorPoint(data, 0, 4), data);
  // A triangle (3 anchors) cannot lose another anchor.
  const tri: KineticTextData = {
    letters: [{ char: 'T', base: [
      { type: 'M', x: 0, y: 0 }, { type: 'L', x: 10, y: 0 },
      { type: 'L', x: 5, y: -10 }, { type: 'Z', x: 0, y: 0 },
    ] }],
    keyframes: {}, fill: '#ffffff', fontName: 'test',
  };
  assert.equal(deleteAnchorPoint(tri, 0, 1), tri);
});

test('transformAnchorGroup moves, scales and rotates anchors with handles', () => {
  const points: PathPoint[] = [
    { type: 'M', x: 0, y: 0 },
    { type: 'C', x: 100, y: 0, x1: 25, y1: -50, x2: 75, y2: -50 },
    { type: 'L', x: 100, y: 100 },
  ];
  const moved = transformAnchorGroup(points, [1], 'move', 10, -5);
  assert.deepEqual([moved[1].x, moved[1].y, moved[1].x1, moved[1].y1], [110, -5, 35, -55]);
  assert.equal(moved[0], points[0]); // unselected untouched
  const scaled = transformAnchorGroup(points, [0, 2], 'scale', 100, 0); // factor 2 about (50,50)
  assert.deepEqual([scaled[0].x, scaled[0].y], [-50, -50]);
  assert.deepEqual([scaled[2].x, scaled[2].y], [150, 150]);
  const rotated = transformAnchorGroup(points, [0, 2], 'rotate', 90, 0); // about (50,50)
  assert.ok(Math.abs(rotated[0].x - 100) < 1e-9 && Math.abs(rotated[0].y - 0) < 1e-9);
  assert.ok(Math.abs(rotated[2].x - 0) < 1e-9 && Math.abs(rotated[2].y - 100) < 1e-9);
});

test('staggerKineticKeyframes offsets per letter, clamps and dedupes', () => {
  const staggered = staggerKineticKeyframes(data, 0.5, 4);
  assert.deepEqual(staggered.keyframes[0].map(k => k.time), [0, 2, 4]);
  assert.deepEqual(staggered.keyframes[1].map(k => k.time), [0.5, 2.5, 4]); // 4.5 clamped
  const kf = (time: number, fill: string): KineticKeyframe =>
    ({ time, points: letters[1].base, fill, easing: 'linear' });
  const colliding: KineticTextData = {
    ...data, keyframes: { 1: [kf(3.8, '#111111'), kf(4, '#222222')] },
  };
  const deduped = staggerKineticKeyframes(colliding, 1, 4);
  assert.equal(deduped.keyframes[1].length, 1);
  assert.equal(deduped.keyframes[1][0].time, 4);
  assert.equal(deduped.keyframes[1][0].fill, '#222222'); // latest wins
});

test('pasteKineticKeyframe clones at the new time without aliasing', () => {
  const source = data.keyframes[0][1];
  const pasted = pasteKineticKeyframe(data, 1, source, 1.25);
  const copy = pasted.keyframes[1].find(k => k.time === 1.25);
  assert.ok(copy);
  assert.deepEqual(copy.points, source.points);
  assert.notEqual(copy.points, source.points);
  copy.points[0].x = -999;
  assert.notEqual(source.points[0].x, -999);
});

test('setKineticKeyframeProps preserves points/fill/easing and sampleLetter interpolates props', () => {
  const withProps = setKineticKeyframeProps(
    data, 0, 0, { opacity: 0, x: 0, scale: 1, rotation: 0, stroke: '#000000', strokeWidth: 0 },
    letters[0].base, '#123456',
  );
  const at0 = withProps.keyframes[0].find(k => k.time === 0);
  assert.ok(at0);
  assert.equal(at0.fill, '#ffffff'); // existing fill preserved, fallback ignored
  assert.equal(at0.easing, 'easeInOut');
  assert.deepEqual(at0.points, data.keyframes[0][0].points);

  const both = setKineticKeyframeProps(
    withProps, 0, 2, { opacity: 1, x: 100, y: 40, scale: 2, rotation: 90, stroke: '#ffffff', strokeWidth: 10 },
    letters[0].base, '#123456',
  );
  const mid = sampleLetter(letters[0].base, '#ffffff', both.keyframes[0], 1);
  // easeInOut(0.5) = 0.5, so every prop sits at its midpoint.
  assert.equal(mid.opacity, 0.5);
  assert.equal(mid.x, 50);
  assert.equal(mid.y, 20);
  assert.equal(mid.scale, 1.5);
  assert.equal(mid.rotation, 45);
  assert.equal(mid.strokeWidth, 5);
  assert.equal(mid.stroke, '#808080');

  // No keyframe near the time: a new one is seeded from the fallbacks.
  const created = setKineticKeyframeProps(data, 0, 1, { opacity: 0.3 }, letters[0].base, '#123456');
  const fresh = created.keyframes[0].find(k => k.time === 1);
  assert.ok(fresh);
  assert.equal(fresh.fill, '#123456');
  assert.deepEqual(fresh.points, letters[0].base);
  assert.equal(fresh.opacity, 0.3);

  // Defaults when no props are set anywhere.
  const plain = sampleLetter(letters[0].base, '#ffffff', [], 0);
  assert.deepEqual(
    [plain.stroke, plain.strokeWidth, plain.opacity, plain.x, plain.y, plain.scale, plain.rotation],
    ['none', 0, 1, 0, 0, 1, 0],
  );
});

test('sampleLetter uses a keyframe bezier over its named easing', () => {
  const kfs: KineticKeyframe[] = [
    { time: 0, points: letters[0].base, fill: '#ffffff', easing: 'linear', x: 0 },
    { time: 2, points: letters[0].base, fill: '#ffffff', easing: 'easeInOut', bezier: [0, 0, 1, 1], x: 100 },
  ];
  // Identity bezier: raw progress 0.25 -> x 25 (easeInOut would give ~6.25).
  assert.equal(sampleLetter(letters[0].base, '#ffffff', kfs, 0.5).x, 25);
});

test('animatedSvgExport emits SMIL path/fill animation, shapes and background', () => {
  const rich: KineticTextData = {
    ...data,
    background: { type: 'gradient', color: '#101010', color2: '#404040' },
    shapes: [
      { id: 's1', kind: 'circle', parentLetter: 0, x: 0, y: -120, w: 40, h: 40, fill: '#ff0000', opacity: 0.5 },
      { id: 's2', kind: 'rounded-rect', parentLetter: null, x: 90, y: -20, w: 60, h: 20, fill: '#00ff00' },
    ],
  };
  const svg = animatedSvgExport(rich, 4);
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"'));
  assert.ok(svg.includes('linearGradient'));
  assert.ok(svg.includes('<animate attributeName="d" dur="4s" repeatCount="indefinite"'));
  assert.ok(svg.includes('attributeName="fill"'));
  assert.ok(svg.includes('<ellipse'));
  assert.ok(svg.includes('<rect x="90"'));
  // Solid background and custom size.
  const solid = animatedSvgExport({ ...data, background: { type: 'solid', color: '#abcdef' } }, 2, 800, 600);
  assert.ok(solid.includes('width="800" height="600"'));
  assert.ok(solid.includes('<rect width="800" height="600" fill="#abcdef"/>'));
});

test('serializeKineticProject round-trips and parse rejects malformed payloads', () => {
  const rich: KineticTextData = {
    ...data,
    shapes: [{ id: 's1', kind: 'polygon', parentLetter: null, x: 0, y: 0, w: 10, h: 10, fill: '#ff0000', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 10 }] }],
    background: { type: 'solid', color: '#000000' },
    motionBlur: true,
    onionSkin: false,
    audio: { name: 'voice.wav', duration: 4, peaks: [0.1, 0.9, 0.3] },
  };
  const parsed = parseKineticProject(serializeKineticProject(rich, 'HI'));
  assert.ok(parsed);
  assert.equal(parsed.text, 'HI');
  // JSON drops undefined handle keys present on seeded points.
  assert.deepEqual(parsed.data, JSON.parse(JSON.stringify(rich)));

  assert.equal(parseKineticProject('not json'), null);
  assert.equal(parseKineticProject('{"kind":"other","version":1,"text":"HI","data":{}}'), null);
  const badEasing = JSON.parse(serializeKineticProject(data, 'HI'));
  badEasing.data.keyframes[0][0].easing = 'wobbly';
  assert.equal(parseKineticProject(JSON.stringify(badEasing)), null);
  const badPoint = JSON.parse(serializeKineticProject(data, 'HI'));
  badPoint.data.letters[0].base[0].x = 'left';
  assert.equal(parseKineticProject(JSON.stringify(badPoint)), null);
});
