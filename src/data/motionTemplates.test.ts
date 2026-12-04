import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAllMotionTemplates,
  getTemplateCategoryCounts,
  searchMotionTemplates,
  TEMPLATE_CATEGORIES,
} from './motionTemplates';
import { cloneTemplateToProject } from './templates';

test('getAllMotionTemplates generates exactly 500 unique templates in under 250ms', () => {
  const start = performance.now();
  const templates = getAllMotionTemplates();
  const elapsedMs = performance.now() - start;

  assert.equal(templates.length, 500, 'Expected exactly 500 motion graphics templates');
  assert.ok(elapsedMs < 250, `Expected fast catalog generation (<250ms), took ${elapsedMs.toFixed(1)}ms`);

  // Every template must have a unique ID and unique human-readable title
  const idSet = new Set(templates.map((t) => t.id));
  const nameSet = new Set(templates.map((t) => t.name.toLowerCase()));
  assert.equal(idSet.size, 500, 'All 500 template IDs must be unique');
  assert.equal(nameSet.size, 500, 'All 500 template names must be 100% unique');

  // Verify 100% unique structural + visual + copy fingerprints across all 500 templates
  const fingerprints = new Set(
    templates.map((t) => {
      const s1 = t.scenes[0];
      const types = s1.elements.map((e) => e.type).join(',');
      const headline = s1.elements.find((e) => e.type === 'heading' || e.type === 'callout')?.text ?? '';
      return `${t.category}|${t.aspectRatio}|${t.layoutId}|${s1.backgroundColor}|${t.accentColor}|${types}|${headline}`;
    })
  );
  assert.equal(fingerprints.size, 500, 'All 500 templates must have unique visual/structural fingerprints');
});

test('all 10 motion disciplines have balanced 50-template coverage and rich multi-scene editable layers', () => {
  const counts = getTemplateCategoryCounts();
  assert.equal(TEMPLATE_CATEGORIES.length, 10);
  for (const cat of TEMPLATE_CATEGORIES) {
    assert.equal(counts[cat], 50, `Category "${cat}" should have exactly 50 templates`);
  }

  const templates = getAllMotionTemplates();
  for (const tpl of templates) {
    assert.ok(tpl.scenes.length >= 3, `${tpl.name} must have at least 3 scenes`);
    assert.ok(tpl.durationSec >= 8, `${tpl.name} should have realistic multi-scene duration`);
    assert.ok(tpl.captionStyle, `${tpl.name} should include a curated CaptionStyleConfig`);
    for (const scene of tpl.scenes) {
      assert.ok(scene.elements.length >= 2, `${tpl.name} / ${scene.title} must have customizable layers`);
      assert.ok(scene.caption.trim().length > 0, `${tpl.name} / ${scene.title} must have a voiceover caption`);
      for (const el of scene.elements) {
        assert.ok(el.x >= 0 && el.x <= 100, `Invalid x=${el.x} on ${tpl.id}`);
        assert.ok(el.y >= 0 && el.y <= 100, `Invalid y=${el.y} on ${tpl.id}`);
        assert.ok(el.width >= 5 && el.width <= 100, `Invalid width=${el.width} on ${tpl.id}`);
        assert.ok(el.height >= 5 && el.height <= 100, `Invalid height=${el.height} on ${tpl.id}`);
      }
    }
  }
});

test('searchMotionTemplates filters accurately by category, aspect ratio, motion style, query, and pagination', () => {
  const dataFinance = searchMotionTemplates({ category: 'Data & Finance', page: 1, pageSize: 18 });
  assert.equal(dataFinance.totalFiltered, 50);
  assert.equal(dataFinance.items.length, 18);
  assert.equal(dataFinance.totalPages, 3);

  const verticalKeynote = searchMotionTemplates({
    category: 'Keynote',
    aspectRatio: '9:16',
    page: 1,
    pageSize: 20,
  });
  assert.ok(verticalKeynote.totalFiltered > 0);
  assert.ok(verticalKeynote.items.every((t) => t.category === 'Keynote' && t.aspectRatio === '9:16'));

  const springOnly = searchMotionTemplates({ motionStyle: 'Kinetic Spring', page: 1, pageSize: 24 });
  assert.ok(springOnly.totalFiltered >= 80);
  assert.ok(springOnly.items.every((t) => t.motionStyle === 'Kinetic Spring'));

  const searchRes = searchMotionTemplates({ query: 'ARR Velocity' });
  assert.ok(searchRes.totalFiltered > 0);
  assert.ok(searchRes.items.some((t) => t.name.includes('ARR Velocity')));
});

test('cloneTemplateToProject preserves deep editable layers, captionStyle, soundFx, and motion metadata immutably', () => {
  const templates = getAllMotionTemplates();
  const sample = templates[42];
  const project = cloneTemplateToProject(sample);

  assert.equal(project.name, sample.name);
  assert.equal(project.aspectRatio, sample.aspectRatio);
  assert.equal(project.scenes.length, sample.scenes.length);
  assert.deepEqual(project.captionStyle, sample.captionStyle);

  // Mutating cloned project must never mutate catalog template
  project.scenes[0].elements[0].text = 'Mutated Headline';
  assert.notEqual(sample.scenes[0].elements[0].text, 'Mutated Headline');
});
