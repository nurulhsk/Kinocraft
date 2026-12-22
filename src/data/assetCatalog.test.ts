import test from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHICS } from '../utils/animatedGraphics';
import {
  ALL_LUCIDE_ICON_NAMES,
  ASSET_CATEGORIES,
  getBuiltInAssetCatalog,
  getCatalogCategoryCounts,
  searchAssetCatalog,
} from './assetCatalog';

test('built-in explainer asset catalog contains at least 5,000 genuinely unique assets with zero duplicate names or IDs', () => {
  const catalog = getBuiltInAssetCatalog();
  assert.ok(catalog.length >= 5000, `Expected >= 5000 assets, received ${catalog.length}`);

  const uniqueIds = new Set(catalog.map((a) => a.id));
  assert.equal(uniqueIds.size, catalog.length, 'Every built-in asset must have a unique ID');

  const uniqueNames = new Set(catalog.map((a) => a.name));
  assert.equal(uniqueNames.size, catalog.length, 'Every built-in asset must have a unique name');
});

test('Icons category ships all 1,600+ distinct real Lucide vector SVG icons with zero icon repeats', () => {
  const catalog = getBuiltInAssetCatalog();
  const iconAssets = catalog.filter((a) => a.category === 'Icons');
  assert.equal(iconAssets.length, ALL_LUCIDE_ICON_NAMES.length);
  assert.ok(iconAssets.length >= 1600, `Expected >= 1600 real icons, got ${iconAssets.length}`);

  const uniqueIconKeys = new Set(iconAssets.map((a) => a.elementTemplate.lucideIconName));
  assert.equal(uniqueIconKeys.size, iconAssets.length, 'Every icon asset must map to a distinct Lucide SVG');
});

test('Visuals category ships 400+ distinct procedural seeds and studio illustrations', () => {
  const catalog = getBuiltInAssetCatalog();
  const visuals = catalog.filter((a) => a.category === 'Visuals');
  assert.ok(visuals.length >= 400);

  const procedural = visuals.filter((a) => a.elementTemplate.type === 'pattern-visual');
  const uniqueSeeds = new Set(
    procedural.map((a) => `${a.elementTemplate.patternKind}:${a.elementTemplate.visualSeed}`)
  );
  assert.equal(uniqueSeeds.size, procedural.length, 'Every procedural visual must have a unique engine+seed');
});

test('all 8 built-in asset categories are richly populated and sum to total', () => {
  const catalog = getBuiltInAssetCatalog();
  const counts = getCatalogCategoryCounts(catalog);
  let sum = 0;
  for (const cat of ASSET_CATEGORIES) {
    assert.ok(counts[cat] >= 300, `Category ${cat} should have >= 300 unique assets, got ${counts[cat]}`);
    sum += counts[cat];
  }
  assert.equal(sum, catalog.length);
});

test('searchAssetCatalog filters accurately by category, industry, query, and favorites with pagination', () => {
  const catalog = getBuiltInAssetCatalog();

  const funnelResults = searchAssetCatalog(catalog, {
    category: 'Data Blocks',
    query: 'funnel',
    page: 1,
    pageSize: 20,
  });
  assert.equal(funnelResults.totalMatches, 100);
  assert.equal(funnelResults.items.length, 20);
  assert.ok(funnelResults.items.every((a) => a.elementTemplate.type === 'funnel-chart'));

  const iconSearch = searchAssetCatalog(catalog, {
    category: 'Icons',
    query: 'rocket',
  });
  assert.ok(iconSearch.totalMatches >= 1);

  const favIds = new Set([catalog[0].id, catalog[50].id, catalog[500].id]);
  const favResults = searchAssetCatalog(catalog, {
    favoritesOnly: true,
    favoriteIds: favIds,
  });
  assert.equal(favResults.totalMatches, 3);
});

test('every asset template has valid normalized stage bounds', () => {
  const catalog = getBuiltInAssetCatalog();
  for (const asset of catalog) {
    const tpl = asset.elementTemplate;
    assert.ok(tpl.width >= 8 && tpl.width <= 96, `Invalid width on ${asset.id}: ${tpl.width}`);
    assert.ok(tpl.height >= 6 && tpl.height <= 92, `Invalid height on ${asset.id}: ${tpl.height}`);
    assert.ok(tpl.opacity > 0 && tpl.opacity <= 1, `Invalid opacity on ${asset.id}`);
  }
});

test('curated library keeps original illustrations and removes redundant structural variants', async () => {
  const { getCuratedAssetCatalog } = await import('./assetCatalog');
  const full = getBuiltInAssetCatalog();
  const curated = getCuratedAssetCatalog(full);
  assert.ok(curated.length < full.length);
  const registeredKinds = GRAPHICS.map(([kind]) => kind);
  const curatedGraphics = curated.filter(a => a.elementTemplate.type === 'animated-graphic');
  assert.equal(new Set(registeredKinds).size, registeredKinds.length, 'Graphic registry must not contain duplicate kinds');
  assert.deepEqual(
    curatedGraphics.map(a => a.elementTemplate.graphicKind).sort(),
    [...registeredKinds].sort(),
    'Curated library must retain exactly one of every registered animated graphic'
  );
  assert.ok(curatedGraphics.length >= 26, 'Original illustration library must not shrink');
  assert.equal(curated.filter(a => a.category === 'Data Blocks' && a.elementTemplate.type === 'funnel-chart').length, 1);
  const patterns = curated.filter(a => a.elementTemplate.type === 'pattern-visual');
  assert.equal(new Set(patterns.map(a => a.elementTemplate.patternKind)).size, patterns.length);
  assert.ok(curated.every(a => full.some(b => b.id === a.id)));
});
