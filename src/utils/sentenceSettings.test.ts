import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D } from './sentenceDraw';
import {
  drawSetting, settingsForHero, SETTING_PALETTE_PRESETS,
  type SceneSetting, type SettingPalette,
} from './sentenceSettings';

const ALL: SceneSetting[] = [
  'home-interior', 'street', 'market', 'office', 'bank-hall', 'kitchen',
  'field', 'night-street', 'rooftop', 'riverbank', 'classroom',
  'hospital-room', 'workshop', 'garden', 'station', 'library',
  'tech-studio', 'science-lab', 'village-pond', 'paddy-terrace',
  'courtyard', 'dry-well', 'canal-bank',
];

const PAL: SettingPalette = { ...SETTING_PALETTE_PRESETS.warmEarthy };

test('every setting is layered, full-frame and structurally rich', () => {
  for (const landscape of [true, false]) {
    for (const setting of ALL) {
      const { back, mid, front, bg } = drawSetting(new D(landscape), setting, PAL, 7);
      assert.ok(back.length >= 2, `${setting} back layer`);
      assert.ok(mid.length >= 2, `${setting} mid layer`);
      assert.ok(front.length >= 2, `${setting} front layer`);
      assert.ok(back.length + mid.length + front.length >= 12, `${setting} total paths`);
      assert.ok(bg.length > 0, `${setting} bg`);
      // Full-frame: backdrop spans beyond the frame, a floor/ground band exists.
      const d = new D(landscape);
      const xs = back[0].nodes.map((n) => n.x), ys = back[0].nodes.map((n) => n.y);
      assert.ok(Math.min(...xs) <= d.OX + 5 && Math.max(...xs) >= d.OX + d.W - 5,
        `${setting} backdrop spans frame width`);
      assert.ok(Math.min(...ys) <= d.OY + 5, `${setting} backdrop reaches frame top`);
      const all = [...back, ...mid, ...front];
      assert.ok(all.some((p) => /floor|ground|road|lawn|platform|river|bank|rug/i.test(p.name)),
        `${setting} has a floor/ground band`);
      for (const p of all) {
        assert.ok(p.nodes.length >= 2, `${setting}: ${p.name} has nodes`);
        for (const n of p.nodes) {
          assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000,
            `${setting}: ${p.name} node in frame`);
        }
      }
    }
  }
});

test('no arch backdrop and no text anywhere', () => {
  for (const setting of ALL) {
    const { back, mid, front } = drawSetting(new D(true), setting, PAL, 3);
    for (const p of [...back, ...mid, ...front]) {
      assert.doesNotMatch(p.name, /arch/i, `${setting}: ${p.name}`);
      assert.doesNotMatch(p.name, /text|label|caption|word/i, `${setting}: ${p.name}`);
    }
  }
});

test('settings are genuinely distinct at thumbnail size', () => {
  const firstSigs = new Set<string>();
  const shapeSigs = new Set<string>();
  for (const setting of ALL) {
    const { back, mid, front } = drawSetting(new D(true), setting, PAL, 5);
    const first = back[0];
    firstSigs.add(JSON.stringify([first.name, first.fill, first.nodes]));
    // Geometry-only signature of the whole setting (names ignored).
    shapeSigs.add(JSON.stringify([...back, ...mid, ...front].map((p) => [p.fill, p.nodes.length,
      p.nodes.map((n) => [Math.round(n.x / 25), Math.round(n.y / 25)])])));
  }
  assert.equal(firstSigs.size, ALL.length, 'distinct first-path signatures');
  assert.equal(shapeSigs.size, ALL.length, 'distinct whole-setting geometry');
});

test('seed varies details without changing the setting identity', () => {
  for (const setting of ['market', 'garden', 'night-street', 'library'] as SceneSetting[]) {
    const a = drawSetting(new D(true), setting, PAL, 1);
    const b = drawSetting(new D(true), setting, PAL, 42);
    assert.notEqual(JSON.stringify(a), JSON.stringify(b), `${setting} seed variation`);
    assert.equal(a.back[0].name, b.back[0].name, `${setting} keeps identity`);
  }
});

test('palette drives mood: same setting, very different looks, no fixed house style', () => {
  const moods = Object.values(SETTING_PALETTE_PRESETS);
  assert.ok(moods.length >= 4);
  for (const setting of ['market', 'office', 'night-street', 'library'] as SceneSetting[]) {
    const renders = moods.map((pal) => drawSetting(new D(true), setting, pal, 9));
    const fillSets = new Set(renders.map((r) =>
      [...r.back, ...r.mid, ...r.front].map((p) => p.fill).sort().join(',')));
    assert.equal(fillSets.size, moods.length, `${setting} recolours fully per palette`);
    assert.equal(new Set(renders.map((r) => r.bg)).size, moods.length, `${setting} bg per palette`);
    // Structure is palette-independent: same path names in the same order.
    const names = renders.map((r) => [...r.back, ...r.mid, ...r.front].map((p) => p.name).join('|'));
    assert.ok(names.every((n) => n === names[0]), `${setting} structure stable across moods`);
  }
  // Named moods really are far apart (sepia vs cosmic vs stark).
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255);
  };
  assert.ok(lum(SETTING_PALETTE_PRESETS.darkCosmic.sky) < lum(SETTING_PALETTE_PRESETS.sepiaArchival.sky) / 2);
  assert.ok(lum(SETTING_PALETTE_PRESETS.stark.sky) > lum(SETTING_PALETTE_PRESETS.warmEarthy.sky));
});

test('settingsForHero gives plausible varied settings per hero family', () => {
  assert.deepEqual(settingsForHero('money-coins'),
    ['bank-hall', 'kitchen', 'home-interior', 'office', 'market', 'library', 'street']);
  assert.deepEqual(settingsForHero('smartphone'),
    ['tech-studio', 'street', 'home-interior', 'office']);
  // Subject places: science != village != tech, each village subject own.
  assert.equal(settingsForHero('microscope')[0], 'science-lab');
  assert.equal(settingsForHero('paddy-field')[0], 'paddy-terrace');
  assert.equal(settingsForHero('paper-boats')[0], 'village-pond');
  assert.equal(settingsForHero('mother-cooking')[0], 'courtyard');
  assert.equal(settingsForHero('village-well')[0], 'dry-well');
  assert.equal(settingsForHero('canal-field')[0], 'canal-bank');
  assert.equal(settingsForHero('village-pond')[0], 'village-pond');
  assert.deepEqual(settingsForHero('farm-crop'), ['field', 'garden', 'market']);
  assert.equal(settingsForHero('rocket')[0], 'night-street');
  assert.ok(settingsForHero('rocket').includes('rooftop'));
  assert.ok(settingsForHero('book-education').includes('library'));
  assert.ok(settingsForHero('hospital-heart').includes('hospital-room'));
  assert.ok(settingsForHero('train').includes('station'));
  assert.ok(settingsForHero('food-plate').includes('kitchen'));
  assert.ok(settingsForHero('worker-tools').includes('workshop'));

  for (const hero of [null, 'unknown-hero', 'abstract']) {
    const list = settingsForHero(hero);
    assert.ok(list.length >= 6, `default list varied for ${hero}`);
    assert.equal(new Set(list).size, list.length, 'no repeats in default list');
  }
  // Every returned setting is valid, and heroes collectively cover all settings.
  const covered = new Set<SceneSetting>();
  for (const hero of ['money-coins', 'smartphone', 'farm-crop', 'rocket', 'book-education',
    'hospital-heart', 'train', 'worker-tools', 'ship-boat', 'school', 'microscope',
    'paddy-field', 'paper-boats', 'mother-cooking', 'village-well', 'canal-field',
    'village-pond', null]) {
    for (const s of settingsForHero(hero)) {
      assert.ok(ALL.includes(s), `${s} is a valid setting`);
      covered.add(s);
    }
  }
  assert.equal(covered.size, ALL.length, 'all settings reachable via heroes');
  // Returned lists are copies, not shared mutable state.
  settingsForHero('money-coins').pop();
  assert.equal(settingsForHero('money-coins').length, 7);
});
