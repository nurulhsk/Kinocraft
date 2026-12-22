import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { boundsOf, ellipseNodes } from './vectorIllustratorControls';
import {
  addMaskShape, addNode, addToClippingGroup, applyOpacityMask, arrangeNode,
  attachOpacityMask, blendStepCount, blendToLayer, breakLinkInstance,
  bringForward, bringToFront, canEditNode, clippedShapes, clippingContents,
  createGroup, createLayer, createLayerDocument, createShapeNode,
  createSymbolLibrary, defineSymbol, duplicateNode, duplicateSymbol,
  editMaskArtwork, editSymbolMaster, effectiveFlags, enterIsolation,
  enterMaskEditing, exitAllIsolation, exitIsolation, exitMaskEditing,
  expandAllInstances, expandBlend, expandInstance, expandPattern,
  expandRepeat, findNode, flattenDocument, groupNodes, instanceBounds,
  isPointVisibleInClip, isolationBreadcrumb, luminanceOfHex, makeBlend,
  makeClippingGroup, makeOpacityMask, makePattern, makeRepeat,
  maskOpacityAt, mergeLayers, moveClippingContents, moveClippingMask,
  moveMaskArtwork, panelRows, patternFill, patternPitch, patternTileLayer,
  patternTileOrigins, placeInstance, releaseBlend, releaseClippingGroup,
  releaseOpacityMask, removeFromClippingGroup, removeNode, removeSymbol,
  renameNode, renderOrder, repeatToLayer, replaceClippingMask, replaceSpine,
  reverseSpine, selectNode, sendBackward, sendToBack, setBlendOptions,
  setClipRule, setInstanceTransform, setNodeColourTag, setNodeExpanded,
  setNodeLocked, setNodeOpacity, setNodeTemplate, setNodeVisible,
  setOpacityMaskOptions, setPatternOptions, setRepeatOptions, spineLength,
  spinePointAt, symbolInstanceNode, toggleNodeLocked, toggleNodeVisible,
  ungroupNode, type StudioShape,
} from './vectorLayerStudio';

const rect = (x: number, y: number, w: number, h: number, fill = '#3366cc'): StudioShape => ({
  nodes: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], fill,
});
const shapeNode = (id: string, x = 0, y = 0, w = 40, h = 40, fill?: string) =>
  createShapeNode(id, id, rect(x, y, w, h, fill));
const doc2 = () => createLayerDocument([
  createLayer('back', 'Background', [shapeNode('bg', 0, 0, 200, 200, '#eeeeee')], { colourTag: 'grey' }),
  createLayer('front', 'Artwork', [
    createGroup('grp', 'Figure', [shapeNode('body', 20, 20), shapeNode('head', 30, 0, 20, 20)]),
    shapeNode('sun', 150, 10, 30, 30, '#ffcc00'),
  ], { colourTag: 'blue' }),
]);

describe('layers panel model', () => {
  it('nested groups list frontmost-first with depth, tags and inheritance', () => {
    const rows = panelRows(doc2());
    assert.deepEqual(rows.map(r => r.id), ['front', 'sun', 'grp', 'head', 'body', 'back', 'bg']);
    assert.equal(rows.find(r => r.id === 'head')!.depth, 2);
    assert.equal(rows.find(r => r.id === 'head')!.colourTag, 'blue'); // inherited from layer
    assert.equal(rows.find(r => r.id === 'bg')!.colourHex, '#8b8d98');
    assert.ok(rows.find(r => r.id === 'front')!.isActive);
  });
  it('collapsed subtrees hide their rows', () => {
    const doc = setNodeExpanded(doc2(), 'grp', false);
    assert.ok(!panelRows(doc).some(r => r.id === 'body'));
  });
  it('visibility/lock/template flags inherit and gate editing + render', () => {
    let doc = doc2();
    doc = setNodeLocked(doc, 'grp', true);
    assert.equal(effectiveFlags(doc, 'body').locked, true);
    assert.equal(canEditNode(doc, 'body'), false);
    assert.equal(canEditNode(doc, 'sun'), true);
    doc = toggleNodeLocked(doc, 'grp');
    assert.equal(canEditNode(doc, 'body'), true);
    doc = setNodeTemplate(doc, 'back', true);
    assert.equal(canEditNode(doc, 'bg'), false); // template is locked for editing
    assert.ok(!renderOrder(doc).some(r => r.nodeId === 'bg')); // non-printing
    assert.ok(renderOrder(doc, { includeTemplate: true }).some(r => r.nodeId === 'bg' && r.dimmed));
    doc = toggleNodeVisible(doc, 'front');
    assert.equal(effectiveFlags(doc, 'sun').visible, false);
    assert.equal(renderOrder(doc).length, 0);
    doc = setNodeVisible(doc, 'front', true);
    assert.ok(renderOrder(doc).length > 0);
  });
  it('colour tags, opacity, rename, selection and add/remove are immutable', () => {
    const before = doc2();
    let doc = setNodeColourTag(before, 'grp', 'magenta');
    doc = setNodeOpacity(doc, 'grp', 0.5);
    doc = renameNode(doc, 'grp', 'Hero');
    assert.equal(findNode(before, 'grp')!.name, 'Figure'); // original untouched
    assert.equal(panelRows(doc).find(r => r.id === 'body')!.colourTag, 'magenta');
    assert.equal(renderOrder(doc).find(r => r.nodeId === 'body')!.effectiveOpacity, 0.5);
    doc = selectNode(doc, 'sun');
    doc = selectNode(doc, 'body', true);
    assert.deepEqual(doc.selection, ['sun', 'body']);
    doc = addNode(doc, shapeNode('extra', 90, 90), 'front');
    assert.ok(findNode(doc, 'extra'));
    assert.throws(() => addNode(doc, shapeNode('extra'), 'front'), /Duplicate/);
    assert.throws(() => addNode(doc, shapeNode('x1'), 'sun'), /only be added/);
    doc = removeNode(doc, 'extra');
    assert.equal(findNode(doc, 'extra'), undefined);
  });
  it('render order is back-to-front paint order', () => {
    assert.deepEqual(renderOrder(doc2()).map(r => r.nodeId), ['bg', 'body', 'head', 'sun']);
  });
});

describe('arrange / duplicate / merge / group', () => {
  it('bring-to-front / forward / backward / send-to-back within parent', () => {
    let doc = createLayerDocument([createLayer('l', 'L',
      [shapeNode('a'), shapeNode('b'), shapeNode('c')])]);
    const order = (d: typeof doc) => findNode(d, 'l')!.children.map(n => n.id);
    doc = bringForward(doc, 'a'); assert.deepEqual(order(doc), ['b', 'a', 'c']);
    doc = bringToFront(doc, 'a'); assert.deepEqual(order(doc), ['b', 'c', 'a']);
    doc = sendBackward(doc, 'a'); assert.deepEqual(order(doc), ['b', 'a', 'c']);
    doc = sendToBack(doc, 'a'); assert.deepEqual(order(doc), ['a', 'b', 'c']);
    doc = arrangeNode(doc, 'c', 'send-to-back'); assert.deepEqual(order(doc), ['c', 'a', 'b']);
    // Arrange at the edge is a no-op, not an error.
    assert.deepEqual(order(bringToFront(doc, 'b')), ['c', 'a', 'b']);
  });
  it('duplicate layer deep-copies with fresh ids, offset and mask remap', () => {
    const clip = makeClippingGroup('clip', 'Clip', shapeNode('mask', 0, 0, 50, 50),
      [shapeNode('art', 0, 0, 100, 100)]);
    const doc = createLayerDocument([createLayer('l', 'L', [clip])]);
    const { doc: next, newId } = duplicateNode(doc, 'l', { offset: [10, 5] });
    assert.equal(newId, 'l-copy');
    assert.deepEqual(next.layers.map(l => l.id), ['l', 'l-copy']); // in front
    const copyClip = findNode(next, 'clip-copy')!;
    assert.equal(copyClip.maskId, 'mask-copy');
    assert.equal(boundsOf(findNode(next, 'art-copy')!.shape!.nodes).minX, 10);
    assert.equal(boundsOf(findNode(next, 'art')!.shape!.nodes).minX, 0);
    const again = duplicateNode(next, 'l');
    assert.equal(again.newId, 'l-copy-2'); // never collides
  });
  it('merge layers preserves paint order; flatten merges everything', () => {
    const merged = mergeLayers(doc2(), ['front', 'back'], { name: 'All' });
    assert.equal(merged.layers.length, 1);
    assert.deepEqual(renderOrder(merged).map(r => r.nodeId), ['bg', 'body', 'head', 'sun']);
    assert.equal(merged.layers[0].name, 'All');
    assert.throws(() => mergeLayers(doc2(), ['front']), /at least two/);
    assert.throws(() => mergeLayers(doc2(), ['front', 'grp']), /own contents/);
    assert.throws(() => mergeLayers(setNodeLocked(doc2(), 'back', true), ['back', 'front']), /Unlock/);
    assert.equal(flattenDocument(doc2()).layers.length, 1);
  });
  it('group / ungroup round-trips sibling objects', () => {
    let doc = createLayerDocument([createLayer('l', 'L',
      [shapeNode('a'), shapeNode('b'), shapeNode('c')])]);
    doc = groupNodes(doc, ['a', 'c'], 'g1', 'Pair');
    assert.deepEqual(findNode(doc, 'l')!.children.map(n => n.id), ['b', 'g1']);
    assert.deepEqual(findNode(doc, 'g1')!.children.map(n => n.id), ['a', 'c']);
    doc = ungroupNode(doc, 'g1');
    assert.deepEqual(findNode(doc, 'l')!.children.map(n => n.id), ['b', 'a', 'c']);
    assert.throws(() => groupNodes(doc2(), ['body', 'sun'], 'g2'), /same layer or group/);
  });
});

describe('isolation mode', () => {
  it('enter/exit scopes editing, panel dimming and breadcrumb', () => {
    let doc = enterIsolation(doc2(), 'grp');
    assert.deepEqual(isolationBreadcrumb(doc), [{ id: 'grp', name: 'Figure' }]);
    assert.equal(canEditNode(doc, 'body'), true);
    assert.equal(canEditNode(doc, 'sun'), false);
    assert.equal(panelRows(doc).find(r => r.id === 'sun')!.dimmed, true);
    assert.ok(!panelRows(doc, { showOutsideIsolation: false }).some(r => r.id === 'sun'));
    assert.ok(renderOrder(doc).find(r => r.nodeId === 'sun')!.dimmed);
    assert.ok(!renderOrder(doc, { isolation: 'only' }).some(r => r.nodeId === 'sun'));
    doc = enterIsolation(doc, 'front'); // nested isolation stacks
    assert.equal(doc.isolationStack.length, 2);
    doc = exitIsolation(doc);
    assert.deepEqual(doc.isolationStack, ['grp']);
    doc = exitAllIsolation(doc);
    assert.equal(canEditNode(doc, 'sun'), true);
    assert.throws(() => enterIsolation(doc, 'sun'), /can be isolated/);
  });
});

describe('clipping group', () => {
  const clipDoc = () => createLayerDocument([createLayer('l', 'L', [
    makeClippingGroup('clip', 'Clipped', shapeNode('mask', 25, 25, 50, 50),
      [shapeNode('art', 0, 0, 100, 100, '#cc3333')]),
  ])]);
  it('mask + contents: render is intersected, mask paints nothing', () => {
    const doc = clipDoc();
    const rendered = renderOrder(doc);
    assert.equal(rendered.length, 1);
    assert.equal(rendered[0].nodeId, 'art');
    const b = boundsOf(rendered[0].shape.nodes);
    assert.ok(b.minX >= 24 && b.maxX <= 76 && b.minY >= 24 && b.maxY <= 76);
    const group = findNode(doc, 'clip')!;
    assert.equal(clippingContents(group).length, 1);
    assert.equal(isPointVisibleInClip(group, [50, 50]), true);
    assert.equal(isPointVisibleInClip(group, [5, 5]), false);
    assert.equal(clippedShapes(group)[0].shape.fill, '#cc3333');
  });
  it('add/remove contents, replace + move mask, clip rule, release', () => {
    let doc = clipDoc();
    doc = addToClippingGroup(doc, 'clip', shapeNode('art2', 0, 0, 100, 20, '#33cc66'));
    assert.equal(clippingContents(findNode(doc, 'clip')!).length, 2);
    assert.equal(findNode(doc, 'clip')!.children.at(-1)!.id, 'mask'); // mask stays topmost
    doc = removeFromClippingGroup(doc, 'clip', 'art2');
    assert.throws(() => removeFromClippingGroup(doc, 'clip', 'mask'), /Release/);
    doc = moveClippingMask(doc, 'clip', 10, 0);
    assert.equal(isPointVisibleInClip(findNode(doc, 'clip')!, [80, 50]), true);
    doc = moveClippingContents(doc, 'clip', 0, 200);
    assert.equal(renderOrder(doc).length, 0); // contents moved out of the mask
    doc = replaceClippingMask(doc, 'clip', shapeNode('mask2', 0, 200, 100, 100));
    assert.equal(findNode(doc, 'clip')!.maskId, 'mask2');
    assert.ok(renderOrder(doc).length > 0);
    doc = setClipRule(doc, 'clip', 'evenodd');
    assert.equal(findNode(doc, 'clip')!.clipRule, 'evenodd');
    doc = releaseClippingGroup(doc, 'clip');
    assert.deepEqual(findNode(doc, 'l')!.children.map(n => n.id), ['art', 'mask2']);
    assert.throws(() => makeClippingGroup('c', 'C', shapeNode('m'), []), /artwork to clip/);
  });
});

describe('opacity mask', () => {
  it('luminance, clip and invert drive mask value at a point', () => {
    assert.equal(luminanceOfHex('#000000'), 0);
    assert.ok(Math.abs(luminanceOfHex('#808080') - 0.5) < 0.01);
    assert.equal(luminanceOfHex('#ffffff'), 1);
    const mask = makeOpacityMask('m', [rect(0, 0, 50, 50, '#808080')]);
    assert.ok(Math.abs(maskOpacityAt(mask, [25, 25]) - 0.5) < 0.01);
    assert.equal(maskOpacityAt(mask, [90, 90]), 0); // clip: outside transparent
    const noClip = { ...mask, clip: false };
    assert.equal(maskOpacityAt(noClip, [90, 90]), 1);
    const inverted = { ...mask, invert: true };
    assert.ok(Math.abs(maskOpacityAt(inverted, [25, 25]) - 0.5) < 0.01);
    assert.equal(maskOpacityAt({ ...mask, artwork: [rect(0, 0, 50, 50, '#ffffff')], invert: true }, [25, 25]), 0);
    assert.equal(maskOpacityAt({ ...mask, enabled: false }, [90, 90]), 1);
  });
  it('applying bakes clipped geometry + scaled opacity; no-clip keeps outside', () => {
    const shape = rect(0, 0, 100, 100, '#cc3333');
    const clipped = applyOpacityMask(shape, makeOpacityMask('m', [rect(25, 25, 50, 50, '#808080')]));
    assert.equal(clipped.length, 1);
    assert.ok(Math.abs((clipped[0].opacity ?? 1) - 0.5) < 0.01);
    assert.ok(boundsOf(clipped[0].nodes).maxX <= 76);
    const unclipped = applyOpacityMask(shape,
      makeOpacityMask('m', [rect(25, 25, 50, 50, '#808080')], { clip: false }));
    assert.ok(unclipped.some(s => (s.opacity ?? 1) === 1)); // outside stays opaque
    assert.ok(unclipped.some(s => Math.abs((s.opacity ?? 1) - 0.5) < 0.01));
    assert.deepEqual(applyOpacityMask(shape,
      makeOpacityMask('m', [rect(0, 0, 10, 10, '#ffffff')], { invert: true })), []);
  });
  it('mask editing session locks the object out and edits update render', () => {
    let doc = createLayerDocument([createLayer('l', 'L', [shapeNode('art', 0, 0, 100, 100), shapeNode('other', 150, 0)])]);
    doc = attachOpacityMask(doc, 'art', makeOpacityMask('m', [rect(0, 0, 100, 100, '#808080')]));
    assert.ok(Math.abs(renderOrder(doc).find(r => r.nodeId === 'art')!.effectiveOpacity - 0.5) < 0.01);
    doc = enterMaskEditing(doc, 'art');
    assert.equal(canEditNode(doc, 'other'), false);
    assert.equal(canEditNode(doc, 'art'), true);
    doc = editMaskArtwork(doc, 'art', [rect(0, 0, 100, 100, '#ffffff')]);
    assert.equal(renderOrder(doc).find(r => r.nodeId === 'art')!.effectiveOpacity, 1);
    doc = addMaskShape(doc, 'art', rect(0, 0, 50, 100, '#000000'));
    doc = moveMaskArtwork(doc, 'art', 200, 0);
    assert.equal(renderOrder(doc).filter(r => r.nodeId === 'art').length, 0); // mask moved off
    doc = exitMaskEditing(doc);
    assert.equal(canEditNode(doc, 'other'), true);
    doc = setOpacityMaskOptions(doc, 'art', { enabled: false });
    assert.equal(renderOrder(doc).find(r => r.nodeId === 'art')!.effectiveOpacity, 1);
    doc = releaseOpacityMask(doc, 'art');
    assert.equal(findNode(doc, 'art')!.opacityMask, undefined);
  });
  it('a mask on a group applies to everything inside it', () => {
    let doc = createLayerDocument([createLayer('l', 'L', [
      createGroup('g', 'G', [shapeNode('a', 0, 0, 40, 40), shapeNode('b', 50, 0, 40, 40)]),
    ])]);
    doc = attachOpacityMask(doc, 'g', makeOpacityMask('m', [rect(0, 0, 45, 100, '#ffffff')]));
    const rendered = renderOrder(doc);
    assert.deepEqual(rendered.map(r => r.nodeId), ['a']); // b clipped away by group mask
  });
});

describe('blend options', () => {
  const start = { nodes: rect(0, 0, 20, 20).nodes, fill: '#ff0000' };
  const end = { nodes: ellipseNodes(120, 10, 10, 10), fill: '#0000ff' };
  it('specified steps / distance / smooth colour step counts', () => {
    assert.equal(blendStepCount(makeBlend('b', 'B', start, end, { mode: 'specified-steps', steps: 7 })), 7);
    const dist = makeBlend('b', 'B', start, { ...end, nodes: rect(100, 0, 20, 20).nodes },
      { mode: 'specified-distance', distance: 30 });
    assert.equal(spineLength(dist.spine), 100);
    assert.equal(blendStepCount(dist), 3); // ceil(100/30)-1 intermediates
    const smooth = blendStepCount(makeBlend('b', 'B', start, end));
    assert.ok(smooth > 50); // red->blue is a long colour journey
    assert.equal(blendStepCount(makeBlend('b', 'B', start, { ...end, fill: '#ff0000' })), 1);
    assert.throws(() => makeBlend('b', 'B', start, end, { mode: 'specified-steps', steps: 0 }), /steps/);
    assert.throws(() => makeBlend('b', 'B', start, end, { mode: 'specified-distance', distance: 0 }), /distance/);
  });
  it('expand morphs shape + colour along the spine, endpoints included', () => {
    const blend = makeBlend('b', 'B', start, end, { mode: 'specified-steps', steps: 3 });
    const shapes = expandBlend(blend);
    assert.equal(shapes.length, 5);
    assert.equal(shapes[0].fill, '#ff0000');
    assert.equal(shapes[4].fill, '#0000ff');
    assert.equal(shapes[2].fill, '#800080'); // midpoint colour
    const mid = boundsOf(shapes[2].nodes);
    assert.ok(Math.abs((mid.minX + mid.maxX) / 2 - 65) < 2); // halfway along spine
    assert.equal(expandBlend(blend, { includeEndpoints: false }).length, 3);
    assert.equal(blendToLayer(blend).children.length, 5);
    assert.deepEqual(releaseBlend(blend).map(s => s.fill), ['#ff0000', '#0000ff']);
  });
  it('spine replacement, reverse, align-to-path and live option edits', () => {
    let blend = makeBlend('b', 'B', start, end, { mode: 'specified-steps', steps: 3 });
    blend = replaceSpine(blend, [[10, 10], [65, 90], [120, 10]]);
    const mid = boundsOf(expandBlend(blend)[2].nodes);
    assert.ok((mid.minY + mid.maxY) / 2 > 40); // travelled via the curved spine
    assert.throws(() => replaceSpine(blend, [[0, 0]]), /two points/);
    const reversed = reverseSpine(blend);
    assert.deepEqual(reversed.spine[0], [120, 10]);
    const first = boundsOf(expandBlend(reversed)[1].nodes);
    assert.ok((first.minX + first.maxX) / 2 > 65); // starts from the other end
    const page = expandBlend(setBlendOptions(blend, { orientation: 'align-to-page' }))[3];
    const path = expandBlend(setBlendOptions(blend, { orientation: 'align-to-path' }))[3];
    assert.notDeepEqual(boundsOf(page.nodes), boundsOf(path.nodes));
    assert.equal(blendStepCount(setBlendOptions(blend, { steps: 9 })), 9);
    assert.deepEqual(spinePointAt([[0, 0], [100, 0]], 0.25).point, [25, 0]);
  });
});

describe('repeat types', () => {
  const motif = rect(0, 0, 10, 10, '#228855');
  it('grid repeat with editable spacing, overlap via negative spacing', () => {
    const repeat = makeRepeat('r', 'Dots', motif,
      { type: 'grid', rows: 2, columns: 3, spacingX: 5, spacingY: 20 });
    const copies = expandRepeat(repeat);
    assert.equal(copies.length, 6);
    assert.ok(copies[0].isOriginal);
    assert.equal(boundsOf(copies[1].shape.nodes).minX, 15); // 10 wide + 5 gap
    assert.equal(boundsOf(copies[3].shape.nodes).minY, 30);
    const tighter = expandRepeat(setRepeatOptions(repeat,
      { type: 'grid', rows: 1, columns: 2, spacingX: -4, spacingY: 0 }));
    assert.equal(boundsOf(tighter[1].shape.nodes).minX, 6); // overlapping
    assert.equal(repeatToLayer(repeat).children.length, 6);
    assert.throws(() => makeRepeat('r', 'R', motif,
      { type: 'grid', rows: 1, columns: 1, spacingX: 0, spacingY: 0 }), /two cells/);
  });
  it('radial repeat on editable centre/radius/sweep, rotating copies', () => {
    const repeat = makeRepeat('r', 'Ring', motif, {
      type: 'radial', count: 4, centre: [100, 100], radius: 50, startAngleDeg: 0,
    });
    const copies = expandRepeat(repeat);
    assert.equal(copies.length, 4);
    const centres = copies.map(c => {
      const b = boundsOf(c.shape.nodes);
      return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
    });
    assert.deepEqual(centres.map(([x, y]) => [Math.round(x), Math.round(y)]),
      [[150, 100], [100, 150], [50, 100], [100, 50]]);
    const partial = expandRepeat(setRepeatOptions(repeat, {
      type: 'radial', count: 3, centre: [100, 100], radius: 50, startAngleDeg: 0, sweepDeg: 90,
    }));
    assert.deepEqual(partial.map(c => c.angleDeg), [0, 45, 90]);
    const rotated = expandRepeat(setRepeatOptions(repeat, {
      type: 'radial', count: 4, centre: [100, 100], radius: 50, startAngleDeg: 0, rotateCopies: true,
    }));
    assert.notDeepEqual(rotated[1].shape.nodes, copies[1].shape.nodes);
  });
  it('mirror repeat across editable axis with gap', () => {
    const copies = expandRepeat(makeRepeat('r', 'Mirror', motif, { type: 'mirror', gap: 10 }));
    assert.equal(copies.length, 2);
    assert.ok(copies[0].isOriginal);
    assert.equal(boundsOf(copies[1].shape.nodes).minX, 20); // 10 motif + 10 gap
    const horizontal = expandRepeat(makeRepeat('r', 'Mirror', motif,
      { type: 'mirror', axisAngleDeg: 0, axisPoint: [5, 20] }));
    assert.equal(boundsOf(horizontal[1].shape.nodes).minY, 30); // reflected below axis
    assert.throws(() => makeRepeat('r', 'R', motif, { type: 'mirror', gap: -1 }), /gap/);
  });
});

describe('pattern options', () => {
  const motif = [rect(2, 2, 16, 16, '#7744aa')];
  it('grid / brick / hex tile origins with spacing', () => {
    const area = { x: 0, y: 0, width: 60, height: 60 };
    const grid = makePattern('p', 'P', motif, { tileWidth: 20, tileHeight: 20, spacingX: 10 });
    assert.deepEqual(patternPitch(grid), { pitchX: 30, pitchY: 20 });
    const gridOrigins = patternTileOrigins(grid, area);
    assert.ok(gridOrigins.some(o => o.row === 0 && o.column === 1 && o.origin[0] === 30));
    assert.ok(gridOrigins.every(o => o.origin[0] % 30 === 0));
    const brick = setPatternOptions(grid, { tileType: 'brick' });
    const brickRow1 = patternTileOrigins(brick, area).filter(o => o.row === 1);
    assert.ok(brickRow1.length && brickRow1.every(o => Math.abs(o.origin[0] % 30) === 15));
    const hex = setPatternOptions(grid, { tileType: 'hex' });
    assert.equal(patternPitch(hex).pitchY, 15); // 0.75 interlock
    assert.ok(patternTileOrigins(hex, area).some(o => o.row === 1 && o.origin[1] === 15));
    assert.throws(() => setPatternOptions(grid, { spacingX: -20 }), /spacing/);
  });
  it('expand covers the area, overlap decides paint order, fill clips', () => {
    const pattern = makePattern('p', 'P', motif,
      { tileWidth: 20, tileHeight: 20, spacingX: -5, overlap: 'left-in-front' });
    const copies = expandPattern(pattern, { x: 0, y: 0, width: 45, height: 20 });
    assert.ok(copies.length >= 3);
    assert.ok(copies[0].column > copies[copies.length - 1].column); // left paints last
    const topFirst = expandPattern(setPatternOptions(pattern, { overlap: 'top-in-front' }),
      { x: 0, y: 0, width: 20, height: 45 });
    assert.ok(topFirst[0].row > topFirst[topFirst.length - 1].row);
    const filled = patternFill(setPatternOptions(pattern, { spacingX: 0, overlap: 'none' }),
      rect(0, 0, 50, 50).nodes);
    assert.ok(filled.length >= 4);
    for (const shape of filled) {
      const b = boundsOf(shape.nodes);
      assert.ok(b.minX >= -1 && b.maxX <= 51 && b.minY >= -1 && b.maxY <= 51);
    }
    assert.equal(patternTileLayer(pattern).children.length, 2); // tile bounds + motif
  });
});

describe('symbol instances', () => {
  const star = [rect(-10, -10, 20, 20, '#ddaa00'), rect(-4, -4, 8, 8, '#ffffff')];
  const library = () => {
    let lib = defineSymbol(createSymbolLibrary(), 'star', 'Star', star);
    lib = placeInstance(lib, 'i1', 'star', { x: 100, y: 100 });
    lib = placeInstance(lib, 'i2', 'star', { x: 200, y: 100, scaleX: 2, scaleY: 2, rotateDeg: 45 });
    return lib;
  };
  it('define once, place transformed instances', () => {
    const lib = library();
    assert.deepEqual(instanceBounds(lib, 'i1'), { minX: 90, minY: 90, maxX: 110, maxY: 110 });
    const big = instanceBounds(lib, 'i2');
    assert.ok(big.maxX - big.minX > 40); // scaled + rotated
    const moved = setInstanceTransform(lib, 'i1', { x: 50 });
    assert.equal(instanceBounds(moved, 'i1').minX, 40);
    assert.throws(() => placeInstance(lib, 'i3', 'nope', { x: 0, y: 0 }), /No symbol/);
    assert.throws(() => placeInstance(lib, 'i1', 'star', { x: 0, y: 0 }), /Duplicate/);
  });
  it('editing the master updates every instance at once', () => {
    const before = expandAllInstances(library());
    assert.equal(before[0].shapes[0].fill, '#ddaa00');
    const lib = editSymbolMaster(library(), 'star',
      current => current.map(s => ({ ...s, fill: '#0066ff' })));
    const after = expandAllInstances(lib);
    assert.ok(after.every(entry => entry.shapes.every(s => s.fill === '#0066ff')));
    // Instance transforms survive the master edit.
    assert.deepEqual(instanceBounds(lib, 'i1'), { minX: 90, minY: 90, maxX: 110, maxY: 110 });
  });
  it('break link, duplicate/remove symbol guards, instance as panel node', () => {
    const lib = library();
    const broken = breakLinkInstance(lib, 'i1');
    assert.equal(broken.kind, 'group');
    assert.equal(broken.children.length, 2);
    assert.throws(() => removeSymbol(lib, 'star'), /instances/);
    const dup = duplicateSymbol(lib, 'star', 'star2');
    assert.equal(expandInstance(placeInstance(dup, 'i9', 'star2', { x: 0, y: 0 }), 'i9').length, 2);
    assert.equal(removeSymbol(dup, 'star2').symbols.length, 1);
    const node = symbolInstanceNode(lib.instances[0]);
    const doc = createLayerDocument([createLayer('l', 'L', [node])]);
    assert.equal(panelRows(doc).find(r => r.id === 'i1')!.kind, 'symbol-instance');
    assert.equal(renderOrder(doc, { symbols: lib }).length, 2);
    assert.throws(() => renderOrder(doc), /symbol library/);
    // Master edit flows through the panel node too.
    const edited = editSymbolMaster(lib, 'star', [rect(-5, -5, 10, 10, '#000000')]);
    assert.equal(renderOrder(doc, { symbols: edited }).length, 1);
  });
});
