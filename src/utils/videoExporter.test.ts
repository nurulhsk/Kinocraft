import assert from 'node:assert/strict';
import test from 'node:test';
import type { Scene, TransitionType, VideoProject } from '../types/studio';
import { drawProjectFrame, exportCoverPng } from './videoExporter';
import {particleFrame} from './particleForge';
import {computeElementAnimationState} from './timeline';

// Recording fake canvas: caption words drawn with fillText are logged
// with the alpha/filter/clip state in force, and which canvas (main
// frame vs bridge layer buffer) received them. Preview keeps the
// caption as one fixed overlay; export must do the same instead of
// baking it into bridge layers (slide slid it 85% off-frame, blur
// blurred it 10px, wipe clipped it, dip-black dipped it invisible,
// and the outgoing caption ghosted under the incoming one).

interface FillTextCall { canvas: string; text: string; alpha: number; filter: string; clips: number }

interface ArcCall { x: number; y: number; r: number; alpha: number }

function fakeCanvas(name: string, log: FillTextCall[], arcs?: ArcCall[]) {
  const state = { alpha: 1, filter: 'none', clips: 0 };
  const stack: typeof state[] = [];
  const ctx: Record<string, unknown> = {
    canvas: null,
    fillStyle: '', strokeStyle: '', font: '', textAlign: 'left', textBaseline: 'alphabetic',
    lineWidth: 1, shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    get globalAlpha() { return state.alpha; },
    set globalAlpha(v: number) { state.alpha = v; },
    get filter() { return state.filter; },
    set filter(v: string) { state.filter = v; },
    save() { stack.push({ ...state }); },
    restore() { const s = stack.pop(); if (s) Object.assign(state, s); },
    translate() {}, scale() {}, rotate() {}, setTransform() {},
    beginPath() {}, rect() {}, roundRect() {}, moveTo() {}, lineTo() {}, closePath() {},
    arc(x: number, y: number, r: number) { arcs?.push({ x, y, r, alpha: state.alpha }); },
    clip() { state.clips += 1; },
    fill() {}, stroke() {}, fillRect() {}, strokeRect() {}, clearRect() {},
    drawImage() {}, putImageData() {},
    setLineDash() {},
    measureText(t: string) { return { width: t.length * 10 }; },
    fillText(text: string) { log.push({ canvas: name, text, alpha: state.alpha, filter: state.filter, clips: state.clips }); },
    strokeText() {},
    createLinearGradient() { return { addColorStop() {} }; },
    getImageData() { return { data: new Uint8ClampedArray(4) }; },
  };
  const canvas = { width: 0, height: 0, getContext: () => proxied, toBlob(cb: (b: Blob) => void) { cb(new Blob([])); } };
  ctx.canvas = canvas;
  // Any canvas method not modelled above is a no-op.
  const proxied = new Proxy(ctx, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return () => undefined;
    },
    set(target, prop, value) { target[prop as string] = value; return true; },
  });
  return { canvas, ctx: proxied };
}

function scene(id: string, caption: string, transition: TransitionType): Scene {
  return {
    id, title: id, duration: 4, backgroundType: 'solid', backgroundColor: '#12151C',
    transition, transitionDuration: 0.6, caption, elements: [],
  };
}

function project(transition: TransitionType): VideoProject {
  return {
    id: 'p', name: 'p', category: 'test', aspectRatio: '16:9', updatedAt: '',
    audioTrackId: null, audioVolume: 1, audioMuted: false, showCaptions: true,
    scenes: [scene('s1', 'outgoing words here', 'cut'), scene('s2', 'incoming caption line', transition)],
  };
}

function renderAt(transition: TransitionType, time: number): FillTextCall[] {
  const log: FillTextCall[] = [];
  const main = fakeCanvas('main', log);
  const buffer = fakeCanvas('buffer', log);
  const g = globalThis as unknown as { document?: unknown };
  const previousDocument = g.document;
  g.document = { createElement: () => buffer.canvas };
  try {
    drawProjectFrame(
      main.ctx as unknown as CanvasRenderingContext2D,
      project(transition), time, 1280, 720, new Map(),
    );
  } finally {
    g.document = previousDocument;
  }
  return log;
}

const TRANSITIONS: TransitionType[] = ['dissolve', 'slide', 'slide-up', 'zoom', 'wipe', 'blur-dissolve', 'dip-black'];

test('bridge caption is one fixed overlay on the main frame, never baked into layers', () => {
  for (const transition of TRANSITIONS) {
    // Mid-bridge: second scene starts at 4s, bridge is 0.6s.
    for (const time of [4.15, 4.3, 4.45]) {
      const log = renderAt(transition, time);
      const incoming = log.filter(c => ['incoming', 'caption', 'line'].includes(c.text));
      const outgoing = log.filter(c => ['outgoing', 'words', 'here'].includes(c.text));
      assert.equal(outgoing.length, 0, `${transition}@${time}: outgoing caption ghosted`);
      assert.ok(incoming.length > 0, `${transition}@${time}: incoming caption missing`);
      // Word-pose opacity varies per word; the bridge must not change
      // it. Reference: same local time with a cut (no bridge).
      const reference = new Map(
        renderAt('cut', time)
          .filter(c => ['incoming', 'caption', 'line'].includes(c.text))
          .map(c => [c.text, c.alpha]),
      );
      for (const call of incoming) {
        assert.equal(call.canvas, 'main', `${transition}@${time}: caption baked into layer buffer`);
        assert.equal(call.filter, 'none', `${transition}@${time}: caption blurred by bridge`);
        assert.equal(call.clips, 0, `${transition}@${time}: caption clipped by bridge`);
        assert.equal(call.alpha, reference.get(call.text), `${transition}@${time}: caption alpha dipped by bridge`);
      }
      // Each incoming word drawn exactly once (no double caption).
      const texts = incoming.map(c => c.text);
      assert.equal(new Set(texts).size, texts.length, `${transition}@${time}: caption drawn twice`);
    }
  }
});

test('settled scene caption still draws once on the main frame', () => {
  const log = renderAt('slide', 6);
  const incoming = log.filter(c => ['incoming', 'caption', 'line'].includes(c.text));
  assert.ok(incoming.length > 0, 'settled caption missing');
  assert.ok(incoming.every(c => c.canvas === 'main' && c.filter === 'none' && c.clips === 0));
  assert.equal(new Set(incoming.map(c => c.text)).size, incoming.length);
});

test('cover PNG caption is ungraded overlay, matching preview and video export', async () => {
  const log: FillTextCall[] = [];
  const main = fakeCanvas('main', log);
  const buffer = fakeCanvas('buffer', log);
  let created = 0;
  const g = globalThis as unknown as { document?: unknown };
  const previousDocument = g.document;
  // First canvas is the cover itself; every later canvas (the grade
  // scratch surface) is the buffer. With a grade enabled, anything
  // drawn into the buffer gets colour-graded before compositing.
  g.document = { createElement: () => (created++ === 0 ? main.canvas : buffer.canvas) };
  try {
    const graded = project('cut');
    graded.colorGrade = { enabled: true, exposure: 0, contrast: 100, saturation: 0, warmth: 0, hue: 0, fade: 0 };
    await exportCoverPng(graded, '16:9', '720p');
  } finally {
    g.document = previousDocument;
  }
  const caption = log.filter(c => ['outgoing', 'words', 'here'].includes(c.text));
  assert.ok(caption.length > 0, 'cover caption missing');
  for (const call of caption) {
    assert.equal(call.canvas, 'main', 'cover caption was baked into the graded buffer');
    assert.equal(call.filter, 'none', 'cover caption was graded');
  }
  assert.equal(new Set(caption.map(c => c.text)).size, caption.length, 'cover caption drawn twice');
});

test('blur-in entrance racks focus in export like preview, then settles sharp', () => {
  // Preview applies anim.blurPx as a CSS filter; the exporter used
  // to drop the channel, so a directed blur-in layer exported
  // sharp from its first visible frame. Mid-entrance (0.1375s of
  // 0.55s, alpha ~0.30) blur is ~4.18 design px, unit-scaled at
  // 720p (unit 2/3) to ~2.79px; settled it must be exactly none.
  const render = (time: number): FillTextCall[] => {
    const log: FillTextCall[] = [];
    const main = fakeCanvas('main', log);
    const buffer = fakeCanvas('buffer', log);
    const g = globalThis as unknown as { document?: unknown };
    const previousDocument = g.document;
    g.document = { createElement: () => buffer.canvas };
    try {
      const p = project('cut');
      p.showCaptions = false;
      p.scenes = [{
        ...scene('s1', '', 'cut'), transitionDuration: 0,
        elements: [{
          id: 'hero', type: 'heading', label: 'hero', text: 'Focus',
          x: 20, y: 40, width: 60, height: 12, zIndex: 1, opacity: 1,
          color: '#ffffff', fontSize: 40, delay: 0,
          animation: 'blur-in', animDuration: 0.55,
        }],
      } as unknown as Scene];
      drawProjectFrame(main.ctx as unknown as CanvasRenderingContext2D, p, time, 1280, 720, new Map());
    } finally {
      g.document = previousDocument;
    }
    return log.filter(c => c.text === 'Focus');
  };
  const mid = render(0.1375);
  assert.ok(mid.length > 0, 'blur-in layer missing mid-entrance');
  for (const call of mid) {
    const px = Number(/blur\(([\d.]+)px\)/.exec(call.filter)?.[1]);
    assert.ok(px > 2.4 && px < 3.2, `export blur ${call.filter} != preview focus pull`);
  }
  const settled = render(2);
  assert.ok(settled.length > 0, 'settled layer missing');
  assert.ok(settled.every(c => c.filter === 'none'), 'settled layer still blurred in export');
});

test('particle clock starts at the cue in export like preview, burst not pre-rolled dead', () => {
  // Preview feeds ParticleCanvas graphicTime = clipTime - delay, so
  // a burst cued on a spoken word ignites at the cue. The exporter
  // fed raw localTime: with a 3s delay the burst (life ~2.2s) was
  // alpha 0 on its first exported frame, and rain/snow exported
  // phase-shifted from the preview Alisha judged. Same elapsed
  // time after the cue must draw the identical particle frame
  // whatever the delay.
  const render = (delay: number): ArcCall[] => {
    const log: FillTextCall[] = [];
    const arcs: ArcCall[] = [];
    const main = fakeCanvas('main', log, arcs);
    const buffer = fakeCanvas('buffer', log);
    const g = globalThis as unknown as { document?: unknown };
    const previousDocument = g.document;
    g.document = { createElement: () => buffer.canvas };
    try {
      const p = project('cut');
      p.showCaptions = false;
      p.scenes = [{
        ...scene('s1', '', 'cut'), duration: 6, transitionDuration: 0,
        elements: [{
          id: 'fx', type: 'shape', label: 'Director particles',
          x: 0, y: 0, width: 100, height: 100, zIndex: 12, opacity: 0.85,
          color: '#ffffff', fontSize: 16, delay,
          animation: 'fade', easing: 'ease-out', animDuration: 1.1,
          particleForge: { kind: 'burst', count: 40, speed: 1, size: 3, seed: 7, color: '#ffffff' },
        }],
      } as unknown as Scene];
      drawProjectFrame(main.ctx as unknown as CanvasRenderingContext2D, p, delay + 0.2, 1280, 720, new Map());
    } finally {
      g.document = previousDocument;
    }
    return arcs;
  };
  const atZero = render(0);
  const atCue = render(3);
  assert.equal(atZero.length, 40, 'burst particles missing at delay 0');
  assert.equal(atCue.length, 40, 'burst particles missing at a 3s cue');
  const meanAlpha = atCue.reduce((s, a) => s + a.alpha, 0) / atCue.length;
  // Preview uses the shared smooth ignition envelope and applies the
  // outer layer opacity separately. The earlier fixed .05 threshold
  // predates that intentional envelope (which limits 60fps flashes).
  // Compare every exported alpha to the actual preview clock instead:
  // this rejects both a dead pre-rolled burst AND an overbright one.
  const settings={kind:'burst' as const,count:40,speed:1,size:3,seed:7,color:'#ffffff'};
  const previewLayerAlpha=computeElementAnimationState({id:'fx',animation:'fade',easing:'ease-out',animDuration:1.1,delay:3,opacity:.85},3.2,6).opacity;
  const expected=particleFrame(settings,.2).map(p=>p.alpha*previewLayerAlpha);
  assert.ok(meanAlpha>0 && expected.some(a=>a>0),'burst must ignite');
  assert.ok(atCue.every((a,i)=>Math.abs(a.alpha-expected[i])<1e-6), 'export alpha differs from the live preview clock');
  const rounded = (arcs: ArcCall[]) => arcs.map(a => [a.x, a.y, a.r, a.alpha].map(v => Math.round(v * 1e6) / 1e6));
  assert.deepEqual(rounded(atCue), rounded(atZero), 'export particle frame depends on delay, preview does not');
});
