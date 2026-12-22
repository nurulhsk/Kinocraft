import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanImportedAssetName,
  computeStageSizeForImage,
  createImportedLibraryAsset,
  filterMergedAssetCatalog,
  resolveImportImageMime,
  optimizedImageMime,
} from './customAssetStore';
import { getBuiltInAssetCatalog } from '../data/assetCatalog';

test('cleanImportedAssetName normalizes filenames cleanly', () => {
  assert.equal(cleanImportedAssetName('hero_banner-final.png'), 'hero banner final');
  assert.equal(cleanImportedAssetName('my-logo.svg'), 'my logo');
  assert.equal(cleanImportedAssetName('   .png'), 'Imported Asset');
});

test('computeStageSizeForImage preserves landscape, portrait, and square aspect proportions within stage bounds', () => {
  const landscape = computeStageSizeForImage(1920, 1080);
  assert.equal(landscape.width, 46);
  assert.ok(landscape.height >= 20 && landscape.height <= 54);

  const portrait = computeStageSizeForImage(1080, 1920);
  assert.equal(portrait.height, 56);
  assert.ok(portrait.width >= 18 && portrait.width <= 42);

  const square = computeStageSizeForImage(1024, 1024);
  assert.equal(square.width, 32);
  assert.ok(square.height >= 24 && square.height <= 54);
});

test('createImportedLibraryAsset produces valid custom image LibraryAsset ready for StageCanvas', () => {
  const asset = createImportedLibraryAsset({
    id: 'custom-1',
    name: 'product_hero_shot.png',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    naturalWidth: 1200,
    naturalHeight: 800,
    mimeType: 'image/png',
    fileSize: 42000,
  });

  assert.equal(asset.id, 'custom-1');
  assert.equal(asset.name, 'product hero shot');
  assert.equal(asset.isCustom, true);
  assert.equal(asset.previewKind, 'image');
  assert.equal(asset.thumbnailUrl, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(asset.elementTemplate.type, 'image');
  assert.equal(asset.elementTemplate.imageUrl, 'data:image/png;base64,iVBORw0KGgo=');
  assert.ok(asset.tags.includes('imported'));
});

test('filterMergedAssetCatalog prioritizes imported assets in All and isolates them in Imported category', () => {
  const builtIn = getBuiltInAssetCatalog();
  const custom1 = createImportedLibraryAsset({
    id: 'custom-solar',
    name: 'Solar Roof Photo.png',
    dataUrl: 'data:image/png;base64,AAA',
    naturalWidth: 800,
    naturalHeight: 600,
    mimeType: 'image/png',
  });
  const custom2 = createImportedLibraryAsset({
    id: 'custom-logo',
    name: 'Acme Brand Logo.svg',
    dataUrl: 'data:image/svg+xml;base64,BBB',
    naturalWidth: 400,
    naturalHeight: 400,
    mimeType: 'image/svg+xml',
  });

  const allRes = filterMergedAssetCatalog(builtIn, [custom1, custom2], {
    category: 'All',
    page: 1,
    pageSize: 16,
  });
  assert.equal(allRes.totalMatches, builtIn.length + 2);
  assert.equal(allRes.items[0].id, 'custom-solar');
  assert.equal(allRes.items[1].id, 'custom-logo');

  const importedOnly = filterMergedAssetCatalog(builtIn, [custom1, custom2], {
    category: 'Imported',
    page: 1,
    pageSize: 16,
  });
  assert.equal(importedOnly.totalMatches, 2);
  assert.ok(importedOnly.items.every((a) => a.isCustom === true));

  const queryImported = filterMergedAssetCatalog(builtIn, [custom1, custom2], {
    category: 'Imported',
    query: 'acme logo',
    page: 1,
    pageSize: 16,
  });
  assert.equal(queryImported.totalMatches, 1);
  assert.equal(queryImported.items[0].id, 'custom-logo');
});

test('mobile files with missing MIME use recognized extensions only',()=>{assert.equal(resolveImportImageMime('photo.PNG',''),'image/png');assert.equal(resolveImportImageMime('icon.webp','application/octet-stream'),'image/webp');assert.equal(resolveImportImageMime('photo.png','text/plain'),'text/plain');assert.equal(resolveImportImageMime('unknown.bin',''),'');});
test('resizing preserves transparent raster formats',()=>{assert.equal(optimizedImageMime('image/webp'),'image/png');assert.equal(optimizedImageMime('image/png'),'image/png');assert.equal(optimizedImageMime('image/jpeg'),'image/jpeg');});
