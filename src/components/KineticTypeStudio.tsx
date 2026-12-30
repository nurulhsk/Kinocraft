import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as opentype from 'opentype.js';
import {
  clonePoints, formatTime, pointsToPath, sampleLetter,
  type EasingName, type KineticKeyframe, type PathPoint,
} from '../utils/kineticType';

// Kinetic Typography & Vector Path Animation Editor (Alisha, 2026-12-30).
// Type a word -> each letter becomes editable Bezier anchor points
// (opentype.js) -> drag points at timestamps to make keyframes ->
// 60fps morph playback -> export .webm. Direct tool, no ON/OFF.

interface Letter { char: string; base: PathPoint[] }
type KeyframeMap = Record<number, KineticKeyframe[]>;

const DURATION = 4;
const FONTS = [
  { id: 'archivo', name: 'Archivo Black (built-in)', url: '/fonts/ArchivoBlack-Regular.ttf' },
  { id: 'anton', name: 'Anton (built-in)', url: '/fonts/Anton-Regular.ttf' },
] as const;

/** Geometric fallback if no font can load: a bold block outline per
 *  letter, so the editor still works and says so honestly. */
function fallbackLetters(text: string): Letter[] {
  return [...text].map((char, i) => {
    const x = i * 90;
    const base: PathPoint[] = char === ' '
      ? []
      : [
          { type: 'M', x, y: 0 }, { type: 'L', x: x + 70, y: 0 },
          { type: 'L', x: x + 70, y: -100 }, { type: 'L', x, y: -100 },
          { type: 'Z', x, y: 0 },
        ];
    return { char, base };
  });
}

function lettersFromFont(font: opentype.Font, text: string): Letter[] {
  const size = 100;
  let penX = 0;
  const out: Letter[] = [];
  for (const char of text) {
    const glyph = font.charToGlyph(char);
    const path = glyph.getPath(penX, 0, size);
    const base: PathPoint[] = path.commands.map(cmd => ({
      type: cmd.type as PathPoint['type'],
      x: cmd.x ?? penX,
      y: cmd.y ?? 0,
      x1: 'x1' in cmd ? cmd.x1 : undefined,
      y1: 'y1' in cmd ? cmd.y1 : undefined,
      x2: 'x2' in cmd ? cmd.x2 : undefined,
      y2: 'y2' in cmd ? cmd.y2 : undefined,
    }));
    out.push({ char, base });
    penX += (glyph.advanceWidth ?? size * 0.6) * (size / font.unitsPerEm);
  }
  return out;
}

/** Demo morph seeded for the default word so Play shows movement at
 *  once; Reset / typing a new word clears it. */
function seedKeyframes(letters: Letter[], fill: string): KeyframeMap {
  const map: KeyframeMap = {};
  letters.forEach((letter, li) => {
    if (!letter.base.length) return;
    const warped = letter.base.map((p, pi) => ({
      ...p,
      x: p.x + Math.sin(pi * 1.7 + li) * 7,
      y: p.y + Math.cos(pi * 1.3 + li * 2) * 9 - 6,
      x1: p.x1 === undefined ? undefined : p.x1 + Math.sin(pi + li) * 7,
      y1: p.y1 === undefined ? undefined : p.y1 - 8,
      x2: p.x2 === undefined ? undefined : p.x2 + Math.cos(pi) * 7,
      y2: p.y2 === undefined ? undefined : p.y2 - 8,
    }));
    map[li] = [
      { time: 0, points: clonePoints(letter.base), fill, easing: 'easeInOut' },
      { time: 2, points: warped, fill: '#FF784B', easing: 'easeInOut' },
      { time: DURATION, points: clonePoints(letter.base), fill, easing: 'easeInOut' },
    ];
  });
  return map;
}

export function KineticTypeStudio({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('HUNGRY');
  const [fontId, setFontId] = useState<string>('archivo');
  const [fontName, setFontName] = useState('Archivo Black (built-in)');
  const [letters, setLetters] = useState<Letter[]>([]);
  const [status, setStatus] = useState('Loading built-in font…');
  const [bg, setBg] = useState('#101216');
  const [fill, setFill] = useState('#F4F6F8');
  const [aspect, setAspect] = useState<'16:9' | '9:16'>('16:9');
  const [showNodes, setShowNodes] = useState(true);
  const [selected, setSelected] = useState(0);
  const [keyframes, setKeyframes] = useState<KeyframeMap>({});
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [easing, setEasing] = useState<EasingName>('easeInOut');
  const [selectedKf, setSelectedKf] = useState<{ letter: number; time: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const fontRef = useRef<opentype.Font | null>(null);
  const seededRef = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ letter: number; point: number; handle: 'anchor' | 'x1' | 'x2' } | null>(null);
  const kfDragRef = useRef<{ letter: number; from: number } | null>(null);
  const historyRef = useRef<{ past: string[]; future: string[] }>({ past: [], future: [] });
  const [, setHistTick] = useState(0);

  const W = aspect === '16:9' ? 1280 : 720;
  const H = aspect === '16:9' ? 720 : 1280;

  const rebuild = useCallback((value: string, seed: boolean) => {
    const clean = (value || ' ').slice(0, 24);
    const built = fontRef.current ? lettersFromFont(fontRef.current, clean) : fallbackLetters(clean);
    setLetters(built);
    setSelected(0);
    setSelectedKf(null);
    setKeyframes(seed ? seedKeyframes(built, '#F4F6F8') : {});
    historyRef.current = { past: [], future: [] };
    setHistTick(n => n + 1);
  }, []);

  const loadFontBuffer = useCallback((buffer: ArrayBuffer, name: string, seed: boolean) => {
    try {
      fontRef.current = opentype.parse(buffer);
      setFontName(name);
      setStatus(`${name} loaded — letters are real vector paths.`);
      rebuild(text, seed);
    } catch {
      fontRef.current = null;
      setStatus('That font could not be read — using geometric fallback shapes.');
      rebuild(text, seed);
    }
    // text is read for the rebuild; font loads are user-triggered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rebuild]);

  useEffect(() => {
    let alive = true;
    fetch(FONTS[0].url)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then(buf => { if (alive && !seededRef.current) { seededRef.current = true; loadFontBuffer(buf, FONTS[0].name, true); } })
      .catch(() => { if (alive) { setStatus('Built-in font failed to load — using geometric fallback shapes. Upload a .ttf/.otf to use real letters.'); rebuild('HUNGRY', true); } });
    return () => { alive = false; };
  }, [loadFontBuffer, rebuild]);

  // Layout: fit the word (base bounds) into the artboard.
  const layout = useMemo(() => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const l of letters) for (const p of l.base) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    if (!isFinite(minX)) { minX = 0; maxX = 100; minY = -100; maxY = 0; }
    const scale = Math.min((W * 0.86) / Math.max(1, maxX - minX), (H * 0.5) / Math.max(1, maxY - minY));
    return {
      scale,
      tx: W / 2 - ((minX + maxX) / 2) * scale,
      ty: H / 2 - ((minY + maxY) / 2) * scale,
    };
  }, [letters, W, H]);

  const sampled = useMemo(
    () => letters.map((l, i) => sampleLetter(l.base, fill, keyframes[i] ?? [], time)),
    [letters, keyframes, time, fill],
  );

  // Playback: requestAnimationFrame, 60fps interpolation.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setTime(prev => {
        const next = prev + dt;
        if (next >= DURATION) {
          if (loop) return next - DURATION;
          setPlaying(false);
          return DURATION;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, loop]);

  const pushHistory = useCallback(() => {
    historyRef.current.past.push(JSON.stringify(keyframes));
    if (historyRef.current.past.length > 60) historyRef.current.past.shift();
    historyRef.current.future = [];
    setHistTick(n => n + 1);
  }, [keyframes]);

  const undo = () => {
    const prev = historyRef.current.past.pop();
    if (prev === undefined) return;
    historyRef.current.future.push(JSON.stringify(keyframes));
    setKeyframes(JSON.parse(prev) as KeyframeMap);
    setHistTick(n => n + 1);
  };
  const redo = () => {
    const next = historyRef.current.future.pop();
    if (next === undefined) return;
    historyRef.current.past.push(JSON.stringify(keyframes));
    setKeyframes(JSON.parse(next) as KeyframeMap);
    setHistTick(n => n + 1);
  };

  /** Create or update the keyframe for a letter at the playhead. */
  const upsertKeyframe = useCallback((letter: number, at: number, points: PathPoint[]) => {
    setKeyframes(prev => {
      const list = [...(prev[letter] ?? [])];
      const idx = list.findIndex(k => Math.abs(k.time - at) < 0.02);
      const kf: KineticKeyframe = { time: Math.round(at * 100) / 100, points: clonePoints(points), fill, easing };
      if (idx >= 0) list[idx] = kf; else list.push(kf);
      list.sort((a, b) => a.time - b.time);
      return { ...prev, [letter]: list };
    });
  }, [fill, easing]);

  const toSvgPoint = (e: React.PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const onPointDown = (letter: number, point: number, handle: 'anchor' | 'x1' | 'x2') =>
    (e: React.PointerEvent) => {
      e.stopPropagation();
      (e.target as Element).setPointerCapture(e.pointerId);
      pushHistory();
      dragRef.current = { letter, point, handle };
      setSelected(letter);
    };

  const onSvgMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pos = toSvgPoint(e);
    // Artboard coords -> letter coords.
    const lx = (pos.x - layout.tx) / layout.scale;
    const ly = (pos.y - layout.ty) / layout.scale;
    const current = clonePoints(sampled[drag.letter].points);
    const p = current[drag.point];
    if (!p) return;
    if (drag.handle === 'anchor') {
      const dx = lx - p.x, dy = ly - p.y;
      p.x = lx; p.y = ly;
      if (p.x1 !== undefined) { p.x1 += dx; p.y1 = (p.y1 ?? 0) + dy; }
      if (p.x2 !== undefined) { p.x2 += dx; p.y2 = (p.y2 ?? 0) + dy; }
    } else if (drag.handle === 'x1') { p.x1 = lx; p.y1 = ly; }
    else { p.x2 = lx; p.y2 = ly; }
    // Dragging at any timestamp auto-creates/updates that keyframe.
    upsertKeyframe(drag.letter, time, current);
  };

  const deleteSelectedKeyframe = useCallback(() => {
    if (!selectedKf) return;
    pushHistory();
    setKeyframes(prev => ({
      ...prev,
      [selectedKf.letter]: (prev[selectedKf.letter] ?? []).filter(k => Math.abs(k.time - selectedKf.time) > 0.02),
    }));
    setSelectedKf(null);
  }, [selectedKf, pushHistory]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedKf) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') deleteSelectedKeyframe();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedKf, deleteSelectedKeyframe]);

  const exportWebm = async () => {
    if (exporting) return;
    setExporting(true);
    setPlaying(false);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof MediaRecorder === 'undefined') {
        setStatus('Video export is not supported in this browser.');
        return;
      }
      const stream = canvas.captureStream(60);
      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
        .find(m => MediaRecorder.isTypeSupported(m)) ?? '';
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise<void>(resolve => { recorder.onstop = () => resolve(); });
      recorder.start(100);
      const start = performance.now();
      await new Promise<void>(resolve => {
        const frame = (now: number) => {
          const t = Math.min(DURATION, (now - start) / 1000);
          setTime(t);
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);
          ctx.save();
          ctx.translate(layout.tx, layout.ty);
          ctx.scale(layout.scale, layout.scale);
          letters.forEach((l, i) => {
            const s = sampleLetter(l.base, fill, keyframes[i] ?? [], t);
            if (!s.points.length) return;
            ctx.fillStyle = s.fill;
            ctx.fill(new Path2D(pointsToPath(s.points)));
          });
          ctx.restore();
          if (t < DURATION) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      });
      recorder.stop();
      await done;
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kinetic-${(text || 'text').toLowerCase().replace(/\s+/g, '-')}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatus(`Exported ${(blob.size / 1024).toFixed(0)} KB .webm (${W}×${H}, ${DURATION}s).`);
    } finally {
      setExporting(false);
    }
  };

  const btn = 'px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-xs text-[#E4E7ED] hover:bg-white/10 disabled:opacity-40';
  const label = 'text-[10px] uppercase tracking-wider text-[#8E99AB]';

  return (
    <div className="fixed inset-0 z-[120] flex flex-col bg-[#0B0D10] text-[#F4F6F8]" role="dialog" aria-label="Kinetic Typography editor">
      {/* Top toolbar */}
      <header className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#131821] border-b border-white/10">
        <strong className="text-sm mr-1">Kinetic Typography</strong>
        <input
          aria-label="Text" value={text} maxLength={24}
          onChange={e => { setText(e.target.value); rebuild(e.target.value, false); setTime(0); }}
          className="w-40 px-2 py-1.5 rounded-lg bg-[#0B0D10] border border-white/15 text-sm font-bold tracking-wide outline-none focus:border-[#FF784B]"
          title="Type a word or short phrase"
        />
        <select
          aria-label="Font" value={fontId}
          onChange={e => {
            const f = FONTS.find(x => x.id === e.target.value);
            setFontId(e.target.value);
            if (f) fetch(f.url).then(r => r.arrayBuffer()).then(buf => loadFontBuffer(buf, f.name, false))
              .catch(() => setStatus('That built-in font failed to load.'));
          }}
          className="px-2 py-1.5 rounded-lg bg-[#0B0D10] border border-white/15 text-xs"
        >
          {FONTS.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          <option value="custom">{fontName.startsWith('Archivo') || fontName.startsWith('Anton') ? 'Custom upload…' : fontName}</option>
        </select>
        <label className={`${btn} cursor-pointer`} title="Upload a .ttf or .otf font">
          Upload font
          <input type="file" accept=".ttf,.otf" className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              if (!file) return;
              setFontId('custom');
              file.arrayBuffer().then(buf => loadFontBuffer(buf, file.name, false));
            }} />
        </label>
        <label className="flex items-center gap-1" title="Canvas background colour">
          <span className={label}>BG</span>
          <input type="color" value={bg} onChange={e => setBg(e.target.value)} className="w-8 h-8 bg-transparent cursor-pointer" />
        </label>
        <label className="flex items-center gap-1" title="Letter fill colour (saved into new keyframes)">
          <span className={label}>Fill</span>
          <input type="color" value={fill} onChange={e => setFill(e.target.value)} className="w-8 h-8 bg-transparent cursor-pointer" />
        </label>
        <button type="button" className={btn} onClick={() => setAspect(a => (a === '16:9' ? '9:16' : '16:9'))} title="Toggle artboard 16:9 / 9:16">
          {aspect}
        </button>
        <button type="button" className={btn} onClick={() => setShowNodes(s => !s)} title="Show or hide vector nodes">
          {showNodes ? 'Hide nodes' : 'Show nodes'}
        </button>
        <button type="button" className={btn} onClick={undo} disabled={!historyRef.current.past.length} title="Undo">Undo</button>
        <button type="button" className={btn} onClick={redo} disabled={!historyRef.current.future.length} title="Redo">Redo</button>
        <span className="flex-1" />
        <button type="button" onClick={exportWebm} disabled={exporting}
          className="px-4 py-1.5 rounded-lg bg-[#FF5722] text-white text-xs font-bold disabled:opacity-50"
          title="Export the animation as a .webm video">
          {exporting ? 'Exporting…' : 'Export Video'}
        </button>
        <button type="button" className={btn} onClick={onClose} title="Close Kinetic Typography">Close</button>
      </header>

      <p className="px-3 py-1.5 text-[11px] text-[#AAB4C4] bg-[#10141B] border-b border-white/5">
        1. Select a letter &nbsp;→&nbsp; 2. Move the playhead &nbsp;→&nbsp; 3. Drag the dots to reshape &nbsp;→&nbsp; 4. Press Play
        <span className="text-[#5F6B7D]"> &nbsp;·&nbsp; {status}</span>
      </p>

      {/* Center artboard */}
      <div className="flex-1 min-h-0 grid place-items-center p-3 overflow-hidden">
        <svg
          ref={svgRef} viewBox={`0 0 ${W} ${H}`}
          className="max-w-full max-h-full rounded-xl shadow-2xl touch-none select-none"
          style={{ background: bg, aspectRatio: `${W}/${H}`, width: aspect === '16:9' ? 'min(100%, calc((100vh - 330px) * 1.777))' : 'auto', height: aspect === '9:16' ? '100%' : 'auto' }}
          onPointerMove={onSvgMove}
          onPointerUp={() => { dragRef.current = null; }}
          onPointerLeave={() => { dragRef.current = null; }}
        >
          <g transform={`translate(${layout.tx} ${layout.ty}) scale(${layout.scale})`}>
            {letters.map((letter, i) => (
              <path
                key={i} d={pointsToPath(sampled[i].points)} fill={sampled[i].fill}
                stroke={selected === i && showNodes ? '#FF3B30' : 'none'}
                strokeWidth={selected === i && showNodes ? 1.2 / layout.scale : 0}
                onPointerDown={() => setSelected(i)}
                style={{ cursor: 'pointer' }}
              >
                <title>{`Letter ${letter.char} — click to select`}</title>
              </path>
            ))}
            {showNodes && letters[selected] && sampled[selected].points.map((p, pi) => (
              <g key={pi}>
                {p.x1 !== undefined && (
                  <>
                    <line x1={p.x} y1={p.y} x2={p.x1} y2={p.y1} stroke="#FF3B30" strokeWidth={0.7 / layout.scale} opacity={0.7} />
                    <rect x={p.x1 - 3 / layout.scale} y={(p.y1 ?? 0) - 3 / layout.scale}
                      width={6 / layout.scale} height={6 / layout.scale} fill="#fff" stroke="#FF3B30"
                      strokeWidth={1 / layout.scale} style={{ cursor: 'grab' }}
                      onPointerDown={onPointDown(selected, pi, 'x1')} />
                  </>
                )}
                {p.x2 !== undefined && (
                  <>
                    <line x1={p.x} y1={p.y} x2={p.x2} y2={p.y2} stroke="#FF3B30" strokeWidth={0.7 / layout.scale} opacity={0.7} />
                    <rect x={p.x2 - 3 / layout.scale} y={(p.y2 ?? 0) - 3 / layout.scale}
                      width={6 / layout.scale} height={6 / layout.scale} fill="#fff" stroke="#FF3B30"
                      strokeWidth={1 / layout.scale} style={{ cursor: 'grab' }}
                      onPointerDown={onPointDown(selected, pi, 'x2')} />
                  </>
                )}
                {p.type !== 'Z' && (
                  <circle cx={p.x} cy={p.y} r={5 / layout.scale} fill="#FF3B30" stroke="#fff"
                    strokeWidth={1.6 / layout.scale} style={{ cursor: 'grab' }}
                    onPointerDown={onPointDown(selected, pi, 'anchor')}>
                    <title>Drag to reshape this point</title>
                  </circle>
                )}
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* Bottom timeline */}
      <footer className="bg-[#131821] border-t border-white/10 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <button type="button" className={btn} onClick={() => { setTime(0); }} title="Go to start">⏮ Start</button>
          <button type="button" onClick={() => { if (time >= DURATION) setTime(0); setPlaying(p => !p); }}
            className="px-4 py-1.5 rounded-lg bg-[#FF5722] text-white text-xs font-bold" title="Play or pause">
            {playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" className={btn} onClick={() => setLoop(l => !l)} title="Loop playback">
            Loop {loop ? 'on' : 'off'}
          </button>
          <span className="text-xs tabular-nums text-[#CBD5E1]">{formatTime(time)} / {formatTime(DURATION)}</span>
          <select aria-label="Easing" value={easing} onChange={e => setEasing(e.target.value as EasingName)}
            className="px-2 py-1.5 rounded-lg bg-[#0B0D10] border border-white/15 text-xs" title="Easing for new keyframes">
            <option value="linear">Linear</option>
            <option value="easeInOut">Ease In-Out</option>
            <option value="bounce">Bounce</option>
            <option value="elastic">Elastic</option>
          </select>
          <button type="button" className={btn}
            onClick={() => { pushHistory(); upsertKeyframe(selected, time, sampled[selected]?.points ?? []); }}
            title="Add or update a keyframe for the selected letter at the playhead">
            ◆ Add / Update Keyframe
          </button>
          <button type="button" className={btn}
            onClick={() => {
              if (!selectedKf) return;
              pushHistory();
              const src = (keyframes[selectedKf.letter] ?? []).find(k => Math.abs(k.time - selectedKf.time) < 0.02);
              if (src) upsertKeyframe(selectedKf.letter, time, src.points);
            }}
            disabled={!selectedKf} title="Duplicate the selected keyframe to the playhead">
            Duplicate keyframe
          </button>
          <button type="button" className={btn} onClick={deleteSelectedKeyframe} disabled={!selectedKf}
            title="Delete the selected keyframe (Delete key)">
            Delete keyframe
          </button>
          <button type="button" className={btn}
            onClick={() => { pushHistory(); setKeyframes(prev => ({ ...prev, [selected]: [] })); setSelectedKf(null); }}
            title="Reset the selected letter to its original font shape">
            Reset shape
          </button>
          <span className="text-[11px] text-[#8E99AB]">
            Selected: <strong className="text-white">{letters[selected]?.char ?? '—'}</strong>
            {' '}· {(keyframes[selected] ?? []).length} keyframes
          </span>
        </div>

        <div className="relative">
          {letters.map((letter, i) => (
            <div key={i} className="flex items-center gap-2 h-7">
              <button type="button" onClick={() => setSelected(i)}
                className={`w-8 shrink-0 text-center text-xs font-bold rounded ${selected === i ? 'bg-[#FF5722] text-white' : 'bg-white/5 text-[#CBD5E1]'}`}
                title={`Select letter ${letter.char}`}>
                {letter.char === ' ' ? '␣' : letter.char}
              </button>
              <div
                className="relative flex-1 h-5 rounded bg-white/[0.04] border border-white/5 cursor-pointer"
                onPointerDown={e => {
                  const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                  setSelected(i);
                  setPlaying(false);
                  setTime(Math.min(DURATION, Math.max(0, ((e.clientX - rect.left) / rect.width) * DURATION)));
                }}
              >
                {(keyframes[i] ?? []).map(kf => (
                  <button
                    key={kf.time} type="button" aria-label={`Keyframe ${letter.char} at ${kf.time}s`}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45 w-3 h-3 border"
                    style={{
                      left: `${(kf.time / DURATION) * 100}%`,
                      background: selectedKf?.letter === i && Math.abs(selectedKf.time - kf.time) < 0.02 ? '#FF3B30' : '#FFC24B',
                      borderColor: '#0B0D10',
                      cursor: 'grab', touchAction: 'none',
                    }}
                    title={`Keyframe at ${kf.time.toFixed(2)}s — drag to move timing, Delete removes`}
                    onPointerDown={e => {
                      e.stopPropagation();
                      (e.target as Element).setPointerCapture(e.pointerId);
                      pushHistory();
                      kfDragRef.current = { letter: i, from: kf.time };
                      setSelected(i);
                      setSelectedKf({ letter: i, time: kf.time });
                      setTime(kf.time);
                    }}
                    onPointerMove={e => {
                      const drag = kfDragRef.current;
                      if (!drag || drag.letter !== i) return;
                      const track = (e.currentTarget as HTMLButtonElement).parentElement;
                      if (!track) return;
                      const rect = track.getBoundingClientRect();
                      const next = Math.round(Math.min(DURATION, Math.max(0, ((e.clientX - rect.left) / rect.width) * DURATION)) * 100) / 100;
                      setKeyframes(prev => {
                        const list = (prev[i] ?? []).map(k =>
                          Math.abs(k.time - drag.from) < 0.02 ? { ...k, time: next } : k);
                        // Merge if dragged onto another keyframe.
                        const dedup = list.filter((k, idx) => list.findIndex(x => Math.abs(x.time - k.time) < 0.02) === idx);
                        dedup.sort((a, b) => a.time - b.time);
                        return { ...prev, [i]: dedup };
                      });
                      drag.from = next;
                      setSelectedKf({ letter: i, time: next });
                      setTime(next);
                    }}
                    onPointerUp={() => { kfDragRef.current = null; }}
                  />
                ))}
              </div>
            </div>
          ))}
          {/* Red playhead across all tracks */}
          <div className="absolute top-0 bottom-0 pointer-events-none" style={{ left: `calc(2.5rem + (100% - 2.5rem) * ${time / DURATION})` }}>
            <div className="w-0.5 h-full bg-[#FF3B30]" />
          </div>
        </div>
      </footer>
    </div>
  );
}
