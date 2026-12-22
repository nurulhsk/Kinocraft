import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  auditAsset, decideImport, findDuplicates, libraryHealthReport,
  nameSimilarity, normalizedAssetName, suggestTags, type GateAsset,
} from './assetQualityGate';

const good: GateAsset = {
  id: 'a1', name: 'river-village.png', width: 3840, height: 2160,
  fileSizeBytes: 2 * 1024 ** 2, tags: ['river', 'village'], sharpness: 0.9,
};
const codes = (a: GateAsset, o?: Parameters<typeof auditAsset>[1]) =>
  auditAsset(a, o).issues.map((i) => i.code);

test('audit: a frame-filling sharp asset scores clean', () => {
  const audit = auditAsset(good);
  assert.equal(audit.score, 100);
  assert.equal(audit.grade, 'A');
  assert.equal(audit.formatSupported, true);
  assert.equal(audit.metrics.coverScale, 0.5);
  assert.equal(audit.metrics.cropLoss, 0);
  assert.equal(audit.metrics.sizeClass, 'ok');
  assert.equal(audit.metrics.sharpnessClass, 'sharp');
});

test('audit: low resolution warns, extreme upscale rejects', () => {
  const soft = auditAsset({ ...good, width: 1280, height: 720 });
  assert.ok(codes({ ...good, width: 1280, height: 720 }).includes('low-resolution'));
  assert.equal(soft.metrics.coverScale, 1.5);
  const tiny = auditAsset({ ...good, width: 320, height: 180 });
  assert.ok(tiny.issues.some((i) => i.code === 'resolution-too-low' && i.severity === 'reject'));
  // A smaller target frame rescues the same asset.
  assert.ok(!codes({ ...good, width: 1280, height: 720 }, { frameWidth: 1280, frameHeight: 720 })
    .includes('low-resolution'));
});

test('audit: aspect mismatch reports cover-crop loss', () => {
  const portrait = auditAsset({ ...good, width: 1080, height: 1920 }); // 9:16 into 16:9
  assert.ok(portrait.metrics.cropLoss !== null && portrait.metrics.cropLoss > 0.65);
  assert.ok(portrait.issues.some((i) => i.code === 'aspect-mismatch' && i.severity === 'reject'));
  const square = auditAsset({ ...good, width: 2000, height: 2000 });
  assert.equal(square.metrics.cropLoss, 0.438);
  assert.ok(square.issues.some((i) => i.code === 'aspect-mismatch' && i.severity === 'warn'));
});

test('audit: format support — supported, partial, unsupported, unknown', () => {
  assert.equal(auditAsset(good).formatSupported, true);
  assert.ok(codes({ ...good, name: 'clip.mov', kind: 'video' }).includes('partial-format-support'));
  const heic = auditAsset({ ...good, name: 'photo.heic' });
  assert.equal(heic.formatSupported, false);
  assert.ok(heic.issues.some((i) => i.code === 'unsupported-format' && i.severity === 'reject'));
  assert.ok(codes({ ...good, name: 'mystery.xyz' }).includes('unknown-format'));
  assert.ok(codes({ ...good, name: 'noextension' }).includes('unknown-format'));
  // Caller can whitelist an extra format.
  assert.equal(auditAsset({ ...good, name: 'photo.heic' }, { supportedFormats: ['heic'] }).formatSupported, true);
});

test('audit: low-end size budget, empty file, unknown size', () => {
  assert.ok(codes({ ...good, fileSizeBytes: 12 * 1024 ** 2 }).includes('large-file'));
  const huge = auditAsset({ ...good, fileSizeBytes: 40 * 1024 ** 2 });
  assert.equal(huge.metrics.sizeClass, 'oversized');
  assert.ok(huge.issues.some((i) => i.code === 'oversized' && i.severity === 'reject'));
  assert.ok(codes({ ...good, fileSizeBytes: 0 }).includes('empty-file'));
  assert.ok(codes({ ...good, fileSizeBytes: undefined }).includes('unknown-size'));
  // Audio budget matches the Vault's 50 MB limit.
  const audio: GateAsset = { id: 'au', name: 'song.mp3', tags: ['music'] };
  assert.ok(codes({ ...audio, fileSizeBytes: 60 * 1024 ** 2 }).includes('oversized'));
  assert.ok(!codes({ ...audio, fileSizeBytes: 10 * 1024 ** 2 }).includes('large-file'));
});

test('audit: sharpness/blur proxy only judged when supplied, never rejects', () => {
  assert.equal(auditAsset({ ...good, sharpness: undefined }).metrics.sharpnessClass, 'unknown');
  const blurry = auditAsset({ ...good, sharpness: 0.1 });
  assert.equal(blurry.metrics.sharpnessClass, 'blurry');
  assert.ok(blurry.issues.every((i) => i.severity !== 'reject'));
  assert.equal(auditAsset({ ...good, sharpness: undefined, blur: 0.8 }).metrics.sharpnessClass, 'soft');
  assert.ok(codes({ ...good, width: undefined, height: undefined }).includes('missing-dimensions'));
  assert.ok(codes({ ...good, width: 0 }).includes('invalid-dimensions'));
});

test('duplicates: exact hash, normalised name, perceptual hash, tags', () => {
  const library: GateAsset[] = [
    { id: '1', name: 'River Village.png', contentHash: 'ABC123', tags: ['river'] },
    { id: '2', name: 'other-name.jpg', contentHash: 'abc123', tags: [] },
    { id: '3', name: 'river-village (1).png', tags: ['river'] },
    { id: '4', name: 'mountain-road.png', perceptualHash: 'ffffffffffffffff', tags: ['mountain'] },
    { id: '5', name: 'hill-path.png', perceptualHash: 'fffffffffffffffe', tags: ['hill'] },
    { id: '6', name: 'city-market-night.png', tags: ['city', 'market', 'night'] },
    { id: '7', name: 'city-market-night-2.png', tags: ['city', 'market', 'night'] },
    { id: '8', name: 'totally-different.png', tags: ['sea'] },
  ];
  const { pairs, groups } = findDuplicates(library);
  const pair = (x: string, y: string) => pairs.find((p) => p.aId === x && p.bId === y);
  assert.equal(pair('1', '2')?.kind, 'exact');
  assert.equal(pair('1', '2')?.similarity, 1);
  assert.equal(pair('1', '3')?.kind, 'near');
  assert.ok(pair('4', '5')?.reasons.some((r) => r.includes('perceptual')));
  assert.ok(pair('6', '7'), 'similar name + overlapping tags is near');
  assert.ok(!pairs.some((p) => p.aId === '8' || p.bId === '8'));
  assert.ok(groups.some((g) => g.join(',') === '1,2,3'));
  // Deterministic: same input, same output.
  assert.deepEqual(findDuplicates(library), findDuplicates(library));
});

test('duplicates: name normalisation and similarity', () => {
  assert.equal(normalizedAssetName('River_Village-final (2).PNG'), 'river village');
  assert.equal(nameSimilarity('river-village.png', 'River Village copy.jpg'), 1);
  assert.ok(nameSimilarity('river-village.png', 'river-villages.png') > 0.9);
  assert.ok(nameSimilarity('river.png', 'mountain.png') < 0.5);
  assert.equal(nameSimilarity('', 'x.png'), 0);
});

test('tags: English, romanised, Bengali and Hindi keywords', () => {
  const tagsOf = (name: string, caption?: string) =>
    suggestTags({ name, caption }).map((s) => s.tag);
  assert.ok(tagsOf('village-river-sunset.png').includes('village'));
  assert.ok(tagsOf('gramer-nodi.png').includes('river')); // romanised Bengali, inflected
  assert.ok(tagsOf('photo.png', 'গ্রামের নদীতে নৌকা').includes('boat')); // Bengali caption
  assert.ok(tagsOf('photo.png', 'ग्रामीण बाज़ार में बारिश').includes('market')); // Hindi caption
  assert.ok(tagsOf('gaon-ki-barish.mp4').includes('rain')); // romanised Hindi
  const captionFirst = suggestTags({ name: 'x.png', caption: 'a goat near the river' });
  assert.equal(captionFirst[0].source, 'caption');
  assert.ok(captionFirst[0].confidence > 0.8);
  // Existing tags are not re-suggested; generic filename tokens rank lower.
  const fresh = suggestTags({ name: 'harvest-festival.png', tags: ['festival'] });
  assert.ok(!fresh.some((s) => s.tag === 'festival'));
  assert.equal(fresh.find((s) => s.tag === 'harvest')?.confidence, 0.45);
  assert.ok(suggestTags({ name: 'a-b-c-d-e-f-g-h-i-j.png' }, { maxTags: 3 }).length <= 3);
});

test('health: counts, score, flagged assets and recommendations', () => {
  const library: GateAsset[] = [
    good,
    { id: 'dup', name: 'copy.png', contentHash: 'h1', tags: ['x'], width: 1920, height: 1080, fileSizeBytes: 1024 },
    { id: 'dup2', name: 'copy2.png', contentHash: 'h1', tags: ['x'], width: 1920, height: 1080, fileSizeBytes: 1024 },
    { id: 'big', name: 'huge.png', width: 4000, height: 2250, fileSizeBytes: 60 * 1024 ** 2, tags: [] },
    { id: 'small', name: 'tiny.heic', width: 640, height: 360, fileSizeBytes: 1024, tags: [], sharpness: 0.05 },
  ];
  const health = libraryHealthReport(library);
  assert.equal(health.total, 5);
  assert.equal(health.counts.exactDuplicateAssets, 2);
  assert.equal(health.counts.oversized, 1);
  assert.equal(health.counts.missingTags, 2);
  assert.equal(health.counts.unsupportedFormat, 1);
  assert.equal(health.counts.lowResolution, 1);
  assert.equal(health.counts.blurry, 1);
  assert.ok(health.score < 80 && health.score >= 0);
  assert.ok(health.flagged.some((f) => f.id === 'big' && f.codes.includes('oversized')));
  assert.ok(health.recommendations.some((r) => r.includes('exact duplicates')));
  assert.equal(health.issuesByCode['missing-tags'], 2);

  const clean = libraryHealthReport([good]);
  assert.equal(clean.score, 100);
  assert.equal(clean.grade, 'A');
  assert.equal(libraryHealthReport([]).score, 100);
});

test('import decision: accept, warn and reject with reasons', () => {
  assert.equal(decideImport(good, []).decision, 'accept');

  const untagged = decideImport({ ...good, id: 'n1', tags: [] }, []);
  assert.equal(untagged.decision, 'warn');
  assert.ok(untagged.suggestedTags.some((s) => s.tag === 'river'));
  assert.ok(untagged.reasons.some((r) => r.includes('suggested')));

  const exact = decideImport(
    { ...good, id: 'n2', contentHash: 'deadbeef' },
    [{ ...good, id: 'old', contentHash: 'DEADBEEF' }],
  );
  assert.equal(exact.decision, 'reject');
  assert.ok(exact.reasons.some((r) => r.includes('Exact duplicate')));

  const near = decideImport({ ...good, id: 'n3', name: 'river-village (1).png' }, [good]);
  assert.equal(near.decision, 'warn');
  assert.ok(near.reasons.some((r) => r.includes('near-duplicate')));

  const bad = decideImport({ ...good, id: 'n4', name: 'photo.heic' }, []);
  assert.equal(bad.decision, 'reject');
  assert.ok(bad.reasons.length >= 1);
});
