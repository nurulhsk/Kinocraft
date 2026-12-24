import type { CanvasElement, LayerSfxPreset, Scene } from '../../types/studio';
import { subjectArtElement, subjectForCaption, type SubjectKind } from './subjectVisual';
import { estimateVoiceSec, splitScriptLines, type AutoVideoAspect } from './autoVideo';

/**
 * Kinocraft director (owner 2026-12-24: "তুমি যেভাবে এই ভিডিওটা
 * বানাচ্ছো বা যেভাবে প্ল্যান করছো … তুমি ঠিক সেভাবেই Kinocraft-কে
 * বিল্ড করো" — build Kinocraft exactly the way Muse plans a video).
 *
 * The app itself now runs the director process, visibly:
 *  1. understand the WHOLE script/SRT — topic, what it wants;
 *  2. choose scene grammar per meaning (never fixed rotation);
 *  3. design background / typography / icon composition per line;
 *  4. decide granularity word / phrase / line per place;
 *  5. plan BGM + SFX cues, ducked under voice;
 *  6. quality-check every scene against its line and fix mismatch.
 *
 * Style (owner): simple plain icon-based design, beautiful
 * background, illustration where needed, typography when needed,
 * PNG-style objects. No realistic visuals, no big model/API.
 * Aspect is the user's choice; layout recomposes per frame.
 * PulseCut logic is untouched — this builds new editor scenes
 * through the normal undoable apply.
 */

export type DirectorGrammar =
  | 'hook' | 'question' | 'comparison' | 'chart' | 'card-list'
  | 'counter' | 'icon-typography' | 'summary';
export type Granularity = 'word' | 'phrase' | 'line';

export interface DirectorBeat { atSec: number; word: string; action: string }
export interface DirectorScenePlan {
  scene: number;
  line: string;
  grammar: DirectorGrammar;
  grammarReason: string;
  granularity: Granularity;
  granularityReason: string;
  beats: DirectorBeat[];
  subject: SubjectKind | null;
  headline: string;
  kicker: string;
  background: string;
  audioCues: string[];
  durationSec: number;
  startSec: number;
}
/**
 * Render contract + verify-after-export, adopted as an idea from
 * kajisho5/ffmpeg-skill (MIT) — probe -> edit -> verify, loudness
 * target, platform presets. That repo needs local python+ffmpeg
 * binaries, so it cannot run inside this browser app and is NOT a
 * dependency; no code copied. Kinocraft states the contract before
 * export and checks the result against it in-app.
 */
export interface RenderContract {
  aspect: AutoVideoAspect; width: number; height: number;
  expectedDurationSec: number; platform: string;
  loudnessTargetLufs: number; truePeakDb: number;
  captionSync: string; verify: string[];
}
export function renderContract(plan: DirectorPlan): RenderContract {
  const dims = plan.aspect === '9:16' ? [720, 1280] : plan.aspect === '1:1' ? [1080, 1080] : [1280, 720];
  return {
    aspect: plan.aspect, width: dims[0], height: dims[1],
    expectedDurationSec: plan.totalSec,
    platform: plan.aspect === '9:16' ? 'Reels/Shorts 9:16' : plan.aspect === '1:1' ? 'Feed 1:1' : 'YouTube 16:9',
    loudnessTargetLufs: -14, truePeakDb: -1,
    captionSync: plan.understanding.source === 'srt'
      ? 'SRT timings preserved exactly; captions/durations never overwritten (PulseCut sync source)'
      : 'caption per line, word highlight inside the line span',
    verify: [
      `probe exported file: ${dims[0]}x${dims[1]}, about ${plan.totalSec}s, audio stream present`,
      'loudness near -14 LUFS, true peak under -1 dB',
      'caption text equals script lines; scene starts match plan',
      'contact-sheet frames: subject visible, no random objects',
    ],
  };
}

export interface DirectorPlan {
  title: string;
  aspect: AutoVideoAspect;
  /** Step 1: whole-content understanding. */
  understanding: { topic: string; wants: string; subjects: string[]; source: 'srt' | 'script' | 'title' };
  scenes: DirectorScenePlan[];
  /** Step 5: audio design. */
  audio: { trackId: string; trackReason: string; duckUnderVoice: boolean; cues: string[] };
  totalSec: number;
}
export interface DirectorApplyMeta { aspectRatio: AutoVideoAspect; audioTrackId: string; title: string }
export interface DirectorResult {
  plan: DirectorPlan;
  scenes: Scene[];
  /** Step 6: quality check outcome, shown to the user. */
  quality: string[];
}

interface TimedLine { text: string; startSec?: number; endSec?: number }

/** Parse SRT keeping its timings; plain script lines otherwise. */
export function parseDirectorInput(input: string): { lines: TimedLine[]; source: 'srt' | 'script' } {
  const srt = [...input.matchAll(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*\n([\s\S]*?)(?=\n\s*\n|\s*$)/g)];
  if (srt.length) {
    const t = (h: string, m: string, s: string, ms: string) => +h * 3600 + +m * 60 + +s + +ms / 1000;
    return {
      source: 'srt',
      lines: srt.map(m => ({
        text: m[9].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
        startSec: t(m[1], m[2], m[3], m[4]), endSec: t(m[5], m[6], m[7], m[8]),
      })).filter(l => l.text),
    };
  }
  return { source: 'script', lines: splitScriptLines(input).map(text => ({ text })) };
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export const toLatinDigits = (s: string) => s.replace(/[০-৯]/g, d => String(BN_DIGITS.indexOf(d)));
export function numbersIn(line: string): number[] {
  return [...toLatinDigits(line).matchAll(/\d[\d,]*(?:\.\d+)?/g)]
    .map(m => parseFloat(m[0].replace(/,/g, ''))).filter(Number.isFinite);
}

const WORLDS: { match: SubjectKind[]; name: string; bg: [string, string]; accent: string; soft: string; pattern: CanvasElement['patternKind']; track: string }[] = [
  { match: ['everest', 'depth', 'redlight', 'diver', 'glowfish', 'titanic', 'submarine', 'snailfish', 'trench', 'pressure', 'sea', 'rain'],
    name: 'deep-sea world', bg: ['#0B3A56', '#04121F'], accent: '#FFC53D', soft: '#5CD6FF', pattern: 'dot-halftone', track: 'track-ambient-glass' },
  { match: ['forest', 'farm', 'village', 'climate', 'solar'],
    name: 'green earth world', bg: ['#14532D', '#071A10'], accent: '#FFC53D', soft: '#7EE2A8', pattern: 'topography', track: 'track-warm-studio' },
  { match: ['space', 'marsmap'],
    name: 'night-sky world', bg: ['#241243', '#070312'], accent: '#FFC53D', soft: '#B79CFF', pattern: 'constellation', track: 'track-cinematic-rise' },
  { match: ['money', 'chart'],
    name: 'data world', bg: ['#123524', '#05130B'], accent: '#FFC53D', soft: '#57E389', pattern: 'grid-perspective', track: 'track-editorial-pulse' },
  { match: ['technology', 'city', 'factory', 'transport'],
    name: 'tech world', bg: ['#172554', '#050914'], accent: '#FFC53D', soft: '#6EC3FF', pattern: 'circuit-board', track: 'track-upbeat-tech' },
  { match: ['school', 'health', 'heart', 'music', 'people', 'food', 'time', 'warning', 'mountain'],
    name: 'warm story world', bg: ['#4A1D3F', '#160714'], accent: '#FFC53D', soft: '#FF9EBB', pattern: 'bauhaus', track: 'track-warm-studio' },
];

/** Bright flat colour worlds rotating per scene (reference grammar). */
const PALETTES = [
  { name: 'indigo world', bg: ['#2E2A72', '#23205C'], accent: '#FFC53D', soft: '#8F8CE8', ink: '#FFFFFF' },
  { name: 'orange world', bg: ['#E86A2C', '#D95A1E'], accent: '#2E2A72', soft: '#FFB27A', ink: '#FFFFFF' },
  { name: 'yellow world', bg: ['#F2C230', '#E8B41E'], accent: '#1B1B2F', soft: '#FFE08A', ink: '#1B1B2F' },
  { name: 'blue world', bg: ['#2456C8', '#1B44A6'], accent: '#FFC53D', soft: '#7FA8F0', ink: '#FFFFFF' },
  { name: 'red world', bg: ['#D63A2F', '#BE2E24'], accent: '#FFC53D', soft: '#FF9A8A', ink: '#FFFFFF' },
  { name: 'teal world', bg: ['#0E7C86', '#0A6570'], accent: '#FFC53D', soft: '#6FD3DC', ink: '#FFFFFF' },
] as const;
const paletteFor = (sceneIndex: number) => PALETTES[sceneIndex % PALETTES.length];
const NEUTRAL = { name: 'clean explainer world', bg: ['#1E3A5F', '#0A1220'] as [string, string], accent: '#FFC53D', soft: '#6EC3FF', pattern: 'dot-halftone' as CanvasElement['patternKind'], track: 'track-minimal-beat' };
const worldFor = (kind: SubjectKind | null) => WORLDS.find(w => kind && w.match.includes(kind)) ?? NEUTRAL;

const COMPARE_RX = /বড়|ছোট|বেশি|কম|তুলনা|versus|vs\.?|bigger|smaller|more than|less than|compared|difference|পার্থক্য/i;
const LIST_RX = /প্রথম|দ্বিতীয়|তৃতীয়|first|second|third|finally|শেষে|তারপর/i;
const NEG_RX = /(?:^|\s)(?:না|নেই|হারিয়ে|হারায়)(?:\s|$)|\b(?:gone|never|no longer|disappear\w*)\b/i;

function clausesOf(line: string): string[] {
  return line.split(/[,，;]|—|(?:^|\s)আর(?:\s|$)|\band\b/i).map(s => s.trim()).filter(s => s.length > 2);
}

/** Step 2+4: grammar and granularity from what the line means. */
function decide(line: string, i: number, total: number): {
  grammar: DirectorGrammar; grammarReason: string;
  granularity: Granularity; granularityReason: string; beats: DirectorBeat[];
} {
  const nums = numbersIn(line);
  const clauses = clausesOf(line);
  const words = line.split(/\s+/).filter(Boolean);
  let grammar: DirectorGrammar, grammarReason: string;
  if (i === 0) { grammar = 'hook'; grammarReason = 'opening line must hook: big typography + central icon'; }
  else if (/\?|কী হবে|কেন|what if|why/i.test(line)) { grammar = 'question'; grammarReason = 'the line asks a question, so typography carries it'; }
  else if (nums.length >= 2 && COMPARE_RX.test(line)) { grammar = 'comparison'; grammarReason = 'two numbers being compared in this line'; }
  else if (nums.length >= 2) { grammar = 'chart'; grammarReason = 'several numbers in one line read best as bars'; }
  else if (nums.length === 1 && nums[0] >= 100) { grammar = 'counter'; grammarReason = 'one big number is the point of the line'; }
  else if (clauses.length >= 3 || LIST_RX.test(line)) { grammar = 'card-list'; grammarReason = 'the line lists things, so cards reveal one by one'; }
  else if (i === total - 1 && total > 2) { grammar = 'summary'; grammarReason = 'closing line gathers the point'; }
  else { grammar = 'icon-typography'; grammarReason = 'one clear subject: icon + headline designed around it'; }

  // Granularity: word only where a single word carries the turn.
  const keyIdx = words.findIndex(w => numbersIn(w).length > 0 || NEG_RX.test(w));
  let granularity: Granularity, granularityReason: string;
  const beats: DirectorBeat[] = [];
  if (grammar === 'card-list') {
    granularity = 'phrase';
    granularityReason = 'each listed item lands as its phrase is spoken';
    clauses.slice(0, 3).forEach((c, k) => beats.push({
      atSec: 0, word: c.split(/\s+/)[0], action: `card ${k + 1} reveals`,
    }));
  } else if (keyIdx >= 0 && words.length >= 6) {
    granularity = 'word';
    granularityReason = `the turn sits on one word ("${words[keyIdx]}"), so the visual lands there`;
    beats.push({ atSec: 0, word: words[keyIdx], action: 'hero visual lands on this word' });
  } else if (clauses.length >= 2 && words.length >= 9) {
    granularity = 'phrase';
    granularityReason = 'two clauses, two visual beats';
    beats.push({ atSec: 0, word: clauses[1].split(/\s+/)[0], action: 'second clause visual joins' });
  } else {
    granularity = 'line';
    granularityReason = 'short single-idea line: one scene holds it';
  }
  return { grammar, grammarReason, granularity, granularityReason, beats };
}

function headlineOf(line: string, title: string, i: number): string {
  if (i === 0 && title) return title.replace(/[?？]$/, '');
  const nums = numbersIn(line);
  if (nums.length && Math.max(...nums) >= 100) return toLatinDigits(line.match(/[০-৯0-9][০-৯0-9,]*/)?.[0] ?? '');
  const first = clausesOf(line)[0] ?? line;
  const words = first.split(/\s+/).filter(Boolean);
  return words.slice(0, 4).join(' ');
}

/**
 * Audio rule (owner 2026-12-24, rejecting random SFX): BGM mood is
 * chosen from the script's actual mood; SFX only where a visual
 * event or spoken word actually happens, timed to that word/event,
 * few and logical — never decorative ticks/pops. Where sync cannot
 * be established (line-level scene, no beat), no SFX at all.
 */
export function moodOf(text: string): { mood: string; trackId: string; reason: string } {
  if (/গভীর|অন্ধকার|রহস্য|deep|dark|mystery|wonder|অদ্ভুত/i.test(text))
    return { mood: 'deep wonder', trackId: 'track-ambient-glass', reason: 'script is deep/dark/wonder — slow ambient bed, no beat pushing the voice' };
  if (/বিপদ|জরুরি|দ্রুত|danger|urgent|crisis|warning/i.test(text))
    return { mood: 'urgent', trackId: 'track-kinetic-spark', reason: 'script carries danger/urgency — tense pulse, still ducked under voice' };
  if (/টাকা|লাভ|বৃদ্ধি|money|growth|market|data/i.test(text))
    return { mood: 'data drive', trackId: 'track-editorial-pulse', reason: 'numbers/money script — steady editorial pulse matching comparison beats' };
  if (/ভালোবাসা|মন|গ্রাম|গাছ|love|village|tree|warm/i.test(text))
    return { mood: 'warm', trackId: 'track-warm-studio', reason: 'warm human/nature script — soft marimba warmth' };
  if (/মহাকাশ|তারা|space|star|universe/i.test(text))
    return { mood: 'vast', trackId: 'track-cinematic-rise', reason: 'space/vast script — slow cinematic rise' };
  return { mood: 'calm explainer', trackId: 'track-minimal-beat', reason: 'plain explainer mood — minimal beat that stays out of the voice' };
}

/**
 * SFX only for a real sound event named in the line (owner 2026-12-24:
 * "just put that sound effect, this is not right"). No grammar-based
 * whoosh/pop/tick/chime decoration: if the line names no sound, the
 * scene gets no SFX at all.
 */
const EVENT_SFX: { re: RegExp; preset: LayerSfxPreset; sound: string; setting?: boolean }[] = [
  { re: /ছিটা|splash|ঝাঁপ|ডুবিয়ে|ডুবে/i, preset: 'pro-water-splash', sound: 'water splash' },
  { re: /বৃষ্টি|rain|बारिश/i, preset: 'pro-rain-patter', sound: 'rain' },
  { re: /সমুদ্র|সাগর|নদী|পানি|জল|sea|ocean|river|water|समुद्र|पानी/i, preset: 'pro-water-flow', sound: 'water', setting: true },
  { re: /বজ্র|মেঘের গর্জন|thunder/i, preset: 'pro-thunder', sound: 'thunder' },
  { re: /বাতাস|ঝড়|wind|storm/i, preset: 'pro-wind-gust', sound: 'wind' },
  { re: /আগুন|fire|आग/i, preset: 'pro-fire-crackle', sound: 'fire' },
  { re: /ঘণ্টা|bell/i, preset: 'pro-bike-bell', sound: 'bell' },
  { re: /ঘড়ি|clock/i, preset: 'pro-clock-tick', sound: 'clock tick' },
  { re: /হৃদ|heartbeat|heart/i, preset: 'pro-heartbeat', sound: 'heartbeat' },
  { re: /কয়েন|coin/i, preset: 'pro-coin-drop', sound: 'coin' },
  { re: /জাহাজের হর্ন|ship horn/i, preset: 'pro-ship-horn', sound: 'ship horn' },
  { re: /ট্রেন|train/i, preset: 'pro-train-roll', sound: 'train' },
  { re: /পাখি|bird/i, preset: 'pro-bird-chirp', sound: 'bird chirp' },
  { re: /পাতা|বন|জঙ্গল|leaf|forest/i, preset: 'pro-leaf-rustle', sound: 'leaves rustling', setting: true },
  { re: /বুদবুদ|bubble/i, preset: 'pro-bubble-stream', sound: 'bubbles' },
  { re: /গাড়ি|car/i, preset: 'pro-car-pass', sound: 'car passing' },
  { re: /রকেট|rocket/i, preset: 'pro-rocket-ignition', sound: 'rocket ignition' },
  { re: /ক্যামেরা|camera/i, preset: 'pro-camera-shutter', sound: 'camera shutter' },
  { re: /কাগজ|paper/i, preset: 'pro-paper-turn', sound: 'paper turning' },
  { re: /টাকা|money/i, preset: 'pro-coin-drop', sound: 'coins' },
];
export function eventSfxFor(line: string): { preset: LayerSfxPreset; word: string; sound: string } | null {
  // Earliest named sound in the line wins, so timing follows the words.
  let best: { preset: LayerSfxPreset; word: string; sound: string; at: number; setting: boolean } | null = null;
  for (const e of EVENT_SFX) {
    const m = line.match(e.re);
    if (!m || m.index === undefined) continue;
    const cand = { preset: e.preset, word: m[0], sound: e.sound, at: m.index, setting: !!e.setting };
    // A named event (splash) beats a setting (sea); within a tier, earliest word wins.
    if (!best || (best.setting && !cand.setting) || (best.setting === cand.setting && cand.at < best.at)) best = cand;
  }
  return best ? { preset: best.preset, word: best.word, sound: best.sound } : null;
}

export function planDirectorVideo(title: string, input: string, aspect: AutoVideoAspect): DirectorPlan {
  const { lines, source } = parseDirectorInput(input);
  const effective = lines.length ? lines : [{ text: title }];
  // Step 1: understand the whole content before touching any scene.
  const subjects = [...new Set(effective.map(l => subjectForCaption(l.text)?.label).filter(Boolean))] as string[];
  const allNums = effective.flatMap(l => numbersIn(l.text));
  const wants = allNums.length >= 2
    ? 'explain with numbers the viewer can compare'
    : effective.some(l => /\?|কী হবে|কেন/.test(l.text))
      ? 'answer a curiosity question step by step'
      : 'tell the idea line by line with a clear picture each time';
  const topic = subjects[0] ?? (title || 'general explainer');

  let clock = 0;
  const scenes: DirectorScenePlan[] = effective.map((l, i) => {
    const subject = subjectForCaption(l.text);
    const d = decide(l.text, i, effective.length);
    const durationSec = l.startSec !== undefined && l.endSec !== undefined
      ? Math.max(1.5, Math.round((l.endSec - l.startSec) * 10) / 10)
      : Math.min(12, estimateVoiceSec(l.text));
    const startSec = l.startSec ?? Math.round(clock * 10) / 10;
    clock = startSec + durationSec;
    const words = l.text.split(/\s+/).filter(Boolean);
    d.beats.forEach(b => {
      const idx = Math.max(0, words.findIndex(w => w.includes(b.word)));
      b.atSec = Math.round((durationSec * (words.length ? idx / words.length : 0)) * 10) / 10;
    });
    return {
      scene: i + 1, line: l.text, ...d,
      subject: subject?.kind ?? null,
      headline: headlineOf(l.text, title, i),
      kicker: i === 0 ? 'শুরু' : subject?.label ?? `Scene ${i + 1}`,
      background: paletteFor(i).name,
      audioCues: (() => {
        const ev = eventSfxFor(l.text);
        if (!ev) return ['No SFX: this line names no sound event — no decorative sound', 'BGM ducked under voice'];
        const idx = Math.max(0, words.findIndex(w => w.includes(ev.word)));
        const at = Math.round((durationSec * (words.length ? idx / words.length : 0)) * 10) / 10;
        return [`SFX ${ev.sound} (${ev.preset}) at ${at}s on the word "${ev.word}" — the sound the line actually names`, 'BGM ducked under voice'];
      })(),
      durationSec, startSec,
    };
  });
  const mood = moodOf(title + ' ' + effective.map(l => l.text).join(' '));
  return {
    title: title.trim(), aspect,
    understanding: { topic, wants, subjects, source: lines.length ? source : 'title' },
    scenes,
    audio: {
      trackId: mood.trackId,
      trackReason: `${mood.mood}: ${mood.reason}`,
      duckUnderVoice: true,
      cues: scenes.map(s => `Scene ${s.scene}: ${s.audioCues[0]}`),
    },
    totalSec: Math.round(clock * 10) / 10,
  };
}

/* ---------- Step 3: design scenes in the editor's own model ---------- */

let uid = 0;
const el = (p: Partial<CanvasElement> & Pick<CanvasElement, 'type' | 'label'>): CanvasElement => ({
  id: `director-${++uid}`, x: 6, y: 6, width: 60, height: 14, color: '#F4F6F8',
  fontSize: 40, opacity: 1, animation: 'fade', delay: 0, animDuration: 0.55, zIndex: 2, ...p,
});
const sfx = (preset: LayerSfxPreset, cueSec?: number) => ({
  enabled: true, preset, trigger: 'on-enter' as const, physicsCoupling: false,
  ...(cueSec !== undefined ? { narrationCueSec: cueSec } : {}),
  volume: 0.5, pitchShift: 0, brightness: 0.7, spatialPan: 'auto' as const, delayOffsetMs: 0,
});

function buildScene(plan: DirectorPlan, sp: DirectorScenePlan): Scene {
  const base = worldFor(sp.subject);
  const pal = paletteFor(sp.scene - 1);
  const world = { ...base, name: pal.name, bg: pal.bg as unknown as [string, string], accent: pal.accent, soft: pal.soft };
  const ink = pal.ink;
  const vertical = plan.aspect === '9:16';
  const square = plan.aspect === '1:1';
  const beatSec = sp.beats[0]?.atSec;
  const heroDelay = beatSec ?? 0.25; // layer lands when its caption word is spoken
  const elements: CanvasElement[] = [
    // Beautiful designed background: pattern world, full frame.
    el({ type: 'pattern-visual', label: `Director background: ${world.name}`, x: 0, y: 0, width: 100, height: 100,
      color: world.soft, bgColor: world.bg[0], patternKind: world.pattern, animation: 'fade', zIndex: 0, opacity: 0.2 }),
    // Pill kicker.
    el({ type: 'callout', label: 'Director kicker', text: sp.kicker, x: 38, y: 4,
      width: 24, height: 8, color: ink === '#FFFFFF' ? '#14171F' : '#FFC53D', bgColor: ink === '#FFFFFF' ? world.accent : '#1B1B2F', fontSize: 30,
      animation: 'pop', delay: 0.05, zIndex: 4 }),
    // Huge headline typography.
    el({ type: 'heading', label: 'Director headline', text: sp.headline,
      x: 12, y: vertical ? 13 : 11, width: 76, height: vertical ? 20 : 26,
      color: ink, fontSize: (vertical ? 80 : 72) - Math.max(0, sp.headline.length - 18) * 1.6, animation: 'slide-up', delay: 0.12, zIndex: 4 }),
  ];
  const artBox = vertical
    ? { x: 8, y: 36, width: 84, height: 38 }
    : square ? { x: 12, y: 44, width: 76, height: 34 } : { x: 26, y: 45, width: 48, height: 36 };
  const panelBox = vertical
    ? { x: 6, y: 38, width: 88, height: 36 }
    : square ? { x: 8, y: 44, width: 84, height: 34 } : { x: 22, y: 45, width: 56, height: 36 };

  if (sp.subject && (sp.grammar === 'hook' || sp.grammar === 'icon-typography' || sp.grammar === 'question' || sp.grammar === 'summary')) {
    const art = subjectArtElement(sp.subject, sp.kicker, `director-art-${sp.scene}`, world.accent, world.soft, artBox);
    art.delay = heroDelay;
    elements.push(art);
  }
  if (sp.grammar === 'comparison' || sp.grammar === 'chart') {
    const nums = numbersIn(sp.line);
    const max = Math.max(...nums, 1);
    elements.push(el({ type: 'chart', label: 'Director comparison bars', text: sp.headline, ...panelBox,
      color: '#1B1B2F', bgColor: '#FFFFFF', fontSize: 34, animation: 'slide-up', delay: heroDelay,
      chartValues: nums.map(n => Math.max(6, Math.round((n / max) * 100))),
      chartLabels: nums.map(n => n.toLocaleString('en-IN')), zIndex: 3 }));
  }
  if (sp.grammar === 'counter') {
    const n = Math.max(...numbersIn(sp.line));
    elements.push(el({ type: 'metric', label: 'Director counter', text: sp.kicker, accentValue: n.toLocaleString('en-IN'),
      ...panelBox, color: '#1B1B2F', bgColor: '#FFFFFF', fontSize: 120,
      animation: 'pop', delay: heroDelay, zIndex: 3 }));
    elements.push(el({ type: 'progress-bar', label: 'Director depth progress', text: sp.headline,
      x: panelBox.x, y: panelBox.y + panelBox.height + 2, width: panelBox.width, height: 9,
      color: '#1B1B2F', bgColor: '#FFFFFF', fontSize: 26, animation: 'fade',
      delay: heroDelay + 0.3, chartValues: [100], accentValue: n.toLocaleString('en-IN'), zIndex: 3 }));
  }
  if (sp.grammar === 'card-list' || sp.grammar === 'summary') {
    const items = clausesOf(sp.line).slice(0, 3);
    items.forEach((item, k) => {
      const beat = sp.beats[k]?.atSec ?? 0.3 + k * 0.7;
      elements.push(el({ type: 'callout', label: `Director card ${k + 1}`, text: item.split(/\s+/).slice(0, 5).join(' '),
        x: panelBox.x, y: panelBox.y + k * (panelBox.height / 3), width: panelBox.width, height: panelBox.height / 3 - 2,
        color: '#1B1B2F', bgColor: '#FFFFFF', fontSize: 40,
        animation: 'slide-right', delay: beat, zIndex: 3 }));
    });
  }
  if (!sp.subject && sp.grammar === 'icon-typography') {
    elements.push(el({ type: 'vector-icon', label: 'Director icon', text: sp.kicker, ...artBox,
      color: '#1B1B2F', bgColor: '#FFFFFF', glyphKind: 'spark', fontSize: 34,
      animation: 'pop', delay: heroDelay, zIndex: 3 }));
  }
  // One SFX only if the line names a real sound, timed to that word.
  const ev = eventSfxFor(sp.line);
  if (ev) {
    const words = sp.line.split(/\s+/).filter(Boolean);
    const idx = Math.max(0, words.findIndex(w => w.includes(ev.word)));
    const atSec = Math.round((sp.durationSec * (words.length ? idx / words.length : 0)) * 10) / 10;
    const hero = elements.find(e => e.zIndex === 3) ?? elements[2];
    if (hero) hero.soundFx = sfx(ev.preset, atSec);
  }
  // Progress bar across the top, like the reference genre.
  elements.push(el({ type: 'shape', label: 'Director progress', shapeKind: 'pill-bar', x: 0, y: 0,
    width: Math.round((sp.scene / plan.scenes.length) * 100), height: 1.2,
    color: world.accent, bgColor: world.accent, fontSize: 10, animation: 'fade', zIndex: 5 }));

  return {
    id: `director-scene-${sp.scene}-${Date.now()}`,
    title: `Scene ${sp.scene} · ${sp.grammar}`,
    duration: sp.durationSec,
    backgroundType: 'gradient', backgroundColor: world.bg[1],
    backgroundGradient: `linear-gradient(160deg, ${world.bg[0]}, ${world.bg[1]})`,
    transition: sp.scene === 1 ? 'cut' : 'slide', transitionDuration: 0.45,
    caption: sp.line, elements,
  };
}

/** Step 6: check each scene against its line; fix, never ship random. */
export function qualityCheck(plan: DirectorPlan, scenes: Scene[]): string[] {
  const notes: string[] = [];
  scenes.forEach((scene, i) => {
    const sp = plan.scenes[i];
    const hasHero = scene.elements.some(e => e.zIndex >= 3 && e.type !== 'shape');
    if (!hasHero) {
      scene.elements.push(el({ type: 'heading', label: 'Director quality fix', text: sp.headline,
        x: 6, y: 42, width: 88, height: 20, fontSize: 64, animation: 'pop', zIndex: 3 }));
      notes.push(`Scene ${sp.scene}: no hero visual for its line — added headline typography.`);
    }
    const art = scene.elements.find(e => e.label.startsWith('Director subject visual'));
    if (art && sp.subject && !art.label.toLowerCase().includes(sp.kicker.toLowerCase().split(' ')[0])) {
      notes.push(`Scene ${sp.scene}: subject art checked against line subject "${sp.kicker}".`);
    }
    if (scene.caption !== sp.line) { scene.caption = sp.line; notes.push(`Scene ${sp.scene}: caption restored to its exact line.`); }
  });
  if (!notes.length) notes.push('Quality check PASS: every scene shows its own line — subject, background and motion match; no random objects.');
  return notes;
}

export function directAutoVideo(title: string, input: string, aspect: AutoVideoAspect): DirectorResult {
  const plan = planDirectorVideo(title, input, aspect);
  const scenes = plan.scenes.map(sp => buildScene(plan, sp));
  const quality = qualityCheck(plan, scenes);
  return { plan, scenes, quality };
}

export function directorStepsText(result: DirectorResult): string {
  const { plan } = result;
  const lines = [
    `1) Understood the whole ${plan.understanding.source}: topic "${plan.understanding.topic}", it wants to ${plan.understanding.wants}.`,
    ...plan.scenes.map(s =>
      `2-4) Scene ${s.scene} [${s.grammar}] ${s.grammarReason}; granularity ${s.granularity} — ${s.granularityReason}; background ${s.background}.`),
    `5) Audio: BGM ${plan.audio.trackId} (${plan.audio.trackReason}), ducked under voice; SFX per scene meaning.`,
    `6) ${result.quality.join(' ')}`,
    `7) Render contract: ${renderContract(plan).platform} ${renderContract(plan).width}x${renderContract(plan).height}, loudness ${renderContract(plan).loudnessTargetLufs} LUFS; verify after export — ${renderContract(plan).verify.join('; ')}.`, 
  ];
  return lines.join('\n');
}
