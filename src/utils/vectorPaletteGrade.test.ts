import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isHex, luminance } from './vectorColourStudio';
import { scenePalettes } from './vectorShapeLanguage';
import {
  ACCENT_AREA_RULES, GRADE_VARIANTS, SCENE_GRADE_PANELS,
  accentPlacementGuidance, auditGradedPalette, auditValueStructure,
  chromaOf, colourTemperature, deriveSubjectPalette, extendBasePalette,
  extendScenePalette, extendedScenePalettes, gradedPalette, hueDistance,
  paletteSwatches, toScenePalette, validateAccentPlacement, valueOf,
  warmCoolBalance,
} from './vectorPaletteGrade';

const rising = (hexes: string[]) =>
  hexes.every((h, i) => i === 0 || luminance(h) > luminance(hexes[i - 1]));
const falling = (hexes: string[]) =>
  hexes.every((h, i) => i === 0 || luminance(h) < luminance(hexes[i - 1]));

describe('extended graded palettes', () => {
  it('covers day/sunset/night/monsoon plus festive/minimal, all hex-valid', () => {
    assert.deepEqual(
      [...GRADE_VARIANTS].sort(),
      ['day', 'festive', 'minimal', 'monsoon', 'night', 'sunset']);
    for (const v of GRADE_VARIANTS) {
      const p = extendedScenePalettes[v];
      assert.equal(p.variant, v);
      assert.equal(p.sky.length, 4, `${v} sky has 4 steps`);
      assert.equal(p.land.length, 7, `${v} land has 7 steps`);
      for (const hex of paletteSwatches(p))
        assert.ok(isHex(hex), `${v} swatch ${hex} is valid hex`);
    }
  });

  it('value ordering runs sky -> horizon -> ridge -> foreground', () => {
    for (const v of GRADE_VARIANTS) {
      const p = gradedPalette(v);
      assert.ok(rising([...p.sky]), `${v} sky value rises to horizon`);
      assert.ok(falling([...p.land]), `${v} land value falls to foreground`);
      assert.ok(luminance(p.land[0]) < luminance(p.sky[3]),
        `${v} far ridge steps down from the horizon`);
      assert.ok(falling([p.cloudLit, p.cloudMid, p.cloudFar, p.cloudShadow]),
        `${v} clouds order lit -> shadow`);
      // The whole atmospheric chain: horizon is lighter than every land step.
      assert.ok(p.land.every(h => luminance(h) < luminance(p.sky[3])));
    }
  });

  it('far ridge is hazier than near ground (atmospheric chroma)', () => {
    for (const v of GRADE_VARIANTS) {
      const p = gradedPalette(v);
      assert.ok(chromaOf(p.land[0]) < chromaOf(p.land[4]),
        `${v} ridge chroma ${chromaOf(p.land[0])} < ground ${chromaOf(p.land[4])}`);
    }
  });

  it('stays inside the existing scenePalettes grade family', () => {
    // Anchors are the same hue family as the base palette they extend.
    for (const v of GRADE_VARIANTS) {
      const base = scenePalettes[v];
      const p = gradedPalette(v);
      assert.ok(hueDistance(p.sky[3], base.skyGlow) < 45, `${v} horizon family`);
      assert.ok(hueDistance(p.land[4], base.ground) < 45, `${v} ground family`);
      assert.ok(hueDistance(p.celestial, base.celestial) < 45, `${v} celestial family`);
    }
  });

  it('adapts back to the original ScenePalette shape', () => {
    const p = gradedPalette('sunset');
    const adapted = toScenePalette(p);
    assert.equal(adapted.skyTop, p.sky[0]);
    assert.equal(adapted.skyGlow, p.sky[3]);
    assert.equal(adapted.hillFar, p.land[2]);
    assert.equal(adapted.groundDeep, p.land[5]);
    assert.deepEqual(Object.keys(adapted).sort(), Object.keys(scenePalettes.day).sort());
  });

  it('gradedPalette falls back to day for unknown variants', () => {
    assert.equal(gradedPalette('dawn').variant, 'day');
    assert.equal(gradedPalette('night').variant, 'night');
  });
});

describe('deriving an extended palette from a base palette', () => {
  it('extends every inbuilt palette with a clean value stair', () => {
    for (const v of GRADE_VARIANTS) {
      const p = extendBasePalette(v);
      assert.ok(rising([...p.sky]), `${v} derived sky rises`);
      assert.ok(falling([...p.land]), `${v} derived land falls`);
      assert.ok(luminance(p.land[0]) < luminance(p.sky[3]));
      assert.ok(paletteSwatches(p).every(isHex));
      assert.ok(auditValueStructure(p).pass, `${v} derived palette passes audit`);
    }
  });

  it('repairs a base palette whose near hill is lighter than its far hill', () => {
    // Raw sunset: hillNear olive is lighter than hillFar mauve.
    assert.ok(luminance(scenePalettes.sunset.hillNear)
      > luminance(scenePalettes.sunset.hillFar));
    const p = extendScenePalette(scenePalettes.sunset, 'sunset');
    assert.ok(falling([...p.land]));
  });
});

describe('warm/cool balance per variant', () => {
  it('sunset and minimal measure warm; night, monsoon and day measure cool', () => {
    assert.equal(warmCoolBalance(gradedPalette('sunset')).label, 'warm');
    assert.equal(warmCoolBalance(gradedPalette('minimal')).label, 'warm');
    assert.equal(warmCoolBalance(gradedPalette('night')).label, 'cool');
    assert.equal(warmCoolBalance(gradedPalette('monsoon')).label, 'cool');
    assert.equal(warmCoolBalance(gradedPalette('day')).label, 'cool');
  });

  it('balances order sunset > day > night and sit in their expected range', () => {
    const b = (v: string) => warmCoolBalance(gradedPalette(v));
    assert.ok(b('sunset').balance > b('day').balance);
    assert.ok(b('day').balance > b('night').balance);
    assert.ok(b('monsoon').balance < 0 && b('sunset').balance > 0);
    for (const v of GRADE_VARIANTS)
      assert.ok(b(v).withinExpected, `${v} balance ${b(v).balance} in range`);
  });

  it('every variant keeps a warm/cool split (light vs shadow)', () => {
    for (const v of GRADE_VARIANTS) {
      const p = gradedPalette(v);
      assert.ok(colourTemperature(p.light.lightColour)
        > colourTemperature(p.light.shadowColour),
        `${v} light is warmer than its shadow colour`);
      const wc = warmCoolBalance(p);
      assert.ok(wc.warmest > wc.coolest, `${v} has a temperature spread`);
    }
  });
});

describe('subject palette derivation inside the grade', () => {
  const bases = ['#c0392b', '#f2c14e', '#3d7a4a', '#7a4a8c', '#e8e0d0', '#2e4a6b'];

  it('separates the subject from its background by value in every variant', () => {
    for (const v of GRADE_VARIANTS)
      for (const base of bases) {
        const s = deriveSubjectPalette(v, base);
        assert.ok(s.valueSeparation >= s.separationTarget - 1e-6,
          `${v} ${base} -> ${s.base} gap ${s.valueSeparation}`);
        assert.ok(Math.abs(valueOf(s.base) - valueOf(s.backgroundRef))
          >= s.separationTarget - 1e-6);
      }
  });

  it('builds one ordered value family around the glazed base', () => {
    for (const v of GRADE_VARIANTS)
      for (const base of bases) {
        const s = deriveSubjectPalette(v, base);
        assert.ok(falling([s.highlight, s.tint, s.base, s.shade, s.deepShade, s.outline]),
          `${v} ${base} family ordering`);
        assert.ok(luminance(s.accentTint) > luminance(s.accent));
        assert.ok(luminance(s.accentShade) < luminance(s.accent));
        for (const hex of [s.base, s.shade, s.deepShade, s.tint, s.highlight,
          s.outline, s.accent, s.accentShade, s.accentTint])
          assert.ok(isHex(hex));
      }
  });

  it('glazes the same base colour differently per scene light', () => {
    const day = deriveSubjectPalette('day', '#8c7a5a');
    const sunset = deriveSubjectPalette('sunset', '#8c7a5a');
    const night = deriveSubjectPalette('night', '#8c7a5a');
    const monsoon = deriveSubjectPalette('monsoon', '#8c7a5a');
    // Sunset warms it, night cools it, monsoon mutes its chroma.
    assert.ok(colourTemperature(sunset.base) > colourTemperature(day.base));
    assert.ok(colourTemperature(night.base) < colourTemperature(day.base));
    assert.ok(chromaOf(monsoon.base) < chromaOf(day.base));
    assert.notEqual(sunset.base, night.base);
  });

  it('shade falls toward the scene shadow colour, not black', () => {
    const p = gradedPalette('sunset');
    const s = deriveSubjectPalette(p, '#3d7a4a');
    assert.ok(hueDistance(s.shade, p.light.shadowColour)
      < hueDistance(s.base, p.light.shadowColour),
      'shade hue moves toward the violet sunset shadow');
    assert.ok(hueDistance(s.tint, p.light.lightColour)
      < hueDistance(s.base, p.light.lightColour),
      'tint hue moves toward the apricot light');
  });

  it('hero subjects separate more strongly than props', () => {
    const hero = deriveSubjectPalette('day', '#6d9a5e', { role: 'hero' });
    const prop = deriveSubjectPalette('day', '#6d9a5e', { role: 'prop' });
    assert.ok(hero.separationTarget > prop.separationTarget);
    assert.ok(hero.valueSeparation >= prop.valueSeparation);
  });
});

describe('accent harmony and placement rules', () => {
  it('accent sits at the harmony hue distance from the base', () => {
    const cases = [
      ['complementary', 180], ['split-complementary', 150],
      ['triadic', 120], ['analogous', 40],
    ] as const;
    for (const [harmony, expected] of cases) {
      const s = deriveSubjectPalette('day', '#c0392b', { harmony });
      assert.ok(Math.abs(s.accentHueDistance - expected) <= 6,
        `${harmony}: ${s.accentHueDistance}deg vs ${expected}deg`);
      assert.ok(Math.abs(hueDistance(s.base, s.accent) - expected) <= 6);
    }
  });

  it('accent keeps high chroma through every grade', () => {
    for (const v of GRADE_VARIANTS) {
      const s = deriveSubjectPalette(v, '#f2c14e');
      assert.ok(chromaOf(s.accent) >= 0.38, `${v} accent chroma ${chromaOf(s.accent)}`);
      assert.ok(chromaOf(s.accent) >= chromaOf(s.base) * 0.75);
    }
  });

  it('higher chroma earns less area: accent area guidance', () => {
    const vivid = accentPlacementGuidance('#e51b23', '#6d9a5e');
    const muted = accentPlacementGuidance('#a88a7a', '#6d9a5e');
    assert.ok(vivid.maxAreaFraction < muted.maxAreaFraction);
    assert.ok(vivid.recommendedAreaFraction < muted.recommendedAreaFraction);
    for (const g of [vivid, muted]) {
      assert.ok(g.maxAreaFraction <= ACCENT_AREA_RULES.accentMax);
      assert.ok(g.recommendedAreaFraction >= ACCENT_AREA_RULES.focalMin);
      assert.ok(g.recommendedAreaFraction <= ACCENT_AREA_RULES.focalMax);
      assert.ok(g.recommendedAreaFraction < g.maxAreaFraction);
      assert.ok(g.placementZones.length >= 3 && g.avoidZones.length >= 3);
    }
    assert.ok(Math.abs(ACCENT_AREA_RULES.dominant + ACCENT_AREA_RULES.supporting
      + ACCENT_AREA_RULES.accentMax - 1) < 1e-9);
  });

  it('validates placement: area, chroma, value gap and focal position', () => {
    const s = deriveSubjectPalette('sunset', '#3d7a4a');
    const good = validateAccentPlacement({
      accent: s.accent, background: s.backgroundRef,
      areaFraction: 0.03, position: { x: 1 / 3, y: 1 / 3 },
    });
    assert.ok(good.ok, good.issues.join('; '));

    const tooBig = validateAccentPlacement({
      accent: s.accent, background: s.backgroundRef, areaFraction: 0.3,
    });
    assert.ok(!tooBig.ok && tooBig.issues.some(i => i.includes('exceeds')));

    const tooSmall = validateAccentPlacement({
      accent: s.accent, background: s.backgroundRef, areaFraction: 0.002,
    });
    assert.ok(!tooSmall.ok);

    const dull = validateAccentPlacement({
      accent: '#8a8a7a', background: '#7d8a72', areaFraction: 0.03,
    });
    assert.ok(!dull.ok && dull.issues.some(i => i.includes('chroma')));

    const clipped = validateAccentPlacement({
      accent: s.accent, background: s.backgroundRef,
      areaFraction: 0.03, position: { x: 0.01, y: 0.5 },
    });
    assert.ok(!clipped.ok && clipped.issues.some(i => i.includes('edge')));
  });
});

describe('value-structure audit', () => {
  it('every hand-graded palette passes with a perfect score', () => {
    for (const v of GRADE_VARIANTS) {
      const audit = auditValueStructure(gradedPalette(v));
      assert.ok(audit.pass, `${v}: ${audit.issues.join('; ')}`);
      assert.equal(audit.score, 1, `${v} issues: ${audit.issues.join('; ')}`);
      assert.ok(audit.valueRange.span >= 0.35);
    }
  });

  it('audits a derived subject inside its scene', () => {
    for (const v of GRADE_VARIANTS) {
      const audit = auditGradedPalette(v, '#c0392b');
      assert.ok(audit.pass, `${v}: ${audit.issues.join('; ')}`);
      const ids = audit.checks.map(c => c.id);
      for (const id of ['sky-value-order', 'land-value-order', 'horizon-step',
        'warm-cool-balance', 'subject-separation', 'accent-chroma',
        'accent-area', 'accent-harmony'])
        assert.ok(ids.includes(id), `${v} audit includes ${id}`);
    }
  });

  it('flags a broken grade: reversed sky and flat land fail critically', () => {
    const broken = {
      ...gradedPalette('day'),
      sky: [...gradedPalette('day').sky].reverse() as [string, string, string, string],
      land: Array(7).fill('#6d9a5e') as [string, string, string, string, string, string, string],
    };
    const audit = auditValueStructure(broken);
    assert.ok(!audit.pass);
    assert.ok(audit.score < 1);
    assert.ok(audit.issues.some(i => i.includes('Sky value')));
    assert.ok(audit.issues.some(i => i.includes('Land value')));
  });

  it('scene grade panels exist for every variant and differ by light', () => {
    for (const v of GRADE_VARIANTS) assert.ok(SCENE_GRADE_PANELS[v]);
    assert.ok(SCENE_GRADE_PANELS.sunset.temperature > 0);
    assert.ok(SCENE_GRADE_PANELS.night.temperature < 0);
    assert.ok(SCENE_GRADE_PANELS.monsoon.saturation < 0);
  });
});
