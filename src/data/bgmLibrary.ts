import type { AudioEmotion } from '../utils/pulseEmotion';

/**
 * Royalty-free BGM library (Alisha, 2026-12-24: royalty-free library
 * first, before procedural composition).
 *
 * Only CC0 / public-domain beds may be bundled or hot-linked here:
 * CC0 permits commercial use and redistribution with no credit owed.
 * Pixabay-licence tracks are deliberately excluded from this bundled
 * catalog — that licence forbids standalone redistribution, so a
 * Pixabay track may only enter a project as the user's own download
 * (custom audio), never shipped inside Kinocraft. Every entry keeps
 * its licence, creator and source page so the credit/licence record
 * travels with the bed (docs/bgm-library-licences.md).
 */
export interface RoyaltyFreeBed {
  id: string;
  title: string;
  creator: string;
  moods: AudioEmotion[];
  /** Direct audio file (Wikimedia Commons upload host, CORS-open). */
  url: string;
  /** Source page where the licence was verified. */
  sourcePage: string;
  licence: 'CC0-1.0' | 'PDM-1.0';
  licenceUrl: string;
  durationSec: number;
  verifiedOn: string;
}

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';

export const ROYALTY_FREE_BEDS: RoyaltyFreeBed[] = [
  {
    id: 'rf-melancholia',
    title: 'Sensual Melancholia',
    creator: 'Loyalty Freak Music',
    moods: ['sadness', 'calm'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/a/a9/Loyalty_Freak_Music_-_03_-_Sensual_Melancholia.ogg/Loyalty_Freak_Music_-_03_-_Sensual_Melancholia.ogg.mp3',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Loyalty_Freak_Music_-_03_-_Sensual_Melancholia.ogg',
    licence: 'CC0-1.0', licenceUrl: CC0, durationSec: 275, verifiedOn: '2026-12-24',
  },
  {
    id: 'rf-dance-like-crazy',
    title: 'Dance Like Crazy',
    creator: 'Soft and Furious',
    moods: ['hope', 'urgency'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/2/23/Soft_and_Furious_-_07_-_Dance_Like_Crazy.ogg/Soft_and_Furious_-_07_-_Dance_Like_Crazy.ogg.mp3',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Soft_and_Furious_-_07_-_Dance_Like_Crazy.ogg',
    licence: 'CC0-1.0', licenceUrl: CC0, durationSec: 289, verifiedOn: '2026-12-24',
  },
  {
    id: 'rf-so-what',
    title: 'So What',
    creator: 'Soft and Furious',
    moods: ['neutral', 'curiosity'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/3/33/Soft_and_Furious_-_01_-_So_What.ogg',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Soft_and_Furious_-_01_-_So_What.ogg',
    licence: 'CC0-1.0', licenceUrl: CC0, durationSec: 209, verifiedOn: '2026-12-24',
  },
  {
    id: 'rf-shining-ending',
    title: 'Shining Ending',
    creator: 'Soft and Furious',
    moods: ['calm', 'hope'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/9/92/Soft_and_Furious_-_06_-_Shining_Ending.ogg/Soft_and_Furious_-_06_-_Shining_Ending.ogg.mp3',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Soft_and_Furious_-_06_-_Shining_Ending.ogg',
    licence: 'CC0-1.0', licenceUrl: CC0, durationSec: 172, verifiedOn: '2026-12-24',
  },
  {
    id: 'rf-heavy-red-snow',
    title: 'Heavy as a Red Snow',
    creator: 'Soft and Furious',
    moods: ['tension', 'sadness'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/2/28/Soft_and_Furious_-_05_-_Heavy_as_a_Red_Snow.ogg/Soft_and_Furious_-_05_-_Heavy_as_a_Red_Snow.ogg.mp3',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Soft_and_Furious_-_05_-_Heavy_as_a_Red_Snow.ogg',
    licence: 'CC0-1.0', licenceUrl: CC0, durationSec: 125, verifiedOn: '2026-12-24',
  },
  {
    id: 'rf-green-pig',
    title: 'Green Pig',
    creator: 'Soft and Furious',
    moods: ['curiosity', 'neutral'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/a/a8/Soft_and_Furious_-_06_-_Green_Pig.ogg/Soft_and_Furious_-_06_-_Green_Pig.ogg.mp3',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Soft_and_Furious_-_06_-_Green_Pig.ogg',
    licence: 'CC0-1.0', licenceUrl: CC0, durationSec: 250, verifiedOn: '2026-12-24',
  },
  {
    id: 'rf-catched-loop',
    title: 'Catched (170 bpm loop)',
    creator: 'Rafael Archangel',
    moods: ['urgency', 'tension'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/1/10/Rafael_Archangel_-_02_-_Catched_-_170bpm.ogg/Rafael_Archangel_-_02_-_Catched_-_170bpm.ogg.mp3',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Rafael_Archangel_-_02_-_Catched_-_170bpm.ogg',
    licence: 'CC0-1.0', licenceUrl: CC0, durationSec: 11, verifiedOn: '2026-12-24',
  },
];

/** A bed may ship only with a bundling-safe licence and full record. */
export function bedLicenceOk(bed: RoyaltyFreeBed): boolean {
  return (bed.licence === 'CC0-1.0' || bed.licence === 'PDM-1.0')
    && /^https:\/\//.test(bed.url) && /^https:\/\//.test(bed.sourcePage)
    && bed.creator.trim().length > 0 && bed.verifiedOn.length === 10;
}

export function selectRoyaltyFreeBed(emotion: AudioEmotion): RoyaltyFreeBed | undefined {
  return ROYALTY_FREE_BEDS.find(b => bedLicenceOk(b) && b.moods[0] === emotion)
    ?? ROYALTY_FREE_BEDS.find(b => bedLicenceOk(b) && b.moods.includes(emotion));
}

/** Credit/licence record that travels with an exported video. */
export function bgmCreditsText(beds: readonly RoyaltyFreeBed[]): string {
  return beds.map(b =>
    `"${b.title}" by ${b.creator} — ${b.licence} (${b.licenceUrl}), source: ${b.sourcePage}, licence verified ${b.verifiedOn}.`,
  ).join('\n');
}
