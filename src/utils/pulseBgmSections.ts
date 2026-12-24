import type { AudioEmotion, AudioEmotionCue } from './pulseEmotion';
import { ROYALTY_FREE_BEDS, bedLicenceOk, selectRoyaltyFreeBed, type RoyaltyFreeBed } from '../data/bgmLibrary';
import type { BackgroundMusicConfig } from '../types/studio';

/**
 * Section-wise BGM beds (Alisha, 2026-12-24: one bed for the whole
 * video is not enough). BGM depends on the verified royalty-free
 * library first (withRoyaltySectionBeds); the app's own procedural
 * compositions (AUDIO_TRACKS note recipes rendered by VoxScore)
 * remain the fallback path, kept so Kinocraft can create its own
 * BGM later — never deleted. The bed changes when the story's
 * emotion section changes, crossfading over 1.6s; short emotion
 * blips are absorbed so the music never flip-flops.
 */
export interface BgmSectionBed {
  startSec: number; endSec: number; trackId: string; emotion: AudioEmotion;
  /** Royalty-free bed for this section, when the RF library carries it. */
  url?: string; bedId?: string;
}

/**
 * Attach a first-choice royalty-free bed to every section. Returns
 * null when any section emotion has no RF bed — the caller then
 * keeps the procedural section beds (own-creation path, kept for
 * later improvement) instead of mixing one RF bed over the whole
 * video and losing the section emotion changes.
 */
export function withRoyaltySectionBeds(
  sections: readonly BgmSectionBed[],
): { sections: BgmSectionBed[]; beds: RoyaltyFreeBed[] } | null {
  if (!sections.length) return null;
  const beds: RoyaltyFreeBed[] = [];
  const out: BgmSectionBed[] = [];
  // A returning mood must not replay the identical bed every time
  // (Alisha 2026-12-24: one fixed sound repeating, BGM illogical):
  // sadness -> hope -> sadness -> calm -> sadness played the same
  // melancholia track three times, although the verified library
  // carries a second bed whose declared moods include sadness.
  // Rotate through the beds that declare this emotion, first-choice
  // first; never let two neighbouring sections share one bed, or
  // the emotion turn would be inaudible. Credits collect every bed
  // actually used, alternate included.
  const seen = new Map<string, number>();
  let prevBedId: string | undefined;
  for (const sec of sections) {
    const first = selectRoyaltyFreeBed(sec.emotion);
    if (!first || first.moods[0] !== sec.emotion) return null;
    const candidates = [first, ...ROYALTY_FREE_BEDS.filter(
      b => b.id !== first.id && bedLicenceOk(b) && b.moods.includes(sec.emotion))];
    const occurrence = seen.get(sec.emotion) ?? 0;
    seen.set(sec.emotion, occurrence + 1);
    let bed = candidates[occurrence % candidates.length];
    if (bed.id === prevBedId) bed = candidates.find(b => b.id !== prevBedId) ?? bed;
    prevBedId = bed.id;
    if (!beds.some(b => b.id === bed.id)) beds.push(bed);
    out.push({ ...sec, url: bed.url, bedId: bed.id });
  }
  return { sections: out, beds };
}

/**
 * Procedural fallback when a royalty bed cannot be fetched/decoded
 * (offline, hotlink down): the export must not die for BGM. Only a
 * PulseCut-directed royalty config (licence record present) falls
 * back — a user's own custom music is never silently replaced.
 * Section trackIds survive, so section emotion still changes bed;
 * credits/custom fields drop because no royalty bed is used.
 */
export function proceduralFallbackForRoyalty(
  config: BackgroundMusicConfig,
): BackgroundMusicConfig | null {
  if (config.source !== 'custom' || !config.bgmCredits) return null;
  const sections = (config.sectionBeds ?? []).map(
    ({ url: _url, bedId: _bedId, ...sec }) => sec,
  );
  const longest = [...sections].sort(
    (a, b) => (b.endSec - b.startSec) - (a.endSec - a.startSec),
  )[0];
  const bed = ROYALTY_FREE_BEDS.find(b => b.url === config.customAudioUrl);
  const trackId = longest?.trackId ?? config.trackId
    ?? (bed ? BGM_BED_FOR_EMOTION[bed.moods[0]] : BGM_BED_FOR_EMOTION.neutral);
  const { customAudioUrl: _u, customName: _n, customWaveform: _w, bgmCredits: _c, ...rest } = config;
  return {
    ...rest, source: 'library', trackId,
    ...(sections.length > 1 ? { sectionBeds: sections } : { sectionBeds: undefined }),
  };
}

/**
 * Preview counterpart of proceduralFallbackForRoyalty: when a
 * royalty bed element errors in preview (offline/hotlink down),
 * the procedural track to carry the video instead of silent BGM.
 * Null for a user's own custom url — never silently replaced.
 * Section trackIds survive in the reaction, so section emotion
 * still changes bed after the fallback.
 */
export function royaltyPreviewFallbackTrackId(
  url: string,
  sections: readonly BgmSectionBed[] | undefined,
): string | null {
  const bed = ROYALTY_FREE_BEDS.find(b => b.url === url);
  const inSections = sections?.some(s => s.url === url);
  if (!bed && !inSections) return null;
  const longest = [...(sections ?? [])].sort(
    (a, b) => (b.endSec - b.startSec) - (a.endSec - a.startSec),
  )[0];
  return longest?.trackId
    ?? (bed ? BGM_BED_FOR_EMOTION[bed.moods[0]] : BGM_BED_FOR_EMOTION.neutral);
}

/** Crossfade weight of one royalty bed url at time t (0 when absent). */
export function sectionBedWeightAt(
  sections: readonly BgmSectionBed[] | undefined, url: string, t: number,
): number {
  return bgmBedWeightsAt(sections, t)
    .filter(w => w.url === url)
    .reduce((sum, w) => sum + w.weight, 0);
}

export const BGM_BED_FOR_EMOTION: Record<AudioEmotion, string> = {
  neutral: 'track-editorial-pulse',
  calm: 'track-lofi-focus',
  sadness: 'track-sad-piano',
  curiosity: 'track-ambient-glass',
  tension: 'track-dark-pulse',
  urgency: 'track-kinetic-spark',
  hope: 'track-hope-rise',
};

// 5s, not 8s: her scenes run ~2.2s, so a real three-scene emotion
// stretch is ~6.6s — at an 8s minimum it was absorbed into the
// previous bed and the music never followed the story (Alisha
// 2026-12-24: BGM illogical, not matching the scene). A 5s section
// still establishes a bed through the 1.6s crossfade; a one-scene
// blip (~2.2s) is still absorbed.
const MIN_SECTION_SEC = 5;
export const BGM_CROSSFADE_SEC = 1.6;

// A two-scene emotion turn is a real story turn, not a blip: at
// her ~2.2s scenes it runs 4.4s, under the 5s minimum, so a
// hopeful ending kept the tension bed, a curious hook opener
// played calm, and a two-scene sadness stretch joined the next
// section's bed early (probe 2026-12-24 — BGM not matching the
// scene). Two scenes totalling >=3.6s establish their own bed
// (1.6s crossfade still leaves ~2s of the bed itself); a single
// short scene is still absorbed as a blip.
const MIN_TURN_SEC = 3.6;
// An edge section is not a blip: a one-scene curious hook opener
// or hopeful/sad final line (~2.2s) has only one boundary, so
// there is no flip-flop to absorb — absorbing it played the
// neighbour's bed over the hook/ending itself (probe 2026-12-24:
// curiosity opener and hope ending both vanished into calm /
// tension). >=1.8s leaves >=1s at full weight past the 0.8s
// crossfade half; a tinier edge still joins its neighbour.
const MIN_EDGE_SEC = 1.8;
type RawSection = BgmSectionBed & { sceneCount: number };
const isBlip = (sec: RawSection, edge = false): boolean =>
  sec.endSec - sec.startSec < MIN_SECTION_SEC
  && !(sec.sceneCount >= 2 && sec.endSec - sec.startSec >= MIN_TURN_SEC)
  && !(edge && sec.endSec - sec.startSec >= MIN_EDGE_SEC);

/** Merge scene emotion cues into bed sections covering the timeline. */
export function planBgmSections(
  scenes: readonly { id: string; duration: number }[],
  cues: readonly AudioEmotionCue[],
): BgmSectionBed[] {
  const byId = new Map(cues.map(c => [c.sceneId, c]));
  const raw: RawSection[] = [];
  let t = 0;
  for (const s of scenes) {
    const d = Number.isFinite(s.duration) && s.duration > 0 ? s.duration : 0;
    if (!d) continue;
    const emotion = byId.get(s.id)?.emotion ?? 'neutral';
    const last = raw[raw.length - 1];
    if (last && last.emotion === emotion) { last.endSec = t + d; last.sceneCount++; }
    else raw.push({ startSec: t, endSec: t + d, trackId: BGM_BED_FOR_EMOTION[emotion], emotion, sceneCount: 1 });
    t += d;
  }
  if (raw.length <= 1) return raw.map(({ sceneCount: _n, ...sec }) => sec);
  // Absorb sections too short to establish a bed into the previous
  // section (or the next, for a short opener): music that changes
  // every few seconds reads as a mistake, not as emotion.
  const merged: RawSection[] = [];
  for (let i = 0; i < raw.length; i++) {
    const sec = raw[i];
    const prev = merged[merged.length - 1];
    if (prev && isBlip(sec, i === raw.length - 1)) {
      // Absorb toward the neighbour the blip belongs with: if the
      // next section returns to the previous emotion, the blip sits
      // inside that stretch and the previous bed carries through;
      // otherwise the blip is the story turning, so it joins the
      // next section and that bed starts at the turn, not 2s late.
      const next = raw[i + 1];
      if (next && next.emotion !== prev.emotion) {
        next.startSec = sec.startSec;
      } else {
        prev.endSec = sec.endSec;
      }
      continue;
    }
    if (prev && isBlip(prev, merged.length === 1)) {
      sec.startSec = prev.startSec; merged[merged.length - 1] = sec; continue;
    }
    merged.push({ ...sec });
  }
  // Neighbours can become identical after absorption; coalesce.
  return merged.filter((sec, i) => {
    const prev = merged[i - 1];
    if (prev && prev.trackId === sec.trackId) { prev.endSec = sec.endSec; return false; }
    return true;
  }).map(({ sceneCount: _n, ...sec }) => sec);
}

/**
 * Bed weights at time t: 1 for the owning section, equal-power
 * crossfade across BGM_CROSSFADE_SEC centred on each boundary.
 */
export function bgmBedWeightsAt(sections: readonly BgmSectionBed[] | undefined, t: number): { trackId: string; weight: number; url?: string }[] {
  if (!sections?.length || !Number.isFinite(t)) return [];
  const half = BGM_CROSSFADE_SEC / 2;
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const next = sections[i + 1];
    if (next && t >= sec.endSec - half && t < sec.endSec + half) {
      const x = (t - (sec.endSec - half)) / BGM_CROSSFADE_SEC;
      return [
        { trackId: sec.trackId, weight: Math.cos(x * Math.PI / 2), url: sec.url },
        { trackId: next.trackId, weight: Math.sin(x * Math.PI / 2), url: next.url },
      ].filter(w => w.weight > 0.03);
    }
    if (t >= sec.startSec - half && t < sec.endSec - half) return [{ trackId: sec.trackId, weight: 1, url: sec.url }];
  }
  const last = sections[sections.length - 1];
  const edge = t < sections[0].startSec ? sections[0] : last;
  return [{ trackId: edge.trackId, weight: 1, url: edge.url }];
}
