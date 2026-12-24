import type { VectorNode, VectorPath } from './vectorForge';
import { smoothNodes, taperedCurveNodes, type Pt } from './vectorShapeLanguage';
import type { VectorDrawingDirection, VectorDrawingInstruction, VectorPartDirection } from './vectorDirectedDrawing';

/**
 * VectorForge illustration brain (Alisha, 2026-12-24: "ঢুকিয়ে দে এটা.
 * এটাও করতে থাকুক." — give VectorForge the same brain treatment as
 * PulseCut and the motion engines, intelligent only in its own job).
 *
 * Before this, VectorForge had no understanding of its own: 105
 * pre-coded families, and "a dog" errored because dog was not in the
 * list. This module is the understanding layer:
 *
 *   prompt -> subject + pose + mood + colour + accessory reading
 *          -> anatomy/object decomposition (parts, proportions,
 *             positions, layering order, palette, outline, shadow)
 *          -> a drawing plan in VectorForge's own language
 *             (VectorDrawingDirection: editable paths, named parts,
 *             z-order, animation intent for PulseCut)
 *          -> self-critique (parts present, ground contact, in frame)
 *
 * Design rules carried from Alisha's corrections:
 * - The existing 105 families are NOT touched and NOT treated as
 *   quality examples (she judged them already bad); only their flat
 *   explainer language is shared: solid flat fills, one shade tone,
 *   no gradients, no 3D, no text, designed icon-based shapes.
 * - VectorForge was good at the start and worsened through repeated
 *   "improving": this brain only ADDS subjects the planner rejected;
 *   every previously supported prompt draws exactly as before.
 * - Never substitute: an unknown subject still fails honestly rather
 *   than drawing an unrelated stock shape.
 * - One single shared Qwen3 4B helps PulseCut and VectorForge (no
 *   separate copies). The model-facing plan format, prompt and
 *   validate/repair live here so the Qwen track can call them without
 *   this file depending on qwenModel.ts; when no model is installed
 *   the rule brain below draws on its own.
 */

export type BrainFamily = 'quadruped' | 'bird' | 'aquatic' | 'object' | 'plant-food' | 'insect' | 'vehicle';
export type BrainPose = 'standing' | 'sitting' | 'running' | 'sleeping' | 'jumping' | 'flying' | 'swimming' | 'alert' | 'chest-beating' | 'digging' | 'climbing' | 'yawning' | 'raised' | 'rotating' | 'tongue-out' | 'kneeling' | 'stitching' | 'ejecting' | 'carrying' | 'swinging' | 'lowering' | 'probing' | 'curled' | 'flattening' | 'drifting' | 'playing' | 'breaching' | 'spraying' | 'pronking' | 'glissando' | 'stretched' | 'open' | 'growing' | 'galloping' | 'glowing' | 'pumping' | 'bumping' | 'tremolo' | 'jetting' | 'colour-change' | 'angled' | 'bending' | 'pressed';
export type BrainMood = 'happy' | 'calm' | 'sad' | 'sleepy';

export interface BrainPalette {
  body: string; shade: string; light: string; accent: string; detail: string; ink: string;
}
export interface BrainPartPlan {
  id: string; name: string;
  role: 'shadow' | 'subject' | 'detail' | 'highlight' | 'accent';
  /** What this part is in the decomposition, in plain words. */
  what: string;
  zIndex: number;
}
export interface VectorForgeBrainPlan {
  subject: string;
  family: BrainFamily;
  pose: BrainPose;
  mood: BrainMood;
  accessory?: string;
  /** Round 9/11/12: up to four accessories worn together ("bow, glasses and a scarf").
   * `accessory` stays the first for older callers. */
  accessories?: string[];
  /** Round 10: each accessory keeps its OWN named colour, aligned
   * with `accessories` ("red bow and blue glasses" — the blue was
   * previously lost, both drew in the first colour). */
  accessoryColors?: (string | null)[];
  palette: BrainPalette;
  parts: BrainPartPlan[];
  /** The illustrator's proportion notes for this subject. */
  proportions: string;
  prompt: string;
}

const HEX = /^#[\da-f]{6}$/i;
const mix = (a: string, b: string, n: number) =>
  '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - n) + parseInt(b.slice(i, i + 2), 16) * n).toString(16).padStart(2, '0')).join('');
const paletteFrom = (body: string, accent: string, detail = '#4a3626'): BrainPalette => ({
  body, shade: mix(body, '#1c2a30', 0.34), light: mix(body, '#f6eedd', 0.62),
  accent, detail, ink: '#26303f',
});

const COLOR_WORDS: Record<string, string> = {
  teal: '#398f91', blue: '#4379c8', red: '#c84b54', green: '#4d9161', purple: '#8c61b7',
  orange: '#da8946', yellow: '#d3a83c', pink: '#cf7299', black: '#353d4d', white: '#eef0ea',
  silver: '#a4b5bd', gold: '#c7a05b', golden: '#c7a05b', brown: '#9a6a42', grey: '#8b98a3',
  gray: '#8b98a3', cream: '#f2e3c2', navy: '#2c4066', coral: '#e86a5a', turquoise: '#3aa6a0',
  peach: '#f2a56b', lavender: '#a58fd0', mint: '#7fc8a9', maroon: '#7e3542', olive: '#7d8c4f',
};

/* ------------------------------------------------------------------ */
/* Subject knowledge: anatomy first, drawing second.                   */
/* ------------------------------------------------------------------ */

type EarKind = 'floppy' | 'pointed' | 'round' | 'long' | 'tiny' | 'tufted';
type TailKind = 'wag' | 'curled' | 'bushy' | 'thin' | 'long' | 'short' | 'tuft' | 'none' | 'thick' | 'ringed' | 'paddle' | 'plume';
type Marking = 'none' | 'scales' | 'spots' | 'rosettes' | 'stripes' | 'patch' | 'saddle' | 'mane' | 'mask' | 'belly' | 'spines' | 'shell' | 'backstripe';

interface QuadrupedSpec {
  aliases: string[];
  body: string; accent: string; detail?: string;
  /** body length / depth as fractions of canvas width */
  len: number; depth: number; leg: number; head: number; snout: number; neck: number;
  ear: EarKind; tail: TailKind; marking: Marking;
  horn?: boolean; trunkless?: boolean; proportions: string;
}

const QUADRUPEDS: Record<string, QuadrupedSpec> = {
  dog: { aliases: ['dog', 'puppy', 'pup'], body: '#c98d54', accent: '#c84b54', len: .52, depth: .24, leg: .30, head: .20, snout: .11, neck: .10, ear: 'floppy', tail: 'wag', marking: 'patch', proportions: 'Body 0.52 long, legs 0.30, head 0.20 with a clear muzzle; floppy ear hangs below the jaw line; tail rises and curves — the wag is the dog signal.' },
  cat: { aliases: ['cat', 'kitten', 'kitty'], body: '#8b98a3', accent: '#cf7299', len: .46, depth: .21, leg: .26, head: .18, snout: .05, neck: .06, ear: 'pointed', tail: 'long', marking: 'stripes', proportions: 'Smaller and lighter than the dog: short muzzle, triangular ears, long tail held in a question-mark curve, whiskers.' },
  fox: { aliases: ['fox'], body: '#d9763a', accent: '#f6eedd', len: .50, depth: .22, leg: .30, head: .18, snout: .13, neck: .09, ear: 'pointed', tail: 'bushy', marking: 'belly', proportions: 'Pointed muzzle and ears, white chest and tail tip, very bushy tail almost body-length.' },
  wolf: { aliases: ['wolf'], body: '#6e7d8c', accent: '#d8e2e6', len: .56, depth: .25, leg: .34, head: .20, snout: .13, neck: .11, ear: 'pointed', tail: 'bushy', marking: 'saddle', proportions: 'Larger, longer-legged dog plan; straight bushy tail carried low, darker saddle over the back.' },
  lion: { aliases: ['lion', 'lioness'], body: '#d9a84e', accent: '#8a5a2e', len: .56, depth: .26, leg: .32, head: .22, snout: .09, neck: .10, ear: 'round', tail: 'tuft', marking: 'mane', proportions: 'The mane is a sun disc around the head, wider than the shoulders; tail ends in a dark tuft.' },
  panda: { aliases: ['panda', 'giant panda'], body: '#ccd6d1', accent: '#353d4d', len: .50, depth: .30, leg: .22, head: .24, snout: .06, neck: .04, ear: 'round', tail: 'short', marking: 'mask', proportions: 'Round everything: white body, black ears, eye patches, shoulder band and legs; short legs, big head.' },
  bear: { aliases: ['bear', 'teddy bear'], body: '#8a5f3d', accent: '#e8cfa8', len: .54, depth: .32, leg: .26, head: .23, snout: .09, neck: .05, ear: 'round', tail: 'short', marking: 'belly', proportions: 'Heavy deep body, shoulder hump, round ears, pale muzzle and belly, almost no tail.' },
  pig: { aliases: ['pig', 'piglet'], body: '#eda9b8', accent: '#d97f96', len: .50, depth: .28, leg: .20, head: .21, snout: .08, neck: .04, ear: 'pointed', tail: 'curled', marking: 'none', proportions: 'Round barrel body on short legs, disc snout with two nostrils, corkscrew tail.' },
  sheep: { aliases: ['sheep', 'lamb'], body: '#e3d3ae', accent: '#4a4238', len: .48, depth: .30, leg: .23, head: .19, snout: .09, neck: .06, ear: 'floppy', tail: 'short', marking: 'none', proportions: 'Cloud-wool body made of scalloped lobes; dark face and legs emerge from the wool.' },
  rabbit: { aliases: ['rabbit', 'bunny'], body: '#b9c2c9', accent: '#cf7299', len: .40, depth: .24, leg: .18, head: .19, snout: .04, neck: .03, ear: 'long', tail: 'short', marking: 'belly', proportions: 'Ears as long as the head is wide, big hind foot, round cotton tail, buck teeth.' },
  zebra: { aliases: ['zebra'], body: '#c9d1cc', accent: '#353d4d', len: .56, depth: .26, leg: .36, head: .19, snout: .12, neck: .16, ear: 'pointed', tail: 'tuft', marking: 'stripes', proportions: 'Horse plan in white; black stripes wrap body, neck and legs, short upright striped mane.' },
  kangaroo: { aliases: ['kangaroo'], body: '#b07a4a', accent: '#f2e2c8', len: .40, depth: .30, leg: .34, head: .16, snout: .10, neck: .10, ear: 'long', tail: 'long', marking: 'belly', proportions: 'Upright pear body, huge hind foot, tiny forearms, thick tail as a third leg, pouch curve on the belly.' },
  hippo: { aliases: ['hippo', 'hippopotamus'], body: '#9a8fa8', accent: '#cf9db0', len: .56, depth: .32, leg: .20, head: .26, snout: .14, neck: .03, ear: 'tiny', tail: 'short', marking: 'none', proportions: 'Barrel body, enormous square muzzle, tiny ears and eyes on top of the head.' },
  donkey: { aliases: ['donkey'], body: '#9aa5ad', accent: '#e8e2d4', len: .52, depth: .25, leg: .32, head: .19, snout: .12, neck: .13, ear: 'long', tail: 'tuft', marking: 'belly', proportions: 'Horse plan with very long ears, pale muzzle and belly, thin tail with tuft.' },
  buffalo: { aliases: ['buffalo', 'bison'], body: '#6e5138', accent: '#3d2c1e', len: .58, depth: .30, leg: .28, head: .22, snout: .10, neck: .08, ear: 'tiny', tail: 'tuft', marking: 'saddle', horn: true, proportions: 'Massive shoulder hump and shaggy front half, curved horns, beard under the chin.' },
  squirrel: { aliases: ['squirrel'], body: '#b06a35', accent: '#f6eedd', len: .36, depth: .22, leg: .16, head: .17, snout: .05, neck: .03, ear: 'tufted', tail: 'bushy', marking: 'belly', proportions: 'Small body, enormous S-curved bushy tail taller than the body, ear tufts, held nut.' },
  mouse: { aliases: ['mouse', 'rat'], body: '#a8b0b8', accent: '#eda9b8', len: .38, depth: .20, leg: .14, head: .16, snout: .10, neck: .03, ear: 'round', tail: 'thin', marking: 'belly', proportions: 'Teardrop body into a pointed snout, huge round ear, long thin pink tail, whiskers.' },
  unicorn: { aliases: ['unicorn'], body: '#cfc0e8', accent: '#cf7299', len: .54, depth: .25, leg: .36, head: .19, snout: .11, neck: .16, ear: 'pointed', tail: 'long', marking: 'none', horn: true, proportions: 'Horse plan in white with a spiral horn, flowing pastel mane and tail, feathered fetlocks.' },
  // Round 3 blind subjects (checked against the 105: camel/deer/goat
  // already live there, so they are NOT duplicated here).
  koala: { aliases: ['koala', 'koala bear'], body: '#9aa5ad', accent: '#f2ede2', len: .42, depth: .30, leg: .20, head: .27, snout: .03, neck: .03, ear: 'round', tail: 'none', marking: 'belly', proportions: 'Big round head, huge fluffy round ears with pale inner fluff, one big dark oval nose, pale chest, almost no tail, stubby limbs.' },
  hedgehog: { aliases: ['hedgehog'], body: '#c9a87a', accent: '#6e5138', len: .48, depth: .29, leg: .13, head: .18, snout: .12, neck: .02, ear: 'tiny', tail: 'none', marking: 'spines', proportions: 'Low dome body armoured in spines over the back two-thirds; small pale pointed face and tiny legs emerge in front and below.' },
  otter: { aliases: ['otter'], body: '#8a5f3d', accent: '#e8cfa8', len: .52, depth: .22, leg: .16, head: .18, snout: .06, neck: .05, ear: 'tiny', tail: 'thick', marking: 'belly', proportions: 'Long low sleek body, thick tail tapering to a point trailing on the ground, small round ears, pale throat and belly, whiskers.' },
  raccoon: { aliases: ['raccoon'], body: '#8b8578', accent: '#e8e2d4', len: .48, depth: .27, leg: .20, head: .20, snout: .08, neck: .04, ear: 'pointed', tail: 'ringed', marking: 'mask', proportions: 'Grey-brown body, black bandit mask across the eyes, pale muzzle, bushy tail with dark rings and a dark tip.' },
  // Round 4 blind subjects (hot air balloon checked: already a 105
  // family, so it is NOT duplicated here).
  beaver: { aliases: ['beaver'], body: '#7a5233', accent: '#e8cfa8', len: .50, depth: .27, leg: .15, head: .20, snout: .07, neck: .03, ear: 'tiny', tail: 'paddle', marking: 'belly', proportions: 'Stocky brown body low on short legs, huge flat paddle tail with cross-hatch dragging behind, orange buck teeth, tiny round ears, webbed hind foot.' },
  skunk: { aliases: ['skunk'], body: '#353d4d', accent: '#f2ede2', len: .46, depth: .25, leg: .16, head: .18, snout: .08, neck: .03, ear: 'tiny', tail: 'plume', marking: 'backstripe', proportions: 'Black body with one broad white stripe from forehead over the back into an enormous upright plume tail; short legs, pointed snout.' },
  sloth: { aliases: ['sloth'], body: '#9a8a72', accent: '#e8dcc4', len: .42, depth: .30, leg: .22, head: .21, snout: .03, neck: .02, ear: 'tiny', tail: 'none', marking: 'mask', proportions: 'Hangs from a branch by long arms ending in hook claws; shaggy pear body, pale face with dark eye-mask bands and a calm smile, legs folded up to the branch.' },
  armadillo: { aliases: ['armadillo'], body: '#b08a68', accent: '#8a6a4a', len: .52, depth: .27, leg: .15, head: .17, snout: .13, neck: .03, ear: 'pointed', tail: 'thick', marking: 'shell', proportions: 'Domed banded shell over the back two-thirds with a shoulder shield and rump shield, long pointed snout, tall pointed ears, long ringed tapering tail, short digging legs with claws.' },
  // Round 5 blind subjects (checked against the 105: monkey is there,
  // gorilla is not; car is there, police car is not).
  gorilla: { aliases: ['gorilla'], body: '#4a4a52', accent: '#9aa5ad', len: .50, depth: .32, leg: .26, head: .23, snout: .06, neck: .03, ear: 'tiny', tail: 'none', marking: 'saddle', proportions: 'Knuckle-walking ape: enormous shoulders and long arms reaching the ground, short bent legs, silver saddle across the back, heavy brow ridge, flat nose with wide nostrils, no tail.' },
  rhinoceros: { aliases: ['rhinoceros', 'rhino'], body: '#9aa5ad', accent: '#b3a284', len: .58, depth: .30, leg: .24, head: .22, snout: .14, neck: .05, ear: 'tiny', tail: 'tuft', marking: 'none', horn: true, proportions: 'Massive grey barrel body on column legs, long low head with one big curved nose horn and a smaller second horn, skin folds at shoulder and hip, small eye.' },
  // Round 6 blind subjects (checked against the 105: tiger is there,
  // cheetah/leopard are not; panda is brain, red panda is its own).
  cheetah: { aliases: ['cheetah'], body: '#dfa94e', accent: '#f6eedd', len: .54, depth: .23, leg: .30, head: .19, snout: .06, neck: .09, ear: 'round', tail: 'long', marking: 'spots', proportions: 'Slim sprinter: deep chest, tucked waist, very long legs, small round head with black tear lines from eye to mouth, solid black spots, long tail with a white tip.' },
  leopard: { aliases: ['leopard'], body: '#d99a44', accent: '#f2e2c8', len: .54, depth: .25, leg: .28, head: .19, snout: .07, neck: .08, ear: 'round', tail: 'long', marking: 'rosettes', proportions: 'Heavier than the cheetah: rosette rings (dark broken circles around a deeper centre) over a golden coat, pale belly, long tail curving up at the tip.' },
  'red panda': { aliases: ['red panda'], body: '#a84a34', accent: '#f2e2c8', len: .40, depth: .30, leg: .17, head: .23, snout: .05, neck: .03, ear: 'round', tail: 'ringed', marking: 'belly', proportions: 'Rust-red body on short dark legs, white face with rust tear marks, white-rimmed round ears, very bushy tail with pale rings.' },
  meerkat: { aliases: ['meerkat'], body: '#c9a87a', accent: '#8a6a4a', len: .36, depth: .24, leg: .16, head: .19, snout: .07, neck: .05, ear: 'tiny', tail: 'thin', marking: 'belly', proportions: 'Sentinel upright on hind legs and tail tripod, slim pear body, dark eye patches, pointed snout, tiny forepaws held at the chest, faint back bands.' },
  // Round 7 blind subjects (checked against the 105: none of
  // warthog/porcupine/chameleon/garbage truck/sewing machine/
  // typewriter/pumpkin/corn is there).
  warthog: { aliases: ['warthog', 'wild boar'], body: '#8a7a68', accent: '#5a4a3a', len: .52, depth: .27, leg: .24, head: .23, snout: .13, neck: .05, ear: 'pointed', tail: 'tuft', marking: 'none', proportions: 'Pig plan gone wild: huge wedge head, two curved cream tusks sweeping up beside the snout disc, wart bumps on the cheeks, bristly mane ridge down the neck and back, thin tail ending in a tuft.' },
  porcupine: { aliases: ['porcupine'], body: '#6e5a4a', accent: '#3d3230', len: .50, depth: .30, leg: .14, head: .16, snout: .11, neck: .02, ear: 'tiny', tail: 'short', marking: 'spines', proportions: 'Low dome armoured in LONG black-and-white banded quills sweeping back over the whole body, small blunt face in front, short legs, crest of longer quills over the head.' },
  // Round 10 blind subject (checked against the 105: not there;
  // deer is 105, the moose's palm antlers are its own subject).
  moose: { aliases: ['moose'], body: '#7a5a42', accent: '#d8c4a0', detail: '#4a3626', len: .56, depth: .28, leg: .35, head: .21, snout: .16, neck: .12, ear: 'round', tail: 'short', marking: 'saddle', proportions: 'Tallest deer plan: long legs, shoulder hump, very long drooping muzzle, one broad flattened palm antler with tines sweeping back over the head (far antler shaded behind), throat bell hanging under the jaw, almost no tail.' },
  // Round 11 blind subjects (checked against the 105: deer is
  // there, reindeer is not — branching antlers + red nose are its
  // own; pangolin is not there either).
  reindeer: { aliases: ['reindeer', 'caribou'], body: '#8a6a4a', accent: '#f2e2c8', detail: '#5a4230', len: .54, depth: .26, leg: .34, head: .19, snout: .12, neck: .14, ear: 'round', tail: 'short', marking: 'belly', proportions: 'Deer plan with a cream neck ruff and belly, one tall branching antler sweeping up and back with forward tines (far antler shaded), dark muzzle with a red nose, short tail.' },
  pangolin: { aliases: ['pangolin'], body: '#a87f52', accent: '#7a5a36', detail: '#5a4230', len: .52, depth: .28, leg: .15, head: .16, snout: .13, neck: .03, ear: 'tiny', tail: 'thick', marking: 'scales', proportions: 'Low teardrop body armoured in overlapping keratin scales in staggered rows from crown to tail tip, small pointed head with a long sticky tongue, short digging legs with big foreclaws, thick tapering tail dragging behind.' },
  // Round 12 blind subject (checked against the 105: not there).
  anteater: { aliases: ['anteater', 'ant eater', 'giant anteater'], body: '#9a7a56', accent: '#4a3626', detail: '#3d2c1e', len: .54, depth: .27, leg: .25, head: .17, snout: .24, neck: .05, ear: 'round', tail: 'bushy', marking: 'saddle', proportions: 'Arched back rising to the shoulders, one very long narrow tube snout reaching down to the ants, tiny eye and round ear, bold dark shoulder stripe edged in cream, enormous bushy tail sweeping behind, knuckle-walking forelegs with huge curved digging claws.' },
  // Round 13 blind subject (checked against the 105: not there;
  // camel is 105, the alpaca's fleece + topknot are its own).
  alpaca: { aliases: ['alpaca'], body: '#e3d3ae', accent: '#c98d54', detail: '#4a3626', len: .46, depth: .27, leg: .33, head: .16, snout: .09, neck: .24, ear: 'pointed', tail: 'short', marking: 'belly', proportions: 'Long upright neck from a fluffy fleece body of scalloped lobes, small head with a dense topknot tuft and spear ears, blunt muzzle, slim legs with two-toed feet, short tail, no hump.' },
  // Round 14 blind subjects (checked against the 105: neither is
  // there; telescope/lighthouse ARE 105, not duplicated).
  capybara: { aliases: ['capybara'], body: '#a87a4e', accent: '#e8cfa8', detail: '#5a4230', len: .54, depth: .30, leg: .20, head: .22, snout: .10, neck: .03, ear: 'tiny', tail: 'none', marking: 'belly', proportions: 'Barrel body on short legs, blunt square muzzle with nostrils on top, tiny round ears high on the head, small calm eyes, coarse fur strokes, webbed toes, no visible tail.' },
  quokka: { aliases: ['quokka'], body: '#b08a5e', accent: '#f2e2c8', detail: '#4a3626', len: .38, depth: .28, leg: .17, head: .27, snout: .04, neck: .03, ear: 'round', tail: 'short', marking: 'belly', proportions: 'Small round marsupial: round head with round ears, short snout, one big upturned smile and rosy cheeks, pale belly, short tail, tiny forepaws.' },
  // Round 15 blind subject (checked against the 105: not there).
  wombat: { aliases: ['wombat'], body: '#8a7a68', accent: '#d8c8b0', detail: '#4a3a2c', len: .46, depth: .31, leg: .17, head: .25, snout: .035, neck: .03, ear: 'tiny', tail: 'short', marking: 'belly', proportions: 'Barrel marsupial: enormous round rump, coarse grey-brown fur, short powerful legs with digging claws, broad head with a bare nose pad, small round ears, almost no tail.' },
  // Round 16 blind subject (checked against the 105: not there;
  // anteater is brain, the aardvark's donkey ears + pig body +
  // kangaroo tail are its own).
  aardvark: { aliases: ['aardvark'], body: '#b08a72', accent: '#e8d8c4', detail: '#5a4230', len: .54, depth: .29, leg: .24, head: .20, snout: .18, neck: .05, ear: 'pointed', tail: 'thick', marking: 'belly', proportions: 'Arched pig-like back, two very long donkey ears, one long tubular snout with nostrils at the tip, thick tapering tail dragging behind, powerful digging claws on the front feet.' },
  // Round 17 blind subject (checked against the 105: not there;
  // anteater/aardvark are brain, the numbat's white rump bands +
  // bushy tail + termite tongue are its own).
  numbat: { aliases: ['numbat', 'banded anteater'], body: '#a86a42', accent: '#f2e8d4', detail: '#4a3626', len: .44, depth: .25, leg: .17, head: .165, snout: .13, neck: .05, ear: 'tiny', tail: 'bushy', marking: 'belly', proportions: 'Small russet marsupial (round 19: narrow tapered face and small ears, never a bear): long tapered snout with a long sticky tongue for termites, dark eye stripe, five white bands across the rump, very bushy tail plume held UP behind, termite mound at its feet.' },
  // Round 18 blind subject (checked against the 105: not there;
  // hedgehog/porcupine are brain, the echidna's long tube snout +
  // digging claws + no tail are its own).
  echidna: { aliases: ['echidna', 'spiny anteater'], body: '#8a6a4a', accent: '#4a3626', detail: '#3d2c1e', len: .48, depth: .30, leg: .13, head: .17, snout: .20, neck: .02, ear: 'tiny', tail: 'none', marking: 'spines', proportions: 'Low dome of coarse dark spines mixed with fur, one long narrow tube snout with nostrils at the tip and a sticky tongue, tiny eye, short powerful legs with big digging claws, no visible tail, ants at its feet.' },
  // Round 19 blind subject (checked against the 105: not there;
  // zebra/giraffe are brain/105, the okapi's velvet chestnut body
  // + white leg stockings are its own).
  okapi: { aliases: ['okapi'], body: '#6e3a2e', accent: '#f2e8d4', detail: '#3d2c1e', len: .54, depth: .26, leg: .34, head: .19, snout: .11, neck: .15, ear: 'round', tail: 'tuft', marking: 'none', proportions: 'Giraffe cousin in velvet chestnut: long neck, pale face with dark muzzle, big oval ears, two small skin-covered ossicones, white stockings with dark bands on all four legs, white rump stripes, thin tail with a dark tuft.' },
  chameleon: { aliases: ['chameleon'], body: '#5da85f', accent: '#e8c84a', len: .48, depth: .26, leg: .18, head: .20, snout: .08, neck: .03, ear: 'tiny', tail: 'curled', marking: 'none', proportions: 'Perched on a branch: tall casque crest on the head, one turret eye, dorsal crest spikes down an arched back, colour bands, gripping feet, tail curled into a tight spiral.' },
};

interface BirdSpec {
  aliases: string[]; body: string; accent: string; detail?: string;
  view: 'side' | 'front' | 'upright' | 'hanging';
  beak: 'pointed' | 'flat' | 'hooked' | 'small' | 'long' | 'bent' | 'huge' | 'pouch' | 'none';
  tail: 'fan' | 'long' | 'short' | 'up' | 'none';
  crest: 'none' | 'comb' | 'tuft' | 'fan' | 'swept';
  leg: number; neck: number; proportions: string;
}
const BIRDS: Record<string, BirdSpec> = {
  penguin: { aliases: ['penguin'], body: '#33404f', accent: '#e8a83c', view: 'upright', beak: 'small', tail: 'short', crest: 'none', leg: .06, neck: 0, proportions: 'Upright egg body, white belly oval, flipper arms at the sides, orange feet and beak.' },
  owl: { aliases: ['owl'], body: '#8a6a4a', accent: '#e8a83c', view: 'front', beak: 'small', tail: 'short', crest: 'tuft', leg: .08, neck: 0, proportions: 'Front-facing round body, two huge eye discs, ear tufts, heart-shaped face mask, folded wings.' },
  duck: { aliases: ['duck', 'duckling'], body: '#e8c84a', accent: '#d97b36', view: 'side', beak: 'flat', tail: 'up', crest: 'none', leg: .10, neck: .10, proportions: 'Boat body, flat orange bill, wing echo on the flank, tail flicked up.' },
  hen: { aliases: ['hen', 'chicken', 'rooster'], body: '#dfc9a0', accent: '#c84b54', view: 'side', beak: 'pointed', tail: 'fan', crest: 'comb', leg: .16, neck: .12, proportions: 'Round body, red comb and wattle, fanned tail feathers, scratching legs.' },
  parrot: { aliases: ['parrot', 'macaw'], body: '#4d9161', accent: '#e8a83c', view: 'side', beak: 'hooked', tail: 'long', crest: 'swept', leg: .10, neck: .08, proportions: 'Hooked beak, white eye ring, long tail streamers, wing in a second colour.' },
  peacock: { aliases: ['peacock'], body: '#2e6f8e', accent: '#3aa6a0', view: 'side', beak: 'pointed', tail: 'fan', crest: 'fan', leg: .18, neck: .20, proportions: 'Small blue body before an enormous fan of eye-spotted tail feathers, crest of three dots.' },
  flamingo: { aliases: ['flamingo'], body: '#ef9db4', accent: '#d96a8a', view: 'side', beak: 'bent', tail: 'short', crest: 'none', leg: .42, neck: .34, proportions: 'S-curved neck, bent black-tipped beak, one long leg standing, one folded.' },
  ostrich: { aliases: ['ostrich'], body: '#6e625a', accent: '#e8e2d4', view: 'side', beak: 'flat', tail: 'short', crest: 'none', leg: .40, neck: .36, proportions: 'Huge feathered body on two bare long legs, long bare neck, small head.' },
  crow: { aliases: ['crow', 'raven'], body: '#353d4d', accent: '#5a6b7d', view: 'side', beak: 'pointed', tail: 'fan', crest: 'none', leg: .14, neck: .08, proportions: 'All-dark songbird plan, strong pointed beak, fan tail, glossy wing shade.' },
  pigeon: { aliases: ['pigeon', 'dove'], body: '#9aa5b5', accent: '#3aa6a0', view: 'side', beak: 'small', tail: 'fan', crest: 'none', leg: .10, neck: .10, proportions: 'Plump chest, iridescent neck patch, small beak, fan tail with dark band.' },
  // Round 5: toucan's beak IS the subject; bat hangs from a branch
  // (flying pose spreads the scalloped wings).
  toucan: { aliases: ['toucan'], body: '#353d4d', accent: '#e8a83c', view: 'side', beak: 'huge', tail: 'long', crest: 'none', leg: .13, neck: .10, proportions: 'Black body held upright on a perch, white throat bib, and one enormous orange beak longer than the head with a black tip and a pale blue eye ring; squared tail angled down behind, gripping feet.' },
  // Round 8 blind subject (checked against the 105: pelican is not
  // there; the pouch beak IS the subject, like the toucan's beak).
  pelican: { aliases: ['pelican'], body: '#eef0ea', accent: '#e8a83c', detail: '#353d4d', view: 'side', beak: 'pouch', tail: 'short', crest: 'swept', leg: .12, neck: .14, proportions: 'Big white body, thick S-curved neck, one enormous long orange beak with a sagging throat pouch under the lower mandible, black flight feathers on the folded wing, webbed feet.' },
  // Round 9 blind subject (checked against the 105: puffin is not
  // there; the striped triangular beak IS the subject).
  puffin: { aliases: ['puffin'], body: '#353d4d', accent: '#e8763a', detail: '#f2c14e', view: 'upright', beak: 'huge', tail: 'short', crest: 'none', leg: .07, neck: 0, proportions: 'Upright black back and cap, white belly and cheek discs, one huge triangular orange beak with yellow and slate stripes, orange webbed feet.' },
  // Round 10 blind subject (checked against the 105: not there;
  // "kiwi fruit" stays out — bare kiwi is the bird here).
  kiwi: { aliases: ['kiwi bird', 'kiwi'], body: '#8a6a4a', accent: '#5a4230', detail: '#4a3626', view: 'side', beak: 'long', tail: 'none', crest: 'none', leg: .16, neck: .04, proportions: 'Round hair-like brown body with NO visible wings or tail, tiny head low at the front, one very long slightly down-curved bill probing the ground, whisker bristles at the bill base, sturdy pale legs with three toes.' },
  bat: { aliases: ['bat'], body: '#6e5a7d', accent: '#eda9b8', view: 'hanging', beak: 'none', tail: 'short', crest: 'none', leg: .08, neck: 0, proportions: 'Hangs upside down from a branch by its feet, wings folded and wrapped around the body like a cloak, big pointed ears, small fangs; flying pose spreads two scalloped membrane wings.' },
};

interface AquaticSpec {
  aliases: string[]; body: string; accent: string; detail?: string;
  kind: 'mudskipper' | 'nautilus' | 'squid' | 'cuttlefish' | 'seadragon' | 'axolotl' | 'narwhal' | 'frog' | 'turtle' | 'octopus' | 'crab' | 'snail' | 'jellyfish' | 'seahorse' | 'dolphin' | 'shark' | 'crocodile' | 'platypus' | 'walrus';
  proportions: string;
}
const AQUATIC: Record<string, AquaticSpec> = {
  frog: { aliases: ['frog', 'toad'], body: '#5da85f', accent: '#f2e8b8', kind: 'frog', proportions: 'Front squat: wide oval body, eye bumps on top, splayed hind legs, pale belly, wide smile.' },
  turtle: { aliases: ['turtle', 'tortoise'], body: '#4d9161', accent: '#8a6a3d', kind: 'turtle', proportions: 'Domed shell with plate pattern carries the picture; head, four legs and tail emerge below the rim.' },
  octopus: { aliases: ['octopus'], body: '#d97f96', accent: '#b3546e', kind: 'octopus', proportions: 'Round mantle head, eight wavy tentacles with sucker dots, spots, friendly eyes.' },
  crab: { aliases: ['crab'], body: '#d95f43', accent: '#f2a56b', kind: 'crab', proportions: 'Wide shell, two big claws raised, three walking legs a side, eyes on stalks.' },
  snail: { aliases: ['snail'], body: '#e8c98a', accent: '#b3543d', kind: 'snail', proportions: 'Spiral shell is the hero circle; soft foot body slides out front, two eye stalks.' },
  jellyfish: { aliases: ['jellyfish'], body: '#a58fd0', accent: '#cf7299', kind: 'jellyfish', proportions: 'Translucent-feeling dome with spots, oral arms and thin tentacles trailing in waves.' },
  seahorse: { aliases: ['seahorse'], body: '#e8a83c', accent: '#c4742e', kind: 'seahorse', proportions: 'S-curved body, tube snout, coronet crest, dorsal fin, belly ridges, tail curled forward.' },
  dolphin: { aliases: ['dolphin'], body: '#5a93b8', accent: '#dceef5', kind: 'dolphin', proportions: 'Streamlined arc body, beak, dorsal fin, flippers, forked fluke, pale belly.' },
  shark: { aliases: ['shark'], body: '#7d94a8', accent: '#eef2f2', kind: 'shark', proportions: 'Torpedo body, triangular dorsal fin, gill slits, toothy grin, asymmetric tail fin.' },
  // Round 8 blind subject (checked against the 105: not there).
  platypus: { aliases: ['platypus'], body: '#7a5233', accent: '#5a6b7d', detail: '#4a3626', kind: 'platypus', proportions: 'Low sleek brown body on short legs with webbed feet, one broad flat grey duck bill, tiny eye and ear hole, and a wide flat beaver paddle tail dragging behind; reeds at the bank.' },
  // Round 9 blind subject (checked against the 105: walrus is not there).
  walrus: { aliases: ['walrus'], body: '#a9714b', accent: '#e8dcc0', detail: '#6e4a2a', kind: 'walrus', proportions: 'Enormous wrinkled brown body hauled out on ice, whiskered square muzzle, two long ivory tusks hanging straight down, small eyes, front flippers planted, hind flippers fanned behind.' },
  // Round 12 blind subject (checked against the 105: whale is
  // there, the narwhal's spiral tusk is its own subject).
  narwhal: { aliases: ['narwhal'], body: '#8fb4c4', accent: '#e8f0ee', detail: '#4a6a7a', kind: 'narwhal', proportions: 'Rounded mottled whale body with no dorsal fin, small rounded flippers, notched tail fluke, and one enormous straight spiral ivory tusk jutting from the forehead; ice floes and bubbles around it.' },
  // Round 13 blind subject (checked against the 105: not there).
  axolotl: { aliases: ['axolotl'], body: '#f2b8c6', accent: '#d96a8a', detail: '#8a4a5e', kind: 'axolotl', proportions: 'Pale pink aquatic salamander: wide flat head with a gentle smile and tiny eyes, three feathery external gill stalks fanning from each side of the head, slim body, four small limbs with toes, long tail with a translucent fin fringe; bubbles and weed around it.' },
  crocodile: { aliases: ['crocodile', 'alligator', 'gharial'], body: '#5f8a52', accent: '#e8e0b8', kind: 'crocodile', proportions: 'Long low armoured body, tapering tail with ridge scutes, long toothy snout, eyes and nostrils raised on top, four short splayed legs.' },
  // Round 15 blind subject (seahorse is brain; the leafy
  // seadragon's leaf appendages are its own subject).
  // Round 16 blind subject (checked against the 105: not there;
  // octopus is brain, the cuttlefish's fin fringe + W pupil are
  // its own).
  cuttlefish: { aliases: ['cuttlefish'], body: '#c98a5e', accent: '#8a5a3d', detail: '#4a3626', kind: 'cuttlefish', proportions: 'Broad flattened oval mantle edged all round by a wavy fin fringe, big eye with a W-shaped pupil, eight short arms and two longer tentacles at the front, white square patches and stripes over the back.' },
  // Round 17 blind subject (checked against the 105: not there;
  // octopus/cuttlefish are brain, the squid's torpedo mantle +
  // triangular fins + tentacle clubs are its own).
  // Round 18 blind subject (checked against the 105: not there;
  // snail is brain, the nautilus spiral chambered shell + many
  // short tentacles are its own).
  // Round 19 blind subject (checked against the 105: not there;
  // frog is brain, the mudskipper's eye stalks + arm fins are its own).
  mudskipper: { aliases: ['mudskipper', 'mud skipper'], body: '#8a8a5a', accent: '#3aa6a0', detail: '#4a4a2c', kind: 'mudskipper', proportions: 'Amphibious fish propped on a mudflat on two muscular pectoral-fin arms, two bulging eyes on stalks on top of the blunt head, tall sail-like dorsal fin with teal spots, speckled olive body tapering to a tail fin, puddle and mud cracks around it.' },
  nautilus: { aliases: ['nautilus', 'chambered nautilus'], body: '#e8dcc0', accent: '#b3543d', detail: '#6e3a2a', kind: 'nautilus', proportions: 'One enormous spiral shell banded in chestnut stripes over cream, chamber lines curving to the centre, a soft hood and head at the opening with one big eye and a crown of many short tentacles, bubbles and weed around it.' },
  squid: { aliases: ['squid'], body: '#d98a7a', accent: '#8a4a5e', detail: '#5a2e3e', kind: 'squid', proportions: 'Torpedo mantle pointed at the rear with two triangular fins, big round eye, eight arms and two long tentacles ending in clubs, speckled skin, ink cloud when it jets.' },
  'leafy seadragon': { aliases: ['leafy seadragon', 'leafy sea dragon', 'seadragon', 'sea dragon'], body: '#c2a84a', accent: '#4d9161', detail: '#5a4a2c', kind: 'seadragon', proportions: 'Olive-gold seahorse cousin drifting upright: long tube snout, coronet, and leaf-shaped appendages sprouting from head, back, belly and curled tail like drifting seaweed; banded body, translucent fins.' },
};

interface ObjectSpec {
  aliases: string[]; body: string; accent: string; detail?: string;
  kind: 'hurdygurdy' | 'grainsilo' | 'concertina' | 'watertower' | 'harmonica' | 'roundhouse' | 'ukulele' | 'yurt' | 'mandolin' | 'teepee' | 'banjo' | 'carousel' | 'igloo' | 'harp' | 'accordion' | 'greenhouse' | 'violin' | 'dutchwindmill' | 'saxophone' | 'watermill' | 'grandfatherclock' | 'wheelbarrow' | 'ferriswheel' | 'umbrella' | 'bicycle' | 'guitar' | 'chair' | 'lamp' | 'teapot' | 'mug' | 'backpack' | 'cap' | 'sneaker' | 'kite' | 'tent' | 'candle' | 'gift' | 'bucket' | 'basket' | 'broom' | 'scissors' | 'bottle' | 'ladder' | 'sewingmachine' | 'typewriter' | 'gramophone' | 'lantern' | 'wateringcan' | 'trafficlight' | 'parachute';
  proportions: string;
}
const OBJECTS: Record<string, ObjectSpec> = {
  umbrella: { aliases: ['umbrella'], body: '#c84b54', accent: '#f6eedd', kind: 'umbrella', proportions: 'Scalloped canopy of alternating panels, centre shaft, J-hook handle, ferrule tip.' },
  bicycle: { aliases: ['bicycle', 'bike', 'cycle'], body: '#398f91', accent: '#353d4d', kind: 'bicycle', proportions: 'Two equal wheels with spokes, diamond frame, saddle, swept handlebar, pedals and chain ring.' },
  guitar: { aliases: ['guitar'], body: '#c98d54', accent: '#6e4a2a', kind: 'guitar', proportions: 'Figure-eight body, round sound hole with rosette, fretted neck, headstock, six strings.' },
  chair: { aliases: ['chair', 'armchair'], body: '#7d9bb5', accent: '#f2e3c2', kind: 'chair', proportions: 'High back with cushion panel, seat cushion, two front legs, side arm curve.' },
  lamp: { aliases: ['lamp', 'table lamp', 'desk lamp'], body: '#e8a83c', accent: '#f6e7c8', kind: 'lamp', proportions: 'Trapezoid shade with warm inner glow, stem, disc base, pull cord.' },
  teapot: { aliases: ['teapot', 'kettle'], body: '#398f91', accent: '#f6eedd', kind: 'teapot', proportions: 'Round belly, S-spout, C-handle, lid knob, steam curls, foot ring.' },
  mug: { aliases: ['mug', 'cup of tea', 'coffee cup', 'tea cup'], body: '#cf7299', accent: '#f6eedd', kind: 'mug', proportions: 'Tapered cup, ear handle, saucer ellipse, steam curls, heart motif.' },
  backpack: { aliases: ['backpack', 'school bag', 'rucksack'], body: '#4d9161', accent: '#e8a83c', kind: 'backpack', proportions: 'Rounded body, top flap with buckles, front pocket, side straps, carry handle.' },
  cap: { aliases: ['cap', 'hat'], body: '#4379c8', accent: '#f6eedd', kind: 'cap', proportions: 'Domed crown of stitched panels, curved brim, top button.' },
  sneaker: { aliases: ['sneaker', 'shoe', 'trainer'], body: '#c84b54', accent: '#f6eedd', detail: '#353d4d', kind: 'sneaker', proportions: 'Side profile: thick sole, toe cap, lace rows, heel tab, swoosh-like side panel.' },
  kite: { aliases: ['kite'], body: '#e8a83c', accent: '#c84b54', kind: 'kite', proportions: 'Diamond of four colour panels, cross spars, bow tail trailing, string curve.' },
  tent: { aliases: ['tent', 'camping tent'], body: '#da8946', accent: '#7e4a2e', kind: 'tent', proportions: 'A-frame triangle, door flap opening, ridge flag, guy ropes and pegs, ground line.' },
  candle: { aliases: ['candle'], body: '#f2e3c2', accent: '#e8a33d', kind: 'candle', proportions: 'Wax column with drips, layered flame with glow halo, holder dish.' },
  gift: { aliases: ['gift box', 'present', 'gift'], body: '#8c61b7', accent: '#e8a83c', kind: 'gift', proportions: 'Box with lid overhang, ribbon cross, two-loop bow on top.' },
  bucket: { aliases: ['bucket', 'pail'], body: '#4379c8', accent: '#a4b5bd', kind: 'bucket', proportions: 'Tapered bucket, rim band, arched handle, water surface ellipse.' },
  basket: { aliases: ['basket'], body: '#c98d54', accent: '#8a5f3d', kind: 'basket', proportions: 'Woven trapezoid with horizontal bands, arched handle, rim.' },
  broom: { aliases: ['broom'], body: '#d3a83c', accent: '#8a5f3d', kind: 'broom', proportions: 'Long handle, bound straw fan with strand lines, hanging loop.' },
  scissors: { aliases: ['scissors'], body: '#a4b5bd', accent: '#c84b54', kind: 'scissors', proportions: 'Two crossed blades, pivot screw, two finger rings.' },
  bottle: { aliases: ['bottle', 'water bottle'], body: '#3aa6a0', accent: '#f6eedd', kind: 'bottle', proportions: 'Shouldered bottle, cap, label band, highlight stripe, water line.' },
  ladder: { aliases: ['ladder'], body: '#c98d54', accent: '#8a5f3d', kind: 'ladder', proportions: 'Two rails converging slightly, five rungs, side shadow.' },
  'sewing machine': { aliases: ['sewing machine'], body: '#7d9bb5', accent: '#c84b54', detail: '#4a4238', kind: 'sewingmachine', proportions: 'Flat base with fabric under the needle, pillar rising to a horizontal arm, needle bar and presser foot at the left head, thread spool on top, big handwheel on the right (symbol only, no text).' },
  // Round 8 blind subjects (checked against the 105: neither is
  // there; lamp is brain, lantern is its own caged-flame subject).
  gramophone: { aliases: ['gramophone', 'phonograph'], body: '#8a5f3d', accent: '#c7a05b', detail: '#353d4d', kind: 'gramophone', proportions: 'Wooden box base with a turntable record and label, tonearm reaching to the disc, one enormous flared brass horn rising behind on a support arm, winding crank on the side (symbol only, no text).' },
  lantern: { aliases: ['lantern', 'hurricane lantern', 'oil lantern'], body: '#c84b54', accent: '#f2c14e', detail: '#353d4d', kind: 'lantern', proportions: 'Arched carry handle over a vented cap, glass chamber with a warm flame and glow inside cage bars, fuel tank base with a wick knob.' },
  // Round 9 blind subjects (checked against the 105: none is there;
  // "light bulb" is 105 but a traffic light is its own subject, and
  // the watering can must win over the bucket it resembles).
  'watering can': { aliases: ['watering can', 'watering pot'], body: '#4d9161', accent: '#398f91', detail: '#353d4d', kind: 'wateringcan', proportions: 'Round tank body, one long spout angled down ending in a rose head sprinkling drops, arched top handle and rear grip handle, filler opening on top.' },
  'traffic light': { aliases: ['traffic light', 'traffic signal', 'stoplight'], body: '#353d4d', accent: '#c84b54', detail: '#5a6b7d', kind: 'trafficlight', proportions: 'Tall pole on a base, one vertical black signal box with three hooded lamps stacked red over amber over green, the green lit with a glow (symbol only, no text).' },
  parachute: { aliases: ['parachute'], body: '#e8763a', accent: '#f6eedd', detail: '#353d4d', kind: 'parachute', proportions: 'Enormous segmented dome canopy in alternating panels, suspension lines converging to a harness seat with straps, small vent hole at the crown, drifting cloud wisps.' },
  // Round 10 blind subjects (checked against the 105: wall clock
  // is 105 but a grandfather clock is its own tall case subject;
  // neither wheelbarrow nor Ferris wheel is there).
  'grandfather clock': { aliases: ['grandfather clock', 'longcase clock'], body: '#8a5f3d', accent: '#e8c84a', detail: '#4a3626', kind: 'grandfatherclock', proportions: 'Tall wooden longcase: arched hood with a round cream dial and two hands, glass door below showing a swinging brass pendulum disc and two hanging weights, plinth base with bracket feet (symbol only, no text).' },
  wheelbarrow: { aliases: ['wheelbarrow', 'wheel barrow'], body: '#4d9161', accent: '#8a5f3d', detail: '#353d4d', kind: 'wheelbarrow', proportions: 'Deep tapered tray heaped with soil and one leafy plant, one big spoked wheel at the front, two legs and two long handles trailing behind.' },
  'ferris wheel': { aliases: ['ferris wheel', 'big wheel', 'observation wheel'], body: '#c84b54', accent: '#e8a83c', detail: '#353d4d', kind: 'ferriswheel', proportions: 'One enormous rim ring with spokes to a hub, eight colourful cabins hanging upright around the rim, A-frame support legs planted wide (symbol only, no text).' },
  // Round 11 blind subjects (checked against the 105: neither is
  // there; windmill IS there as the wind-turbine alias, so it is
  // NOT duplicated here — the watermill is its own subject).
  saxophone: { aliases: ['saxophone', 'sax'], body: '#d9a83c', accent: '#b37f26', detail: '#5a4230', kind: 'saxophone', proportions: 'Golden J-curved body: narrow neck with a black mouthpiece at the top, pearl key buttons down the straight tube, one enormous flared bell facing forward at the bottom curve, bow guard and thumb hook (symbol only, no text).' },
  watermill: { aliases: ['watermill', 'water mill', 'mill house'], body: '#e8dcc0', accent: '#8a5f3d', detail: '#4a3626', kind: 'watermill', proportions: 'Stone mill house with a pitched roof and one window, one enormous spoked waterwheel on its side dipping into a stream with ripples, axle into the wall, door and chimney (symbol only, no text).' },
  // Round 12 blind subjects (checked against the 105: guitar is
  // brain, violin is not there; windmill IS there as the
  // wind-turbine alias, so the DUTCH windmill — tapered tower,
  // lattice sails, cap — is a separate subject and bare
  // "windmill" still draws the 105 turbine, never this).
  violin: { aliases: ['violin', 'fiddle'], body: '#b85c2e', accent: '#7a3a1a', detail: '#3d2c1e', kind: 'violin', proportions: 'Hourglass-waisted amber body with C-bout corners, two f-holes, arched bridge and tailpiece, ebony fingerboard up a long neck to a carved scroll with four pegs, four strings, and the bow resting diagonally across with its pale horsehair (symbol only, no text).' },
  'dutch windmill': { aliases: ['dutch windmill', 'traditional windmill', 'old windmill', 'stone windmill'], body: '#e8dcc0', accent: '#8a5f3d', detail: '#4a3626', kind: 'dutchwindmill', proportions: 'Tapered stone tower widening to the base, thatched cap, four enormous lattice sails in an X from the cap hub, small windows up the tower, arched door, tail pole with a ladder wheel behind, tulips at the foot (symbol only, no text).' },
  // Round 13 blind subjects (checked against the 105: none of
  // harp/accordion/greenhouse is there; guitar is brain, the
  // harp's pillar-and-strings triangle is its own).
  harp: { aliases: ['harp'], body: '#c7a05b', accent: '#8a5f3d', detail: '#4a3626', kind: 'harp', proportions: 'Golden triangular frame: straight pillar on the left, gracefully curved neck sweeping down to a diagonal soundboard, many parallel strings fanning between neck and soundboard, carved capital, pedal base (symbol only, no text).' },
  accordion: { aliases: ['accordion', 'squeezebox'], body: '#c84b54', accent: '#f2e3c2', detail: '#353d4d', kind: 'accordion', proportions: 'Two decorated end boxes joined by pleated bellows stretched between them, piano keyboard down the right box, bass buttons on the left, grille pattern and straps (symbol only, no text).' },
  greenhouse: { aliases: ['greenhouse', 'glasshouse'], body: '#bfe0ea', accent: '#4d9161', detail: '#2e5d38', kind: 'greenhouse', proportions: 'Glass house: pitched glazed roof with a finial, white frame mullions over pale glass panes, arched door, potted plants and a small tree visible inside, brick base (symbol only, no text).' },
  // Round 14 blind subjects (checked against the 105: none is
  // there; guitar is brain, the banjo's drum body is its own;
  // ferris wheel is brain, the carousel's horses are its own).
  banjo: { aliases: ['banjo'], body: '#c98d54', accent: '#f6f2e6', detail: '#4a3626', kind: 'banjo', proportions: 'Round drum body with a pale membrane head, tension hooks around the rim, long fretted neck to a headstock with pegs, five strings over a small bridge, armrest (symbol only, no text).' },
  carousel: { aliases: ['carousel', 'merry-go-round', 'merry go round'], body: '#c84b54', accent: '#e8a83c', detail: '#353d4d', kind: 'carousel', proportions: 'Striped conical canopy with scalloped valance and finial, centre column with mirror panels, brass poles carrying galloping horses with saddles and manes, round platform (symbol only, no text).' },
  igloo: { aliases: ['igloo'], body: '#eef4f8', accent: '#bfe0ea', detail: '#7fa8bc', kind: 'igloo', proportions: 'Snow-block dome of staggered brick courses with a cap block, arched entrance tunnel in front, warm light glowing from the doorway, snow ground with drifts.' },
  // Round 15 blind subjects (checked against the 105: neither
  // is there; guitar/banjo are brain, the mandolin's teardrop
  // bowl is its own; tent is brain, the teepee's poles are its own).
  mandolin: { aliases: ['mandolin'], body: '#a85a2e', accent: '#f2e3c2', detail: '#3d2c1e', kind: 'mandolin', proportions: 'Teardrop bowl body with ribbed round back, oval soundhole with a pale pickguard, short fretted neck to a curled headstock with eight tuning pegs, four paired strings over a small bridge (symbol only, no text).' },
  teepee: { aliases: ['teepee', 'tipi', 'tepee'], body: '#e8dcc0', accent: '#b3543d', detail: '#6e5138', kind: 'teepee', proportions: 'Tall hide cone with long poles crossing above the apex, smoke flaps, a triangular door flap with warm fire glow, painted band and triangles around the skirt, grass at the foot.' },
  // Round 16 blind subjects (checked against the 105: neither is
  // there; guitar/mandolin are brain, the ukulele's small body +
  // four strings are its own; tent/teepee are brain, the yurt's
  // lattice wall + crown ring are its own).
  ukulele: { aliases: ['ukulele', 'uke'], body: '#c98d54', accent: '#f2e3c2', detail: '#4a3626', kind: 'ukulele', proportions: 'Small figure-eight body, round soundhole with a pale rosette, short fretted neck, headstock with four tuning pegs, four strings over a small bridge (symbol only, no text).' },
  yurt: { aliases: ['yurt', 'ger'], body: '#e8e0cc', accent: '#c84b54', detail: '#6e5138', kind: 'yurt', proportions: 'Round felt dwelling: cylindrical lattice wall with red tension bands, shallow conical roof, wooden crown ring at the apex with roof poles radiating down, painted orange door, chimney smoke.' },
  // Round 17 blind subjects (checked against the 105: neither is
  // there; saxophone is brain, the harmonica's hole comb is its
  // own; house is 105, the railway roundhouse fan is its own).
  // Round 18 blind subjects (checked against the 105: neither is
  // there; accordion is brain, the concertina's hexagonal ends +
  // buttons both sides are its own; lighthouse is 105, the water
  // tower's tank on legs is its own).
  // Round 19 blind subjects (checked against the 105: neither is
  // there; guitar is brain, the hurdy-gurdy's wheel + crank are its
  // own; a farm silo prop is 105 scenery, the grain silo is its own).
  'hurdy-gurdy': { aliases: ['hurdy-gurdy', 'hurdy gurdy'], body: '#a86a34', accent: '#e8c84a', detail: '#4a3626', kind: 'hurdygurdy', proportions: 'Pear-shaped wooden body with a round wheel cover, a long keybox of tangent keys along the top, strings running to a pegbox, drone strings beside them, and a crank handle at the tail end that turns the wheel (symbol only, no text).' },
  'grain silo': { aliases: ['grain silo'], body: '#b9c8d2', accent: '#c84b54', detail: '#4a4238', kind: 'grainsilo', proportions: 'One very tall corrugated steel cylinder standing on the ground (never a water tower on legs), domed cap roof, vertical seam ribs and horizontal bands, a ladder up the side, a fill pipe and a chute pouring grain onto a pile, fence at the foot (symbol only, no text).' },
  concertina: { aliases: ['concertina'], body: '#7e3542', accent: '#e8c84a', detail: '#353d4d', kind: 'concertina', proportions: 'Two hexagonal wooden end boxes with fretwork grilles and rows of pearl buttons on BOTH ends (no piano keyboard), pleated bellows stretched between them, hand straps (symbol only, no text).' },
  'water tower': { aliases: ['water tower', 'watertower'], body: '#7d9bb5', accent: '#c84b54', detail: '#4a4238', kind: 'watertower', proportions: 'One enormous riveted tank with a conical roof and finial, raised on four splayed steel legs with cross bracing, a ladder up one leg, a fat down pipe from the tank belly, grass and a fence at the foot (symbol only, no text).' },
  harmonica: { aliases: ['harmonica', 'mouth organ'], body: '#c7a05b', accent: '#8a5f3d', detail: '#353d4d', kind: 'harmonica', proportions: 'Long rounded cover plates top and bottom, a comb of ten square holes along the front edge, end screws, engraved cover lines (symbol only, no text).' },
  roundhouse: { aliases: ['roundhouse', 'railway roundhouse', 'engine roundhouse'], body: '#b85c4a', accent: '#5a6b7d', detail: '#3d2c1e', kind: 'roundhouse', proportions: 'Semicircular railway shed: fan of arched stall doors under a shallow conical roof, tracks fanning out to a round turntable in front, chimney with smoke (symbol only, no text).' },
  typewriter: { aliases: ['typewriter'], body: '#5a6b7d', accent: '#f2e3c2', detail: '#353d4d', kind: 'typewriter', proportions: 'Wedge body with three rows of round keys and a long space bar, carriage roller with end knobs across the top, one sheet of paper rising behind it with quiet ruled lines (no text).' },
};

interface PlantFoodSpec {
  aliases: string[]; body: string; accent: string; detail?: string;
  kind: 'mushroom' | 'cactus' | 'flower' | 'sunflower' | 'apple' | 'banana' | 'mango' | 'pineapple' | 'grapes' | 'strawberry' | 'icecream' | 'cupcake' | 'watermelon' | 'pumpkin' | 'corn' | 'coconut' | 'broccoli' | 'cauliflower' | 'eggplant';
  proportions: string;
}
const PLANT_FOOD: Record<string, PlantFoodSpec> = {
  mushroom: { aliases: ['mushroom', 'toadstool'], body: '#c84b54', accent: '#f6eedd', kind: 'mushroom', proportions: 'Domed spotted cap wider than the stem, gill band, grass tufts at the base.' },
  cactus: { aliases: ['cactus'], body: '#4d9161', accent: '#cf7299', kind: 'cactus', proportions: 'Ribbed column with two elbow arms, spine dots, flower on top, terracotta pot.' },
  flower: { aliases: ['flower', 'tulip', 'rose'], body: '#cf7299', accent: '#e8a83c', kind: 'flower', proportions: 'Six rounded petals around a seed centre, curved stem, two leaves.' },
  sunflower: { aliases: ['sunflower'], body: '#e8a83c', accent: '#6e4a2a', kind: 'sunflower', proportions: 'Many pointed petals around a dark seed disc, tall stem, broad leaves.' },
  apple: { aliases: ['apple'], body: '#c84b54', accent: '#4d9161', kind: 'apple', proportions: 'Twin-lobed round body, stem, leaf, highlight crescent.' },
  banana: { aliases: ['banana', 'bananas'], body: '#e8c84a', accent: '#b89a2e', kind: 'banana', proportions: 'Curved crescent bunch of three, ridge lines, stem crown.' },
  mango: { aliases: ['mango'], body: '#eda83c', accent: '#d96a43', kind: 'mango', proportions: 'Kidney-oval body with blush cheek, stem, leaf.' },
  pineapple: { aliases: ['pineapple'], body: '#e8b83c', accent: '#4d9161', kind: 'pineapple', proportions: 'Oval body with diamond cross-hatch, spiky leaf crown.' },
  grapes: { aliases: ['grapes', 'grape bunch'], body: '#7a4a9e', accent: '#4d9161', kind: 'grapes', proportions: 'Triangle cluster of overlapping circles, stem and leaf, highlight dots.' },
  strawberry: { aliases: ['strawberry'], body: '#d94a5a', accent: '#4d9161', kind: 'strawberry', proportions: 'Heart-cone body, seed dots, leafy calyx star on top.' },
  icecream: { aliases: ['ice cream', 'icecream', 'ice cream cone'], body: '#cf7299', accent: '#c98d54', kind: 'icecream', proportions: 'Two scoops with drip edge on a cross-hatched cone, cherry on top.' },
  cupcake: { aliases: ['cupcake', 'muffin'], body: '#f2a9c4', accent: '#c84b54', kind: 'cupcake', proportions: 'Swirled frosting tiers, pleated wrapper, cherry and sprinkles.' },
  watermelon: { aliases: ['watermelon'], body: '#4d9161', accent: '#e85a6e', kind: 'watermelon', proportions: 'Half-moon slice: green rind bands, red flesh, seed teardrops.' },
  pumpkin: { aliases: ['pumpkin'], body: '#e07f36', accent: '#4d9161', kind: 'pumpkin', proportions: 'Wide ribbed globe wider than tall, lobes converging at a curved green stem, one leaf and a curling vine tendril at the base.' },
  // Round 8 blind subjects (checked against the 105: neither is
  // there; coconut only appears as a palm-tree prop there).
  coconut: { aliases: ['coconut'], body: '#7a5233', accent: '#4d9161', detail: '#4a3626', kind: 'coconut', proportions: 'Round brown husk nut with fibre strokes and three dark eyes at the crown, one cut half beside it showing the white flesh ring, a green palm frond behind.' },
  broccoli: { aliases: ['broccoli'], body: '#3e7d4a', accent: '#a8c686', detail: '#2e5d38', kind: 'broccoli', proportions: 'Thick pale stalk branching into arms under one dense dark-green canopy of clustered florets, lighter floret buds dotted over the crown, two leaves at the base.' },
  // Round 9 blind subject (broccoli is brain, cauliflower is not;
  // same family, opposite palette: pale curd, green wrapper leaves).
  cauliflower: { aliases: ['cauliflower'], body: '#f2ecd8', accent: '#4d9161', detail: '#d8cdb2', kind: 'cauliflower', proportions: 'Dense pale-cream curd of clustered lobes, two big green wrapper leaves cupping it from below and up both sides, short stalk at the base.' },
  // Round 10 blind subject (checked against the 105: not there).
  eggplant: { aliases: ['eggplant', 'aubergine', 'brinjal'], body: '#6e3a7d', accent: '#4d9161', detail: '#4a2a5e', kind: 'eggplant', proportions: 'Glossy deep-purple teardrop body swelling to a round base, green star calyx cap gripping the top under a curved stem, one long highlight crescent down the flank.' },
  corn: { aliases: ['corn', 'corn cob', 'maize'], body: '#e8c84a', accent: '#4d9161', kind: 'corn', proportions: 'Golden cob of kernel rows in a staggered grid, green husk leaves peeling down both sides, pale silk strands at the tip.' },
};

interface InsectSpec {
  aliases: string[]; body: string; accent: string; detail?: string;
  kind: 'spider' | 'ant' | 'ladybug' | 'dragonfly';
  proportions: string;
}
const INSECTS: Record<string, InsectSpec> = {
  spider: { aliases: ['spider'], body: '#5a4a6e', accent: '#e8a83c', kind: 'spider', proportions: 'Round abdomen behind a smaller head-thorax, eight bent jointed legs (four a side), two big eyes with small ones beside, web threads behind.' },
  ant: { aliases: ['ant'], body: '#8a4a2e', accent: '#5a2e1a', kind: 'ant', proportions: 'Three bead segments (head, thorax, big abdomen), six jointed legs, elbowed antennae, mandibles, a leaf carried overhead.' },
  ladybug: { aliases: ['ladybug', 'ladybird'], body: '#d94a4a', accent: '#353d4d', kind: 'ladybug', proportions: 'Domed round shell split down the middle, black spots, black head with white eye patches, six short legs, antennae.' },
  dragonfly: { aliases: ['dragonfly'], body: '#3aa6a0', accent: '#a8d8e8', kind: 'dragonfly', proportions: 'Long segmented needle abdomen, two pairs of long translucent wings held out sideways, huge compound eyes wrapping the head.' },
};

interface VehicleSpec {
  aliases: string[]; body: string; accent: string; detail?: string;
  kind: 'snowgroomer' | 'hovercraft' | 'combineharvester' | 'jetski' | 'motorgrader' | 'snowmobile' | 'asphaltpaver' | 'gokart' | 'concretepump' | 'bumpercar' | 'towtruck' | 'dumptruck' | 'snowplow' | 'cablecar' | 'roadroller' | 'airship' | 'bulldozer' | 'bus' | 'helicopter' | 'truck' | 'scooter' | 'ambulance' | 'tractor' | 'firetruck' | 'policecar' | 'icecreamvan' | 'cementmixer' | 'excavator' | 'hotdogcart' | 'garbagetruck' | 'cranetruck' | 'forklift';
  proportions: string;
}
const VEHICLES: Record<string, VehicleSpec> = {
  bus: { aliases: ['bus', 'school bus'], body: '#e8a83c', accent: '#4379c8', kind: 'bus', proportions: 'Long rounded box body, window band with separate panes, folding door, two wheels in arches, headlights, route stripe.' },
  helicopter: { aliases: ['helicopter', 'chopper'], body: '#c84b54', accent: '#a8d8e8', kind: 'helicopter', proportions: 'Egg cabin with big glass bubble, long tail boom with tail rotor, main rotor blades above, skid landing gear.' },
  truck: { aliases: ['truck', 'lorry', 'pickup truck'], body: '#4379c8', accent: '#e8a83c', kind: 'truck', proportions: 'Cab with windshield and door, open cargo bed with crates, two big wheels in arches, headlight and bumper.' },
  scooter: { aliases: ['scooter', 'vespa', 'moped'], body: '#398f91', accent: '#f6eedd', detail: '#4a3626', kind: 'scooter', proportions: 'Step-through profile: curved front leg shield, flat floorboard, long seat over a rounded rear cowl, handlebar with mirror and round headlamp, two small wheels.' },
  ambulance: { aliases: ['ambulance'], body: '#d3e0e4', accent: '#c84b54', detail: '#353d4d', kind: 'ambulance', proportions: 'White van body, cab windshield, red stripe and red cross on the flank (symbol only, no text), roof siren lights, two wheels in arches.' },
  tractor: { aliases: ['tractor'], body: '#4d9161', accent: '#e8c84a', detail: '#353d4d', kind: 'tractor', proportions: 'One huge rear wheel and one small front wheel, long hood with grille and headlights, glass cab, vertical exhaust stack, rear fender over the big wheel.' },
  'fire truck': { aliases: ['fire truck', 'fire engine', 'firetruck'], body: '#c84b54', accent: '#f2e3c2', detail: '#353d4d', kind: 'firetruck', proportions: 'Long red body, cab with big windshield, silver ladder on the roof, shuttered side compartments, hose reel, cream stripe, roof siren lights, two wheels in arches (symbol only, no text).' },
  // Round 5 (ice cream alone is a plant-food subject; the van is a
  // vehicle and must win the longer alias, never draw a cone).
  'police car': { aliases: ['police car', 'police vehicle'], body: '#eef0ea', accent: '#2c4066', detail: '#353d4d', kind: 'policecar', proportions: 'Sedan profile in white with a navy stripe, red-and-blue light bar on the roof, star badge on the door, two wheels in arches (symbol only, no text).' },
  'ice cream van': { aliases: ['ice cream van', 'icecream van', 'ice cream truck'], body: '#f2e3c2', accent: '#cf7299', detail: '#353d4d', kind: 'icecreamvan', proportions: 'Box van with cab nose, open serving hatch under a striped awning, one giant ice cream cone on the roof, pink stripe, two wheels in arches (symbol only, no text).' },
  // Round 6 (truck is brain, cement mixer/excavator are not; the hot
  // dog cart must win its full name, never draw a dog).
  'cement mixer': { aliases: ['cement mixer', 'cement mixer truck', 'concrete mixer'], body: '#e8a83c', accent: '#4379c8', detail: '#353d4d', kind: 'cementmixer', proportions: 'Cab in front, one enormous tilted rotating drum behind with a spiral stripe and chute at the rear, support frame, two wheels in arches (symbol only, no text).' },
  excavator: { aliases: ['excavator', 'digger'], body: '#e8a83c', accent: '#353d4d', detail: '#4a4238', kind: 'excavator', proportions: 'Caterpillar tracks, rotating cab house with glass, two-part boom and stick ending in a toothed bucket digging a dirt pile (symbol only, no text).' },
  'hot dog cart': { aliases: ['hot dog cart', 'hotdog cart', 'hot dog stand'], body: '#c84b54', accent: '#f2e3c2', detail: '#4a3626', kind: 'hotdogcart', proportions: 'Street cart on two big spoked wheels with a push handle, striped umbrella over a glass case, one giant hot dog sign on top (symbol only, no text).' },
  // Round 8 blind subject (checked against the 105: truck is brain,
  // crane truck is not; bare "crane" stays the bird, never a truck).
  'crane truck': { aliases: ['crane truck', 'mobile crane', 'crane lorry'], body: '#e8a83c', accent: '#4379c8', detail: '#353d4d', kind: 'cranetruck', proportions: 'Cab in front, flatbed behind with a rotating pedestal, one long telescopic boom angled up over the bed, cable and hook lifting a crate, outrigger legs planted, two wheels in arches (symbol only, no text).' },
  // Round 9 blind subject (checked against the 105: not there).
  forklift: { aliases: ['forklift', 'fork lift', 'forklift truck'], body: '#e8a83c', accent: '#353d4d', detail: '#4a4238', kind: 'forklift', proportions: 'Compact body with rounded counterweight rear, open overhead guard frame over the seat, tall mast at the front with two flat forks carrying a crate, big front wheel and small rear wheel (symbol only, no text).' },
  // Round 10 blind subject (checked against the 105: not there;
  // excavator is brain, the bulldozer's blade is its own subject).
  bulldozer: { aliases: ['bulldozer', 'dozer'], body: '#e8a83c', accent: '#353d4d', detail: '#4a4238', kind: 'bulldozer', proportions: 'Caterpillar tracks with road wheels, glass cab with exhaust stack, one enormous curved blade at the front on push arms shoving a dirt mound, ripper claw at the rear (symbol only, no text).' },
  // Round 11 blind subjects (checked against the 105: neither is
  // there; airplane/balloon are 105, the airship is its own).
  'road roller': { aliases: ['road roller', 'steamroller', 'steam roller'], body: '#e8a83c', accent: '#4379c8', detail: '#353d4d', kind: 'roadroller', proportions: 'One enormous smooth steel drum at the front flattening fresh asphalt, cab with glass behind it, smaller rear wheels, exhaust stack and beacon (symbol only, no text).' },
  airship: { aliases: ['airship', 'blimp', 'zeppelin', 'dirigible'], body: '#c84b54', accent: '#f2e3c2', detail: '#353d4d', kind: 'airship', proportions: 'Enormous elongated balloon envelope with panel seams and a cream stripe, tail fins in a cross at the rear, small gondola cabin with windows slung underneath on struts, propellers at its sides.' },
  // Round 12 blind subjects (checked against the 105: truck/car
  // are brain/105, neither the snowplow's angled blade nor the
  // cable car's hanging cabin is there).
  snowplow: { aliases: ['snowplow', 'snow plow', 'snowplough', 'snow plough'], body: '#e8763a', accent: '#4379c8', detail: '#353d4d', kind: 'snowplow', proportions: 'Heavy truck cab and dump bed with a salt spreader, one enormous angled steel blade at the front shoving a curling wave of snow to the side, roof beacon, chained wheels, cleared dark road behind the blade (symbol only, no text).' },
  'cable car': { aliases: ['cable car', 'gondola lift', 'aerial tramway', 'ropeway cabin'], body: '#c84b54', accent: '#f2e3c2', detail: '#353d4d', kind: 'cablecar', proportions: 'Rounded cabin with a wraparound window band and roof vent, hanging from a curved hanger arm whose wheeled bogie grips two taut cables running diagonally to a lattice support tower, snowy slope and pines far below.' },
  // Round 13 blind subject (checked against the 105: truck is
  // brain, the tipping dump bed is its own subject).
  'dump truck': { aliases: ['dump truck', 'tipper truck', 'dumper truck'], body: '#e8763a', accent: '#4379c8', detail: '#353d4d', kind: 'dumptruck', proportions: 'Cab in front, enormous open dump bed behind heaped with gravel, hydraulic ram under the bed, ribbed bed sides, mudguards over two big wheels; dumping pose tips the bed up and pours the load out behind (symbol only, no text).' },
  // Round 14 blind subject (checked against the 105: truck/car
  // are brain/105, the tow boom + hook lifting a car is its own).
  'tow truck': { aliases: ['tow truck', 'wrecker', 'tow lorry', 'breakdown truck'], body: '#e8763a', accent: '#4379c8', detail: '#353d4d', kind: 'towtruck', proportions: 'Cab in front, flat bed behind with an A-frame tow boom, cable and hook lifting the front of a small broken-down car tilted behind, amber beacon, two wheels in arches (symbol only, no text).' },
  'garbage truck': { aliases: ['garbage truck', 'rubbish truck', 'trash truck', 'waste truck'], body: '#4d9161', accent: '#e8c84a', detail: '#353d4d', kind: 'garbagetruck', proportions: 'Cab in front, enormous ribbed compactor box behind with a sloped rear hopper, recycling ring symbol on the flank, a wheeled bin beside it, two wheels in arches (symbol only, no text).' },
  // Round 15 blind subjects (checked against the 105: neither
  // is there; cement mixer/car are brain/105, the pump boom and
  // the bumper ring are their own subjects).
  'concrete pump': { aliases: ['concrete pump', 'concrete pump truck', 'boom pump'], body: '#4379c8', accent: '#e8a83c', detail: '#353d4d', kind: 'concretepump', proportions: 'Truck cab and chassis with outrigger legs planted, a turret carrying one long articulated boom arching high overhead, a hanging hose pouring a grey concrete stream onto a slab (symbol only, no text).' },
  // Round 16 blind subjects (checked against the 105: neither is
  // there; road roller/bumper car are brain, the paver's hopper +
  // screed and the kart's exposed frame are their own).
  'asphalt paver': { aliases: ['asphalt paver', 'road paver', 'paving machine'], body: '#e8a83c', accent: '#4379c8', detail: '#353d4d', kind: 'asphaltpaver', proportions: 'Tracked paving machine: wide front hopper full of black asphalt, operator cab with canopy behind it, auger spreading the mix, and a rear screed laying one smooth fresh black strip with a pale edge line (symbol only, no text).' },
  'go-kart': { aliases: ['go-kart', 'go kart', 'gokart'], body: '#c84b54', accent: '#e8c84a', detail: '#353d4d', kind: 'gokart', proportions: 'Low exposed tube frame, bucket seat with a high back, small steering wheel on a column, rear engine block, four wide slick wheels (far pair shaded), front nose cone and side pods, blank number plate (symbol only, no text).' },
  // Round 17 blind subjects (checked against the 105: neither is
  // there; bulldozer is brain, the grader's mid-frame moldboard
  // is its own; scooter is brain, the snowmobile's ski + track
  // are its own).
  // Round 18 blind subjects (checked against the 105: neither is
  // there; tractor is brain, the combine's header reel + unloading
  // auger are its own; scooter is brain, the jet ski's hull on
  // water is its own — bare "ski" still declines honestly).
  // Round 19 blind subjects (checked against the 105: neither is
  // there; snowplow/bulldozer are brain, the groomer's tiller +
  // corduroy are its own; boat is 105, the hovercraft's skirt +
  // fan duct are its own).
  'snow groomer': { aliases: ['snow groomer', 'piste basher', 'snowcat'], body: '#c84b54', accent: '#e8c84a', detail: '#2c3542', kind: 'snowgroomer', proportions: 'Tracked piste machine: wide rubber tracks, glass cab high at the front with roof lights, a wide front blade pushing snow, and a rear tiller comb trailing behind leaving corduroy grooves in the snow (symbol only, no text).' },
  hovercraft: { aliases: ['hovercraft', 'air cushion vehicle'], body: '#4379c8', accent: '#e8a83c', detail: '#2c3542', kind: 'hovercraft', proportions: 'Inflated black skirt ring lifting a flat hull over water, cabin with a window band, one enormous rear fan duct with blades and guard rings, twin rudders behind it, spray bursting from under the skirt (symbol only, no text).' },
  'combine harvester': { aliases: ['combine harvester', 'harvester machine'], body: '#4d9161', accent: '#e8c84a', detail: '#353d4d', kind: 'combineharvester', proportions: 'Enormous harvester: glass cab high at the front, grain tank behind it, one long unloading auger pipe angled out over the side, a wide cutter header with a spinning reel and teeth low at the front, huge front wheel and small rear wheel, wheat stubble and a grain stream (symbol only, no text).' },
  'jet ski': { aliases: ['jet ski', 'jetski', 'personal watercraft'], body: '#4379c8', accent: '#e8a83c', detail: '#2c3542', kind: 'jetski', proportions: 'Low pointed hull riding on water with a bow splash and wake, stepped seat, handlebar on a steering column, jet spray bursting from the stern (symbol only, no text).' },
  'motor grader': { aliases: ['motor grader', 'road grader', 'grader'], body: '#e8a83c', accent: '#4379c8', detail: '#353d4d', kind: 'motorgrader', proportions: 'Very long frame: front wheels on a leaning axle, one enormous angled moldboard blade slung under the middle grading gravel, glass cab over tandem rear wheels, ripper at the back, exhaust stack and beacon (symbol only, no text).' },
  snowmobile: { aliases: ['snowmobile', 'snow scooter'], body: '#c84b54', accent: '#353d4d', detail: '#2c3542', kind: 'snowmobile', proportions: 'Low snow machine: pointed nose with headlight, tall windshield, handlebar, long stepped seat, one ski at the front on a suspension arm, wide rubber track under the rear throwing snow spray.' },
  'bumper car': { aliases: ['bumper car', 'dodgem', 'dodgem car'], body: '#c84b54', accent: '#e8c84a', detail: '#353d4d', kind: 'bumpercar', proportions: 'Low oval fairground car wrapped in one fat black rubber bumper ring, open seat with a steering wheel, small wheels tucked under the skirt, and a tall pole rising behind the seat to a ceiling grid with a spark.' },
};

/** Every subject the brain can draw, for PulseCut/dialogue discovery. */
export const VECTOR_FORGE_BRAIN_SUBJECTS: readonly string[] = Object.freeze([
  ...Object.keys(QUADRUPEDS), ...Object.keys(BIRDS), ...Object.keys(AQUATIC),
  ...Object.keys(OBJECTS), ...Object.keys(PLANT_FOOD),
  ...Object.keys(INSECTS), ...Object.keys(VEHICLES),
]);

const ALIAS_INDEX: { subject: string; family: BrainFamily; rx: RegExp }[] = [];
const addAliases = (table: Record<string, { aliases: string[] }>, family: BrainFamily) => {
  for (const [subject, spec] of Object.entries(table))
    for (const alias of spec.aliases)
      ALIAS_INDEX.push({ subject, family, rx: new RegExp('\\b' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?\\b', 'i') });
};
addAliases(QUADRUPEDS, 'quadruped'); addAliases(BIRDS, 'bird'); addAliases(AQUATIC, 'aquatic');
addAliases(OBJECTS, 'object'); addAliases(PLANT_FOOD, 'plant-food');
addAliases(INSECTS, 'insect'); addAliases(VEHICLES, 'vehicle');
// Longest alias first so "ice cream cone" beats "ice cream", "giant panda" beats "panda".
ALIAS_INDEX.sort((a, b) => b.rx.source.length - a.rx.source.length);

/** Subjects owned by the original 105-family planner. If a prompt names
 * one of these beside a brain subject, the brain must not swallow the
 * whole prompt (e.g. "rocket with unicorn" stays an honest rejection
 * in single-object grammar; scene composition splits it properly). */
const PLANNER_SUBJECT_WORDS = /\b(camera|rocket|spaceship|plant|clock|bulb|satellite|person|tree|mountain|wave|sun|cloud|city|house|bridge|factory|car|train|boat|airplane|plane|book|smartphone|phone|laptop|coin|chart|heart|globe|gear|farm|brain|shield|speech bubble|map pin|magnifying|key|trophy|river|elephant|bird|deer|butterfly|giraffe|tiger|whale|eagle|fish|bee|snake|cow|goat|horse|monkey|camel|woman|child|elderly|farmer|doctor|teacher|fisherman|worker|scientist|volcano|glacier|waterfall|desert|coral|dna|atom|virus|telescope|microscope|dam|wind turbine|solar panel|oil rig|submarine|lighthouse|balloon|drone|robot|temple|pyramid|hut|rickshaw|bullock cart|fishing boat|tea garden|rice paddy|flood|drought|wildfire|earthquake|crowd|parliament|court|hospital|bazaar|market|vault|hourglass|domino|puzzle|magnet|anchor|crown|mask|scales)\b/i;

export function vectorForgeBrainSubject(prompt: string): { subject: string; family: BrainFamily } | null {
  if (typeof prompt !== 'string' || !prompt.trim()) return null;
  const found = ALIAS_INDEX.find(entry => entry.rx.test(prompt));
  if (!found) return null;
  // A second, different brain subject means a scene, not one drawing;
  // scene composition splits segments and calls back per segment.
  // An alias contained inside the winning alias ("truck" inside
  // "fire truck", "bear" inside "koala bear") is the same subject.
  const win = found.rx.exec(prompt);
  const winSpan: [number, number] = win ? [win.index, win.index + win[0].length] : [0, 0];
  const others = new Set(ALIAS_INDEX.filter(e => {
    if (e.subject === found.subject) return false;
    // "excavator with bucket raised": the bucket is the excavator's
    // own part, not a second subject (round 7).
    if (found.subject === 'excavator' && e.subject === 'bucket') return false;
    if (found.subject === 'garbage truck' && e.subject === 'bucket') return false;
    // "pelican with a fish in its pouch": the fish is cargo, not a
    // second subject (round 9).
    const m = e.rx.exec(prompt);
    return m !== null && !(m.index >= winSpan[0] && m.index + m[0].length <= winSpan[1]);
  }).map(e => e.subject));
  if (others.size) return null;
  const rest = prompt.replace(found.rx, '').replace(/\bfish\b[^.]*\bpouch\b|\bpouch\b[^.]*\bfish\b/i, '');
  // Round 14: "tow truck towing a car" — the car is the cargo
  // on the hook, not a second subject (like the pelican's fish).
  const rest2 = found.subject === 'tow truck' ? rest.replace(/\b(towing|lifting|hooking)\s+(a\s+|the\s+)?(broken[- ]down\s+)?car\b/i, '') : rest;
  if (PLANNER_SUBJECT_WORDS.test(rest2)) return null;
  return { subject: found.subject, family: found.family };
}
export const vectorForgeBrainKnows = (prompt: string): boolean => vectorForgeBrainSubject(prompt) !== null;

/** Every brain subject named in a long prompt, in prompt order with
 * spans, longest alias winning overlaps ("police car" over "car",
 * "red panda" over "panda"). The planner's staged/long-prompt path
 * uses this so brain subjects are composed, never dropped. */
export function vectorForgeBrainSubjectMatches(prompt: string): { subject: string; family: BrainFamily; at: number; len: number }[] {
  if (typeof prompt !== 'string' || !prompt.trim()) return [];
  const hits: { subject: string; family: BrainFamily; at: number; len: number }[] = [];
  for (const entry of ALIAS_INDEX) {
    const m = entry.rx.exec(prompt);
    if (m) hits.push({ subject: entry.subject, family: entry.family, at: m.index, len: m[0].length });
  }
  hits.sort((a, b) => b.len - a.len || a.at - b.at);
  const kept: typeof hits = [];
  for (const hit of hits) {
    if (kept.some(k => hit.at < k.at + k.len && k.at < hit.at + hit.len)) continue;
    if (kept.some(k => k.subject === hit.subject)) continue;
    kept.push(hit);
  }
  return kept.sort((a, b) => a.at - b.at);
}

function readPose(prompt: string, family: BrainFamily, subject = ''): BrainPose {
  const p = prompt.toLowerCase();
  if (/\b(chest[- ]beating|beating (its|his|her) chest|beats (its|his|her) chest)\b/.test(p)) return 'chest-beating';
  if (/\b(bucket raised|raised bucket|bucket up|lifting dirt|bucket lifted)\b/.test(p)) return 'raised';
  // Round 8 poses: each is the picture, not a decoration.
  if (/\b(tongue[- ]out|tongue sticking out|sticking (its|his|her) tongue out|catching a fly)\b/.test(p)) return 'tongue-out';
  if (/\b(kneeling|kneels|on (its|his|her) knees)\b/.test(p)) return 'kneeling';
  if (/\b(quills raised|raised quills|quills up|spines raised)\b/.test(p)) return 'alert';
  if (/\b(lifting (a |the )?bin|bin lifting|bin raised|raising (a |the )?bin)\b/.test(p)) return 'raised';
  if (/\braised\b/.test(p) && (subject === 'garbage truck' || subject === 'excavator')) return 'raised';
  // Round 10 poses: forklift crate raised (the lift existed but no
  // prompt reached it), parachute descending, bulldozer blade down.
  if (/\b(crate raised|raised crate|lifting (a |the )?crate|crate (lifted|up)|forks raised)\b/.test(p)) return 'raised';
  if (/\braised\b/.test(p) && subject === 'forklift') return 'raised';
  if (/\b(descending|descends|coming down|floating down|drifting down)\b/.test(p) && subject === 'parachute') return 'lowering';
  if (/\b(pushing dirt|pushing (a |the )?mound|blade down|grading)\b/.test(p) && subject === 'bulldozer') return 'digging';
  // Round 11 poses.
  if (/\b(blade raised|raised blade|blade up|blade lifted|lifting (its|the) blade)\b/.test(p) && subject === 'bulldozer') return 'raised';
  if (/\b(probing|probes|head down|foraging|sniffing the ground)\b/.test(p) && (subject === 'kiwi' || subject === 'pangolin')) return 'probing';
  if (/\b(rotating|spinning|turning)\b/.test(p) && (subject === 'ferris wheel' || subject === 'watermill')) return 'rotating';
  if (/\b(pendulum swinging|swinging pendulum)\b/.test(p) && subject === 'grandfather clock') return 'swinging';
  // Round 12 poses: each is the picture, subject-guarded.
  if (/\b(curled (into )?(a )?ball|curled up tight|rolled into a ball|in a ball)\b/.test(p) && (subject === 'pangolin' || subject === 'hedgehog' || subject === 'armadillo')) return 'curled';
  if (/\b(flattening|flattening asphalt|rolling (the )?(road|asphalt)|compacting)\b/.test(p) && subject === 'road roller') return 'flattening';
  if (/\b(drifting|floating past|passing clouds?)\b/.test(p) && subject === 'airship') return 'drifting';
  if (/\b(playing|being played|music playing)\b/.test(p) && (subject === 'saxophone' || subject === 'violin' || subject === 'guitar' || subject === 'gramophone')) return 'playing';
  // Round 13 poses: each is the picture, subject-guarded.
  if (/\b(breaching|breaches|leaping out of the water|jumping out of the water)\b/.test(p) && (subject === 'narwhal' || subject === 'dolphin' || subject === 'shark')) return 'breaching';
  if (/\b(spraying snow|snow spraying|throwing snow|ploughing snow|plowing snow)\b/.test(p) && subject === 'snowplow') return 'spraying';
  if (/\b(dumping|tipping|bed (raised|tipped|up)|tipping (its|the) (load|bed)|empty bed raised|bed raised empty|raised empty bed)\b/.test(p) && subject === 'dump truck') return 'raised';
  if (/\b(rotating|spinning|turning)\b/.test(p) && subject === 'dutch windmill') return 'rotating';
  if (/\b(playing|being played|music playing)\b/.test(p) && (subject === 'harp' || subject === 'accordion')) return 'playing';
  // Round 14 poses: each is the picture, subject-guarded.
  if (/\b(pronking|pronks|stotting|stots|bouncing leap)\b/.test(p) && subject === 'alpaca') return 'pronking';
  if (/\b(glissando|gliss|sweeping the strings|strumming the harp)\b/.test(p) && subject === 'harp') return 'glissando';
  if (/\b(bellows (stretched|open|wide|expanded)|stretched bellows|bellows stretched wide)\b/.test(p) && subject === 'accordion') return 'stretched';
  if (/\b(door open|open door|door ajar|door wide open)\b/.test(p) && subject === 'greenhouse') return 'open';
  if (/\b(plants growing|growing plants|sprouting|seedlings growing)\b/.test(p) && subject === 'greenhouse') return 'growing';
  if (/\b(rotating|spinning|turning)\b/.test(p) && subject === 'carousel') return 'rotating';
  if (/\b(playing|being played|music playing|strumming)\b/.test(p) && subject === 'banjo') return 'playing';
  if (/\b(towing|tow(ing)? (a |the )?car|lifting (a |the )?car|hook raised)\b/.test(p) && subject === 'tow truck') return 'raised';
  // Round 15 poses: each is the picture, subject-guarded.
  if (/\b(soaking|soaking in|in a hot spring|in the water)\b/.test(p) && (subject === 'capybara' || subject === 'hippo')) return 'swimming';
  if (/\b(hook lowering|lowering (the )?(hook|car)|hook (going )?down)\b/.test(p) && subject === 'tow truck') return 'lowering';
  if (/\b(strumming|strums)\b/.test(p) && (subject === 'banjo' || subject === 'mandolin' || subject === 'guitar')) return 'playing';
  if (/\b(playing|being played|music playing)\b/.test(p) && subject === 'mandolin') return 'playing';
  if (/\b(galloping|gallop|horses running|horses galloping)\b/.test(p) && subject === 'carousel') return 'galloping';
  if (/\b(door glow|glowing door|door glowing|glowing|at night|night)\b/.test(p) && (subject === 'igloo' || subject === 'teepee')) return 'glowing';
  if (/\b(pumping|pouring concrete|concrete pouring|boom raised)\b/.test(p) && subject === 'concrete pump') return 'pumping';
  if (/\b(bumping|crashing|bumped|colliding)\b/.test(p) && subject === 'bumper car') return 'bumping';
  if (/\b(drifting|floating past)\b/.test(p) && subject === 'leafy seadragon') return 'drifting';
  // Round 19 poses: each is the picture, subject-guarded.
  if (/\b(auger raised|raised auger|auger up|unloading auger raised)\b/.test(p) && subject === 'combine harvester') return 'raised';
  if (/\b(bellows pressed|pressed bellows|bellows closed|bellows squeezed|squeezed shut)\b/.test(p) && subject === 'concertina') return 'pressed';
  if (/\b(spraying|spray|rooster tail)\b/.test(p) && subject === 'jet ski') return 'spraying';
  if (/\b(glowing|at night|night|lit up)\b/.test(p) && subject === 'water tower') return 'glowing';
  if (/\b(jetting|jet propulsion|shooting backwards)\b/.test(p) && subject === 'nautilus') return 'jetting';
  if (/\b(digging deeper|digging deep|deep digging|burrowing)\b/.test(p) && subject === 'echidna') return 'digging';
  // Round 18 poses: each is the picture, subject-guarded.
  if (/\b(tongue[- ]flick|flicking (its|his|her) tongue|tongue flicking|tongue darting)\b/.test(p) && (subject === 'numbat' || subject === 'echidna')) return 'tongue-out';
  if (/\b(blade angled|angled blade|blade tilted|tilted blade|blade at an angle)\b/.test(p) && subject === 'motor grader') return 'angled';
  if (/\b(bend note|note bending|bending (a |the )?note|bent note|draw bend)\b/.test(p) && subject === 'harmonica') return 'bending';
  if (/\b(turntable rotating|rotating turntable|turntable turning|spinning turntable)\b/.test(p) && subject === 'roundhouse') return 'rotating';
  if (/\b(rotating|spinning|turning)\b/.test(p) && subject === 'roundhouse') return 'rotating';
  if (/\b(harvesting|harvests|reaping|cutting wheat|threshing)\b/.test(p) && subject === 'combine harvester') return 'flattening';
  if (/\b(playing|being played|music playing)\b/.test(p) && subject === 'concertina') return 'playing';
  if (/\b(bellows (stretched|open|wide|expanded)|stretched bellows)\b/.test(p) && subject === 'concertina') return 'stretched';
  if (/\b(drifting|floating past)\b/.test(p) && subject === 'nautilus') return 'drifting';
  // Round 17 poses: each is the picture, subject-guarded.
  if (/\b(colour[- ]changing|color[- ]changing|changing colou?r|colour change|color change|camouflage|camouflaging)\b/.test(p) && (subject === 'cuttlefish' || subject === 'chameleon' || subject === 'squid')) return 'colour-change';
  if (/\b(jetting|jet propulsion|shooting backwards|ink cloud|inking)\b/.test(p) && (subject === 'cuttlefish' || subject === 'squid')) return 'jetting';
  if (/\b(screed lowered|screed down|lowering (the )?screed|screed on the ground)\b/.test(p) && subject === 'asphalt paver') return 'lowering';
  if (/\b(drifting|drift|sliding sideways)\b/.test(p) && subject === 'go-kart') return 'drifting';
  if (/\b(playing|being played|music playing)\b/.test(p) && subject === 'harmonica') return 'playing';
  if (/\b(grading|levelling|leveling|blading)\b/.test(p) && subject === 'motor grader') return 'flattening';
  // Round 16 poses: each is the picture, subject-guarded.
  if (/\b(tremolo|tremolo strumming|fast strumming)\b/.test(p) && (subject === 'mandolin' || subject === 'ukulele' || subject === 'banjo')) return 'tremolo';
  if (/\b(rotating|spinning|turning)\b/.test(p) && (subject === 'concrete pump' || subject === 'bumper car')) return 'rotating';
  if (/\b(paving|laying asphalt|laying the road|spreading asphalt)\b/.test(p) && subject === 'asphalt paver') return 'flattening';
  if (/\b(playing|being played|strumming)\b/.test(p) && subject === 'ukulele') return 'playing';
  if (/\b(door glow|glowing door|glowing|at night|night)\b/.test(p) && subject === 'yurt') return 'glowing';
  if (/\b(drifting|floating past)\b/.test(p) && subject === 'cuttlefish') return 'drifting';
  if (/\b(stitching|needle down|sewing fabric)\b/.test(p)) return 'stitching';
  if (/\b(ejecting|paper eject|ejecting paper|paper flying out)\b/.test(p)) return 'ejecting';
  // Round 9 poses: each is the picture, not a decoration.
  if (/\b(fish in (its|the) pouch|pouch (full|bulging)|carrying a fish)\b/.test(p)) return 'carrying';
  if (/\b(swinging|swings|swaying)\b/.test(p)) return 'swinging';
  if (/\b(lowering|lowers|lowered)\b/.test(p)) return 'lowering';
  if (/\b(crank (turning|spinning|winding)|winding the crank|turning the crank)\b/.test(p)) return 'rotating';
  if (/\b(rotating|spinning|turning) (drum|mixer)\b|\bdrum (rotating|spinning|turning)\b/.test(p)) return 'rotating';
  if (/\b(digging|digs|dig)\b/.test(p)) return 'digging';
  if (/\b(climbing|climbs|climb)\b/.test(p)) return 'climbing';
  if (/\b(yawning|yawns|yawn)\b/.test(p)) return 'yawning';
  if (/\b(sleeping|asleep|sleep|napping|curled up)\b/.test(p)) return 'sleeping';
  if (/\b(sitting|seated|sit)\b/.test(p)) return 'sitting';
  if (/\b(running|run|racing|galloping|chasing)\b/.test(p)) return 'running';
  if (/\b(jumping|jump|leaping|hopping)\b/.test(p)) return 'jumping';
  if (/\b(flying|soaring)\b/.test(p) && (family === 'bird' || family === 'object' || family === 'insect' || family === 'vehicle')) return 'flying';
  if (/\b(swimming|swim|diving)\b/.test(p) && (family === 'aquatic' || ['otter', 'beaver', 'hippo', 'platypus', 'walrus', 'capybara'].includes(subject))) return 'swimming';
  if (/\b(alert|tail raised|raised tail|spraying|startled|on guard)\b/.test(p)) return 'alert';
  return 'standing';
}
function readMood(prompt: string, pose: BrainPose): BrainMood {
  const p = prompt.toLowerCase();
  if (pose === 'sleeping' || /\b(sleepy|tired|drowsy)\b/.test(p)) return 'sleepy';
  if (/\b(sad|unhappy|lonely|crying)\b/.test(p)) return 'sad';
  if (/\b(happy|smiling|cheerful|joyful|excited|playful)\b/.test(p)) return 'happy';
  return 'calm';
}
const ACCESSORIES = ['collar', 'scarf', 'bow', 'bandana', 'glasses', 'sunglasses', 'necklace'] as const;
function readAccessories(prompt: string): string[] {
  // Round 9: two accessories on one subject ("a gorilla with a bow
  // and glasses") — prompt order, distinct, at most two worn.
  const p = prompt.toLowerCase();
  const forms: [string, string][] = [
    ['scarves', 'scarf'], ['scarf', 'scarf'], ['bows', 'bow'], ['bow', 'bow'],
    ['collars', 'collar'], ['collar', 'collar'], ['bandanas', 'bandana'], ['bandana', 'bandana'],
    ['necklaces', 'necklace'], ['necklace', 'necklace'], ['sunglasses', 'sunglasses'],
    ['glasses', 'glasses'],
  ];
  const hits: { at: number; name: string }[] = [];
  for (const [word, name] of forms) {
    const m = new RegExp('\\b' + word + '\\b').exec(p);
    if (m && !hits.some(h => h.name === name)) hits.push({ at: m.index, name });
  }
  return hits.sort((a, b) => a.at - b.at).slice(0, 4).map(h => h.name); // round 12: four accessories
}
function readAccessory(prompt: string): string | undefined {
  const p = prompt.toLowerCase();
  // Plurals count too: "two gorillas with red scarves" (round 8 —
  // the plural silently dropped the scarf in a staged scene).
  const plural: Record<string, string> = { scarves: 'scarf', bows: 'bow', collars: 'collar', bandanas: 'bandana', necklaces: 'necklace' };
  for (const [word, singular] of Object.entries(plural))
    if (new RegExp('\\b' + word + '\\b').test(p)) return singular;
  return ACCESSORIES.find(a => new RegExp('\\b' + a + '\\b').test(p));
}
function readColors(prompt: string): string[] {
  // Colours in prompt order: first named is the body, second the accent.
  const p = prompt.toLowerCase().replace(/ice ?cream/g, 'icecream');
  const found: { at: number; color: string }[] = [];
  for (const m of p.matchAll(/#[\da-f]{6}\b/g)) found.push({ at: m.index, color: m[0] });
  for (const [word, color] of Object.entries(COLOR_WORDS)) {
    const m = new RegExp('\\b' + word + '\\b').exec(p);
    if (m) found.push({ at: m.index, color });
  }
  return [...new Set(found.sort((a, b) => a.at - b.at).map(f => f.color))];
}

export function planVectorForgeBrain(prompt: string): VectorForgeBrainPlan {
  const found = vectorForgeBrainSubject(prompt);
  if (!found) throw Error('VectorForge brain does not know this subject yet; no substitute drawing was generated.');
  const { subject, family } = found;
  const spec = (QUADRUPEDS[subject] ?? BIRDS[subject] ?? AQUATIC[subject] ?? OBJECTS[subject] ?? PLANT_FOOD[subject] ?? INSECTS[subject] ?? VEHICLES[subject]) as
    { body: string; accent: string; detail?: string; proportions: string };
  const pose = readPose(prompt, family, subject);
  const mood = readMood(prompt, pose);
  const accessories = readAccessories(prompt);
  const accessory = accessories[0];
  // "red light" names the lit lamp, never a red signal box.
  const colors = readColors(prompt.replace(/\b(red|amber|yellow|green) light\b/gi, 'light'));
  // A colour named right before the accessory ("red collar") colours
  // the accessory, not the body — "a dog with a red collar" must not
  // become a red dog. Other named colours: first body, second accent.
  let bodyColor: string | undefined = colors[0], accentColor: string | undefined = colors[1];
  // Round 10: EVERY accessory keeps its own colour, aligned by
  // position — "red bow and blue glasses" draws a red bow AND blue
  // glasses (before, only the first colour survived as accent).
  const accessoryColors: (string | null)[] = accessories.map(acc => {
    const at = prompt.toLowerCase().indexOf(acc);
    if (at < 0) return null;
    const before = prompt.toLowerCase().slice(Math.max(0, at - 26), at);
    const near = readColors(before.split(/\s+/).slice(-3).join(' '));
    return near.length ? near[near.length - 1] : null;
  });
  if (accessories.length && colors.length) {
    // A colour before any worn accessory colours that accessory,
    // never the body ("red bow and blue glasses" is not a red gorilla).
    const accColors = accessoryColors.filter((col): col is string => !!col && colors.includes(col));
    if (accColors.length) {
      accentColor = accColors[0];
      bodyColor = colors.find(col => !accColors.includes(col));
    }
  }
  const palette = paletteFrom(bodyColor ?? spec.body, accentColor ?? spec.accent, spec.detail);
  if (subject === 'panda' && !colors.length) { palette.shade = '#353d4d'; palette.light = '#ffffff'; }
  if (subject === 'penguin' && !colors.length) { palette.light = '#f4f6f2'; }
  if (subject === 'zebra' && !colors.length) { palette.shade = '#353d4d'; }
  const parts = partPlanFor(subject, family, accessory);
  return { subject, family, pose, mood, ...(accessory ? { accessory, accessories, accessoryColors } : {}), palette, parts, proportions: spec.proportions, prompt: prompt.trim() };
}

function partPlanFor(subject: string, family: BrainFamily, accessory?: string): BrainPartPlan[] {
  const P = (id: string, name: string, role: BrainPartPlan['role'], what: string, zIndex: number): BrainPartPlan =>
    ({ id, name, role, what, zIndex });
  const base: BrainPartPlan[] = [P('ground-shadow', 'Ground shadow', 'shadow', 'One flat ground ellipse; depth from layering, never soft 3D shadow', 0)];
  if (family === 'quadruped') base.push(
    P('far-legs', 'Far legs', 'subject', 'Far-side legs in the shade tone, behind the body', 1),
    P('tail', 'Tail', 'subject', 'Species tail shape behind the body', 2),
    P('body', 'Body', 'subject', 'Main torso mass in the proportion system', 3),
    P('markings', 'Markings', 'detail', 'Species markings: spots, stripes, saddle, mane or mask', 4),
    P('near-legs', 'Near legs', 'subject', 'Near-side legs and paws in front of the belly line', 5),
    P('head', 'Head', 'subject', 'Head, muzzle, ear and eye as one readable unit', 6),
  );
  else if (family === 'bird') base.push(
    P('tail', 'Tail', 'subject', 'Tail fan/streamers behind the body', 1),
    P('legs', 'Legs', 'subject', 'Legs and feet grounding the bird', 2),
    P('body', 'Body', 'subject', 'Body teardrop/egg mass', 3),
    P('wing', 'Wing', 'detail', 'Wing as an echo of the body outline', 4),
    P('head', 'Head', 'subject', 'Head, beak, crest and eye', 5),
  );
  else if (family === 'aquatic') base.push(
    P('fins-legs', 'Fins and legs', 'subject', 'Fins, legs or tentacles behind the main mass', 1),
    P('body', 'Body', 'subject', 'Main body mass', 3),
    P('pattern', 'Pattern', 'detail', 'Shell plates, spots, ridges or gills', 4),
    P('head', 'Head', 'subject', 'Head, eyes and mouth', 5),
  );
  else if (family === 'insect') base.push(
    P('legs', 'Legs', 'subject', 'Jointed legs grounding the small creature', 1),
    P('wings', 'Wings', 'detail', 'Wings where the species has them, translucent', 2),
    P('body', 'Body', 'subject', 'Segmented body masses in species proportion', 3),
    P('pattern', 'Pattern', 'detail', 'Spots, shell split or segment bands', 4),
    P('head', 'Head', 'subject', 'Head, eyes and antennae', 5),
  );
  else if (family === 'vehicle') base.push(
    P('wheels', 'Wheels', 'subject', 'Wheels or skids grounding the vehicle', 1),
    P('body', 'Body', 'subject', 'Main vehicle body mass', 3),
    P('windows', 'Windows', 'detail', 'Glass panes that name the vehicle', 4),
    P('detail', 'Detail', 'detail', 'Door, lights, rotor, cargo — the naming parts', 5),
  );
  else base.push(
    P('body', 'Body', 'subject', 'Main object mass', 3),
    P('detail', 'Detail', 'detail', 'The parts that name the object: spokes, strings, drips, weave', 4),
    P('accent', 'Accent', 'accent', 'One deliberate accent colour moment', 5),
  );
  if (accessory) base.push(P('accessory', 'Accessory', 'accent', `The requested ${accessory}, worn not pasted`, 7));
  void subject;
  return base;
}

/* ------------------------------------------------------------------ */
/* Drawing hand: flat shapes, designed curves, named editable parts.   */
/* ------------------------------------------------------------------ */

class BrainCanvas {
  commands: VectorDrawingInstruction[] = [];
  private seq = 0;
  constructor(readonly plan: VectorForgeBrainPlan) {}
  get pal(): BrainPalette { return this.plan.palette; }

  private add(id: string, name: string, nodes: VectorNode[], fill: string,
    opts: { closed?: boolean; stroke?: string; width?: number; opacity?: number } = {}) {
    const path: VectorPath = {
      pathId: `${id}-${++this.seq}`, name, nodes, closed: opts.closed ?? true,
      fill, stroke: opts.stroke ?? 'none', width: opts.width ?? 0,
      ...(opts.opacity !== undefined ? { appearance: { opacity: opts.opacity } } : {}),
    };
    this.commands.push({ kind: 'path', path });
    return path;
  }
  /** Closed smooth shape from designed anchor points. */
  shape(id: string, name: string, pts: Pt[], fill: string, tension = 0.9, opacity?: number) {
    return this.add(id, name, smoothNodes(pts, true, tension), fill, { opacity });
  }
  /** Ellipse as a smooth closed shape. */
  oval(id: string, name: string, cx: number, cy: number, rx: number, ry: number, fill: string, opacity?: number) {
    const pts: Pt[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    return this.shape(id, name, pts, fill, 1, opacity);
  }
  /** Tapered limb/tail/neck: a centreline with a width rhythm. */
  limb(id: string, name: string, centreline: Pt[], widths: number[], fill: string) {
    return this.add(id, name, taperedCurveNodes(centreline, widths), fill);
  }
  /** Open stroked curve: whisker, string, steam, smile. */
  line(id: string, name: string, pts: Pt[], colour: string, width = 7) {
    return this.add(id, name, smoothNodes(pts, false, 0.9), 'none', { closed: false, stroke: colour, width });
  }
  poly(id: string, name: string, pts: Pt[], fill: string, opacity?: number) {
    return this.add(id, name, pts.map(([x, y]) => ({ x, y })), fill, { opacity });
  }
  shadow(cx: number, groundY: number, w: number) {
    this.oval('ground-shadow', 'Ground shadow', cx, groundY, w / 2, 26, '#152e3b', 0.16);
  }
  eye(cx: number, cy: number, r: number, closed: boolean, name = 'Head / eye') {
    if (closed) { this.line('head', name, [[cx - r, cy], [cx, cy + r * 0.55], [cx + r, cy]], this.pal.ink, 6); return; }
    this.oval('head', name, cx, cy, r, r * 1.12, this.pal.ink);
    this.oval('head', 'Head / eye shine', cx + r * 0.34, cy - r * 0.38, r * 0.34, r * 0.34, '#ffffff');
  }
}

const GROUND = 838;

/* ---------------- Quadrupeds: one anatomy, many species ----------- */

function drawQuadruped(c: BrainCanvas, spec: QuadrupedSpec) {
  const { plan, pal } = c;
  if (plan.subject === 'pangolin' && plan.pose === 'curled') return drawPangolinCurled(c, spec);
  // Round 15: the quokka faces the viewer — its smile IS the
  // subject; side profile read as a small bear (round 14 eye).
  if (plan.subject === 'quokka' && plan.pose !== 'sleeping') return drawQuokka(c, spec);
  if (plan.subject === 'capybara' && plan.pose === 'swimming') return drawCapybaraSwimming(c, spec);
  if (plan.subject === 'kangaroo') return drawKangaroo(c, spec);
  // Koala/sloth are not quadrupeds standing up (round 3 koala read
  // cow-like): koala sits upright gripping a eucalyptus branch,
  // sloth hangs from one. Otter swimming gets its own water pose.
  if (plan.subject === 'koala') return plan.pose === 'sleeping' ? drawKoalaSleeping(c, spec) : drawKoala(c, spec);
  if (plan.subject === 'sloth') return drawSloth(c, spec);
  if (plan.subject === 'gorilla') return drawGorilla(c, spec);
  if (plan.subject === 'raccoon' && plan.pose === 'sitting') return drawRaccoonSitting(c, spec);
  if (plan.subject === 'otter' && plan.pose === 'swimming') return drawOtterSwimming(c, spec);
  if (plan.subject === 'beaver' && plan.pose === 'swimming') return drawBeaverSwimming(c, spec);
  if (plan.subject === 'meerkat' && plan.pose !== 'sleeping' && plan.pose !== 'running') return drawMeerkat(c, spec);
  if (plan.subject === 'chameleon') return drawChameleon(c, spec);
  if (plan.subject === 'red panda' && plan.pose === 'climbing') return drawRedPandaClimbing(c, spec);
  if (plan.subject === 'hippo' && plan.pose === 'swimming') return drawHippoSwimming(c, spec);
  const pose = plan.pose;
  const sitting = pose === 'sitting', sleeping = pose === 'sleeping';
  const running = pose === 'running', jumping = pose === 'jumping' || pose === 'pronking';
  const pronking = pose === 'pronking'; // round 14: all four legs tucked, body level in the air
  // Kneeling (round 8, warthog): front end dropped, forelegs folded
  // under with the forearm flat on the ground, head down grazing.
  const kneeling = pose === 'kneeling';
  const bodyL = spec.len * 1000, bodyD = spec.depth * 1000;
  const legL = spec.leg * 1000;
  const groundY = pronking ? GROUND - 170 : jumping ? GROUND - 90 : GROUND;
  const bodyCx = 460, bodyCy = sleeping ? groundY - bodyD * 0.42
    : sitting ? groundY - legL * 0.30 - bodyD * 0.58
    : groundY - legL - bodyD * 0.42;
  const tilt = pronking ? -6 : running ? -26 : jumping ? -40 : sitting ? -150 : kneeling ? 64 : 0;
  const bx = (t: number) => bodyCx + (t - 0.5) * bodyL;
  const by = (t: number, v: number) => bodyCy + v * bodyD + tilt * (t - 0.5);
  c.shadow(500, GROUND + 8, bodyL * (sleeping ? 1.25 : 1.05));

  const headR = spec.head * 500;
  const neckX = bx(0.94), neckY = by(0.94, -0.18) - spec.neck * 420;
  const headCx = sleeping ? bx(1.02) : neckX + headR * 0.72;
  const headCy = sleeping ? groundY - headR * 0.72 : kneeling ? groundY - legL * 0.52 : neckY - headR * 0.42 - (plan.subject === 'alpaca' ? 86 : 0); // round 13 eye: alpaca neck must read long

  // Tail first (behind body), species-shaped.
  if (plan.subject !== 'numbat') drawTail(c, spec, bx(0.02), by(0.02, -0.28), plan.mood === 'happy' || running); // round 18: numbat plume replaces the generic tail (two tails read fox)
  // Far legs in shade. Sitting: the far hind leg folds into the
  // haunch — drawing it as a straight column made the spike below
  // the body in round 1. Only a far front column shows, offset back.
  if (!sleeping && !sitting) {
    const farFill = plan.subject === 'sheep' || plan.subject === 'red panda' ? pal.detail : pal.shade;
    leg(c, 'far-legs', 'Far legs / hind', bx(0.16), by(0.16, 0.34), groundY, legL, farFill, pose, -1);
    if (kneeling)
      c.limb('far-legs', 'Far legs / kneeling front', [[bx(0.78), by(0.78, 0.34)], [bx(0.82), groundY - 30], [bx(0.98), groundY - 24]], [legL * 0.20, legL * 0.15, legL * 0.12], farFill);
    else
      leg(c, 'far-legs', 'Far legs / front', bx(0.80), by(0.80, 0.34), groundY, legL, farFill, pose, 1);
  } else if (sitting) {
    leg(c, 'far-legs', 'Far legs / front', bx(0.80) - 44, by(0.80, 0.34), groundY, legL, pal.shade, 'standing', 1);
  }
  // Body mass: chest deeper than hip, back line calm, belly tucked.
  const bodyPts: Pt[] = [
    [bx(0), by(0, -0.30)], [bx(0.22), by(0.22, -0.52)], [bx(0.55), by(0.55, -0.50)],
    [bx(0.86), by(0.86, -0.44)], [bx(1), by(1, -0.10)], [bx(0.97), by(0.97, 0.30)],
    [bx(0.72), by(0.72, 0.50)], [bx(0.42), by(0.42, 0.46)], [bx(0.14), by(0.14, 0.42)],
    [bx(0.01), by(0.01, 0.10)],
  ];
  c.shape('body', 'Body', bodyPts, pal.body);
  // Belly light echo.
  if (spec.marking === 'belly' || spec.marking === 'patch' || plan.subject === 'dog')
    c.shape('markings', 'Markings / belly', [
      [bx(0.30), by(0.30, 0.30)], [bx(0.58), by(0.58, 0.26)], [bx(0.84), by(0.84, 0.30)],
      [bx(0.72), by(0.72, 0.50)], [bx(0.44), by(0.44, 0.47)],
    ], plan.subject === 'fox' || plan.subject === 'red panda' ? pal.accent : pal.light, 0.9, 0.9);
  drawMarkings(c, spec, bx, by, bodyL, bodyD);
  // Near legs.
  if (sleeping) {
    c.limb('near-legs', 'Near legs / folded front', [[bx(0.78), groundY - 34], [bx(0.94), groundY - 18], [bx(1.04), groundY - 16]], [44, 38, 34], pal.body);
    c.oval('near-legs', 'Near legs / paw', bx(1.06), groundY - 16, 34, 17, pal.light);
  } else if (sitting) {
    // Haunch folded wide on the ground, hind paw flat pointing
    // forward beside the front columns — that reads as sitting.
    c.shape('near-legs', 'Near legs / haunch', [
      [bx(0.02), by(0.02, -0.05)], [bx(0.34), by(0.34, 0.30)], [bx(0.42), groundY - 54],
      [bx(0.30), groundY - 12], [bx(0.04), groundY - 16], [bx(-0.02), groundY - 90],
    ], pal.body);
    c.shape('near-legs', 'Near legs / haunch shade', [
      [bx(0.10), by(0.10, 0.22)], [bx(0.34), by(0.34, 0.34)], [bx(0.38), groundY - 40], [bx(0.14), groundY - 22],
    ], pal.shade, 0.9, 0.55);
    c.oval('near-legs', 'Near legs / hind paw', bx(0.44), groundY - 16, 62, 19, pal.light);
    leg(c, 'near-legs', 'Near legs / front', bx(0.86), by(0.86, 0.30), groundY, legL, pal.body, 'standing', 1);
  } else {
    const nearFill = plan.subject === 'panda' ? pal.shade
      : plan.subject === 'sheep' ? pal.accent
      : ['raccoon', 'armadillo'].includes(plan.subject) ? pal.shade
      : plan.subject === 'red panda' ? pal.detail : pal.body;
    leg(c, 'near-legs', 'Near legs / hind', bx(0.13), by(0.13, 0.36), groundY, legL, nearFill, pose, -1);
    if (kneeling) {
      // Foreleg folded: upper leg down to the knee on the ground,
      // forearm flat forward, hoof at the front — kneeling, not
      // a shortened standing leg.
      c.limb('near-legs', 'Near legs / kneeling front', [[bx(0.84), by(0.84, 0.36)], [bx(0.88), groundY - 34], [bx(1.06), groundY - 26]], [legL * 0.24, legL * 0.18, legL * 0.14], nearFill);
      c.oval('near-legs', 'Near legs / kneeling hoof', bx(1.10), groundY - 24, 36, 17, pawFill(c));
      c.oval('markings', 'Markings / knee callus', bx(0.88), groundY - 30, 30, 20, pal.shade, 0.8);
      // Grass tufts at the lowered muzzle: it knelt to graze.
      for (const dx of [0, 44, 88])
        c.limb('markings', 'Markings / grass', [[bx(1.08) + dx, groundY], [bx(1.08) + dx + 16, groundY - 62]], [16, 8], '#4d9161');
    } else if (plan.subject === 'skunk' && pose === 'alert') {
      // Alert skunk stamps one front paw raised, ready to spray.
      c.limb('near-legs', 'Near legs / raised front', [[bx(0.84), by(0.84, 0.36)], [bx(0.92), groundY - legL * 0.52], [bx(1.0), groundY - legL * 0.46]], [legL * 0.24, legL * 0.17, legL * 0.14], nearFill);
      c.oval('near-legs', 'Near legs / raised paw', bx(1.02), groundY - legL * 0.44, 32, 16, pawFill(c));
    } else
      leg(c, 'near-legs', 'Near legs / front', bx(0.84), by(0.84, 0.36), groundY, legL, nearFill, pose, 1);
  }
  if (plan.subject === 'cheetah' && !sitting && !sleeping && !running && !jumping) {
    // Light spots down the near legs too (round 8: legs were bare
    // while the rear carried every spot).
    for (const [lx, ly, lr] of [[0.13, 0.42, 10], [0.15, 0.68, 8], [0.12, 0.88, 7], [0.84, 0.40, 9], [0.86, 0.66, 8], [0.83, 0.88, 7]] as [number, number, number][])
      c.oval('markings', 'Markings / leg spot', bx(lx), groundY - legL * ly, lr, lr * 0.8, pal.detail, 0.75);
  }
  if ((plan.subject === 'pangolin' || plan.subject === 'anteater' || plan.subject === 'aardvark') && !sitting && !sleeping) {
    // Round 12: the digging foreclaws ARE the animal's tool — big
    // curved cream claws on the front paw, read at thumbnail size
    // (round 11 pangolin claws were invisible).
    const pawX = bx(0.84) + 20, pawY = groundY - 14;
    for (let i = 0; i < 3; i++)
      c.shape('near-legs', 'Near legs / foreclaw', [
        [pawX + i * 18, pawY - 40 + i * 8], [pawX + 112 + i * 14, pawY + 4 + i * 6],
        [pawX + 38 + i * 16, pawY + 16 + i * 4],
      ], '#f2e8d4');
    c.oval('near-legs', 'Near legs / claw knuckle', pawX + 8, pawY - 12, 34, 24, pal.shade);
  }
  if ((plan.subject === 'anteater' || plan.subject === 'pangolin' || plan.subject === 'wombat' || plan.subject === 'aardvark' || plan.subject === 'echidna') && pose === 'digging' && !sitting && !sleeping) {
    // Round 13 digging: dirt mound + flying clods behind the claws.
    const pawX = bx(0.84) + 60;
    c.shape('markings', 'Markings / dirt mound', [
      [pawX - 40, groundY], [pawX + 70, groundY - 74], [pawX + 190, groundY - 58], [pawX + 250, groundY],
    ], '#8a6a4a');
    for (const [dx, dy, rr] of [[-70, -90, 17], [-128, -140, 14], [-180, -96, 12], [-96, -190, 11], [30, -150, 13]] as [number, number, number][])
      c.oval('markings', 'Markings / flying dirt', pawX + dx, groundY + dy, rr, rr * 0.8, '#6e5138');
    for (const [x0, y0, x1, y1] of [[-30, -60, -110, -120], [-10, -90, -80, -180]] as [number, number, number, number][])
      c.line('markings', 'Markings / dirt streak', [[pawX + x0, groundY + y0], [pawX + x1, groundY + y1]], '#8a6a4a', 8);
    if (plan.subject === 'wombat' || plan.subject === 'aardvark' || plan.subject === 'echidna') {
      // Round 16 digging deeper: the burrow mouth itself, dark
      // opening in the mound with a spoil heap fanning behind.
      c.oval('markings', 'Markings / burrow mouth', pawX + 168, groundY - 44, 66, 44, '#3d2c1e');
      c.oval('markings', 'Markings / burrow rim', pawX + 168, groundY - 58, 74, 30, '#a87f52', 0.85);
      for (const [dx, dy, rr] of [[-210, -60, 15], [-250, -120, 12], [-160, -210, 11], [70, -210, 12]] as [number, number, number][])
        c.oval('markings', 'Markings / flying dirt', pawX + dx, groundY + dy, rr, rr * 0.8, '#6e5138');
      c.line('markings', 'Markings / dirt streak', [[pawX - 40, groundY - 110], [pawX - 200, groundY - 190]], '#8a6a4a', 9);
      if (plan.subject === 'echidna') {
        // Round 19 digging deeper: second deep mouth shadow, claw
        // rakes on the lip, spoil fan behind the spines.
        c.oval('markings', 'Markings / deep burrow shadow', pawX + 168, groundY - 36, 48, 32, '#241a12');
        for (let i = 0; i < 3; i++)
          c.line('markings', 'Markings / claw rake', [[pawX + 56 + i * 34, groundY - 122], [pawX + 116 + i * 30, groundY - 54]], '#5a4230', 8);
        for (const [dx, dy, rr] of [[-290, -46, 19], [-330, -104, 14], [-268, -158, 12]] as [number, number, number][])
          c.oval('markings', 'Markings / spoil fan', pawX + dx, groundY + dy, rr, rr * 0.72, '#a87f52');
      }
      if (plan.subject === 'aardvark') {
        // Round 17 digging deeper: spoil fan behind, claw arcs
        // raking the burrow lip, a second deeper mouth shadow.
        c.oval('markings', 'Markings / deep burrow shadow', pawX + 168, groundY - 36, 48, 32, '#241a12');
        for (let i = 0; i < 3; i++)
          c.line('markings', 'Markings / claw rake', [[pawX + 60 + i * 34, groundY - 118], [pawX + 118 + i * 30, groundY - 52]], '#5a4230', 8);
        for (const [dx, dy, rr] of [[-300, -40, 20], [-340, -96, 15], [-280, -150, 12], [120, -250, 11]] as [number, number, number][])
          c.oval('markings', 'Markings / spoil fan', pawX + dx, groundY + dy, rr, rr * 0.72, '#a87f52');
      }
    }
  }
  if (plan.subject === 'kangaroo') {
    c.oval('near-legs', 'Near legs / big foot', bx(0.42), groundY - 18, 96, 24, pal.body);
    c.shape('markings', 'Markings / pouch', [
      [bx(0.55), by(0.55, -0.05)], [bx(0.85), by(0.85, 0.02)], [bx(0.80), by(0.80, 0.42)], [bx(0.58), by(0.58, 0.38)],
    ], pal.light, 0.9, 0.9);
    c.limb('near-legs', 'Near legs / forearm', [[bx(0.88), by(0.88, 0.05)], [bx(0.98), by(0.98, 0.30)]], [30, 22], pal.body);
  }
  if (plan.subject === 'squirrel')
    c.oval('markings', 'Markings / nut', bx(0.98), by(0.98, 0.28), 30, 38, pal.detail);
  if (plan.subject === 'alpaca' && !sleeping) {
    // Long fleece neck joining body to the raised head (round 13
    // eye: the raised head floated detached without it).
    c.limb('body', 'Body / neck', [[bx(0.84), by(0.84, -0.18)], [headCx - headR * 0.55, (by(0.84, -0.18) + headCy) / 2], [headCx - headR * 0.42, headCy + headR * 0.42]], [92, 78, 64], pal.body);
    for (const t of [0.25, 0.55, 0.85])
      c.oval('markings', 'Markings / neck fleece', bx(0.84) + (headCx - headR * 0.42 - bx(0.84)) * t - 18, by(0.84, -0.18) + (headCy + headR * 0.42 - by(0.84, -0.18)) * t, 42, 36, pal.body);
  }
  if (pronking) {
    for (const [dx, r] of [[-240, 44], [-90, 56], [90, 50], [240, 40]] as [number, number][])
      c.oval('markings', 'Markings / pronk dust', 500 + dx, GROUND - 18, r, r * 0.36, '#d8cdb2', 0.85);
    c.line('markings', 'Markings / pronk arc', [[180, GROUND - 60], [500, GROUND - 250], [820, GROUND - 60]], '#bfe0ea', 11);
  }
  if (plan.subject === 'capybara' && !sleeping) {
    // Coarse fur strokes + webbed toes (round 14).
    for (let i = 0; i < 7; i++)
      c.line('markings', 'Markings / fur stroke', [[bx(0.14 + i * 0.11), by(0.14 + i * 0.11, -0.30)], [bx(0.20 + i * 0.11), by(0.20 + i * 0.11, -0.16)]], pal.accent, 7);
    for (const fx of [bx(0.13), bx(0.84)]) for (let t = 0; t < 3; t++)
      c.line('near-legs', 'Near legs / webbed toe', [[fx + 18, groundY - 14], [fx + 52 + t * 16, groundY - 6]], pal.detail, 8);
    // Reeds + water edge: the capybara's bank.
    for (const rx of [86, 140, 880])
      c.limb('markings', 'Markings / reed', [[rx, GROUND], [rx - 18, GROUND - 150], [rx + 8, GROUND - 240]], [18, 13, 8], '#4d9161');
    c.oval('markings', 'Markings / water edge', 500, GROUND + 22, 430, 22, '#7fc4d8', 0.8);
  }
  if (plan.subject === 'okapi' && !sleeping && !sitting) {
    // White stockings with dark bands on the near legs.
    for (const fx of [bx(0.13), bx(0.84)]) {
      c.shape('near-legs', 'Near legs / white stocking', [
        [fx - 27, groundY - 168], [fx + 27, groundY - 168], [fx + 24, groundY - 8], [fx - 24, groundY - 8],
      ], '#f2e8d4');
      for (let i = 0; i < 3; i++)
        c.line('near-legs', 'Near legs / stocking band', [[fx - 26, groundY - 132 + i * 42], [fx + 26, groundY - 126 + i * 42]], pal.detail, 11);
      c.oval('near-legs', 'Near legs / hoof', fx + 6, groundY - 12, 34, 16, pal.detail);
    }
    for (const gx of [84, 896]) {
      c.limb('markings', 'Markings / fern', [[gx, GROUND], [gx + 20, GROUND - 130], [gx + 52, GROUND - 180]], [16, 12, 7], '#2e5d38');
      c.limb('markings', 'Markings / fern', [[gx + 44, GROUND], [gx + 30, GROUND - 104]], [13, 7], '#4d9161');
    }
  }
  if (plan.subject === 'wombat' && !sleeping) {
    // Coarse fur strokes over the barrel rump + digging claws.
    for (let i = 0; i < 8; i++)
      c.line('markings', 'Markings / fur stroke', [[bx(0.10 + i * 0.10), by(0.10 + i * 0.10, -0.30)], [bx(0.16 + i * 0.10), by(0.16 + i * 0.10, -0.18)]], pal.shade, 7);
    for (const fx of [bx(0.13), bx(0.84)]) for (let t = 0; t < 3; t++)
      c.shape('near-legs', 'Near legs / digging claw', [
        [fx + 16 + t * 14, groundY - 30], [fx + 66 + t * 16, groundY - 8], [fx + 28 + t * 14, groundY - 4],
      ], '#e8dcc0');
    for (const gx of [96, 880]) {
      c.limb('markings', 'Markings / grass', [[gx, GROUND], [gx + 16, GROUND - 76]], [16, 8], '#4d9161');
      c.limb('markings', 'Markings / grass', [[gx + 34, GROUND], [gx + 26, GROUND - 58]], [13, 7], '#5da85f');
    }
  }
  if (plan.subject === 'numbat') { // plume is the tail in every pose
    // Round 17: five white rump bands + termite mound + tongue.
    for (let i = 0; i < 5; i++) {
      const t = 0.06 + i * 0.085;
      c.line('markings', 'Markings / rump band', [[bx(t), by(t, -0.44)], [bx(t + 0.03), by(t, 0.30)]], '#f6f2e6', 17);
    }
    // Round 18: bushy plume held UP behind like a squirrel flag,
    // never trailing horizontal (that read as a fox tail).
    c.limb('tail', 'Tail / bushy plume', [[bx(0.04), by(0.04, -0.10)], [bx(-0.14), by(0.04, -0.62)], [bx(-0.10), by(0.04, -1.08)]], [56, 76, 40], pal.shade);
    c.limb('tail', 'Tail / plume highlight', [[bx(-0.04), by(0.04, -0.34)], [bx(-0.12), by(0.04, -0.86)]], [26, 18], pal.body);
    c.shape('markings', 'Markings / termite mound', [
      [bx(1.02), groundY], [bx(1.10), groundY - 120], [bx(1.20), groundY - 168],
      [bx(1.30), groundY - 104], [bx(1.36), groundY],
    ], '#b87a52');
    c.line('markings', 'Markings / mound crack', [[bx(1.20), groundY - 150], [bx(1.16), groundY - 60]], '#8a5a36', 7);
    for (const [dx, dy] of [[0, -30], [36, -64], [-30, -80]] as [number, number][])
      c.oval('markings', 'Markings / termite', bx(1.20) + dx, groundY + dy, 9, 7, '#6e5138');
  }
  if (plan.subject === 'echidna' && !sleeping) {
    // Round 18: big digging claws + ants at the snout, no tail.
    for (const fx of [bx(0.14), bx(0.82)]) for (let t = 0; t < 3; t++)
      c.shape('near-legs', 'Near legs / digging claw', [
        [fx + 14 + t * 15, groundY - 28], [fx + 64 + t * 16, groundY - 6], [fx + 26 + t * 15, groundY - 2],
      ], '#e8dcc0');
    for (const [dx, dy] of [[0, -14], [42, -30], [-38, -36], [18, -52]] as [number, number][]) {
      c.oval('markings', 'Markings / ant', bx(1.16) + dx, groundY + dy, 13, 9, '#4a2c1a');
      c.oval('markings', 'Markings / ant head', bx(1.16) + dx + 15, groundY + dy - 4, 8, 7, '#4a2c1a');
    }
    for (const gx of [84, 896]) {
      c.limb('markings', 'Markings / grass', [[gx, GROUND], [gx + 16, GROUND - 72]], [15, 8], '#4d9161');
      c.limb('markings', 'Markings / grass', [[gx + 32, GROUND], [gx + 24, GROUND - 54]], [12, 7], '#5da85f');
    }
  }
  if (plan.subject === 'quokka' && !sleeping && !sitting) {
    // Tiny forepaws held at the chest.
    c.limb('near-legs', 'Near legs / forepaw', [[bx(0.82), by(0.82, 0.18)], [bx(0.94), by(0.94, 0.42)]], [30, 22], pal.body);
    c.oval('near-legs', 'Near legs / forepaw pad', bx(0.96), by(0.96, 0.46), 22, 16, pal.accent);
    for (const [fx, fy] of [[120, 0], [180, 0], [830, 0]] as [number, number][]) {
      c.limb('markings', 'Markings / grass', [[fx, GROUND], [fx + 14, GROUND - 84]], [15, 8], '#4d9161');
      c.oval('markings', 'Markings / flower', fx + 18, GROUND - 96, 17, 17, '#cf7299');
      void fy;
    }
  }
  drawHead(c, spec, headCx, headCy, headR);
  drawAccessories(c, neckX, neckY, headCx, headCy, headR);
}

/** Pangolin curled into a ball (round 12): one armoured sphere of
 * overlapping scales, tail wrapping the outside, face tucked away —
 * the defence IS the picture, never a sleeping pangolin. */
function drawPangolinCurled(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, cx = 500, cy = GROUND - 252, R = 252;
  c.shadow(cx, GROUND + 8, 560);
  // Tail wrapping around the outside of the ball.
  const wrap: Pt[] = [];
  for (let i = 0; i <= 20; i++) { const a = Math.PI * 0.72 + (i / 20) * Math.PI * 1.15; wrap.push([cx + Math.cos(a) * (R + 26), cy + Math.sin(a) * (R + 18)]); }
  c.line('tail', 'Tail / wrap', wrap, pal.accent, 54);
  c.oval('body', 'Body / curled ball', cx, cy, R, R * 0.94, pal.body);
  // Scale rows following the sphere, staggered, shrinking at edges.
  for (let row = 0; row < 6; row++) {
    const v = -0.78 + row * 0.31, half = Math.sqrt(Math.max(0.05, 1 - v * v));
    const n = Math.max(3, Math.round(7 * half));
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : -half + (i / (n - 1)) * 2 * half * 0.92 + (row % 2) * 0.07;
      const sx = cx + t * R, sy = cy + v * R * 0.94, sw = R * 0.16 * half + 18, sh = R * 0.17;
      c.shape('markings', 'Markings / scale', [
        [sx - sw, sy - sh * 0.4], [sx, sy - sh * 0.72], [sx + sw, sy - sh * 0.4],
        [sx + sw * 0.72, sy + sh * 0.55], [sx, sy + sh * 0.82], [sx - sw * 0.72, sy + sh * 0.55],
      ], (row + i) % 2 ? pal.accent : pal.body);
      c.line('markings', 'Markings / scale edge', [[sx - sw * 0.72, sy + sh * 0.55], [sx, sy + sh * 0.82], [sx + sw * 0.72, sy + sh * 0.55]], pal.detail, 6);
    }
  }
  // Tucked face peeking at the lower right, eye closed, one claw out.
  c.oval('head', 'Head / tucked face', cx + R * 0.72, cy + R * 0.58, 62, 48, pal.light);
  c.eye(cx + R * 0.78, cy + R * 0.52, 11, true);
  c.oval('head', 'Head / nose', cx + R * 0.94, cy + R * 0.66, 16, 12, pal.ink);
  for (let i = 0; i < 3; i++)
    c.shape('near-legs', 'Near legs / foreclaw', [
      [cx + R * 0.52 + i * 18, GROUND - 44 + i * 7], [cx + R * 0.52 + 86 + i * 14, GROUND - 16 + i * 5],
      [cx + R * 0.52 + 34 + i * 16, GROUND - 4 + i * 3],
    ], '#f2e8d4');
  void spec;
  drawAccessories(c, cx - 40, cy - R * 0.55, cx, cy - R * 0.72, 92, true);
}


/** Quokka front-facing (round 15): round body, two round ears,
 * two big eyes, button nose and ONE enormous upturned smile —
 * the happiest face in the brain, never a side-profile bear.
 * Hopping lifts the whole body with a hop arc and dust. */
function drawQuokka(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, hopping = c.plan.pose === 'jumping';
  const lift = hopping ? -104 : 0;
  c.shadow(500, GROUND + 8, hopping ? 380 : 520);
  if (hopping) {
    c.line('markings', 'Markings / hop arc', [[150, GROUND - 30], [500, GROUND - 300], [850, GROUND - 30]], '#bfe0ea', 12);
    for (const [dx, r] of [[-300, 42], [-170, 54], [210, 48], [330, 38]] as [number, number][])
      c.oval('markings', 'Markings / hop dust', 500 + dx, GROUND - 14, r, r * 0.36, '#d8cdb2', 0.85);
    for (const dy of [-560, -470, -380])
      c.line('markings', 'Markings / hop streak', [[120, GROUND + dy], [232, GROUND + dy]], '#bfe0ea', 10);
  }
  // Short tail curving out behind one side.
  c.limb('tail', 'Tail', [[306, 716 + lift], [238, 772 + lift], [216, GROUND - 36 + lift]], [56, 44, 30], pal.body);
  // Pear body + pale belly.
  c.oval('body', 'Body', 500, 612 + lift, 246, 238, pal.body);
  c.oval('markings', 'Markings / belly', 500, 668 + lift, 150, 158, pal.accent, 0.95);
  // Feet: flat ovals forward (tucked up mid-hop).
  c.oval('far-legs', 'Far legs / foot', 356, GROUND - 26 + lift * 0.88, 88, 30, pal.shade);
  c.oval('near-legs', 'Near legs / foot', 644, GROUND - 26 + lift * 0.88, 88, 30, pal.body);
  for (const fx of [356, 644]) for (let t = 0; t < 3; t++)
    c.line('near-legs', 'Near legs / toe', [[fx - 34 + t * 34, GROUND - 40 + lift * 0.88], [fx - 34 + t * 34, GROUND - 16 + lift * 0.88]], pal.detail, 7);
  // Tiny forepaws held at the chest.
  c.limb('near-legs', 'Near legs / forepaw', [[408, 560 + lift], [452, 640 + lift]], [46, 34], pal.body);
  c.limb('near-legs', 'Near legs / forepaw', [[592, 560 + lift], [548, 640 + lift]], [46, 34], pal.body);
  c.oval('near-legs', 'Near legs / forepaw pad', 458, 652 + lift, 30, 22, pal.accent);
  c.oval('near-legs', 'Near legs / forepaw pad', 542, 652 + lift, 30, 22, pal.accent);
  // Round ears with pink inners.
  for (const sgn of [-1, 1]) {
    c.oval('head', 'Head / ear', 500 + sgn * 168, 196 + lift, 74, 74, pal.body);
    c.oval('head', 'Head / ear inner', 500 + sgn * 168, 202 + lift, 40, 40, '#f0a8a0');
  }
  // Big round head.
  c.oval('head', 'Head', 500, 348 + lift, 208, 192, pal.body);
  c.oval('head', 'Head / muzzle', 500, 428 + lift, 118, 82, pal.accent, 0.95);
  // Two big eyes + brows raised in delight.
  c.eye(418, 330 + lift, 27, false);
  c.eye(582, 330 + lift, 27, false);
  for (const sgn of [-1, 1])
    // Round 16: brows softer — shorter, thinner, shade-toned,
    // a gentle arc, never a worried V over the smile.
    c.line('head', 'Head / brow', [[500 + sgn * 82 - 24, 282 + lift], [500 + sgn * 82, 274 + lift], [500 + sgn * 82 + 24, 282 + lift]], pal.shade, 5);
  // Button nose + the enormous smile.
  c.oval('head', 'Head / button nose', 500, 402 + lift, 34, 24, pal.ink);
  c.line('head', 'Head / big smile', [[372, 428 + lift], [436, 492 + lift], [500, 506 + lift], [564, 492 + lift], [628, 428 + lift]], pal.ink, 16);
  c.line('head', 'Head / smile dimple', [[352, 410 + lift], [374, 432 + lift]], pal.ink, 10);
  c.line('head', 'Head / smile dimple', [[648, 410 + lift], [626, 432 + lift]], pal.ink, 10);
  // Rosy cheeks both sides.
  c.oval('head', 'Head / cheek', 356, 438 + lift, 46, 30, '#f0a8a0', 0.85);
  c.oval('head', 'Head / cheek', 644, 438 + lift, 46, 30, '#f0a8a0', 0.85);
  // Grass + flowers at the feet.
  for (const fx of [110, 176, 836, 896]) {
    c.limb('markings', 'Markings / grass', [[fx, GROUND], [fx + 14, GROUND - 84]], [15, 8], '#4d9161');
    c.oval('markings', 'Markings / flower', fx + 18, GROUND - 96, 17, 17, '#cf7299');
  }
  void spec;
  drawAccessories(c, 500, 520 + lift, 500, 348 + lift, 178, true);
}

/** Capybara swimming/soaking (round 15): only the top of the
 * barrel body and the blunt square-muzzled head ride above the
 * waterline, nostrils high, ripples spreading; soaking adds
 * steam curls and bubbles — calm is the picture. */
function drawCapybaraSwimming(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, soaking = /soaking|hot spring/i.test(c.plan.prompt);
  const wy = GROUND - 190;
  // Reeds behind.
  for (const rx of [86, 146, 862, 918])
    c.limb('markings', 'Markings / reed', [[rx, wy + 60], [rx - 18, wy - 150], [rx + 8, wy - 260]], [18, 13, 8], '#4d9161');
  // Body half-submerged: back arc above water, belly below.
  c.oval('body', 'Body', 440, wy + 30, 320, 168, pal.body);
  for (let i = 0; i < 7; i++)
    c.line('markings', 'Markings / fur stroke', [[220 + i * 62, wy - 96 + Math.abs(i - 3) * 16], [252 + i * 62, wy - 40 + Math.abs(i - 3) * 12]], pal.accent, 8);
  // Head riding high at the front, square muzzle, calm eye.
  c.oval('head', 'Head', 748, wy - 92, 128, 104, pal.body);
  c.shape('head', 'Head / square muzzle', [
    [792, wy - 158], [896, wy - 146], [902, wy - 40], [800, wy - 24],
  ], pal.shade, 0.9, 0.95);
  c.oval('head', 'Head / nostril', 868, wy - 128, 15, 11, pal.ink);
  c.line('head', 'Head / mouth', [[824, wy - 52], [886, wy - 56]], pal.ink, 7);
  c.eye(742, wy - 118, 16, c.plan.mood === 'sleepy');
  c.line('head', 'Head / calm lid', [[716, wy - 142], [768, wy - 138]], pal.detail, 8);
  c.oval('head', 'Head / ear', 668, wy - 176, 34, 30, pal.body);
  c.oval('head', 'Head / ear inner', 668, wy - 172, 18, 15, pal.shade);
  for (let i = -1; i <= 1; i++)
    c.line('head', 'Head / whisker', [[862, wy - 96 + i * 20], [956, wy - 106 + i * 30]], pal.ink, 4);
  // A leaf balanced on the head — the soaking capybara signal.
  c.shape('markings', 'Markings / head leaf', [[700, wy - 196], [748, wy - 252], [806, wy - 206], [756, wy - 182]], '#4d9161');
  c.line('markings', 'Markings / leaf vein', [[706, wy - 198], [798, wy - 206]], '#2e5d38', 6);
  // Water plane over the belly, ripples + foam at the waterline.
  c.shape('markings', 'Markings / water', [
    [28, wy + 44], [330, wy + 16], [700, wy + 16], [972, wy + 44], [972, GROUND + 40], [28, GROUND + 40],
  ], '#7fc4d8', 0.9, 0.92);
  c.shape('markings', 'Markings / water deep', [
    [28, wy + 130], [360, wy + 104], [720, wy + 104], [972, wy + 130], [972, GROUND + 40], [28, GROUND + 40],
  ], '#5a9ec4', 0.9, 0.8);
  for (const [rx, ry, rw] of [[220, 66, 260], [540, 92, 320], [830, 70, 200], [380, 150, 240], [700, 158, 260]] as [number, number, number][])
    c.line('markings', 'Markings / ripple', [[rx - rw / 2, wy + ry], [rx, wy + ry - 18], [rx + rw / 2, wy + ry]], '#ffffff', 10);
  for (const fx of [180, 440, 700])
    c.oval('markings', 'Markings / foam', fx, wy + 34, 92, 18, '#ffffff', 0.9);
  if (soaking) {
    for (const [sx, sy] of [[300, -300], [470, -340], [640, -310]] as [number, number][])
      c.line('markings', 'Markings / steam curl', [[sx, wy + sy + 120], [sx - 26, wy + sy + 60], [sx + 22, wy + sy]], '#dceef5', 13);
    for (const [bx2, by2, br] of [[240, 96, 17], [330, 128, 13], [620, 110, 15], [760, 140, 12]] as [number, number, number][])
      c.oval('markings', 'Markings / bubble', bx2, wy + by2, br, br, '#bfe0ea', 0.85);
  }
  void spec;
  drawAccessories(c, 640, wy - 60, 748, wy - 92, 96);
}

/** Kangaroo is not a quadruped standing up: pear body leaning back,
 * tail as a tripod leg, huge hind foot, tiny forearms, pouch. */
function drawKangaroo(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal;
  c.shadow(500, GROUND + 8, 560);
  // Thick tail from hip to ground behind.
  c.limb('tail', 'Tail', [[420, 620], [300, 740], [196, GROUND - 18]], [74, 56, 34], pal.body);
  // Far hind leg + foot.
  c.limb('far-legs', 'Far legs / hind', [[500, 600], [560, 740], [600, GROUND - 30]], [86, 64, 44], pal.shade);
  c.oval('far-legs', 'Far legs / foot', 660, GROUND - 22, 92, 24, pal.shade);
  // Pear body leaning back.
  c.shape('body', 'Body', [
    [470, 300], [590, 360], [640, 540], [600, 720], [470, 790],
    [380, 700], [372, 500], [408, 360],
  ], pal.body);
  c.oval('markings', 'Markings / belly', 540, 580, 92, 150, pal.light, 0.9);
  c.shape('markings', 'Markings / pouch', [
    [478, 560], [606, 580], [588, 716], [492, 716],
  ], pal.light, 0.9, 0.95);
  c.line('markings', 'Markings / pouch rim', [[478, 560], [606, 580]], pal.shade, 9);
  // Near hind leg: big thigh, long foot flat on ground.
  c.shape('near-legs', 'Near legs / thigh', [
    [420, 580], [560, 620], [580, 760], [470, 800], [400, 720],
  ], pal.body);
  c.oval('near-legs', 'Near legs / big foot', 620, GROUND - 24, 118, 27, pal.body);
  c.oval('near-legs', 'Near legs / toes', 722, GROUND - 26, 34, 20, pal.light);
  // Tiny forearms held at the chest.
  c.limb('near-legs', 'Near legs / forearm', [[586, 440], [656, 520], [640, 580]], [36, 28, 22], pal.body);
  c.limb('far-legs', 'Far legs / forearm', [[560, 452], [618, 530]], [30, 24], pal.shade);
  // Head with long ears (far ear first, in shade).
  c.limb('head', 'Head / far ear', [[528, 216], [500, 96], [528, 44]], [40, 34, 24], pal.shade);
  drawHead(c, spec, 560, 268, 84);
  drawAccessories(c, 520, 340, 560, 268, 84);
}

/** Eucalyptus sprig: sage oval leaves on a stem, varied sizes. */
function eucalyptus(c: BrainCanvas, x: number, y: number, scale: number, flip = 1) {
  const leaf = '#7fa88f', leafShade = '#5f8a72';
  c.line('markings', 'Markings / eucalyptus stem', [[x, y], [x + flip * 60 * scale, y - 90 * scale], [x + flip * 96 * scale, y - 176 * scale]], leafShade, 8 * scale);
  const spots: [number, number, number][] = [
    [-38, -52, 34], [44, -78, 40], [-30, -118, 36], [58, -140, 34], [6, -178, 38], [86, -196, 30], [-58, -160, 28],
  ];
  for (const [dx, dy, r] of spots)
    c.oval('markings', 'Markings / eucalyptus leaf', x + flip * dx * scale, y + dy * scale, r * scale, r * 0.78 * scale, (dx + dy) % 2 ? leaf : leafShade, 0.95);
}

/** Koala sits upright gripping a eucalyptus branch — the round-3
 * side-profile quadruped read cow-like. Front face: huge fluffy
 * ears, one big oval nose, pale chest, feet splayed at the base. */
function drawKoala(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 620);
  // Diagonal branch behind the body.
  c.limb('body', 'Body / branch', [[150, 826], [410, 570], [690, 320], [836, 196]], [88, 74, 58, 42], '#8a5f3d');
  c.limb('body', 'Body / branch shade', [[196, 826], [452, 586], [716, 344]], [40, 34, 26], '#6e4a2a');
  eucalyptus(c, 806, 252, 1.05, 1);
  eucalyptus(c, 214, 760, 0.8, -1);
  // Far arm reaching up the branch, behind the body.
  c.limb('far-legs', 'Far legs / arm', [[396, 512], [548, 428], [632, 348]], [58, 50, 42], pal.shade);
  c.oval('far-legs', 'Far legs / paw', 640, 342, 40, 34, pal.shade);
  // Upright pear body + pale chest.
  c.shape('body', 'Body', [
    [470, 322], [606, 392], [652, 596], [584, 792], [362, 792], [296, 596], [338, 392],
  ], pal.body);
  c.oval('markings', 'Markings / chest', 472, 612, 118, 158, pal.light, 0.92);
  // Splayed legs and feet at the branch base.
  c.shape('near-legs', 'Near legs / thigh', [[356, 660], [452, 700], [430, 800], [316, 800], [300, 716]], pal.body);
  c.shape('near-legs', 'Near legs / thigh', [[592, 660], [640, 720], [632, 800], [512, 800], [500, 700]], pal.body);
  c.oval('near-legs', 'Near legs / foot', 330, 814, 88, 30, pal.shade);
  c.oval('near-legs', 'Near legs / foot', 622, 814, 88, 30, pal.shade);
  for (const fx of [330, 622]) for (const dx of [-44, 0, 44])
    c.line('near-legs', 'Near legs / claw', [[fx + dx, 806], [fx + dx, 828]], pal.detail, 7);
  // Near arm gripping the branch above the shoulder.
  c.limb('near-legs', 'Near legs / arm', [[566, 498], [662, 428], [716, 350]], [66, 56, 46], pal.body);
  c.oval('near-legs', 'Near legs / paw', 722, 344, 44, 38, pal.body);
  for (const dx of [-26, 0, 26])
    c.line('near-legs', 'Near legs / claw', [[722 + dx, 322], [716 + dx, 296]], pal.detail, 7);
  // Other paw holds a eucalyptus sprig at the chest.
  c.limb('near-legs', 'Near legs / arm', [[392, 516], [326, 616], [378, 692]], [62, 54, 44], pal.body);
  c.oval('near-legs', 'Near legs / paw', 384, 696, 40, 34, pal.body);
  eucalyptus(c, 392, 700, 0.62, -1);
  // Head: huge fluffy ears first, then the round face.
  for (const sgn of [-1, 1]) {
    const ex = 470 + sgn * 152, ey = 272;
    c.oval('head', 'Head / ear', ex, ey, 98, 98, pal.body);
    c.oval('head', 'Head / inner ear', ex, ey, 64, 64, pal.light);
    for (const [dx, dy] of [[-0.55, -0.5], [0.5, -0.55], [-0.62, 0.35], [0.58, 0.4], [0, -0.78]] as [number, number][])
      c.oval('head', 'Head / ear fluff', ex + dx * 84, ey + dy * 84, 34, 34, pal.light, 0.9);
  }
  c.oval('head', 'Head', 470, 308, 150, 140, pal.body);
  c.oval('head', 'Head / cheek', 372, 372, 34, 22, '#f0a8a0', 0.5);
  c.oval('head', 'Head / cheek', 568, 372, 34, 22, '#f0a8a0', 0.5);
  const closed = plan.mood === 'sleepy' || plan.pose === 'sleeping';
  c.eye(396, 296, 17, closed);
  c.eye(544, 296, 17, closed);
  // The koala signal: one big dark oval nose down the face centre.
  c.oval('head', 'Head / nose', 470, 358, 46, 64, pal.ink);
  c.oval('head', 'Head / nose shine', 452, 332, 15, 22, '#ffffff', 0.5);
  c.line('head', 'Head / smile', [[438, 442], [470, 458], [502, 442]], pal.ink, 7);
  drawAccessories(c, 470, 452, 470, 308, 140, true);
}

/** Sloth hangs from a branch by long arms with hook claws; shaggy
 * pear body, pale masked face, legs folded beside the body. */
function drawSloth(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 500);
  // Branch across the top with leaf clusters at both ends.
  c.limb('body', 'Body / branch', [[84, 202], [500, 172], [916, 202]], [56, 50, 56], '#8a5f3d');
  c.limb('body', 'Body / branch shade', [[120, 224], [500, 196], [880, 224]], [24, 20, 24], '#6e4a2a');
  eucalyptus(c, 150, 216, 0.9, -1);
  eucalyptus(c, 856, 216, 0.9, 1);
  // Far arm up to the branch, in shade.
  c.limb('far-legs', 'Far legs / arm', [[424, 436], [384, 306], [376, 198]], [54, 46, 38], pal.shade);
  for (const dx of [-24, 0, 24])
    c.line('far-legs', 'Far legs / claw', [[376 + dx, 182], [372 + dx, 150]], pal.detail, 8);
  // Shaggy pear body hanging below the branch.
  c.shape('body', 'Body', [
    [500, 352], [628, 428], [652, 636], [562, 786], [440, 786], [352, 636], [376, 428],
  ], pal.body);
  c.oval('markings', 'Markings / belly', 502, 606, 104, 146, pal.light, 0.85);
  // Irregular fur strokes down both flanks.
  const jit = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < 12; i++) {
    const sgn = i % 2 ? 1 : -1, y0 = 452 + Math.floor(i / 2) * 56 + (jit(i) - 0.5) * 22;
    const x0 = 500 + sgn * (118 + jit(i + 30) * 26);
    c.line('markings', 'Markings / fur', [[x0, y0], [x0 + sgn * 12, y0 + 34 + jit(i + 60) * 22]], pal.shade, 7);
  }
  // Legs folded beside the body, feet with claws dangling low.
  c.limb('near-legs', 'Near legs / leg', [[438, 724], [348, 656], [336, 548]], [58, 50, 40], pal.body);
  c.limb('near-legs', 'Near legs / leg', [[566, 724], [656, 656], [668, 548]], [58, 50, 40], pal.body);
  for (const fx of [336, 668]) for (const dx of [-22, 0, 22])
    c.line('near-legs', 'Near legs / claw', [[fx + dx, 536], [fx + dx, 506]], pal.detail, 8);
  // Near arm: long, gripping the branch.
  c.limb('near-legs', 'Near legs / arm', [[580, 436], [624, 306], [632, 196]], [60, 52, 42], pal.body);
  for (const dx of [-24, 0, 24])
    c.line('near-legs', 'Near legs / claw', [[632 + dx, 180], [628 + dx, 148]], pal.detail, 8);
  // Pale face with dark eye-mask bands and a calm smile.
  c.oval('head', 'Head', 500, 396, 114, 102, pal.body);
  c.oval('head', 'Head / face', 500, 404, 90, 78, pal.light);
  for (const sgn of [-1, 1]) {
    c.shape('head', 'Head / eye mask', [
      [500 + sgn * 18, 356], [500 + sgn * 78, 372], [500 + sgn * 72, 428], [500 + sgn * 24, 420],
    ], pal.shade);
    c.oval('head', 'Head / eye patch', 500 + sgn * 46, 394, 21, 21, '#ffffff');
  }
  const closed = plan.mood === 'sleepy' || plan.pose === 'sleeping';
  c.eye(454, 394, 12, closed);
  c.eye(546, 394, 12, closed);
  c.oval('head', 'Head / nose', 500, 428, 17, 12, pal.ink);
  c.line('head', 'Head / smile', [[452, 448], [500, 470], [548, 448]], pal.ink, 7);
  c.oval('head', 'Head / cheek', 424, 440, 24, 15, '#f0a8a0', 0.5);
  c.oval('head', 'Head / cheek', 576, 440, 24, 15, '#f0a8a0', 0.5);
  drawAccessories(c, 500, 492, 500, 396, 104, true);
}

/** Otter swimming: arched back and head above a wavy water band,
 * thick tail trailing in the water, ripples and splash. */
function drawOtterSwimming(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 680);
  // Tail trailing in the water, behind everything.
  c.limb('tail', 'Tail', [[210, 618], [104, 686], [64, 772]], [56, 42, 18], pal.shade);
  // Arched back above the waterline.
  c.shape('body', 'Body', [
    [168, 656], [268, 536], [500, 486], [700, 532], [796, 620], [760, 676], [300, 692], [196, 682],
  ], pal.body);
  c.shape('markings', 'Markings / back shade', [
    [268, 536], [500, 486], [700, 532], [640, 576], [420, 548], [300, 584],
  ], pal.shade, 0.9, 0.55);
  // Far paw paddling, in shade.
  c.limb('far-legs', 'Far legs / paw', [[600, 620], [668, 692]], [44, 36], pal.shade);
  // Head held high: tiny ear, pale muzzle, whiskers.
  c.oval('head', 'Head / ear', 700, 452, 30, 30, pal.body);
  c.oval('head', 'Head / inner ear', 700, 452, 16, 16, pal.accent);
  c.oval('head', 'Head', 742, 526, 96, 88, pal.body);
  c.oval('head', 'Head / muzzle', 812, 560, 52, 40, pal.light);
  c.oval('head', 'Head / nose', 852, 542, 18, 14, pal.ink);
  c.eye(766, 504, 14, plan.mood === 'sleepy');
  c.line('head', 'Head / smile', [[806, 584], [838, 590]], pal.ink, 6);
  for (let i = -1; i <= 1; i++)
    c.line('head', 'Head / whisker', [[838, 556 + i * 12], [916, 540 + i * 26]], pal.ink, 4);
  c.oval('head', 'Head / cheek', 742, 566, 24, 15, '#f0a8a0', 0.5);
  // Near paw stroking at the surface.
  c.limb('near-legs', 'Near legs / paw', [[652, 612], [736, 684]], [52, 42], pal.body);
  c.oval('near-legs', 'Near legs / paw pad', 748, 692, 38, 24, pal.light);
  // Water band with a wavy top edge over the body's lower half.
  const wave: Pt[] = [];
  for (let i = 0; i <= 16; i++) wave.push([40 + i * 57.5, 652 + Math.sin(i * 1.35) * 20]);
  wave.push([960, 862], [40, 862]);
  c.shape('markings', 'Markings / water', wave, '#5a93b8', 0.75, 0.92);
  for (const [x0, y0, len] of [[150, 716, 150], [420, 756, 190], [660, 722, 160], [260, 806, 170], [580, 812, 200]] as [number, number, number][])
    c.line('markings', 'Markings / ripple', [[x0, y0], [x0 + len / 2, y0 - 12], [x0 + len, y0]], '#dceef5', 8);
  for (const [dx, dy, r] of [[706, 640, 13], [770, 624, 10], [816, 652, 12], [664, 656, 9]] as [number, number, number][])
    c.oval('markings', 'Markings / splash', dx, dy, r, r, '#dceef5', 0.95);
  drawAccessories(c, 668, 548, 742, 526, 92);
}

/** Chameleon perched on a branch (round 7): casque crest, turret
 * eye, dorsal spikes, colour bands, gripping feet, spiral tail. */
function drawChameleon(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 600);
  // Branch the feet grip, leaves at both ends.
  c.limb('body', 'Body / branch', [[96, 724], [500, 668], [904, 716]], [44, 38, 44], '#8a5f3d');
  c.limb('body', 'Body / branch shade', [[140, 744], [500, 692], [860, 736]], [18, 15, 18], '#6e4a2a');
  eucalyptus(c, 170, 726, 0.72, -1);
  eucalyptus(c, 842, 720, 0.72, 1);
  // Spiral tail curling below the branch behind the body.
  const spiral: Pt[] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22, a = t * Math.PI * 4.4, rr = 118 * (1 - t * 0.78);
    spiral.push([268 + Math.cos(a) * rr, 640 + Math.sin(a) * rr * 0.82]);
  }
  c.line('tail', 'Tail', [[392, 560], ...spiral], pal.shade, 34);
  c.line('tail', 'Tail / band', spiral.slice(4, 8), pal.accent, 36);
  // Arched body.
  c.shape('body', 'Body', [
    [330, 620], [380, 420], [560, 330], [720, 380], [770, 520], [700, 640],
    [520, 668], [380, 656],
  ], pal.body);
  c.oval('markings', 'Markings / belly', 560, 596, 168, 62, pal.light, 0.85);
  // Colour bands down the flank.
  for (const [bx0, w] of [[452, 44], [548, 52], [646, 44]] as [number, number][])
    c.shape('markings', 'Markings / band', [
      [bx0, 372], [bx0 + w, 362], [bx0 + w - 8, 620], [bx0 - 12, 624],
    ], pal.accent, 0.9, 0.8);
  c.oval('markings', 'Markings / flank spot', 500, 486, 26, 20, pal.light, 0.9);
  c.oval('markings', 'Markings / flank spot', 612, 470, 20, 16, pal.light, 0.9);
  // Dorsal crest spikes along the arch.
  for (let i = 0; i < 7; i++) {
    const t = i / 6, x0 = 392 + t * 330, y0 = 408 - Math.sin(t * Math.PI) * 62;
    c.poly('markings', 'Markings / dorsal crest', [[x0, y0 + 16], [x0 + 20, y0 - 40], [x0 + 44, y0 + 12]], pal.shade);
  }
  // Legs down to gripping feet wrapped on the branch.
  for (const [lx, fill] of [[452, pal.shade], [660, pal.body]] as [number, string][]) {
    c.limb(lx < 500 ? 'far-legs' : 'near-legs', (lx < 500 ? 'Far legs' : 'Near legs') + ' / leg',
      [[lx, 600], [lx - 16, 676]], [56, 44], fill);
    c.oval('near-legs', 'Near legs / gripping foot', lx - 14, 694, 52, 30, fill);
    for (const dx of [-34, 0, 34])
      c.line('near-legs', 'Near legs / toe', [[lx - 14 + dx, 706], [lx - 14 + dx, 736]], pal.detail, 8);
  }
  // Head with casque crest, turret eye, pointed snout.
  c.shape('head', 'Head / casque', [[668, 420], [700, 262], [790, 238], [838, 330], [806, 440], [712, 468]], pal.shade);
  c.oval('head', 'Head', 756, 420, 104, 92, pal.body);
  c.shape('head', 'Head / snout', [[812, 388], [918, 424], [912, 478], [820, 492]], pal.body);
  c.oval('head', 'Head / nostril', 892, 440, 10, 8, pal.ink);
  c.line('head', 'Head / mouth', [[820, 472], [902, 462]], pal.ink, 7);
  c.oval('head', 'Head / turret eye', 758, 398, 46, 46, pal.accent);
  c.oval('head', 'Head / turret ring', 758, 398, 30, 30, pal.shade);
  c.eye(758, 398, 15, plan.mood === 'sleepy');
  c.oval('head', 'Head / cheek', 724, 470, 24, 15, '#f0a8a0', 0.5);
  if (plan.pose === 'tongue-out') {
    // Tongue shot out to a fly (round 8): long pink tongue with a
    // sticky bulb tip, the fly caught at the end, wings still up.
    c.line('head', 'Head / tongue', [[896, 466], [950, 440], [968, 392]], '#e87a9e', 17);
    c.oval('head', 'Head / tongue tip', 970, 386, 21, 17, '#d94a7a');
    c.oval('head', 'Head / fly', 978, 362, 20, 15, pal.ink);
    c.oval('head', 'Head / fly wing', 958, 340, 24, 11, '#bfe0ea', 0.9);
    c.oval('head', 'Head / fly wing', 992, 338, 22, 10, '#bfe0ea', 0.9);
    c.line('head', 'Head / fly leg', [[966, 374], [954, 392]], pal.ink, 5);
    c.line('head', 'Head / fly leg', [[988, 374], [998, 392]], pal.ink, 5);
  }
  drawAccessories(c, 672, 492, 756, 420, 96);
}

/** Red panda climbing a diagonal branch (round 7): body stretched
 * along the branch, paws gripping, ringed tail hanging in a curve. */
function drawRedPandaClimbing(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  c.shadow(500, GROUND + 8, 620);
  // Diagonal branch, leaves at the top end.
  c.limb('body', 'Body / branch', [[112, 852], [462, 612], [820, 344]], [66, 56, 44], '#8a5f3d');
  c.limb('body', 'Body / branch shade', [[152, 864], [492, 632], [828, 374]], [26, 22, 18], '#6e4a2a');
  eucalyptus(c, 818, 330, 0.95, 1);
  eucalyptus(c, 196, 796, 0.7, -1);
  // Ringed tail hanging from the hip in a loose curve, pale rings.
  c.limb('tail', 'Tail', [[392, 612], [282, 726], [300, 834]], [88, 80, 60], pal.body);
  for (const [tx, ty] of [[322, 706], [302, 784]] as [number, number][]) {
    const arc: Pt[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = -1 + (i / 6) * 2;
      arc.push([tx + (1 - t * t) * 18, ty + t * 34]);
    }
    c.line('tail', 'Tail / ring', arc, pal.accent, 28);
  }
  c.oval('tail', 'Tail / pale tip', 302, 842, 44, 32, pal.accent);
  // Body stretched along the branch, belly to the wood.
  c.shape('body', 'Body', [
    [360, 640], [430, 470], [590, 356], [716, 386], [726, 500],
    [596, 606], [452, 676],
  ], pal.body);
  c.shape('markings', 'Markings / belly', [
    [470, 586], [606, 478], [690, 492], [580, 600], [492, 634],
  ], pal.accent, 0.9, 0.9);
  // Dark legs gripping the branch, claws over the wood.
  for (const [lx, ly] of [[470, 606], [648, 486]] as [number, number][]) {
    c.limb('near-legs', 'Near legs / leg', [[lx, ly], [lx - 30, ly + 78]], [52, 42], pal.detail);
    c.oval('near-legs', 'Near legs / paw', lx - 34, ly + 88, 40, 28, pal.detail);
    for (const dx of [-24, 0, 24])
      c.line('near-legs', 'Near legs / claw', [[lx - 34 + dx, ly + 102], [lx - 40 + dx, ly + 128]], pal.ink, 7);
  }
  c.limb('far-legs', 'Far legs / leg', [[560, 540], [516, 622]], [46, 38], pal.detail);
  c.oval('far-legs', 'Far legs / paw', 512, 632, 36, 25, pal.detail);
  // Head up at the branch top, white mask + tear marks via drawHead.
  drawHead(c, spec, 742, 372, 104);
  drawAccessories(c, 668, 452, 742, 372, 104);
}

/** Meerkat sentinel: upright on hind legs + tail tripod, forepaws
 * at the chest, dark eye patches scanning. Sitting lowers the body. */
function drawMeerkat(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 460);
  const drop = plan.pose === 'sitting' ? 90 : 0;
  // Tail tripod behind, tip dark.
  c.limb('tail', 'Tail', [[452, 700 + drop * 0.4], [330, 800], [216, GROUND - 16]], [44, 34, 22], pal.body);
  c.oval('tail', 'Tail / tip', 208, GROUND - 18, 30, 20, pal.detail);
  // Hind legs splayed, long feet flat.
  for (const sgn of [-1, 1]) {
    c.shape(sgn < 0 ? 'far-legs' : 'near-legs', (sgn < 0 ? 'Far legs' : 'Near legs') + ' / thigh', [
      [500 + sgn * 40, 640 + drop], [500 + sgn * 150, 700 + drop], [500 + sgn * 146, 806], [500 + sgn * 52, 806],
    ], sgn < 0 ? pal.shade : pal.body);
    c.oval('near-legs', 'Near legs / foot', 500 + sgn * 128, GROUND - 16, 76, 22, pal.body);
    for (const dx of [-38, 0, 38])
      c.line('near-legs', 'Near legs / claw', [[500 + sgn * 128 + dx, GROUND - 26], [500 + sgn * 128 + dx + 10, GROUND - 6]], pal.detail, 7);
  }
  // Slim pear body, pale belly, faint back bands.
  c.shape('body', 'Body', [
    [500, 300 + drop], [618, 396 + drop], [640, 620 + drop], [566, 792], [434, 792], [360, 620 + drop], [382, 396 + drop],
  ], pal.body);
  c.oval('markings', 'Markings / belly', 500, 596 + drop * 0.7, 96, 150, pal.light, 0.9);
  for (let i = 0; i < 3; i++)
    c.line('markings', 'Markings / back band', [[392, 470 + i * 74 + drop], [448, 492 + i * 74 + drop]], pal.accent, 13);
  if (plan.pose === 'digging') {
    // Digging (round 7): both forepaws down in a dirt mound in
    // front, clods flying out behind, head lowered to the work.
    c.shape('markings', 'Markings / dirt mound', [
      [272, GROUND - 4], [372, GROUND - 132], [500, GROUND - 160], [628, GROUND - 132], [728, GROUND - 4],
    ], '#8a5f3d');
    c.oval('markings', 'Markings / dirt clod', 438, GROUND - 82, 36, 24, '#6e4a2a');
    c.oval('markings', 'Markings / dirt clod', 566, GROUND - 70, 28, 20, '#a87a4e');
    for (const [dx, dy, r] of [[-196, -196, 17], [-248, -150, 13], [-168, -262, 12], [206, -210, 15], [252, -158, 11]] as [number, number, number][])
      c.oval('markings', 'Markings / flying dirt', 500 + dx, GROUND + dy, r, r * 0.8, '#8a5f3d', 0.95);
    for (const sgn of [-1, 1]) {
      c.limb('near-legs', 'Near legs / digging arm', [[500 + sgn * 112, 470 + drop], [500 + sgn * 96, 640], [500 + sgn * 52, GROUND - 116]], [44, 36, 30], sgn < 0 ? pal.shade : pal.body);
      c.oval('near-legs', 'Near legs / digging paw', 500 + sgn * 42, GROUND - 108, 34, 26, pal.body);
      for (const dx of [-18, 0, 18])
        c.line('near-legs', 'Near legs / claw', [[500 + sgn * 42 + dx, GROUND - 92], [500 + sgn * 42 + dx, GROUND - 62]], pal.detail, 7);
    }
  } else
  // Forepaws held together at the chest, claws down.
  for (const sgn of [-1, 1]) {
    c.limb('near-legs', 'Near legs / forearm', [[500 + sgn * 104, 452 + drop], [500 + sgn * 52, 560 + drop]], [42, 32], sgn < 0 ? pal.shade : pal.body);
    c.oval('near-legs', 'Near legs / forepaw', 500 + sgn * 44, 578 + drop, 30, 38, pal.body);
    for (const dx of [-16, 0, 16])
      c.line('near-legs', 'Near legs / claw', [[500 + sgn * 44 + dx, 606 + drop], [500 + sgn * 44 + dx, 632 + drop]], pal.detail, 6);
  }
  // Head: small round ears, dark eye patches, pointed snout.
  for (const sgn of [-1, 1]) {
    c.oval('head', 'Head / ear', 500 + sgn * 104, 268 + drop, 34, 34, pal.body);
    c.oval('head', 'Head / inner ear', 500 + sgn * 104, 268 + drop, 18, 18, pal.detail);
  }
  c.oval('head', 'Head', 500, 306 + drop, 116, 104, pal.body);
  c.oval('head', 'Head / muzzle', 500, 356 + drop, 56, 42, pal.light);
  for (const sgn of [-1, 1])
    c.oval('head', 'Head / eye patch', 500 + sgn * 52, 296 + drop, 36, 42, pal.detail, 0.92);
  const closed = plan.mood === 'sleepy';
  c.eye(448, 296 + drop, 13, closed); c.eye(552, 296 + drop, 13, closed);
  c.oval('head', 'Head / nose', 500, 340 + drop, 20, 14, pal.ink);
  c.line('head', 'Head / mouth', [[472, 376 + drop], [500, 390 + drop], [528, 376 + drop]], pal.ink, 7);
  c.oval('head', 'Head / cheek', 420, 352 + drop, 24, 15, '#f0a8a0', 0.5);
  c.oval('head', 'Head / cheek', 580, 352 + drop, 24, 15, '#f0a8a0', 0.5);
  drawAccessories(c, 500, 428 + drop, 500, 306 + drop, 108, true);
}

/** Hippo swimming: only eyes, ears and the great square muzzle ride
 * above the waterline, back a low island, ripples and splash. */
function drawHippoSwimming(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 720);
  // Low back island above the water.
  c.shape('body', 'Body', [
    [120, 668], [240, 548], [520, 500], [740, 548], [820, 640], [760, 690], [220, 692],
  ], pal.body);
  c.shape('markings', 'Markings / back shade', [
    [240, 548], [520, 500], [740, 548], [660, 596], [420, 566], [300, 600],
  ], pal.shade, 0.9, 0.5);
  c.limb('tail', 'Tail', [[150, 620], [92, 690]], [36, 20], pal.shade);
  // Head: ears and eye bumps on top, enormous square muzzle.
  c.oval('head', 'Head / ear', 716, 446, 30, 34, pal.body);
  c.oval('head', 'Head / inner ear', 716, 446, 16, 19, pal.accent);
  c.shape('head', 'Head', [
    [640, 500], [700, 430], [820, 424], [900, 500], [896, 640], [760, 692], [656, 640],
  ], pal.body);
  c.shape('head', 'Head / muzzle', [
    [764, 520], [896, 516], [918, 590], [892, 664], [764, 664], [736, 590],
  ], pal.accent, 0.9, 0.92);
  c.oval('head', 'Head / nostril', 872, 556, 17, 13, pal.ink);
  c.oval('head', 'Head / nostril', 824, 552, 14, 11, pal.ink);
  c.line('head', 'Head / mouth', [[790, 626], [856, 634], [900, 618]], pal.ink, 8);
  c.poly('head', 'Head / tooth', [[812, 632], [836, 634], [824, 664]], '#ffffff');
  // Eye on its bump, above the waterline.
  c.oval('head', 'Head / eye bump', 756, 470, 34, 30, pal.body);
  c.eye(756, 466, 14, plan.mood === 'sleepy');
  c.oval('head', 'Head / cheek', 700, 576, 26, 16, '#f0a8a0', 0.5);
  // Water band over the lower body, ripples, splash at the muzzle.
  const wave: Pt[] = [];
  for (let i = 0; i <= 16; i++) wave.push([40 + i * 57.5, 668 + Math.sin(i * 1.2 + 1) * 18]);
  wave.push([960, 862], [40, 862]);
  c.shape('markings', 'Markings / water', wave, '#5a93b8', 0.75, 0.94);
  for (const [x0, y0, len] of [[130, 736, 170], [430, 776, 200], [690, 740, 170], [250, 822, 180], [600, 826, 210]] as [number, number, number][])
    c.line('markings', 'Markings / ripple', [[x0, y0], [x0 + len / 2, y0 - 12], [x0 + len, y0]], '#dceef5', 8);
  for (const [dx, dy, r] of [[884, 656, 13], [928, 630, 10], [846, 676, 11], [640, 664, 9]] as [number, number, number][])
    c.oval('markings', 'Markings / splash', dx, dy, r, r, '#dceef5', 0.95);
  drawAccessories(c, 668, 560, 772, 536, 104);
}

/** Gorilla knuckle-walks: shoulders ride high, long arms reach the
 * ground, silver saddle over the back, head low with a heavy brow.
 * Sitting turns front-on; sleeping curls into a mound on one arm. */
function drawGorilla(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 640);
  const closed = plan.mood === 'sleepy' || plan.pose === 'sleeping';
  if (plan.pose === 'chest-beating') {
    // Upright display: bipedal stance, both fists drumming the broad
    // chest, mouth open, sound arcs off the chest.
    for (const sgn of [-1, 1]) {
      c.shape(sgn < 0 ? 'far-legs' : 'near-legs', (sgn < 0 ? 'Far legs' : 'Near legs') + ' / leg', [
        [500 + sgn * 60, 640], [500 + sgn * 168, 690], [500 + sgn * 156, 806], [500 + sgn * 56, 806],
      ], sgn < 0 ? pal.shade : pal.body);
      c.oval('near-legs', 'Near legs / foot', 500 + sgn * 122, 820, 74, 24, pal.detail);
      for (const dx of [-36, 0, 36])
        c.line('near-legs', 'Near legs / toe', [[500 + sgn * 122 + dx, 806], [500 + sgn * 122 + dx, 828]], pal.body, 7);
    }
    c.shape('body', 'Body', [[500, 316], [664, 400], [700, 630], [604, 796], [396, 796], [300, 630], [336, 400]], pal.body);
    c.oval('markings', 'Markings / chest', 500, 540, 142, 158, pal.shade, 0.9);
    c.shape('markings', 'Markings / silver saddle', [[402, 428], [500, 382], [598, 428], [582, 488], [418, 488]], '#9aa5ad', 0.95, 0.36);
    for (const sgn of [-1, 1]) {
      // Upper arm out, forearm folded in, fist flat on the chest.
      c.limb(sgn < 0 ? 'far-legs' : 'near-legs', (sgn < 0 ? 'Far legs' : 'Near legs') + ' / arm',
        [[500 + sgn * 168, 440], [500 + sgn * 262, 580], [500 + sgn * 128, 548]], [92, 76, 62], sgn < 0 ? pal.shade : pal.body);
      c.oval('near-legs', 'Near legs / fist', 500 + sgn * 104, 544, 56, 48, pal.detail);
      for (const dy of [-26, 0, 26])
        c.line('near-legs', 'Near legs / finger', [[500 + sgn * 66, 544 + dy], [500 + sgn * 138, 544 + dy]], pal.body, 7);
      c.oval('head', 'Head / ear', 500 + sgn * 122, 292, 34, 40, pal.body);
      c.oval('head', 'Head / inner ear', 500 + sgn * 122, 292, 18, 24, pal.accent);
      // Drum sound arcs beside the chest.
      c.line('markings', 'Markings / drum arc', [[500 + sgn * 236, 470], [500 + sgn * 282, 544], [500 + sgn * 236, 618]], '#e8a83c', 11);
      c.line('markings', 'Markings / drum arc', [[500 + sgn * 286, 440], [500 + sgn * 346, 544], [500 + sgn * 286, 648]], '#e8a83c', 9);
    }
    c.oval('head', 'Head', 500, 294, 126, 116, pal.body);
    c.shape('head', 'Head / brow ridge', [[396, 248], [604, 248], [612, 292], [388, 292]], pal.shade);
    c.oval('head', 'Head / muzzle', 500, 354, 78, 58, pal.shade);
    c.eye(452, 288, 15, false); c.eye(548, 288, 15, false);
    c.oval('head', 'Head / nostril', 476, 338, 15, 11, pal.ink);
    c.oval('head', 'Head / nostril', 524, 338, 15, 11, pal.ink);
    c.oval('head', 'Head / open mouth', 500, 392, 34, 26, pal.ink);
    c.poly('head', 'Head / tooth', [[478, 372], [492, 372], [485, 392]], '#ffffff');
    c.poly('head', 'Head / tooth', [[508, 372], [522, 372], [515, 392]], '#ffffff');
    drawAccessories(c, 500, 424, 500, 294, 118, true);
    return;
  }
  if (plan.pose === 'sitting') {
    c.shape('body', 'Body', [[500, 330], [648, 420], [676, 660], [590, 800], [410, 800], [324, 660], [352, 420]], pal.body);
    c.oval('markings', 'Markings / chest', 500, 590, 118, 150, pal.shade, 0.85);
    c.shape('markings', 'Markings / silver saddle', [[408, 446], [500, 396], [592, 446], [576, 512], [424, 512]], '#9aa5ad', 0.95, 0.38);
    for (const sgn of [-1, 1]) {
      c.limb(sgn < 0 ? 'far-legs' : 'near-legs', (sgn < 0 ? 'Far legs' : 'Near legs') + ' / arm',
        [[500 + sgn * 150, 470], [500 + sgn * 228, 640], [500 + sgn * 216, 806]], [88, 70, 56], sgn < 0 ? pal.shade : pal.body);
      c.oval('near-legs', 'Near legs / knuckle', 500 + sgn * 216, 818, 52, 26, pal.detail);
      c.shape('near-legs', 'Near legs / thigh', [[500 + sgn * 96, 660], [500 + sgn * 196, 700], [500 + sgn * 180, 800], [500 + sgn * 70, 800]], pal.body);
      c.oval('near-legs', 'Near legs / foot', 500 + sgn * 120, 820, 72, 24, pal.detail);
      for (const dx of [-36, 0, 36])
        c.line('near-legs', 'Near legs / toe', [[500 + sgn * 120 + dx, 806], [500 + sgn * 120 + dx, 828]], pal.body, 7);
      c.oval('head', 'Head / ear', 500 + sgn * 122, 306, 34, 40, pal.body);
      c.oval('head', 'Head / inner ear', 500 + sgn * 122, 306, 18, 24, pal.accent);
    }
    c.oval('head', 'Head', 500, 308, 126, 116, pal.body);
    c.shape('head', 'Head / brow ridge', [[396, 262], [604, 262], [612, 306], [388, 306]], pal.shade);
    c.oval('head', 'Head / muzzle', 500, 366, 78, 56, pal.shade);
    c.eye(452, 302, 15, closed); c.eye(548, 302, 15, closed);
    c.oval('head', 'Head / nostril', 476, 352, 15, 11, pal.ink);
    c.oval('head', 'Head / nostril', 524, 352, 15, 11, pal.ink);
    c.line('head', 'Head / mouth', plan.mood === 'sad' ? [[462, 404], [500, 392], [538, 404]] : [[458, 392], [500, 410], [542, 392]], pal.ink, 8);
    drawAccessories(c, 500, 438, 500, 308, 118, true);
    return;
  }
  if (plan.pose === 'sleeping') {
    c.shape('body', 'Body', [[250, 700], [300, 520], [520, 420], [740, 500], [790, 680], [700, 800], [340, 800]], pal.body);
    c.shape('markings', 'Markings / silver saddle', [[380, 566], [520, 482], [656, 534], [612, 612], [444, 628], [392, 618]], '#9aa5ad', 0.95, 0.4);
    c.limb('near-legs', 'Near legs / arm pillow', [[620, 700], [740, 780], [830, 792]], [84, 66, 50], pal.body);
    c.oval('near-legs', 'Near legs / knuckle', 846, 794, 46, 30, pal.detail);
    c.limb('far-legs', 'Far legs / leg', [[340, 720], [280, 800]], [76, 56], pal.shade);
    c.oval('head', 'Head / ear', 668, 596, 32, 38, pal.body);
    c.oval('head', 'Head', 724, 648, 104, 92, pal.body);
    c.shape('head', 'Head / brow ridge', [[640, 606], [800, 600], [806, 640], [646, 646]], pal.shade);
    c.oval('head', 'Head / muzzle', 762, 700, 62, 44, pal.shade);
    c.eye(716, 644, 14, true);
    c.oval('head', 'Head / nostril', 782, 688, 13, 10, pal.ink);
    drawAccessories(c, 640, 700, 724, 648, 100);
    return;
  }
  // Knuckle-walking profile, facing right.
  c.limb('far-legs', 'Far legs / arm', [[612, 520], [648, 700], [640, 816]], [82, 62, 50], pal.shade);
  c.oval('far-legs', 'Far legs / knuckle', 644, 826, 50, 24, pal.detail);
  c.limb('far-legs', 'Far legs / leg', [[372, 596], [336, 722], [368, 816]], [92, 70, 54], pal.shade);
  c.oval('far-legs', 'Far legs / foot', 392, 826, 56, 22, pal.detail);
  c.shape('body', 'Body', [
    [292, 486], [452, 372], [632, 332], [726, 430], [712, 612],
    [560, 692], [380, 676], [282, 590],
  ], pal.body);
  // Round 6: saddle softened — a quiet silver wash following the
  // back curve, inset from the silhouette, never a hard grey slab.
  c.shape('markings', 'Markings / silver saddle', [
    [368, 492], [478, 416], [596, 392], [612, 452], [508, 512], [404, 532],
  ], '#9aa5ad', 0.95, 0.42);
  c.oval('markings', 'Markings / chest', 668, 540, 66, 104, pal.shade, 0.8);
  // Near bent leg with a flat foot.
  c.shape('near-legs', 'Near legs / thigh', [[330, 560], [470, 600], [452, 740], [330, 760], [292, 650]], pal.body);
  c.limb('near-legs', 'Near legs / shin', [[420, 720], [428, 816]], [62, 50], pal.body);
  c.oval('near-legs', 'Near legs / foot', 462, 826, 66, 23, pal.detail);
  for (const dx of [-30, 4, 38])
    c.line('near-legs', 'Near legs / toe', [[462 + dx, 812], [462 + dx, 832]], pal.body, 7);
  // Near long arm down to the knuckles.
  c.limb('near-legs', 'Near legs / arm', [[676, 486], [726, 684], [720, 818]], [96, 72, 56], pal.body);
  c.oval('near-legs', 'Near legs / knuckle', 724, 828, 54, 25, pal.detail);
  for (const dx of [-30, 0, 30])
    c.line('near-legs', 'Near legs / finger', [[724 + dx, 814], [724 + dx, 836]], pal.body, 7);
  // Head low in front of the shoulders.
  c.oval('head', 'Head / ear', 706, 402, 30, 36, pal.body);
  c.oval('head', 'Head / inner ear', 706, 402, 16, 21, pal.accent);
  c.shape('head', 'Head', [[706, 316], [816, 300], [884, 378], [866, 500], [764, 548], [688, 478], [680, 380]], pal.body);
  c.shape('head', 'Head / crest', [[720, 322], [800, 282], [852, 330], [776, 352], [724, 356]], pal.shade);
  c.shape('head', 'Head / brow ridge', [[740, 372], [872, 366], [878, 408], [746, 414]], pal.shade);
  c.oval('head', 'Head / muzzle', 824, 472, 64, 52, pal.shade);
  c.eye(806, 404, 14, closed);
  c.oval('head', 'Head / nostril', 852, 452, 15, 11, pal.ink);
  c.oval('head', 'Head / nostril', 820, 456, 12, 9, pal.ink);
  c.line('head', 'Head / mouth', plan.mood === 'sad' ? [[796, 508], [834, 496], [862, 506]] : [[794, 496], [830, 512], [860, 498]], pal.ink, 7);
  c.oval('head', 'Head / cheek', 762, 468, 24, 15, '#f0a8a0', 0.4);
  drawAccessories(c, 738, 458, 786, 424, 104); // neck anchor under the jaw, not on the arm (round 7)
}

/** Raccoon sitting front-on (round 5: the side sitting pose read
 * generic): haunches wide, feet forward, ringed tail curled around
 * one side, front paws together holding an acorn at the chest. */
function drawRaccoonSitting(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 620);
  // Ringed tail curled around the right side, behind the body.
  c.shape('tail', 'Tail', [
    [610, 560], [760, 600], [830, 720], [790, 826], [640, 838], [580, 760], [600, 640],
  ], pal.body);
  for (const [x0, y0, x1, y1] of [[700, 586, 664, 700], [772, 646, 724, 776], [806, 736, 736, 826]] as [number, number, number, number][])
    c.line('tail', 'Tail / ring', [[x0, y0], [x1, y1]], pal.detail, 34);
  c.shape('tail', 'Tail / dark tip', [[790, 826], [640, 838], [612, 790], [726, 772]], pal.detail);
  // Body + belly + haunches + forward feet.
  c.shape('body', 'Body', [[500, 360], [640, 440], [668, 680], [580, 806], [420, 806], [332, 680], [360, 440]], pal.body);
  c.oval('markings', 'Markings / belly', 500, 640, 116, 142, pal.light, 0.9);
  for (const sgn of [-1, 1]) {
    c.shape('near-legs', 'Near legs / haunch', [[500 + sgn * 90, 640], [500 + sgn * 200, 680], [500 + sgn * 190, 800], [500 + sgn * 66, 800]], pal.body);
    c.oval('near-legs', 'Near legs / foot', 500 + sgn * 128, 820, 76, 26, pal.shade);
    for (const dx of [-40, 0, 40])
      c.line('near-legs', 'Near legs / toe', [[500 + sgn * 128 + dx, 804], [500 + sgn * 128 + dx, 830]], pal.detail, 7);
  }
  // Arms reaching in, paws together over the acorn.
  c.limb('far-legs', 'Far legs / arm', [[392, 500], [428, 612], [468, 640]], [58, 48, 40], pal.shade);
  c.limb('near-legs', 'Near legs / arm', [[608, 500], [572, 612], [532, 640]], [58, 48, 40], pal.body);
  c.oval('markings', 'Markings / acorn', 500, 656, 42, 54, '#b07a4a');
  c.shape('markings', 'Markings / acorn cap', [[456, 632], [500, 602], [544, 632], [528, 656], [472, 656]], pal.detail);
  c.line('markings', 'Markings / acorn stem', [[500, 606], [514, 578]], pal.detail, 9);
  c.oval('near-legs', 'Near legs / paw', 462, 644, 36, 30, pal.shade);
  c.oval('near-legs', 'Near legs / paw', 538, 644, 36, 30, pal.shade);
  for (const px of [462, 538]) for (const dx of [-16, 0, 16])
    c.line('near-legs', 'Near legs / finger', [[px + dx, 630], [px + dx, 654]], pal.detail, 6);
  // Head: pointed ears, bandit mask across both eyes, pale muzzle.
  for (const sgn of [-1, 1]) {
    c.poly('head', 'Head / ear', [[500 + sgn * 66, 252], [500 + sgn * 128, 140], [500 + sgn * 158, 268]], pal.body);
    c.poly('head', 'Head / inner ear', [[500 + sgn * 92, 240], [500 + sgn * 124, 180], [500 + sgn * 138, 252]], pal.light);
  }
  c.oval('head', 'Head', 500, 330, 148, 132, pal.body);
  c.shape('head', 'Head / mask', [
    [366, 296], [470, 268], [500, 300], [530, 268], [634, 296],
    [622, 372], [540, 396], [500, 366], [460, 396], [378, 372],
  ], pal.detail);
  const closed = plan.mood === 'sleepy';
  for (const sgn of [-1, 1]) {
    c.oval('head', 'Head / eye patch', 500 + sgn * 58, 322, 34, 34, '#ffffff');
    c.eye(500 + sgn * 58, 322, 16, closed);
    c.oval('head', 'Head / cheek', 500 + sgn * 104, 396, 26, 16, '#f0a8a0', 0.5);
  }
  c.oval('head', 'Head / muzzle', 500, 414, 66, 48, pal.light);
  c.oval('head', 'Head / nose', 500, 396, 22, 16, pal.ink);
  c.line('head', 'Head / smile', plan.mood === 'sad' ? [[468, 448], [500, 436], [532, 448]] : [[466, 436], [500, 454], [534, 436]], pal.ink, 7);
  drawAccessories(c, 500, 472, 500, 330, 138, true);
}

/** Koala sleeping curled on a branch fork (round 5: sleeping was
 * the awake pose with closed eyes): round body hugging the branch,
 * head resting sideways on its paws, one arm draped over. */
function drawKoalaSleeping(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 600);
  // Branch fork the koala is curled into.
  c.limb('body', 'Body / branch', [[120, 830], [380, 620], [640, 430], [850, 300]], [92, 78, 62, 46], '#8a5f3d');
  c.limb('body', 'Body / branch fork', [[430, 580], [300, 420], [240, 300]], [56, 46, 34], '#7a5233');
  c.limb('body', 'Body / branch shade', [[176, 830], [430, 640], [676, 462]], [38, 32, 24], '#6e4a2a');
  eucalyptus(c, 826, 356, 0.95, 1);
  eucalyptus(c, 252, 330, 0.8, -1);
  // Curled round body tucked into the fork.
  c.shape('body', 'Body', [
    [452, 330], [620, 380], [690, 540], [620, 700], [440, 730],
    [318, 640], [308, 470], [362, 362],
  ], pal.body);
  c.oval('markings', 'Markings / chest', 520, 590, 104, 122, pal.light, 0.85);
  // Tucked leg + foot gripping the branch below.
  c.shape('near-legs', 'Near legs / thigh', [[380, 620], [500, 660], [486, 766], [360, 756], [330, 676]], pal.body);
  c.oval('near-legs', 'Near legs / foot', 420, 776, 78, 30, pal.shade);
  for (const dx of [-40, 0, 40])
    c.line('near-legs', 'Near legs / claw', [[420 + dx, 764], [416 + dx, 792]], pal.detail, 7);
  // Arm draped over the branch, paw hanging loose.
  c.limb('far-legs', 'Far legs / arm', [[560, 470], [690, 520], [716, 640]], [62, 54, 44], pal.shade);
  c.oval('far-legs', 'Far legs / paw', 718, 664, 42, 48, pal.shade);
  for (const dx of [-24, 0, 24])
    c.line('far-legs', 'Far legs / claw', [[718 + dx, 700], [714 + dx, 728]], pal.detail, 7);
  // Head resting sideways on the near paw.
  c.limb('near-legs', 'Near legs / arm', [[470, 540], [560, 640], [640, 656]], [66, 56, 46], pal.body);
  c.oval('near-legs', 'Near legs / paw', 660, 656, 48, 38, pal.body);
  for (const [ex, ey, er] of [[486, 356, 92], [664, 392, 80]] as [number, number, number][]) {
    c.oval('head', 'Head / ear', ex, ey, er, er, pal.body);
    c.oval('head', 'Head / inner ear', ex, ey, er * 0.64, er * 0.64, pal.light);
    for (const [dx, dy] of [[-0.55, -0.5], [0.5, -0.55], [-0.62, 0.35], [0.58, 0.4]] as [number, number][])
      c.oval('head', 'Head / ear fluff', ex + dx * er * 0.86, ey + dy * er * 0.86, 30, 30, pal.light, 0.9);
  }
  c.oval('head', 'Head', 566, 482, 142, 126, pal.body);
  c.eye(508, 470, 16, true);
  c.eye(628, 470, 16, true);
  c.oval('head', 'Head / nose', 568, 528, 42, 56, pal.ink);
  c.oval('head', 'Head / nose shine', 552, 504, 14, 20, '#ffffff', 0.5);
  c.line('head', 'Head / smile', [[538, 600], [568, 612], [598, 600]], pal.ink, 7);
  c.oval('head', 'Head / cheek', 462, 540, 30, 19, '#f0a8a0', 0.5);
  c.oval('head', 'Head / cheek', 674, 540, 30, 19, '#f0a8a0', 0.5);
  // Slow breath arcs by the nose — sleep without any text.
  for (const [dx, dy, r] of [[96, 66, 16], [128, 96, 22]] as [number, number, number][])
    c.line('markings', 'Markings / breath', [[568 + dx - r, 528 + dy], [568 + dx, 528 + dy - r * 0.6], [568 + dx + r, 528 + dy]], pal.shade, 7);
  drawAccessories(c, 566, 616, 566, 482, 130, true);
}

/** Beaver swimming: arched back and head above the water, flat
 * paddle tail floating on the surface behind, paws holding a stick. */
function drawBeaverSwimming(c: BrainCanvas, spec: QuadrupedSpec) {
  const pal = c.pal, plan = c.plan;
  void spec;
  c.shadow(500, GROUND + 8, 680);
  // Paddle tail flat on the surface behind the body.
  c.shape('tail', 'Tail', [
    [300, 612], [150, 596], [62, 650], [84, 716], [240, 726], [320, 676],
  ], pal.shade);
  for (let i = 0; i < 3; i++)
    c.line('tail', 'Tail / hatch', [[110 + i * 62, 624], [150 + i * 62, 706]], pal.detail, 7);
  for (let i = 0; i < 2; i++)
    c.line('tail', 'Tail / hatch', [[96, 652 + i * 34], [286, 640 + i * 34]], pal.detail, 7);
  // Arched back above the waterline.
  c.shape('body', 'Body', [
    [240, 664], [330, 536], [540, 492], [712, 540], [796, 622], [756, 682], [360, 696], [268, 688],
  ], pal.body);
  c.shape('markings', 'Markings / back shade', [
    [330, 536], [540, 492], [712, 540], [646, 584], [440, 554], [366, 592],
  ], pal.shade, 0.9, 0.55);
  c.limb('far-legs', 'Far legs / paw', [[612, 622], [678, 690]], [44, 36], pal.shade);
  // Head held high: tiny ear, pale muzzle, orange buck teeth.
  c.oval('head', 'Head / ear', 706, 456, 28, 28, pal.body);
  c.oval('head', 'Head / inner ear', 706, 456, 15, 15, pal.accent);
  c.oval('head', 'Head', 748, 530, 94, 86, pal.body);
  c.oval('head', 'Head / muzzle', 816, 564, 50, 38, pal.light);
  c.oval('head', 'Head / nose', 854, 546, 18, 14, pal.ink);
  c.eye(770, 508, 14, plan.mood === 'sleepy');
  c.poly('head', 'Head / teeth', [[812, 590], [846, 590], [844, 630], [814, 630]], '#e8a83c');
  c.line('head', 'Head / teeth split', [[829, 592], [829, 628]], pal.detail, 5);
  for (let i = -1; i <= 1; i++)
    c.line('head', 'Head / whisker', [[840, 560 + i * 12], [916, 544 + i * 26]], pal.ink, 4);
  c.oval('head', 'Head / cheek', 748, 570, 24, 15, '#f0a8a0', 0.5);
  // Near paws holding a gnawed stick at the surface.
  c.limb('detail', 'Detail / stick', [[636, 672], [796, 630]], [30, 24], '#8a5f3d');
  c.oval('detail', 'Detail / stick end', 802, 628, 20, 20, '#e8cfa8');
  c.limb('near-legs', 'Near legs / paw', [[656, 614], [724, 678]], [52, 42], pal.body);
  c.oval('near-legs', 'Near legs / paw pad', 736, 684, 38, 24, pal.light);
  // Water band with a wavy top edge over the body's lower half.
  const wave: Pt[] = [];
  for (let i = 0; i <= 16; i++) wave.push([40 + i * 57.5, 656 + Math.sin(i * 1.35 + 0.7) * 20]);
  wave.push([960, 862], [40, 862]);
  c.shape('markings', 'Markings / water', wave, '#5a93b8', 0.75, 0.92);
  for (const [x0, y0, len] of [[150, 720, 150], [420, 758, 190], [660, 726, 160], [260, 808, 170], [580, 814, 200]] as [number, number, number][])
    c.line('markings', 'Markings / ripple', [[x0, y0], [x0 + len / 2, y0 - 12], [x0 + len, y0]], '#dceef5', 8);
  for (const [dx, dy, r] of [[716, 642, 13], [782, 628, 10], [826, 656, 12]] as [number, number, number][])
    c.oval('markings', 'Markings / splash', dx, dy, r, r, '#dceef5', 0.95);
  drawAccessories(c, 672, 552, 748, 530, 90);
}

/** Bat: hanging upside down with wings wrapped like a cloak, or
 * flying with both scalloped membrane wings spread wide. */
function drawBat(c: BrainCanvas, groundY: number) {
  const pal = c.pal, plan = c.plan;
  const closed = plan.mood === 'sleepy' || plan.pose === 'sleeping';
  if (plan.pose === 'flying') {
    for (const sgn of [-1, 1]) {
      c.shape('wing', 'Wing', [
        [500 + sgn * 70, 430], [500 + sgn * 300, 300], [500 + sgn * 452, 330],
        [500 + sgn * 400, 430], [500 + sgn * 330, 410], [500 + sgn * 300, 520],
        [500 + sgn * 210, 470], [500 + sgn * 160, 570], [500 + sgn * 80, 520],
      ], pal.shade);
      c.line('wing', 'Wing / finger', [[500 + sgn * 80, 450], [500 + sgn * 300, 330], [500 + sgn * 440, 348]], pal.detail, 9);
      c.line('wing', 'Wing / finger', [[500 + sgn * 84, 480], [500 + sgn * 290, 440], [500 + sgn * 392, 438]], pal.detail, 8);
      c.oval('wing', 'Wing / thumb claw', 500 + sgn * 96, 420, 20, 26, pal.detail);
    }
    c.shape('tail', 'Tail', [[452, 610], [548, 610], [524, 700], [476, 700]], pal.shade);
    for (const sgn of [-1, 1])
      c.limb('legs', 'Legs / foot', [[500 + sgn * 44, 620], [500 + sgn * 62, 692]], [30, 22], pal.body);
    c.oval('body', 'Body', 500, 520, 104, 128, pal.body);
    c.oval('body', 'Body / belly', 500, 556, 66, 84, pal.light, 0.85);
    for (const sgn of [-1, 1]) {
      c.poly('head', 'Head / ear', [[500 + sgn * 40, 356], [500 + sgn * 96, 222], [500 + sgn * 122, 368]], pal.body);
      c.poly('head', 'Head / inner ear', [[500 + sgn * 62, 348], [500 + sgn * 94, 264], [500 + sgn * 106, 352]], pal.accent);
    }
    c.oval('head', 'Head', 500, 416, 102, 92, pal.body);
    c.eye(458, 404, 16, closed); c.eye(542, 404, 16, closed);
    c.oval('head', 'Head / nose', 500, 440, 20, 15, pal.accent);
    c.line('head', 'Head / smile', [[466, 462], [500, 480], [534, 462]], pal.ink, 7);
    for (const sgn of [-1, 1])
      c.poly('head', 'Head / fang', [[500 + sgn * 22 - 9, 472], [500 + sgn * 22 + 9, 472], [500 + sgn * 22, 502]], '#ffffff');
    c.oval('head', 'Head / cheek', 424, 448, 24, 15, '#f0a8a0', 0.55);
    c.oval('head', 'Head / cheek', 576, 448, 24, 15, '#f0a8a0', 0.55);
    drawAccessories(c, 500, 512, 500, 416, 98, true);
    return;
  }
  // Hanging: branch across the top, feet gripping, cloak of wings.
  c.limb('legs', 'Legs / branch', [[90, 216], [500, 186], [910, 216]], [52, 46, 52], '#8a5f3d');
  c.limb('legs', 'Legs / branch shade', [[130, 238], [500, 210], [870, 238]], [22, 18, 22], '#6e4a2a');
  eucalyptus(c, 158, 228, 0.85, -1);
  eucalyptus(c, 848, 228, 0.85, 1);
  for (const sgn of [-1, 1]) {
    c.limb('legs', 'Legs / leg', [[500 + sgn * 52, 316], [500 + sgn * 58, 232]], [34, 28], pal.body);
    for (const dx of [-26, 0, 26])
      c.line('legs', 'Legs / toe', [[500 + sgn * 58 + dx, 238], [500 + sgn * 58 + dx, 206]], pal.detail, 9);
  }
  // Wrapped wings: one cloak mass, fold lines, scalloped hem.
  // Sleeping (round 6): wings folded tight around the body like a
  // blanket — narrower cloak, hem pulled in, breath arcs beside it.
  const sleeping = plan.pose === 'sleeping';
  const wrap = sleeping ? 0.78 : 1;
  const wx = (x: number) => 500 + (x - 500) * wrap;
  c.shape('wing', 'Wing', [
    [500, 292], [wx(636), 360], [wx(668), 560], [wx(612), 700], [wx(548), 652], [500, 724],
    [wx(452), 652], [wx(388), 700], [wx(332), 560], [wx(364), 360],
  ], pal.shade);
  c.shape('body', 'Body', [
    [500, 310], [wx(606), 380], [wx(626), 560], [wx(566), 676], [500, 622], [wx(434), 676],
    [wx(374), 560], [wx(394), 380],
  ], pal.body);
  if (sleeping) {
    c.line('wing', 'Wing / wrap seam', [[500, 330], [512, 500], [500, 640]], pal.detail, 9);
    for (const [dx, dy, r] of [[196, 430, 34], [248, 372, 26], [292, 322, 19]] as [number, number, number][])
      c.line('markings', 'Markings / breath', [[500 + dx - r, dy], [500 + dx, dy - r * 0.55], [500 + dx + r, dy]], pal.accent, 8);
  }
  for (const sgn of [-1, 1]) {
    c.line('wing', 'Wing / fold', [[500 + sgn * 62, 360], [500 + sgn * 108, 540], [500 + sgn * 84, 664]], pal.detail, 9);
    c.line('wing', 'Wing / fold', [[500 + sgn * 128, 400], [500 + sgn * 158, 560], [500 + sgn * 128, 668]], pal.detail, 8);
    c.oval('wing', 'Wing / thumb claw', 500 + sgn * 148, 392, 20, 28, pal.detail);
  }
  c.oval('body', 'Body / belly', 500, 520, 74, 104, pal.light, 0.8);
  c.shape('tail', 'Tail', [[462, 668], [538, 668], [518, 744], [482, 744]], pal.shade);
  // Head at the bottom of the cloak, ears pointing down-out.
  for (const sgn of [-1, 1]) {
    const earReach = sleeping ? 96 : 138;
    c.poly('head', 'Head / ear', [[500 + sgn * 52, 620], [500 + sgn * earReach, 716], [500 + sgn * 44, 716]], pal.body);
    c.poly('head', 'Head / inner ear', [[500 + sgn * 66, 640], [500 + sgn * (earReach - 20), 700], [500 + sgn * 62, 696]], pal.accent);
  }
  c.oval('head', 'Head', 500, 652, 104, 94, pal.body);
  c.eye(456, 640, 16, closed); c.eye(544, 640, 16, closed);
  c.oval('head', 'Head / nose', 500, 676, 20, 15, pal.accent);
  c.line('head', 'Head / smile', [[466, 698], [500, 714], [534, 698]], pal.ink, 7);
  if (!sleeping) for (const sgn of [-1, 1])
    c.poly('head', 'Head / fang', [[500 + sgn * 22 - 9, 706], [500 + sgn * 22 + 9, 706], [500 + sgn * 22, 734]], '#ffffff');
  c.oval('head', 'Head / cheek', 422, 684, 24, 15, '#f0a8a0', 0.55);
  c.oval('head', 'Head / cheek', 578, 684, 24, 15, '#f0a8a0', 0.55);
  void groundY;
  drawAccessories(c, 500, 566, 500, 652, 100, true);
}

const pawFill = (c: BrainCanvas) =>
  ['sheep', 'raccoon', 'hedgehog', 'koala', 'beaver', 'skunk', 'armadillo', 'gorilla', 'rhinoceros', 'red panda', 'porcupine'].includes(c.plan.subject) ? c.pal.detail : c.pal.light;
function leg(c: BrainCanvas, id: string, name: string, hipX: number, hipY: number,
  groundY: number, legL: number, fill: string, pose: BrainPose, dir: 1 | -1) {
  // Red panda legs are thick dark socks, not sticks (round 8).
  const slim = c.plan.subject === 'sheep' ? 0.70 : ['hedgehog', 'beaver', 'armadillo', 'skunk'].includes(c.plan.subject) ? 0.8 : c.plan.subject === 'koala' ? 0.85 : c.plan.subject === 'red panda' ? 1.6 : 1;
  const w = Math.max(26, legL * 0.17 * slim);
  if (pose === 'pronking') {
    // Tucked under the belly, hooves paired — the pronk signal.
    c.limb(id, name, [[hipX, hipY], [hipX + dir * legL * 0.10, hipY + legL * 0.34], [hipX - dir * legL * 0.16, hipY + legL * 0.44]], [w * 1.5, w, w * 0.8], fill);
    c.oval(id, name + ' paw', hipX - dir * legL * 0.16, hipY + legL * 0.46, 28, 14, pawFill(c));
    return;
  }
  if (pose === 'running' || pose === 'jumping') {
    const reach = dir * legL * (pose === 'running' ? 0.62 : 0.58);
    const lift = pose === 'jumping' ? legL * 0.52 : legL * 0.10;
    c.limb(id, name, [[hipX, hipY], [hipX + reach * 0.45, (hipY + groundY) / 2], [hipX + reach, groundY - lift]], [w * 1.5, w, w * 0.8], fill);
    c.oval(id, name + ' paw', hipX + reach + dir * 18, groundY - lift, 30, 15, pawFill(c));
    return;
  }
  // Thigh tapers to ankle; paw points forward. Hind leg gets a hock bend.
  const kneeX = hipX + (dir < 0 ? -legL * 0.10 : legL * 0.03);
  const ankleX = hipX + (dir < 0 ? legL * 0.05 : 0);
  c.limb(id, name, [[hipX, hipY], [kneeX, hipY + legL * 0.52], [ankleX, groundY - 16]], [w * 1.65, w * 1.05, w * 0.82], fill);
  c.oval(id, name + ' paw', ankleX + 20, groundY - 14, 34, 16, pawFill(c));
}

function drawTail(c: BrainCanvas, spec: QuadrupedSpec, x: number, y: number, wagging: boolean) {
  const pal = c.pal;
  switch (spec.tail) {
    case 'wag':
      c.limb('tail', 'Tail', [[x, y], [x - 74, y - (wagging ? 96 : 40)], [x - 96, y - (wagging ? 176 : 96)]], [52, 42, 30], pal.body);
      c.oval('tail', 'Tail / tip', x - 98, y - (wagging ? 184 : 104), 24, 24, pal.light);
      break;
    case 'curled':
      c.line('tail', 'Tail', [[x, y], [x - 52, y - 30], [x - 78, y - 74], [x - 44, y - 96], [x - 22, y - 66]], pal.shade, 13);
      break;
    case 'bushy': {
      if (c.plan.subject === 'anteater') {
        // Enormous shaggy plume sweeping behind, banded fur strokes.
        // Round 13: a narrower bushy PLUME, not a beaver paddle —
        // tall at the root, tapering to a soft point, fur strokes
        // running along its length.
        c.shape('tail', 'Tail', [
          [x + 84, y - 44], [x - 70, y - 88], [x - 240, y - 62], [x - 388, y + 34],
          [x - 300, y + 128], [x - 90, y + 150], [x + 84, y + 88],
        ], pal.body);
        c.oval('tail', 'Tail / root', x + 46, y + 22, 66, 54, pal.body);
        for (let i = 0; i < 7; i++)
          c.line('tail', 'Tail / shag', [[x - 30 - i * 46, y - 52 + i * 13], [x - 110 - i * 40, y + 66 + i * 7]], pal.detail, 9);
        c.shape('tail', 'Tail / pale tip', [[x - 282, y - 40], [x - 388, y + 34], [x - 300, y + 128], [x - 238, y + 40]], pal.shade, 0.9, 0.55);
        break;
      }
      if (c.plan.subject === 'squirrel') {
        c.shape('tail', 'Tail', [[x, y + 60], [x - 130, y - 60], [x - 120, y - 300], [x - 30, y - 420], [x + 44, y - 300], [x + 30, y - 40]], pal.body);
        break;
      }
      // Fox/wolf: a teardrop swept DOWN-back at an angle, root buried
      // in the hip, tip pointed low (round 2 was a horizontal
      // sausage level with the back, merging with the hind leg).
      const fox = c.plan.subject === 'fox';
      const tipX = x - (fox ? 292 : 258), tipY = y + (fox ? 196 : 172);
      c.shape('tail', 'Tail', [
        [x + 88, y + 14], [x - 52, y + 22], [x - 196, y + 78], [tipX, tipY],
        [x - 168, y + 178], [x - 20, y + 132], [x + 88, y + 92],
      ], pal.body);
      // Root buried low in the hip: a high root oval made the bump
      // on the fox's back in round 3.
      c.oval('tail', 'Tail / root', x + 46, y + 58, 64, 44, pal.body);
      if (fox)
        c.shape('tail', 'Tail / white tip', [
          [x - 196, y + 66], [tipX, tipY], [x - 168, y + 178], [x - 150, y + 108],
        ], pal.accent);
      else
        c.shape('tail', 'Tail / shade tip', [
          [x - 176, y + 56], [tipX, tipY], [x - 150, y + 156], [x - 132, y + 94],
        ], pal.accent, 0.9, 0.5);
      break;
    }
    case 'thick':
      // Otter: thick at the root, tapering to a point on the ground.
      c.limb('tail', 'Tail', [[x + 56, y + 26], [x - 120, y + 104], [x - 272, y + 176]], [72, 52, 20], pal.body);
      c.limb('tail', 'Tail / shade', [[x - 150, y + 122], [x - 272, y + 176]], [40, 18], pal.shade);
      break;
    case 'ringed': {
      if (c.plan.subject === 'red panda') {
        // Round 7: red panda rings are ROUND pale bands bowed
        // around a very bushy tail, not straight dark stripes
        // stamped across a raccoon tail.
        c.shape('tail', 'Tail', [
          [x + 96, y - 66], [x - 60, y - 62], [x - 216, y + 22], [x - 282, y + 148],
          [x - 168, y + 196], [x - 6, y + 128], [x + 92, y + 66],
        ], pal.body);
        c.oval('tail', 'Tail / root', x + 52, y, 82, 72, pal.body);
        for (const [cxr, cyr, rr] of [[-52, 6, 62], [-128, 44, 58], [-198, 96, 50]] as [number, number, number][]) {
          // Bowed band from the tail's top edge to its bottom edge.
          const arc: Pt[] = [];
          for (let i = 0; i <= 6; i++) {
            const t = -1 + (i / 6) * 2;
            arc.push([x + cxr - (1 - t * t) * 26, y + cyr + t * rr]);
          }
          c.line('tail', 'Tail / ring', arc, pal.accent, 32);
        }
        c.shape('tail', 'Tail / pale tip', [[x - 238, y + 92], [x - 282, y + 148], [x - 208, y + 190], [x - 188, y + 122]], pal.accent);
        break;
      }
      // Raccoon: bushy angled tail with dark rings across it.
      c.shape('tail', 'Tail', [
        [x + 110, y - 52], [x - 30, y - 44], [x - 190, y + 40], [x - 268, y + 168],
        [x - 156, y + 186], [x - 10, y + 120], [x + 100, y + 78],
      ], pal.body);
      c.oval('tail', 'Tail / root', x + 58, y + 12, 80, 68, pal.body);
      for (const [rx0, ry0, rx1, ry1] of [[-58, -34, -34, 118], [-132, 2, -104, 152], [-202, 58, -172, 178]] as [number, number, number, number][])
        c.line('tail', 'Tail / ring', [[x + rx0, y + ry0], [x + rx1, y + ry1]], pal.detail, 30);
      c.shape('tail', 'Tail / dark tip', [[x - 228, y + 104], [x - 268, y + 168], [x - 198, y + 184], [x - 186, y + 128]], pal.detail);
      break;
    }
    case 'long':
      if (c.plan.pose === 'sitting') {
        // Sitting cat-family tail wraps around the haunch along
        // the ground, tip resting by the front paws (round 7:
        // cheetah sitting kept the standing tail in the air).
        c.limb('tail', 'Tail', [[x + 30, y + 120], [x - 70, y + 250], [x + 90, y + 300], [x + 300, y + 296]], [38, 34, 30, 24], pal.body);
        if (c.plan.subject === 'cheetah' || c.plan.subject === 'leopard')
          c.oval('tail', 'Tail / tip', x + 322, y + 294, 34, 24, pal.accent);
        break;
      }
      c.limb('tail', 'Tail', [[x, y], [x - 90, y - 70], [x - 104, y - 196], [x - 62, y - 268]], [34, 28, 24, 20], pal.body);
      if (c.plan.subject === 'cheetah')
        c.oval('tail', 'Tail / tip', x - 62, y - 272, 26, 30, pal.accent);
      if (c.plan.subject === 'unicorn')
        c.limb('tail', 'Tail / flowing', [[x - 62, y - 268], [x - 30, y - 180], [x - 44, y - 60]], [44, 54, 36], pal.accent);
      break;
    case 'thin':
      c.line('tail', 'Tail', [[x, y + 30], [x - 130, y + 66], [x - 250, y + 52]], pal.accent, 11);
      break;
    case 'tuft':
      c.limb('tail', 'Tail', [[x, y], [x - 56, y + 90], [x - 62, y + 190]], [30, 22, 18], pal.body);
      c.oval('tail', 'Tail / tuft', x - 62, y + 216, 26, 40, pal.detail);
      break;
    case 'short':
      c.oval('tail', 'Tail', x - 22, y + 16, 34, 30, c.plan.subject === 'rabbit' ? pal.light : pal.body);
      break;
    case 'paddle': {
      // Beaver: one huge flat paddle dragging behind, cross-hatched.
      c.shape('tail', 'Tail', [
        [x + 52, y + 6], [x - 120, y + 26], [x - 292, y + 104], [x - 306, y + 178],
        [x - 150, y + 206], [x + 30, y + 140],
      ], pal.shade);
      for (let i = 0; i < 4; i++)
        c.line('tail', 'Tail / hatch', [[x - 40 - i * 62, y + 44 + i * 26], [x - 96 - i * 56, y + 150 + i * 10]], pal.detail, 7);
      for (let i = 0; i < 3; i++)
        c.line('tail', 'Tail / hatch', [[x - 250 + i * 84, y + 92], [x - 190 + i * 84, y + 186]], pal.detail, 7);
      break;
    }
    case 'plume': {
      // Skunk: enormous upright plume, white stripe down its centre.
      // Alert pose lifts it higher and curls it forward over the back.
      const alert = c.plan.pose === 'alert';
      const lift = alert ? 74 : 0, fwd = alert ? 92 : 0;
      c.shape('tail', 'Tail', [
        [x + 44, y + 84], [x - 96, y + 10], [x - 178 + fwd * 0.4, y - 190 - lift * 0.5], [x - 118 + fwd, y - 372 - lift],
        [x + 6 + fwd, y - 396 - lift], [x + 78 + fwd * 0.7, y - 240 - lift * 0.6], [x + 74, y - 40],
      ], pal.body);
      c.shape('tail', 'Tail / stripe', [
        [x - 66 + fwd * 0.85, y - 330 - lift], [x - 6 + fwd, y - 368 - lift], [x + 34 + fwd * 0.7, y - 220 - lift * 0.6], [x + 30, y - 30],
        [x - 26, y - 16], [x - 44 + fwd * 0.5, y - 200 - lift * 0.5],
      ], pal.accent);
      if (alert) for (const [dx, dy] of [[-196, -300], [-168, -392], [-96, -452]] as [number, number][])
        c.line('tail', 'Tail / alert arc', [[x + dx + fwd, y + dy - lift], [x + dx - 34 + fwd, y + dy - 44 - lift]], pal.shade, 9);
      break;
    }
    case 'none': break;
  }
}

function drawMarkings(c: BrainCanvas, spec: QuadrupedSpec,
  bx: (t: number) => number, by: (t: number, v: number) => number, bodyL: number, bodyD: number) {
  const pal = c.pal;
  if (spec.marking === 'spots' || c.plan.subject === 'dog') {
    if (c.plan.subject === 'cheetah') {
      // Solid spots scattered like a real coat (round 7: the 8x3
      // grid still read as aligned rows however much it jittered).
      // Free deterministic scatter, denser over the back, thinning
      // toward the belly; every spot its own size and squash.
      const jit = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
      // Stratified scatter (round 8): the free hash clustered every
      // spot at the rear. Columns are permuted so shoulder, flank
      // and hip each carry their share, jittered inside the column.
      for (let i = 0; i < 40; i++) {
        const col = (i * 17) % 40;
        const t = 0.04 + (col / 40) * 0.90 + (jit(i * 3 + 1) - 0.5) * 0.035;
        const v = -0.40 + Math.pow(jit(i * 5 + 2), 1.15) * 0.80;
        const r = 7 + jit(i * 7 + 3) * 9;
        c.oval('markings', 'Markings / spot', bx(t), by(t, v), r, r * (0.72 + jit(i * 11 + 4) * 0.4), pal.detail, 0.92);
      }
    } else {
      c.oval('markings', 'Markings / spot', bx(0.34), by(0.34, -0.16), bodyL * 0.13, bodyD * 0.30, pal.shade, 0.9);
      c.oval('markings', 'Markings / spot', bx(0.66), by(0.66, 0.02), bodyL * 0.09, bodyD * 0.22, pal.shade, 0.9);
    }
  }
  if (spec.marking === 'rosettes') {
    // Leopard rosettes: broken dark rings around a deeper centre.
    const jit = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < 12; i++) {
      const col = i % 6, row = Math.floor(i / 6);
      const t = 0.10 + col * 0.155 + (jit(i) - 0.5) * 0.08, v = -0.30 + row * 0.52 + (jit(i + 40) - 0.5) * 0.18;
      const cxR = bx(t), cyR = by(t, v), rr = 26 + jit(i + 80) * 12;
      c.oval('markings', 'Markings / rosette centre', cxR, cyR, rr * 0.55, rr * 0.5, pal.shade, 0.85);
      for (let k = 0; k < 5; k++) {
        const a = jit(i * 7 + k) * Math.PI * 2 + k * 1.26;
        c.oval('markings', 'Markings / rosette', cxR + Math.cos(a) * rr, cyR + Math.sin(a) * rr * 0.88, rr * 0.34, rr * 0.26, pal.detail, 0.95);
      }
    }
  }
  if (spec.marking === 'stripes') {
    const zebra = c.plan.subject === 'zebra';
    for (let i = 0; i < (zebra ? 7 : 5); i++) {
      const t = 0.14 + i * (zebra ? 0.115 : 0.15);
      c.shape('markings', 'Markings / stripe', [
        [bx(t), by(t, -0.48)], [bx(t) + (zebra ? 26 : 18), by(t, -0.48)],
        [bx(t) + (zebra ? 12 : 6), by(t, 0.34)], [bx(t) - 8, by(t, 0.30)],
      ], zebra ? pal.shade : pal.shade, 0.55, zebra ? 1 : 0.75);
    }
    if (zebra) for (const lx of [bx(0.13), bx(0.84)]) for (let i = 0; i < 3; i++)
      c.line('markings', 'Markings / leg stripe', [[lx - 26, GROUND - 90 - i * 80], [lx + 26, GROUND - 90 - i * 80]], pal.shade, 16);
  }
  if (spec.marking === 'saddle')
    c.shape('markings', 'Markings / saddle', [
      [bx(0.08), by(0.08, -0.34)], [bx(0.40), by(0.40, -0.54)], [bx(0.78), by(0.78, -0.46)],
      [bx(0.70), by(0.70, -0.05)], [bx(0.36), by(0.36, -0.02)], [bx(0.12), by(0.12, -0.06)],
    ], pal.shade, 0.9, 0.85);
  if (spec.marking === 'patch')
    c.oval('markings', 'Markings / patch', bx(0.78), by(0.78, -0.20), bodyL * 0.10, bodyD * 0.26, pal.shade, 0.85);
  if (c.plan.subject === 'sheep') {
    // Wool as ONE cloud mass with a scalloped perimeter (round 2
    // drew separate ovals and the fleece read as fragmented balls).
    // Inner arcs suggest lobes without breaking the silhouette.
    const cxW = bx(0.47), cyW = by(0.47, -0.02), rxW = bodyL * 0.57, ryW = bodyD * 0.66;
    const cloud: Pt[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const bump = 1 + 0.052 * Math.sin(a * 7 + 0.6) + 0.034 * Math.sin(a * 13 + 2.1) + 0.02 * Math.sin(a * 23 + 4.0);
      cloud.push([cxW + Math.cos(a) * rxW * bump, cyW + Math.sin(a) * ryW * bump]);
    }
    c.shape('markings', 'Markings / wool', cloud, pal.body, 0.75);
    c.shape('markings', 'Markings / wool shade', [
      [cxW - rxW * 0.72, cyW + ryW * 0.34], [cxW, cyW + ryW * 0.58], [cxW + rxW * 0.72, cyW + ryW * 0.34],
      [cxW + rxW * 0.55, cyW + ryW * 0.92], [cxW - rxW * 0.55, cyW + ryW * 0.92],
    ], pal.shade, 0.9, 0.38);
    // Layered irregular curls (round 5: round-4 arcs still read as
    // stamped ∩ rows). Each curl is a C-spiral wound inward, with
    // its own radius, opening angle, direction and tone; rows are
    // offset and overlap so no two neighbours match.
    const curl = (dx: number, dy: number, r: number, rot: number, dir: number, tone: string, w: number) => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7, a = rot + dir * t * Math.PI * 1.72, rr = r * (1 - t * 0.58);
        pts.push([cxW + dx * rxW + Math.cos(a) * rr * rxW * 0.42, cyW + dy * ryW + Math.sin(a) * rr * ryW * 0.42]);
      }
      c.line('markings', 'Markings / wool curl', pts, tone, w);
    };
    const jit = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
    // Round 6: curls sparser and quieter — round 5 read as scribble
    // filling the whole fleece; wool needs calm space between curls.
    for (let row = 0; row < 3; row++) {
      const n = row === 1 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const k = row * 7 + i;
        const dx = -0.58 + (i + (row % 2 ? 0.45 : 0.12) + (jit(k) - 0.5) * 0.18) * (1.2 / n);
        const dy = -0.44 + row * 0.42 + (jit(k + 31) - 0.5) * 0.16;
        curl(dx, dy, 0.26 + jit(k + 57) * 0.18, jit(k + 83) * Math.PI * 2,
          jit(k + 109) > 0.5 ? 1 : -1, jit(k + 131) > 0.55 ? pal.shade : pal.light, 5 + Math.round(jit(k + 157) * 2));
      }
    }
    // A few filled lobes breaking the top silhouette line.
    for (const [dx, dy, rr] of [[-0.52, -0.78, 0.17], [-0.08, -0.88, 0.21], [0.40, -0.80, 0.15], [0.68, -0.52, 0.13]] as [number, number, number][])
      c.oval('markings', 'Markings / wool lobe', cxW + dx * rxW, cyW + dy * ryW, rxW * rr, ryW * rr, pal.body, 0.95);
    for (const [dx, dy, rr] of [[-0.36, -0.62, 0.13], [0.18, -0.68, 0.17], [0.55, -0.46, 0.11]] as [number, number, number][])
      c.oval('markings', 'Markings / wool light', cxW + dx * rxW, cyW + dy * ryW, rxW * rr, ryW * rr * 0.9, pal.light, 0.5);
  }
  if (spec.marking === 'spines') {
    // Hedgehog armour: one spiky dome over the back, spine strokes
    // inside it; the pale face (head) stays clear in front.
    const dome: Pt[] = [];
    // Quills raised (alert, round 8): the whole dome lifts and
    // swells, spine strokes stand longer and more upright.
    const raised = c.plan.pose === 'alert';
    const cxS = bx(0.40), cyS = by(0.40, 0.06), rxS = bodyL * (raised ? 0.60 : 0.56), ryS = bodyD * (raised ? 0.88 : 0.72);
    for (let i = 0; i <= 34; i++) {
      const a = Math.PI + (i / 34) * Math.PI * 1.06;
      // Irregular spike lengths: no two neighbours alike.
      const spike = i % 2 ? 1.04 + ((i * 37) % 5) * 0.022 : 0.97 + ((i * 23) % 3) * 0.012;
      dome.push([cxS + Math.cos(a) * rxS * spike, cyS + Math.sin(a) * ryS * spike]);
    }
    dome.push([bx(0.86), by(0.86, 0.42)], [bx(0.30), by(0.30, 0.50)], [bx(-0.04), by(-0.04, 0.30)]);
    c.poly('markings', 'Markings / spines', dome, pal.accent);
    // Layered spine strokes with deterministic jitter in place,
    // length, angle and weight — round 3 read as aligned dashes.
    const jit = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
    // Round 19: echidna spine strokes lighter (3x6, rarer tips) so
    // a mixed ten-group echidna pair fits the path budget; the
    // hedgehog/porcupine armour keeps its full density.
    const ech = c.plan.subject === 'echidna';
    for (let row = 0; row < (ech ? 3 : 4); row++) for (let i = 0; i < (ech ? 6 : 8); i++) {
      const k = row * 8 + i;
      const t = 0.02 + i * (ech ? 0.135 : 0.092) + row * 0.038 + (jit(k) - 0.5) * 0.045;
      const v = -0.44 + row * (ech ? 0.36 : 0.27) + (jit(k + 40) - 0.5) * 0.13;
      const porc = c.plan.subject === 'porcupine';
      const len = ((porc ? 0.95 : 0.52) + jit(k + 80) * (porc ? 0.7 : 0.42)) * (raised ? 1.35 : 1), lean = ((porc ? 30 : 14) + jit(k + 120) * 30) * (raised ? 0.55 : 1);
      const x0 = bx(t) + lean * 0.55, y0 = by(t, v + 0.10 * len);
      const x1 = bx(t) - lean * 0.65, y1 = by(t, v - 0.11 * len);
      // Round 5 proportion: a hedgehog spine is dark with a pale
      // TIP, not half cream. Dark base stroke full length; only
      // ~40% of spines carry a short light tip segment.
      c.line('markings', 'Markings / spine stroke', [[x0, y0], [x1, y1]],
        jit(k + 160) > 0.72 ? pal.shade : pal.detail, 6 + Math.round(jit(k + 200) * 5));
      if (jit(k + 240) > (c.plan.subject === 'porcupine' ? 0.22 : ech ? 0.8 : 0.58))
        c.line('markings', 'Markings / spine tip', [
          [x0 + (x1 - x0) * 0.68, y0 + (y1 - y0) * 0.68], [x1, y1],
        ], pal.light, 6 + Math.round(jit(k + 280) * 4));
    }
  }
  if (spec.marking === 'backstripe')
    c.shape('markings', 'Markings / back stripe', [
      [bx(0.04), by(0.04, -0.30)], [bx(0.42), by(0.42, -0.56)], [bx(0.94), by(0.94, -0.42)],
      [bx(0.92), by(0.92, -0.06)], [bx(0.44), by(0.44, -0.18)], [bx(0.06), by(0.06, 0.0)],
    ], pal.accent);
  if (spec.marking === 'scales') {
    // Pangolin (round 11): overlapping keratin scales in staggered
    // rows over the whole back — each scale a rounded shield with a
    // dark lower edge, rows offset so no grid reads.
    for (let row = 0; row < 4; row++) for (let i = 0; i < 7; i++) {
      const t = 0.03 + i * 0.135 + (row % 2) * 0.062, v = -0.46 + row * 0.27;
      if (t > 0.96) continue;
      const sx = bx(t), sy = by(t, v), sw = bodyL * 0.085, sh = bodyD * 0.30;
      c.shape('markings', 'Markings / scale', [
        [sx - sw, sy - sh * 0.4], [sx, sy - sh * 0.72], [sx + sw, sy - sh * 0.4],
        [sx + sw * 0.72, sy + sh * 0.55], [sx, sy + sh * 0.82], [sx - sw * 0.72, sy + sh * 0.55],
      ], (row + i) % 2 ? pal.accent : pal.body);
      c.line('markings', 'Markings / scale edge', [[sx - sw * 0.72, sy + sh * 0.55], [sx, sy + sh * 0.82], [sx + sw * 0.72, sy + sh * 0.55]], pal.detail, 6);
    }
  }
  if (spec.marking === 'shell') {
    // Armadillo: banded dome shell, shoulder + rump shields.
    c.shape('markings', 'Markings / shell', [
      [bx(-0.02), by(-0.02, 0.08)], [bx(0.10), by(0.10, -0.52)], [bx(0.42), by(0.42, -0.68)],
      [bx(0.74), by(0.74, -0.58)], [bx(0.90), by(0.90, -0.10)], [bx(0.86), by(0.86, 0.24)],
      [bx(0.44), by(0.44, 0.34)], [bx(0.06), by(0.06, 0.26)],
    ], pal.accent);
    for (const t of [0.30, 0.43, 0.56, 0.68])
      c.line('markings', 'Markings / shell band', [
        [bx(t), by(t, -0.62)], [bx(t) + 14, by(t, -0.18)], [bx(t), by(t, 0.26)],
      ], pal.detail, 9);
    c.oval('markings', 'Markings / shoulder shield', bx(0.80), by(0.80, -0.16), bodyL * 0.10, bodyD * 0.34, pal.shade, 0.75);
    c.oval('markings', 'Markings / rump shield', bx(0.10), by(0.10, -0.14), bodyL * 0.09, bodyD * 0.32, pal.shade, 0.75);
    for (const [t, v] of [[0.24, -0.38], [0.38, -0.48], [0.52, -0.42], [0.63, -0.30], [0.36, -0.12], [0.55, -0.08]] as [number, number][])
      c.oval('markings', 'Markings / scute', bx(t), by(t, v), 15, 11, pal.light, 0.55);
  }
  if (c.plan.subject === 'anteater') {
    // Bold dark shoulder stripe with a cream edge, sweeping from
    // the back down to the chest — the giant anteater signal.
    // Round 13: a thinner sweeping band, not a thick slab.
    c.shape('markings', 'Markings / shoulder stripe', [
      [bx(0.64), by(0.64, -0.52)], [bx(0.88), by(0.88, -0.42)], [bx(0.95), by(0.95, 0.08)],
      [bx(0.83), by(0.83, 0.48)], [bx(0.71), by(0.71, 0.14)], [bx(0.60), by(0.60, -0.22)],
    ], pal.detail); // stripe stays dark; an accessory colour must not repaint it
    c.line('markings', 'Markings / stripe edge', [
      [bx(0.64), by(0.64, -0.52)], [bx(0.60), by(0.60, -0.22)], [bx(0.71), by(0.71, 0.14)], [bx(0.83), by(0.83, 0.48)],
    ], '#f2e2c8', 11);
    // Shaggy fur strokes along the arched back and bushy tail root.
    for (let i = 0; i < 7; i++) {
      const t = 0.08 + i * 0.11;
      c.line('markings', 'Markings / shag', [[bx(t), by(t, -0.50)], [bx(t) - 26, by(t, -0.30)]], pal.detail, 8);
    }
  }
  if (c.plan.subject === 'alpaca') {
    // Fleece: scalloped lobes over the back and flank.
    for (const [t, v, rr] of [[0.10, -0.34, 52], [0.28, -0.46, 58], [0.48, -0.48, 60], [0.68, -0.44, 56], [0.86, -0.34, 50], [0.20, -0.02, 54], [0.42, -0.04, 58], [0.64, -0.02, 54], [0.32, 0.30, 48], [0.56, 0.30, 48]] as [number, number, number][])
      c.oval('markings', 'Markings / fleece lobe', bx(t), by(t, v), rr, rr * 0.82, pal.body);
    for (const [t, v] of [[0.28, -0.40], [0.52, -0.42], [0.74, -0.36], [0.40, 0.02]] as [number, number][])
      c.line('markings', 'Markings / fleece curl', [[bx(t) - 26, by(t, v)], [bx(t), by(t, v) + 22], [bx(t) + 26, by(t, v)]], pal.accent, 8);
  }
  if (c.plan.subject === 'raccoon')
    c.shape('markings', 'Markings / belly', [
      [bx(0.30), by(0.30, 0.28)], [bx(0.60), by(0.60, 0.24)], [bx(0.84), by(0.84, 0.30)],
      [bx(0.70), by(0.70, 0.50)], [bx(0.44), by(0.44, 0.47)],
    ], pal.light, 0.9, 0.85);
  if (c.plan.subject === 'rhinoceros') {
    // Skin folds: two deep curves at shoulder and hip.
    for (const t of [0.24, 0.74])
      c.line('markings', 'Markings / skin fold', [
        [bx(t), by(t, -0.46)], [bx(t) + 26, by(t, -0.05)], [bx(t), by(t, 0.38)],
      ], pal.shade, 11);
    c.shape('markings', 'Markings / back shade', [
      [bx(0.06), by(0.06, -0.34)], [bx(0.44), by(0.44, -0.54)], [bx(0.86), by(0.86, -0.44)],
      [bx(0.78), by(0.78, -0.16)], [bx(0.40), by(0.40, -0.20)], [bx(0.10), by(0.10, -0.10)],
    ], pal.shade, 0.9, 0.5);
  }
  if (c.plan.subject === 'warthog') {
    // Bristly mane (round 8: one solid slab read as a fin). Separate
    // tapered bristle spikes leaning back, gaps of body between
    // them, tallest over the neck, two dark tones alternating.
    const jit = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < 16; i++) {
      const t = 0.30 + (i / 15) * 0.66;
      const baseX = bx(t), baseY = by(t, -0.50);
      const h = (i < 5 ? 78 - i * 5 : 56 - (i - 5) * 2.4) * (0.82 + jit(i) * 0.4);
      const lean = 20 + jit(i + 40) * 22, w = 13 + jit(i + 80) * 8;
      c.poly('markings', 'Markings / mane bristle', [
        [baseX - w, baseY + 16], [baseX - lean, baseY - h], [baseX + w, baseY + 12],
      ], i % 3 === 1 ? pal.shade : pal.accent);
    }
  }
  if (c.plan.subject === 'buffalo')
    // Shoulder hump: the front half rides higher than the hip.
    c.shape('markings', 'Markings / hump', [
      [bx(0.52), by(0.52, -0.44)], [bx(0.78), by(0.78, -0.78)], [bx(1.0), by(1.0, -0.30)],
      [bx(0.94), by(0.94, 0.18)], [bx(0.62), by(0.62, 0.02)],
    ], pal.shade, 0.9, 0.8);
  if (c.plan.subject === 'okapi') {
    // White rump + shoulder stripes over the velvet chestnut.
    for (let i = 0; i < 5; i++) {
      const t = 0.04 + i * 0.075;
      c.line('markings', 'Markings / rump stripe', [[bx(t), by(t, -0.42)], [bx(t + 0.05), by(t, 0.22)]], '#f2e8d4', 16);
    }
    for (let i = 0; i < 3; i++) {
      const t = 0.78 + i * 0.07;
      c.line('markings', 'Markings / shoulder stripe', [[bx(t), by(t, -0.40)], [bx(t + 0.04), by(t, 0.18)]], '#f2e8d4', 13);
    }
    c.shape('markings', 'Markings / back shade', [
      [bx(0.10), by(0.10, -0.36)], [bx(0.50), by(0.50, -0.54)], [bx(0.88), by(0.88, -0.44)],
      [bx(0.80), by(0.80, -0.14)], [bx(0.40), by(0.40, -0.16)], [bx(0.14), by(0.14, -0.10)],
    ], pal.shade, 0.9, 0.45);
  }
  if (c.plan.subject === 'panda')
    c.shape('markings', 'Markings / shoulder band', [
      [bx(0.72), by(0.72, -0.50)], [bx(0.94), by(0.94, -0.36)], [bx(0.96), by(0.96, 0.34)], [bx(0.76), by(0.76, 0.44)],
    ], pal.shade);
}

function drawHead(c: BrainCanvas, spec: QuadrupedSpec, cx: number, cy: number, r: number) {
  const pal = c.pal, plan = c.plan;
  if (plan.subject === 'porcupine') {
    // Not a bear (round 8): small blunt wedge face low in front of
    // the quills, pale pointed snout, ear buried, crest of long
    // banded quills sweeping back over the crown.
    const raised = plan.pose === 'alert';
    for (let i = 0; i < 7; i++) {
      const a = -0.5 - i * 0.22, len = r * (raised ? 1.9 : 1.45) * (1 - i * 0.05);
      const x0 = cx - r * 0.18 + i * r * 0.05, y0 = cy - r * 0.62 + i * r * 0.10;
      const x1 = x0 + Math.sin(a) * len, y1 = y0 - Math.cos(a) * len * 0.72;
      c.line('head', 'Head / crest quill', [[x0, y0], [x1, y1]], pal.detail, 11);
      c.line('head', 'Head / crest quill tip', [[x0 + (x1 - x0) * 0.66, y0 + (y1 - y0) * 0.66], [x1, y1]], pal.light, 9);
    }
    c.shape('head', 'Head', [
      [cx - r * 0.78, cy - r * 0.52], [cx + r * 0.30, cy - r * 0.72], [cx + r * 0.92, cy - r * 0.18],
      [cx + r * 1.28, cy + r * 0.30], [cx + r * 0.78, cy + r * 0.72], [cx - r * 0.30, cy + r * 0.82],
      [cx - r * 0.84, cy + r * 0.30],
    ], pal.body);
    c.shape('head', 'Head / muzzle', [
      [cx + r * 0.42, cy - r * 0.30], [cx + r * 1.22, cy + r * 0.16], [cx + r * 1.30, cy + r * 0.44],
      [cx + r * 0.70, cy + r * 0.74], [cx + r * 0.36, cy + r * 0.40],
    ], pal.light);
    c.oval('head', 'Head / nose', cx + r * 1.24, cy + r * 0.30, r * 0.17, r * 0.14, pal.ink);
    c.line('head', 'Head / mouth', [[cx + r * 0.86, cy + r * 0.58], [cx + r * 1.14, cy + r * 0.52]], pal.ink, 6);
    for (let i = -1; i <= 1; i++)
      c.line('head', 'Head / whisker', [[cx + r * 1.02, cy + r * (0.38 + i * 0.10)], [cx + r * 1.72, cy + r * (0.30 + i * 0.22)]], pal.ink, 4);
    c.eye(cx + r * 0.42, cy - r * 0.22, r * 0.12, plan.mood === 'sleepy' || plan.pose === 'sleeping');
    c.oval('head', 'Head / cheek', cx + r * 0.30, cy + r * 0.34, r * 0.20, r * 0.13, '#f0a8a0', 0.5);
    return;
  }
  const sad = plan.mood === 'sad', closed = plan.mood === 'sleepy' || plan.pose === 'sleeping';
  // Mane behind the head (lion) / flowing mane (unicorn, zebra).
  if (spec.marking === 'mane') {
    const pts: Pt[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, rr = r * (i % 2 ? 1.52 : 1.78);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    c.poly('markings', 'Markings / mane', pts, pal.accent);
  }
  if (plan.subject === 'unicorn' || plan.subject === 'zebra')
    c.shape('markings', 'Markings / mane', [
      [cx - r * 0.35, cy - r * 1.05], [cx - r * 1.45, cy - r * 0.35], [cx - r * 1.30, cy + r * 1.85],
      [cx - r * 0.62, cy + r * 1.45], [cx - r * 0.80, cy + r * 0.35], [cx - r * 0.95, cy - r * 0.55],
    ], plan.subject === 'unicorn' ? pal.accent : pal.shade);
  // Ear behind skull for pointed/round; floppy ear in front later.
  const earX = cx - r * 0.42, earY = cy - r * 0.72;
  if (spec.ear === 'pointed' || spec.ear === 'tufted') {
    c.poly('head', 'Head / ear', [[earX - r * 0.34, earY + r * 0.3], [earX + r * 0.06, earY - r * 0.78], [earX + r * 0.44, earY + r * 0.26]], pal.body);
    c.poly('head', 'Head / inner ear', [[earX - r * 0.12, earY + r * 0.16], [earX + r * 0.08, earY - r * 0.42], [earX + r * 0.26, earY + r * 0.14]], pal.accent);
    if (spec.ear === 'tufted') c.line('head', 'Head / ear tuft', [[earX + r * 0.06, earY - r * 0.78], [earX + r * 0.16, earY - r * 1.12]], pal.detail, 7);
  } else if (spec.ear === 'round' || spec.ear === 'tiny') {
    const koala = plan.subject === 'koala';
    const er = spec.ear === 'tiny' ? r * 0.22 : koala ? r * 0.62 : r * 0.42;
    c.oval('head', 'Head / ear', earX, earY, er, er, plan.subject === 'panda' ? pal.shade : pal.body);
    c.oval('head', 'Head / inner ear', earX, earY, er * (koala ? 0.68 : 0.52), er * (koala ? 0.68 : 0.52), koala ? pal.light : pal.accent);
    if (koala) {
      c.oval('head', 'Head / far ear', cx + r * 0.58, cy - r * 0.80, er * 0.88, er * 0.88, pal.shade);
      c.oval('head', 'Head / far ear fluff', cx + r * 0.58, cy - r * 0.80, er * 0.52, er * 0.52, pal.light, 0.9);
    }
    if (koala) for (const [dx, dy] of [[-0.3, -0.3], [0.28, -0.34], [-0.36, 0.22], [0.3, 0.26]] as [number, number][])
      c.oval('head', 'Head / ear fluff', earX + dx * er, earY + dy * er, er * 0.34, er * 0.34, pal.light, 0.9);
  } else if (spec.ear === 'long') {
    const droop = sad ? 0.5 : 0;
    // Far ear first, offset and shaded, so rabbit/donkey read as
    // two ears instead of one merged blade (round-1 flaw).
    c.limb('head', 'Head / far ear', [[earX + r * 0.52, earY + r * 0.24], [earX + r * (0.30 - droop), earY - r * 1.42], [earX + r * 0.66, earY - r * 1.94]], [r * 0.46, r * 0.38, r * 0.26], pal.shade);
    c.limb('head', 'Head / ear', [[earX, earY + r * 0.2], [earX - r * (0.3 + droop), earY - r * 1.5], [earX + r * 0.12, earY - r * 2.05]], [r * 0.52, r * 0.44, r * 0.3], pal.body);
    c.limb('head', 'Head / inner ear', [[earX, earY], [earX - r * (0.18 + droop), earY - r * 1.4]], [r * 0.24, r * 0.16], pal.accent);
  }
  if (spec.horn) {
    if (plan.subject === 'unicorn') {
      c.poly('head', 'Head / horn', [[cx + r * 0.18, cy - r * 0.82], [cx + r * 0.62, cy - r * 1.95], [cx + r * 0.58, cy - r * 0.72]], pal.accent);
      c.line('head', 'Head / horn spiral', [[cx + r * 0.34, cy - r * 1.1], [cx + r * 0.6, cy - r * 1.22]], pal.shade, 6);
      c.line('head', 'Head / horn spiral', [[cx + r * 0.44, cy - r * 1.45], [cx + r * 0.62, cy - r * 1.56]], pal.shade, 6);
    }
    if (plan.subject === 'rhinoceros') {
      // One big curved nose horn + a smaller second horn behind it.
      c.shape('head', 'Head / horn', [
        [cx + r * 1.28, cy - r * 0.30], [cx + r * 1.72, cy - r * 1.62], [cx + r * 1.86, cy - r * 1.70],
        [cx + r * 1.78, cy - r * 0.34], [cx + r * 1.52, cy - r * 0.10],
      ], pal.accent);
      c.shape('head', 'Head / second horn', [
        [cx + r * 0.72, cy - r * 0.72], [cx + r * 1.02, cy - r * 1.42], [cx + r * 1.22, cy - r * 0.66],
      ], pal.accent);
    }
    // Buffalo horn is drawn once, large, over the skull below.
  }
  // Skull + muzzle. Sheep face is dark against the pale wool.
  c.oval('head', 'Head', cx, cy, r, r * 0.92, plan.subject === 'sheep' ? pal.accent : pal.body);
  const snoutL = spec.snout * 1000;
  const muzzleCx = cx + r * 0.72 + snoutL * 0.32, muzzleCy = cy + r * 0.30;
  c.shape('head', 'Head / muzzle', [
    [cx + r * 0.28, cy - r * 0.28], [muzzleCx + snoutL * 0.34, muzzleCy - r * 0.34],
    [muzzleCx + snoutL * 0.42, muzzleCy + r * 0.10], [muzzleCx + snoutL * 0.2, muzzleCy + r * 0.46],
    [cx + r * 0.34, cy + r * 0.72],
  ], plan.subject === 'panda' ? pal.body : plan.subject === 'sheep' ? pal.accent : pal.light);
  if (plan.subject === 'pig') {
    c.oval('head', 'Head / snout disc', muzzleCx + snoutL * 0.3, muzzleCy, r * 0.34, r * 0.42, pal.accent);
    c.oval('head', 'Head / nostril', muzzleCx + snoutL * 0.3 - r * 0.13, muzzleCy, r * 0.07, r * 0.13, pal.detail);
    c.oval('head', 'Head / nostril', muzzleCx + snoutL * 0.3 + r * 0.13, muzzleCy, r * 0.07, r * 0.13, pal.detail);
  } else if (plan.subject === 'koala') {
    // The koala signal: one big dark oval nose down the face centre.
    c.oval('head', 'Head / nose', cx + r * 0.52, cy + r * 0.10, r * 0.34, r * 0.52, pal.ink);
    c.oval('head', 'Head / nose shine', cx + r * 0.42, cy - r * 0.14, r * 0.12, r * 0.18, '#ffffff', 0.5);
  } else {
    c.oval('head', 'Head / nose', muzzleCx + snoutL * 0.36, muzzleCy - r * 0.10, r * 0.17, r * 0.14, pal.ink);
  }
  // Mouth: happy opens with tongue on dog-like muzzles; sad turns down.
  if (plan.mood === 'happy') {
    c.line('head', 'Head / smile', [[muzzleCx - r * 0.1, muzzleCy + r * 0.34], [muzzleCx + snoutL * 0.22, muzzleCy + r * 0.44]], pal.ink, 6);
    if (['dog', 'wolf', 'fox', 'lion', 'bear'].includes(plan.subject))
      c.shape('head', 'Head / tongue', [
        [muzzleCx + r * 0.05, muzzleCy + r * 0.40], [muzzleCx + r * 0.42, muzzleCy + r * 0.42],
        [muzzleCx + r * 0.40, muzzleCy + r * 0.86], [muzzleCx + r * 0.10, muzzleCy + r * 0.82],
      ], '#e87a9e');
  } else if (sad) {
    c.line('head', 'Head / mouth', [[muzzleCx, muzzleCy + r * 0.46], [muzzleCx + snoutL * 0.24, muzzleCy + r * 0.34]], pal.ink, 6);
  }
  if (plan.subject === 'beaver') {
    // Orange buck teeth under the muzzle — the beaver signal.
    c.poly('head', 'Head / teeth', [[muzzleCx + r * 0.14, muzzleCy + r * 0.34], [muzzleCx + r * 0.46, muzzleCy + r * 0.34], [muzzleCx + r * 0.44, muzzleCy + r * 0.72], [muzzleCx + r * 0.16, muzzleCy + r * 0.72]], '#e8a83c');
    c.line('head', 'Head / teeth split', [[muzzleCx + r * 0.30, muzzleCy + r * 0.36], [muzzleCx + r * 0.30, muzzleCy + r * 0.70]], pal.detail, 5);
  }
  if (plan.subject === 'skunk')
    c.shape('head', 'Head / forehead stripe', [
      [cx - r * 0.42, cy - r * 0.86], [cx + r * 0.30, cy - r * 0.80], [muzzleCx + snoutL * 0.2, muzzleCy - r * 0.30],
      [cx + r * 0.16, cy - r * 0.34], [cx - r * 0.30, cy - r * 0.40],
    ], pal.accent);
  if (plan.subject === 'armadillo')
    c.oval('head', 'Head / head plate', cx - r * 0.08, cy - r * 0.52, r * 0.52, r * 0.30, pal.accent, 0.9);
  if (plan.subject === 'cheetah') {
    // Tear line: eye down to the mouth corner — the cheetah signal.
    c.line('head', 'Head / tear line', [[cx + r * 0.30, cy - r * 0.02], [cx + r * 0.44, cy + r * 0.34], [muzzleCx + snoutL * 0.10, muzzleCy + r * 0.40]], pal.detail, 8);
    // Small spots over the crown and cheek (round 8: face was bare).
    for (const [dx, dy, rr] of [[-0.42, -0.58, 0.10], [0.02, -0.74, 0.09], [0.44, -0.52, 0.08], [-0.62, -0.10, 0.09], [-0.30, 0.18, 0.07]] as [number, number, number][])
      c.oval('head', 'Head / spot', cx + dx * r, cy + dy * r, rr * r, rr * r * 0.82, pal.detail, 0.9);
  }
  if (plan.subject === 'leopard')
    for (const [dx, dy] of [[-0.4, -0.55], [0.05, -0.72], [-0.62, -0.05], [0.42, -0.52]] as [number, number][])
      c.oval('head', 'Head / spot', cx + dx * r, cy + dy * r, r * 0.11, r * 0.09, pal.detail, 0.9);
  if (plan.subject === 'red panda') {
    // White face mask with rust tear marks, white ear rims.
    c.oval('head', 'Head / face mask', cx + r * 0.26, cy + r * 0.10, r * 0.62, r * 0.66, pal.accent, 0.96);
    c.line('head', 'Head / tear mark', [[cx + r * 0.36, cy + r * 0.02], [cx + r * 0.42, cy + r * 0.38]], pal.body, 9);
    c.oval('head', 'Head / nose', muzzleCx + snoutL * 0.30, muzzleCy - r * 0.06, r * 0.16, r * 0.13, pal.ink);
  }
  if (plan.subject === 'rabbit')
    c.poly('head', 'Head / teeth', [[muzzleCx + r * 0.18, muzzleCy + r * 0.36], [muzzleCx + r * 0.44, muzzleCy + r * 0.36], [muzzleCx + r * 0.44, muzzleCy + r * 0.62], [muzzleCx + r * 0.18, muzzleCy + r * 0.62]], '#ffffff');
  // Eye (+ panda patch, cat/mouse whiskers, sad brow).
  const eyeX = cx + r * 0.34, eyeY = cy - r * 0.18;
  if (plan.subject === 'raccoon') {
    // Bandit mask: one dark band from behind the eye to the muzzle.
    c.shape('head', 'Head / mask', [
      [cx - r * 0.55, cy - r * 0.52], [cx + r * 0.62, cy - r * 0.34], [muzzleCx + snoutL * 0.30, muzzleCy + r * 0.10],
      [cx + r * 0.30, cy + r * 0.34], [cx - r * 0.42, cy + r * 0.20],
    ], pal.detail);
    c.oval('head', 'Head / eye patch', eyeX, eyeY, r * 0.24, r * 0.24, '#ffffff');
  } else if (spec.marking === 'mask')
    c.oval('head', 'Head / eye patch', eyeX, eyeY, r * 0.26, r * 0.36, pal.shade);
  if (plan.subject === 'sheep')
    c.oval('head', 'Head / eye patch', eyeX, eyeY, r * 0.23, r * 0.23, '#ffffff');
  c.eye(eyeX, eyeY, r * 0.13, closed);
  if (sad) c.line('head', 'Head / brow', [[eyeX - r * 0.22, eyeY - r * 0.34], [eyeX + r * 0.2, eyeY - r * 0.22]], pal.ink, 6);
  if (['cat', 'mouse', 'rabbit', 'lion', 'otter'].includes(plan.subject))
    for (let i = -1; i <= 1; i++)
      c.line('head', 'Head / whisker', [[muzzleCx + snoutL * 0.2, muzzleCy + i * r * 0.12],
        [muzzleCx + snoutL * 0.2 + r * 0.85, muzzleCy + i * r * 0.30]], pal.ink, 4);
  // Floppy ear in front of the skull — the dog/sheep signal.
  if (spec.ear === 'floppy') {
    const droop = sad ? r * 0.34 : 0;
    c.shape('head', 'Head / ear', [
      [cx - r * 0.52, cy - r * 0.66], [cx + r * 0.10, cy - r * 0.78],
      [cx + r * 0.06, cy + r * (0.55) + droop], [cx - r * 0.42, cy + r * 0.72 + droop],
      [cx - r * 0.68, cy - r * 0.05],
    ], pal.shade);
  }
  if (plan.subject === 'warthog') {
    // Curved cream tusk sweeping up beside the snout + wart bump.
    c.shape('head', 'Head / tusk shade', [
      [muzzleCx + snoutL * 0.02, muzzleCy + r * 0.40], [muzzleCx + snoutL * 0.30, muzzleCy - r * 0.72],
      [muzzleCx + snoutL * 0.56, muzzleCy - r * 0.82], [muzzleCx + snoutL * 0.44, muzzleCy + r * 0.36],
    ], pal.shade);
    c.shape('head', 'Head / tusk', [
      [muzzleCx + snoutL * 0.08, muzzleCy + r * 0.36], [muzzleCx + snoutL * 0.34, muzzleCy - r * 0.66],
      [muzzleCx + snoutL * 0.54, muzzleCy - r * 0.76], [muzzleCx + snoutL * 0.42, muzzleCy + r * 0.32],
    ], '#f2e8d4');
    c.oval('head', 'Head / wart', cx + r * 0.52, cy + r * 0.30, r * 0.20, r * 0.26, pal.shade);
    c.oval('head', 'Head / snout disc', muzzleCx + snoutL * 0.34, muzzleCy, r * 0.30, r * 0.40, pal.accent);
    c.oval('head', 'Head / nostril', muzzleCx + snoutL * 0.34, muzzleCy - r * 0.08, r * 0.10, r * 0.16, pal.detail);
  }
  if (plan.subject === 'hippo') {
    // Square muzzle with nostril bumps — a hippo, not a bear.
    c.shape('head', 'Head / square muzzle', [
      [cx + r * 0.42, cy - r * 0.30], [muzzleCx + snoutL * 0.52, cy - r * 0.22],
      [muzzleCx + snoutL * 0.56, cy + r * 0.62], [cx + r * 0.50, cy + r * 0.78],
    ], pal.accent, 0.9, 0.95);
    c.oval('head', 'Head / nostril', muzzleCx + snoutL * 0.40, cy - r * 0.02, r * 0.11, r * 0.09, pal.ink);
    if (plan.pose === 'yawning') {
      // The yawn IS the picture (round 8: no floating arc — the
      // lower jaw itself drops). Huge dark gape, tongue resting on
      // the dropped jaw, blunt tusks up, small teeth down.
      c.shape('head', 'Head / lower jaw', [
        [cx + r * 0.46, cy + r * 0.86], [muzzleCx + snoutL * 0.58, cy + r * 1.02],
        [muzzleCx + snoutL * 0.50, cy + r * 1.52], [cx + r * 0.62, cy + r * 1.44],
      ], pal.accent);
      c.oval('head', 'Head / open mouth', muzzleCx + snoutL * 0.20, cy + r * 0.84, r * 0.66, r * 0.78, '#7e3542');
      // Round 9: the tongue reads first — big, forward on the
      // dropped jaw, with a centre groove and a wet highlight.
      c.shape('head', 'Head / tongue', [
        [muzzleCx - r * 0.30, cy + r * 1.06], [muzzleCx + snoutL * 0.20, cy + r * 0.88],
        [muzzleCx + snoutL * 0.52, cy + r * 1.08], [muzzleCx + snoutL * 0.40, cy + r * 1.44],
        [muzzleCx - r * 0.10, cy + r * 1.46],
      ], '#ef8fb0');
      c.line('head', 'Head / tongue groove', [[muzzleCx + snoutL * 0.20, cy + r * 1.02], [muzzleCx + snoutL * 0.18, cy + r * 1.36]], '#d96a8a', 7);
      c.oval('head', 'Head / tongue shine', muzzleCx + snoutL * 0.02, cy + r * 1.14, r * 0.16, r * 0.09, '#ffffff', 0.65);
      c.poly('head', 'Head / tooth', [[muzzleCx - r * 0.04, cy + r * 1.18], [muzzleCx + r * 0.15, cy + r * 1.18], [muzzleCx + r * 0.05, cy + r * 0.74]], '#ffffff');
      c.poly('head', 'Head / tooth', [[muzzleCx + snoutL * 0.42, cy + r * 1.18], [muzzleCx + snoutL * 0.42 + r * 0.19, cy + r * 1.18], [muzzleCx + snoutL * 0.42 + r * 0.09, cy + r * 0.74]], '#ffffff');
      c.poly('head', 'Head / upper tooth', [[muzzleCx + r * 0.10, cy + r * 0.30], [muzzleCx + r * 0.28, cy + r * 0.30], [muzzleCx + r * 0.19, cy + r * 0.58]], '#ffffff');
      c.poly('head', 'Head / upper tooth', [[muzzleCx + snoutL * 0.36, cy + r * 0.30], [muzzleCx + snoutL * 0.36 + r * 0.18, cy + r * 0.30], [muzzleCx + snoutL * 0.36 + r * 0.09, cy + r * 0.58]], '#ffffff');
    }
  }
  if (plan.subject === 'reindeer') {
    // Round 11: branching antler (not the moose palm) — main beam
    // sweeping up-back, three tines, far antler shaded; red nose.
    const antler = (ox: number, oy: number, fill: string, name: string) => {
      c.limb('head', name, [[cx - r * 0.18 + ox, cy - r * 0.78 + oy],  [cx - r * 0.98 + ox, cy - r * 1.98 + oy], [cx - r * 1.48 + ox, cy - r * 3.02 + oy]], [r * 0.34, r * 0.25, r * 0.13], fill);
      c.limb('head', 'Head / antler tine', [[cx - r * 0.30 + ox, cy - r * 1.02 + oy], [cx + r * 0.34 + ox, cy - r * 1.62 + oy]], [r * 0.20, r * 0.10], fill);
      c.limb('head', 'Head / antler tine', [[cx - r * 0.98 + ox, cy - r * 1.98 + oy], [cx - r * 0.34 + ox, cy - r * 2.64 + oy]], [r * 0.20, r * 0.10], fill);
      c.limb('head', 'Head / antler tine', [[cx - r * 1.28 + ox, cy - r * 2.52 + oy], [cx - r * 2.00 + ox, cy - r * 3.12 + oy]], [r * 0.18, r * 0.09], fill);
    };
    antler(r * 0.42, -r * 0.16, '#b89a72', 'Head / far antler');
    antler(0, 0, '#d8c4a0', 'Head / branching antler'); // bone stays bone under accessories
    c.oval('head', 'Head / red nose', muzzleCx + snoutL * 0.38, muzzleCy - r * 0.08, r * 0.21, r * 0.18, '#c84b54');
    c.oval('head', 'Head / nose shine', muzzleCx + snoutL * 0.32, muzzleCy - r * 0.16, r * 0.07, r * 0.06, '#ffffff', 0.8);
    // Cream neck ruff under the jaw.
    c.shape('head', 'Head / neck ruff', [
      [cx - r * 0.72, cy + r * 0.30], [cx + r * 0.30, cy + r * 0.66],
      [cx + r * 0.06, cy + r * 1.72], [cx - r * 0.62, cy + r * 1.58],
    ], '#f2e2c8', 0.9, 0.95); // ruff stays cream; accessory colour must not repaint it
  }
  if (plan.subject === 'pangolin') {
    // Long sticky tongue reaching for ants (longer when probing).
    const reach = plan.pose === 'probing' || plan.pose === 'tongue-out' ? 1.9 : 1.15;
    c.limb('head', 'Head / tongue', [
      [muzzleCx + snoutL * 0.34, muzzleCy + r * 0.22],
      [muzzleCx + snoutL * 0.34 + r * reach * 0.6, muzzleCy + r * 0.52],
      [muzzleCx + snoutL * 0.34 + r * reach, muzzleCy + r * 0.96],
    ], [r * 0.17, r * 0.13, r * 0.09], '#d97f96');
    for (const [dx, dy] of [[1.55, 1.18], [1.85, 1.30], [2.12, 1.16]] as [number, number][])
      c.oval('head', 'Head / ant', muzzleCx + dx * r, muzzleCy + dy * r, r * 0.09, r * 0.07, pal.detail);
  }
  if (plan.subject === 'anteater') {
    // One very long narrow tube snout reaching down-forward, tiny
    // mouth at the tip, sticky tongue flicking to the ants.
    c.limb('head', 'Head / tube snout', [
      [cx + r * 0.55, cy + r * 0.18], [cx + r * 1.85, cy + r * 0.72], [cx + r * 3.05, cy + r * 1.62],
    ], [r * 0.62, r * 0.42, r * 0.26], pal.body);
    c.limb('head', 'Head / snout shade', [
      [cx + r * 0.62, cy + r * 0.42], [cx + r * 1.88, cy + r * 0.94], [cx + r * 3.02, cy + r * 1.74],
    ], [r * 0.34, r * 0.24, r * 0.15], pal.shade);
    c.oval('head', 'Head / nose', cx + r * 3.08, cy + r * 1.66, r * 0.17, r * 0.14, pal.ink);
    const reach = plan.pose === 'tongue-out' || plan.pose === 'probing' ? 1.5 : 0.9;
    c.limb('head', 'Head / tongue', [
      [cx + r * 3.08, cy + r * 1.78], [cx + r * (3.08 + reach * 0.5), cy + r * 2.16], [cx + r * (3.08 + reach), cy + r * 2.42],
    ], [r * 0.14, r * 0.11, r * 0.08], '#d97f96');
    for (const [dx, dy] of [[3.55, 2.62], [3.92, 2.76], [4.28, 2.60]] as [number, number][])
      c.oval('head', 'Head / ant', cx + dx * r, cy + dy * r, r * 0.09, r * 0.07, pal.detail);
  }
  if (plan.subject === 'capybara') {
    // Blunt square muzzle, nostrils on top, calm half-lidded eye.
    c.shape('head', 'Head / square muzzle', [
      [cx + r * 0.36, cy - r * 0.42], [muzzleCx + snoutL * 0.48, cy - r * 0.36],
      [muzzleCx + snoutL * 0.52, cy + r * 0.52], [cx + r * 0.44, cy + r * 0.72],
    ], pal.shade, 0.9, 0.95);
    c.oval('head', 'Head / nostril', muzzleCx + snoutL * 0.34, cy - r * 0.22, r * 0.12, r * 0.09, pal.ink);
    c.line('head', 'Head / mouth', [[muzzleCx + snoutL * 0.10, cy + r * 0.44], [muzzleCx + snoutL * 0.42, cy + r * 0.40]], pal.ink, 6);
    c.line('head', 'Head / calm lid', [[eyeX - r * 0.20, eyeY - r * 0.20], [eyeX + r * 0.20, eyeY - r * 0.16]], pal.detail, 7);
    for (let i = -1; i <= 1; i++)
      c.line('head', 'Head / whisker', [[muzzleCx + snoutL * 0.30, cy + r * (0.16 + i * 0.14)], [muzzleCx + snoutL * 0.30 + r * 0.72, cy + r * (0.10 + i * 0.26)]], pal.ink, 4);
  }
  if (plan.subject === 'wombat') {
    // Round 17: head FLATTER and wider still, ears tiny (spec) —
    // a low broad forehead slab, never a round bear head.
    c.shape('head', 'Head / broad cheek', [
      [cx - r * 0.86, cy - r * 0.40], [cx + r * 0.58, cy - r * 0.46],
      [cx + r * 1.10, cy - r * 0.02], [cx + r * 1.00, cy + r * 0.60],
      [cx + r * 0.08, cy + r * 0.92], [cx - r * 0.90, cy + r * 0.46],
    ], pal.body);
    c.line('head', 'Head / flat forehead', [[cx - r * 0.80, cy - r * 0.42], [cx + r * 0.52, cy - r * 0.48]], pal.shade, 8);
    c.shape('head', 'Head / blunt muzzle', [
      [cx + r * 0.40, cy - r * 0.34], [muzzleCx + snoutL * 0.62, cy - r * 0.30],
      [muzzleCx + snoutL * 0.66, cy + r * 0.52], [cx + r * 0.46, cy + r * 0.74],
    ], pal.accent, 0.9, 0.95);
    c.eye(eyeX, eyeY, r * 0.12, closed);
    // Bare nose pad + whiskers on the broad blunt muzzle.
    c.oval('head', 'Head / nose pad', muzzleCx + snoutL * 0.34, muzzleCy - r * 0.10, r * 0.32, r * 0.23, '#5a4636');
    c.oval('head', 'Head / nostril', muzzleCx + snoutL * 0.40, muzzleCy - r * 0.12, r * 0.08, r * 0.06, pal.ink);
    for (let i = -1; i <= 1; i++)
      c.line('head', 'Head / whisker', [[muzzleCx + snoutL * 0.30, cy + r * (0.18 + i * 0.15)], [muzzleCx + snoutL * 0.30 + r * 0.78, cy + r * (0.10 + i * 0.28)]], pal.ink, 4);
  }
  if (plan.subject === 'aardvark') {
    // Two very long donkey ears + one long tubular snout with
    // nostrils at the tip — never an anteater (round 16).
    for (const [ox, fill] of [[r * 0.34, pal.shade], [0, pal.body]] as [number, string][]) {
      // Round 17: ears longer still — true donkey ears, tips
      // well above the back line, narrower than round 16.
      c.limb('head', 'Head / long ear', [[cx - r * 0.30 + ox, cy - r * 0.72], [cx - r * 0.86 + ox, cy - r * 2.20], [cx - r * 0.52 + ox, cy - r * 2.96]], [r * 0.36, r * 0.28, r * 0.16], fill);
      c.limb('head', 'Head / inner ear', [[cx - r * 0.36 + ox, cy - r * 0.98], [cx - r * 0.66 + ox, cy - r * 2.44]], [r * 0.16, r * 0.10], pal.accent);
    }
    c.limb('head', 'Head / tube snout', [
      [cx + r * 0.52, cy + r * 0.10], [cx + r * 1.72, cy + r * 0.52], [cx + r * 2.72, cy + r * 1.18],
    ], [r * 0.66, r * 0.48, r * 0.34], pal.body);
    c.limb('head', 'Head / snout shade', [
      [cx + r * 0.58, cy + r * 0.36], [cx + r * 1.74, cy + r * 0.76], [cx + r * 2.68, cy + r * 1.30],
    ], [r * 0.34, r * 0.26, r * 0.18], pal.shade);
    c.oval('head', 'Head / nostril', cx + r * 2.66, cy + r * 1.10, r * 0.11, r * 0.15, pal.ink);
    c.oval('head', 'Head / nostril', cx + r * 2.84, cy + r * 1.22, r * 0.11, r * 0.15, pal.ink);
    if (plan.pose === 'tongue-out' || plan.pose === 'digging')
      c.limb('head', 'Head / tongue', [[cx + r * 2.76, cy + r * 1.34], [cx + r * 3.30, cy + r * 1.72]], [r * 0.13, r * 0.09], '#d97f96');
  }
  if (plan.subject === 'numbat') {
    // Dark eye stripe to the short snout + termite tongue.
    // Round 18 tongue-flick: the tongue darts twice as far with
    // motion arcs and termites stuck to its tip.
    const flick = plan.pose === 'tongue-out';
    // Round 19: narrow tapered face wedge over the round skull and
    // a softer, thinner eye stripe — never a bear face.
    c.shape('head', 'Head / narrow face', [
      [cx - r * 0.34, cy - r * 0.72], [cx + r * 0.52, cy - r * 0.52],
      [muzzleCx + snoutL * 0.40, muzzleCy - r * 0.10], [muzzleCx + snoutL * 0.34, muzzleCy + r * 0.34],
      [cx + r * 0.30, cy + r * 0.66], [cx - r * 0.44, cy + r * 0.42],
    ], pal.body);
    c.line('head', 'Head / eye stripe', [[cx - r * 0.08, cy - r * 0.30], [eyeX, eyeY], [muzzleCx + snoutL * 0.22, muzzleCy - r * 0.04]], pal.shade, 6);
    c.eye(eyeX, eyeY, r * 0.12, closed);
    const reach = flick ? 2.6 : 1.55, drop = flick ? 1.5 : 0.98;
    c.limb('head', 'Head / tongue', [
      [muzzleCx + snoutL * 0.34, muzzleCy + r * 0.20],
      [muzzleCx + snoutL * 0.34 + r * reach * 0.55, muzzleCy + r * drop * 0.55],
      [muzzleCx + snoutL * 0.34 + r * reach, muzzleCy + r * drop],
    ], [r * 0.13, r * 0.10, r * 0.07], '#d97f96');
    if (flick) {
      for (let i = 0; i < 3; i++)
        c.line('head', 'Head / tongue flick arc', [
          [muzzleCx + snoutL * 0.34 + r * (1.1 + i * 0.5), muzzleCy + r * (0.34 + i * 0.3)],
          [muzzleCx + snoutL * 0.34 + r * (1.5 + i * 0.5), muzzleCy + r * (0.62 + i * 0.3)],
        ], '#7fc4d8', 7);
      for (const [dx, dy] of [[0, 0], [r * 0.22, r * 0.14], [-r * 0.18, r * 0.2]] as [number, number][])
        c.oval('head', 'Head / termite on tongue', muzzleCx + snoutL * 0.34 + r * reach + dx, muzzleCy + r * drop + dy, r * 0.1, r * 0.08, '#6e5138');
    }
  }
  if (plan.subject === 'echidna') {
    // Round 18: one long narrow tube snout, nostrils at the tip,
    // sticky tongue when flicking/digging — never a hedgehog face.
    c.limb('head', 'Head / tube snout', [
      [cx + r * 0.42, cy + r * 0.16], [cx + r * 1.6, cy + r * 0.52], [cx + r * 2.7, cy + r * 1.02],
    ], [r * 0.52, r * 0.36, r * 0.24], pal.body);
    c.limb('head', 'Head / snout shade', [
      [cx + r * 0.48, cy + r * 0.38], [cx + r * 1.62, cy + r * 0.72], [cx + r * 2.66, cy + r * 1.14],
    ], [r * 0.26, r * 0.18, r * 0.12], pal.shade);
    c.oval('head', 'Head / nostril', cx + r * 2.68, cy + r * 0.98, r * 0.09, r * 0.12, pal.ink);
    c.oval('head', 'Head / nostril', cx + r * 2.84, cy + r * 1.08, r * 0.09, r * 0.12, pal.ink);
    if (plan.pose === 'tongue-out' || plan.pose === 'digging')
      c.limb('head', 'Head / tongue', [[cx + r * 2.8, cy + r * 1.2], [cx + r * 3.5, cy + r * 1.66]], [r * 0.11, r * 0.07], '#d97f96');
  }
  if (plan.subject === 'okapi') {
    // Pale face, dark muzzle, skin-covered ossicones, big ears.
    c.oval('head', 'Head / pale face', cx + r * 0.30, cy + r * 0.08, r * 0.58, r * 0.66, '#e8dcc4', 0.96);
    c.shape('head', 'Head / dark muzzle', [
      [cx + r * 0.44, cy - r * 0.10], [muzzleCx + snoutL * 0.44, muzzleCy - r * 0.22],
      [muzzleCx + snoutL * 0.46, muzzleCy + r * 0.34], [cx + r * 0.48, cy + r * 0.58],
    ], pal.detail, 0.9, 0.95);
    c.eye(eyeX, eyeY, r * 0.13, closed);
    for (const ox of [-r * 0.30, r * 0.16]) {
      c.limb('head', 'Head / ossicone', [[cx + ox, cy - r * 0.78], [cx + ox - r * 0.06, cy - r * 1.28]], [r * 0.20, r * 0.15], pal.detail);
      c.oval('head', 'Head / ossicone knob', cx + ox - r * 0.06, cy - r * 1.32, r * 0.17, r * 0.15, pal.body);
    }
    c.oval('head', 'Head / big ear', cx - r * 0.62, cy - r * 0.62, r * 0.34, r * 0.46, pal.body);
    c.oval('head', 'Head / inner ear', cx - r * 0.62, cy - r * 0.62, r * 0.19, r * 0.30, '#e8dcc4');
  }
  if (plan.subject === 'quokka') {
    // The quokka signal: one big upturned smile, button nose.
    c.oval('head', 'Head / button nose', muzzleCx + snoutL * 0.30, muzzleCy - r * 0.16, r * 0.20, r * 0.15, pal.ink);
    c.line('head', 'Head / big smile', [[cx + r * 0.16, cy + r * 0.22], [cx + r * 0.66, cy + r * 0.66], [muzzleCx + snoutL * 0.40, cy + r * 0.20]], pal.ink, 12);
    c.oval('head', 'Head / cheek', cx + r * 0.30, cy + r * 0.44, r * 0.26, r * 0.17, '#f0a8a0', 0.8);
  }
  // Cheek blush for friendly explainer tone.
  c.oval('head', 'Head / cheek', cx + r * 0.08, cy + r * 0.34, r * 0.20, r * 0.13, '#f0a8a0', 0.55);
  if (plan.subject === 'alpaca')
    // Dense topknot tuft between the spear ears — the alpaca signal.
    for (const [dx, dy, rr] of [[-0.34, -0.86, 0.40], [0.02, -1.02, 0.46], [0.38, -0.84, 0.38], [0.0, -0.66, 0.42]] as [number, number, number][])
      c.oval('head', 'Head / topknot', cx + dx * r, cy + dy * r, rr * r, rr * r * 0.86, pal.body);
  if (plan.subject === 'sheep') {
    // Wool cap on top of the dark face.
    for (const [dx, dy, rr] of [[-0.42, -0.78, 0.34], [0.02, -0.94, 0.40], [0.44, -0.76, 0.32]] as [number, number, number][])
      c.oval('head', 'Head / wool cap', cx + dx * r, cy + dy * r, rr * r, rr * r * 0.82, pal.body);
  }
  if (plan.subject === 'buffalo') {
    // One BIG crescent horn (round 2: too small to read): base at
    // the crown, sweeping out behind the head and tipping UP, cream
    // on a shade underlay, drawn over the skull. Far horn behind.
    c.limb('head', 'Head / far horn', [[cx + r * 0.34, cy - r * 0.68], [cx - r * 0.42, cy - r * 1.18], [cx - r * 0.78, cy - r * 1.78]], [r * 0.34, r * 0.27, r * 0.11], pal.shade);
    c.limb('head', 'Head / horn shade', [[cx - r * 0.22, cy - r * 0.58], [cx - r * 1.68, cy - r * 0.92], [cx - r * 2.18, cy - r * 1.68]], [r * 0.66, r * 0.52, r * 0.20], pal.shade);
    c.limb('head', 'Head / horn', [[cx - r * 0.22, cy - r * 0.72], [cx - r * 1.64, cy - r * 1.06], [cx - r * 2.14, cy - r * 1.80]], [r * 0.52, r * 0.40, r * 0.14], '#e8dcc0');
    c.oval('head', 'Head / horn boss', cx - r * 0.30, cy - r * 0.66, r * 0.40, r * 0.34, pal.detail);
    c.shape('head', 'Head / beard', [[cx + r * 0.30, cy + r * 0.78], [cx + r * 0.72, cy + r * 0.80], [cx + r * 0.52, cy + r * 1.34]], pal.detail);
  }
  if (plan.subject === 'moose') {
    // Round 10: the palm antler IS the moose — one broad flattened
    // paddle with tines along its top edge, sweeping back over the
    // head; far antler shaded behind, throat bell under the jaw.
    const palm = (ox: number, oy: number, fill: string, name: string) => {
      c.poly('head', name, [
        [cx - r * 0.10 + ox, cy - r * 0.72 + oy], [cx - r * 1.04 + ox, cy - r * 1.28 + oy],
        [cx - r * 2.06 + ox, cy - r * 1.58 + oy], [cx - r * 1.90 + ox, cy - r * 2.10 + oy],
        [cx - r * 1.58 + ox, cy - r * 1.74 + oy], [cx - r * 1.40 + ox, cy - r * 2.26 + oy],
        [cx - r * 1.12 + ox, cy - r * 1.82 + oy], [cx - r * 0.88 + ox, cy - r * 2.30 + oy],
        [cx - r * 0.66 + ox, cy - r * 1.82 + oy], [cx - r * 0.36 + ox, cy - r * 2.14 + oy],
        [cx - r * 0.26 + ox, cy - r * 1.62 + oy], [cx + r * 0.16 + ox, cy - r * 1.10 + oy],
      ], fill);
      c.limb('head', 'Head / antler beam', [[cx - r * 0.06 + ox, cy - r * 0.78 + oy], [cx - r * 0.62 + ox, cy - r * 1.42 + oy]], [r * 0.30, r * 0.24], fill);
    };
    palm(r * 0.40, -r * 0.20, '#b89a72', 'Head / far antler');
    palm(0, 0, '#d8c4a0', 'Head / palm antler'); // antler stays bone; a red scarf must not repaint it
    c.shape('head', 'Head / throat bell', [
      [cx + r * 0.34, cy + r * 0.78], [cx + r * 0.74, cy + r * 0.82],
      [cx + r * 0.62, cy + r * 1.62], [cx + r * 0.42, cy + r * 1.58],
    ], pal.detail);
    c.oval('head', 'Head / nostril', muzzleCx + snoutL * 0.30, muzzleCy + r * 0.06, r * 0.15, r * 0.20, pal.ink);
  }
}

function drawAccessories(c: BrainCanvas, neckX: number, neckY: number, headCx: number, headCy: number, r: number, front = false) {
  // Round 9: every worn accessory draws (bow AND glasses), in the
  // order named; single-accessory prompts draw exactly as before.
  const list = c.plan.accessories ?? (c.plan.accessory ? [c.plan.accessory] : []);
  list.forEach((acc, i) =>
    drawAccessory(c, acc, neckX, neckY, headCx, headCy, r, front, c.plan.accessoryColors?.[i] ?? undefined));
}

function drawAccessory(c: BrainCanvas, accessory: string, neckX: number, neckY: number, headCx: number, headCy: number, r: number, front = false, ownColor?: string) {
  const pal = c.pal;
  // Round 10: this accessory's own named colour wins over the
  // shared accent (red bow + blue glasses stay red and blue).
  const accCol = ownColor ?? pal.accent;
  // Front-facing subjects get ONLY the chest band below — drawing
  // the profile scarf too gave the sloth two scarves (round 7).
  const frontBand = front && ['collar', 'necklace', 'scarf', 'bandana'].includes(accessory);
  if (frontBand) { /* chest band below */ }
  else if (accessory === 'collar' || accessory === 'necklace') {
    c.limb('accessory', 'Accessory / collar', [[neckX - r * 0.55, neckY + r * 0.55], [neckX + r * 0.28, neckY + r * 1.0]], [r * 0.34, r * 0.34], accCol);
    c.oval('accessory', 'Accessory / tag', neckX + r * 0.1, neckY + r * 1.28, r * 0.17, r * 0.17, '#e8c84a');
  } else if (accessory === 'scarf' || accessory === 'bandana') {
    c.limb('accessory', 'Accessory / scarf', [[neckX - r * 0.62, neckY + r * 0.42], [neckX + r * 0.34, neckY + r * 0.92]], [r * 0.52, r * 0.52], accCol);
    c.shape('accessory', 'Accessory / scarf tail', [
      [neckX - r * 0.3, neckY + r * 0.8], [neckX + r * 0.18, neckY + r * 0.95],
      [neckX + r * 0.05, neckY + r * 1.85], [neckX - r * 0.42, neckY + r * 1.7],
    ], accCol);
    // Knot where band meets tail + fringe: tied, not hanging loose.
    c.oval('accessory', 'Accessory / scarf knot', neckX - r * 0.06, neckY + r * 0.88, r * 0.30, r * 0.26, accCol);
    c.oval('accessory', 'Accessory / scarf knot shade', neckX - r * 0.06, neckY + r * 0.88, r * 0.16, r * 0.13, pal.shade, 0.55);
    c.line('accessory', 'Accessory / scarf stripe', [[neckX - r * 0.38, neckY + r * 1.52], [neckX + r * 0.08, neckY + r * 1.66]], pal.light, 7);
    for (const dx of [-0.34, -0.18, -0.02])
      c.line('accessory', 'Accessory / scarf fringe', [[neckX + r * dx, neckY + r * 1.76], [neckX + r * dx, neckY + r * 1.98]], accCol, 6);
  } else if (accessory === 'bow') {
    // A cream accent bow vanishes on cream fur/card (sloth, round
    // 5): fall back to a deliberate contrast colour for the bow.
    const lum = [1, 3, 5].reduce((n, i) => n + parseInt(pal.accent.slice(i, i + 2), 16), 0) / 765;
    const chan = [1, 3, 5].map(i => parseInt(pal.accent.slice(i, i + 2), 16));
    const grey = Math.max(...chan) - Math.min(...chan) < 34;
    const bowColor = ownColor ?? (lum > 0.78 || grey || c.plan.subject === 'platypus' ? '#c84b54' : accCol);
    const bx = headCx - r * 0.45, by = headCy - r * 0.95;
    c.poly('accessory', 'Accessory / bow', [[bx, by], [bx - r * 0.62, by - r * 0.34], [bx - r * 0.58, by + r * 0.34]], bowColor);
    c.poly('accessory', 'Accessory / bow', [[bx, by], [bx + r * 0.62, by - r * 0.34], [bx + r * 0.58, by + r * 0.34]], bowColor);
    c.oval('accessory', 'Accessory / bow knot', bx, by, r * 0.16, r * 0.16, pal.shade);
  } else if (accessory === 'glasses' || accessory === 'sunglasses') {
    const dark = accessory === 'sunglasses';
    // Round 7: the lens gets a real ink ring — a pale lens disc
    // alone vanished inside the toucan's blue eye-ring.
    const lensRing = (lx: number, ly: number, lr: number) => {
      const ring: Pt[] = [];
      for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; ring.push([lx + Math.cos(a) * lr, ly + Math.sin(a) * lr]); }
      c.line('accessory', 'Accessory / lens ring', [...ring, ring[0]], ownColor ?? pal.ink, Math.max(7, r * 0.09));
    };
    if (front) {
      for (const dx of [-0.48, 0.48]) {
        c.oval('accessory', 'Accessory / lens', headCx + r * dx, headCy - r * 0.05, r * 0.40, r * 0.40, dark ? pal.ink : '#ffffff', dark ? 0.92 : 0.35);
        lensRing(headCx + r * dx, headCy - r * 0.05, r * 0.40);
      }
      c.line('accessory', 'Accessory / frame', [[headCx - r * 0.95, headCy - r * 0.22], [headCx + r * 0.95, headCy - r * 0.22]], ownColor ?? pal.ink, 8);
    } else {
      c.oval('accessory', 'Accessory / lens', headCx + r * 0.34, headCy - r * 0.18, r * 0.36, r * 0.36, dark ? pal.ink : '#ffffff', dark ? 0.92 : 0.35);
      lensRing(headCx + r * 0.34, headCy - r * 0.18, r * 0.36);
      c.line('accessory', 'Accessory / frame', [[headCx - r * 0.7, headCy - r * 0.42], [headCx + r * 0.02, headCy - r * 0.3]], ownColor ?? pal.ink, 8);
    }
  }
  if (front && (accessory === 'scarf' || accessory === 'bandana' || accessory === 'collar' || accessory === 'necklace')) {
    // Chest band across the front-facing body, tail hanging centre.
    c.limb('accessory', 'Accessory / chest band', [[headCx - r * 1.05, neckY], [headCx + r * 1.05, neckY + r * 0.18]], [r * 0.42, r * 0.42], accCol);
    if (accessory === 'scarf' || accessory === 'bandana') {
      c.shape('accessory', 'Accessory / scarf tail', [[headCx + r * 0.18, neckY + r * 0.2], [headCx + r * 0.72, neckY + r * 0.3], [headCx + r * 0.58, neckY + r * 1.5], [headCx + r * 0.08, neckY + r * 1.36]], accCol);
      c.oval('accessory', 'Accessory / scarf knot', headCx + r * 0.44, neckY + r * 0.30, r * 0.30, r * 0.26, accCol);
      c.oval('accessory', 'Accessory / scarf knot shade', headCx + r * 0.44, neckY + r * 0.30, r * 0.16, r * 0.13, pal.shade, 0.55);
      c.line('accessory', 'Accessory / scarf stripe', [[headCx + r * 0.12, neckY + r * 1.18], [headCx + r * 0.62, neckY + r * 1.30]], pal.light, 7);
      for (const dx of [0.16, 0.34, 0.52])
        c.line('accessory', 'Accessory / scarf fringe', [[headCx + r * dx, neckY + r * 1.42], [headCx + r * dx, neckY + r * 1.64]], accCol, 6);
    }
  }
}

/* ---------------- Birds ------------------------------------------- */

function drawBird(c: BrainCanvas, spec: BirdSpec) {
  const { plan, pal } = c;
  const flying = plan.pose === 'flying';
  const groundY = flying ? GROUND - 170 : GROUND;
  c.shadow(500, GROUND + 8, plan.subject === 'peacock' ? 640 : 420);
  if (plan.subject === 'puffin') return flying ? drawPuffinFlying(c, groundY) : drawPuffin(c, groundY);
  if (plan.subject === 'kiwi') return drawKiwi(c, groundY);
  if (spec.view === 'upright') return drawPenguin(c, groundY);
  if (spec.view === 'front') return drawOwl(c, groundY);
  if (spec.view === 'hanging') return drawBat(c, groundY);

  // Round 6: toucan perches UPRIGHT (round 5 hunched horizontal):
  // narrower, taller body, head carried high, tail angled down.
  // Flying stretches it back to a horizontal flight body.
  const toucan = plan.subject === 'toucan';
  // Round 9 pelican: body carried left and a touch smaller so the
  // beak can be truly long INSIDE the frame (round 8 it overshot
  // and the frame-fit repair shrank the whole bird).
  const pelican = plan.subject === 'pelican';
  const bodyCx = pelican ? 392 : toucan && !flying ? 448 : 470, bodyCy = groundY - spec.leg * 1000 - (toucan && !flying ? 196 : 150);
  const bodyRx = plan.subject === 'ostrich' ? 230 : pelican ? 192 : toucan ? (flying ? 196 : 150) : 205, bodyRy = plan.subject === 'ostrich' ? 175 : pelican ? 138 : toucan ? (flying ? 138 : 196) : 145;
  // Tail behind body.
  if (plan.subject === 'peacock') {
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.62 + i * 0.095);
      const tx = bodyCx - 60 + Math.cos(a) * 400, ty = bodyCy + 90 + Math.sin(a) * -400;
      c.limb('tail', 'Tail / feather', [[bodyCx - 60, bodyCy + 90], [tx, ty]], [30, 44], i % 2 ? pal.accent : pal.shade);
      c.oval('tail', 'Tail / eye spot', tx, ty, 40, 52, pal.accent);
      c.oval('tail', 'Tail / eye spot core', tx, ty, 20, 28, '#e8a83c');
      c.oval('tail', 'Tail / eye spot pupil', tx, ty, 10, 15, pal.body);
    }
  } else if (plan.subject === 'toucan') {
    if (flying) {
      // Squared tail streaming behind the flight body.
      c.shape('tail', 'Tail', [
        [bodyCx - bodyRx * 0.80, bodyCy - 34], [bodyCx - bodyRx - 190, bodyCy - 66],
        [bodyCx - bodyRx - 196, bodyCy + 42], [bodyCx - bodyRx * 0.72, bodyCy + 62],
      ], pal.shade);
      c.line('tail', 'Tail / feather split', [[bodyCx - bodyRx * 0.8, bodyCy + 12], [bodyCx - bodyRx - 192, bodyCy - 12]], pal.body, 8);
      // Far wing raised behind the body, in shade.
      c.shape('wing', 'Wing / far', [
        [bodyCx - 10, bodyCy - 50], [bodyCx - 210, bodyCy - 330], [bodyCx - 60, bodyCy - 372],
        [bodyCx + 120, bodyCy - 180], [bodyCx + 84, bodyCy - 44],
      ], pal.detail, 0.9, 0.85);
    } else {
      // Squared black tail angled down behind the perch.
      c.shape('tail', 'Tail', [
        [bodyCx - bodyRx * 0.66, bodyCy + 60], [bodyCx - bodyRx - 96, bodyCy + 300],
        [bodyCx - bodyRx - 18, bodyCy + 330], [bodyCx - bodyRx * 0.16, bodyCy + 130],
      ], pal.shade);
      c.line('tail', 'Tail / feather split', [[bodyCx - bodyRx * 0.42, bodyCy + 96], [bodyCx - bodyRx - 56, bodyCy + 312]], pal.body, 8);
    }
  } else if (spec.tail === 'long') {
    // Three broad overlapping feathers, not sticks (round-1 parrot).
    c.limb('tail', 'Tail', [[bodyCx - bodyRx * 0.8, bodyCy + 30], [bodyCx - bodyRx - 150, bodyCy + 220], [bodyCx - bodyRx - 196, bodyCy + 392]], [92, 76, 44], pal.accent);
    c.limb('tail', 'Tail / streamer', [[bodyCx - bodyRx * 0.78, bodyCy + 56], [bodyCx - bodyRx - 92, bodyCy + 252], [bodyCx - bodyRx - 110, bodyCy + 414]], [72, 58, 34], pal.shade);
    c.limb('tail', 'Tail / streamer', [[bodyCx - bodyRx * 0.72, bodyCy + 76], [bodyCx - bodyRx - 34, bodyCy + 268], [bodyCx - bodyRx - 40, bodyCy + 420]], [56, 44, 26], pal.body);
  } else if (spec.tail === 'fan' || spec.tail === 'up') {
    for (let i = 0; i < 5; i++) {
      const spread = (i - 2) * 34, lift = spec.tail === 'up' ? 130 : 90;
      c.limb('tail', 'Tail / feather', [[bodyCx - bodyRx * 0.82, bodyCy + 30],
        [bodyCx - bodyRx - 110, bodyCy - lift + spread]], [44, 30], i % 2 ? pal.shade : pal.body);
    }
  } else if (spec.tail === 'short') {
    c.shape('tail', 'Tail', [[bodyCx - bodyRx * 0.85, bodyCy], [bodyCx - bodyRx - 84, bodyCy + 44], [bodyCx - bodyRx * 0.7, bodyCy + 84]], pal.shade);
  }
  // Perch branch under a standing toucan's feet.
  if (toucan && !flying) {
    c.limb('legs', 'Legs / perch', [[150, groundY - 26], [500, groundY - 44], [850, groundY - 30]], [40, 34, 40], '#8a5f3d');
    c.limb('legs', 'Legs / perch shade', [[190, groundY - 8], [500, groundY - 24], [810, groundY - 12]], [16, 14, 16], '#6e4a2a');
    eucalyptus(c, 196, groundY - 40, 0.7, -1);
    eucalyptus(c, 812, groundY - 36, 0.7, 1);
  }
  // Legs.
  if (!flying) {
    const legTop = bodyCy + bodyRy * 0.78;
    const legColour = plan.subject === 'flamingo' || plan.subject === 'duck' ? pal.accent : pal.detail;
    if (plan.subject === 'flamingo') {
      c.limb('legs', 'Legs / standing', [[bodyCx, legTop], [bodyCx + 6, (legTop + groundY) / 2], [bodyCx, groundY - 12]], [20, 15, 13], legColour);
      c.limb('legs', 'Legs / folded', [[bodyCx + 44, legTop], [bodyCx + 96, legTop + 120], [bodyCx + 30, legTop + 190]], [18, 14, 12], legColour);
      c.oval('legs', 'Legs / foot', bodyCx + 16, groundY - 10, 40, 13, legColour);
    } else {
      for (const dx of [-56, 52]) {
        c.limb('legs', 'Legs', [[bodyCx + dx, legTop], [bodyCx + dx, groundY - 14]], [22, 17], legColour);
        if (plan.subject === 'pelican')
          c.shape('legs', 'Legs / webbed foot', [
            [bodyCx + dx - 16, groundY - 22], [bodyCx + dx + 66, groundY - 16],
            [bodyCx + dx + 78, groundY - 2], [bodyCx + dx - 8, groundY - 2],
          ], pal.accent);
        else for (let t = -1; t <= 1; t++)
          c.line('legs', 'Legs / toe', [[bodyCx + dx, groundY - 12], [bodyCx + dx + t * 34 + 18, groundY - 4]], legColour, 9);
      }
    }
  }
  // Neck + body.
  const headCx = pelican ? 486 : bodyCx + bodyRx * (toucan && !flying ? 0.62 : 0.92) + spec.neck * 320;
  const headCy = pelican ? bodyCy - 196 : bodyCy - bodyRy * (toucan && !flying ? 1.02 : 0.72) - spec.neck * 560;
  if (pelican)
    // The S-curve IS a pelican (round 9): neck leaves the chest
    // forward and low, folds back, then rises to the head — thick,
    // never a straight diagonal stick.
    // Round 10: deeper fold — the neck pushes further forward and
    // low off the chest, then hooks sharply BACK to a head carried
    // over the shoulders, so the S reads at thumbnail size.
    // Round 11: shade underlay first so the white neck reads
    // against the cream card, front bulge pushed one step further
    // out and DOWN below the pouch, then the hook back to the head.
    c.limb('body', 'Body / neck shade', [
      [bodyCx + bodyRx * 0.58, bodyCy + 40], [bodyCx + bodyRx + 176, bodyCy + 6],
      [bodyCx + bodyRx + 124, bodyCy - 158], [headCx - 18, headCy + 100], [headCx + 2, headCy + 46],
    ], [118, 100, 84, 72, 66], '#d8d2c2');
    c.limb('body', 'Body / neck', [
      [bodyCx + bodyRx * 0.58, bodyCy + 26], [bodyCx + bodyRx + 168, bodyCy - 14],
      [bodyCx + bodyRx + 112, bodyCy - 168], [headCx - 30, headCy + 92], [headCx - 10, headCy + 40],
    ], [110, 94, 76, 66, 60], pal.body);
    c.oval('body', 'Body / neck bulge', bodyCx + bodyRx + 150, bodyCy - 34, 62, 74, pal.body);
    c.line('body', 'Body / neck bulge edge', [
      [bodyCx + bodyRx + 188, bodyCy - 96], [bodyCx + bodyRx + 214, bodyCy - 30], [bodyCx + bodyRx + 182, bodyCy + 34],
    ], '#b3a888', 12);
  if (pelican) {
    // Shade line tracing the S so the fold reads on white plumage.
    c.line('body', 'Body / neck fold', [
      [bodyCx + bodyRx * 0.82, bodyCy - 6], [bodyCx + bodyRx + 178, bodyCy - 52],
      [bodyCx + bodyRx + 118, bodyCy - 178], [headCx - 8, headCy + 76],
    ], '#b3a888', 13);
    // Inner fold shadow: the crease where the S doubles back.
    c.line('body', 'Body / neck crease', [
      [bodyCx + bodyRx + 30, bodyCy - 96], [bodyCx + bodyRx + 66, bodyCy - 150], [headCx - 42, headCy + 104],
    ], '#b3a888', 13);
  } else if (spec.neck > 0.12 || plan.subject === 'toucan')
    c.limb('body', 'Body / neck', plan.subject === 'flamingo'
      ? [[bodyCx + bodyRx * 0.55, bodyCy - 30], [bodyCx + bodyRx + 90, bodyCy - 190], [headCx - 30, headCy + 66], [headCx, headCy + 20]]
      : [[bodyCx + bodyRx * 0.5, bodyCy - 20], [headCx - 24, headCy + 60]],
      [86, 62, 48, 44], pal.body);
  c.oval('body', 'Body', bodyCx, bodyCy, bodyRx, bodyRy, pal.body);
  if (plan.subject === 'toucan')
    // White throat bib wrapping the front of the neck/chest.
    c.shape('body', 'Body / throat bib', [
      [bodyCx + bodyRx * 0.42, bodyCy - bodyRy * 0.86], [bodyCx + bodyRx * 0.98, bodyCy - bodyRy * 0.52],
      [bodyCx + bodyRx * 0.92, bodyCy + bodyRy * 0.34], [bodyCx + bodyRx * 0.44, bodyCy + bodyRy * 0.52],
      [bodyCx + bodyRx * 0.30, bodyCy - bodyRy * 0.30],
    ], '#f6f2e6');
  else
    c.oval('body', 'Body / belly', bodyCx + bodyRx * 0.18, bodyCy + bodyRy * 0.38, bodyRx * 0.62, bodyRy * 0.52, pal.light, 0.85);
  // Wing: body outline echoed smaller, or raised when flying.
  if (flying) {
    c.shape('wing', 'Wing', [
      [bodyCx - 30, bodyCy - 40], [bodyCx - 260, bodyCy - 300], [bodyCx - 60, bodyCy - 330],
      [bodyCx + 130, bodyCy - 150], [bodyCx + 90, bodyCy - 30],
    ], pal.shade);
    if (toucan) {
      for (let i = 0; i < 3; i++)
        c.line('wing', 'Wing / feather arc', [
          [bodyCx - 190 + i * 62, bodyCy - 268 + i * 30], [bodyCx - 60 + i * 52, bodyCy - 150 + i * 34],
        ], pal.body, 8);
      // Feet tucked under the tail in flight.
      c.limb('legs', 'Legs / tucked', [[bodyCx - 60, bodyCy + bodyRy * 0.72], [bodyCx - 150, bodyCy + bodyRy * 0.92]], [24, 18], pal.detail);
      c.oval('legs', 'Legs / foot', bodyCx - 162, bodyCy + bodyRy * 0.94, 30, 16, pal.detail);
    }
  } else {
    c.shape('wing', 'Wing', [
      [bodyCx - bodyRx * 0.62, bodyCy - bodyRy * 0.34], [bodyCx + bodyRx * 0.30, bodyCy - bodyRy * 0.52],
      [bodyCx + bodyRx * 0.52, bodyCy + bodyRy * 0.18], [bodyCx - bodyRx * 0.10, bodyCy + bodyRy * 0.62],
      [bodyCx - bodyRx * 0.66, bodyCy + bodyRy * 0.28],
    ], plan.subject === 'pelican' ? pal.detail : pal.shade);
    c.line('wing', 'Wing / feather arc', [[bodyCx - bodyRx * 0.4, bodyCy - bodyRy * 0.1], [bodyCx + bodyRx * 0.28, bodyCy + bodyRy * 0.22]], plan.subject === 'toucan' ? pal.body : pal.light, 7);
  }
  if (plan.subject === 'pigeon')
    c.shape('body', 'Body / neck sheen', [[headCx - 66, headCy + 40], [headCx - 6, headCy + 30], [headCx - 16, headCy + 118], [headCx - 74, headCy + 104]], pal.accent, 0.9, 0.9);
  // Head, crest, beak, eye.
  const hr = plan.subject === 'ostrich' ? 56 : 82;
  if (spec.crest === 'comb') {
    for (let i = 0; i < 3; i++) c.oval('head', 'Head / comb', headCx - 34 + i * 36, headCy - hr * 0.92, 26, 34, pal.accent);
    c.oval('head', 'Head / wattle', headCx + hr * 0.52, headCy + hr * 0.72, 22, 34, pal.accent);
  } else if (spec.crest === 'swept') {
    if (plan.subject === 'pelican')
      c.shape('head', 'Head / crest', [[headCx - 34, headCy - hr * 0.72], [headCx - 78, headCy - hr * 1.18], [headCx + 2, headCy - hr * 0.98]], '#e8dcc0');
    else
      c.shape('head', 'Head / crest', [[headCx - 40, headCy - hr * 0.7], [headCx - 96, headCy - hr * 1.5], [headCx + 6, headCy - hr * 1.05]], pal.accent);
  } else if (spec.crest === 'fan') {
    for (let i = -1; i <= 1; i++) {
      c.line('head', 'Head / crest stem', [[headCx, headCy - hr * 0.8], [headCx + i * 36, headCy - hr * 1.7]], pal.body, 7);
      c.oval('head', 'Head / crest dot', headCx + i * 38, headCy - hr * 1.78, 17, 17, pal.accent);
    }
  }
  c.oval('head', 'Head', headCx, headCy, hr, hr * 0.94, pal.body);
  if (plan.subject === 'parrot') c.oval('head', 'Head / eye ring', headCx + hr * 0.3, headCy - hr * 0.16, hr * 0.34, hr * 0.34, pal.light);
  if (plan.subject === 'toucan') c.oval('head', 'Head / eye ring', headCx + hr * 0.3, headCy - hr * 0.18, hr * 0.36, hr * 0.36, '#7fc4d8');
  drawBeak(c, spec, headCx, headCy, hr);
  c.eye(headCx + hr * 0.3, headCy - hr * 0.18, 13, plan.mood === 'sleepy');
  c.oval('head', 'Head / cheek', headCx + hr * 0.05, headCy + hr * 0.36, 20, 13, '#f0a8a0', 0.55);
  drawAccessories(c, headCx - 40, headCy + 60, headCx, headCy, hr);
}

function drawBeak(c: BrainCanvas, spec: BirdSpec, cx: number, cy: number, hr: number) {
  const pal = c.pal;
  const bx = cx + hr * 0.82;
  switch (spec.beak) {
    case 'flat':
      c.shape('head', 'Head / beak', [[bx - 16, cy - 16], [bx + 96, cy - 6], [bx + 100, cy + 22], [bx - 10, cy + 34]], pal.accent);
      break;
    case 'hooked':
      c.shape('head', 'Head / beak', [[bx - 20, cy - 38], [bx + 62, cy - 26], [bx + 66, cy + 26], [bx + 30, cy + 58], [bx + 6, cy + 30], [bx - 16, cy + 34]], pal.detail);
      break;
    case 'bent':
      // Flamingo: deep-pink base, hard bend down, black tip — big
      // enough to read; round 1 was a pale blob with a black dot.
      c.shape('head', 'Head / beak', [[bx - 22, cy - 34], [bx + 74, cy - 26], [bx + 88, cy + 18], [bx + 52, cy + 84], [bx + 16, cy + 40], [bx - 16, cy + 30]], pal.accent);
      c.shape('head', 'Head / beak tip', [[bx + 52, cy + 84], [bx + 88, cy + 18], [bx + 80, cy - 6], [bx + 44, cy + 34]], pal.ink);
      c.line('head', 'Head / beak bend', [[bx + 44, cy + 34], [bx + 80, cy - 6]], pal.shade, 6);
      break;
    case 'small':
      c.poly('head', 'Head / beak', [[bx - 12, cy - 14], [bx + 48, cy + 4], [bx - 10, cy + 26]], pal.accent);
      break;
    case 'huge': {
      // Toucan: beak longer than the head, deep at the base, tip
      // curving down to a black point; ridge line along the top.
      c.shape('head', 'Head / beak', [
        [bx - 26, cy - 62], [bx + 128, cy - 52], [bx + 218, cy - 6], [bx + 226, cy + 30],
        [bx + 150, cy + 62], [bx + 30, cy + 66], [bx - 22, cy + 30],
      ], '#e8a83c'); // beak stays orange; accessory colour must not repaint it
      c.shape('head', 'Head / beak tip', [
        [bx + 168, cy - 34], [bx + 218, cy - 6], [bx + 226, cy + 30], [bx + 182, cy + 52], [bx + 158, cy + 8],
      ], pal.ink);
      c.shape('head', 'Head / beak base', [
        [bx - 26, cy - 62], [bx + 26, cy - 58], [bx + 22, cy + 62], [bx - 22, cy + 30],
      ], '#d94a5a');
      c.line('head', 'Head / beak ridge', [[bx + 10, cy - 44], [bx + 150, cy - 30], [bx + 206, cy + 8]], pal.light, 8);
      c.line('head', 'Head / beak seam', [[bx - 6, cy + 40], [bx + 140, cy + 44]], pal.shade, 7);
      break;
    }
    case 'pouch': {
      // Pelican (round 9: beak lengthened to ~1.7x the head width
      // and kept inside the frame by carrying the body left): one
      // very long straight orange beak, throat pouch sagging in a
      // deep curve under the lower edge, hooked nail at the tip.
      const carrying = c.plan.pose === 'carrying';
      c.shape('head', 'Head / pouch', [
        [bx - 18, cy + 16], [bx + 170, cy + 28], [bx + 312, cy + 16],
        [bx + 268, cy + (carrying ? 138 : 92)], [bx + 120, cy + (carrying ? 168 : 116)], [bx + 6, cy + 80],
      ], '#f2a56b');
      if (carrying) {
        // Fish in the pouch (round 9): the pouch bulges and the
        // fish itself reads through it — body, tail fin up, eye.
        c.shape('head', 'Head / pouch fish', [
          [bx + 66, cy + 96], [bx + 150, cy + 66], [bx + 224, cy + 92],
          [bx + 206, cy + 140], [bx + 118, cy + 150], [bx + 70, cy + 128],
        ], '#5a93b8');
        c.poly('head', 'Head / pouch fish tail', [
          [bx + 240, cy + 96], [bx + 292, cy + 50], [bx + 298, cy + 116], [bx + 254, cy + 126],
        ], '#3d7ca8');
        c.oval('head', 'Head / pouch fish eye', bx + 96, cy + 102, 9, 9, pal.ink);
        c.line('head', 'Head / pouch fish gill', [[bx + 122, cy + 82], [bx + 116, cy + 134]], '#dceef5', 7);
      }
      c.shape('head', 'Head / beak', [
        [bx - 24, cy - 30], [bx + 210, cy - 20], [bx + 340, cy - 4],
        [bx + 344, cy + 18], [bx + 180, cy + 30], [bx - 18, cy + 26],
      ], '#e8a83c'); // beak stays orange; accessory colour must not repaint it
      c.poly('head', 'Head / beak nail', [[bx + 330, cy - 8], [bx + 362, cy + 10], [bx + 332, cy + 28]], '#c4742e');
      c.line('head', 'Head / beak ridge', [[bx - 2, cy - 16], [bx + 220, cy - 8], [bx + 328, cy + 6]], pal.light, 8);
      c.line('head', 'Head / pouch crease', [[bx + 34, cy + 64], [bx + 170, cy + (carrying ? 156 : 92)], [bx + 278, cy + 48]], '#d97b36', 7);
      c.oval('head', 'Head / nostril', bx + 48, cy - 12, 17, 7, '#c4742e');
      break;
    }
    default:
      c.poly('head', 'Head / beak', [[bx - 14, cy - 22], [bx + 84, cy + 2], [bx - 12, cy + 30]], pal.detail);
  }
}

function drawKiwi(c: BrainCanvas, groundY: number) {
  // Round 10: round hair-like body, no wings/tail to see, tiny head
  // low at the front, very long down-curved bill probing the soil.
  const pal = c.pal, cx = 440, cy = groundY - 300;
  for (const dx of [-96, 108]) {
    c.limb('legs', 'Legs', [[cx + dx, cy + 168], [cx + dx + 8, groundY - 30]], [34, 26], '#c9b896');
    for (let t = -1; t <= 1; t++)
      c.line('legs', 'Legs / toe', [[cx + dx + 8, groundY - 26], [cx + dx + 8 + t * 44 + 30, groundY - 6]], '#c9b896', 13);
  }
  c.shape('body', 'Body', [
    [cx - 252, cy + 40], [cx - 196, cy - 168], [cx + 30, cy - 238], [cx + 216, cy - 150],
    [cx + 258, cy + 60], [cx + 150, cy + 196], [cx - 110, cy + 210],
  ], pal.body);
  // Hair-like feather strokes over the whole body.
  for (let i = 0; i < 14; i++) {
    const fx = cx - 200 + (i % 7) * 62, fy = cy - 130 + Math.floor(i / 7) * 130 + (i % 3) * 26;
    c.line('wing', 'Wing / feather hair', [[fx, fy], [fx - 26, fy + 74]], i % 2 ? pal.shade : pal.accent, 9);
  }
  c.oval('body', 'Body / belly', cx + 40, cy + 128, 168, 86, pal.light, 0.5);
  // Tiny head low at the front + the long probing bill.
  // Round 11 probing: head dropped right down, bill steep into
  // the soil, probing arcs around the tip.
  const probing = c.plan.pose === 'probing';
  const hx = cx + (probing ? 272 : 252), hy = cy + (probing ? 74 : -36);
  c.oval('head', 'Head', hx, hy, 74, 68, pal.body);
  c.limb('head', 'Head / bill', [[hx + 52, hy + 18], [hx + 196, hy + 118], [hx + 252, groundY - 66]], [30, 20, 12], '#d8c4a0');
  c.oval('head', 'Head / nostril', hx + 238, groundY - 84, 12, 9, pal.ink);
  for (let i = -1; i <= 1; i++)
    c.line('head', 'Head / bristle', [[hx + 44, hy + 30 + i * 12], [hx + 128, hy + 66 + i * 30]], pal.ink, 5);
  c.eye(hx + 26, hy - 18, 12, c.plan.mood === 'sleepy');
  c.oval('head', 'Head / cheek', hx - 8, hy + 30, 20, 13, '#f0a8a0', 0.5);
  // Soil mound + worm where the bill probes.
  c.oval('legs', 'Legs / soil mound', hx + 252, groundY - 18, 96, 30, '#8a6a4a');
  c.line('legs', 'Legs / worm', [[hx + 196, groundY - 34], [hx + 228, groundY - 66], [hx + 262, groundY - 40]], '#d97f96', 11);
  if (probing) for (const [ax, ay] of [[hx + 176, groundY - 96], [hx + 252, groundY - 128], [hx + 322, groundY - 92]] as [number, number][])
    c.line('legs', 'Legs / probing arc', [[ax - 30, ay], [ax, ay - 26], [ax + 30, ay]], '#b3a888', 9);
  drawAccessories(c, hx - 30, hy + 60, hx, hy, 72);
}

function drawPuffinFlying(c: BrainCanvas, groundY: number) {
  // Round 10: a flying puffin is horizontal — black back, white
  // belly, wings swept up mid-beat, orange feet trailing, the
  // striped beak leading. (Standing puffin floated upright before.)
  const pal = c.pal, cx = 440, cy = groundY - 240;
  // Far wing up behind the body.
  c.shape('wing', 'Wing / far', [
    [cx - 40, cy - 60], [cx - 190, cy - 300], [cx - 60, cy - 330], [cx + 110, cy - 150], [cx + 70, cy - 50],
  ], pal.shade, 0.9, 0.9);
  // Tail fan + trailing orange feet.
  c.shape('tail', 'Tail', [[cx - 220, cy - 30], [cx - 340, cy - 74], [cx - 330, cy + 36], [cx - 214, cy + 44]], pal.shade);
  for (const dy of [52, 92]) {
    c.limb('legs', 'Legs / trailing', [[cx - 170, cy + dy - 30], [cx - 300, cy + dy]], [24, 19], pal.accent);
    c.shape('legs', 'Legs / webbed foot', [
      [cx - 292, cy + dy - 16], [cx - 368, cy + dy - 4], [cx - 366, cy + dy + 22], [cx - 288, cy + dy + 18],
    ], pal.accent);
  }
  c.shape('body', 'Body', [
    [cx - 236, cy - 16], [cx - 110, cy - 118], [cx + 130, cy - 122], [cx + 238, cy - 40],
    [cx + 210, cy + 74], [cx - 40, cy + 118], [cx - 206, cy + 78],
  ], pal.body);
  c.oval('body', 'Body / belly', cx + 30, cy + 62, 172, 62, '#f6f2e6');
  // Near wing raised mid-beat over the back.
  c.shape('wing', 'Wing', [
    [cx - 70, cy - 70], [cx - 120, cy - 330], [cx + 30, cy - 368], [cx + 150, cy - 160], [cx + 96, cy - 58],
  ], pal.body);
  for (let i = 0; i < 3; i++)
    c.line('wing', 'Wing / feather arc', [[cx - 84 + i * 52, cy - 300 + i * 26], [cx + 8 + i * 44, cy - 150 + i * 30]], pal.light, 8);
  // Head: white cheek, black cap, striped beak leading.
  const hx = cx + 238, hy = cy - 62;
  c.oval('head', 'Head / cheek disc', hx, hy, 88, 82, '#f6f2e6');
  c.shape('head', 'Head / cap', [
    [hx - 82, hy - 22], [hx - 40, hy - 88], [hx + 58, hy - 84], [hx + 88, hy - 30],
    [hx + 40, hy - 44], [hx - 40, hy - 38],
  ], pal.body);
  const bx = hx + 66, by = hy + 6;
  c.shape('head', 'Head / beak', [
    [bx - 20, by - 66], [bx + 104, by - 24], [bx + 132, by + 22],
    [bx + 82, by + 78], [bx - 6, by + 70], [bx - 28, by + 4],
  ], pal.accent);
  c.shape('head', 'Head / beak stripe', [[bx + 28, by - 52], [bx + 62, by - 40], [bx + 52, by + 70], [bx + 22, by + 70]], '#5a6b7d');
  c.shape('head', 'Head / beak stripe', [[bx + 74, by - 32], [bx + 96, by - 20], [bx + 80, by + 70], [bx + 60, by + 70]], pal.detail);
  c.line('head', 'Head / beak seam', [[bx - 16, by + 20], [bx + 116, by + 18]], '#b3543d', 8);
  c.poly('head', 'Head / eye patch', [[hx + 8, hy - 38], [hx + 58, hy - 14], [hx + 10, hy + 10]], '#d8e2e6');
  c.eye(hx + 26, hy - 14, 13, c.plan.mood === 'sleepy');
  // Wind streaks under the flight path.
  for (const [x0, y0, x1] of [[120, 210, 320], [420, 262, 640], [180, 300, 360]] as [number, number, number][])
    c.line('pattern', 'Pattern / wind streak', [[x0, cy + y0], [x1, cy + y0]], '#bfe0ea', 10);
  drawAccessories(c, hx - 50, hy + 74, hx, hy, 84);
}

function drawPuffin(c: BrainCanvas, groundY: number) {
  // Round 9: upright like the penguin plan, but the head is the
  // picture — white cheek discs, black cap, and one huge triangular
  // striped beak carried in profile.
  const pal = c.pal, cx = 470, top = groundY - 540;
  c.shape('tail', 'Tail', [[cx - 150, groundY - 150], [cx - 236, groundY - 64], [cx - 120, groundY - 44]], pal.shade);
  for (const dx of [-72, 84]) {
    c.limb('legs', 'Legs', [[cx + dx, groundY - 92], [cx + dx, groundY - 26]], [26, 22], pal.accent);
    c.shape('legs', 'Legs / webbed foot', [
      [cx + dx - 30, groundY - 30], [cx + dx + 74, groundY - 24],
      [cx + dx + 88, groundY - 4], [cx + dx - 22, groundY - 4],
    ], pal.accent);
  }
  c.shape('body', 'Body', [
    [cx - 40, top + 150], [cx + 150, top + 190], [cx + 196, top + 380], [cx + 110, groundY - 52],
    [cx - 130, groundY - 52], [cx - 198, top + 340], [cx - 160, top + 190],
  ], pal.body);
  c.oval('body', 'Body / belly', cx + 34, top + 386, 122, 168, '#f6f2e6');
  c.shape('wing', 'Wing', [
    [cx - 150, top + 230], [cx - 30, top + 260], [cx - 44, groundY - 130], [cx - 168, top + 420],
  ], pal.shade);
  c.line('wing', 'Wing / feather arc', [[cx - 128, top + 300], [cx - 66, groundY - 190]], pal.light, 7);
  // Head: white cheek disc under a black cap, beak in profile.
  c.oval('head', 'Head / cheek disc', cx + 66, top + 108, 104, 100, '#f6f2e6');
  c.shape('head', 'Head / cap', [
    [cx - 44, top + 96], [cx - 18, top - 6], [cx + 88, top - 22], [cx + 158, top + 44],
    [cx + 128, top + 84], [cx + 40, top + 62], [cx - 30, top + 70],
  ], pal.body);
  // The beak: deep triangle, orange with slate + yellow stripes.
  const bx = cx + 140, by = top + 108;
  c.shape('head', 'Head / beak', [
    [bx - 26, by - 78], [bx + 118, by - 30], [bx + 150, by + 26],
    [bx + 96, by + 92], [bx - 8, by + 84], [bx - 34, by + 6],
  ], pal.accent);
  c.shape('head', 'Head / beak stripe', [
    [bx + 34, by - 62], [bx + 72, by - 48], [bx + 62, by + 84], [bx + 28, by + 84],
  ], '#5a6b7d');
  c.shape('head', 'Head / beak stripe', [
    [bx + 84, by - 40], [bx + 108, by - 28], [bx + 92, by + 84], [bx + 70, by + 84],
  ], pal.detail);
  c.line('head', 'Head / beak seam', [[bx - 20, by + 26], [bx + 132, by + 22]], '#b3543d', 8);
  c.oval('head', 'Head / nostril', bx + 16, by - 34, 13, 8, '#b3543d');
  // Eye with the puffin's triangular eye patch.
  c.poly('head', 'Head / eye patch', [[cx + 52, top + 62], [cx + 108, top + 88], [cx + 54, top + 112]], '#d8e2e6');
  c.eye(cx + 72, top + 88, 14, c.plan.mood === 'sleepy');
  c.oval('head', 'Head / cheek', cx + 30, top + 150, 24, 15, '#f0a8a0', 0.5);
  drawAccessories(c, cx + 10, top + 216, cx + 66, top + 108, 96, true);
}

function drawPenguin(c: BrainCanvas, groundY: number) {
  const pal = c.pal, cx = 500, top = groundY - 560;
  c.shape('tail', 'Tail', [[cx - 60, groundY - 120], [cx + 60, groundY - 120], [cx, groundY - 6]], pal.shade);
  c.oval('legs', 'Legs / foot', cx - 86, groundY - 14, 64, 22, pal.accent);
  c.oval('legs', 'Legs / foot', cx + 86, groundY - 14, 64, 22, pal.accent);
  c.shape('body', 'Body', [
    [cx, top], [cx + 168, top + 130], [cx + 196, top + 360], [cx + 120, groundY - 40],
    [cx - 120, groundY - 40], [cx - 196, top + 360], [cx - 168, top + 130],
  ], pal.body);
  c.oval('body', 'Body / belly', cx, top + 330, 128, 196, pal.light);
  c.limb('wing', 'Wing / flipper', [[cx - 168, top + 210], [cx - 238, top + 380], [cx - 196, top + 500]], [58, 46, 26], pal.shade);
  c.limb('wing', 'Wing / flipper', [[cx + 168, top + 210], [cx + 238, top + 380], [cx + 196, top + 500]], [58, 46, 26], pal.shade);
  c.oval('head', 'Head / face', cx, top + 104, 104, 92, pal.light);
  c.eye(cx - 44, top + 88, 14, c.plan.mood === 'sleepy', 'Head / eye');
  c.eye(cx + 44, top + 88, 14, c.plan.mood === 'sleepy', 'Head / eye');
  c.poly('head', 'Head / beak', [[cx - 26, top + 122], [cx + 26, top + 122], [cx, top + 162]], pal.accent);
  c.oval('head', 'Head / cheek', cx - 84, top + 138, 24, 15, '#f0a8a0', 0.6);
  c.oval('head', 'Head / cheek', cx + 84, top + 138, 24, 15, '#f0a8a0', 0.6);
  drawAccessories(c, cx - 60, top + 196, cx, top + 104, 92, true);
}

function drawOwl(c: BrainCanvas, groundY: number) {
  const pal = c.pal, cx = 500, top = groundY - 520;
  c.limb('legs', 'Legs / branch', [[cx - 260, groundY - 26], [cx + 260, groundY - 40]], [34, 30], pal.detail);
  c.oval('legs', 'Legs / leaf', cx - 236, groundY - 84, 52, 24, '#4d9161');
  c.oval('legs', 'Legs / leaf', cx + 248, groundY - 92, 52, 24, '#4d9161');
  c.poly('head', 'Head / ear tuft', [[cx - 150, top + 66], [cx - 196, top - 44], [cx - 84, top + 18]], pal.shade);
  c.poly('head', 'Head / ear tuft', [[cx + 150, top + 66], [cx + 196, top - 44], [cx + 84, top + 18]], pal.shade);
  c.shape('body', 'Body', [
    [cx, top], [cx + 190, top + 90], [cx + 205, top + 330], [cx + 110, groundY - 52],
    [cx - 110, groundY - 52], [cx - 205, top + 330], [cx - 190, top + 90],
  ], pal.body);
  c.oval('body', 'Body / belly', cx, top + 330, 122, 158, pal.light);
  for (let i = 0; i < 3; i++)
    c.line('pattern', 'Pattern / belly scallop', [[cx - 66, top + 268 + i * 58], [cx, top + 300 + i * 58], [cx + 66, top + 268 + i * 58]], pal.shade, 7);
  c.shape('wing', 'Wing', [[cx - 196, top + 180], [cx - 128, top + 220], [cx - 140, groundY - 90], [cx - 210, top + 380]], pal.shade);
  c.shape('wing', 'Wing', [[cx + 196, top + 180], [cx + 128, top + 220], [cx + 140, groundY - 90], [cx + 210, top + 380]], pal.shade);
  c.oval('head', 'Head / face disc', cx - 76, top + 128, 84, 92, pal.light);
  c.oval('head', 'Head / face disc', cx + 76, top + 128, 84, 92, pal.light);
  c.eye(cx - 76, top + 122, 27, c.plan.mood === 'sleepy', 'Head / eye');
  c.eye(cx + 76, top + 122, 27, c.plan.mood === 'sleepy', 'Head / eye');
  c.poly('head', 'Head / beak', [[cx - 24, top + 168], [cx + 24, top + 168], [cx, top + 208]], pal.accent);
  c.shape('tail', 'Tail', [[cx - 70, groundY - 96], [cx + 70, groundY - 96], [cx + 44, groundY - 30], [cx - 44, groundY - 30]], pal.shade);
  for (const dx of [-64, 64]) for (let t = -1; t <= 1; t++)
    c.line('legs', 'Legs / toe', [[cx + dx, groundY - 44], [cx + dx + t * 30, groundY - 18]], pal.accent, 10);
  drawAccessories(c, cx - 60, top + 226, cx, top + 128, 92, true);
}

/* ---------------- Aquatic & small creatures ------------------------ */

function drawAquatic(c: BrainCanvas, spec: AquaticSpec) {
  const pal = c.pal, plan = c.plan;
  const groundY = plan.pose === 'swimming' ? GROUND - 120 : GROUND;
  c.shadow(500, GROUND + 8, 560);
  switch (spec.kind) {
    case 'frog': {
      const cx = 500, cy = groundY - 190;
      c.shape('fins-legs', 'Fins and legs / hind leg', [[cx - 190, cy + 60], [cx - 300, cy + 150], [cx - 268, groundY - 20], [cx - 150, groundY - 24]], pal.shade);
      c.shape('fins-legs', 'Fins and legs / hind leg', [[cx + 190, cy + 60], [cx + 300, cy + 150], [cx + 268, groundY - 20], [cx + 150, groundY - 24]], pal.shade);
      c.oval('body', 'Body', cx, cy, 225, 175, pal.body);
      c.oval('body', 'Body / belly', cx, cy + 72, 140, 104, pal.accent);
      c.limb('fins-legs', 'Fins and legs / front leg', [[cx - 120, cy + 110], [cx - 150, groundY - 22]], [40, 32], pal.body);
      c.limb('fins-legs', 'Fins and legs / front leg', [[cx + 120, cy + 110], [cx + 150, groundY - 22]], [40, 32], pal.body);
      for (const dx of [-108, 108]) {
        c.oval('head', 'Head / eye bump', cx + dx, cy - 158, 56, 56, pal.body);
        c.oval('head', 'Head / eye white', cx + dx, cy - 162, 40, 40, '#ffffff');
        c.eye(cx + dx, cy - 160, 19, plan.mood === 'sleepy', 'Head / eye');
      }
      c.line('head', 'Head / smile', [[cx - 104, cy - 42], [cx, cy + 6], [cx + 104, cy - 42]], pal.ink, 8);
      c.oval('head', 'Head / cheek', cx - 152, cy - 22, 30, 18, '#f0a8a0', 0.6);
      c.oval('head', 'Head / cheek', cx + 152, cy - 22, 30, 18, '#f0a8a0', 0.6);
      c.oval('pattern', 'Pattern / spot', cx - 168, cy - 84, 26, 18, pal.shade, 0.8);
      c.oval('pattern', 'Pattern / spot', cx + 176, cy - 70, 20, 15, pal.shade, 0.8);
      break;
    }
    case 'turtle': {
      const cx = 460, cy = groundY - 210;
      c.limb('fins-legs', 'Fins and legs / tail', [[cx - 250, cy + 90], [cx - 330, cy + 140]], [36, 18], pal.body);
      for (const dx of [-160, 150]) {
        c.limb('fins-legs', 'Fins and legs / leg', [[cx + dx, cy + 130], [cx + dx + 12, groundY - 24]], [62, 48], pal.body);
        c.oval('fins-legs', 'Fins and legs / foot', cx + dx + 30, groundY - 20, 48, 20, pal.body);
      }
      c.limb('head', 'Head / neck', [[cx + 230, cy + 60], [cx + 316, cy + 6]], [64, 52], pal.body);
      c.shape('body', 'Body / shell', [
        [cx - 270, cy + 130], [cx - 250, cy - 60], [cx - 110, cy - 190], [cx + 90, cy - 200],
        [cx + 240, cy - 90], [cx + 268, cy + 130],
      ], pal.accent);
      c.shape('pattern', 'Pattern / shell plate', [
        [cx - 120, cy - 120], [cx + 30, cy - 150], [cx + 120, cy - 60], [cx + 60, cy + 60], [cx - 80, cy + 60], [cx - 150, cy - 30],
      ], pal.body);
      c.oval('pattern', 'Pattern / shell plate', cx - 196, cy + 30, 52, 66, pal.body, 0.9);
      c.oval('pattern', 'Pattern / shell plate', cx + 196, cy + 26, 48, 62, pal.body, 0.9);
      c.shape('body', 'Body / shell rim', [[cx - 278, cy + 118], [cx + 276, cy + 118], [cx + 252, cy + 168], [cx - 252, cy + 168]], pal.detail);
      c.oval('head', 'Head', cx + 352, cy - 8, 58, 50, pal.body);
      c.eye(cx + 372, cy - 24, 12, plan.mood === 'sleepy');
      c.line('head', 'Head / smile', [[cx + 366, cy + 16], [cx + 398, cy + 8]], pal.ink, 6);
      c.oval('head', 'Head / cheek', cx + 330, cy + 14, 20, 12, '#f0a8a0', 0.6);
      break;
    }
    case 'octopus': {
      const cx = 500, cy = groundY - 330;
      for (let i = 0; i < 8; i++) {
        const t = i / 7, sx = cx - 210 + t * 420, sway = (i % 2 ? 46 : -46);
        c.limb('fins-legs', 'Fins and legs / tentacle',
          [[sx, cy + 150], [sx + sway, cy + 300], [sx - sway * 0.6, groundY - 30]], [72, 58, 36], i % 2 ? pal.shade : pal.body);
        c.oval('pattern', 'Pattern / sucker', sx + sway * 0.7, cy + 286, 13, 13, pal.light, 0.9);
      }
      c.shape('body', 'Body', [
        [cx, cy - 230], [cx + 190, cy - 130], [cx + 215, cy + 90], [cx + 120, cy + 185],
        [cx - 120, cy + 185], [cx - 215, cy + 90], [cx - 190, cy - 130],
      ], pal.body);
      c.oval('pattern', 'Pattern / spot', cx - 118, cy - 120, 30, 22, pal.accent, 0.75);
      c.oval('pattern', 'Pattern / spot', cx + 132, cy - 84, 22, 17, pal.accent, 0.75);
      c.oval('pattern', 'Pattern / spot', cx + 40, cy - 178, 18, 14, pal.accent, 0.75);
      c.eye(cx - 72, cy + 6, 24, plan.mood === 'sleepy', 'Head / eye');
      c.eye(cx + 72, cy + 6, 24, plan.mood === 'sleepy', 'Head / eye');
      c.line('head', 'Head / smile', [[cx - 42, cy + 66], [cx, cy + 96], [cx + 42, cy + 66]], pal.ink, 8);
      c.oval('head', 'Head / cheek', cx - 138, cy + 58, 30, 18, '#f0a8a0', 0.65);
      c.oval('head', 'Head / cheek', cx + 138, cy + 58, 30, 18, '#f0a8a0', 0.65);
      break;
    }
    case 'crab': {
      const cx = 500, cy = groundY - 220;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++)
          c.limb('fins-legs', 'Fins and legs / walking leg',
            [[cx + s * 190, cy + 40 + i * 34], [cx + s * 320, cy + 90 + i * 44], [cx + s * 372, groundY - 18]], [34, 26, 18], pal.shade);
        c.limb('fins-legs', 'Fins and legs / claw arm', [[cx + s * 170, cy - 40], [cx + s * 300, cy - 150]], [52, 44], pal.body);
        c.shape('head', 'Head / claw', [
          [cx + s * 286, cy - 132], [cx + s * 372, cy - 300], [cx + s * 398, cy - 196],
          [cx + s * 452, cy - 238], [cx + s * 430, cy - 118], [cx + s * 336, cy - 78],
        ], pal.body);
      }
      c.oval('body', 'Body / shell', cx, cy, 235, 145, pal.body);
      c.oval('body', 'Body / belly', cx, cy + 58, 150, 82, pal.accent, 0.9);
      for (const dx of [-58, 58]) {
        c.limb('head', 'Head / eye stalk', [[cx + dx, cy - 110], [cx + dx, cy - 196]], [22, 20], pal.body);
        c.oval('head', 'Head / eye white', cx + dx, cy - 212, 34, 34, '#ffffff');
        c.eye(cx + dx, cy - 210, 16, plan.mood === 'sleepy', 'Head / eye');
      }
      c.line('head', 'Head / smile', [[cx - 44, cy - 18], [cx, cy + 12], [cx + 44, cy - 18]], pal.ink, 8);
      c.oval('head', 'Head / cheek', cx - 128, cy - 6, 28, 17, '#f0a8a0', 0.6);
      c.oval('head', 'Head / cheek', cx + 128, cy - 6, 28, 17, '#f0a8a0', 0.6);
      break;
    }
    case 'snail': {
      const cy = groundY - 60;
      c.shape('body', 'Body / foot', [
        [190, cy], [300, cy - 96], [560, cy - 104], [760, cy - 120], [812, cy - 52], [790, cy + 6], [240, cy + 10],
      ], pal.body);
      c.oval('body', 'Body / shell', 420, cy - 250, 215, 205, pal.accent);
      c.oval('pattern', 'Pattern / shell ring', 420, cy - 250, 152, 144, pal.shade, 0.85);
      c.oval('pattern', 'Pattern / shell ring', 420, cy - 250, 96, 90, pal.accent);
      c.oval('pattern', 'Pattern / shell ring', 420, cy - 250, 48, 44, pal.shade, 0.9);
      c.oval('pattern', 'Pattern / shell centre', 420, cy - 250, 20, 19, pal.light);
      for (const dx of [-36, 40]) {
        c.limb('head', 'Head / eye stalk', [[742 + dx * 0.4, cy - 104], [756 + dx, cy - 238]], [20, 16], pal.body);
        c.oval('head', 'Head / eye white', 758 + dx, cy - 256, 27, 27, '#ffffff');
        c.eye(758 + dx, cy - 254, 13, plan.mood === 'sleepy', 'Head / eye');
      }
      c.line('head', 'Head / smile', [[748, cy - 58], [782, cy - 44]], pal.ink, 7);
      c.oval('head', 'Head / cheek', 724, cy - 48, 24, 14, '#f0a8a0', 0.6);
      break;
    }
    case 'jellyfish': {
      const cx = 500, cy = groundY - 470;
      for (let i = 0; i < 7; i++) {
        const t = i / 6, sx = cx - 190 + t * 380, sway = i % 2 ? 52 : -52;
        c.line('fins-legs', 'Fins and legs / tentacle',
          [[sx, cy + 120], [sx + sway, cy + 280], [sx - sway, cy + 420], [sx + sway * 0.5, groundY - 40]],
          i % 2 ? pal.accent : pal.shade, 13);
      }
      for (let i = 0; i < 3; i++) {
        const sx = cx - 70 + i * 70;
        c.limb('fins-legs', 'Fins and legs / oral arm', [[sx, cy + 110], [sx + (i - 1) * 40, cy + 300], [sx, cy + 430]], [44, 36, 22], pal.accent);
      }
      c.shape('body', 'Body / dome', [
        [cx - 235, cy + 130], [cx - 225, cy - 60], [cx - 110, cy - 190], [cx + 110, cy - 190],
        [cx + 225, cy - 60], [cx + 235, cy + 130], [cx + 150, cy + 84], [cx + 60, cy + 132],
        [cx - 40, cy + 84], [cx - 150, cy + 132],
      ], pal.body, 0.85, 0.92);
      c.oval('pattern', 'Pattern / spot', cx - 118, cy - 70, 30, 22, pal.light, 0.8);
      c.oval('pattern', 'Pattern / spot', cx + 96, cy - 118, 22, 17, pal.light, 0.8);
      c.eye(cx - 62, cy + 8, 17, plan.mood === 'sleepy', 'Head / eye');
      c.eye(cx + 62, cy + 8, 17, plan.mood === 'sleepy', 'Head / eye');
      c.line('head', 'Head / smile', [[cx - 34, cy + 52], [cx, cy + 76], [cx + 34, cy + 52]], pal.ink, 7);
      break;
    }
    case 'seahorse': {
      const cx = 500, cy = groundY - 430;
      c.shape('fins-legs', 'Fins and legs / dorsal fin', [[cx - 120, cy + 90], [cx - 250, cy + 30], [cx - 238, cy + 190], [cx - 120, cy + 220]], pal.accent, 0.9, 0.9);
      c.shape('body', 'Body', [
        [cx + 40, cy - 190], [cx + 130, cy - 90], [cx + 150, cy + 90], [cx + 96, cy + 280],
        [cx + 170, cy + 400], [cx + 96, cy + 478], [cx - 6, cy + 430], [cx + 30, cy + 340],
        [cx - 70, cy + 300], [cx - 130, cy + 120], [cx - 110, cy - 80], [cx - 40, cy - 180],
      ], pal.body);
      for (let i = 0; i < 5; i++)
        c.line('pattern', 'Pattern / belly ridge', [[cx - 96 + i * 8, cy - 30 + i * 74], [cx + 96, cy - 6 + i * 74]], pal.shade, 8);
      c.shape('head', 'Head / snout', [[cx + 66, cy - 196], [cx + 216, cy - 176], [cx + 222, cy - 128], [cx + 84, cy - 116]], pal.body);
      c.oval('head', 'Head / coronet', cx + 6, cy - 232, 34, 30, pal.accent);
      c.oval('head', 'Head / coronet', cx + 52, cy - 248, 24, 24, pal.accent);
      c.eye(cx + 62, cy - 168, 16, plan.mood === 'sleepy');
      c.oval('head', 'Head / cheek', cx + 30, cy - 118, 24, 15, '#f0a8a0', 0.6);
      c.shape('fins-legs', 'Fins and legs / pectoral fin', [[cx - 66, cy - 130], [cx - 176, cy - 190], [cx - 150, cy - 70]], pal.accent, 0.9, 0.9);
      break;
    }
    case 'crocodile': {
      const cy = groundY - 190;
      // Tail tapering behind with ridge scutes.
      c.shape('fins-legs', 'Fins and legs / tail', [
        [330, cy - 60], [150, cy - 6], [64, cy + 66], [170, cy + 96], [340, cy + 84],
      ], pal.body);
      for (let i = 0; i < 5; i++)
        c.poly('pattern', 'Pattern / tail scute', [[300 - i * 52, cy - 52 + i * 16], [272 - i * 52, cy - 96 + i * 16], [246 - i * 52, cy - 40 + i * 16]], pal.shade);
      // Short splayed legs.
      for (const lx of [420, 700]) {
        c.limb('fins-legs', 'Fins and legs / leg', [[lx, cy + 70], [lx - 26, groundY - 26]], [64, 46], pal.shade);
        c.oval('fins-legs', 'Fins and legs / foot', lx + 6, groundY - 20, 52, 20, pal.shade);
        for (let t = 0; t < 3; t++) c.line('fins-legs', 'Fins and legs / toe', [[lx + 34, groundY - 24], [lx + 66, groundY - 30 + t * 12]], pal.detail, 8);
      }
      // Long low body + pale belly.
      c.shape('body', 'Body', [
        [300, cy - 84], [520, cy - 122], [760, cy - 92], [830, cy - 20], [790, cy + 76],
        [520, cy + 104], [340, cy + 84],
      ], pal.body);
      c.shape('body', 'Body / belly', [[380, cy + 52], [640, cy + 40], [790, cy + 66], [760, cy + 96], [460, cy + 104]], pal.accent, 0.9, 0.95);
      for (let i = 0; i < 6; i++)
        c.poly('pattern', 'Pattern / back scute', [[372 + i * 66, cy - 96], [402 + i * 66, cy - 140], [432 + i * 66, cy - 92]], pal.shade);
      for (const [dx, dy] of [[470, -30], [580, -52], [660, -16], [520, 8]] as Pt[])
        c.oval('pattern', 'Pattern / spot', dx, cy + dy, 30, 20, pal.shade, 0.7);
      // Long snout, toothy grin, raised eyes + nostrils.
      c.shape('head', 'Head / snout', [
        [760, cy - 92], [918, cy - 52], [936, cy + 6], [896, cy + 52], [770, cy + 56],
      ], pal.body);
      c.shape('head', 'Head / jaw', [[776, cy + 30], [920, cy + 22], [896, cy + 62], [790, cy + 66]], pal.accent);
      for (let i = 0; i < 6; i++)
        c.poly('head', 'Head / tooth', [[796 + i * 22, cy + 26], [806 + i * 22, cy + 52], [816 + i * 22, cy + 24]], '#ffffff');
      c.oval('head', 'Head / eye bump', 742, cy - 104, 40, 34, pal.body);
      c.oval('head', 'Head / eye white', 746, cy - 110, 27, 27, '#ffffff');
      c.eye(748, cy - 108, 14, plan.mood === 'sleepy');
      c.oval('head', 'Head / nostril bump', 896, cy - 56, 26, 20, pal.body);
      c.oval('head', 'Head / nostril', 900, cy - 60, 8, 8, pal.ink);
      c.oval('head', 'Head / cheek', 720, cy - 30, 26, 16, '#f0a8a0', 0.55);
      break;
    }
    case 'platypus': {
      // Low sleek body, broad flat bill, paddle tail, webbed feet,
      // reeds at the bank (round 8). Swimming (round 9): the body
      // rides in a water plane, feet paddle behind, ripples spread
      // from the bill — never standing on the bank.
      const swimming = plan.pose === 'swimming';
      const cy = groundY - (swimming ? 150 : 200);
      if (swimming) {
        c.shape('pattern', 'Pattern / water', [
          [40, groundY - 118], [330, groundY - 148], [680, groundY - 140], [960, groundY - 110],
          [960, groundY + 6], [40, groundY + 6],
        ], '#7fb8d8', 0.9, 0.92);
        c.shape('pattern', 'Pattern / water shade', [
          [40, groundY - 52], [420, groundY - 76], [960, groundY - 44], [960, groundY + 6], [40, groundY + 6],
        ], '#5a93b8', 0.9, 0.8);
      } else {
        for (const rx of [118, 158])
          c.limb('pattern', 'Pattern / reed', [[rx, groundY], [rx + (rx < 500 ? -22 : 22), groundY - 210]], [18, 10], '#4d9161');
        c.oval('pattern', 'Pattern / reed head', 140, groundY - 224, 17, 40, '#8a5f3d');
      }
      // Beaver paddle tail dragging behind.
      c.shape('fins-legs', 'Fins and legs / paddle tail', [
        [330, cy - 30], [150, cy + 30], [92, cy + 118], [196, cy + 158], [350, cy + 108],
      ], pal.shade);
      for (let i = 0; i < 3; i++)
        c.line('pattern', 'Pattern / tail hatch', [[150 + i * 62, cy + 52 + i * 6], [196 + i * 62, cy + 128]], pal.detail, 7);
      // Short legs, webbed feet splayed — paddling behind when swimming.
      for (const lx of [420, 668]) {
        if (swimming) {
          c.limb('fins-legs', 'Fins and legs / paddling leg', [[lx, cy + 84], [lx - 96, groundY - 66]], [52, 40], pal.shade);
          c.shape('fins-legs', 'Fins and legs / webbed foot', [
            [lx - 150, groundY - 92], [lx - 62, groundY - 76], [lx - 52, groundY - 34], [lx - 138, groundY - 30],
          ], pal.detail);
        } else {
          c.limb('fins-legs', 'Fins and legs / leg', [[lx, cy + 96], [lx - 10, groundY - 34]], [58, 44], pal.shade);
          c.shape('fins-legs', 'Fins and legs / webbed foot', [
            [lx - 34, groundY - 40], [lx + 74, groundY - 30], [lx + 88, groundY - 8], [lx - 22, groundY - 8],
          ], pal.detail);
          for (const dx of [6, 36, 64])
            c.line('fins-legs', 'Fins and legs / toe', [[lx + dx, groundY - 30], [lx + dx + 8, groundY - 10]], pal.light, 6);
        }
      }
      // Sleek body + pale belly.
      c.shape('body', 'Body', [
        [300, cy - 44], [430, cy - 118], [660, cy - 112], [776, cy - 40],
        [760, cy + 84], [520, cy + 128], [348, cy + 96],
      ], pal.body);
      c.shape('body', 'Body / belly', [[400, cy + 62], [640, cy + 52], [750, cy + 80], [700, cy + 118], [460, cy + 122]], pal.light, 0.9, 0.9);
      c.shape('pattern', 'Pattern / back shade', [
        [430, cy - 118], [660, cy - 112], [730, cy - 66], [560, cy - 52], [420, cy - 66],
      ], pal.shade, 0.9, 0.55);
      // Head merging into the broad flat grey bill.
      c.oval('head', 'Head', 736, cy - 42, 92, 76, pal.body);
      c.shape('head', 'Head / bill', [
        [788, cy - 84], [918, cy - 66], [946, cy - 18], [916, cy + 30],
        [800, cy + 34], [764, cy - 20],
      ], pal.accent);
      c.line('head', 'Head / bill seam', [[786, cy - 8], [930, cy - 12]], pal.detail, 8);
      c.oval('head', 'Head / nostril', 896, cy - 44, 13, 9, pal.ink);
      c.oval('head', 'Head / nostril', 862, cy - 50, 11, 8, pal.ink);
      c.eye(742, cy - 66, 13, plan.mood === 'sleepy');
      c.oval('head', 'Head / ear hole', 688, cy - 52, 10, 10, pal.detail);
      c.oval('head', 'Head / cheek', 706, cy - 6, 24, 15, '#f0a8a0', 0.5);
      if (swimming) {
        // Bow ripple at the bill + wake behind the paddle tail.
        for (const [x0, y0, x1] of [[820, -104, 958], [120, -40, 380], [360, -26, 640]] as [number, number, number][])
          c.line('pattern', 'Pattern / ripple', [[x0, groundY + y0], [(x0 + x1) / 2, groundY + y0 - 20], [x1, groundY + y0]], '#ffffff', 9);
        for (const [dx, dy] of [[880, -150], [918, -178], [846, -186]] as [number, number][])
          c.oval('pattern', 'Pattern / splash drop', dx, groundY + dy, 13, 17, '#bfe0ea');
      }
      break;
    }
    case 'walrus': {
      // Round 10 eye-check: swimming is a SIDE profile half-sunk in
      // water — back and head above the line, tusks dipping in,
      // front flipper mid-stroke, wake behind. (It was the hauled-
      // out front pose sitting on a blue floe.)
      if (plan.pose === 'swimming') {
        const wy = groundY - 190;
        c.shape('pattern', 'Pattern / water', [
          [40, wy + 30], [300, wy - 6], [700, wy - 6], [960, wy + 30], [960, groundY + 6], [40, groundY + 6],
        ], '#7fb8d8');
        c.shape('pattern', 'Pattern / water deep', [
          [40, wy + 120], [360, wy + 92], [720, wy + 96], [960, wy + 124], [960, groundY + 6], [40, groundY + 6],
        ], '#5a9ec4', 0.9, 0.85);
        // Hind flippers fanned at the surface behind.
        c.shape('fins-legs', 'Fins and legs / hind flipper', [
          [196, wy - 30], [86, wy - 108], [64, wy - 18], [150, wy + 34],
        ], pal.shade);
        // Enormous body, back arched out of the water.
        c.shape('body', 'Body', [
          [150, wy + 44], [220, wy - 168], [470, wy - 238], [700, wy - 196],
          [806, wy - 66], [760, wy + 66], [420, wy + 96], [220, wy + 84],
        ], pal.body);
        for (let i = 0; i < 3; i++)
          c.line('pattern', 'Pattern / wrinkle', [
            [300 + i * 90, wy - 150 + i * 16], [360 + i * 90, wy - 60 + i * 22], [330 + i * 90, wy + 30],
          ], pal.shade, 9);
        // Front flipper mid-stroke, splashing.
        c.shape('fins-legs', 'Fins and legs / front flipper', [
          [560, wy - 40], [700, wy + 66], [636, wy + 128], [520, wy + 44],
        ], pal.shade);
        for (const [dx, dy] of [[716, 30], [756, 66], [690, 96]] as [number, number][])
          c.oval('pattern', 'Pattern / splash drop', dx, wy + dy, 14, 18, '#dceef5');
        // Head at the front: square muzzle, tusks down into water.
        const hx = 786, hy = wy - 150;
        c.oval('head', 'Head', hx, hy, 104, 92, pal.body);
        c.shape('head', 'Head / muzzle', [
          [hx + 18, hy - 34], [hx + 118, hy - 22], [hx + 122, hy + 66], [hx + 24, hy + 82],
        ], pal.light);
        for (const dx of [52, 92])
          c.shape('head', 'Head / tusk', [
            [hx + dx - 13, hy + 62], [hx + dx + 13, hy + 62], [hx + dx + 4, hy + 196], [hx + dx - 6, hy + 196],
          ], pal.accent);
        c.oval('head', 'Head / nose', hx + 96, hy - 16, 26, 18, pal.detail);
        c.eye(hx + 34, hy - 44, 13, plan.mood === 'sleepy');
        for (let w = 0; w < 4; w++)
          c.line('head', 'Head / whisker', [[hx + 74, hy + 8 + w * 16], [hx + 168, hy - 6 + w * 24]], '#f6f2e6', 6);
        c.line('head', 'Head / mouth', [[hx + 52, hy + 58], [hx + 108, hy + 50]], pal.ink, 8);
        // Wake + ripples.
        for (const [x0, y0, x1] of [[90, 66, 330], [380, 104, 620], [660, 150, 900]] as [number, number, number][])
          c.line('pattern', 'Pattern / ripple', [[x0, wy + y0], [(x0 + x1) / 2, wy + y0 - 20], [x1, wy + y0]], '#ffffff', 9);
        break;
      }
      // Round 9: hauled out on ice, front three-quarter — the
      // whiskered muzzle and two long tusks carry the subject.
      const swimming = false;
      const cy = groundY - (swimming ? 250 : 230);
      // Ice floe (or water line when swimming).
      c.shape('pattern', swimming ? 'Pattern / water' : 'Pattern / ice floe', [
        [70, groundY - 66], [300, groundY - 104], [700, groundY - 104], [930, groundY - 60],
        [880, groundY - 4], [140, groundY - 4],
      ], swimming ? '#7fb8d8' : '#dceef5');
      if (!swimming)
        c.line('pattern', 'Pattern / ice crack', [[240, groundY - 40], [420, groundY - 58], [640, groundY - 36]], '#a8d0e4', 8);
      // Hind flippers fanned behind the body.
      for (const sgn of [-1, 1])
        c.shape('fins-legs', 'Fins and legs / hind flipper', [
          [500 + sgn * 130, cy + 190], [500 + sgn * 320, groundY - 96],
          [500 + sgn * 372, groundY - 40], [500 + sgn * 180, groundY - 52],
        ], pal.shade);
      // Enormous wrinkled body.
      c.shape('body', 'Body', [
        [500, cy - 190], [716, cy - 120], [776, cy + 90], [640, groundY - 78],
        [360, groundY - 78], [224, cy + 90], [284, cy - 120],
      ], pal.body);
      c.oval('body', 'Body / belly', 500, cy + 118, 196, 128, pal.light, 0.75);
      for (let i = 0; i < 3; i++)
        c.line('pattern', 'Pattern / wrinkle', [
          [330 + i * 26, cy - 40 + i * 64], [500, cy - 6 + i * 64], [670 - i * 26, cy - 40 + i * 64],
        ], pal.shade, 9);
      // Front flippers planted either side.
      for (const sgn of [-1, 1]) {
        c.shape('fins-legs', 'Fins and legs / front flipper', [
          [500 + sgn * 210, cy + 60], [500 + sgn * 330, groundY - 120],
          [500 + sgn * 356, groundY - 44], [500 + sgn * 216, groundY - 60],
        ], pal.shade);
        for (let t = 0; t < 3; t++)
          c.line('fins-legs', 'Fins and legs / flipper toe', [
            [500 + sgn * (300 + t * 18), groundY - 62], [500 + sgn * (330 + t * 16), groundY - 40],
          ], pal.detail, 7);
      }
      // Head: square whiskered muzzle, tusks straight down.
      c.oval('head', 'Head', 500, cy - 178, 138, 116, pal.body);
      c.shape('head', 'Head / muzzle', [
        [408, cy - 196], [592, cy - 196], [612, cy - 84], [388, cy - 84],
      ], pal.light);
      for (const sgn of [-1, 1]) {
        c.shape('head', 'Head / tusk', [
          [500 + sgn * 52 - 17, cy - 96], [500 + sgn * 52 + 17, cy - 96],
          [500 + sgn * 46, cy + 96], [500 + sgn * 38, cy + 96],
        ], pal.accent);
        c.eye(500 + sgn * 74, cy - 232, 13, plan.mood === 'sleepy');
        for (let w = 0; w < 4; w++)
          c.line('head', 'Head / whisker', [
            [500 + sgn * 30, cy - 150 + w * 18], [500 + sgn * (128 + w * 10), cy - 168 + w * 26],
          ], '#f6f2e6', 6);
      }
      c.oval('head', 'Head / nose', 500, cy - 188, 40, 24, pal.detail);
      c.line('head', 'Head / mouth', [[452, cy - 104], [500, cy - 90], [548, cy - 104]], pal.ink, 8);
      if (swimming)
        for (const [dx, dy] of [[-330, 30], [330, 30], [-250, 74], [250, 74]] as [number, number][])
          c.line('pattern', 'Pattern / ripple', [[500 + dx - 56, groundY + dy - 120], [500 + dx, groundY + dy - 138], [500 + dx + 56, groundY + dy - 120]], '#ffffff', 9);
      break;
    }
    case 'axolotl': {
      // Round 13: pink salamander, feathery external gills.
      const cy = groundY - 300;
      // Weed + bubbles.
      for (const wx of [120, 180, 830, 890])
        c.limb('pattern', 'Pattern / weed', [[wx, groundY], [wx - 26, groundY - 190], [wx + 14, groundY - 330]], [20, 15, 9], '#4d9161');
      for (const [bx2, by2, br] of [[760, -330, 16], [816, -400, 12], [712, -430, 10]] as [number, number, number][])
        c.oval('pattern', 'Pattern / bubble', bx2, cy + by2 + 300, br, br, '#bfe0ea', 0.75);
      // Tail with translucent fin fringe.
      c.shape('fins-legs', 'Fins and legs / tail fin', [
        [330, cy - 90], [130, cy - 150], [84, cy - 10], [140, cy + 150], [330, cy + 90],
      ], pal.accent, 0.9, 0.55);
      c.limb('fins-legs', 'Fins and legs / tail', [[360, cy], [190, cy + 6], [104, cy + 2]], [74, 52, 30], pal.body);
      // Small limbs with toes.
      for (const [lx, ly] of [[430, 108], [640, 112]] as [number, number][]) {
        c.limb('fins-legs', 'Fins and legs / leg', [[lx, cy + ly - 40], [lx - 16, cy + ly + 96]], [44, 34], pal.body);
        for (let t = 0; t < 3; t++)
          c.line('fins-legs', 'Fins and legs / toe', [[lx - 16, cy + ly + 96], [lx + 8 + t * 22, cy + ly + 122]], pal.detail, 8);
      }
      // Slim body + wide flat head.
      c.shape('body', 'Body', [
        [300, cy - 96], [520, cy - 128], [700, cy - 96], [760, cy], [690, cy + 104], [480, cy + 128], [320, cy + 88],
      ], pal.body);
      c.shape('body', 'Body / belly', [[380, cy + 62], [580, cy + 88], [700, cy + 58], [690, cy + 104], [480, cy + 128], [380, cy + 104]], pal.light, 0.9, 0.9);
      for (const [mx, my, mr] of [[440, -60, 24], [560, -84, 19], [370, -10, 17]] as [number, number, number][])
        c.oval('pattern', 'Pattern / spot', mx, cy + my, mr, mr * 0.7, pal.accent, 0.6);
      // Round 15: gills are layered PLUME shapes fanning up and
      // back from behind the head (round 14 read as scratchy
      // caterpillar strips lying on the body). Three stalks, each
      // three overlapping teardrop plumes in two pink layers with
      // pale tips; drawn before the head so bases tuck behind it.
      const swim = plan.pose === 'swimming';
      const plume = (bx2: number, by2: number, ang: number, len: number, wid: number, fill: string, name: string) => {
        const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
        const mx = bx2 + dx * len * 0.52, my = by2 + dy * len * 0.52;
        c.shape('head', name, [
          [bx2, by2], [mx + px * wid, my + py * wid],
          [bx2 + dx * len, by2 + dy * len], [mx - px * wid, my - py * wid],
        ], fill, 0.9, 0.96);
        return [bx2 + dx * len, by2 + dy * len] as Pt;
      };
      for (let i = 0; i < 3; i++) {
        const gx = 652, gy = cy - 78 + i * 66, sweep = swim ? 0.34 : 0;
        const baseAng = -2.72 + i * 0.44 + sweep;
        for (let f = 0; f < 3; f++) {
          const ang = baseAng + (f - 1) * 0.32, len = 268 - f * 34 - i * 14;
          const tip = plume(gx, gy, ang, len, 48 - f * 7, pal.accent, 'Head / gill plume');
          plume(gx + Math.cos(ang) * 26, gy + Math.sin(ang) * 26, ang, len * 0.68, 22 - f * 3, pal.light, 'Head / gill plume inner');
          c.oval('head', 'Head / gill feather tip', tip[0], tip[1], 17, 14, pal.light, 0.95);
        }
        c.limb('head', 'Head / gill stalk', [[gx + 30, gy + 8], [gx - 26, gy - 18]], [40, 34], pal.accent);
      }
      c.oval('head', 'Head', 716, cy - 18, 128, 104, pal.body);
      if (swim) {
        for (const [rx, ry, rw] of [[210, 196, 240], [480, 232, 300], [760, 200, 220]] as [number, number, number][])
          c.line('pattern', 'Pattern / swim ripple', [[rx - rw / 2, cy + ry], [rx, cy + ry - 20], [rx + rw / 2, cy + ry]], '#7fc4d8', 11);
        for (const [dx, dy, r] of [[120, -40, 15], [76, -96, 12], [140, 60, 11]] as [number, number, number][])
          c.oval('pattern', 'Pattern / wake bubble', dx, cy + dy, r, r, '#bfe0ea', 0.85);
        c.line('pattern', 'Pattern / tail wave', [[300, cy - 150], [180, cy - 196], [84, cy - 150]], '#d96a8a', 10);
        c.line('pattern', 'Pattern / tail wave', [[300, cy + 150], [180, cy + 196], [84, cy + 150]], '#d96a8a', 10);
      }
      c.eye(756, cy - 52, 15, plan.mood === 'sleepy');
      c.line('head', 'Head / smile', [[736, cy + 30], [796, cy + 44], [838, cy + 22]], pal.ink, 8);
      c.oval('head', 'Head / cheek', 700, cy + 34, 30, 18, '#f0a8a0', 0.7);
      c.oval('head', 'Head / nostril', 826, cy - 6, 9, 7, pal.detail);
      break;
    }
    case 'narwhal': {
      // Round 13 breaching: whole body arched out of the water,
      // tusk high, splash crown where it left the sea.
      if (plan.pose === 'breaching') {
        const wy = groundY - 130;
        c.shape('pattern', 'Pattern / water', [
          [28, wy + 26], [320, wy - 8], [700, wy - 8], [972, wy + 26], [972, groundY + 40], [28, groundY + 40],
        ], '#7fb8d8');
        c.shape('pattern', 'Pattern / water deep', [
          [28, wy + 104], [360, wy + 78], [720, wy + 82], [972, wy + 108], [972, groundY + 40], [28, groundY + 40],
        ], '#5a9ec4', 0.9, 0.85);
        // Arched body nose-up, tail fluke still in the splash.
        c.shape('fins-legs', 'Fins and legs / tail fluke', [
          [252, wy - 96], [122, wy - 216], [150, wy - 82], [128, wy + 34], [262, wy - 28],
        ], pal.shade);
        c.shape('body', 'Body', [
          [216, wy - 60], [330, wy - 300], [540, wy - 470], [736, wy - 520], [852, wy - 430],
          [800, wy - 300], [580, wy - 196], [360, wy - 84],
        ], pal.body);
        c.shape('body', 'Body / belly', [
          [380, wy - 150], [580, wy - 262], [770, wy - 348], [800, wy - 300], [580, wy - 196], [400, wy - 104],
        ], pal.accent, 0.9, 0.95);
        for (const [mx, my, mr] of [[420, -330, 38], [550, -420, 32], [660, -470, 30], [480, -250, 25]] as [number, number, number][])
          c.oval('pattern', 'Pattern / mottling', mx, wy + my, mr, mr * 0.62, pal.detail, 0.5);
        c.shape('fins-legs', 'Fins and legs / flipper', [[560, wy - 230], [470, wy - 96], [596, wy - 140], [622, wy - 240]], pal.shade);
        c.shape('head', 'Head / spiral tusk', [
          [800, wy - 496], [972, wy - 716], [988, wy - 688], [842, wy - 438],
        ], '#f2e8d4');
        for (let i = 0; i < 7; i++) {
          const t = i / 7;
          c.line('head', 'Head / tusk spiral', [
            [820 + t * 140, wy - 484 - t * 196], [856 + t * 140, wy - 452 - t * 196],
          ], '#c9b896', 10);
        }
        c.eye(772, wy - 438, 15, plan.mood === 'sleepy');
        c.line('head', 'Head / smile', [[782, wy - 372], [846, wy - 398]], pal.ink, 7);
        c.oval('head', 'Head / cheek', 728, wy - 392, 24, 15, '#f0a8a0', 0.55);
        // Splash crown + falling drops + ripples.
        for (const [dx, dy, r] of [[190, -60, 26], [268, -110, 20], [120, -130, 17], [330, -70, 16], [660, -120, 15], [740, -70, 18]] as [number, number, number][])
          c.shape('pattern', 'Pattern / splash drop', [
            [dx, wy + dy - r * 1.6], [dx + r, wy + dy + r * 0.6], [dx, wy + dy + r], [dx - r, wy + dy + r * 0.6],
          ], '#cfeaf5');
        for (const [fx, fw] of [[220, 220], [560, 260], [840, 180]] as [number, number][])
          c.oval('pattern', 'Pattern / foam crown', fx, wy + 16, fw / 2, 24, '#ffffff', 0.92);
        for (const [rx, ry, rw] of [[200, 86, 240], [560, 118, 300], [850, 84, 190]] as [number, number, number][])
          c.line('pattern', 'Pattern / ripple', [[rx - rw / 2, wy + ry], [rx, wy + ry - 16], [rx + rw / 2, wy + ry]], '#ffffff', 10);
        break;
      }
      // Round 12: mottled rounded whale, NO dorsal fin, and one
      // enormous spiral tusk — the unicorn of the sea.
      const cy = groundY - 320;
      // Ice floes + bubbles.
      for (const [fx, fy, fw] of [[150, 150, 150], [820, 190, 170], [620, 96, 110]] as [number, number, number][])
        c.shape('pattern', 'Pattern / ice floe', [[fx - fw, groundY - fy], [fx - fw * 0.4, groundY - fy - 34], [fx + fw * 0.5, groundY - fy - 28], [fx + fw, groundY - fy], [fx + fw * 0.6, groundY - fy + 26], [fx - fw * 0.6, groundY - fy + 26]], '#e8f2f4', 0.9, 0.95);
      for (const [bx2, by2, br] of [[700, -210, 17], [756, -268, 13], [660, -292, 10]] as [number, number, number][])
        c.oval('pattern', 'Pattern / bubble', bx2, cy + by2, br, br, '#bfe0ea', 0.75);
      // Tail fluke with centre notch, small rounded flipper.
      c.shape('fins-legs', 'Fins and legs / tail fluke', [
        [238, cy - 24], [112, cy - 150], [142, cy - 18], [118, cy + 118], [240, cy + 48],
      ], pal.shade);
      // Rounded body, pale belly, mottling.
      c.shape('body', 'Body', [
        [206, cy - 6], [330, cy - 148], [580, cy - 168], [770, cy - 96], [852, cy + 2],
        [782, cy + 92], [540, cy + 148], [322, cy + 112],
      ], pal.body);
      c.shape('body', 'Body / belly', [
        [340, cy + 66], [560, cy + 104], [770, cy + 58], [782, cy + 92], [540, cy + 148], [340, cy + 112],
      ], pal.accent, 0.9, 0.95);
      for (const [mx, my, mr] of [[380, -96, 42], [500, -124, 34], [620, -92, 38], [450, -40, 28], [690, -48, 26], [300, -52, 26]] as [number, number, number][])
        c.oval('pattern', 'Pattern / mottling', mx, cy + my, mr, mr * 0.62, pal.detail, 0.5);
      c.shape('fins-legs', 'Fins and legs / flipper', [[540, cy + 92], [466, cy + 226], [586, cy + 188], [612, cy + 104]], pal.shade);
      // The tusk: long straight ivory spiral from the forehead.
      c.shape('head', 'Head / spiral tusk', [
        [784, cy - 88], [978, cy - 238], [990, cy - 208], [826, cy - 28],
      ], '#f2e8d4');
      for (let i = 0; i < 7; i++) {
        const t = i / 7;
        c.line('head', 'Head / tusk spiral', [
          [802 + t * 162, cy - 76 - t * 132], [840 + t * 162, cy - 44 - t * 132],
        ], '#c9b896', 10);
      }
      c.eye(748, cy - 40, 15, plan.mood === 'sleepy');
      c.line('head', 'Head / smile', [[764, cy + 34], [832, cy + 10]], pal.ink, 7);
      c.oval('head', 'Head / cheek', 706, cy + 10, 24, 15, '#f0a8a0', 0.55);
      break;
    }
    case 'seadragon': {
      // Round 15: leafy seadragon drifting upright like seaweed —
      // S body, tube snout, and leaf appendages everywhere.
      const drift = plan.pose === 'drifting' || plan.pose === 'swimming';
      // Seaweed fronds + bubbles behind.
      for (const wx of [110, 176, 838, 902])
        c.limb('pattern', 'Pattern / weed', [[wx, groundY], [wx - 30, groundY - 220], [wx + 16, groundY - 400]], [22, 16, 9], '#4d9161');
      for (const [bx2, by2, br] of [[742, -520, 15], [800, -600, 11], [700, -640, 9], [250, -560, 12]] as [number, number, number][])
        c.oval('pattern', 'Pattern / bubble', bx2, groundY + by2, br, br, '#bfe0ea', 0.75);
      // Leaf appendage: stem + layered leaf blade with a vein.
      const leaf = (lx: number, ly: number, angIn: number, len: number, fill: string) => {
        // Round 16: drifting sways every leaf the same way, like
        // weed in a current — the sway IS the drift.
        const ang = angIn + (drift ? 0.38 : 0);
        const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
        const mx = lx + dx * len * 0.55, my = ly + dy * len * 0.55;
        c.limb('pattern', 'Pattern / leaf stem', [[lx, ly], [mx, my]], [15, 9], pal.body);
        c.shape('pattern', 'Pattern / leaf appendage', [
          [mx - px * len * 0.20, my - py * len * 0.20], [lx + dx * len, ly + dy * len],
          [mx + px * len * 0.20, my + py * len * 0.20], [mx - dx * len * 0.12, my - dy * len * 0.12],
        ], fill, 0.9, 0.96);
        c.line('pattern', 'Pattern / leaf vein', [[mx, my], [lx + dx * len * 0.94, ly + dy * len * 0.94]], pal.detail, 5);
      };
      // Curled tail first (behind the belly), leaves along it.
      c.limb('fins-legs', 'Fins and legs / curled tail', [
        [472, groundY - 300], [420, groundY - 150], [500, groundY - 62], [606, groundY - 96], [600, groundY - 196], [516, groundY - 216],
      ], [58, 48, 38, 28, 20, 14], pal.body);
      leaf(448, groundY - 190, 2.7, 150, pal.accent);
      leaf(540, groundY - 84, 0.7, 132, '#93b85a');
      // S-curved body: belly swelling forward, back arching.
      c.shape('body', 'Body', [
        [556, groundY - 640], [470, groundY - 560], [448, groundY - 430], [486, groundY - 310],
        [560, groundY - 250], [616, groundY - 330], [612, groundY - 470], [606, groundY - 590],
      ], pal.body);
      c.shape('body', 'Body / belly', [
        [520, groundY - 520], [486, groundY - 400], [522, groundY - 300], [578, groundY - 330], [584, groundY - 480],
      ], pal.accent, 0.9, 0.55);
      // Body bands.
      for (let i = 0; i < 5; i++) {
        const by2 = groundY - 580 + i * 74;
        c.line('pattern', 'Pattern / body band', [[462 + (i % 2) * 14, by2], [540, by2 + 18], [610, by2]], pal.detail, 9);
      }
      // Dorsal + pectoral translucent fins fluttering.
      c.shape('fins-legs', 'Fins and legs / dorsal fin', [
        [462, groundY - 470], [356, groundY - 540], [368, groundY - 420], [452, groundY - 380],
      ], '#bfe0ea', 0.9, 0.65);
      c.shape('fins-legs', 'Fins and legs / pectoral fin', [
        [566, groundY - 596], [668, groundY - 656], [664, groundY - 556], [580, groundY - 536],
      ], '#bfe0ea', 0.9, 0.65);
      // Leaves sprouting from back, belly and neck.
      leaf(472, groundY - 540, 3.5, 168, pal.accent);
      leaf(458, groundY - 420, 3.9, 152, '#93b85a');
      leaf(600, groundY - 420, -0.5, 146, pal.accent);
      leaf(588, groundY - 300, 0.2, 128, '#93b85a');
      // Head: coronet, tube snout, cheek leaf.
      c.oval('head', 'Head', 584, groundY - 656, 76, 68, pal.body);
      c.limb('head', 'Head / tube snout', [[636, groundY - 640], [772, groundY - 612]], [40, 26], pal.body);
      c.oval('head', 'Head / mouth', 782, groundY - 610, 17, 15, pal.detail);
      for (const [dx, dy] of [[-38, -64], [-6, -82], [28, -66]] as [number, number][])
        c.shape('head', 'Head / coronet', [
          [584 + dx - 15, groundY - 700], [584 + dx, groundY - 700 + dy], [584 + dx + 15, groundY - 700],
        ], pal.accent);
      leaf(540, groundY - 690, -2.2, 138, pal.accent);
      leaf(616, groundY - 606, 0.9, 110, '#93b85a');
      c.eye(606, groundY - 672, 15, plan.mood === 'sleepy');
      c.oval('head', 'Head / cheek', 574, groundY - 626, 24, 15, '#f0a8a0', 0.55);
      if (drift) {
        for (const [rx, ry, rw] of [[240, 40, 220], [560, 66, 300], [820, 42, 180]] as [number, number, number][])
          c.line('pattern', 'Pattern / drift ripple', [[rx - rw / 2, groundY + ry], [rx, groundY + ry - 16], [rx + rw / 2, groundY + ry]], '#7fc4d8', 10);
        // Leaf-sway arcs + current lines trailing the leaves.
        for (const [sx2, sy2] of [[330, -560], [300, -400], [700, -480], [680, -300]] as [number, number][])
          c.line('pattern', 'Pattern / leaf sway', [[sx2 - 70, groundY + sy2], [sx2, groundY + sy2 - 34], [sx2 + 80, groundY + sy2 - 6]], '#93b85a', 9);
        for (const dy of [-640, -520, -360])
          c.line('pattern', 'Pattern / current line', [[96, groundY + dy], [240, groundY + dy - 18]], '#7fc4d8', 9);
      }
      break;
    }
    case 'cuttlefish': {
      // Round 16: broad flattened mantle, wavy fin fringe all
      // round, W-pupil eye, arms + two tentacles — never an
      // octopus dome.
      const drift = plan.pose === 'drifting' || plan.pose === 'swimming';
      const colourChange = plan.pose === 'colour-change';
      const jetting = plan.pose === 'jetting';
      const cy = groundY - 430;
      for (const wx of [100, 884])
        c.limb('pattern', 'Pattern / weed', [[wx, groundY], [wx - 24, groundY - 200], [wx + 14, groundY - 340]], [20, 14, 8], '#4d9161');
      for (const [bx2, by2, br] of [[796, -640, 14], [848, -560, 10], [168, -620, 11]] as [number, number, number][])
        c.oval('pattern', 'Pattern / bubble', bx2, groundY + by2, br, br, '#bfe0ea', 0.75);
      // Arms first (front, lower right): eight short + two long.
      for (let i = 0; i < 8; i++) {
        const t = i / 7, sx = 620 + t * 150, sway = (i % 2 ? 34 : -30) + (drift ? 26 : 0);
        c.limb('fins-legs', 'Fins and legs / arm',
          [[sx, cy + 150], [sx + sway, cy + 270], [sx - sway * 0.5, cy + 372]], [44, 34, 20], i % 2 ? pal.shade : pal.body);
      }
      for (const dx of [36, 104])
        c.limb('fins-legs', 'Fins and legs / tentacle',
          [[640 + dx, cy + 170], [700 + dx, cy + 330], [660 + dx, cy + 452]], [26, 20, 30], pal.accent);
      // Wavy fin fringe: scalloped band around the mantle edge.
      const fringe: Pt[] = [];
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2, wob = 1 + Math.sin(i * 2.4) * 0.10;
        fringe.push([470 + Math.cos(a) * 372 * wob, cy + Math.sin(a) * 228 * wob]);
      }
      c.shape('fins-legs', 'Fins and legs / fin fringe', fringe, pal.shade, 0.7, 0.95);
      // Flattened oval mantle, pointed at the rear (left).
      c.shape('body', 'Body', [
        [128, cy + 6], [300, cy - 178], [560, cy - 208], [760, cy - 120],
        [812, cy + 40], [720, cy + 176], [440, cy + 208], [240, cy + 142],
      ], pal.body);
      c.shape('body', 'Body / belly shade', [
        [300, cy + 96], [560, cy + 70], [760, cy + 110], [720, cy + 176], [440, cy + 208], [300, cy + 150],
      ], pal.shade, 0.9, 0.55);
      // White square patches + dark stripes over the back.
      for (const [px2, py2] of [[330, -120], [470, -150], [610, -118], [400, -52], [545, -66]] as [number, number][])
        c.poly('pattern', 'Pattern / white square', [[px2 - 30, cy + py2], [px2 + 30, cy + py2], [px2 + 26, cy + py2 + 40], [px2 - 26, cy + py2 + 40]], '#f6f2e6', 0.92);
      for (let i = 0; i < 4; i++)
        c.line('pattern', 'Pattern / back stripe', [[300 + i * 118, cy - 168 + (i % 2) * 26], [330 + i * 118, cy - 40]], pal.detail, 13);
      // Head at the front with the W-pupil eye.
      c.oval('head', 'Head', 736, cy + 66, 104, 96, pal.body);
      c.oval('head', 'Head / eye white', 752, cy + 44, 46, 46, '#ffffff');
      c.line('head', 'Head / W pupil', [[720, cy + 30], [738, cy + 58], [752, cy + 36], [766, cy + 58], [784, cy + 30]], pal.ink, 13);
      c.line('head', 'Head / smile', [[712, cy + 118], [752, cy + 138], [792, cy + 116]], pal.ink, 8);
      c.oval('head', 'Head / cheek', 676, cy + 104, 26, 16, '#f0a8a0', 0.6);
      if (drift)
        for (const dy of [-560, -430, -300])
          c.line('pattern', 'Pattern / current line', [[80, groundY + dy], [230, groundY + dy - 16]], '#7fc4d8', 10);
      if (colourChange) {
        // Round 17 colour change: chromatophore waves ripple
        // across the mantle in teal/violet bands over the brown.
        for (let i = 0; i < 4; i++) {
          const wx = 260 + i * 130;
          c.line('pattern', 'Pattern / colour wave', [[wx, cy - 170], [wx + 52, cy - 60], [wx, cy + 60], [wx + 52, cy + 168]], i % 2 ? '#3aa6a0' : '#8c61b7', 26);
        }
        for (const [px2, py2] of [[330, -120], [470, -150], [610, -118]] as [number, number][])
          c.oval('pattern', 'Pattern / chromatophore', px2, cy + py2 + 20, 26, 20, '#f7c948', 0.9);
      }
      if (jetting) {
        // Round 17 jet: ink cloud bursting from the funnel,
        // speed streaks trailing the rear point.
        for (const [dx, dy, rr] of [[620, 300, 54], [560, 360, 72], [660, 392, 46], [500, 320, 40]] as [number, number, number][])
          c.oval('pattern', 'Pattern / ink cloud', dx, cy + dy, rr, rr * 0.78, '#3d3550', 0.82);
        for (const dy of [-120, -30, 60])
          c.line('pattern', 'Pattern / jet streak', [[40, cy + dy], [210, cy + dy - 12]], '#7fc4d8', 11);
      }
      break;
    }
    case 'mudskipper': {
      // Round 19: propped on arm fins, eye stalks up — never a frog.
      const hopping = plan.pose === 'jumping';
      const lift = hopping ? -96 : 0;
      // Mudflat with cracks + puddle.
      c.shape('pattern', 'Pattern / mudflat', [[16, groundY - 26], [330, groundY - 48], [680, groundY - 40], [984, groundY - 54], [984, groundY + 44], [16, groundY + 44]], '#a87f52');
      c.oval('pattern', 'Pattern / puddle', 760, groundY + 6, 190, 30, '#7fc4d8', 0.9);
      c.oval('pattern', 'Pattern / puddle', 190, groundY + 14, 130, 24, '#7fc4d8', 0.85);
      for (const [mx, my] of [[120, -6], [300, 10], [560, 16]] as [number, number][])
        c.line('pattern', 'Pattern / mud crack', [[mx, groundY + my], [mx + 70, groundY + my + 8], [mx + 130, groundY + my - 4]], '#7a5a36', 7);
      // Tail fin + tapering body, head high at the right.
      c.shape('fins-legs', 'Fins and legs / tail fin', [[268, groundY - 250 + lift], [120, groundY - 340 + lift], [104, groundY - 170 + lift], [250, groundY - 150 + lift]], pal.shade, 0.9, 0.95);
      c.shape('body', 'Body', [
        [250, groundY - 260 + lift], [470, groundY - 340 + lift], [720, groundY - 330 + lift],
        [842, groundY - 250 + lift], [820, groundY - 140 + lift], [560, groundY - 110 + lift], [320, groundY - 140 + lift],
      ], pal.body);
      c.shape('body', 'Body / belly', [[420, groundY - 150 + lift], [700, groundY - 150 + lift], [820, groundY - 140 + lift], [560, groundY - 110 + lift]], pal.light, 0.9, 0.7);
      // Sail dorsal fin with teal spots.
      c.shape('fins-legs', 'Fins and legs / dorsal sail', [
        [360, groundY - 320 + lift], [470, groundY - 520 + lift], [620, groundY - 500 + lift], [700, groundY - 336 + lift],
      ], pal.accent, 0.9, 0.92);
      for (const [dx, dy, rr] of [[470, -430, 17], [560, -460, 15], [630, -410, 13], [520, -380, 12]] as [number, number, number][])
        c.oval('pattern', 'Pattern / sail spot', dx, groundY + dy + lift, rr, rr * 0.8, '#f6f2e6', 0.9);
      for (const [dx, dy, rr] of [[400, -250, 13], [520, -280, 11], [640, -240, 12], [470, -200, 10]] as [number, number, number][])
        c.oval('pattern', 'Pattern / speckle', dx, groundY + dy + lift, rr, rr * 0.8, pal.detail, 0.8);
      // Pectoral arm fins propping the front up, webbed feet.
      for (const [ax, fill] of [[640, pal.shade], [740, pal.body]] as [number, string][]) {
        c.limb('fins-legs', 'Fins and legs / arm fin', [[ax, groundY - 180 + lift], [ax + 26, groundY - 70 + lift * 0.4], [ax + 44, groundY - 14]], [52, 42, 34], fill);
        for (let t = 0; t < 3; t++)
          c.line('fins-legs', 'Fins and legs / fin toe', [[ax + 44, groundY - 16], [ax + 84 + t * 22, groundY - 6]], pal.detail, 8);
      }
      // Blunt head, mouth, cheek; eye stalks with bulging eyes.
      c.oval('head', 'Head', 782, groundY - 262 + lift, 92, 82, pal.body);
      c.line('head', 'Head / mouth', [[786, groundY - 208 + lift], [848, groundY - 224 + lift]], pal.ink, 8);
      c.oval('head', 'Head / cheek', 724, groundY - 216 + lift, 25, 15, '#f0a8a0', 0.6);
      for (const ex of [726, 812]) {
        c.limb('head', 'Head / eye stalk', [[ex, groundY - 322 + lift], [ex + (ex < 770 ? -14 : 14), groundY - 416 + lift]], [34, 30], pal.body);
        c.oval('head', 'Head / eye white', ex + (ex < 770 ? -16 : 16), groundY - 440 + lift, 42, 42, '#ffffff');
        c.oval('head', 'Head / pupil', ex + (ex < 770 ? -10 : 22), groundY - 436 + lift, 19, 21, pal.ink);
        c.oval('head', 'Head / eye shine', ex + (ex < 770 ? -2 : 30), groundY - 448 + lift, 7, 7, '#ffffff');
      }
      if (hopping)
        c.line('pattern', 'Pattern / hop arc', [[180, groundY - 60], [500, groundY - 330], [840, groundY - 70]], '#bfe0ea', 11);
      break;
    }
    case 'nautilus': {
      // Round 18: spiral chambered shell, hood + tentacle crown.
      const drift = plan.pose === 'drifting' || plan.pose === 'swimming';
      const jettingN = plan.pose === 'jetting';
      const cx = 430, cy = groundY - 420, R = 300;
      for (const wx of [92, 900])
        c.limb('pattern', 'Pattern / weed', [[wx, groundY], [wx - 22, groundY - 190], [wx + 12, groundY - 330]], [20, 14, 8], '#4d9161');
      for (const [bx2, by2, br] of [[838, -650, 13], [150, -680, 11], [896, -540, 9]] as [number, number, number][])
        c.oval('pattern', 'Pattern / bubble', bx2, groundY + by2, br, br, '#bfe0ea', 0.75);
      // Tentacles first: many short arms fanning from the opening.
      for (let i = 0; i < 9; i++) {
        const t = i / 8, sx = 612 + t * 168, sway = (i % 2 ? 36 : -30) + (drift ? 30 : 0) + (jettingN ? -56 : 0);
        c.limb('fins-legs', 'Fins and legs / tentacle',
          [[sx, cy + 150], [sx + sway, cy + 290], [sx - sway * 0.5, cy + 400]], [34, 26, 15], i % 2 ? pal.shade : pal.accent);
      }
      // Spiral shell: big cream disc, chestnut bands, chamber arcs.
      c.oval('body', 'Body / shell', cx, cy, R, R * 0.94, pal.body);
      for (let i = 0; i < 10; i++) {
        const a = -2.6 + i * 0.5;
        const band: Pt[] = [];
        for (let k = 0; k <= 4; k++) {
          const t = k / 4, rr = 0.46 + t * 0.52;
          band.push([cx + Math.cos(a + t * 0.34) * R * rr, cy + Math.sin(a + t * 0.34) * R * rr * 0.94]);
        }
        c.line('pattern', 'Pattern / shell band', band, pal.accent, 42);
      }
      const rim: Pt[] = [];
      for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; rim.push([cx + Math.cos(a) * R * 0.99, cy + Math.sin(a) * R * 0.93]); }
      c.line('pattern', 'Pattern / shell rim', rim, pal.detail, 10);
      for (const rr of [0.78, 0.58, 0.4, 0.24]) {
        const arc: Pt[] = [];
        for (let i = 0; i <= 24; i++) { const a = -0.4 + (i / 24) * Math.PI * 1.72; arc.push([cx + Math.cos(a) * R * rr, cy + Math.sin(a) * R * rr * 0.94]); }
        c.line('pattern', 'Pattern / chamber arc', arc, pal.detail, 9);
      }
      for (let i = 0; i < 7; i++) {
        const a = -0.2 + i * 0.72;
        c.line('pattern', 'Pattern / chamber wall', [
          [cx + Math.cos(a) * R * 0.3, cy + Math.sin(a) * R * 0.28],
          [cx + Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * 0.75],
        ], pal.detail, 8);
      }
      c.oval('pattern', 'Pattern / shell centre', cx, cy, 34, 32, pal.accent);
      c.oval('pattern', 'Pattern / shell shine', cx - 130, cy - 150, 88, 40, '#ffffff', 0.55);
      // Round 19: hood BIGGER, head pulled INTO the shell opening
      // (round 18's round head read octopus-like beside the shell).
      c.shape('head', 'Head / hood', [
        [cx + 120, cy - 130], [cx + 300, cy - 70], [cx + 372, cy + 80], [cx + 340, cy + 230],
        [cx + 170, cy + 262], [cx + 84, cy + 90],
      ], pal.accent);
      c.shape('head', 'Head / hood shade', [
        [cx + 250, cy - 84], [cx + 372, cy + 80], [cx + 340, cy + 230], [cx + 250, cy + 190],
      ], pal.shade, 0.9, 0.55);
      c.oval('head', 'Head', cx + 262, cy + 128, 74, 68, pal.body);
      c.oval('head', 'Head / eye white', cx + 284, cy + 108, 34, 34, '#ffffff');
      c.oval('head', 'Head / pupil', cx + 290, cy + 108, 16, 18, pal.ink);
      c.oval('head', 'Head / eye shine', cx + 297, cy + 99, 6, 6, '#ffffff');
      c.line('head', 'Head / smile', [[cx + 258, cy + 166], [cx + 290, cy + 180], [cx + 320, cy + 164]], pal.ink, 8);
      c.oval('head', 'Head / cheek', cx + 222, cy + 158, 21, 13, '#f0a8a0', 0.6);
      if (jettingN) {
        // Round 19 jetting: funnel under the hood squirting a
        // water jet backwards, bubble trail, speed streaks.
        c.shape('head', 'Head / funnel', [[cx + 196, cy + 216], [cx + 286, cy + 226], [cx + 252, cy + 292], [cx + 206, cy + 282]], pal.shade);
        for (const dy of [248, 292, 336])
          c.line('pattern', 'Pattern / jet stream', [[cx + 220, cy + dy], [cx - 60, cy + dy + 26], [cx - 300, cy + dy + 10]], '#7fc4d8', 13);
        for (const [dx, dy, rr] of [[-140, 300, 17], [-230, 336, 13], [-320, 316, 10]] as [number, number, number][])
          c.oval('pattern', 'Pattern / jet bubble', cx + dx, cy + dy, rr, rr, '#bfe0ea', 0.85);
        for (const dy of [-520, -400, -280])
          c.line('pattern', 'Pattern / jet streak', [[56, groundY + dy], [216, groundY + dy - 14]], '#7fc4d8', 11);
      }
      if (drift)
        for (const dy of [-560, -430, -300])
          c.line('pattern', 'Pattern / current line', [[70, groundY + dy], [220, groundY + dy - 16]], '#7fc4d8', 10);
      break;
    }
    case 'squid': {
      // Round 18 redraw: mantle a steep diagonal torpedo with a
      // sharp rear point high at the left, fins AT the point,
      // arms and club tentacles hanging LONG below the head —
      // round 17's horizontal oval read as a fish.
      const jetting = plan.pose === 'jetting';
      const colourChange = plan.pose === 'colour-change';
      const cy = groundY - 500;
      for (const wx of [92, 900])
        c.limb('pattern', 'Pattern / weed', [[wx, groundY], [wx - 22, groundY - 190], [wx + 12, groundY - 330]], [20, 14, 8], '#4d9161');
      for (const [bx2, by2, br] of [[836, -700, 13], [150, -690, 11], [896, -590, 9]] as [number, number, number][])
        c.oval('pattern', 'Pattern / bubble', bx2, groundY + by2, br, br, '#bfe0ea', 0.75);
      // Arms + tentacles first, hanging long below the head.
      for (let i = 0; i < 8; i++) {
        const t = i / 7, sx = 618 + t * 168, sway = (i % 2 ? 34 : -28) + (jetting ? -40 : 0);
        c.limb('fins-legs', 'Fins and legs / arm',
          [[sx, cy + 210], [sx + sway, cy + 380], [sx - sway * 0.4, cy + 520]], [38, 28, 15], i % 2 ? pal.shade : pal.body);
      }
      for (const dx of [24, 118]) {
        c.limb('fins-legs', 'Fins and legs / tentacle',
          [[648 + dx, cy + 230], [712 + dx, cy + 420], [682 + dx, cy + 560]], [22, 17, 19], pal.accent);
        c.oval('fins-legs', 'Fins and legs / tentacle club', 682 + dx, cy + 572, 32, 46, pal.accent);
        for (let i = 0; i < 3; i++)
          c.oval('pattern', 'Pattern / sucker', 674 + dx + (i % 2) * 16, cy + 550 + i * 26, 7, 7, '#f6f2e6');
      }
      // Triangular fins at the sharp rear point (top left).
      c.shape('fins-legs', 'Fins and legs / fin', [[330, cy - 196], [168, cy - 318], [196, cy - 128], [330, cy - 104]], pal.accent, 0.9, 0.95);
      c.shape('fins-legs', 'Fins and legs / fin', [[330, cy - 104], [196, cy + 30], [300, cy + 66], [392, cy - 30]], pal.shade, 0.9, 0.95);
      // Steep torpedo mantle: sharp point, swelling to the head.
      c.shape('body', 'Body', [
        [238, cy - 268], [430, cy - 238], [640, cy - 168], [792, cy - 44],
        [828, cy + 96], [748, cy + 214], [540, cy + 196], [372, cy + 66], [282, cy - 110],
      ], pal.body);
      c.shape('body', 'Body / belly shade', [
        [420, cy + 96], [620, cy + 116], [748, cy + 214], [540, cy + 196], [400, cy + 120],
      ], pal.shade, 0.9, 0.55);
      // Speckles + mantle ridge lines following the diagonal.
      for (const [px2, py2, pr] of [[400, -170, 14], [520, -140, 12], [640, -92, 13], [460, -62, 11], [590, -20, 10], [700, 24, 9]] as [number, number, number][])
        c.oval('pattern', 'Pattern / speckle', px2, cy + py2, pr, pr * 0.8, pal.detail, 0.85);
      for (let i = 0; i < 3; i++)
        c.line('pattern', 'Pattern / mantle ridge', [[360 + i * 130, cy - 196 + i * 44], [420 + i * 130, cy + 96 + i * 22]], pal.shade, 9);
      // Head with one big eye at the lower right.
      c.oval('head', 'Head', 744, cy + 128, 98, 92, pal.body);
      c.oval('head', 'Head / eye white', 762, cy + 104, 44, 44, '#ffffff');
      c.oval('head', 'Head / pupil', 768, cy + 104, 20, 22, pal.ink);
      c.oval('head', 'Head / eye shine', 776, cy + 94, 7, 7, '#ffffff');
      c.line('head', 'Head / smile', [[720, cy + 178], [758, cy + 196], [796, cy + 176]], pal.ink, 8);
      c.oval('head', 'Head / cheek', 688, cy + 164, 25, 15, '#f0a8a0', 0.6);
      if (colourChange) {
        // Round 18: chromatophore waves + flashing dots sweep
        // the whole diagonal mantle, tip to head.
        for (let i = 0; i < 5; i++) {
          const wx = 330 + i * 104, wy = cy - 210 + i * 62;
          c.line('pattern', 'Pattern / colour wave', [[wx, wy], [wx + 46, wy + 96], [wx + 6, wy + 196], [wx + 52, wy + 282]], i % 2 ? '#3aa6a0' : '#8c61b7', 24);
        }
        for (const [px2, py2] of [[420, -150], [560, -96], [680, -30], [500, 10]] as [number, number][])
          c.oval('pattern', 'Pattern / chromatophore', px2, cy + py2, 24, 18, '#f7c948', 0.9);
      }
      if (jetting) {
        for (const [dx, dy, rr] of [[500, 330, 52], [420, 400, 68], [580, 428, 42]] as [number, number, number][])
          c.oval('pattern', 'Pattern / ink cloud', dx, cy + dy, rr, rr * 0.78, '#3d3550', 0.82);
        for (const dy of [-260, -170, -80])
          c.line('pattern', 'Pattern / jet streak', [[36, cy + dy], [220, cy + dy - 14]], '#7fc4d8', 11);
      }
      break;
    }
    case 'dolphin': case 'shark': {
      const shark = spec.kind === 'shark';
      const cy = groundY - 300;
      c.shape('fins-legs', 'Fins and legs / tail fluke', shark
        ? [[218, cy - 30], [104, cy - 190], [150, cy - 26], [116, cy + 128], [228, cy + 52]]
        : [[228, cy - 16], [110, cy - 128], [150, cy - 8], [118, cy + 104], [236, cy + 44]], pal.shade);
      c.shape('fins-legs', 'Fins and legs / dorsal fin', shark
        ? [[452, cy - 128], [520, cy - 300], [580, cy - 118]]
        : [[462, cy - 118], [540, cy - 238], [586, cy - 104]], pal.shade);
      c.shape('body', 'Body', [
        [196, cy], [360, cy - 140], [610, cy - 150], [800, cy - 66], [872, cy + 6],
        [796, cy + 84], [560, cy + 140], [330, cy + 104],
      ], pal.body);
      c.shape('body', 'Body / belly', [
        [330, cy + 62], [560, cy + 96], [780, cy + 52], [796, cy + 84], [560, cy + 140], [330, cy + 104],
      ], pal.accent, 0.9, 0.95);
      c.shape('fins-legs', 'Fins and legs / flipper', [[520, cy + 96], [448, cy + 238], [570, cy + 196], [600, cy + 110]], pal.shade);
      if (shark) {
        for (let i = 0; i < 3; i++)
          c.line('pattern', 'Pattern / gill', [[668 + i * 30, cy - 62], [656 + i * 30, cy + 52]], pal.shade, 8);
        c.shape('head', 'Head / mouth', [[742, cy + 34], [858, cy + 2], [800, cy + 72], [752, cy + 66]], '#ffffff');
        for (let i = 0; i < 5; i++)
          c.poly('head', 'Head / tooth', [[762 + i * 20, cy + 30 - i * 4], [772 + i * 20, cy + 52 - i * 4], [782 + i * 20, cy + 26 - i * 4]], '#ffffff');
      } else {
        c.line('head', 'Head / smile', [[756, cy + 30], [842, cy + 2]], pal.ink, 7);
      }
      c.eye(742, cy - 44, 15, plan.mood === 'sleepy');
      c.oval('head', 'Head / cheek', 700, cy + 6, 24, 15, '#f0a8a0', 0.55);
      break;
    }
  }
  if (plan.accessory && spec.kind !== 'dolphin' && spec.kind !== 'shark') {
    if (spec.kind === 'axolotl')
      drawAccessories(c, 600, groundY - 330, 716, groundY - 318, 92);
    else if (spec.kind === 'narwhal' && plan.pose === 'breaching')
      drawAccessories(c, 660, groundY - 560, 772, groundY - 568, 84);
    else if (spec.kind === 'narwhal')
      drawAccessories(c, 640, groundY - 400, 748, groundY - 360, 84);
    else
    if (spec.kind === 'platypus')
      drawAccessories(c, 648, groundY - (plan.pose === 'swimming' ? 218 : 268), 736, groundY - (plan.pose === 'swimming' ? 192 : 242), 82);
    else if (spec.kind === 'cuttlefish')
      drawAccessories(c, 640, groundY - 300, 736, groundY - 364, 84);
    else if (spec.kind === 'squid')
      drawAccessories(c, 640, groundY - 300, 736, groundY - 372, 84);
    else if (spec.kind === 'nautilus')
      drawAccessories(c, 596, groundY - 330, 692, groundY - 292, 80);
    else if (spec.kind === 'mudskipper')
      drawAccessories(c, 660, groundY - 300, 782, groundY - 330, 84);
    else if (spec.kind === 'seadragon')
      drawAccessories(c, 540, groundY - 560, 584, groundY - 656, 72);
    else if (spec.kind === 'walrus')
      drawAccessories(c, 500, groundY - 238, 500, groundY - 408, 96, true);
    else
      drawAccessories(c, 430, groundY - 330, 500, groundY - 380, 90);
  }
}

/* ---------------- Objects ------------------------------------------ */

/** Accessory on a thing, not a creature: bow tied at the top,
 * scarf/collar as a band around the body, glasses worn on the
 * front face. Never floating beside the subject. */
function drawThingAccessory(c: BrainCanvas, topY: number, midY: number, halfW: number, anchorX = 500) {
  // Round 9: two accessories on a thing too (bow + glasses): each
  // draws at its own anchor; a second band stacks below the first.
  const list = c.plan.accessories ?? (c.plan.accessory ? [c.plan.accessory] : []);
  list.forEach((acc, i) => drawOneThingAccessory(c, acc, topY, midY + (i && !['bow', 'glasses', 'sunglasses'].includes(acc) ? 84 : 0), halfW, anchorX, c.plan.accessoryColors?.[i] ?? undefined));
}
function drawOneThingAccessory(c: BrainCanvas, acc: string, topY: number, midY: number, halfW: number, anchorX = 500, ownColor?: string) {
  const pal = c.pal, cx = 500;
  // A cream accent bow/band vanishes on the cream card: fall back to
  // a deliberate contrast colour for the accessory moment.
  const lum = (hex: string) => [1, 3, 5].reduce((n, i) => n + parseInt(hex.slice(i, i + 2), 16), 0) / 765;
  const accColor = ownColor ?? (lum(pal.accent) > 0.78 ? '#c84b54' : pal.accent);
  if (acc === 'bow') {
    const bx = anchorX, by = topY - 30;
    c.poly('accessory', 'Accessory / bow', [[bx, by], [bx - 104, by - 56], [bx - 96, by + 56]], accColor);
    c.poly('accessory', 'Accessory / bow', [[bx, by], [bx + 104, by - 56], [bx + 96, by + 56]], accColor);
    c.oval('accessory', 'Accessory / bow knot', bx, by, 27, 27, pal.shade);
  }
  else if (acc === 'glasses' || acc === 'sunglasses') {
    // Lenses centre on the anchor (the glass/face), sized to the
    // part they sit on — round 5 tractor glasses covered the wheel.
    const dark = acc === 'sunglasses';
    const rx = anchorX === cx ? 74 : 56, dx = rx + 18;
    for (const sgn of [-1, 1])
      c.oval('accessory', 'Accessory / lens', anchorX + sgn * dx, midY, rx, rx * 0.84, dark ? pal.ink : '#7fc4d8', dark ? 0.92 : 0.55);
    c.line('accessory', 'Accessory / frame', [[anchorX - dx - rx, midY - 14], [anchorX - 14, midY - 24], [anchorX + 14, midY - 24], [anchorX + dx + rx, midY - 14]], ownColor ?? pal.ink, 10);
  } else {
    c.shape('accessory', 'Accessory / band', [[anchorX - halfW, midY - 34], [anchorX + halfW, midY - 34], [anchorX + halfW, midY + 34], [anchorX - halfW, midY + 34]], accColor, 0.9, 0.95);
    if (acc === 'scarf' || acc === 'bandana')
      c.shape('accessory', 'Accessory / scarf tail', [[anchorX + halfW - 70, midY + 20], [anchorX + halfW - 6, midY + 34], [anchorX + halfW - 30, midY + 168], [anchorX + halfW - 92, midY + 150]], accColor);
    if (acc === 'collar' || acc === 'necklace')
      c.oval('accessory', 'Accessory / tag', anchorX, midY + 62, 26, 26, '#e8c84a');
  }
}

function drawObject(c: BrainCanvas, spec: ObjectSpec) {
  const pal = c.pal, cx = 500;
  c.shadow(cx, GROUND + 8, spec.kind === 'bicycle' ? 720 : 480);
  switch (spec.kind) {
    case 'umbrella': {
      const top = 190;
      // Canopy dome first in accent, then body-colour panels fanning
      // from the crown to scalloped rim points.
      c.shape('body', 'Body / canopy', [
        [cx - 340, top + 210], [cx - 300, top + 84], [cx - 150, top + 14], [cx, top],
        [cx + 150, top + 14], [cx + 300, top + 84], [cx + 340, top + 210],
        [cx + 226, top + 168], [cx + 114, top + 210], [cx, top + 168],
        [cx - 114, top + 210], [cx - 226, top + 168],
      ], pal.body);
      for (let i = 0; i < 3; i++) {
        const rimX = cx - 226 + i * 226;
        c.shape('body', 'Body / canopy panel', [
          [cx, top + 4], [rimX - 62, top + 196], [rimX, top + 160], [rimX + 62, top + 196],
        ], pal.accent);
      }
      c.line('detail', 'Detail / canopy rib', [[cx, top], [cx - 338, top + 208]], pal.shade, 7);
      c.line('detail', 'Detail / canopy rib', [[cx, top], [cx + 338, top + 208]], pal.shade, 7);
      c.limb('detail', 'Detail / shaft', [[cx, top - 44], [cx, 700]], [17, 17], pal.detail);
      c.line('detail', 'Detail / hook handle', [[cx, 700], [cx, 776], [cx - 58, 792], [cx - 84, 736]], pal.detail, 20);
      c.oval('accent', 'Accent / ferrule', cx, top - 58, 17, 26, pal.detail);
      for (const [dx, dy] of [[-300, 470], [310, 440], [-240, 600], [262, 610]] as Pt[])
        c.shape('detail', 'Detail / raindrop', [[cx + dx, dy], [cx + dx + 20, dy + 44], [cx + dx - 20, dy + 44]], '#7db8d9');
      break;
    }
    case 'bicycle': {
      const wy = 690, wr = 150, lx = 268, rx = 732;
      for (const wx of [lx, rx]) {
        c.oval('body', 'Body / wheel', wx, wy, wr, wr, 'none');
        // Tire as stroked ring via two ovals: outer ink, inner paper cut by bg-free ring trick.
        c.commands.pop();
        const ring: Pt[] = [];
        for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ring.push([wx + Math.cos(a) * wr, wy + Math.sin(a) * wr]); }
        c.line('body', 'Body / tire', [...ring, ring[0]], pal.detail, 26);
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          c.line('detail', 'Detail / spoke', [[wx, wy], [wx + Math.cos(a) * (wr - 16), wy + Math.sin(a) * (wr - 16)]], pal.accent, 6);
        }
        c.oval('detail', 'Detail / hub', wx, wy, 20, 20, pal.detail);
      }
      const seat: Pt = [420, 452], head: Pt = [664, 470], crank: Pt = [512, 676];
      c.limb('body', 'Body / frame', [[lx, wy], seat], [24, 24], pal.body);
      c.limb('body', 'Body / frame', [seat, crank], [24, 24], pal.body);
      c.limb('body', 'Body / frame', [crank, [lx, wy]], [22, 22], pal.body);
      c.limb('body', 'Body / frame', [seat, head], [26, 26], pal.body);
      c.limb('body', 'Body / frame', [head, crank], [24, 24], pal.body);
      c.limb('body', 'Body / fork', [head, [rx, wy]], [22, 20], pal.shade);
      c.limb('detail', 'Detail / seat post', [seat, [412, 408]], [18, 18], pal.detail);
      c.shape('detail', 'Detail / saddle', [[348, 408], [478, 396], [486, 424], [362, 434]], pal.detail);
      c.limb('detail', 'Detail / stem', [head, [690, 404]], [18, 18], pal.detail);
      c.line('detail', 'Detail / handlebar', [[632, 388], [690, 404], [742, 384]], pal.detail, 17);
      c.oval('detail', 'Detail / chain ring', crank[0], crank[1], 44, 44, pal.detail);
      c.oval('detail', 'Detail / chain ring centre', crank[0], crank[1], 20, 20, pal.accent);
      c.line('detail', 'Detail / pedal crank', [[crank[0] - 58, crank[1] + 52], [crank[0] + 58, crank[1] - 52]], pal.detail, 14);
      c.shape('accent', 'Accent / basket', [[700, 470], [806, 470], [786, 566], [718, 566]], pal.accent);
      break;
    }
    case 'guitar': {
      c.limb('detail', 'Detail / neck', [[596, 430], [800, 196]], [64, 52], pal.detail);
      for (let i = 0; i < 5; i++) {
        const t = i / 5;
        c.line('detail', 'Detail / fret', [[612 + t * 168, 414 - t * 196], [648 + t * 168, 448 - t * 196]], pal.accent, 6);
      }
      c.shape('detail', 'Detail / headstock', [[786, 210], [862, 118], [906, 152], [828, 248]], pal.detail);
      for (let i = 0; i < 3; i++) c.oval('detail', 'Detail / tuning peg', 830 + i * 26, 150 + i * 26, 13, 13, pal.accent);
      c.shape('body', 'Body', [
        [330, 420], [500, 380], [620, 470], [596, 600], [676, 700], [620, 836],
        [420, 872], [252, 800], [238, 640], [330, 560], [272, 478],
      ], pal.body);
      c.oval('detail', 'Detail / sound hole', 470, 590, 74, 74, pal.detail);
      c.oval('accent', 'Accent / rosette', 470, 590, 96, 96, 'none');
      c.commands.pop();
      const ring: Pt[] = [];
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ring.push([470 + Math.cos(a) * 94, 590 + Math.sin(a) * 94]); }
      c.line('accent', 'Accent / rosette', [...ring, ring[0]], pal.accent, 12);
      c.shape('detail', 'Detail / bridge', [[404, 724], [540, 724], [540, 756], [404, 756]], pal.detail);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / string', [[448 + i * 15, 738], [618 + i * 10, 428], [820 + i * 8, 196]], pal.accent, 4);
      c.shape('body', 'Body / pickguard', [[540, 540], [612, 600], [576, 690], [512, 640]], pal.shade, 0.9, 0.8);
      break;
    }
    case 'chair': {
      c.shape('body', 'Body / back', [[330, 210], [670, 210], [690, 540], [310, 540]], pal.body);
      c.shape('detail', 'Detail / back cushion', [[372, 262], [628, 262], [642, 500], [358, 500]], pal.light);
      c.shape('body', 'Body / seat', [[292, 540], [708, 540], [742, 632], [258, 632]], pal.shade);
      c.shape('detail', 'Detail / seat cushion', [[322, 540], [678, 540], [700, 600], [300, 600]], pal.accent);
      c.shape('body', 'Body / arm', [[262, 452], [340, 452], [352, 620], [276, 620]], pal.body);
      c.shape('body', 'Body / arm', [[660, 452], [738, 452], [724, 620], [648, 620]], pal.body);
      for (const dx of [-196, 196]) {
        c.shape('detail', 'Detail / leg', [[cx + dx - 24, 632], [cx + dx + 24, 632], [cx + dx + 16, GROUND], [cx + dx - 16, GROUND]], pal.detail);
      }
      c.oval('accent', 'Accent / button', cx, 380, 17, 17, pal.accent);
      break;
    }
    case 'lamp': {
      c.oval('accent', 'Accent / glow', cx, 420, 300, 250, pal.accent, 0.28);
      c.shape('body', 'Body / shade', [[cx - 150, 240], [cx + 150, 240], [cx + 216, 500], [cx - 216, 500]], pal.body);
      c.shape('detail', 'Detail / shade inner', [[cx - 216, 500], [cx + 216, 500], [cx + 186, 540], [cx - 186, 540]], pal.accent);
      c.oval('accent', 'Accent / bulb', cx, 528, 44, 44, '#ffe9a8');
      c.limb('detail', 'Detail / stem', [[cx, 540], [cx, 772]], [26, 26], pal.detail);
      c.oval('detail', 'Detail / base', cx, 796, 150, 34, pal.detail);
      c.line('detail', 'Detail / pull cord', [[cx + 196, 500], [cx + 196, 596]], pal.detail, 7);
      c.oval('detail', 'Detail / pull knob', cx + 196, 612, 15, 15, pal.detail);
      c.shape('accent', 'Accent / shade trim', [[cx - 216, 486], [cx + 216, 486], [cx + 216, 512], [cx - 216, 512]], pal.shade);
      c.oval('detail', 'Detail / switch', cx + 44, 700, 16, 16, pal.accent);
      break;
    }
    case 'teapot': {
      c.line('detail', 'Detail / steam', [[cx - 60, 300], [cx - 96, 220], [cx - 52, 150]], pal.accent, 13);
      c.line('detail', 'Detail / steam', [[cx + 46, 300], [cx + 12, 214], [cx + 58, 142]], pal.accent, 13);
      c.shape('detail', 'Detail / spout', [[cx - 210, 540], [cx - 356, 420], [cx - 316, 372], [cx - 196, 452]], pal.shade);
      c.line('detail', 'Detail / handle', [[cx + 226, 470], [cx + 356, 520], [cx + 330, 668], [cx + 222, 686]], pal.shade, 34);
      c.oval('body', 'Body', cx, 590, 252, 196, pal.body);
      c.shape('detail', 'Detail / lid', [[cx - 118, 428], [cx + 118, 428], [cx + 76, 376], [cx - 76, 376]], pal.shade);
      c.oval('accent', 'Accent / lid knob', cx, 362, 30, 26, pal.accent);
      c.shape('accent', 'Accent / belly band', [[cx - 238, 612], [cx + 238, 612], [cx + 218, 676], [cx - 218, 676]], pal.accent, 0.9, 0.9);
      c.oval('detail', 'Detail / foot', cx, 792, 150, 26, pal.shade);
      c.oval('body', 'Body / highlight', cx - 128, 520, 44, 74, pal.light, 0.65);
      break;
    }
    case 'mug': {
      c.line('detail', 'Detail / steam', [[cx - 70, 330], [cx - 104, 252], [cx - 62, 182]], pal.shade, 13);
      c.line('detail', 'Detail / steam', [[cx + 40, 330], [cx + 6, 246], [cx + 52, 174]], pal.shade, 13);
      c.line('detail', 'Detail / handle', [[cx + 196, 470], [cx + 322, 500], [cx + 310, 650], [cx + 192, 676]], pal.shade, 38);
      c.shape('body', 'Body', [[cx - 205, 380], [cx + 205, 380], [cx + 178, 730], [cx - 178, 730]], pal.body);
      c.oval('detail', 'Detail / drink surface', cx, 382, 205, 40, '#7a4a2e');
      c.shape('accent', 'Accent / heart', [
        [cx, 640], [cx - 96, 540], [cx - 60, 470], [cx, 512], [cx + 60, 470], [cx + 96, 540],
      ], pal.accent);
      c.oval('detail', 'Detail / saucer', cx, 772, 272, 42, pal.shade);
      c.oval('detail', 'Detail / saucer inner', cx, 764, 196, 30, pal.light);
      c.shape('detail', 'Detail / rim band', [[cx - 205, 404], [cx + 205, 404], [cx + 200, 444], [cx - 200, 444]], pal.light, 0.9, 0.85);
      break;
    }
    case 'backpack': {
      c.line('detail', 'Detail / carry handle', [[cx - 70, 252], [cx, 196], [cx + 70, 252]], pal.detail, 22);
      c.shape('body', 'Body', [
        [cx - 220, 330], [cx - 160, 240], [cx + 160, 240], [cx + 220, 330],
        [cx + 228, 760], [cx + 160, 826], [cx - 160, 826], [cx - 228, 760],
      ], pal.body);
      c.shape('detail', 'Detail / flap', [[cx - 220, 330], [cx + 220, 330], [cx + 206, 500], [cx - 206, 500]], pal.shade);
      for (const dx of [-104, 104]) {
        c.shape('accent', 'Accent / strap', [[cx + dx - 30, 470], [cx + dx + 30, 470], [cx + dx + 30, 640], [cx + dx - 30, 640]], pal.accent);
        c.shape('detail', 'Detail / buckle', [[cx + dx - 38, 560], [cx + dx + 38, 560], [cx + dx + 38, 612], [cx + dx - 38, 612]], pal.detail);
      }
      c.shape('detail', 'Detail / front pocket', [[cx - 128, 640], [cx + 128, 640], [cx + 112, 792], [cx - 112, 792]], pal.light);
      c.line('detail', 'Detail / zipper', [[cx - 112, 676], [cx + 112, 676]], pal.detail, 9);
      break;
    }
    case 'cap': {
      c.shape('body', 'Body / crown', [
        [cx - 250, 560], [cx - 220, 380], [cx - 90, 290], [cx + 90, 290], [cx + 220, 380], [cx + 250, 560],
      ], pal.body);
      for (const dx of [-128, 0, 128])
        c.line('detail', 'Detail / panel seam', [[cx + dx * 0.3, 300], [cx + dx, 560]], pal.shade, 8);
      c.oval('accent', 'Accent / button', cx, 292, 30, 22, pal.accent);
      c.shape('detail', 'Detail / brim', [[cx - 250, 560], [cx + 250, 560], [cx + 356, 648], [cx + 120, 690], [cx - 160, 664]], pal.shade);
      c.shape('accent', 'Accent / badge', [[cx, 470], [cx - 44, 408], [cx + 44, 408]], pal.accent);
      c.line('detail', 'Detail / brim stitch', [[cx - 210, 586], [cx + 210, 586], [cx + 306, 646]], pal.light, 7);
      c.shape('detail', 'Detail / back strap', [[cx - 250, 500], [cx - 316, 540], [cx - 250, 580]], pal.shade);
      break;
    }
    case 'sneaker': {
      // Round 3 redraw (round 2 read as a dark blob): clear side
      // silhouette — high heel collar, dip, tongue, long lace slope
      // down to a rounded toe — on a thick WHITE sole so the shoe
      // separates from the card; accent is the heel/swoosh, not the
      // whole sole.
      c.limb('detail', 'Detail / heel tab', [[252, 486], [226, 398]], [34, 24], pal.shade);
      c.shape('detail', 'Detail / tongue', [[356, 470], [452, 404], [512, 486], [420, 540]], pal.shade);
      c.shape('body', 'Body / upper', [
        [228, 736], [238, 512], [292, 440], [392, 446], [452, 516],
        [596, 592], [748, 646], [826, 690], [838, 736],
      ], pal.body);
      c.shape('detail', 'Detail / collar opening', [[292, 440], [392, 446], [430, 500], [330, 512], [282, 486]], pal.detail);
      c.shape('detail', 'Detail / heel panel', [[228, 736], [238, 512], [292, 440], [348, 452], [356, 736]], pal.shade);
      c.shape('detail', 'Detail / toe cap', [[656, 612], [748, 646], [826, 690], [838, 736], [668, 736]], pal.light);
      c.line('detail', 'Detail / toe stitch', [[664, 620], [676, 730]], pal.shade, 8);
      // Lace panel + white laces crossing down the slope.
      c.shape('detail', 'Detail / lace panel', [[420, 540], [512, 486], [656, 612], [576, 668]], pal.shade, 0.9, 0.85);
      for (let i = 0; i < 4; i++) {
        const lx = 452 + i * 46, ly = 528 + i * 34;
        c.line('detail', 'Detail / lace', [[lx, ly], [lx + 74, ly + 40]], '#ffffff', 15);
        c.line('detail', 'Detail / lace', [[lx + 74, ly - 6], [lx + 6, ly + 44]], '#ffffff', 15);
      }
      // Side swoosh sweep.
      c.shape('accent', 'Accent / side sweep', [
        [330, 700], [520, 620], [700, 660], [540, 716], [380, 730],
      ], pal.accent);
      // Thick white sole with accent stripe and tread ticks.
      c.shape('detail', 'Detail / sole', [[206, 730], [844, 730], [858, 788], [820, 830], [240, 830], [204, 786]], '#f4f1e8');
      c.poly('accent', 'Accent / sole stripe', [[210, 762], [852, 762], [858, 788], [214, 788]], pal.body);
      for (let i = 0; i < 7; i++)
        c.line('detail', 'Detail / tread', [[286 + i * 76, 806], [300 + i * 76, 826]], pal.shade, 9);
      break;
    }
    case 'kite': {
      c.poly('body', 'Body / panel', [[cx, 150], [cx + 230, 420], [cx, 420]], pal.body);
      c.poly('accent', 'Accent / panel', [[cx, 150], [cx, 420], [cx - 230, 420]], pal.accent);
      c.poly('detail', 'Detail / panel', [[cx - 230, 420], [cx, 420], [cx, 700]], pal.shade);
      c.poly('body', 'Body / panel', [[cx + 230, 420], [cx, 700], [cx, 420]], pal.light);
      c.line('detail', 'Detail / spar', [[cx, 150], [cx, 700]], pal.detail, 8);
      c.line('detail', 'Detail / spar', [[cx - 230, 420], [cx + 230, 420]], pal.detail, 8);
      c.line('detail', 'Detail / tail string', [[cx, 700], [cx - 90, 790], [cx + 30, 862]], pal.detail, 6);
      for (let i = 0; i < 3; i++) {
        const tx = cx - 44 + i * 26, ty = 748 + i * 42;
        c.poly('accent', 'Accent / tail bow', [[tx, ty], [tx - 42, ty - 20], [tx - 40, ty + 24]], i % 2 ? pal.body : pal.accent);
        c.poly('accent', 'Accent / tail bow', [[tx, ty], [tx + 42, ty - 20], [tx + 40, ty + 24]], i % 2 ? pal.accent : pal.body);
      }
      break;
    }
    case 'tent': {
      c.poly('body', 'Body / tent', [[cx, 240], [cx + 340, GROUND], [cx - 340, GROUND]], pal.body);
      c.poly('detail', 'Detail / side shade', [[cx, 240], [cx + 340, GROUND], [cx + 60, GROUND]], pal.shade);
      c.poly('detail', 'Detail / door', [[cx, 470], [cx + 130, GROUND], [cx - 130, GROUND]], pal.detail);
      c.poly('accent', 'Accent / door flap', [[cx, 470], [cx + 130, GROUND], [cx + 18, GROUND]], pal.accent);
      c.line('detail', 'Detail / flag pole', [[cx, 240], [cx, 158]], pal.detail, 9);
      c.poly('accent', 'Accent / flag', [[cx, 158], [cx + 96, 182], [cx, 210]], pal.accent);
      for (const s of [-1, 1]) {
        c.line('detail', 'Detail / guy rope', [[cx + s * 300, 700], [cx + s * 428, GROUND]], pal.detail, 6);
        c.poly('detail', 'Detail / peg', [[cx + s * 428, GROUND], [cx + s * 408, GROUND - 34], [cx + s * 448, GROUND - 30]], pal.detail);
      }
      c.oval('detail', 'Detail / grass', cx - 300, GROUND - 8, 90, 20, '#4d9161');
      c.oval('detail', 'Detail / grass', cx + 310, GROUND - 8, 90, 20, '#4d9161');
      break;
    }
    case 'candle': {
      c.oval('accent', 'Accent / glow', cx, 300, 190, 210, pal.accent, 0.30);
      c.shape('accent', 'Accent / flame outer', [[cx, 168], [cx + 62, 300], [cx + 30, 392], [cx - 30, 392], [cx - 62, 300]], pal.accent);
      c.shape('accent', 'Accent / flame inner', [[cx, 256], [cx + 32, 336], [cx + 14, 392], [cx - 14, 392], [cx - 32, 336]], '#ffe9a8');
      c.line('detail', 'Detail / wick', [[cx, 392], [cx, 436]], pal.detail, 9);
      c.shape('body', 'Body / wax', [[cx - 118, 436], [cx + 118, 436], [cx + 118, 780], [cx - 118, 780]], pal.body);
      c.shape('detail', 'Detail / wax drip', [[cx - 118, 436], [cx - 40, 436], [cx - 52, 560], [cx - 88, 520], [cx - 104, 600], [cx - 118, 540]], pal.light);
      c.shape('detail', 'Detail / wax drip', [[cx + 40, 436], [cx + 118, 436], [cx + 112, 540], [cx + 76, 500], [cx + 58, 580]], pal.light);
      c.oval('detail', 'Detail / holder', cx, 806, 210, 40, pal.shade);
      c.oval('detail', 'Detail / holder rim', cx, 792, 150, 28, pal.accent);
      break;
    }
    case 'gift': {
      // Taller than wide, thin lid, ribbon cross both ways, bow
      // loops lifted clear of the lid — round 1 read as a pot.
      c.poly('body', 'Body / box', [[cx - 208, 452], [cx + 208, 452], [cx + 208, 832], [cx - 208, 832]], pal.body);
      c.shape('body', 'Body / box shade', [[cx + 118, 452], [cx + 208, 452], [cx + 208, 832], [cx + 118, 832]], pal.shade, 0.9, 0.55);
      c.poly('detail', 'Detail / lid', [[cx - 240, 386], [cx + 240, 386], [cx + 240, 462], [cx - 240, 462]], pal.shade);
      c.poly('accent', 'Accent / ribbon', [[cx - 44, 386], [cx + 44, 386], [cx + 44, 832], [cx - 44, 832]], pal.accent);
      c.poly('accent', 'Accent / ribbon cross', [[cx - 208, 606], [cx + 208, 606], [cx + 208, 682], [cx - 208, 682]], pal.accent, 0.92);
      c.shape('accent', 'Accent / bow loop', [[cx - 8, 392], [cx - 196, 252], [cx - 228, 386], [cx - 84, 404]], pal.accent);
      c.shape('accent', 'Accent / bow loop', [[cx + 8, 392], [cx + 196, 252], [cx + 228, 386], [cx + 84, 404]], pal.accent);
      c.shape('accent', 'Accent / bow tail', [[cx - 30, 404], [cx - 118, 500], [cx - 58, 512], [cx - 6, 452]], pal.shade);
      c.shape('accent', 'Accent / bow tail', [[cx + 30, 404], [cx + 118, 500], [cx + 58, 512], [cx + 6, 452]], pal.shade);
      c.oval('accent', 'Accent / bow knot', cx, 390, 44, 36, pal.shade);
      break;
    }
    case 'bucket': {
      c.line('detail', 'Detail / handle', [[cx - 220, 430], [cx, 240], [cx + 220, 430]], pal.accent, 20);
      c.shape('body', 'Body', [[cx - 232, 420], [cx + 232, 420], [cx + 186, 826], [cx - 186, 826]], pal.body);
      c.oval('detail', 'Detail / water', cx, 424, 232, 44, '#7db8d9');
      c.shape('accent', 'Accent / band', [[cx - 222, 560], [cx + 222, 560], [cx + 210, 640], [cx - 210, 640]], pal.accent, 0.9, 0.9);
      c.oval('body', 'Body / highlight', cx - 130, 640, 34, 110, pal.light, 0.6);
      c.oval('detail', 'Detail / handle rivet', cx - 222, 448, 17, 17, pal.detail);
      c.oval('detail', 'Detail / handle rivet', cx + 222, 448, 17, 17, pal.detail);
      c.shape('detail', 'Detail / base band', [[cx - 196, 770], [cx + 196, 770], [cx + 186, 826], [cx - 186, 826]], pal.shade);
      c.oval('detail', 'Detail / water shine', cx - 96, 424, 52, 13, '#ffffff', 0.75);
      break;
    }
    case 'basket': {
      c.line('detail', 'Detail / handle', [[cx - 230, 470], [cx, 250], [cx + 230, 470]], pal.detail, 26);
      c.shape('body', 'Body', [[cx - 268, 470], [cx + 268, 470], [cx + 206, 826], [cx - 206, 826]], pal.body);
      for (let i = 0; i < 3; i++) {
        const y = 566 + i * 92, inset = i * 18;
        c.shape('detail', 'Detail / weave band', [[cx - 252 + inset, y], [cx + 252 - inset, y], [cx + 244 - inset, y + 44], [cx - 244 + inset, y + 44]], i % 2 ? pal.accent : pal.shade, 0.9, 0.9);
      }
      c.shape('accent', 'Accent / rim', [[cx - 284, 436], [cx + 284, 436], [cx + 272, 500], [cx - 272, 500]], pal.accent);
      for (let i = -2; i <= 2; i++)
        c.line('detail', 'Detail / weave upright', [[cx + i * 96, 500], [cx + i * 76, 820]], pal.shade, 8);
      break;
    }
    case 'broom': {
      c.limb('detail', 'Detail / handle', [[cx + 130, 150], [cx - 30, 560]], [30, 34], pal.detail);
      c.oval('detail', 'Detail / hanging loop', cx + 146, 132, 26, 34, 'none');
      c.commands.pop();
      const loop: Pt[] = [];
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; loop.push([cx + 146 + Math.cos(a) * 26, 132 + Math.sin(a) * 34]); }
      c.line('detail', 'Detail / hanging loop', [...loop, loop[0]], pal.detail, 9);
      c.shape('accent', 'Accent / binding', [[cx - 96, 540], [cx + 40, 512], [cx + 62, 606], [cx - 74, 634]], pal.accent);
      c.shape('body', 'Body / straw fan', [
        [cx - 74, 620], [cx + 62, 592], [cx + 150, GROUND], [cx + 40, GROUND - 26],
        [cx - 60, GROUND], [cx - 170, GROUND - 20],
      ], pal.body);
      for (let i = 0; i < 5; i++)
        c.line('detail', 'Detail / straw strand', [[cx - 40 + i * 24, 626], [cx - 120 + i * 62, GROUND - 16]], pal.shade, 7);
      break;
    }
    case 'scissors': {
      c.shape('body', 'Body / blade', [[cx - 30, 560], [cx + 190, 190], [cx + 238, 214], [cx + 44, 600]], pal.body);
      c.shape('body', 'Body / blade', [[cx + 30, 560], [cx - 190, 190], [cx - 238, 214], [cx - 44, 600]], pal.shade);
      c.oval('detail', 'Detail / pivot', cx, 566, 30, 30, pal.detail);
      c.line('detail', 'Detail / blade shine', [[cx + 52, 520], [cx + 196, 238]], pal.light, 9);
      c.line('detail', 'Detail / blade shine', [[cx - 52, 520], [cx - 196, 238]], pal.light, 9);
      for (const s of [-1, 1]) {
        c.limb('detail', 'Detail / shank', [[cx + s * 26, 590], [cx + s * 128, 700]], [30, 28], pal.accent);
        const ring: Pt[] = [];
        for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; ring.push([cx + s * 158 + Math.cos(a) * 76, 772 + Math.sin(a) * 62]); }
        c.line('accent', 'Accent / finger ring', [...ring, ring[0]], pal.accent, 30);
      }
      break;
    }
    case 'bottle': {
      c.shape('detail', 'Detail / cap', [[cx - 66, 188], [cx + 66, 188], [cx + 66, 284], [cx - 66, 284]], pal.detail);
      for (let i = -2; i <= 2; i++) c.line('detail', 'Detail / cap ridge', [[cx + i * 26, 198], [cx + i * 26, 274]], pal.light, 7);
      c.shape('body', 'Body', [
        [cx - 62, 282], [cx + 62, 282], [cx + 168, 420], [cx + 168, 790],
        [cx + 120, 836], [cx - 120, 836], [cx - 168, 790], [cx - 168, 420],
      ], pal.body);
      c.shape('detail', 'Detail / water', [[cx - 168, 560], [cx + 168, 560], [cx + 168, 790], [cx + 120, 836], [cx - 120, 836], [cx - 168, 790]], pal.shade, 0.9, 0.55);
      c.shape('accent', 'Accent / label', [[cx - 168, 600], [cx + 168, 600], [cx + 168, 716], [cx - 168, 716]], pal.accent);
      c.oval('accent', 'Accent / label drop', cx, 658, 30, 40, pal.light);
      c.shape('body', 'Body / highlight', [[cx - 128, 450], [cx - 84, 450], [cx - 84, 790], [cx - 128, 790]], pal.light, 0.9, 0.55);
      c.oval('detail', 'Detail / bubble', cx + 70, 520, 17, 17, pal.light, 0.8);
      c.oval('detail', 'Detail / bubble', cx + 104, 462, 12, 12, pal.light, 0.8);
      c.shape('detail', 'Detail / neck ring', [[cx - 72, 282], [cx + 72, 282], [cx + 72, 318], [cx - 72, 318]], pal.shade);
      break;
    }
    case 'ladder': {
      c.limb('body', 'Body / rail', [[cx - 170, 190], [cx - 230, GROUND]], [40, 44], pal.body);
      c.limb('body', 'Body / rail', [[cx + 170, 190], [cx + 230, GROUND]], [40, 44], pal.body);
      for (let i = 0; i < 5; i++) {
        const t = i / 4, y = 300 + t * 440, half = 182 + t * 44;
        c.shape('detail', 'Detail / rung', [[cx - half, y], [cx + half, y], [cx + half, y + 40], [cx - half, y + 40]], i % 2 ? pal.accent : pal.shade);
      }
      c.oval('accent', 'Accent / rail cap', cx - 170, 186, 30, 24, pal.accent);
      c.oval('accent', 'Accent / rail cap', cx + 170, 186, 30, 24, pal.accent);
      break;
    }
    case 'sewingmachine': {
      // Base, pillar, arm, needle head, spool, handwheel. Fabric
      // lies ON the base under the needle (round 8: it was drawn
      // first and the base buried all but a pink sliver).
      const stitching = c.plan.pose === 'stitching';
      c.poly('body', 'Body / base', [[cx - 320, 742], [cx + 320, 742], [cx + 320, 826], [cx - 320, 826]], pal.body);
      c.shape('detail', 'Detail / fabric', [
        [cx - 386, 736], [cx - 96, 736], [cx - 116, 812], [cx - 360, 812],
      ], '#f2a9c4');
      c.shape('detail', 'Detail / fabric fold', [[cx - 386, 736], [cx - 300, 736], [cx - 316, 812], [cx - 360, 812]], '#e58bb0', 0.9, 0.85);
      if (stitching) {
        // Dashed stitch row running through the fabric under the
        // needle, loose thread tail behind it.
        for (let i = 0; i < 7; i++)
          c.line('detail', 'Detail / stitch', [[cx - 348 + i * 34, 778], [cx - 330 + i * 34, 778]], '#c84b54', 8);
        c.line('accent', 'Accent / thread tail', [[cx - 348, 778], [cx - 396, 796], [cx - 420, 776]], pal.accent, 6);
      } else
        c.line('detail', 'Detail / stitch line', [[cx - 344, 778], [cx - 140, 778]], '#c84b54', 7);
      c.poly('body', 'Body / pillar', [[cx + 196, 330], [cx + 320, 330], [cx + 320, 742], [cx + 196, 742]], pal.body);
      c.poly('body', 'Body / arm', [[cx - 300, 330], [cx + 320, 330], [cx + 320, 472], [cx - 300, 472]], pal.body);
      c.poly('body', 'Body / head', [[cx - 300, 330], [cx - 176, 330], [cx - 176, 640], [cx - 300, 640]], pal.shade);
      c.limb('detail', 'Detail / needle bar', [[cx - 238, 640], [cx - 238, stitching ? 770 : 742]], [22, 16], pal.detail);
      // Needle down through the fabric when stitching (round 8).
      c.line('detail', 'Detail / needle', [[cx - 238, 700], [cx - 238, stitching ? 800 : 786]], '#e8e2d4', 7);
      if (stitching) {
        c.oval('detail', 'Detail / needle hole', cx - 238, 788, 13, 8, pal.detail);
        for (const dx of [-30, 30])
          c.line('detail', 'Detail / needle motion', [[cx - 238 + dx, 676], [cx - 238 + dx, 726]], pal.shade, 7);
      }
      c.shape('detail', 'Detail / presser foot', [[cx - 276, 742], [cx - 200, 742], [cx - 200, 764], [cx - 276, 764]], pal.detail);
      // Spool + thread path to the needle.
      c.limb('detail', 'Detail / spool pin', [[cx - 60, 330], [cx - 60, 252]], [14, 14], pal.detail);
      c.shape('accent', 'Accent / thread spool', [[cx - 96, 252], [cx - 24, 252], [cx - 24, 330], [cx - 96, 330]], pal.accent);
      for (let i = 0; i < 3; i++) c.line('accent', 'Accent / thread wrap', [[cx - 96, 272 + i * 20], [cx - 24, 272 + i * 20]], pal.light, 6);
      c.line('accent', 'Accent / thread', [[cx - 60, 292], [cx - 238, 520], [cx - 238, 700]], pal.accent, 6);
      // Handwheel on the right with spokes.
      c.oval('detail', 'Detail / handwheel', cx + 372, 470, 92, 92, pal.detail);
      c.oval('detail', 'Detail / handwheel inner', cx + 372, 470, 64, 64, '#f6f2e6');
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2 + 0.4;
        c.line('detail', 'Detail / handwheel spoke', [[cx + 372, 470], [cx + 372 + Math.cos(a) * 62, 470 + Math.sin(a) * 62]], pal.detail, 13);
      }
      c.oval('accent', 'Accent / stitch dial', cx + 258, 556, 40, 40, pal.accent);
      c.line('accent', 'Accent / dial mark', [[cx + 258, 556], [cx + 282, 532]], pal.detail, 8);
      if (stitching)
        for (const [r, a0] of [[118, -2.4], [146, 0.5]] as [number, number][]) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 8; k++) {
            const a = a0 + (k / 8) * 1.5;
            arc.push([cx + 372 + Math.cos(a) * r, 470 + Math.sin(a) * r]);
          }
          c.line('detail', 'Detail / handwheel motion', arc, pal.shade, 10);
        }
      break;
    }
    case 'typewriter': {
      // Paper rising behind the carriage, ruled lines only.
      // Ejecting (round 8): sheet shot higher, top curling over in
      // a roll, motion arcs off the carriage.
      const ejecting = c.plan.pose === 'ejecting';
      // Paper edge shade so the sheet reads against a cream card.
      c.shape('detail', 'Detail / paper shade', ejecting
        ? [[cx - 182, 470], [cx - 172, 164], [cx - 46, 110], [cx + 164, 98], [cx + 230, 154], [cx + 220, 470]]
        : [[cx - 182, 470], [cx - 162, 182], [cx + 210, 182], [cx + 230, 470]], '#d8cdb2');
      if (ejecting) {
        c.shape('detail', 'Detail / paper', [
          [cx - 196, 470], [cx - 186, 150], [cx - 60, 96], [cx + 150, 84],
          [cx + 216, 140], [cx + 206, 470],
        ], '#fbf7ea');
        c.oval('detail', 'Detail / paper curl', cx + 168, 118, 58, 44, '#efe6cf');
        c.oval('detail', 'Detail / paper curl inner', cx + 168, 118, 32, 24, '#fbf7ea');
        for (let i = 0; i < 6; i++)
          c.line('detail', 'Detail / paper line', [[cx - 128 + (i % 2) * 22, 196 + i * 44], [cx + 118 - (i % 3) * 30, 190 + i * 44]], '#b9c6cc', 9);
        for (const [dx, dy] of [[-268, 300], [268, 280], [-292, 410], [292, 400]] as [number, number][])
          c.line('detail', 'Detail / eject arc', [[cx + dx, dy + 52], [cx + dx * 1.08, dy], [cx + dx, dy - 52]], pal.shade, 10);
      } else {
        c.shape('detail', 'Detail / paper', [[cx - 196, 470], [cx - 176, 168], [cx + 196, 168], [cx + 216, 470]], '#fbf7ea');
        for (let i = 0; i < 5; i++)
          c.line('detail', 'Detail / paper line', [[cx - 128 + (i % 2) * 22, 252 + i * 44], [cx + 128 - (i % 3) * 30, 252 + i * 44]], '#b9c6cc', 9);
      }
      // Carriage roller + end knobs.
      c.shape('body', 'Body / carriage', [[cx - 316, 452], [cx + 316, 452], [cx + 316, 524], [cx - 316, 524]], pal.detail);
      c.oval('detail', 'Detail / carriage knob', cx - 348, 488, 36, 36, pal.accent);
      c.oval('detail', 'Detail / carriage knob', cx + 348, 488, 36, 36, pal.accent);
      c.line('detail', 'Detail / return lever', [[cx - 316, 466], [cx - 410, 402]], pal.detail, 16);
      c.oval('detail', 'Detail / lever tip', cx - 414, 398, 20, 20, pal.accent);
      // Wedge body.
      c.shape('body', 'Body', [
        [cx - 316, 524], [cx + 316, 524], [cx + 368, 826], [cx - 368, 826],
      ], pal.body);
      c.shape('body', 'Body / top plate', [[cx - 316, 524], [cx + 316, 524], [cx + 330, 586], [cx - 330, 586]], pal.shade);
      // Three rows of round keys, staggered.
      for (let row = 0; row < 3; row++) {
        const n = 9 - row, y = 634 + row * 58;
        for (let i = 0; i < n; i++) {
          const kx = cx + (i - (n - 1) / 2) * 68 + row * 10;
          c.oval('detail', 'Detail / key', kx, y, 27, 24, pal.detail);
          c.oval('accent', 'Accent / key top', kx, y - 3, 19, 16, pal.accent);
        }
      }
      c.shape('detail', 'Detail / space bar', [[cx - 170, 788], [cx + 170, 788], [cx + 170, 822], [cx - 170, 822]], pal.detail);
      break;
    }
    case 'gramophone': {
      // Enormous flared horn behind, on a support arm (round 8).
      c.limb('detail', 'Detail / horn support', [[cx + 196, 640], [cx + 268, 430], [cx + 218, 330]], [30, 26, 22], pal.detail);
      c.shape('accent', 'Accent / horn', [
        [cx + 218, 330], [cx + 96, 150], [cx - 120, 92], [cx - 316, 128],
        [cx - 368, 300], [cx - 268, 452], [cx - 60, 486], [cx + 130, 420],
      ], pal.accent);
      c.oval('accent', 'Accent / horn bell', cx - 238, 292, 118, 168, mix(pal.accent, '#f6eedd', 0.34));
      c.oval('accent', 'Accent / horn throat', cx - 196, 306, 66, 102, pal.shade, 0.85);
      for (const [x0, y0, x1, y1] of [[-316, 128, -196, 306], [-120, 92, -196, 306], [96, 150, -150, 330], [-268, 452, -196, 306]] as [number, number, number, number][])
        c.line('accent', 'Accent / horn rib', [[cx + x0, y0], [cx + x1, y1]], pal.shade, 8);
      c.limb('detail', 'Detail / horn neck', [[cx + 130, 420], [cx + 218, 330]], [44, 34], pal.detail);
      // Wooden box base with panel + feet.
      c.shape('body', 'Body / box', [[cx - 300, 640], [cx + 300, 640], [cx + 272, 812], [cx - 272, 812]], pal.body);
      c.shape('body', 'Body / box panel', [[cx - 238, 690], [cx + 238, 690], [cx + 222, 778], [cx - 222, 778]], pal.shade, 0.9, 0.65);
      c.oval('detail', 'Detail / foot', cx - 226, 826, 44, 17, pal.detail);
      c.oval('detail', 'Detail / foot', cx + 226, 826, 44, 17, pal.detail);
      // Turntable + record + label + tonearm.
      c.oval('detail', 'Detail / turntable', cx - 40, 636, 238, 52, pal.detail);
      c.oval('detail', 'Detail / record', cx - 40, 626, 216, 46, '#26303f');
      c.oval('accent', 'Accent / record label', cx - 40, 624, 74, 19, '#c84b54');
      c.oval('detail', 'Detail / spindle', cx - 40, 622, 11, 7, pal.light);
      c.limb('detail', 'Detail / tonearm', [[cx + 238, 612], [cx + 128, 560], [cx + 44, 606]], [30, 24, 20], pal.detail);
      c.oval('detail', 'Detail / tonearm base', cx + 244, 618, 36, 30, pal.shade);
      c.shape('detail', 'Detail / needle head', [[cx + 22, 596], [cx + 70, 592], [cx + 62, 630], [cx + 28, 630]], pal.accent);
      // Winding crank on the right side. Turning (round 9): the
      // handle swung up mid-turn, motion arcs around its circle,
      // record groove arcs showing the disc spinning.
      const turning = c.plan.pose === 'rotating';
      if (turning) {
        for (const [r, a0] of [[86, -2.6], [112, 0.4]] as [number, number][]) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 8; k++) {
            const a = a0 + (k / 8) * 1.6;
            arc.push([cx + 330 + Math.cos(a) * r, 726 + Math.sin(a) * r]);
          }
          c.line('detail', 'Detail / crank motion', arc, pal.shade, 10);
        }
        c.oval('detail', 'Detail / record groove', cx - 40, 626, 168, 35, 'none');
        c.line('detail', 'Detail / record groove arc', [[cx - 208, 618], [cx - 120, 598], [cx - 20, 594]], pal.light, 8);
        c.limb('detail', 'Detail / crank', [[cx + 292, 726], [cx + 372, 726], [cx + 404, 652]], [22, 20, 18], pal.detail);
        c.oval('detail', 'Detail / crank handle', cx + 412, 632, 30, 38, pal.accent);
      } else {
        c.limb('detail', 'Detail / crank', [[cx + 292, 726], [cx + 366, 726], [cx + 366, 792]], [22, 20, 18], pal.detail);
        c.oval('detail', 'Detail / crank handle', cx + 366, 806, 24, 30, pal.body);
      }
      // Music notes rising from the horn (shapes, never text).
      for (const [dx, dy, r] of [[-330, 92, 20], [-252, 52, 16], [-392, 196, 15]] as [number, number, number][]) {
        c.oval('accent', 'Accent / music note', cx + dx, dy, r, r * 0.8, pal.shade);
        c.line('accent', 'Accent / music note stem', [[cx + dx + r - 3, dy], [cx + dx + r - 3, dy - 52]], pal.shade, 8);
      }
      break;
    }
    case 'lantern': {
      // Carry handle, vented cap, caged glass with flame, tank base.
      // Swinging (round 9): the whole lantern rotates about the
      // handle grip after drawing; swing arcs stay unrotated.
      const lanternStart = c.commands.length;
      c.line('detail', 'Detail / handle', [[cx - 150, 300], [cx - 158, 168], [cx, 104], [cx + 158, 168], [cx + 150, 300]], pal.detail, 20);
      c.oval('detail', 'Detail / handle grip', cx, 102, 52, 20, pal.body);
      c.shape('body', 'Body / cap', [[cx - 196, 316], [cx - 128, 232], [cx + 128, 232], [cx + 196, 316]], pal.body);
      c.shape('body', 'Body / cap shade', [[cx - 196, 316], [cx + 196, 316], [cx + 172, 352], [cx - 172, 352]], pal.shade);
      for (const dx of [-96, -32, 32, 96])
        c.line('detail', 'Detail / vent', [[cx + dx, 258], [cx + dx, 300]], pal.detail, 11);
      // Glass chamber + glow + flame.
      c.shape('detail', 'Detail / glass', [[cx - 150, 352], [cx + 150, 352], [cx + 168, 640], [cx - 168, 640]], '#f6e7c8', 0.9, 0.95);
      c.oval('accent', 'Accent / glow', cx, 500, 118, 128, pal.accent, 0.45);
      c.shape('accent', 'Accent / flame', [
        [cx, 392], [cx + 52, 486], [cx + 34, 566], [cx - 34, 566], [cx - 52, 486],
      ], pal.accent);
      c.shape('accent', 'Accent / flame core', [
        [cx, 462], [cx + 26, 516], [cx + 16, 566], [cx - 16, 566], [cx - 26, 516],
      ], '#fbf3d8');
      c.shape('detail', 'Detail / wick', [[cx - 20, 566], [cx + 20, 566], [cx + 14, 612], [cx - 14, 612]], pal.detail);
      // Cage bars over the glass.
      for (const dx of [-150, -76, 76, 150])
        c.line('detail', 'Detail / cage bar', [[cx + dx, 352], [cx + dx * 1.1, 640]], pal.detail, 14);
      c.line('detail', 'Detail / cage ring', [[cx - 162, 496], [cx + 162, 496]], pal.detail, 12);
      // Fuel tank base + wick knob + feet.
      c.shape('body', 'Body / tank', [[cx - 206, 640], [cx + 206, 640], [cx + 178, 788], [cx - 178, 788]], pal.body);
      c.shape('body', 'Body / tank shade', [[cx - 206, 640], [cx + 206, 640], [cx + 196, 696], [cx - 196, 696]], pal.shade, 0.9, 0.8);
      c.oval('accent', 'Accent / wick knob', cx + 128, 724, 34, 34, pal.accent);
      c.line('accent', 'Accent / knob mark', [[cx + 128, 724], [cx + 150, 702]], pal.detail, 8);
      c.oval('detail', 'Detail / foot', cx - 140, 806, 52, 18, pal.detail);
      c.oval('detail', 'Detail / foot', cx + 140, 806, 52, 18, pal.detail);
      // Light rays around the glass.
      for (const [x0, y0, x1, y1] of [[-238, 420, -300, 392], [-248, 540, -316, 548], [238, 420, 300, 392], [248, 540, 316, 548]] as [number, number, number, number][])
        c.line('accent', 'Accent / light ray', [[cx + x0, y0], [cx + x1, y1]], pal.accent, 13);
      if (c.plan.pose === 'swinging') {
        const ang = 0.17, px = cx, py = 96, cos = Math.cos(ang), sin = Math.sin(ang);
        const rot = (x: number, y: number): [number, number] =>
          [px + (x - px) * cos - (y - py) * sin, py + (x - px) * sin + (y - py) * cos];
        for (const cmd of c.commands.slice(lanternStart)) {
          if (cmd.kind !== 'path') continue;
          for (const n of cmd.path.nodes) {
            const [nx, ny] = rot(n.x, n.y); n.x = nx; n.y = ny;
            if (n.in) n.in = rot(n.in[0], n.in[1]);
            if (n.out) n.out = rot(n.out[0], n.out[1]);
          }
        }
        for (const [r, a0] of [[690, 1.22], [762, 1.28]] as [number, number][]) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 10; k++) {
            const a = a0 + (k / 10) * 0.70;
            arc.push([px + Math.cos(a) * r, py + Math.sin(a) * r]);
          }
          c.line('detail', 'Detail / swing arc', arc, pal.shade, 10);
        }
        c.oval('detail', 'Detail / swing pivot', px, py, 20, 20, pal.detail);
      }
      break;
    }
    case 'wateringcan': {
      // Round 9: tank, long spout with rose head, two handles.
      const pouring = c.plan.pose === 'lowering' || c.plan.pose === 'carrying';
      c.limb('detail', 'Detail / rear handle', [[cx - 210, 470], [cx - 330, 560], [cx - 250, 700]], [34, 30, 34], pal.accent);
      c.shape('body', 'Body / tank', [
        [cx - 250, 430], [cx + 150, 430], [cx + 196, 560], [cx + 170, 790],
        [cx - 220, 790], [cx - 268, 580],
      ], pal.body);
      c.shape('body', 'Body / tank shade', [
        [cx - 250, 430], [cx - 90, 430], [cx - 110, 790], [cx - 220, 790], [cx - 268, 580],
      ], pal.shade, 0.9, 0.55);
      c.oval('detail', 'Detail / filler opening', cx - 40, 428, 104, 30, pal.detail);
      c.oval('detail', 'Detail / filler inner', cx - 40, 424, 78, 20, '#2c4a3a');
      c.line('detail', 'Detail / top handle', [[cx - 190, 452], [cx - 120, 330], [cx + 60, 330], [cx + 130, 452]], pal.accent, 30);
      // Long spout down to the rose head.
      c.limb('body', 'Body / spout', [[cx + 150, 640], [cx + 300, 560], [cx + 396, 452]], [64, 48, 38], pal.body);
      c.shape('detail', 'Detail / rose head', [
        [cx + 356, 392], [cx + 452, 420], [cx + 470, 492], [cx + 386, 512], [cx + 344, 452],
      ], pal.accent);
      for (const [dx, dy] of [[392, 446], [420, 462], [400, 482], [436, 492]] as [number, number][])
        c.oval('detail', 'Detail / rose hole', cx + dx, dy, 8, 8, pal.detail);
      // Sprinkle drops falling from the rose.
      for (const [dx, dy, r] of [[368, 556, 15], [420, 596, 18], [466, 552, 14], [392, 656, 16], [448, 686, 15], [500, 626, 13]] as [number, number, number][]) {
        c.shape('accent', 'Accent / water drop', [
          [cx + dx, dy - r * 1.5], [cx + dx + r, dy + r * 0.6], [cx + dx, dy + r], [cx + dx - r, dy + r * 0.6],
        ], '#7fc4d8');
      }
      c.oval('accent', 'Accent / puddle', cx + 420, 812, 118, 22, '#a8d8e8', 0.85);
      void pouring;
      break;
    }
    case 'trafficlight': {
      // Round 9: pole + hooded three-lamp box, green lit.
      c.poly('detail', 'Detail / base', [[cx - 96, 792], [cx + 96, 792], [cx + 118, 844], [cx - 118, 844]], pal.detail);
      c.shape('detail', 'Detail / pole', [[cx - 30, 300], [cx + 30, 300], [cx + 30, 806], [cx - 30, 806]], pal.detail);
      c.poly('body', 'Body / signal box', [
        [cx - 142, 92], [cx + 142, 92], [cx + 142, 668], [cx - 142, 668],
      ], pal.body);
      c.poly('body', 'Body / box shade', [[cx - 142, 92], [cx - 84, 92], [cx - 84, 668], [cx - 142, 668]], pal.shade, 0.7);
      // Round 10: "red light" lights the RED lamp (amber/green too);
      // default stays green.
      const litLamp = /\bred light\b|\bstop light\b/.test(c.plan.prompt.toLowerCase()) ? 0
        : /\b(amber|yellow) light\b/.test(c.plan.prompt.toLowerCase()) ? 1 : 2;
      const lamps: [number, string, boolean][] = [[206, '#c84b54', litLamp === 0], [380, '#e8a83c', litLamp === 1], [554, '#4d9161', litLamp === 2]];
      for (const [ly, colour, lit] of lamps) {
        if (lit) c.oval('accent', 'Accent / lamp glow', cx, ly, 112, 112, colour, 0.30);
        c.shape('detail', 'Detail / lamp hood', [
          [cx - 96, ly - 66], [cx + 96, ly - 66], [cx + 78, ly - 22], [cx - 78, ly - 22],
        ], pal.detail);
        c.oval('detail', 'Detail / lamp rim', cx, ly, 76, 76, pal.detail);
        c.oval('accent', 'Accent / lamp', cx, ly, 62, 62, colour, lit ? 1 : 0.45);
        c.oval('accent', 'Accent / lamp shine', cx - 22, ly - 24, 17, 17, '#ffffff', lit ? 0.85 : 0.4);
      }
      break;
    }
    case 'grandfatherclock': {
      // Round 10: tall longcase — arched hood, cream dial, glass
      // door with pendulum + weights, plinth feet.
      c.shape('body', 'Body / case', [
        [cx - 150, 840], [cx - 150, 300], [cx - 176, 300], [cx - 176, 168],
        [cx - 110, 84], [cx + 110, 84], [cx + 176, 168], [cx + 176, 300],
        [cx + 150, 300], [cx + 150, 840],
      ], pal.body);
      c.shape('detail', 'Detail / case shade', [[cx - 150, 840], [cx - 150, 300], [cx - 104, 300], [cx - 104, 840]], pal.shade, 0.9, 0.65);
      for (const fx of [-150, 92])
        c.shape('detail', 'Detail / bracket foot', [[cx + fx, 840], [cx + fx + 58, 840], [cx + fx + 58, 872], [cx + fx, 872]], pal.detail);
      c.shape('accent', 'Accent / hood trim', [[cx - 158, 300], [cx + 158, 300], [cx + 158, 330], [cx - 158, 330]], pal.accent);
      // Dial: cream face, gold rim, ticks, two hands, centre pin.
      c.oval('accent', 'Accent / dial rim', cx, 202, 126, 126, pal.accent);
      c.oval('detail', 'Detail / dial', cx, 202, 110, 110, '#f6f2e6');
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        c.line('detail', 'Detail / dial tick', [
          [cx + Math.cos(a) * 88, 202 + Math.sin(a) * 88], [cx + Math.cos(a) * 101, 202 + Math.sin(a) * 101],
        ], pal.detail, 7);
      }
      c.line('detail', 'Detail / hour hand', [[cx, 202], [cx + 44, 160]], pal.ink, 13);
      c.line('detail', 'Detail / minute hand', [[cx, 202], [cx - 20, 118]], pal.ink, 10);
      c.oval('detail', 'Detail / centre pin', cx, 202, 13, 13, pal.accent);
      c.oval('detail', 'Detail / finial', cx, 62, 22, 26, pal.accent);
      // Glass door: pendulum swinging, two weights hanging.
      c.shape('detail', 'Detail / glass door', [[cx - 104, 372], [cx + 104, 372], [cx + 104, 796], [cx - 104, 796]], '#dceef5', 0.9, 0.9);
      c.line('detail', 'Detail / door frame', [[cx - 104, 372], [cx + 104, 372], [cx + 104, 796], [cx - 104, 796], [cx - 104, 372]], pal.detail, 12);
      for (const wx of [-64, 64]) {
        c.line('detail', 'Detail / weight cord', [[cx + wx, 384], [cx + wx, 540]], pal.detail, 6);
        c.shape('accent', 'Accent / weight', [[cx + wx - 20, 540], [cx + wx + 20, 540], [cx + wx + 16, 648], [cx + wx - 16, 648]], pal.accent);
      }
      c.limb('detail', 'Detail / pendulum rod', [[cx, 384], [cx + 44, 668]], [11, 11], pal.detail);
      c.oval('accent', 'Accent / pendulum bob', cx + 50, 700, 44, 44, pal.accent);
      c.oval('accent', 'Accent / pendulum shine', cx + 34, 684, 14, 14, '#ffffff', 0.8);
      c.line('detail', 'Detail / swing arc', [[cx - 84, 742], [cx, 768], [cx + 88, 736]], '#bfe0ea', 9);
      if (c.plan.pose === 'swinging') {
        // Round 11: the swing reads — ghost bob at the other end of
        // the arc, bold arc, tick marks at both extremes.
        c.limb('detail', 'Detail / pendulum ghost rod', [[cx, 384], [cx - 52, 668]], [9, 9], '#bfe0ea');
        c.oval('accent', 'Accent / pendulum ghost bob', cx - 58, 700, 40, 40, pal.accent, 0.38);
        c.line('detail', 'Detail / pendulum swing arc', [[cx - 92, 724], [cx - 40, 766], [cx + 30, 772], [cx + 96, 720]], '#7fc4d8', 14);
        for (const tx of [-92, 96])
          c.line('detail', 'Detail / swing tick', [[cx + tx, 694], [cx + tx, 742]], '#7fc4d8', 10);
      }
      c.oval('detail', 'Detail / door knob', cx + 128, 584, 14, 14, pal.accent);
      break;
    }
    case 'wheelbarrow': {
      // Round 10: tapered tray heaped with soil + plant, one big
      // spoked wheel front, legs + handles behind.
      c.limb('detail', 'Detail / handle', [[300, 540], [104, 600]], [32, 26], pal.accent);
      c.limb('detail', 'Detail / handle', [[336, 606], [146, 688]], [28, 22], pal.shade);
      c.limb('detail', 'Detail / leg', [[330, 640], [306, 824]], [26, 22], pal.detail);
      c.limb('detail', 'Detail / leg', [[430, 656], [446, 824]], [26, 22], pal.detail);
      // Soil heap + leafy plant first (behind the tray rim).
      c.shape('detail', 'Detail / soil heap', [
        [196, 452], [340, 386], [560, 376], [742, 420], [790, 462], [240, 478],
      ], '#6e4a2a');
      for (const [dx, dy, r] of [[-120, 396, 20], [30, 372, 24], [150, 402, 18]] as [number, number, number][])
        c.oval('detail', 'Detail / soil clod', cx + dx, dy, r, r * 0.72, '#8a5f3d');
      c.limb('accent', 'Accent / plant stem', [[520, 368], [512, 268]], [18, 14], '#4d9161');
      for (const [dx, dy, w] of [[-66, 252, 62], [58, 238, 68], [-6, 196, 58]] as [number, number, number][])
        c.oval('accent', 'Accent / plant leaf', 520 + dx, dy, w, w * 0.52, '#5da85f');
      c.oval('accent', 'Accent / flower', 520, 176, 30, 30, '#cf7299');
      c.oval('accent', 'Accent / flower centre', 520, 176, 13, 13, '#e8c84a');
      // Tray (round 11: flatter and wider — straight shallow pan,
      // not a deep bowl; poly keeps the sides straight).
      c.poly('body', 'Body / tray', [
        [128, 458], [842, 458], [756, 600], [252, 600],
      ], pal.body);
      c.poly('body', 'Body / tray shade', [[128, 458], [300, 458], [356, 600], [252, 600]], pal.shade, 0.85);
      c.poly('accent', 'Accent / tray rim', [[104, 432], [866, 432], [852, 466], [118, 466]], pal.accent);
      c.line('detail', 'Detail / tray rib', [[360, 484], [410, 584]], pal.shade, 12);
      c.line('detail', 'Detail / tray rib', [[560, 484], [578, 584]], pal.shade, 12);
      // Front wheel with spokes + fork.
      c.limb('detail', 'Detail / wheel fork', [[664, 640], [736, 736]], [24, 20], pal.detail);
      const ring: Pt[] = [];
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ring.push([756 + Math.cos(a) * 104, 742 + Math.sin(a) * 104]); }
      c.line('detail', 'Detail / tire', [...ring, ring[0]], pal.ink, 30);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        c.line('detail', 'Detail / spoke', [[756, 742], [756 + Math.cos(a) * 88, 742 + Math.sin(a) * 88]], pal.accent, 9);
      }
      c.oval('detail', 'Detail / hub', 756, 742, 24, 24, pal.detail);
      break;
    }
    case 'ferriswheel': {
      // Round 10: rim ring + spokes + eight hanging cabins, A-frame.
      const wy = 430, wr = 322;
      // Round 11 rotating: cabins sit at half-step angles (none at
      // the very top), rim lights trail, motion arcs sweep the rim.
      const spin = c.plan.pose === 'rotating' ? Math.PI / 8 : 0;
      for (const sgn of [-1, 1])
        c.limb('detail', 'Detail / support leg', [[cx, wy], [cx + sgn * 286, 846]], [34, 30], pal.detail);
      c.limb('detail', 'Detail / cross brace', [[cx - 196, 712], [cx + 196, 712]], [20, 20], pal.shade);
      for (const sgn of [-1, 1])
        c.shape('detail', 'Detail / foot pad', [[cx + sgn * 286 - 56, 846], [cx + sgn * 286 + 56, 846], [cx + sgn * 286 + 56, 874], [cx + sgn * 286 - 56, 874]], pal.detail);
      const ring: Pt[] = [];
      for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; ring.push([cx + Math.cos(a) * wr, wy + Math.sin(a) * wr]); }
      c.line('body', 'Body / rim', [...ring, ring[0]], pal.body, 26);
      const inner: Pt[] = [];
      for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; inner.push([cx + Math.cos(a) * wr * 0.72, wy + Math.sin(a) * wr * 0.72]); }
      c.line('body', 'Body / inner rim', [...inner, inner[0]], pal.shade, 13);
      const cabinColours = ['#c84b54', '#e8a83c', '#398f91', '#8c61b7', '#4d9161', '#cf7299', '#4379c8', '#da8946'];
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 - Math.PI / 2 + spin;
        const px = cx + Math.cos(a) * wr, py = wy + Math.sin(a) * wr;
        c.line('detail', 'Detail / spoke', [[cx, wy], [px, py]], pal.detail, 11);
        c.oval('accent', 'Accent / rim light', px, py, 15, 15, '#f6e7c8');
        // Cabin hangs upright below its rim point.
        c.line('detail', 'Detail / cabin hanger', [[px, py], [px, py + 34]], pal.detail, 10);
        c.shape('accent', 'Accent / cabin', [
          [px - 52, py + 58], [px, py + 30], [px + 52, py + 58], [px + 44, py + 118], [px - 44, py + 118],
        ], cabinColours[i]);
        c.shape('detail', 'Detail / cabin window', [[px - 32, py + 66], [px + 32, py + 66], [px + 28, py + 100], [px - 28, py + 100]], '#bfe0ea');
      }
      if (spin) for (const a0 of [-2.5, -0.7, 1.1]) {
        const arc: Pt[] = [];
        for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * 0.62; arc.push([cx + Math.cos(a) * (wr + 44), wy + Math.sin(a) * (wr + 44)]); }
        c.line('pattern', 'Pattern / rotation arc', arc, '#7fc4d8', 13);
        const ae = a0 + 0.62;
        c.poly('pattern', 'Pattern / rotation arrow', [
          [cx + Math.cos(ae) * (wr + 44), wy + Math.sin(ae) * (wr + 44)],
          [cx + Math.cos(ae + 0.16) * (wr + 22), wy + Math.sin(ae + 0.16) * (wr + 22)],
          [cx + Math.cos(ae + 0.20) * (wr + 66), wy + Math.sin(ae + 0.20) * (wr + 66)],
        ], '#7fc4d8');
      }
      c.oval('accent', 'Accent / hub', cx, wy, 46, 46, pal.accent);
      c.oval('detail', 'Detail / hub centre', cx, wy, 20, 20, pal.detail);
      break;
    }
    case 'saxophone': {
      // Round 11: golden J body, pearl keys, enormous bell.
      c.limb('detail', 'Detail / neck', [[cx + 120, 300], [cx + 196, 196], [cx + 268, 168]], [44, 38, 32], pal.body);
      c.shape('detail', 'Detail / mouthpiece', [[cx + 252, 140], [cx + 356, 116], [cx + 364, 152], [cx + 268, 184]], pal.detail);
      c.limb('detail', 'Detail / ligature', [[cx + 262, 172], [cx + 300, 162]], [40, 38], pal.accent);
      // Straight tube down, U-bow at the bottom, bell tube rising.
      c.limb('body', 'Body / tube', [[cx + 96, 292], [cx + 84, 560], [cx + 96, 720]], [104, 112, 116], pal.body);
      c.limb('body', 'Body / bow', [[cx + 96, 720], [cx - 6, 800], [cx - 116, 760], [cx - 140, 640]], [116, 120, 116, 110], pal.body);
      c.limb('detail', 'Detail / bow guard', [[cx + 40, 796], [cx - 60, 812]], [26, 26], pal.accent);
      // The bell: enormous flare facing the viewer.
      c.shape('accent', 'Accent / bell', [
        [cx - 196, 640], [cx - 330, 470], [cx - 356, 330], [cx - 250, 252],
        [cx - 84, 252], [cx - 6, 356], [cx - 30, 520], [cx - 84, 640],
      ], pal.body);
      c.oval('accent', 'Accent / bell rim', cx - 172, 330, 150, 108, pal.accent);
      c.oval('detail', 'Detail / bell throat', cx - 172, 330, 116, 80, '#7a5514');
      c.oval('detail', 'Detail / bell depth', cx - 172, 342, 72, 48, '#54390c');
      c.line('accent', 'Accent / bell shine', [[cx - 272, 272], [cx - 210, 252]], '#fff3d0', 13);
      // Pearl key buttons down the tube + key guards.
      for (let i = 0; i < 6; i++) {
        const ky = 348 + i * 62;
        c.oval('detail', 'Detail / key cup', cx + 128, ky, 30, 26, pal.accent);
        c.oval('accent', 'Accent / pearl key', cx + 128, ky, 17, 15, '#f6f2e6');
        c.line('detail', 'Detail / key arm', [[cx + 84, ky], [cx + 112, ky]], pal.detail, 9);
      }
      for (const ky of [420, 560])
        c.oval('detail', 'Detail / side key', cx + 40, ky, 20, 28, pal.accent);
      c.limb('detail', 'Detail / thumb hook', [[cx + 150, 640], [cx + 208, 676]], [20, 16], pal.detail);
      // Music notes drifting from the bell (symbol only).
      for (const [nx, ny, nr] of [[-420, 220, 26], [-330, 128, 20], [-468, 356, 18]] as [number, number, number][]) {
        c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
        c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
        c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 30, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#8c61b7');
      }
      if (c.plan.pose === 'playing') {
        // Round 12 playing: a burst of bigger notes + sound arcs
        // pouring from the bell — the music IS the picture.
        for (const [nx, ny, nr] of [[-452, 96, 34], [-352, 40, 27], [-500, 252, 26], [-262, 84, 22]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note burst', cx + nx, ny, nr, nr * 0.78, '#c84b54');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#c84b54', 10);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 34, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#c84b54');
        }
        for (const rr of [196, 252]) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 10; k++) { const a = Math.PI * 0.78 + (k / 10) * Math.PI * 0.62; arc.push([cx - 172 + Math.cos(a) * rr, 330 + Math.sin(a) * rr * 0.8]); }
          c.line('pattern', 'Pattern / sound arc', arc, '#8c61b7', 12);
        }
      }
      break;
    }
    case 'harp': {
      // Round 13: golden triangle — pillar, curved neck,
      // diagonal soundboard, fanned strings.
      // Soundboard (diagonal, widening to the base).
      c.shape('body', 'Body / soundboard', [
        [cx + 216, 330], [cx + 292, 372], [cx - 96, GROUND], [cx - 196, GROUND],
      ], pal.accent);
      c.line('accent', 'Accent / soundboard stripe', [[cx + 238, 356], [cx - 128, GROUND - 16]], pal.body, 12);
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        c.oval('detail', 'Detail / sound hole', cx + 196 - t * 300, 420 + t * 330, 17 - t * 5, 13 - t * 4, pal.detail);
      }
      // Pillar on the left with capital + base.
      c.limb('body', 'Body / pillar', [[cx - 252, GROUND - 30], [cx - 252, 210]], [64, 52], pal.body);
      c.shape('accent', 'Accent / capital', [
        [cx - 316, 268], [cx - 252, 168], [cx - 188, 268], [cx - 252, 306],
      ], pal.accent);
      c.oval('accent', 'Accent / capital jewel', cx - 252, 240, 24, 24, '#c84b54');
      c.shape('body', 'Body / base', [[cx - 330, GROUND], [cx - 330, GROUND - 56], [cx - 60, GROUND - 56], [cx - 60, GROUND]], pal.accent);
      for (const px of [-286, -222, -158])
        c.shape('detail', 'Detail / pedal', [[cx + px, GROUND - 8], [cx + px + 40, GROUND - 8], [cx + px + 34, GROUND + 16], [cx + px + 6, GROUND + 16]], pal.detail);
      // Curved neck from capital sweeping to the soundboard top.
      c.limb('body', 'Body / neck', [
        [cx - 252, 196], [cx - 60, 150], [cx + 130, 196], [cx + 238, 330],
      ], [58, 52, 46, 40], pal.body);
      c.line('accent', 'Accent / neck inlay', [[cx - 236, 206], [cx - 56, 164], [cx + 122, 208], [cx + 222, 330]], pal.accent, 9);
      // Strings fanning neck -> soundboard, longest at the pillar.
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const nx = cx - 216 + t * 420, ny = 196 - Math.sin(t * Math.PI * 0.72) * 44 + t * t * 150;
        const sx2 = cx - 150 + t * 356, sy2 = GROUND - 70 - t * 430;
        c.line('detail', 'Detail / string', [[nx, ny + 26], [sx2, sy2]], i % 3 === 0 ? '#c84b54' : '#e8e2d4', 5);
        c.oval('detail', 'Detail / tuning pin', nx, ny + 14, 9, 9, pal.detail);
      }
      if (c.plan.pose === 'glissando') {
        // Round 14 glissando: a sweeping hand-arc across every
        // string, strings vibrating in a wave, note cascade.
        // Round 15: one soft S-curve hand sweep (round 14 read
        // as a stair/ladder), a paler echo under it, and gentle
        // curved vibration arcs where the hand has passed.
        const sweepPts = (off: number): Pt[] => {
          const pts: Pt[] = [];
          for (let k = 0; k <= 16; k++) {
            const t = k / 16;
            pts.push([cx - 196 + t * 420 + off, 296 + t * 372 - Math.sin(t * Math.PI) * 58 + off * 1.6]);
          }
          return pts;
        };
        c.line('pattern', 'Pattern / glissando sweep glow', sweepPts(0), '#e3d4f5', 26);
        c.line('pattern', 'Pattern / glissando sweep', sweepPts(0), '#8c61b7', 11);
        c.line('pattern', 'Pattern / glissando sweep echo', sweepPts(-30), '#c9a8e8', 6);
        for (let i = 0; i < 6; i++) {
          const t = 0.14 + i * 0.15, sx3 = cx - 196 + t * 420, sy3 = 296 + t * 372 - Math.sin(t * Math.PI) * 58;
          const arc: Pt[] = [];
          for (let k = 0; k <= 8; k++) { const a = -1.15 + (k / 8) * 2.3; arc.push([sx3 + Math.sin(a) * 30, sy3 + Math.cos(a) * 52 - 52]); }
          c.line('pattern', 'Pattern / string vibration', arc, '#8c61b7', 6);
        }
        // Sparkle where the hand leaves the last string.
        for (const [dx, dy] of [[238, 640], [268, 596], [206, 692]] as [number, number][])
          c.oval('pattern', 'Pattern / glissando sparkle', cx + dx, dy, 11, 11, '#f7c948', 0.95);
        for (const [nx, ny, nr] of [[-360, 300, 22], [-250, 200, 18], [330, 240, 20], [366, 420, 17], [300, 580, 15]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 28, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#8c61b7');
        }
      }
      if (c.plan.pose === 'playing')
        for (const [nx, ny, nr] of [[-380, 420, 23], [356, 300, 20], [330, 520, 17]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 28, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#8c61b7');
        }
      break;
    }
    case 'accordion': {
      // Round 13: pleated bellows between two end boxes.
      const top = 300, bot = 720;
      // Round 14 stretched: bellows pulled wide, end boxes
      // pushed to the frame edges, pleats opened flat, stretch
      // arrows + air streaks. Boxes shift via bx2 offset.
      const stretched = c.plan.pose === 'stretched';
      const pleats = stretched ? 11 : 7, pleatW = stretched ? 52 : 54;
      const bellowsHalf = pleats * pleatW / 2, bx2 = stretched ? 92 : 0;
      for (let i = 0; i < pleats; i++) {
        const x0 = cx - bellowsHalf + i * pleatW, inset = i % 2 ? (stretched ? 16 : 34) : 0;
        c.poly('accent', 'Accent / bellows pleat', [
          [x0, top + inset], [x0 + pleatW, top + (i % 2 ? 0 : (stretched ? 16 : 34))], [x0 + pleatW, bot - (i % 2 ? 0 : (stretched ? 16 : 34))], [x0, bot - inset],
        ], i % 2 ? pal.shade : pal.accent);
      }
      c.line('detail', 'Detail / bellows edge', [[cx - bellowsHalf, top], [cx + bellowsHalf, top]], pal.detail, 10);
      c.line('detail', 'Detail / bellows edge', [[cx - bellowsHalf, bot], [cx + bellowsHalf, bot]], pal.detail, 10);
      if (stretched) {
        for (const sgn of [-1, 1]) {
          c.line('pattern', 'Pattern / stretch arrow', [[cx + sgn * 300, 196], [cx + sgn * 452, 196]], '#8c61b7', 13);
          c.poly('pattern', 'Pattern / stretch arrow head', [[cx + sgn * 452, 196], [cx + sgn * 408, 172], [cx + sgn * 408, 220]], '#8c61b7');
          for (const dy of [-60, 0, 60])
            c.line('pattern', 'Pattern / air streak', [[cx + sgn * 330, 510 + dy], [cx + sgn * 430, 510 + dy]], '#bfe0ea', 9);
        }
      }
      // Left bass box with buttons + strap (shifted out when stretched).
      c.shape('body', 'Body / bass box', [[cx - 392 - bx2, top - 26], [cx - 196 - bx2, top - 26], [cx - 196 - bx2, bot + 26], [cx - 392 - bx2, bot + 26]], pal.body);
      c.shape('detail', 'Detail / bass grille', [[cx - 364 - bx2, top + 26], [cx - 268 - bx2, top + 26], [cx - 268 - bx2, bot - 120], [cx - 364 - bx2, bot - 120]], pal.detail);
      for (let r2 = 0; r2 < 4; r2++) for (let c2 = 0; c2 < 3; c2++)
        c.oval('accent', 'Accent / grille dot', cx - 340 - bx2 + c2 * 32, top + 70 + r2 * 62, 10, 10, pal.accent);
      for (let i = 0; i < 5; i++)
        c.oval('detail', 'Detail / bass button', cx - 232 - bx2, top + 70 + i * 76, 15, 15, '#f6f2e6');
      c.limb('detail', 'Detail / bass strap', [[cx - 392 - bx2, top + 90], [cx - 452 - bx2, 510], [cx - 392 - bx2, bot - 90]], [30, 34, 30], pal.detail);
      // Right treble box with piano keyboard.
      c.shape('body', 'Body / treble box', [[cx + 196 + bx2, top - 26], [cx + 392 + bx2, top - 26], [cx + 392 + bx2, bot + 26], [cx + 196 + bx2, bot + 26]], pal.body);
      c.shape('detail', 'Detail / keyboard bed', [[cx + 292 + bx2, top + 6], [cx + 380 + bx2, top + 6], [cx + 380 + bx2, bot - 6], [cx + 292 + bx2, bot - 6]], pal.detail);
      for (let i = 0; i < 9; i++) {
        const ky = top + 22 + i * 46;
        c.poly('accent', 'Accent / white key', [[cx + 300 + bx2, ky], [cx + 372 + bx2, ky], [cx + 372 + bx2, ky + 38], [cx + 300 + bx2, ky + 38]], '#f6f2e6');
        if (i % 7 !== 2 && i % 7 !== 6)
          c.poly('detail', 'Detail / black key', [[cx + 300 + bx2, ky + 28], [cx + 344 + bx2, ky + 28], [cx + 344 + bx2, ky + 54], [cx + 300 + bx2, ky + 54]], pal.ink);
      }
      for (let i = 0; i < 3; i++)
        c.oval('accent', 'Accent / register switch', cx + 242 + bx2, top + 90 + i * 110, 17, 17, '#e8c84a');
      c.line('accent', 'Accent / treble inlay', [[cx + 222 + bx2, top + 30], [cx + 222 + bx2, bot - 30]], pal.accent, 10);
      if (c.plan.pose === 'playing')
        for (const [nx, ny, nr] of [[-330, 170, 22], [40, 140, 19], [350, 180, 21]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 28, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#8c61b7');
        }
      break;
    }
    case 'greenhouse': {
      // Round 13: glazed house, plants inside, brick base.
      // Brick base.
      c.shape('detail', 'Detail / brick base', [[cx - 360, GROUND], [cx - 360, GROUND - 84], [cx + 360, GROUND - 84], [cx + 360, GROUND]], '#b3543d');
      for (const bx2 of [-300, -180, -60, 60, 180, 300])
        c.line('detail', 'Detail / brick joint', [[cx + bx2, GROUND - 80], [cx + bx2, GROUND - 6]], '#8a3d2c', 8);
      c.line('detail', 'Detail / brick course', [[cx - 356, GROUND - 42], [cx + 356, GROUND - 42]], '#8a3d2c', 8);
      // Glass walls + roof.
      c.poly('body', 'Body / glass wall', [[cx - 340, GROUND - 84], [cx - 340, 430], [cx + 340, 430], [cx + 340, GROUND - 84]], pal.body, 0.85);
      c.poly('body', 'Body / glass roof', [[cx - 372, 446], [cx, 196], [cx + 372, 446]], pal.body, 0.8);
      // Plants inside (behind the mullions).
      c.limb('accent', 'Accent / tree trunk', [[cx - 196, GROUND - 84], [cx - 196, 560]], [34, 26], '#8a5f3d');
      for (const [dx, dy, rr] of [[-196, 500, 92], [-262, 548, 64], [-130, 548, 64]] as [number, number, number][])
        c.oval('accent', 'Accent / tree canopy', cx + dx, dy, rr, rr * 0.84, pal.accent);
      for (const px of [120, 216, 300]) {
        c.poly('detail', 'Detail / plant pot', [[cx + px - 40, GROUND - 84], [cx + px + 40, GROUND - 84], [cx + px + 30, GROUND - 156], [cx + px - 30, GROUND - 156]], '#c96a43');
        for (const a of [-0.7, -0.25, 0.25, 0.7])
          c.limb('accent', 'Accent / plant leaf', [[cx + px, GROUND - 156], [cx + px + Math.sin(a) * 84, GROUND - 156 - Math.cos(a) * 104]], [22, 10], pal.accent);
        c.oval('accent', 'Accent / plant flower', cx + px, GROUND - 272, 20, 20, '#cf7299');
      }
      // Frame: mullions, eaves, ridge, finial.
      for (const mx of [-340, -204, -68, 68, 204, 340])
        c.line('detail', 'Detail / mullion', [[cx + mx, 430], [cx + mx, GROUND - 84]], '#f6f2e6', 13);
      c.line('detail', 'Detail / wall rail', [[cx - 340, 592], [cx + 340, 592]], '#f6f2e6', 12);
      c.line('detail', 'Detail / eaves', [[cx - 372, 446], [cx + 372, 446]], pal.detail, 16);
      for (const t of [0.25, 0.5, 0.75]) {
        c.line('detail', 'Detail / roof bar', [[cx - 372 + t * 372, 446 - t * 250], [cx - 372 + t * 372, 446]], '#f6f2e6', 11);
        c.line('detail', 'Detail / roof bar', [[cx + 372 - t * 372, 446 - t * 250], [cx + 372 - t * 372, 446]], '#f6f2e6', 11);
      }
      c.line('detail', 'Detail / roof slope', [[cx - 372, 446], [cx, 196], [cx + 372, 446]], pal.detail, 15);
      c.limb('detail', 'Detail / finial', [[cx, 196], [cx, 128]], [16, 12], pal.detail);
      c.oval('accent', 'Accent / finial ball', cx, 112, 22, 22, '#e8c84a');
      // Arched door centre with handle + step. Round 14 open:
      // door swung wide on its hinge, warm light + path spilling
      // out; growing: seedlings sprouting taller with growth
      // arrows and sun rays through the glass.
      if (c.plan.pose === 'open') {
        c.shape('detail', 'Detail / doorway glow', [
          [cx - 66, GROUND - 84], [cx - 66, 560], [cx, 508], [cx + 66, 560], [cx + 66, GROUND - 84],
        ], '#f7c948', 0.9, 0.95);
        c.shape('detail', 'Detail / door open', [
          [cx + 66, GROUND - 84], [cx + 66, 560], [cx + 168, 522], [cx + 176, GROUND - 124],
        ], pal.accent, 0.9, 0.96);
        c.line('detail', 'Detail / door glass', [[cx + 128, 548], [cx + 136, GROUND - 130]], '#f6f2e6', 10);
        c.oval('detail', 'Detail / door knob', cx + 182, 640, 12, 12, '#e8c84a');
        c.poly('pattern', 'Pattern / light spill', [[cx - 66, GROUND - 84], [cx + 66, GROUND - 84], [cx + 150, GROUND + 36], [cx - 150, GROUND + 36]], '#f7c948', 0.55);
        for (const [dx, dy] of [[-120, 470], [130, 440], [0, 400]] as [number, number][])
          c.oval('pattern', 'Pattern / doorway sparkle', cx + dx, dy, 12, 12, '#f7c948', 0.9);
      } else {
        c.shape('detail', 'Detail / door', [
          [cx - 66, GROUND - 84], [cx - 66, 560], [cx, 508], [cx + 66, 560], [cx + 66, GROUND - 84],
        ], pal.accent, 0.9, 0.92);
        c.line('detail', 'Detail / door glass', [[cx, 540], [cx, GROUND - 110]], '#f6f2e6', 10);
        c.oval('detail', 'Detail / door knob', cx + 40, 656, 12, 12, '#e8c84a');
      }
      if (c.plan.pose === 'growing') {
        for (const px of [-280, -120, 120, 280]) {
          c.limb('accent', 'Accent / seedling stem', [[cx + px, GROUND - 84], [cx + px, GROUND - 250]], [18, 12], pal.accent);
          c.shape('accent', 'Accent / seedling leaf', [[cx + px, GROUND - 250], [cx + px - 58, GROUND - 306], [cx + px - 6, GROUND - 330]], '#5da85f');
          c.shape('accent', 'Accent / seedling leaf', [[cx + px, GROUND - 250], [cx + px + 58, GROUND - 306], [cx + px + 6, GROUND - 330]], '#4d9161');
          c.line('pattern', 'Pattern / growth arrow', [[cx + px + 44, GROUND - 180], [cx + px + 44, GROUND - 300]], '#8c61b7', 10);
          c.poly('pattern', 'Pattern / growth arrow head', [[cx + px + 44, GROUND - 330], [cx + px + 28, GROUND - 296], [cx + px + 60, GROUND - 296]], '#8c61b7');
        }
        for (const [x0, y0, x1, y1] of [[-300, 250, -180, 430], [0, 210, 0, 400], [300, 250, 180, 430]] as [number, number, number, number][])
          c.line('pattern', 'Pattern / sun ray', [[cx + x0, y0], [cx + x1, y1]], '#f7c948', 12);
      }
      c.poly('detail', 'Detail / step', [[cx - 92, GROUND], [cx + 92, GROUND], [cx + 76, GROUND - 30], [cx - 76, GROUND - 30]], '#a4b5bd');
      // Glass shine.
      c.line('pattern', 'Pattern / glass shine', [[cx - 280, 520], [cx - 190, 660]], '#ffffff', 14);
      c.line('pattern', 'Pattern / glass shine', [[cx + 150, 330], [cx + 220, 420]], '#ffffff', 12);
      break;
    }
    case 'watermill': {
      // Round 11: stone house + enormous spoked wheel in a stream.
      const rotating = c.plan.pose === 'rotating';
      // Stream first, behind the wheel.
      c.shape('detail', 'Detail / stream', [
        [40, 796], [330, 756], [700, 770], [960, 800], [960, 884], [40, 884],
      ], '#7fc4d8');
      for (const [rx, ry, rw] of [[180, 830, 90], [560, 846, 120], [820, 826, 80]] as [number, number, number][])
        c.line('detail', 'Detail / ripple', [[rx - rw / 2, ry], [rx, ry - 12], [rx + rw / 2, ry]], '#dceef5', 10);
      // Mill house.
      c.shape('body', 'Body / mill house', [[470, 780], [470, 360], [850, 360], [850, 780]], pal.body);
      c.shape('detail', 'Detail / stone shade', [[470, 780], [470, 360], [566, 360], [566, 780]], pal.shade, 0.9, 0.55);
      for (const [sx, sy] of [[620, 470], [740, 540], [640, 650], [780, 430], [720, 710]] as [number, number][])
        c.oval('detail', 'Detail / stone', sx, sy, 44, 26, pal.shade, 0.5);
      c.poly('accent', 'Accent / roof', [[428, 372], [660, 196], [892, 372]], pal.accent);
      c.line('accent', 'Accent / roof ridge', [[428, 372], [660, 196], [892, 372]], pal.detail, 12);
      c.shape('detail', 'Detail / chimney', [[768, 300], [768, 196], [824, 196], [824, 330]], pal.detail);
      c.oval('detail', 'Detail / smoke', 800, 156, 34, 26, '#e8eef0', 0.85);
      c.oval('detail', 'Detail / smoke', 844, 112, 44, 32, '#e8eef0', 0.65);
      c.shape('detail', 'Detail / window', [[612, 440], [712, 440], [712, 548], [612, 548]], '#bfe0ea');
      c.line('detail', 'Detail / window cross', [[662, 440], [662, 548]], pal.detail, 10);
      c.line('detail', 'Detail / window cross', [[612, 494], [712, 494]], pal.detail, 10);
      c.shape('detail', 'Detail / door', [[716, 600], [812, 600], [812, 780], [716, 780]], pal.accent);
      c.oval('detail', 'Detail / door knob', 736, 694, 12, 12, pal.detail);
      // Waterwheel on the left wall, dipping into the stream.
      const wx = 300, wy = 560, wr = 238, spin = rotating ? Math.PI / 10 : 0;
      c.limb('detail', 'Detail / axle', [[wx, wy], [486, wy - 30]], [34, 30], pal.detail);
      const ring: Pt[] = [];
      for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; ring.push([wx + Math.cos(a) * wr, wy + Math.sin(a) * wr]); }
      c.line('accent', 'Accent / waterwheel rim', [...ring, ring[0]], pal.accent, 30);
      const inner: Pt[] = [];
      for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; inner.push([wx + Math.cos(a) * wr * 0.68, wy + Math.sin(a) * wr * 0.68]); }
      c.line('accent', 'Accent / waterwheel inner rim', [...inner, inner[0]], pal.shade, 14);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 + spin;
        const px = wx + Math.cos(a) * wr, py = wy + Math.sin(a) * wr;
        c.line('detail', 'Detail / spoke', [[wx, wy], [px, py]], pal.detail, 13);
        // Paddle board at the rim, tangent to the wheel.
        const tx = -Math.sin(a), ty = Math.cos(a);
        c.poly('accent', 'Accent / paddle', [
          [px - tx * 52, py - ty * 52], [px + tx * 52, py + ty * 52],
          [px + tx * 52 - Math.cos(a) * 40, py + ty * 52 - Math.sin(a) * 40],
          [px - tx * 52 - Math.cos(a) * 40, py - ty * 52 - Math.sin(a) * 40],
        ], i % 2 ? pal.shade : pal.accent);
      }
      c.oval('detail', 'Detail / hub', wx, wy, 40, 40, pal.detail);
      // Splash where the paddles leave the water.
      for (const [dx, dy, r] of [[-170, 238, 16], [-84, 268, 20], [30, 252, 15], [128, 226, 13]] as [number, number, number][])
        c.shape('detail', 'Detail / splash drop', [
          [wx + dx, wy + dy - r * 1.5], [wx + dx + r, wy + dy + r * 0.6], [wx + dx, wy + dy + r], [wx + dx - r, wy + dy + r * 0.6],
        ], '#a8d8e8');
      if (rotating) for (const a0 of [-2.6, 0.4]) {
        const arc: Pt[] = [];
        for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * 0.66; arc.push([wx + Math.cos(a) * (wr + 42), wy + Math.sin(a) * (wr + 42)]); }
        c.line('pattern', 'Pattern / rotation arc', arc, '#7fc4d8', 13);
      }
      if (rotating) {
        // Round 12: rotating splash reads — a spray fan thrown off
        // the rising paddles, foam crowns and wider ripples.
        for (const [dx, dy, r] of [[-238, 150, 22], [-196, 96, 18], [-262, 216, 17], [196, 190, 19], [238, 128, 15], [-120, 300, 24], [86, 306, 21]] as [number, number, number][])
          c.shape('detail', 'Detail / splash spray', [
            [wx + dx, wy + dy - r * 1.6], [wx + dx + r, wy + dy + r * 0.6], [wx + dx, wy + dy + r], [wx + dx - r, wy + dy + r * 0.6],
          ], '#cfeaf5');
        for (const [fx, fw] of [[-190, 120], [10, 150], [190, 104]] as [number, number][])
          c.oval('detail', 'Detail / foam crown', wx + fx, 812, fw / 2, 22, '#ffffff', 0.9);
        for (const [rx, ry, rw] of [[120, 862, 170], [470, 876, 210], [800, 858, 150]] as [number, number, number][])
          c.line('detail', 'Detail / ripple', [[rx - rw / 2, ry], [rx, ry - 14], [rx + rw / 2, ry]], '#ffffff', 11);
      }
      break;
    }
    case 'violin': {
      // Round 12: hourglass body, f-holes, scroll, bow across.
      // Neck + fingerboard first (behind body top).
      c.limb('detail', 'Detail / neck', [[cx + 60, 430], [cx + 252, 190]], [54, 44], pal.accent);
      c.shape('detail', 'Detail / fingerboard', [[cx + 18, 470], [cx + 238, 196], [cx + 286, 222], [cx + 84, 512]], pal.detail);
      // Scroll + pegbox.
      c.oval('detail', 'Detail / scroll', cx + 292, 168, 52, 52, pal.accent);
      c.oval('detail', 'Detail / scroll inner', cx + 292, 168, 30, 30, pal.shade);
      c.oval('detail', 'Detail / scroll centre', cx + 292, 168, 14, 14, pal.detail);
      for (const [px, py] of [[238, 196], [262, 232], [300, 206], [322, 240]] as [number, number][])
        c.oval('detail', 'Detail / tuning peg', cx + px, py, 15, 15, pal.detail);
      // Hourglass body: upper bout, pinched C-waist, wide lower bout.
      // Round 13: the hourglass waist pinches in hard between
      // proud C-bout corners — upper bout, narrow waist, wide
      // lower bout read at thumbnail size.
      // Round 14: lower bout less blobby — narrower, flatter
      // bottom edge, prouder C-corners, waist pinched tighter.
      c.shape('body', 'Body', [
        [cx - 84, 414], [cx + 96, 402], [cx + 188, 478], [cx + 104, 582], [cx + 196, 630],
        [cx + 238, 726], [cx + 176, 838], [cx + 20, 866], [cx - 168, 844], [cx - 252, 732],
        [cx - 224, 634], [cx - 114, 582], [cx - 214, 486],
      ], pal.body);
      c.line('accent', 'Accent / lower bout edge', [[cx - 210, 760], [cx - 120, 838], [cx + 60, 852], [cx + 190, 780]], pal.accent, 9);
      c.shape('body', 'Body / varnish shade', [
        [cx - 230, 486], [cx - 190, 560], [cx - 160, 622], [cx - 250, 690], [cx - 220, 818],
        [cx - 110, 848], [cx - 162, 640], [cx - 146, 500],
      ], pal.shade, 0.9, 0.55);
      c.line('accent', 'Accent / purfling', [[cx - 214, 520], [cx - 104, 600], [cx - 236, 700], [cx - 180, 800]], pal.accent, 8);
      c.line('accent', 'Accent / purfling', [[cx + 196, 512], [cx + 96, 598], [cx + 220, 696], [cx + 176, 798]], pal.accent, 8);
      // F-holes either side of the bridge.
      for (const sgn of [-1, 1]) {
        c.line('detail', 'Detail / f-hole', [
          [cx + sgn * 118, 596], [cx + sgn * 148, 668], [cx + sgn * 122, 744],
        ], pal.detail, 17);
        c.oval('detail', 'Detail / f-hole end', cx + sgn * 118, 596, 17, 17, pal.detail);
        c.oval('detail', 'Detail / f-hole end', cx + sgn * 122, 744, 15, 15, pal.detail);
      }
      // Bridge, tailpiece, chin rest.
      c.shape('detail', 'Detail / bridge', [[cx - 56, 668], [cx + 56, 668], [cx + 44, 710], [cx - 44, 710]], '#e8c98a');
      c.shape('detail', 'Detail / tailpiece', [[cx - 52, 748], [cx + 52, 748], [cx + 30, 852], [cx - 30, 852]], pal.detail);
      c.oval('detail', 'Detail / chin rest', cx - 132, 816, 54, 30, pal.detail);
      // Four strings scroll -> bridge -> tailpiece.
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / string', [[cx + 262 + i * 9, 200 + i * 7], [cx + 40 + i * 14, 470], [cx - 30 + i * 20, 688], [cx - 24 + i * 16, 800]], '#e8e2d4', 4);
      // Bow across the waist, frog + tip. Round 13 playing: the
      // bow is mid-stroke — ghost bow behind it, motion arcs and
      // string vibration, so the playing READS, not just notes.
      if (c.plan.pose === 'playing') {
        c.limb('detail', 'Detail / bow ghost', [[cx - 366, 742], [cx + 282, 388]], [13, 10], pal.shade);
        c.line('detail', 'Detail / bow ghost hair', [[cx - 354, 774], [cx + 270, 428]], '#e8e2d4', 6);
        for (const [ax, ay] of [[-300, 700], [250, 430]] as [number, number][]) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 8; k++) { const a = -0.5 + (k / 8) * 1.1; arc.push([cx + ax + Math.cos(a) * 92, ay + Math.sin(a) * 92]); }
          c.line('pattern', 'Pattern / bow motion arc', arc, '#8c61b7', 11);
        }
        for (let i = 0; i < 3; i++)
          c.line('pattern', 'Pattern / string vibration', [[cx - 70 + i * 62, 640], [cx - 46 + i * 62, 676], [cx - 70 + i * 62, 712]], '#8c61b7', 7);
      }
      c.limb('detail', 'Detail / bow stick', [[cx - 330, 806], [cx + 318, 452]], [15, 11], pal.accent);
      c.line('detail', 'Detail / bow hair', [[cx - 318, 838], [cx + 306, 492]], '#f6f2e6', 7);
      c.shape('detail', 'Detail / bow frog', [[cx - 352, 786], [cx - 282, 756], [cx - 268, 796], [cx - 338, 830]], pal.detail);
      c.poly('detail', 'Detail / bow tip', [[cx + 318, 452], [cx + 352, 476], [cx + 306, 492]], '#f6f2e6');
      if (c.plan.pose === 'playing')
        for (const [nx, ny, nr] of [[-380, 300, 24], [-288, 196, 19], [330, 300, 21]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 28, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#8c61b7');
        }
      break;
    }
    case 'dutchwindmill': {
      // Round 12: tapered stone tower + lattice sails — NOT the
      // 105 wind turbine (bare "windmill" still draws that).
      const rotating = c.plan.pose === 'rotating';
      const hubX = cx, hubY = 300, spin = rotating ? Math.PI / 9 : 0;
      // Tail pole + ladder wheel behind the tower.
      c.limb('detail', 'Detail / tail pole', [[cx + 90, 330], [cx + 330, 760]], [26, 20], pal.accent);
      c.oval('detail', 'Detail / ladder wheel', cx + 338, 786, 40, 40, pal.detail);
      c.oval('detail', 'Detail / ladder wheel hub', cx + 338, 786, 16, 16, pal.accent);
      // Tapered tower.
      c.shape('body', 'Body / tower', [
        [cx - 128, 330], [cx + 128, 330], [cx + 212, GROUND], [cx - 212, GROUND],
      ], pal.body);
      c.shape('detail', 'Detail / tower shade', [
        [cx - 128, 330], [cx - 30, 330], [cx - 66, GROUND], [cx - 212, GROUND],
      ], pal.shade, 0.9, 0.5);
      for (const [sx, sy] of [[-120, 470], [70, 540], [-60, 650], [110, 700], [0, 770]] as [number, number][])
        c.oval('detail', 'Detail / stone', cx + sx, sy, 40, 24, pal.shade, 0.45);
      // Thatched cap.
      c.shape('accent', 'Accent / cap', [
        [cx - 168, 348], [cx - 96, 196], [cx + 40, 150], [cx + 140, 220], [cx + 168, 348],
      ], pal.accent);
      c.line('accent', 'Accent / cap ridge', [[cx - 168, 348], [cx + 168, 348]], pal.detail, 12);
      // Windows up the tower + arched door.
      for (const wy of [430, 560]) {
        c.shape('detail', 'Detail / window', [[cx - 42, wy], [cx + 42, wy], [cx + 42, wy + 76], [cx - 42, wy + 76]], '#bfe0ea');
        c.line('detail', 'Detail / window cross', [[cx, wy], [cx, wy + 76]], pal.detail, 8);
      }
      c.shape('detail', 'Detail / door', [
        [cx - 58, GROUND], [cx - 58, 716], [cx, 676], [cx + 58, 716], [cx + 58, GROUND],
      ], pal.accent);
      c.oval('detail', 'Detail / door knob', cx + 34, 782, 11, 11, pal.detail);
      // Four lattice sails in an X from the hub.
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * Math.PI / 2 + spin;
        const dx = Math.cos(a), dy = Math.sin(a), px = -dy, py = dx;
        const tipX = hubX + dx * 392, tipY = hubY + dy * 392;
        c.limb('detail', 'Detail / sail stock', [[hubX, hubY], [tipX, tipY]], [30, 18], pal.detail);
        // Lattice frame offset to one side of the stock.
        const frame: Pt[] = [
          [hubX + dx * 96 + px * 14, hubY + dy * 96 + py * 14],
          [hubX + dx * 380 + px * 14, hubY + dy * 380 + py * 14],
          [hubX + dx * 380 + px * 118, hubY + dy * 380 + py * 118],
          [hubX + dx * 96 + px * 118, hubY + dy * 96 + py * 118],
        ];
        c.poly('accent', 'Accent / sail lattice', frame, '#f6f2e6', 0.92);
        for (let k = 1; k < 5; k++) {
          const t = 96 + k * 57;
          c.line('detail', 'Detail / sail bar', [
            [hubX + dx * t + px * 14, hubY + dy * t + py * 14],
            [hubX + dx * t + px * 118, hubY + dy * t + py * 118],
          ], pal.accent, 9);
        }
        c.line('detail', 'Detail / sail rail', [
          [hubX + dx * 96 + px * 118, hubY + dy * 96 + py * 118],
          [hubX + dx * 380 + px * 118, hubY + dy * 380 + py * 118],
        ], pal.accent, 11);
      }
      c.oval('detail', 'Detail / hub', hubX, hubY, 42, 42, pal.detail);
      c.oval('accent', 'Accent / hub cap', hubX, hubY, 20, 20, pal.accent);
      if (rotating) for (const a0 of [-2.4, 0.6]) {
        const arc: Pt[] = [];
        for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * 0.62; arc.push([hubX + Math.cos(a) * 436, hubY + Math.sin(a) * 436]); }
        c.line('pattern', 'Pattern / rotation arc', arc, '#7fc4d8', 13);
      }
      // Tulips at the foot.
      for (const [tx, col] of [[-300, '#c84b54'], [-240, '#e8a83c'], [248, '#cf7299'], [308, '#c84b54']] as [number, string][]) {
        c.limb('detail', 'Detail / tulip stem', [[cx + tx, GROUND], [cx + tx, GROUND - 74]], [13, 10], '#4d9161');
        c.shape('accent', 'Accent / tulip', [
          [cx + tx - 26, GROUND - 74], [cx + tx - 20, GROUND - 128], [cx + tx, GROUND - 104],
          [cx + tx + 20, GROUND - 128], [cx + tx + 26, GROUND - 74], [cx + tx, GROUND - 56],
        ], col);
      }
      break;
    }

    case 'banjo': {
      // Round 14: drum body + membrane head + long neck.
      const bx3 = cx - 90, by3 = 610, br = 232;
      // Neck first (behind the drum rim).
      c.limb('detail', 'Detail / neck', [[bx3 + 120, by3 - 150], [cx + 330, 190]], [62, 48], pal.detail);
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        c.line('detail', 'Detail / fret', [[bx3 + 150 + t * 250, by3 - 176 - t * 330], [bx3 + 196 + t * 250, by3 - 140 - t * 330]], pal.accent, 7);
      }
      // Headstock + pegs.
      c.shape('detail', 'Detail / headstock', [[cx + 300, 220], [cx + 372, 128], [cx + 428, 168], [cx + 352, 262]], pal.detail);
      for (const [px, py] of [[318, 196], [352, 162], [386, 196], [402, 232]] as [number, number][])
        c.oval('detail', 'Detail / tuning peg', cx + px, py, 16, 16, '#e8c84a');
      // Drum rim + membrane head.
      c.oval('body', 'Body / drum rim', bx3, by3, br, br, pal.body);
      c.oval('body', 'Body / rim shade', bx3, by3 + 18, br - 14, br - 30, pal.shade, 0.55);
      c.oval('accent', 'Accent / membrane head', bx3, by3, br - 42, br - 42, pal.accent);
      c.oval('accent', 'Accent / membrane wear', bx3 + 30, by3 + 44, 92, 74, '#e8dcc0', 0.9);
      // Tension hooks around the rim.
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        c.oval('detail', 'Detail / tension hook', bx3 + Math.cos(a) * (br - 20), by3 + Math.sin(a) * (br - 20), 15, 15, '#a4b5bd');
      }
      // Bridge + tailpiece + armrest.
      c.shape('detail', 'Detail / bridge', [[bx3 - 54, by3 + 66], [bx3 + 54, by3 + 66], [bx3 + 40, by3 + 104], [bx3 - 40, by3 + 104]], pal.detail);
      c.poly('detail', 'Detail / tailpiece', [[bx3 - 44, by3 + 150], [bx3 + 44, by3 + 150], [bx3 + 28, by3 + 204], [bx3 - 28, by3 + 204]], '#a4b5bd');
      c.line('detail', 'Detail / armrest', [[bx3 - br + 30, by3 + 120], [bx3 - 60, by3 + 196]], '#a4b5bd', 16);
      // Five strings headstock -> bridge -> tailpiece.
      for (let i = 0; i < 5; i++)
        c.line('detail', 'Detail / string', [[cx + 348 + i * 8, 196 + i * 6], [bx3 + 96 + i * 10, by3 - 150], [bx3 - 32 + i * 16, by3 + 84], [bx3 - 24 + i * 12, by3 + 176]], '#8a7a5e', 4);
      if (c.plan.pose === 'playing') {
        for (const [nx, ny, nr] of [[-380, 300, 23], [-300, 180, 18], [360, 380, 20]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 28, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#8c61b7');
        }
        for (let i = 0; i < 3; i++)
          c.line('pattern', 'Pattern / string vibration', [[bx3 - 70 + i * 62, by3 - 30], [bx3 - 46 + i * 62, by3 + 16], [bx3 - 70 + i * 62, by3 + 62]], '#8c61b7', 7);
        // Round 15 strumming: a pick sweeping the strings, strum
        // arcs fanning off the membrane, a second note burst.
        for (let i = 0; i < 3; i++) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 10; k++) { const a = -1.0 + (k / 10) * 2.0; arc.push([bx3 + Math.sin(a) * (150 + i * 44), by3 + Math.cos(a) * (118 + i * 34) - 118]); }
          c.line('pattern', 'Pattern / strum arc', arc, i % 2 ? '#c9a8e8' : '#8c61b7', 9);
        }
        c.shape('pattern', 'Pattern / pick', [[bx3 + 118, by3 - 128], [bx3 + 176, by3 - 84], [bx3 + 104, by3 - 56]], '#c84b54');
        for (const [nx, ny, nr] of [[-440, 470, 20], [420, 240, 22], [330, 540, 16]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note burst', cx + nx, ny, nr, nr * 0.78, '#c84b54');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#c84b54', 9);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 28, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#c84b54');
        }
      }
      break;
    }
    case 'carousel': {
      // Round 14: striped canopy, centre column, galloping horses
      // on brass poles; rotating adds motion arcs + ghost horses.
      const rotating = c.plan.pose === 'rotating' || c.plan.pose === 'galloping';
      const galloping = c.plan.pose === 'galloping';
      // Platform.
      c.oval('detail', 'Detail / platform', cx, GROUND - 10, 420, 54, pal.detail);
      c.oval('accent', 'Accent / platform trim', cx, GROUND - 26, 420, 48, pal.accent);
      // Centre column with mirror panels.
      c.shape('body', 'Body / centre column', [[cx - 92, 330], [cx + 92, 330], [cx + 78, GROUND - 40], [cx - 78, GROUND - 40]], pal.body);
      for (const mx of [-52, 0, 52]) {
        c.shape('detail', 'Detail / mirror panel', [[cx + mx - 20, 400], [cx + mx + 20, 400], [cx + mx + 18, 640], [cx + mx - 18, 640]], '#bfe0ea');
        c.line('detail', 'Detail / mirror shine', [[cx + mx - 10, 430], [cx + mx + 8, 600]], '#ffffff', 8);
      }
      for (let i = 0; i < 5; i++)
        c.oval('accent', 'Accent / column light', cx, 356 + i * 104, 13, 13, '#f7c948');
      // Horses on poles (left + right; centre horse smaller behind).
      const horse = (hx: number, hy: number, sc: number, fill: string, saddle: string, ghost = false) => {
        c.limb('detail', 'Detail / brass pole', [[hx, 330], [hx, GROUND - 44]], [17, 17], '#c7a05b');
        const op = ghost ? 0.28 : 1;
        c.shape('body', 'Body / carousel horse', [
          [hx - 118 * sc, hy - 30 * sc], [hx - 40 * sc, hy - 74 * sc], [hx + 62 * sc, hy - 70 * sc],
          [hx + 118 * sc, hy - 118 * sc], [hx + 152 * sc, hy - 84 * sc], [hx + 104 * sc, hy - 30 * sc],
          [hx + 84 * sc, hy + 40 * sc], [hx - 66 * sc, hy + 48 * sc], [hx - 118 * sc, hy + 22 * sc],
        ], fill, 0.9, op);
        // Galloping legs: front pair reaching, hind pair trailing.
        c.limb('body', 'Body / horse leg', [[hx + 72 * sc, hy + 36 * sc], [hx + 140 * sc, hy + 66 * sc]], [30 * sc, 20 * sc], fill);
        c.limb('body', 'Body / horse leg', [[hx + 52 * sc, hy + 44 * sc], [hx + 104 * sc, hy + 92 * sc]], [28 * sc, 19 * sc], fill);
        c.limb('body', 'Body / horse leg', [[hx - 76 * sc, hy + 40 * sc], [hx - 142 * sc, hy + 70 * sc]], [30 * sc, 20 * sc], fill);
        c.limb('body', 'Body / horse leg', [[hx - 52 * sc, hy + 48 * sc], [hx - 96 * sc, hy + 96 * sc]], [28 * sc, 19 * sc], fill);
        // Mane + tail flowing.
        c.shape('accent', 'Accent / horse mane', [
          [hx + 66 * sc, hy - 78 * sc], [hx + 118 * sc, hy - 126 * sc], [hx + 96 * sc, hy - 52 * sc], [hx + 52 * sc, hy - 30 * sc],
        ], saddle, 0.9, op);
        c.shape('accent', 'Accent / horse tail', [
          [hx - 112 * sc, hy - 36 * sc], [hx - 178 * sc, hy + 6 * sc], [hx - 128 * sc, hy + 44 * sc], [hx - 96 * sc, hy + 8 * sc],
        ], saddle, 0.9, op);
        // Saddle + blanket + bridle + eye.
        c.shape('accent', 'Accent / saddle blanket', [[hx - 46 * sc, hy - 66 * sc], [hx + 42 * sc, hy - 66 * sc], [hx + 34 * sc, hy - 6 * sc], [hx - 38 * sc, hy - 6 * sc]], saddle, 0.9, op);
        c.shape('detail', 'Detail / saddle', [[hx - 34 * sc, hy - 82 * sc], [hx + 30 * sc, hy - 82 * sc], [hx + 22 * sc, hy - 58 * sc], [hx - 26 * sc, hy - 58 * sc]], pal.detail, 0.9, op);
        c.line('detail', 'Detail / bridle', [[hx + 104 * sc, hy - 96 * sc], [hx + 146 * sc, hy - 82 * sc]], pal.detail, 8);
        if (!ghost) c.eye(hx + 112 * sc, hy - 96 * sc, 9 * sc, false, 'Body / horse eye');
      };
      if (rotating) { horse(cx - 330, 560, 0.92, pal.shade, pal.accent, true); horse(cx + 330, 560, 0.92, pal.shade, pal.accent, true); }
      // Round 15 galloping: horses ride at opposite heights on
      // their poles (one surging up, one dipping down) with
      // speed streaks — the gallop is the picture.
      horse(cx - 272, galloping ? 540 : 592, 1, '#f2e8d4', '#c84b54');
      horse(cx + 272, galloping ? 640 : 592, 1, '#8a5f3d', '#4379c8');
      if (galloping) {
        for (const [sx, sy, sw] of [[-452, 470, 120], [-440, 560, 150], [330, 600, 130], [356, 690, 110]] as [number, number, number][])
          c.line('pattern', 'Pattern / gallop streak', [[cx + sx, sy], [cx + sx + sw, sy]], '#7fc4d8', 11);
        for (const [dx, dy] of [[-380, 700], [392, 770], [-300, 762]] as [number, number][])
          c.oval('pattern', 'Pattern / gallop dust', cx + dx, dy, 40, 15, '#d8cdb2', 0.85);
      }
      // Canopy: striped cone + scalloped valance + finial + lights.
      c.poly('body', 'Body / canopy', [[cx - 440, 352], [cx, 118], [cx + 440, 352]], pal.body);
      for (const t of [-0.66, -0.33, 0, 0.33, 0.66])
        c.poly('accent', 'Accent / canopy stripe', [
          [cx + t * 132 - 34, 352 - Math.abs(t) * 8], [cx + t * 44, 150 + Math.abs(t) * 60], [cx + t * 132 + 34, 352 - Math.abs(t) * 8],
        ], pal.accent, 0.95);
      for (let i = 0; i < 9; i++) {
        const vx = cx - 396 + i * 99;
        c.oval('accent', 'Accent / valance scallop', vx, 356, 52, 34, i % 2 ? pal.accent : pal.body);
        c.oval('detail', 'Detail / valance light', vx, 372, 11, 11, '#f7c948');
      }
      c.limb('detail', 'Detail / finial', [[cx, 118], [cx, 62]], [15, 11], pal.detail);
      c.oval('accent', 'Accent / finial ball', cx, 50, 21, 21, '#e8c84a');
      c.poly('accent', 'Accent / canopy flag', [[cx, 62], [cx + 86, 82], [cx, 104]], pal.accent);
      if (rotating) for (const a0 of [-2.9, -0.2]) {
        const arc: Pt[] = [];
        for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * 0.7; arc.push([cx + Math.cos(a) * 472, 560 + Math.sin(a) * 300]); }
        c.line('pattern', 'Pattern / rotation arc', arc, '#7fc4d8', 13);
      }
      break;
    }
    case 'igloo': {
      // Round 14: snow-block dome, entrance tunnel, warm doorway.
      // Snow ground + drifts.
      c.shape('detail', 'Detail / snow ground', [[28, GROUND - 30], [330, GROUND - 66], [700, GROUND - 52], [972, GROUND - 78], [972, GROUND + 40], [28, GROUND + 40]], '#eef4f8');
      for (const [dx, r] of [[130, 90], [850, 110], [700, 70]] as [number, number][])
        c.oval('detail', 'Detail / snow drift', dx, GROUND - 34, r, r * 0.34, '#ffffff', 0.95);
      // Dome.
      const dome: Pt[] = [];
      for (let i = 0; i <= 12; i++) { const a = Math.PI - (i / 12) * Math.PI; dome.push([cx + Math.cos(a) * 360, GROUND - 40 - Math.sin(a) * 470]); }
      c.shape('body', 'Body / snow dome', [...dome, [cx + 360, GROUND - 40], [cx - 360, GROUND - 40]], pal.body);
      c.shape('body', 'Body / dome shade', [
        [cx - 360, GROUND - 40], [cx - 330, GROUND - 260], [cx - 200, GROUND - 440], [cx - 60, GROUND - 500],
        [cx - 120, GROUND - 300], [cx - 160, GROUND - 40],
      ], pal.accent, 0.9, 0.65);
      // Block courses: horizontal arcs + staggered vertical joints.
      for (let row = 1; row <= 4; row++) {
        const ry = GROUND - 40 - row * 104, half = 360 * Math.sqrt(Math.max(0.08, 1 - Math.pow(row * 104 / 470, 2)));
        const arc: Pt[] = [];
        for (let k = 0; k <= 10; k++) { const t = k / 10; arc.push([cx - half + t * half * 2, ry - Math.sin(t * Math.PI) * 26]); }
        c.line('detail', 'Detail / block course', arc, '#a8c8d8', 7);
        for (let j = 0; j < 6; j++) {
          const jx = cx - half + (j + (row % 2 ? 0.5 : 0.08)) * (half * 2 / 6);
          c.line('detail', 'Detail / block joint', [[jx, ry - 10], [jx + 6, ry - 78]], '#a8c8d8', 6);
        }
      }
      c.oval('accent', 'Accent / cap block', cx, GROUND - 502, 86, 34, pal.accent);
      // Entrance tunnel in front + warm doorway glow.
      c.shape('body', 'Body / entrance tunnel', [
        [cx - 118, GROUND], [cx - 118, GROUND - 190], [cx, GROUND - 268], [cx + 118, GROUND - 190], [cx + 118, GROUND],
      ], pal.accent, 0.9, 0.98);
      for (const ty of [-70, -140])
        c.line('detail', 'Detail / tunnel course', [[cx - 114, GROUND + ty], [cx, GROUND + ty - 34], [cx + 114, GROUND + ty]], '#7fa8bc', 7);
      c.shape('detail', 'Detail / doorway', [
        [cx - 62, GROUND], [cx - 62, GROUND - 140], [cx, GROUND - 196], [cx + 62, GROUND - 140], [cx + 62, GROUND],
      ], '#f7c948');
      c.shape('detail', 'Detail / doorway shade', [
        [cx - 62, GROUND], [cx - 62, GROUND - 140], [cx - 18, GROUND - 178], [cx - 18, GROUND],
      ], '#e8a83c', 0.9, 0.9);
      c.oval('pattern', 'Pattern / doorway glow', cx, GROUND - 70, 110, 70, '#f7c948', 0.35);
      if (c.plan.pose === 'glowing') {
        // Round 15 night: the doorway glow spills onto the snow,
        // stars and a crescent moon come out, smoke catches light.
        c.oval('pattern', 'Pattern / night glow halo', cx, GROUND - 90, 210, 140, '#f7c948', 0.28);
        c.poly('pattern', 'Pattern / light spill', [[cx - 62, GROUND], [cx + 62, GROUND], [cx + 190, GROUND + 40], [cx - 190, GROUND + 40]], '#f7c948', 0.45);
        c.shape('detail', 'Detail / doorway bright', [
          [cx - 40, GROUND], [cx - 40, GROUND - 120], [cx, GROUND - 168], [cx + 40, GROUND - 120], [cx + 40, GROUND],
        ], '#ffe9a8');
        for (const [sx, sy, sr] of [[120, 120, 10], [260, 76, 8], [420, 140, 9], [640, 84, 10], [800, 150, 8], [900, 84, 9], [540, 60, 7]] as [number, number, number][])
          c.shape('pattern', 'Pattern / star', [
            [sx, sy - sr * 1.8], [sx + sr * 0.5, sy - sr * 0.5], [sx + sr * 1.8, sy], [sx + sr * 0.5, sy + sr * 0.5],
            [sx, sy + sr * 1.8], [sx - sr * 0.5, sy + sr * 0.5], [sx - sr * 1.8, sy], [sx - sr * 0.5, sy - sr * 0.5],
          ], '#f7c948', 0.9, 0.95);
        c.oval('pattern', 'Pattern / moon', 862, 150, 52, 52, '#f6e7c8');
        c.oval('pattern', 'Pattern / moon shade', 890, 136, 46, 46, '#fdfaf2', 0.92);
        for (const [dx, dy] of [[-170, -180], [180, -150], [-240, -90], [250, -70]] as [number, number][])
          c.oval('pattern', 'Pattern / glow sparkle', cx + dx, GROUND + dy, 10, 10, '#f7c948', 0.9);
      }
      // Smoke curl from a vent + falling snow + pine silhouettes.
      c.oval('detail', 'Detail / vent', cx + 150, GROUND - 452, 30, 16, pal.detail);
      for (const [dx, dy, r] of [[196, -510, 24], [238, -566, 32], [292, -612, 40]] as [number, number, number][])
        c.oval('pattern', 'Pattern / smoke', cx + dx, GROUND + dy, r, r * 0.72, '#e8eef0', 0.8);
      for (const [px, ph] of [[96, 170], [896, 200]] as [number, number][]) {
        c.poly('detail', 'Detail / pine', [[px, GROUND - 60 - ph], [px - 56, GROUND - 40], [px + 56, GROUND - 40]], '#3a6e68');
        c.poly('detail', 'Detail / pine snow', [[px, GROUND - 60 - ph], [px - 26, GROUND - 40 - ph * 0.5], [px + 26, GROUND - 40 - ph * 0.5]], '#ffffff', 0.9);
      }
      for (const [dx, dy] of [[150, -640], [340, -700], [620, -680], [800, -620], [460, -740]] as [number, number][])
        c.oval('pattern', 'Pattern / snowfall', dx, GROUND + dy, 10, 10, '#ffffff', 0.95);
      break;
    }
    case 'mandolin': {
      // Round 15: teardrop bowl body, oval soundhole, short neck,
      // eight pegs, four paired strings — never a banjo drum.
      const mx2 = cx - 110, my2 = 600;
      // Neck first (behind the bowl rim).
      c.limb('detail', 'Detail / neck', [[mx2 + 130, my2 - 170], [cx + 300, 210]], [58, 44], pal.detail);
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        c.line('detail', 'Detail / fret', [[mx2 + 160 + t * 230, my2 - 196 - t * 310], [mx2 + 202 + t * 230, my2 - 162 - t * 310]], pal.accent, 7);
      }
      // Curled headstock + eight tuning pegs (four a side).
      c.shape('detail', 'Detail / headstock', [[cx + 268, 238], [cx + 348, 132], [cx + 412, 176], [cx + 332, 282]], pal.detail);
      c.oval('detail', 'Detail / scroll curl', cx + 392, 152, 30, 30, pal.body);
      for (let i = 0; i < 4; i++) {
        c.oval('detail', 'Detail / tuning peg', cx + 292 + i * 26, 196 - i * 14, 14, 14, '#e8c84a');
        c.oval('detail', 'Detail / tuning peg', cx + 330 + i * 24, 252 - i * 12, 14, 14, '#f6f2e6');
      }
      // Teardrop bowl: pointed at the neck, round at the base,
      // ribbed round back showing at the left edge.
      c.shape('body', 'Body / teardrop bowl', [
        [mx2 + 150, my2 - 210], [mx2 + 236, my2 - 60], [mx2 + 200, my2 + 150],
        [mx2 + 60, my2 + 238], [mx2 - 130, my2 + 210], [mx2 - 232, my2 + 60],
        [mx2 - 210, my2 - 110], [mx2 - 60, my2 - 196],
      ], pal.body);
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        c.line('detail', 'Detail / bowl rib', [
          [mx2 - 196 + t * 60, my2 - 84 + t * 30], [mx2 - 226 + t * 44, my2 + 70], [mx2 - 150 + t * 70, my2 + 196 - t * 16],
        ], pal.detail, 8);
      }
      c.oval('accent', 'Accent / soundboard shine', mx2 + 66, my2 - 30, 128, 168, pal.accent, 0.35);
      // Oval soundhole + pickguard + rosette ring.
      c.oval('detail', 'Detail / soundhole', mx2 + 62, my2 - 66, 62, 44, '#2c1e14');
      c.oval('accent', 'Accent / rosette', mx2 + 62, my2 - 66, 76, 56, 'none');
      c.line('accent', 'Accent / rosette ring', [[mx2 - 8, my2 - 96], [mx2 + 62, my2 - 128], [mx2 + 132, my2 - 96], [mx2 + 138, my2 - 40], [mx2 + 62, my2 - 6], [mx2 - 14, my2 - 40], [mx2 - 8, my2 - 96]], pal.accent, 9);
      c.shape('detail', 'Detail / pickguard', [
        [mx2 + 108, my2 - 30], [mx2 + 196, my2 + 26], [mx2 + 150, my2 + 118], [mx2 + 74, my2 + 62],
      ], pal.detail, 0.9, 0.92);
      // Bridge + tailpiece.
      c.shape('detail', 'Detail / bridge', [[mx2 - 6, my2 + 92], [mx2 + 130, my2 + 92], [mx2 + 116, my2 + 128], [mx2 + 8, my2 + 128]], pal.detail);
      c.poly('detail', 'Detail / tailpiece', [[mx2 + 18, my2 + 168], [mx2 + 106, my2 + 168], [mx2 + 92, my2 + 224], [mx2 + 32, my2 + 224]], '#a4b5bd');
      // Four paired strings headstock -> bridge -> tailpiece.
      for (let i = 0; i < 8; i++)
        c.line('detail', 'Detail / string', [[cx + 330 + i * 6, 206 + i * 5], [mx2 + 120 + i * 7, my2 - 160], [mx2 + 24 + i * 11, my2 + 104], [mx2 + 34 + i * 8, my2 + 188]], '#8a7a5e', 3.5);
      if (c.plan.pose === 'playing' || c.plan.pose === 'tremolo') {
        for (const [nx, ny, nr] of [[-400, 320, 23], [-320, 190, 18], [380, 400, 20]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
          c.shape('pattern', 'Pattern / note flag', [[cx + nx + nr - 4, ny - nr * 2.6], [cx + nx + nr + 28, ny - nr * 2.2], [cx + nx + nr - 4, ny - nr * 1.7]], '#8c61b7');
        }
        // Tremolo strum arcs over the soundhole (round 16: a
        // named tremolo doubles the arcs and adds pick blur —
        // the pick itself smears across the strings).
        const tremolo = c.plan.pose === 'tremolo';
        for (let i = 0; i < (tremolo ? 6 : 3); i++) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 10; k++) { const a = -0.9 + (k / 10) * 1.8; arc.push([mx2 + 62 + Math.sin(a) * (96 + i * 26), my2 - 66 + Math.cos(a) * (66 + i * 19) - 66]); }
          c.line('pattern', tremolo ? 'Pattern / tremolo arc' : 'Pattern / strum arc', arc, '#8c61b7', tremolo ? 7 : 8);
        }
        if (tremolo) {
          for (let i = 0; i < 4; i++)
            c.poly('pattern', 'Pattern / pick blur', [[mx2 + 6 + i * 34, my2 - 128], [mx2 + 40 + i * 34, my2 - 112], [mx2 + 22 + i * 34, my2 - 84]], '#e8a83c', 0.55 + i * 0.12);
          for (const [nx, ny] of [[-430, 470], [420, 250]] as [number, number][]) {
            c.oval('pattern', 'Pattern / music note', cx + nx, ny, 17, 13, '#8c61b7');
            c.line('pattern', 'Pattern / note stem', [[cx + nx + 13, ny], [cx + nx + 13, ny - 44]], '#8c61b7', 8);
          }
        }
      }
      break;
    }
    case 'teepee': {
      // Round 15: hide cone, poles crossing at the apex, smoke
      // flaps, door flap with fire glow, painted skirt band.
      const glowing = c.plan.pose === 'glowing';
      // Grass ground.
      c.shape('detail', 'Detail / grass ground', [[28, GROUND - 24], [330, GROUND - 52], [700, GROUND - 40], [972, GROUND - 60], [972, GROUND + 40], [28, GROUND + 40]], '#a8c686');
      for (const gx of [96, 168, 836, 904]) {
        c.limb('detail', 'Detail / grass', [[gx, GROUND], [gx + 14, GROUND - 72]], [15, 8], '#4d9161');
        c.oval('detail', 'Detail / flower', gx + 18, GROUND - 84, 15, 15, '#cf7299');
      }
      // Poles first: long lines crossing above the apex.
      for (const [px, lean] of [[-196, -88], [-96, -40], [0, 6], [104, 48], [204, 96]] as [number, number][])
        c.limb('detail', 'Detail / lodge pole', [[cx + px, GROUND - 10], [cx + lean, 84]], [19, 12], '#8a5f3d');
      // Hide cone.
      c.shape('body', 'Body / hide cone', [
        [cx, 196], [cx + 330, GROUND], [cx - 330, GROUND],
      ], pal.body);
      c.shape('body', 'Body / cone shade', [
        [cx, 196], [cx + 330, GROUND], [cx + 120, GROUND], [cx + 30, 420],
      ], pal.accent, 0.9, 0.4);
      // Smoke flaps at the top.
      c.shape('accent', 'Accent / smoke flap', [[cx - 6, 220], [cx - 104, 292], [cx - 36, 348], [cx + 4, 292]], pal.accent, 0.9, 0.95);
      c.shape('accent', 'Accent / smoke flap', [[cx + 8, 220], [cx + 106, 292], [cx + 40, 348], [cx - 2, 292]], pal.accent, 0.9, 0.8);
      // Painted band + triangles around the skirt.
      c.poly('accent', 'Accent / painted band', [[cx - 282, GROUND - 128], [cx + 282, GROUND - 128], [cx + 322, GROUND - 30], [cx - 322, GROUND - 30]], pal.accent, 0.92);
      for (let i = 0; i < 7; i++) {
        const tx = cx - 252 + i * 84;
        c.poly('detail', 'Detail / painted triangle', [[tx, GROUND - 112], [tx + 42, GROUND - 112], [tx + 21, GROUND - 52]], i % 2 ? '#f2e3c2' : '#398f91');
      }
      c.line('detail', 'Detail / sun symbol', [[cx - 196, 470], [cx - 196, 560]], pal.accent, 10);
      c.oval('accent', 'Accent / sun disc', cx - 196, 442, 30, 30, '#e8a83c');
      // Door: triangular flap, fire glow inside.
      c.shape('detail', 'Detail / doorway', [
        [cx - 84, GROUND], [cx, GROUND - 300], [cx + 84, GROUND],
      ], glowing ? '#f7c948' : '#6e5138');
      c.shape('detail', 'Detail / door flap', [
        [cx + 6, GROUND - 296], [cx + 84, GROUND], [cx + 150, GROUND - 40], [cx + 78, GROUND - 308],
      ], pal.accent, 0.9, 0.96);
      if (glowing) {
        c.oval('pattern', 'Pattern / fire glow', cx, GROUND - 110, 150, 104, '#f7c948', 0.4);
        c.poly('pattern', 'Pattern / light spill', [[cx - 84, GROUND], [cx + 84, GROUND], [cx + 170, GROUND + 38], [cx - 170, GROUND + 38]], '#f7c948', 0.5);
        // Flame tongues in the doorway.
        for (const [fx, fh, col] of [[-34, 120, '#e8763a'], [0, 158, '#f7c948'], [34, 108, '#e8763a']] as [number, number, string][])
          c.shape('pattern', 'Pattern / flame', [
            [cx + fx - 26, GROUND - 6], [cx + fx, GROUND - fh], [cx + fx + 26, GROUND - 6],
          ], col, 0.9, 0.95);
        for (const [dx, dy] of [[-150, -420], [160, -470], [-60, -560], [90, -610]] as [number, number][])
          c.oval('pattern', 'Pattern / spark', cx + dx, GROUND + dy, 9, 9, '#f7c948', 0.9);
      }
      // Smoke curls from the apex (round 16: at night the smoke
      // rises bigger past stars and a crescent moon).
      for (const [dx, dy, r] of [[36, -760, 22], [84, -816, 30], [144, -862, 38]] as [number, number, number][])
        c.oval('pattern', 'Pattern / smoke curl', cx + dx, GROUND + dy, r * (glowing ? 1.25 : 1), r * 0.72, '#e8eef0', 0.8);
      if (glowing) {
        for (const [sx2, sy2, sr] of [[110, 120, 15], [230, 210, 11], [790, 150, 14], [900, 260, 11], [660, 90, 10], [350, 90, 10]] as [number, number, number][])
          c.poly('pattern', 'Pattern / star', [[sx2, sy2 - sr], [sx2 + sr * 0.3, sy2 - sr * 0.3], [sx2 + sr, sy2], [sx2 + sr * 0.3, sy2 + sr * 0.3], [sx2, sy2 + sr], [sx2 - sr * 0.3, sy2 + sr * 0.3], [sx2 - sr, sy2], [sx2 - sr * 0.3, sy2 - sr * 0.3]], '#f7c948');
        c.oval('pattern', 'Pattern / moon', 872, 118, 44, 44, '#f6e7c8');
        c.oval('pattern', 'Pattern / moon shadow', 896, 104, 38, 38, '#2c4066', 0.9);
        c.line('pattern', 'Pattern / smoke trail', [[cx + 20, 170], [cx + 90, 96], [cx + 190, 58]], '#e8eef0', 10);
      }
      break;
    }
    case 'ukulele': {
      // Round 16: small figure-eight body, four strings, four
      // pegs — never a guitar shrunk down.
      const ux = cx - 120, uy = 610;
      c.limb('detail', 'Detail / neck', [[ux + 110, uy - 140], [cx + 270, 240]], [52, 40], pal.detail);
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        c.line('detail', 'Detail / fret', [[ux + 136 + t * 200, uy - 162 - t * 252], [ux + 174 + t * 200, uy - 130 - t * 252]], pal.accent, 6);
      }
      c.shape('detail', 'Detail / headstock', [[cx + 240, 262], [cx + 322, 168], [cx + 380, 208], [cx + 298, 302]], pal.detail);
      for (const [px2, py2] of [[cx + 272, 222], [cx + 304, 196], [cx + 316, 248], [cx + 348, 222]] as [number, number][])
        c.oval('detail', 'Detail / tuning peg', px2, py2, 14, 14, '#e8c84a');
      c.shape('body', 'Body', [
        [ux - 60, uy - 196], [ux + 110, uy - 170], [ux + 168, uy - 40], [ux + 120, uy + 60],
        [ux + 190, uy + 150], [ux + 130, uy + 252], [ux - 90, uy + 258], [ux - 212, uy + 170],
        [ux - 196, uy + 30], [ux - 130, uy - 60], [ux - 176, uy - 140],
      ], pal.body);
      c.shape('body', 'Body / shade', [
        [ux - 196, uy + 30], [ux - 212, uy + 170], [ux - 90, uy + 258], [ux - 40, uy + 120], [ux - 90, uy - 20],
      ], pal.shade, 0.9, 0.65);
      c.oval('detail', 'Detail / soundhole', ux + 6, uy - 6, 58, 58, '#2c1e14');
      const ring: Pt[] = [];
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ring.push([ux + 6 + Math.cos(a) * 74, uy - 6 + Math.sin(a) * 74]); }
      c.line('accent', 'Accent / rosette', [...ring, ring[0]], pal.accent, 10);
      c.shape('detail', 'Detail / bridge', [[ux - 62, uy + 128], [ux + 76, uy + 128], [ux + 76, uy + 158], [ux - 62, uy + 158]], pal.detail);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / string', [[ux - 36 + i * 28, uy + 140], [ux + 128 + i * 9, uy - 140], [cx + 292 + i * 14, 232 + i * 8]], '#8a7a5e', 4);
      // A hibiscus tucked at the waist — the island signal.
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        c.oval('accent', 'Accent / hibiscus petal', ux - 168 + Math.cos(a) * 30, uy + 196 + Math.sin(a) * 30, 30, 22, '#e85a7a');
      }
      c.oval('accent', 'Accent / hibiscus centre', ux - 168, uy + 196, 15, 15, '#f7c948');
      if (c.plan.pose === 'playing' || c.plan.pose === 'tremolo') {
        for (const [nx, ny, nr] of [[-380, 300, 21], [380, 420, 19], [-300, 170, 16]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
        }
        for (let i = 0; i < (c.plan.pose === 'tremolo' ? 5 : 4); i++) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 10; k++) { const a = -0.9 + (k / 10) * 1.8; arc.push([ux + 6 + Math.sin(a) * (84 + i * 24), uy - 6 + Math.cos(a) * (58 + i * 18) - 58]); }
          c.line('pattern', c.plan.pose === 'tremolo' ? 'Pattern / tremolo arc' : 'Pattern / strum arc', arc, '#8c61b7', 7);
        }
        // Round 17 strumming deeper: the pick mid-stroke over
        // the soundhole + strings visibly vibrating.
        c.poly('pattern', 'Pattern / pick', [[ux + 66, uy - 96], [ux + 118, uy - 64], [ux + 74, uy - 30]], '#c84b54');
        for (let i = 0; i < 4; i++)
          c.line('pattern', 'Pattern / string vibration', [[ux - 30 + i * 28, uy + 96], [ux - 14 + i * 28, uy + 30], [ux - 30 + i * 28, uy - 36]], '#8a7a5e', 5);
      }
      break;
    }
    case 'yurt': {
      // Round 16: lattice wall, conical roof, crown ring with
      // radiating roof poles, painted door — never a tent.
      const glowing = c.plan.pose === 'glowing';
      c.shape('detail', 'Detail / grass ground', [[28, GROUND - 20], [340, GROUND - 46], [700, GROUND - 36], [972, GROUND - 54], [972, GROUND + 40], [28, GROUND + 40]], '#a8c686');
      for (const gx of [96, 880]) {
        c.limb('detail', 'Detail / grass', [[gx, GROUND], [gx + 14, GROUND - 70]], [15, 8], '#4d9161');
        c.oval('detail', 'Detail / flower', gx + 18, GROUND - 82, 15, 15, '#cf7299');
      }
      // Cylindrical wall with lattice showing at the sides.
      c.shape('body', 'Body / wall', [[cx - 330, GROUND], [cx - 330, 470], [cx + 330, 470], [cx + 330, GROUND]], pal.body);
      c.shape('body', 'Body / wall shade', [[cx + 170, 470], [cx + 330, 470], [cx + 330, GROUND], [cx + 170, GROUND]], pal.accent, 0.9, 0.32);
      for (let i = 0; i < 6; i++) {
        const lx = cx - 300 + i * 44;
        c.line('detail', 'Detail / lattice', [[lx, 500], [lx + 36, 640]], pal.detail, 7);
        c.line('detail', 'Detail / lattice', [[lx + 36, 500], [lx, 640]], pal.detail, 7);
        const rx2 = cx + 96 + i * 44;
        c.line('detail', 'Detail / lattice', [[rx2, 500], [rx2 + 36, 640]], pal.detail, 7);
        c.line('detail', 'Detail / lattice', [[rx2 + 36, 500], [rx2, 640]], pal.detail, 7);
      }
      // Red tension bands around the wall.
      for (const by of [486, 660, 806])
        c.poly('accent', 'Accent / tension band', [[cx - 334, by], [cx + 334, by], [cx + 334, by + 26], [cx - 334, by + 26]], pal.accent, 0.95);
      // Conical roof + eave band.
      c.shape('body', 'Body / roof', [[cx, 196], [cx + 392, 492], [cx - 392, 492]], '#f2e8d4');
      c.shape('body', 'Body / roof shade', [[cx, 196], [cx + 392, 492], [cx + 150, 492], [cx + 36, 330]], pal.accent, 0.9, 0.35);
      c.poly('accent', 'Accent / eave band', [[cx - 392, 466], [cx + 392, 466], [cx + 392, 496], [cx - 392, 496]], pal.accent, 0.95);
      // Roof poles radiating from the crown ring.
      for (const px2 of [-300, -190, -80, 80, 190, 300])
        c.line('detail', 'Detail / roof pole', [[cx + px2 * 0.16, 238], [cx + px2, 478]], '#8a5f3d', 9);
      // Crown ring (toono) with cross spokes.
      c.oval('detail', 'Detail / crown ring', cx, 208, 74, 34, '#8a5f3d');
      c.oval('detail', 'Detail / crown opening', cx, 208, 54, 23, glowing ? '#f7c948' : '#5a4230');
      c.line('detail', 'Detail / crown spoke', [[cx - 54, 208], [cx + 54, 208]], '#8a5f3d', 9);
      c.line('detail', 'Detail / crown spoke', [[cx, 186], [cx, 230]], '#8a5f3d', 9);
      // Painted door with a round window.
      c.shape('detail', 'Detail / door', [[cx - 78, GROUND], [cx - 78, 560], [cx + 78, 560], [cx + 78, GROUND]], glowing ? '#f7c948' : '#d9763a');
      c.poly('accent', 'Accent / door frame', [[cx - 96, 544], [cx + 96, 544], [cx + 96, 574], [cx - 96, 574]], pal.accent);
      c.oval('detail', 'Detail / door window', cx, 636, 30, 30, glowing ? '#fff3c8' : '#bfe0ea');
      c.oval('detail', 'Detail / door knob', cx + 52, 724, 12, 12, pal.detail);
      for (const dy of [700, 756])
        c.line('detail', 'Detail / door plank', [[cx - 78, dy], [cx + 78, dy]], pal.detail, 7);
      if (glowing) {
        c.oval('pattern', 'Pattern / fire glow', cx, GROUND - 130, 140, 100, '#f7c948', 0.4);
        c.poly('pattern', 'Pattern / light spill', [[cx - 78, GROUND], [cx + 78, GROUND], [cx + 160, GROUND + 38], [cx - 160, GROUND + 38]], '#f7c948', 0.5);
        for (const [sx2, sy2, sr] of [[110, 110, 15], [240, 200, 11], [800, 130, 14], [910, 250, 11], [660, 80, 10]] as [number, number, number][])
          c.poly('pattern', 'Pattern / star', [[sx2, sy2 - sr], [sx2 + sr * 0.3, sy2 - sr * 0.3], [sx2 + sr, sy2], [sx2 + sr * 0.3, sy2 + sr * 0.3], [sx2, sy2 + sr], [sx2 - sr * 0.3, sy2 + sr * 0.3], [sx2 - sr, sy2], [sx2 - sr * 0.3, sy2 - sr * 0.3]], '#f7c948');
        c.oval('pattern', 'Pattern / moon', 884, 110, 42, 42, '#f6e7c8');
        c.oval('pattern', 'Pattern / moon shadow', 908, 96, 36, 36, '#2c4066', 0.9);
        // Round 17: denser star field + a smoke trail curling
        // up past the moon — night smoke AND stars together.
        for (const [sx2, sy2, sr] of [[170, 60, 9], [420, 70, 10], [560, 130, 8], [720, 60, 9], [60, 300, 9], [950, 360, 9]] as [number, number, number][])
          c.poly('pattern', 'Pattern / star', [[sx2, sy2 - sr], [sx2 + sr * 0.3, sy2 - sr * 0.3], [sx2 + sr, sy2], [sx2 + sr * 0.3, sy2 + sr * 0.3], [sx2, sy2 + sr], [sx2 - sr * 0.3, sy2 + sr * 0.3], [sx2 - sr, sy2], [sx2 - sr * 0.3, sy2 - sr * 0.3]], '#f7c948');
        c.line('pattern', 'Pattern / smoke trail', [[cx + 26, 176], [cx + 110, 110], [cx + 230, 66], [cx + 340, 84]], '#e8eef0', 11);
      }
      // Chimney smoke from the crown.
      for (const [dx, dy, r] of [[30, -700, 20], [78, -756, 28], [138, -802, 36]] as [number, number, number][])
        c.oval('pattern', 'Pattern / smoke curl', cx + dx, GROUND + dy, r, r * 0.72, '#e8eef0', 0.8);
      break;
    }
    case 'hurdygurdy': {
      // Round 19: wheel + keybox + crank — never a guitar.
      const playing = c.plan.pose === 'playing' || c.plan.pose === 'rotating';
      // Pear body, flat tail at the right where the crank sits.
      c.shape('body', 'Body', [
        [150, 560], [210, 420], [400, 350], [640, 356], [820, 430], [856, 560],
        [800, 700], [560, 776], [320, 756], [176, 668],
      ], pal.body);
      c.shape('body', 'Body / belly shade', [[220, 660], [520, 720], [800, 700], [560, 776], [320, 756]], pal.shade, 0.9, 0.55);
      // Round wheel cover with a crescent sound hole.
      c.oval('detail', 'Detail / wheel cover', 360, 560, 138, 128, pal.detail);
      c.oval('accent', 'Accent / wheel cover ring', 360, 560, 112, 103, pal.accent, 0.9);
      c.oval('detail', 'Detail / wheel hub', 360, 560, 30, 30, pal.detail);
      c.line('detail', 'Detail / sound hole', [[262, 500], [300, 452], [356, 446]], '#2c1e12', 13);
      c.line('detail', 'Detail / sound hole', [[458, 500], [420, 452], [364, 446]], '#2c1e12', 13);
      // Keybox along the top with tangent keys.
      c.shape('detail', 'Detail / keybox', [[470, 392], [800, 420], [812, 492], [478, 470]], pal.detail);
      for (let i = 0; i < 8; i++) {
        const kx = 506 + i * 38;
        c.poly('accent', 'Accent / tangent key', [[kx, 402 + i * 3], [kx + 22, 404 + i * 3], [kx + 20, 452 + i * 3], [kx + 2, 450 + i * 3]], i % 2 ? '#f2e8d4' : pal.accent);
      }
      // Strings over the wheel to the pegbox; drone strings beside.
      for (const dy of [-26, 0, 26])
        c.line('detail', 'Detail / string', [[196, 500 + dy], [470, 470 + dy], [806, 452 + dy]], '#e8e2d4', 6);
      for (const dy of [64, 92])
        c.line('accent', 'Accent / drone string', [[220, 500 + dy], [560, 520 + dy], [812, 500 + dy]], pal.accent, 7);
      // Pegbox + pegs at the left head.
      c.shape('detail', 'Detail / pegbox', [[128, 452], [226, 420], [240, 520], [142, 560]], pal.detail);
      for (let i = 0; i < 4; i++)
        c.oval('accent', 'Accent / tuning peg', 168 + (i % 2) * 44, 452 + Math.floor(i / 2) * 56, 17, 17, pal.accent);
      // Crank at the tail: shaft, arm, handle knob.
      c.limb('detail', 'Detail / crank shaft', [[842, 560], [902, 560]], [30, 26], pal.detail);
      c.limb('detail', 'Detail / crank arm', [[902, 560], [902, playing ? 452 : 668]], [26, 22], pal.detail);
      c.limb('accent', 'Accent / crank handle', [[902, playing ? 452 : 668], [958, playing ? 452 : 668]], [30, 26], pal.accent);
      c.oval('accent', 'Accent / crank knob', 962, playing ? 452 : 668, 24, 24, pal.accent);
      if (playing) {
        c.line('pattern', 'Pattern / crank arc', [[820, 430], [902, 380], [978, 440]], '#7fc4d8', 11);
        for (const [nx, ny, nr] of [[-300, 220, 21], [40, 170, 18], [330, 230, 20]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
        }
      }
      break;
    }
    case 'grainsilo': {
      // Round 19: tall corrugated cylinder to the ground — never a
      // water tower (no legs), never a lighthouse.
      c.shape('detail', 'Detail / grass ground', [[28, GROUND - 16], [340, GROUND - 40], [700, GROUND - 30], [972, GROUND - 46], [972, GROUND + 40], [28, GROUND + 40]], '#a8c686');
      for (const fx of [96, 186, 800, 890])
        c.poly('detail', 'Detail / fence post', [[fx, GROUND], [fx, GROUND - 86], [fx + 16, GROUND - 86], [fx + 16, GROUND]], '#8a5f3d');
      c.line('detail', 'Detail / fence rail', [[86, GROUND - 62], [916, GROUND - 62]], '#8a5f3d', 9);
      // Cylinder body with shade side.
      c.shape('body', 'Body / silo cylinder', [[cx - 216, GROUND], [cx - 216, 252], [cx + 216, 252], [cx + 216, GROUND]], pal.body);
      c.shape('body', 'Body / silo shade', [[cx + 84, 252], [cx + 216, 252], [cx + 216, GROUND], [cx + 84, GROUND]], pal.shade, 0.9, 0.5);
      // Corrugation bands + vertical seams.
      for (let i = 0; i < 7; i++)
        c.line('accent', 'Accent / corrugation band', [[cx - 216, 330 + i * 74], [cx + 216, 330 + i * 74]], pal.shade, 10);
      for (const dx of [-144, -72, 0, 72, 144])
        c.line('detail', 'Detail / seam rib', [[cx + dx, 258], [cx + dx, GROUND - 6]], pal.detail, 7);
      // Domed cap + vent + fill pipe down the side.
      c.shape('body', 'Body / domed cap', [[cx - 240, 268], [cx - 190, 158], [cx, 108], [cx + 190, 158], [cx + 240, 268]], pal.accent);
      c.line('detail', 'Detail / cap eave', [[cx - 240, 268], [cx + 240, 268]], pal.detail, 12);
      c.limb('detail', 'Detail / roof vent', [[cx, 116], [cx, 66]], [26, 22], pal.detail);
      c.oval('accent', 'Accent / vent cap', cx, 58, 34, 20, pal.accent);
      c.limb('detail', 'Detail / fill pipe', [[cx + 252, 300], [cx + 252, GROUND - 60]], [30, 26], pal.shade);
      c.limb('detail', 'Detail / fill pipe elbow', [[cx + 252, 300], [cx + 168, 236]], [28, 24], pal.shade);
      // Ladder up the left face with safety hoops.
      c.line('detail', 'Detail / ladder rail', [[cx - 286, 300], [cx - 286, GROUND - 8]], pal.detail, 10);
      c.line('detail', 'Detail / ladder rail', [[cx - 238, 300], [cx - 238, GROUND - 8]], pal.detail, 10);
      for (let i = 0; i < 8; i++)
        c.line('detail', 'Detail / ladder rung', [[cx - 286, 356 + i * 60], [cx - 238, 356 + i * 60]], pal.detail, 9);
      for (let i = 0; i < 3; i++)
        c.line('accent', 'Accent / ladder hoop', [[cx - 306, 420 + i * 150], [cx - 262, 392 + i * 150], [cx - 218, 420 + i * 150]], pal.accent, 9);
      // Chute pouring grain onto a pile + sacks.
      c.shape('detail', 'Detail / grain chute', [[cx - 60, GROUND - 190], [cx + 44, GROUND - 190], [cx + 24, GROUND - 96], [cx - 40, GROUND - 96]], pal.detail);
      for (let i = 0; i < 5; i++)
        c.oval('pattern', 'Pattern / grain stream', cx - 8 + (i % 3) * 12, GROUND - 76 + i * 16, 8, 11, '#e8c84a');
      c.shape('detail', 'Detail / grain pile', [[cx - 130, GROUND], [cx - 40, GROUND - 84], [cx + 52, GROUND - 92], [cx + 140, GROUND]], '#e8c84a');
      for (const sx2 of [cx + 300, cx + 392]) {
        c.shape('detail', 'Detail / grain sack', [[sx2 - 44, GROUND], [sx2 - 50, GROUND - 96], [sx2, GROUND - 128], [sx2 + 50, GROUND - 96], [sx2 + 44, GROUND]], '#c9a87a');
        c.line('accent', 'Accent / sack tie', [[sx2 - 30, GROUND - 104], [sx2 + 30, GROUND - 104]], pal.accent, 9);
      }
      break;
    }
    case 'concertina': {
      // Round 18: hexagonal ends, buttons BOTH sides, bellows
      // between — never an accordion (no piano keyboard).
      const top = 330, bot = 690, stretched = c.plan.pose === 'stretched';
      // Round 19 bellows pressed: pleats squeezed shut, ends close,
      // air puffs escaping — the opposite picture to stretched.
      const pressed = c.plan.pose === 'pressed';
      const pleats = stretched ? 11 : pressed ? 5 : 8, pleatW = stretched ? 46 : pressed ? 36 : 44;
      const bellowsHalf = pleats * pleatW / 2, bx2 = stretched ? 66 : pressed ? -34 : 0;
      for (let i = 0; i < pleats; i++) {
        const x0 = cx - bellowsHalf + i * pleatW, inset = i % 2 ? 30 : 0;
        c.poly('accent', 'Accent / bellows pleat', [
          [x0, top + inset], [x0 + pleatW, top + (i % 2 ? 0 : 30)], [x0 + pleatW, bot - (i % 2 ? 0 : 30)], [x0, bot - inset],
        ], i % 2 ? pal.shade : pal.accent);
      }
      c.line('detail', 'Detail / bellows edge', [[cx - bellowsHalf, top], [cx + bellowsHalf, top]], pal.detail, 10);
      c.line('detail', 'Detail / bellows edge', [[cx - bellowsHalf, bot], [cx + bellowsHalf, bot]], pal.detail, 10);
      const hexEnd = (ex: number, sgn: number) => {
        const hw = 118, hh = 212, my = (top + bot) / 2;
        c.poly('body', 'Body / hex end', [
          [ex - hw, my - hh * 0.55], [ex - hw * 0.45, my - hh], [ex + hw * 0.45, my - hh],
          [ex + hw, my - hh * 0.55], [ex + hw, my + hh * 0.55], [ex + hw * 0.45, my + hh],
          [ex - hw * 0.45, my + hh], [ex - hw, my + hh * 0.55],
        ], pal.body);
        c.poly('detail', 'Detail / fretwork grille', [
          [ex - hw * 0.72, my - hh * 0.62], [ex + hw * 0.72, my - hh * 0.62],
          [ex + hw * 0.72, my + hh * 0.62], [ex - hw * 0.72, my + hh * 0.62],
        ], pal.detail);
        for (let r2 = 0; r2 < 4; r2++) for (let c2 = 0; c2 < 3; c2++)
          c.oval('accent', 'Accent / grille dot', ex - 44 + c2 * 44, my - 96 + r2 * 64, 11, 11, pal.accent);
        // Pearl buttons in two arcs on the outer face.
        for (let i = 0; i < 5; i++)
          c.oval('detail', 'Detail / pearl button', ex + sgn * (hw - 26), my - 128 + i * 64, 16, 16, '#f6f2e6');
        c.limb('detail', 'Detail / hand strap', [[ex + sgn * hw, my - 120], [ex + sgn * (hw + 62), my], [ex + sgn * hw, my + 120]], [28, 32, 28], pal.detail);
      };
      hexEnd(cx - bellowsHalf - 118 - bx2, -1);
      hexEnd(cx + bellowsHalf + 118 + bx2, 1);
      if (pressed) {
        for (const [px2, py2, pr] of [[-150, 250, 30], [150, 250, 30], [0, 196, 24]] as [number, number, number][])
          c.oval('pattern', 'Pattern / air puff', cx + px2, py2, pr, pr * 0.72, '#dceef5', 0.95);
        for (const sgn of [-1, 1])
          c.line('pattern', 'Pattern / press arrow', [[cx + sgn * 420, 510], [cx + sgn * 300, 510]], '#8c61b7', 14);
      }
      if (c.plan.pose === 'playing' || stretched || pressed)
        for (const [nx, ny, nr] of [[-330, 190, 22], [30, 150, 19], [340, 200, 21]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
        }
      break;
    }
    case 'watertower': {
      // Round 18: riveted tank on braced legs — never a lighthouse.
      c.shape('detail', 'Detail / grass ground', [[28, GROUND - 16], [340, GROUND - 40], [700, GROUND - 30], [972, GROUND - 46], [972, GROUND + 40], [28, GROUND + 40]], '#a8c686');
      for (const fx of [120, 210, 790, 880])
        c.poly('detail', 'Detail / fence post', [[fx, GROUND], [fx, GROUND - 86], [fx + 16, GROUND - 86], [fx + 16, GROUND]], '#8a5f3d');
      c.line('detail', 'Detail / fence rail', [[110, GROUND - 62], [910, GROUND - 62]], '#8a5f3d', 9);
      // Four splayed legs with cross bracing (far pair shaded).
      const legTopY = 506;
      for (const [tx, fx2, fill] of [[cx - 150, cx - 300, pal.detail], [cx + 150, cx + 300, pal.detail], [cx - 210, cx - 380, pal.shade], [cx + 210, cx + 380, pal.shade]] as [number, number, string][])
        c.limb('detail', 'Detail / tower leg', [[tx, legTopY], [fx2, GROUND]], [34, 28], fill);
      for (const [y0, y1] of [[540, 660], [660, 780]] as [number, number][]) {
        const spread = (y: number) => 210 + (y - legTopY) / (GROUND - legTopY) * 170;
        c.line('detail', 'Detail / cross brace', [[cx - spread(y0), y0], [cx + spread(y1), y1]], pal.detail, 13);
        c.line('detail', 'Detail / cross brace', [[cx + spread(y0), y0], [cx - spread(y1), y1]], pal.detail, 13);
      }
      c.line('detail', 'Detail / leg girt', [[cx - 330, 700], [cx + 330, 700]], pal.detail, 14);
      // Fat down pipe from the tank belly.
      c.limb('detail', 'Detail / down pipe', [[cx, 536], [cx, GROUND - 30]], [44, 40], pal.shade);
      c.oval('detail', 'Detail / pipe valve', cx + 52, GROUND - 120, 26, 26, pal.accent);
      // Ladder up the right leg.
      c.line('detail', 'Detail / ladder rail', [[cx + 226, 522], [cx + 392, GROUND - 8]], pal.detail, 10);
      c.line('detail', 'Detail / ladder rail', [[cx + 270, 522], [cx + 430, GROUND - 8]], pal.detail, 10);
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        c.line('detail', 'Detail / ladder rung', [[cx + 226 + t * 166, 552 + t * 262], [cx + 270 + t * 160, 552 + t * 262]], pal.detail, 9);
      }
      // Round 19: tank a TALLER, narrower cylinder (round 18 read
      // saucer-like): cone belly, tall wall, conical roof, finial.
      c.shape('body', 'Body / tank belly', [[cx - 262, 430], [cx + 262, 430], [cx + 118, 536], [cx - 118, 536]], pal.shade);
      c.shape('body', 'Body / tank', [[cx - 272, 438], [cx - 272, 158], [cx + 272, 158], [cx + 272, 438]], pal.body);
      c.shape('body', 'Body / tank shade', [[cx + 132, 158], [cx + 272, 158], [cx + 272, 438], [cx + 132, 438]], pal.accent, 0.9, 0.35);
      for (const by of [224, 316, 404])
        c.line('accent', 'Accent / tank band', [[cx - 272, by], [cx + 272, by]], pal.accent, 14);
      for (let i = 0; i < 8; i++)
        c.oval('detail', 'Detail / rivet', cx - 232 + i * 66, 196, 8, 8, pal.detail);
      c.shape('body', 'Body / conical roof', [[cx - 304, 172], [cx, 52], [cx + 304, 172]], pal.accent);
      c.line('detail', 'Detail / roof eave', [[cx - 304, 172], [cx + 304, 172]], pal.detail, 12);
      c.limb('detail', 'Detail / finial', [[cx, 60], [cx, 30]], [14, 10], pal.detail);
      c.oval('accent', 'Accent / finial ball', cx, 24, 17, 17, '#e8c84a');
      const glowing = c.plan.pose === 'glowing';
      c.oval('windows', 'Windows / tank hatch', cx - 156, 292, 40, 50, glowing ? '#f7c948' : '#bfe0ea');
      if (glowing) {
        // Round 19 glowing/night: warm hatch, beacon, moon, stars,
        // light spilling down the legs.
        c.oval('pattern', 'Pattern / hatch glow', cx - 156, 292, 74, 84, '#f7c948', 0.4);
        c.oval('accent', 'Accent / beacon glow', cx, 24, 40, 40, '#f7c948', 0.55);
        c.oval('pattern', 'Pattern / moon', 884, 104, 42, 42, '#f6e7c8');
        c.oval('pattern', 'Pattern / moon shadow', 908, 90, 36, 36, '#2c4066', 0.9);
        for (const [sx2, sy2, sr] of [[110, 110, 14], [240, 190, 10], [760, 210, 11], [920, 280, 10], [150, 320, 9]] as [number, number, number][])
          c.poly('pattern', 'Pattern / star', [[sx2, sy2 - sr], [sx2 + sr * 0.3, sy2 - sr * 0.3], [sx2 + sr, sy2], [sx2 + sr * 0.3, sy2 + sr * 0.3], [sx2, sy2 + sr], [sx2 - sr * 0.3, sy2 + sr * 0.3], [sx2 - sr, sy2], [sx2 - sr * 0.3, sy2 - sr * 0.3]], '#f6e7c8');
        c.poly('pattern', 'Pattern / light spill', [[cx - 180, GROUND], [cx + 180, GROUND], [cx + 300, GROUND + 38], [cx - 300, GROUND + 38]], '#f7c948', 0.45);
      }
      break;
    }
    case 'harmonica': {
      // Round 17: cover plates + ten-hole comb — never a
      // saxophone, never a plain box.
      const hy = 520;
      // Comb body with square holes along the front.
      c.shape('body', 'Body / comb', [[cx - 360, hy - 70], [cx + 360, hy - 70], [cx + 360, hy + 96], [cx - 360, hy + 96]], pal.detail);
      for (let i = 0; i < 10; i++) {
        const hx = cx - 306 + i * 68;
        c.poly('detail', 'Detail / hole', [[hx, hy - 34], [hx + 44, hy - 34], [hx + 44, hy + 58], [hx, hy + 58]], '#141c26');
        c.line('detail', 'Detail / comb tooth', [[hx + 56, hy - 44], [hx + 56, hy + 68]], '#c7a05b', 8);
      }
      // Top + bottom cover plates, rounded, with engraved lines.
      c.shape('body', 'Body', [[cx - 392, hy - 70], [cx - 360, hy - 168], [cx + 360, hy - 168], [cx + 392, hy - 70]], pal.body);
      c.shape('body', 'Body / bottom cover', [[cx - 392, hy + 96], [cx + 392, hy + 96], [cx + 344, hy + 186], [cx - 344, hy + 186]], pal.accent);
      for (const ly of [hy - 128, hy - 102])
        c.line('accent', 'Accent / cover line', [[cx - 320, ly], [cx + 320, ly]], pal.accent, 8);
      c.line('accent', 'Accent / cover line', [[cx - 300, hy + 140], [cx + 300, hy + 140]], pal.body, 8);
      // End screws + side vents.
      for (const sx2 of [cx - 344, cx + 344]) {
        c.oval('detail', 'Detail / screw', sx2, hy - 118, 20, 20, '#e8e2d4');
        c.line('detail', 'Detail / screw slot', [[sx2 - 13, hy - 118], [sx2 + 13, hy - 118]], pal.detail, 6);
      }
      for (const vx of [cx - 392, cx + 392])
        c.line('detail', 'Detail / side vent', [[vx, hy - 30], [vx, hy + 60]], pal.detail, 10);
      if (c.plan.pose === 'bending') {
        // Round 18 bend note: the note itself bends — a drooping
        // pitch curve sagging then recovering, holes glowing.
        c.line('pattern', 'Pattern / bend curve', [[cx - 330, 240], [cx - 140, 330], [cx + 60, 356], [cx + 250, 300], [cx + 360, 210]], '#8c61b7', 16);
        c.poly('pattern', 'Pattern / bend arrow head', [[cx + 360, 210], [cx + 306, 216], [cx + 340, 262]], '#8c61b7');
        for (const [nx, ny, nr] of [[-330, 240, 21], [360, 210, 19]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
        }
        for (let i = 0; i < 3; i++)
          c.oval('pattern', 'Pattern / hole glow', cx - 102 + i * 68, hy + 12, 26, 40, '#f7c948', 0.75);
      }
      if (c.plan.pose === 'playing') {
        for (const [nx, ny, nr] of [[-330, 250, 21], [330, 210, 19], [-210, 150, 16], [220, 320, 15]] as [number, number, number][]) {
          c.oval('pattern', 'Pattern / music note', cx + nx, ny, nr, nr * 0.78, '#8c61b7');
          c.line('pattern', 'Pattern / note stem', [[cx + nx + nr - 4, ny], [cx + nx + nr - 4, ny - nr * 2.6]], '#8c61b7', 9);
        }
        for (let i = 0; i < 3; i++)
          c.line('pattern', 'Pattern / breath arc', [[cx - 240 + i * 60, hy + 250 + i * 34], [cx, hy + 282 + i * 34], [cx + 240 - i * 60, hy + 250 + i * 34]], '#7fc4d8', 9);
      }
      break;
    }
    case 'roundhouse': {
      // Round 17: semicircular railway shed, arched stall
      // doors, tracks fanning to a turntable — never a house.
      const base = GROUND;
      const rotating = c.plan.pose === 'rotating';
      // Round 18 grounded fan: a flat ballast apron at the wall
      // foot, paired rails on sleepers fanning INTO the turntable
      // pit (round 17's lines floated over a tall ellipse).
      c.shape('detail', 'Detail / apron', [[cx - 452, base - 118], [cx + 452, base - 118], [cx + 428, base + 30], [cx - 428, base + 30]], '#cbbfa4');
      c.shape('detail', 'Detail / ballast', [[cx - 428, base - 60], [cx + 428, base - 60], [cx + 404, base + 30], [cx - 404, base + 30]], '#b3a284');
      for (const tx of [-320, -192, -64, 64, 192, 320]) {
        // Sleepers across each fan track, widening toward the pit.
        for (let i = 0; i < 4; i++) {
          const t = i / 3, sx = cx + tx * (0.94 - t * 0.52), sy = base - 116 + t * 92, sw = 30 + t * 16;
          c.line('detail', 'Detail / track sleeper', [[sx - sw, sy], [sx + sw, sy]], '#6e5138', 9);
        }
        c.line('detail', 'Detail / fan track', [[cx + tx * 0.42 - 13, base - 18], [cx + tx - 13, base - 120]], '#4a4238', 8);
        c.line('detail', 'Detail / fan track', [[cx + tx * 0.42 + 13, base - 18], [cx + tx + 13, base - 120]], '#4a4238', 8);
      }
      // Turntable: pit ring sunk in the apron, bridge deck on it.
      c.oval('detail', 'Detail / turntable pit', cx, base + 6, 292, 50, '#8a9096');
      c.oval('detail', 'Detail / turntable pit inner', cx, base + 4, 262, 42, '#5f6a72');
      c.oval('detail', 'Detail / turntable', cx, base, 252, 38, '#5a6b7d');
      if (rotating) {
        // Round 18: deck swung diagonal, loco riding it, swing
        // arcs showing the turn.
        c.line('detail', 'Detail / turntable rail', [[cx - 218, base - 34], [cx + 218, base + 30]], '#353d4d', 11);
        c.line('detail', 'Detail / turntable rail', [[cx - 210, base - 16], [cx + 226, base + 46]], '#353d4d', 11);
        c.shape('detail', 'Detail / turntable loco', [
          [cx - 96, base - 18], [cx - 88, base - 84], [cx + 30, base - 66], [cx + 96, base - 44],
          [cx + 102, base + 2], [cx - 60, base + 8],
        ], '#4a5a6e');
        c.oval('accent', 'Accent / loco lamp', cx + 84, base - 40, 13, 13, '#f7c948');
        c.shape('detail', 'Detail / loco cab', [[cx - 96, base - 84], [cx - 96, base - 128], [cx - 34, base - 118], [cx - 30, base - 72]], '#353d4d');
        for (const [ax, ay] of [[-300, -70], [300, -70]] as [number, number][])
          c.line('pattern', 'Pattern / turntable swing arc', [[cx + ax, base + ay + 40], [cx + ax * 0.86, base + ay], [cx + ax * 0.6, base + ay - 18]], '#7fc4d8', 11);
      } else {
        c.line('detail', 'Detail / turntable rail', [[cx - 252, base - 8], [cx + 252, base - 8]], '#353d4d', 10);
        c.line('detail', 'Detail / turntable rail', [[cx - 252, base + 10], [cx + 252, base + 10]], '#353d4d', 10);
      }
      c.oval('detail', 'Detail / turntable hub', cx, base, 28, 15, '#e8c84a');
      // Curved facade wall.
      c.shape('body', 'Body', [
        [cx - 430, base - 116], [cx - 430, 430], [cx - 300, 340], [cx, 306],
        [cx + 300, 340], [cx + 430, 430], [cx + 430, base - 116],
      ], pal.body);
      c.shape('body', 'Body / wall shade', [
        [cx + 210, 330], [cx + 300, 340], [cx + 430, 430], [cx + 430, base - 116], [cx + 210, base - 116],
      ], pal.shade, 0.9, 0.5);
      c.poly('detail', 'Detail / plinth', [[cx - 438, base - 128], [cx + 438, base - 128], [cx + 438, base - 104], [cx - 438, base - 104]], pal.detail);
      // Brick courses.
      for (const by of [470, 560, 650])
        c.line('pattern', 'Pattern / brick course', [[cx - 424, by], [cx + 424, by]], pal.shade, 7);
      // Shallow conical roof + eave + chimney smoke.
      c.shape('body', 'Body / roof', [[cx - 468, 452], [cx - 320, 318], [cx, 262], [cx + 320, 318], [cx + 468, 452], [cx + 300, 398], [cx, 372], [cx - 300, 398]], pal.accent);
      c.line('detail', 'Detail / eave', [[cx - 468, 452], [cx - 300, 398], [cx, 372], [cx + 300, 398], [cx + 468, 452]], pal.detail, 11);
      c.shape('detail', 'Detail / chimney', [[cx + 236, 330], [cx + 236, 238], [cx + 292, 238], [cx + 292, 344]], pal.detail);
      for (const [dx, dy, r] of [[300, -640, 20], [352, -692, 27], [416, -734, 34]] as [number, number, number][])
        c.oval('pattern', 'Pattern / smoke curl', cx + dx, GROUND + dy, r, r * 0.72, '#e8eef0', 0.85);
      // Five arched stall doors, centre one open with a loco nose.
      for (let i = 0; i < 5; i++) {
        const dx = cx - 320 + i * 160, open = i === 2;
        c.shape('detail', open ? 'Detail / open stall' : 'Detail / stall door', [
          [dx - 58, base - 116], [dx - 58, 560], [dx - 30, 500], [dx, 486],
          [dx + 30, 500], [dx + 58, 560], [dx + 58, base - 116],
        ], open ? '#2c3542' : pal.detail);
        c.line('accent', 'Accent / stall arch', [[dx - 58, 560], [dx - 30, 500], [dx, 486], [dx + 30, 500], [dx + 58, 560]], '#f2e3c2', 9);
        if (!open) c.line('detail', 'Detail / door split', [[dx, 500], [dx, base - 116]], '#f2e3c2', 7);
        else {
          c.oval('detail', 'Detail / loco nose', dx, base - 250, 44, 52, '#4a5a6e');
          c.oval('accent', 'Accent / loco lamp', dx, base - 292, 15, 15, '#f7c948');
          c.poly('detail', 'Detail / loco buffer', [[dx - 48, base - 170], [dx + 48, base - 170], [dx + 48, base - 116], [dx - 48, base - 116]], '#c84b54');
        }
      }
      // Round window in the roof gable.
      c.oval('windows', 'Windows / round window', cx, 420, 30, 30, '#bfe0ea');
      break;
    }
    case 'parachute': {
      // Round 9: segmented dome, lines to a harness seat.
      // Round 10: swinging tilts the whole rig (canopy one way,
      // harness swung out the other, swing arc under it);
      // descending rides lower with down-streaks and clouds above.
      const swinging = c.plan.pose === 'swinging', descending = c.plan.pose === 'lowering';
      const top = descending ? 168 : 118, tilt = swinging ? -52 : 0, sway = swinging ? 88 : 0;
      const drop = descending ? 56 : 0;
      c.shape('body', 'Body / canopy', [
        [cx + tilt - 392, 392 + drop], [cx + tilt - 330, 210 + drop], [cx + tilt - 150, top], [cx + tilt + 150, top],
        [cx + tilt + 330, 210 + drop], [cx + tilt + 392, 392 + drop], [cx + tilt + 260, 336 + drop], [cx + tilt + 128, 392 + drop],
        [cx + tilt, 336 + drop], [cx + tilt - 128, 392 + drop], [cx + tilt - 260, 336 + drop],
      ], pal.body);
      for (const gx of [-260, -128, 0, 128, 260])
        c.line('accent', 'Accent / canopy gore seam', [
          [cx + tilt + gx * 0.24, top + 18], [cx + tilt + gx * 0.72, 240 + drop], [cx + tilt + gx, (gx === 0 ? 336 : 392) + drop],
        ], pal.accent, 12);
      c.oval('detail', 'Detail / vent', cx + tilt, top + 26, 40, 20, pal.detail);
      c.line('accent', 'Accent / canopy seam', [[cx + tilt - 392, 392 + drop], [cx + tilt - 260, 336 + drop], [cx + tilt - 128, 392 + drop], [cx + tilt, 336 + drop], [cx + tilt + 128, 392 + drop], [cx + tilt + 260, 336 + drop], [cx + tilt + 392, 392 + drop]], pal.shade, 9);
      for (const lx of [-392, -260, -128, 0, 128, 260, 392])
        c.line('detail', 'Detail / suspension line', [[cx + tilt + lx, (lx === 0 ? 336 : 392) + drop], [cx + sway + (lx < 0 ? -64 : lx > 0 ? 64 : 0), 640 + drop]], pal.detail, 7);
      // Harness: risers, seat board, straps, small pack.
      c.limb('detail', 'Detail / riser', [[cx + sway - 64, 640 + drop], [cx + sway - 44, 716 + drop]], [26, 24], pal.detail);
      c.limb('detail', 'Detail / riser', [[cx + sway + 64, 640 + drop], [cx + sway + 44, 716 + drop]], [26, 24], pal.detail);
      c.shape('body', 'Body / harness pack', [[cx + sway - 76, 700 + drop], [cx + sway + 76, 700 + drop], [cx + sway + 62, 806 + drop], [cx + sway - 62, 806 + drop]], pal.shade);
      c.line('detail', 'Detail / harness strap', [[cx + sway - 62, 738 + drop], [cx + sway + 62, 738 + drop]], pal.detail, 13);
      c.line('detail', 'Detail / harness strap', [[cx + sway, 700 + drop], [cx + sway, 806 + drop]], pal.detail, 13);
      c.oval('detail', 'Detail / buckle', cx + sway, 738 + drop, 20, 20, '#e8c84a');
      for (const [dx, dy, w] of [[-330, 560, 92], [318, 620, 78], [-286, 742, 64]] as [number, number, number][])
        c.oval('pattern', 'Pattern / cloud wisp', cx + dx, dy - (descending ? 190 : 0), w, w * 0.32, '#dceef5', 0.9);
      if (swinging)
        c.line('pattern', 'Pattern / swing arc', [[cx - 190, 872], [cx + sway, 912], [cx + sway + 210, 862]], '#bfe0ea', 11);
      if (descending)
        for (const dx of [-300, -120, 150, 320])
          c.line('pattern', 'Pattern / descent streak', [[cx + dx, 120], [cx + dx, 212]], '#bfe0ea', 10);
      break;
    }
  }
  // Accessory anchors per kind (round 8): bow/glasses/scarf sit on
  // the part they belong to, never floating beside the object.
  const bandAcc = ['scarf', 'bandana', 'collar', 'necklace'].includes(c.plan.accessory ?? '');
  const objAnchor = spec.kind === 'gramophone' ? (bandAcc ? { top: 150, mid: 726, half: 280, x: cx } : { top: 150, mid: 640, half: 250, x: cx - 180 })
    : spec.kind === 'lantern' ? (bandAcc ? { top: 150, mid: 712, half: 190, x: cx } : { top: 150, mid: 500, half: 180, x: cx })
    : spec.kind === 'sewingmachine' ? { top: 300, mid: 560, half: 210, x: cx }
    : spec.kind === 'typewriter' ? { top: 210, mid: 620, half: 240, x: cx }
    : spec.kind === 'wateringcan' ? { top: 330, mid: 610, half: 210, x: cx - 40 }
    : spec.kind === 'trafficlight' ? { top: 92, mid: 380, half: 150, x: cx }
    : spec.kind === 'parachute' ? { top: 118, mid: 260, half: 300, x: cx }
    : spec.kind === 'grandfatherclock' ? { top: 84, mid: 206, half: 150, x: cx }
    : spec.kind === 'wheelbarrow' ? { top: 424, mid: 560, half: 260, x: cx }
    : spec.kind === 'ferriswheel' ? { top: 108, mid: 430, half: 200, x: cx }
    : spec.kind === 'saxophone' ? { top: 252, mid: 330, half: 150, x: cx - 172 }
    : spec.kind === 'watermill' ? { top: 196, mid: 494, half: 190, x: 660 }
    : spec.kind === 'violin' ? { top: 400, mid: 620, half: 200, x: cx }
    : spec.kind === 'dutchwindmill' ? { top: 150, mid: 470, half: 170, x: cx }
    : spec.kind === 'harp' ? { top: 150, mid: 470, half: 150, x: cx - 252 }
    : spec.kind === 'accordion' ? { top: 274, mid: 510, half: 300, x: cx }
    : spec.kind === 'greenhouse' ? { top: 112, mid: 592, half: 250, x: cx }
    : spec.kind === 'banjo' ? { top: 150, mid: 610, half: 190, x: cx - 90 }
    : spec.kind === 'carousel' ? { top: 60, mid: 300, half: 150, x: cx }
    : spec.kind === 'igloo' ? { top: 330, mid: 560, half: 240, x: cx }
    : spec.kind === 'mandolin' ? { top: 150, mid: 600, half: 190, x: cx - 110 }
    : spec.kind === 'teepee' ? { top: 210, mid: 520, half: 200, x: cx }
    : spec.kind === 'ukulele' ? { top: 180, mid: 604, half: 180, x: cx - 120 }
    : spec.kind === 'yurt' ? { top: 220, mid: 560, half: 240, x: cx }
    : spec.kind === 'hurdygurdy' ? { top: 330, mid: 540, half: 240, x: cx - 140 }
    : spec.kind === 'grainsilo' ? { top: 90, mid: 420, half: 190, x: cx }
    : spec.kind === 'concertina' ? { top: 300, mid: 510, half: 260, x: cx }
    : spec.kind === 'watertower' ? { top: 44, mid: 292, half: 220, x: cx }
    : spec.kind === 'harmonica' ? { top: 330, mid: 520, half: 300, x: cx }
    : spec.kind === 'roundhouse' ? { top: 250, mid: 560, half: 260, x: cx }
    : { top: 300, mid: 560, half: 210, x: cx };
  drawThingAccessory(c, objAnchor.top, objAnchor.mid, objAnchor.half, objAnchor.x);
}
function drawPlantFood(c: BrainCanvas, spec: PlantFoodSpec) {
  const pal = c.pal, cx = 500;
  c.shadow(cx, GROUND + 8, 440);
  switch (spec.kind) {
    case 'mushroom': {
      c.shape('body', 'Body / stem', [[cx - 92, 520], [cx + 92, 520], [cx + 122, GROUND], [cx - 122, GROUND]], pal.accent);
      c.shape('detail', 'Detail / gills', [[cx - 300, 520], [cx + 300, 520], [cx + 210, 586], [cx - 210, 586]], pal.light);
      c.shape('body', 'Body / cap', [
        [cx - 320, 528], [cx - 280, 380], [cx - 120, 268], [cx + 120, 268], [cx + 280, 380], [cx + 320, 528],
        [cx + 160, 472], [cx - 160, 472],
      ], pal.body);
      for (const [dx, dy, r] of [[-170, 400, 42], [30, 344, 52], [190, 424, 36], [-40, 452, 30], [120, 452, 24]] as [number, number, number][])
        c.oval('accent', 'Accent / spot', cx + dx, dy, r, r * 0.8, pal.accent);
      for (const dx of [-260, -196, 210, 272])
        c.limb('detail', 'Detail / grass', [[cx + dx, GROUND], [cx + dx + (dx < 0 ? -26 : 26), GROUND - 92]], [20, 10], '#4d9161');
      break;
    }
    case 'cactus': {
      c.shape('detail', 'Detail / pot', [[cx - 190, 660], [cx + 190, 660], [cx + 146, GROUND], [cx - 146, GROUND]], '#c4744a');
      c.shape('detail', 'Detail / pot rim', [[cx - 214, 612], [cx + 214, 612], [cx + 200, 676], [cx - 200, 676]], '#a85a36');
      c.limb('body', 'Body / arm', [[cx - 96, 470], [cx - 216, 470], [cx - 216, 330]], [76, 72, 66], pal.body);
      c.limb('body', 'Body / arm', [[cx + 96, 540], [cx + 222, 540], [cx + 222, 396]], [76, 72, 66], pal.body);
      c.shape('body', 'Body / column', [
        [cx - 104, 640], [cx - 104, 300], [cx - 52, 216], [cx + 52, 216], [cx + 104, 300], [cx + 104, 640],
      ], pal.body);
      for (const dx of [-52, 0, 52])
        c.line('detail', 'Detail / rib', [[cx + dx, 262], [cx + dx, 630]], pal.shade, 7);
      for (const [dx, dy] of [[-70, 360], [66, 430], [-30, 540], [40, 300], [-216, 380], [222, 460]] as Pt[])
        c.line('detail', 'Detail / spine', [[cx + dx - 14, dy], [cx + dx + 14, dy]], pal.light, 6);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        c.oval('accent', 'Accent / flower petal', cx + Math.cos(a) * 42, 196 + Math.sin(a) * 30, 30, 22, pal.accent);
      }
      c.oval('accent', 'Accent / flower centre', cx, 196, 24, 20, '#e8c84a');
      break;
    }
    case 'flower': case 'sunflower': {
      const sun = spec.kind === 'sunflower';
      const cy = 360, petalR = sun ? 210 : 168;
      c.limb('detail', 'Detail / stem', [[cx, cy + 90], [cx - 26, 640], [cx, GROUND]], [30, 26, 24], '#4d9161');
      c.shape('detail', 'Detail / leaf', [[cx - 12, 640], [cx - 190, 580], [cx - 200, 700], [cx - 40, 716]], '#4d9161');
      c.shape('detail', 'Detail / leaf', [[cx + 8, 716], [cx + 190, 650], [cx + 196, 768], [cx + 36, 788]], '#5da85f');
      const petals = sun ? 16 : 6;
      for (let i = 0; i < petals; i++) {
        const a = i / petals * Math.PI * 2;
        const px = cx + Math.cos(a) * petalR * 0.78, py = cy + Math.sin(a) * petalR * 0.78;
        c.oval('body', 'Body / petal', px, py, sun ? 62 : 96, sun ? 34 : 78, i % 2 ? pal.body : pal.shade);
      }
      c.oval('accent', 'Accent / centre', cx, cy, sun ? 118 : 82, sun ? 118 : 82, pal.accent);
      if (sun) for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        c.oval('detail', 'Detail / seed', cx + Math.cos(a) * 66, cy + Math.sin(a) * 66, 13, 13, pal.detail);
      }
      c.eye(cx - 30, cy - 12, 11, c.plan.mood === 'sleepy', 'Accent / eye');
      c.eye(cx + 30, cy - 12, 11, c.plan.mood === 'sleepy', 'Accent / eye');
      c.line('accent', 'Accent / smile', [[cx - 28, cy + 26], [cx, cy + 46], [cx + 28, cy + 26]], pal.ink, 7);
      break;
    }
    case 'apple': case 'mango': {
      const mango = spec.kind === 'mango';
      c.limb('detail', 'Detail / stem', [[cx, 330], [cx + 26, 238]], [24, 18], pal.detail);
      c.shape('accent', 'Accent / leaf', [[cx + 30, 262], [cx + 190, 196], [cx + 206, 300], [cx + 66, 330]], pal.accent);
      c.shape('body', 'Body', mango
        ? [[cx - 60, 330], [cx + 170, 360], [cx + 240, 560], [cx + 120, 790], [cx - 130, 810], [cx - 250, 620], [cx - 210, 420]]
        : [[cx, 380], [cx + 150, 320], [cx + 252, 470], [cx + 190, 740], [cx + 60, 826], [cx - 60, 826], [cx - 190, 740], [cx - 252, 470], [cx - 150, 320]], pal.body);
      if (mango) c.oval('detail', 'Detail / blush', cx + 120, 560, 104, 150, pal.accent, 0.55);
      c.oval('body', 'Body / highlight', cx - 118, 520, 42, 96, pal.light, 0.6);
      c.shape('accent', 'Accent / second leaf', [[cx + 16, 300], [cx - 120, 222], [cx - 132, 322], [cx - 24, 344]], pal.shade);
      c.oval('detail', 'Detail / cheek', cx + 96, 620, 40, 26, '#f0a8a0', 0.5);
      c.limb('detail', 'Detail / grass', [[cx - 240, GROUND], [cx - 272, GROUND - 84]], [20, 10], '#4d9161');
      c.limb('detail', 'Detail / grass', [[cx + 244, GROUND], [cx + 276, GROUND - 84]], [20, 10], '#4d9161');
      if (!mango) c.oval('detail', 'Detail / dimple', cx, 392, 34, 16, pal.shade, 0.7);
      break;
    }
    case 'banana': {
      // Three true crescents fanning from one crown, tips up —
      // round 1 was three vertical sausages.
      const crescent = (dx: number, lean: number, fill: string) => {
        c.shape('body', 'Body / banana', [
          [cx + dx - 26, 322], [cx + dx + lean + 118, 470], [cx + dx + lean + 96, 700],
          [cx + dx + lean - 6, 812], [cx + dx + lean - 74, 742], [cx + dx + lean - 44, 520],
          [cx + dx - 62, 380],
        ], fill);
        c.line('accent', 'Accent / ridge', [[cx + dx - 6, 380], [cx + dx + lean + 44, 560], [cx + dx + lean - 22, 776]], pal.accent, 9);
        c.oval('detail', 'Detail / tip', cx + dx + lean - 8, 810, 24, 19, pal.detail);
      };
      crescent(-118, -128, pal.body);
      crescent(118, 128, pal.body);
      crescent(0, 0, mix(pal.body, '#f6eedd', 0.35));
      c.shape('detail', 'Detail / stem crown', [[cx - 84, 244], [cx + 84, 244], [cx + 58, 338], [cx - 58, 338]], '#7d8c4f');
      c.limb('detail', 'Detail / stem', [[cx, 252], [cx + 26, 178]], [34, 26], '#7d8c4f');
      break;
    }
    case 'pineapple': {
      for (let i = -2; i <= 2; i++)
        c.shape('accent', 'Accent / leaf', [[cx + i * 34, 360], [cx + i * 84, 168 - Math.abs(i) * -18], [cx + i * 34 + 44, 360]], i % 2 ? pal.accent : pal.shade);
      c.oval('body', 'Body', cx, 610, 196, 238, pal.body);
      for (let i = -2; i <= 2; i++) {
        c.line('detail', 'Detail / cross-hatch', [[cx - 170, 470 + i * 74], [cx + 170, 610 + i * 74]], pal.accent, 9);
        c.line('detail', 'Detail / cross-hatch', [[cx + 170, 470 + i * 74], [cx - 170, 610 + i * 74]], pal.accent, 9);
      }
      break;
    }
    case 'grapes': {
      c.limb('detail', 'Detail / stem', [[cx, 330], [cx + 34, 238]], [26, 20], pal.detail);
      c.shape('accent', 'Accent / leaf', [[cx + 36, 272], [cx + 216, 206], [cx + 226, 330], [cx + 76, 356]], pal.accent);
      const rows = [3, 4, 4, 3, 2, 1];
      rows.forEach((count, row) => {
        for (let i = 0; i < count; i++) {
          const gx = cx + (i - (count - 1) / 2) * 118, gy = 410 + row * 92;
          c.oval('body', 'Body / grape', gx, gy, 64, 64, (row + i) % 2 ? pal.body : pal.shade);
          c.oval('body', 'Body / grape shine', gx - 22, gy - 24, 16, 16, pal.light, 0.85);
        }
      });
      break;
    }
    case 'strawberry': {
      c.shape('body', 'Body', [
        [cx - 210, 430], [cx - 90, 356], [cx + 90, 356], [cx + 210, 430],
        [cx + 150, 660], [cx, 836], [cx - 150, 660],
      ], pal.body);
      for (const [dx, dy] of [[-120, 500], [0, 480], [120, 500], [-84, 620], [84, 620], [0, 700], [-40, 780]] as Pt[])
        c.oval('detail', 'Detail / seed', cx + dx, dy, 13, 20, pal.light);
      for (let i = -2; i <= 2; i++)
        c.shape('accent', 'Accent / calyx leaf', [[cx + i * 52, 392], [cx + i * 96, 282], [cx + i * 52 + 58, 392]], i % 2 ? pal.accent : pal.shade);
      c.limb('accent', 'Accent / stem', [[cx, 360], [cx + 16, 262]], [24, 18], pal.accent);
      c.oval('body', 'Body / highlight', cx - 118, 540, 36, 84, pal.light, 0.55);
      break;
    }
    case 'icecream': {
      c.poly('detail', 'Detail / cone', [[cx - 150, 540], [cx + 150, 540], [cx, 856]], pal.accent);
      for (let i = 0; i < 4; i++) {
        c.line('detail', 'Detail / cone hatch', [[cx - 128 + i * 20, 580 + i * 56], [cx + 60 - i * 8, 640 + i * 56]], pal.detail, 8);
        c.line('detail', 'Detail / cone hatch', [[cx + 128 - i * 20, 580 + i * 56], [cx - 60 + i * 8, 640 + i * 56]], pal.detail, 8);
      }
      c.oval('body', 'Body / scoop', cx, 452, 196, 150, pal.body);
      c.shape('body', 'Body / drip edge', [
        [cx - 196, 500], [cx + 196, 500], [cx + 150, 586], [cx + 84, 540], [cx + 20, 606],
        [cx - 52, 540], [cx - 118, 592], [cx - 170, 536],
      ], pal.body);
      c.oval('accent', 'Accent / top scoop', cx - 30, 316, 138, 108, pal.light);
      c.oval('accent', 'Accent / cherry', cx + 66, 222, 42, 42, '#c84b54');
      c.line('detail', 'Detail / cherry stem', [[cx + 66, 186], [cx + 104, 140]], pal.detail, 8);
      for (const [dx, dy] of [[-110, 420], [60, 460], [-30, 300], [96, 330]] as Pt[])
        c.line('detail', 'Detail / sprinkle', [[cx + dx - 16, dy], [cx + dx + 16, dy + 10]], pal.detail, 9);
      break;
    }
    case 'cupcake': {
      c.shape('detail', 'Detail / wrapper', [[cx - 190, 560], [cx + 190, 560], [cx + 146, 836], [cx - 146, 836]], pal.accent);
      for (let i = -3; i <= 3; i++)
        c.line('detail', 'Detail / wrapper pleat', [[cx + i * 52, 576], [cx + i * 40, 820]], pal.shade, 9);
      c.oval('body', 'Body / frosting', cx, 520, 226, 104, pal.body);
      c.oval('body', 'Body / frosting', cx, 428, 172, 92, pal.light);
      c.oval('body', 'Body / frosting', cx, 344, 112, 76, pal.body);
      c.oval('accent', 'Accent / cherry', cx, 252, 44, 44, pal.accent);
      c.line('detail', 'Detail / cherry stem', [[cx, 214], [cx + 40, 164]], pal.detail, 8);
      for (const [dx, dy] of [[-140, 500], [90, 530], [-60, 420], [110, 430], [0, 350]] as Pt[])
        c.line('detail', 'Detail / sprinkle', [[cx + dx - 16, dy], [cx + dx + 16, dy + 10]], pal.detail, 9);
      break;
    }
    case 'watermelon': {
      c.shape('body', 'Body / rind', [[cx - 320, 420], [cx + 320, 420], [cx + 250, 720], [cx, 826], [cx - 250, 720]], pal.body);
      c.shape('detail', 'Detail / pith', [[cx - 282, 420], [cx + 282, 420], [cx + 218, 692], [cx, 786], [cx - 218, 692]], pal.light);
      c.shape('accent', 'Accent / flesh', [[cx - 248, 420], [cx + 248, 420], [cx + 188, 664], [cx, 748], [cx - 188, 664]], pal.accent);
      for (const [dx, dy] of [[-140, 520], [0, 500], [140, 520], [-76, 624], [76, 624], [0, 676]] as Pt[])
        c.oval('detail', 'Detail / seed', cx + dx, dy, 14, 22, pal.ink);
      break;
    }
    case 'pumpkin': {
      // Ribbed globe: side lobes first, centre lobe over them.
      c.oval('body', 'Body / side lobe', cx - 196, 600, 150, 196, pal.shade);
      c.oval('body', 'Body / side lobe', cx + 196, 600, 150, 196, pal.shade);
      c.oval('body', 'Body / lobe', cx - 104, 596, 138, 218, pal.body);
      c.oval('body', 'Body / lobe', cx + 104, 596, 138, 218, pal.body);
      c.oval('body', 'Body', cx, 592, 128, 230, mix(pal.body, '#f6eedd', 0.16));
      for (const dx of [-196, -104, 104, 196])
        c.line('detail', 'Detail / rib', [[cx + dx * 0.72, 420], [cx + dx, 600], [cx + dx * 0.72, 772]], pal.shade, 9);
      c.oval('body', 'Body / highlight', cx - 64, 520, 34, 84, pal.light, 0.55);
      // Curved stem + leaf + vine tendril.
      c.limb('accent', 'Accent / stem', [[cx - 8, 392], [cx + 22, 300], [cx + 84, 262]], [56, 44, 30], pal.accent);
      c.shape('accent', 'Accent / leaf', [[cx + 60, 330], [cx + 226, 276], [cx + 240, 392], [cx + 96, 416]], pal.accent);
      c.line('accent', 'Accent / leaf vein', [[cx + 76, 356], [cx + 224, 332]], pal.shade, 8);
      const tendril: Pt[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16, a = t * Math.PI * 3.6, rr = 52 * (1 - t * 0.72);
        tendril.push([cx - 268 + Math.cos(a) * rr, 796 + Math.sin(a) * rr * 0.7]);
      }
      c.line('accent', 'Accent / vine tendril', [[cx - 190, 812], ...tendril], pal.accent, 11);
      break;
    }
    case 'coconut': {
      // Palm frond behind, whole husk nut, cut half beside (round 8).
      for (let i = 0; i < 5; i++) {
        const a = -0.4 - i * 0.34;
        c.line('accent', 'Accent / palm frond', [
          [cx - 40, 330], [cx - 40 + Math.sin(a) * 300, 330 - Math.cos(a) * 220],
          [cx - 40 + Math.sin(a) * 420, 330 - Math.cos(a) * 150],
        ], i % 2 ? pal.accent : mix(pal.accent, '#f6eedd', 0.25), 24);
      }
      c.oval('body', 'Body', cx - 70, 580, 226, 240, pal.body);
      c.oval('body', 'Body / shade', cx - 150, 660, 130, 150, pal.shade, 0.55);
      // Husk fibre strokes.
      const jit = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; i < 14; i++) {
        const fx = cx - 240 + jit(i) * 340, fy = 420 + jit(i + 40) * 320;
        c.line('detail', 'Detail / husk fibre', [[fx, fy], [fx + 26 + jit(i + 80) * 30, fy + 44]], pal.detail, 7);
      }
      // Three dark eyes at the crown.
      for (const [dx, dy] of [[-52, -196], [34, -208], [-8, -152]] as [number, number][])
        c.oval('detail', 'Detail / eye', cx - 70 + dx, 580 + dy, 26, 22, pal.ink);
      c.oval('body', 'Body / highlight', cx - 168, 500, 40, 88, pal.light, 0.5);
      // Cut half: brown shell, white flesh ring, hollow centre.
      c.shape('body', 'Body / half shell', [
        [cx + 118, 640], [cx + 330, 640], [cx + 300, 792], [cx + 150, 792],
      ], pal.shade);
      c.oval('detail', 'Detail / half rim', cx + 224, 640, 112, 40, pal.body);
      c.oval('detail', 'Detail / flesh', cx + 224, 640, 92, 31, '#fbf7ea');
      c.oval('detail', 'Detail / hollow', cx + 224, 640, 56, 19, '#e8dcc0');
      c.limb('detail', 'Detail / grass', [[cx - 300, GROUND], [cx - 332, GROUND - 84]], [20, 10], '#4d9161');
      c.limb('detail', 'Detail / grass', [[cx + 320, GROUND], [cx + 352, GROUND - 84]], [20, 10], '#4d9161');
      break;
    }
    case 'broccoli': {
      // Branching pale stalk under a dense floret canopy (round 8).
      c.shape('accent', 'Accent / stalk', [
        [cx - 66, 836], [cx - 52, 620], [cx - 150, 500], [cx - 96, 452],
        [cx - 30, 540], [cx, 470], [cx + 34, 540], [cx + 100, 452],
        [cx + 154, 500], [cx + 56, 620], [cx + 70, 836],
      ], pal.accent);
      c.line('accent', 'Accent / stalk shade', [[cx - 20, 600], [cx - 14, 820]], pal.shade, 12);
      c.shape('detail', 'Detail / leaf', [[cx - 40, 760], [cx - 240, 700], [cx - 252, 820], [cx - 70, 836]], pal.body);
      c.shape('detail', 'Detail / leaf', [[cx + 44, 790], [cx + 238, 736], [cx + 244, 844], [cx + 72, 848]], pal.shade);
      // Canopy: overlapping floret clusters, dark rim to light top.
      const clusters: [number, number, number][] = [
        [-196, 420, 104], [-96, 330, 122], [28, 300, 132], [152, 340, 118], [226, 438, 96],
        [-140, 470, 104], [0, 440, 124], [140, 472, 104], [-52, 380, 110], [84, 396, 106],
      ];
      for (const [dx, dy, r] of clusters)
        c.oval('body', 'Body / floret cluster', cx + dx, dy, r, r * 0.86, pal.body);
      for (const [dx, dy, r] of clusters)
        c.oval('body', 'Body / floret top', cx + dx - r * 0.22, dy - r * 0.34, r * 0.52, r * 0.42, mix(pal.body, '#f6eedd', 0.30), 0.9);
      // Bud dots over the crown.
      const jit = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; i < 26; i++) {
        const a = jit(i) * Math.PI * 2, rr = Math.sqrt(jit(i + 40));
        c.oval('detail', 'Detail / bud', cx + Math.cos(a) * rr * 250, 392 + Math.sin(a) * rr * 140, 13, 11,
          jit(i + 80) > 0.5 ? pal.accent : pal.detail, 0.9);
      }
      break;
    }
    case 'cauliflower': {
      // Round 9: pale curd lobes cupped by green wrapper leaves.
      for (const sgn of [-1, 1]) {
        c.shape('accent', 'Accent / wrapper leaf', [
          [cx + sgn * 60, 820], [cx + sgn * 330, 760], [cx + sgn * 356, 520],
          [cx + sgn * 268, 380], [cx + sgn * 150, 560], [cx + sgn * 90, 720],
        ], sgn < 0 ? pal.accent : mix(pal.accent, '#f6eedd', 0.16));
        c.line('accent', 'Accent / leaf vein', [[cx + sgn * 110, 780], [cx + sgn * 282, 470]], pal.shade, 9);
      }
      c.shape('accent', 'Accent / stalk', [[cx - 54, 836], [cx + 54, 836], [cx + 38, 720], [cx - 38, 720]], mix(pal.accent, '#f6eedd', 0.35));
      // Curd: clustered lobes, cream with shade between.
      const lobes: [number, number, number][] = [
        [0, 330, 150], [-150, 400, 122], [150, 400, 122], [-196, 520, 108], [196, 520, 108],
        [-96, 560, 116], [96, 560, 116], [0, 470, 138], [0, 620, 104],
      ];
      for (const [dx, dy, r] of lobes) c.oval('body', 'Body / curd lobe', cx + dx, dy, r, r * 0.88, pal.body);
      for (const [dx, dy, r] of lobes)
        c.oval('detail', 'Detail / curd bud', cx + dx - r * 0.3, dy - r * 0.34, r * 0.34, r * 0.28, '#ffffff', 0.75);
      for (const [dx, dy] of [[-120, 470], [120, 470], [0, 560], [-60, 386], [66, 392]] as [number, number][])
        c.line('detail', 'Detail / curd crease', [[cx + dx - 42, dy], [cx + dx, dy + 26], [cx + dx + 42, dy]], pal.detail, 8);
      break;
    }
    case 'eggplant': {
      // Round 10: glossy purple teardrop, green star calyx cap.
      c.shape('body', 'Body', [
        [cx - 66, 356], [cx + 96, 340], [cx + 206, 470], [cx + 218, 660],
        [cx + 110, 816], [cx - 96, 824], [cx - 206, 706], [cx - 188, 500],
      ], pal.body);
      c.shape('body', 'Body / shade', [
        [cx + 96, 340], [cx + 206, 470], [cx + 218, 660], [cx + 110, 816], [cx + 40, 700], [cx + 60, 470],
      ], pal.detail, 0.9, 0.55);
      c.oval('body', 'Body / highlight', cx - 104, 560, 40, 138, '#c9a8e0', 0.75);
      c.oval('body', 'Body / highlight dot', cx - 120, 428, 22, 34, '#ffffff', 0.8);
      // Calyx: green star cap gripping the crown + curved stem.
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * (0.08 + i * 0.17);
        const tx = cx + Math.cos(a) * 196, ty = 372 + Math.sin(a) * 96;
        c.poly('accent', 'Accent / calyx point', [[cx - 40, 330], [tx, ty], [cx + 60, 356]], i % 2 ? pal.accent : mix(pal.accent, '#f6eedd', 0.18));
      }
      c.shape('accent', 'Accent / calyx cap', [
        [cx - 150, 384], [cx - 90, 300], [cx + 90, 292], [cx + 156, 376], [cx + 70, 420], [cx - 76, 424],
      ], pal.accent);
      for (const sgn of [-1, 1])
        c.poly('accent', 'Accent / calyx point', [
          [cx + sgn * 96, 356], [cx + sgn * 216, 448], [cx + sgn * 128, 462], [cx + sgn * 62, 404],
        ], mix(pal.accent, '#1c2a30', 0.12));
      c.limb('accent', 'Accent / stem', [[cx, 316], [cx + 26, 224], [cx + 84, 196]], [34, 28, 20], mix(pal.accent, '#1c2a30', 0.25));
      c.oval('detail', 'Detail / cheek', cx + 92, 640, 38, 24, '#f0a8a0', 0.45);
      for (const dx of [-252, 256])
        c.limb('detail', 'Detail / grass', [[cx + dx, GROUND], [cx + dx + (dx < 0 ? -28 : 28), GROUND - 88]], [20, 10], '#4d9161');
      break;
    }
    case 'corn': {
      // Husk leaves peeling down both sides first.
      c.shape('accent', 'Accent / husk', [[cx - 60, 560], [cx - 280, 640], [cx - 306, 850], [cx - 120, 826], [cx - 66, 700]], pal.accent);
      c.shape('accent', 'Accent / husk', [[cx + 60, 560], [cx + 280, 640], [cx + 306, 850], [cx + 120, 826], [cx + 66, 700]], mix(pal.accent, '#f6eedd', 0.18));
      c.line('accent', 'Accent / husk vein', [[cx - 96, 640], [cx - 232, 820]], pal.shade, 8);
      c.line('accent', 'Accent / husk vein', [[cx + 96, 640], [cx + 232, 820]], pal.shade, 8);
      // Cob.
      c.shape('body', 'Body / cob', [
        [cx - 118, 830], [cx - 128, 470], [cx - 70, 300], [cx, 248], [cx + 70, 300],
        [cx + 128, 470], [cx + 118, 830],
      ], pal.body);
      // Kernel grid, staggered rows, clipped by cob width per row.
      for (let row = 0; row < 9; row++) {
        const y = 356 + row * 54, half = row < 2 ? 74 + row * 22 : 112;
        const n = Math.floor(half / 30);
        for (let i = -n; i <= n; i++) {
          const kx = cx + i * 42 + (row % 2 ? 21 : 0);
          if (Math.abs(kx - cx) > half) continue;
          c.oval('detail', 'Detail / kernel', kx, y, 19, 23, (row + i) % 2 ? mix(pal.body, '#f6eedd', 0.35) : pal.shade, 0.85);
        }
      }
      // Silk strands at the tip.
      for (const dx of [-44, -16, 14, 42])
        c.line('detail', 'Detail / silk', [[cx + dx * 0.4, 262], [cx + dx, 178 - Math.abs(dx) * 0.4]], '#e8d9a8', 9);
      break;
    }
  }
  const plantBand = ['scarf', 'bandana', 'collar', 'necklace'].includes(c.plan.accessory ?? '');
  const plantAnchor = spec.kind === 'coconut' ? { top: 400, mid: 580, half: 200, x: cx - 70 }
    : spec.kind === 'broccoli' ? (plantBand ? { top: 300, mid: 680, half: 120, x: cx } : { top: 300, mid: 420, half: 190, x: cx })
    : spec.kind === 'cauliflower' ? (plantBand ? { top: 240, mid: 660, half: 220, x: cx } : { top: 240, mid: 460, half: 210, x: cx })
    : { top: 330, mid: 580, half: 190, x: cx };
  drawThingAccessory(c, plantAnchor.top, plantAnchor.mid, plantAnchor.half, plantAnchor.x);
}

/* ---------------- Insects & small creatures ------------------------ */

function drawInsect(c: BrainCanvas, spec: InsectSpec) {
  const pal = c.pal, plan = c.plan;
  const flying = plan.pose === 'flying' || plan.pose === 'jumping';
  const groundY = flying ? GROUND - 150 : GROUND;
  c.shadow(500, GROUND + 8, 520);
  const cx = 500;
  switch (spec.kind) {
    case 'spider': {
      const cy = groundY - 300;
      // Web threads behind.
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.15 + i * 0.18);
        c.line('pattern', 'Pattern / web', [[cx, cy - 60], [cx + Math.cos(a) * 420, cy - 60 - Math.sin(a) * 330]], '#b9c6cc', 5);
      }
      for (const r of [150, 250, 350])
        c.line('pattern', 'Pattern / web ring', [[cx - r, cy - 60 - r * 0.32], [cx, cy - 60 - r * 0.78], [cx + r, cy - 60 - r * 0.32]], '#b9c6cc', 5);
      // Eight jointed legs, four a side.
      for (const sgn of [-1, 1]) for (let i = 0; i < 4; i++) {
        const hipX = cx + sgn * 92, hipY = cy + 30 + i * 26;
        const kneeX = cx + sgn * (250 + i * 34), kneeY = cy - 130 + i * 78;
        const footX = cx + sgn * (330 + i * 30), footY = groundY - 14;
        c.limb('legs', 'Legs', [[hipX, hipY], [kneeX, kneeY], [footX, footY]], [34, 26, 17], pal.shade);
      }
      c.oval('body', 'Body / abdomen', cx, cy + 66, 178, 168, pal.body);
      c.oval('pattern', 'Pattern / abdomen mark', cx, cy + 30, 74, 92, pal.accent, 0.9);
      c.oval('pattern', 'Pattern / abdomen spot', cx - 96, cy + 118, 26, 26, pal.light, 0.85);
      c.oval('pattern', 'Pattern / abdomen spot', cx + 96, cy + 118, 26, 26, pal.light, 0.85);
      c.oval('head', 'Head', cx, cy - 118, 118, 104, pal.body);
      c.eye(cx - 44, cy - 128, 27, plan.mood === 'sleepy', 'Head / eye');
      c.eye(cx + 44, cy - 128, 27, plan.mood === 'sleepy', 'Head / eye');
      c.eye(cx - 96, cy - 96, 13, plan.mood === 'sleepy', 'Head / eye');
      c.eye(cx + 96, cy - 96, 13, plan.mood === 'sleepy', 'Head / eye');
      c.line('head', 'Head / smile', [[cx - 38, cy - 62], [cx, cy - 38], [cx + 38, cy - 62]], pal.ink, 8);
      c.oval('head', 'Head / cheek', cx - 88, cy - 66, 26, 16, '#f0a8a0', 0.6);
      c.oval('head', 'Head / cheek', cx + 88, cy - 66, 26, 16, '#f0a8a0', 0.6);
      c.line('head', 'Head / thread', [[cx, cy - 222], [cx, 84]], '#b9c6cc', 6);
      break;
    }
    case 'ant': {
      const cy = groundY - 210;
      // Leaf carried overhead.
      c.shape('pattern', 'Pattern / leaf', [[560, cy - 330], [780, cy - 430], [820, cy - 250], [640, cy - 196]], '#4d9161');
      c.line('pattern', 'Pattern / leaf vein', [[580, cy - 320], [800, cy - 300]], '#2e6b42', 8);
      for (let i = 0; i < 3; i++) {
        const hipX = 500 + (i - 1) * 74;
        c.limb('legs', 'Legs', [[hipX, cy + 40], [hipX - 70 + i * 56, cy + 140], [hipX - 110 + i * 92, groundY - 16]], [30, 23, 16], pal.accent);
      }
      c.oval('body', 'Body / abdomen', 318, cy + 6, 158, 118, pal.body);
      for (let i = 0; i < 3; i++)
        c.line('pattern', 'Pattern / abdomen band', [[268 + i * 56, cy - 96], [252 + i * 56, cy + 98]], pal.accent, 13);
      c.oval('body', 'Body / thorax', 512, cy + 16, 92, 76, pal.body);
      c.oval('head', 'Head', 664, cy - 52, 104, 96, pal.body);
      c.limb('head', 'Head / antenna', [[700, cy - 138], [772, cy - 238], [848, cy - 226]], [19, 15, 12], pal.accent);
      c.limb('head', 'Head / antenna', [[656, cy - 144], [688, cy - 258], [758, cy - 282]], [19, 15, 12], pal.accent);
      c.oval('head', 'Head / antenna tip', 852, cy - 226, 17, 17, pal.accent);
      c.oval('head', 'Head / antenna tip', 762, cy - 282, 17, 17, pal.accent);
      c.eye(700, cy - 74, 21, plan.mood === 'sleepy');
      c.line('head', 'Head / smile', [[706, cy - 6], [748, cy + 6]], pal.ink, 7);
      c.limb('head', 'Head / mandible', [[752, cy + 18], [806, cy + 52]], [20, 13], pal.accent);
      c.oval('head', 'Head / cheek', 650, cy - 12, 26, 16, '#f0a8a0', 0.6);
      c.limb('legs', 'Legs / raised arm', [[560, cy - 30], [612, cy - 196]], [26, 19], pal.accent);
      break;
    }
    case 'ladybug': {
      // Top view, head at the TOP (round 2 put the face at the
      // bottom and the beetle read upside down): black head cap,
      // antennae up, shell dome below it split down the middle.
      const cy = groundY - 300;
      for (const sgn of [-1, 1]) for (let i = 0; i < 3; i++)
        c.limb('legs', 'Legs', [[cx + sgn * 200, cy - 40 + i * 86], [cx + sgn * 310, cy + 30 + i * 78], [cx + sgn * 352, groundY - 16]], [32, 25, 17], pal.accent);
      c.shape('body', 'Body / shell', [
        [cx - 258, cy + 238], [cx - 272, cy + 10], [cx - 196, cy - 128], [cx, cy - 168],
        [cx + 196, cy - 128], [cx + 272, cy + 10], [cx + 258, cy + 238],
      ], pal.body);
      c.line('pattern', 'Pattern / shell split', [[cx, cy - 150], [cx, cy + 234]], pal.accent, 13);
      for (const [dx, dy, r] of [[-142, -52, 44], [142, -52, 44], [-198, 86, 38], [198, 86, 38], [-98, 162, 34], [98, 162, 34]] as [number, number, number][])
        c.oval('pattern', 'Pattern / spot', cx + dx, cy + dy, r, r, pal.accent);
      c.oval('body', 'Body / shell shine', cx - 132, cy - 84, 60, 32, '#ffffff', 0.5);
      // Pronotum band + head cap above the shell.
      c.shape('head', 'Head / pronotum', [[cx - 168, cy - 118], [cx + 168, cy - 118], [cx + 132, cy - 196], [cx - 132, cy - 196]], pal.accent);
      c.oval('head', 'Head / pronotum patch', cx - 118, cy - 156, 34, 26, '#ffffff');
      c.oval('head', 'Head / pronotum patch', cx + 118, cy - 156, 34, 26, '#ffffff');
      c.shape('head', 'Head', [[cx - 104, cy - 188], [cx + 104, cy - 188], [cx + 76, cy - 282], [cx - 76, cy - 282]], pal.accent);
      c.oval('head', 'Head / eye patch', cx - 50, cy - 238, 32, 28, '#ffffff');
      c.oval('head', 'Head / eye patch', cx + 50, cy - 238, 32, 28, '#ffffff');
      c.eye(cx - 50, cy - 240, 15, plan.mood === 'sleepy', 'Head / eye');
      c.eye(cx + 50, cy - 240, 15, plan.mood === 'sleepy', 'Head / eye');
      c.limb('head', 'Head / antenna', [[cx - 56, cy - 276], [cx - 138, cy - 356]], [17, 12], pal.accent);
      c.limb('head', 'Head / antenna', [[cx + 56, cy - 276], [cx + 138, cy - 356]], [17, 12], pal.accent);
      c.oval('head', 'Head / antenna tip', cx - 142, cy - 360, 17, 17, pal.accent);
      c.oval('head', 'Head / antenna tip', cx + 142, cy - 360, 17, 17, pal.accent);
      c.oval('head', 'Head / cheek', cx - 88, cy - 210, 19, 11, '#f0a8a0', 0.7);
      c.oval('head', 'Head / cheek', cx + 88, cy - 210, 19, 11, '#f0a8a0', 0.7);
      break;
    }
    case 'dragonfly': {
      const cy = groundY - 330;
      // Two pairs of long translucent wings.
      for (const sgn of [-1, 1]) {
        c.shape('wings', 'Wings / fore wing', [
          [cx + sgn * 40, cy - 60], [cx + sgn * 430, cy - 236], [cx + sgn * 452, cy - 150], [cx + sgn * 90, cy + 6],
        ], pal.accent, 0.9, 0.62);
        c.shape('wings', 'Wings / hind wing', [
          [cx + sgn * 46, cy + 6], [cx + sgn * 396, cy + 66], [cx + sgn * 372, cy + 150], [cx + sgn * 80, cy + 84],
        ], pal.accent, 0.9, 0.5);
        c.line('wings', 'Wings / vein', [[cx + sgn * 60, cy - 40], [cx + sgn * 428, cy - 196]], pal.shade, 6);
      }
      // Segmented needle abdomen downward.
      c.limb('body', 'Body / abdomen', [[cx, cy + 30], [cx - 8, cy + 300], [cx, groundY - 66]], [64, 44, 22], pal.body);
      for (let i = 0; i < 6; i++)
        c.line('pattern', 'Pattern / segment', [[cx - 30 + i * 2, cy + 92 + i * 52], [cx + 30 - i * 2, cy + 92 + i * 52]], pal.shade, 9);
      c.oval('body', 'Body / thorax', cx, cy, 84, 96, pal.body);
      for (const sgn of [-1, 1]) for (let i = 0; i < 3; i++)
        c.limb('legs', 'Legs', [[cx + sgn * 56, cy + 52 + i * 24], [cx + sgn * 140, cy + 150 + i * 36]], [19, 13], pal.shade);
      c.oval('head', 'Head', cx, cy - 128, 96, 80, pal.body);
      c.oval('head', 'Head / compound eye', cx - 56, cy - 146, 52, 58, pal.shade);
      c.oval('head', 'Head / compound eye', cx + 56, cy - 146, 52, 58, pal.shade);
      c.oval('head', 'Head / eye shine', cx - 72, cy - 168, 17, 17, '#ffffff', 0.9);
      c.oval('head', 'Head / eye shine', cx + 40, cy - 168, 17, 17, '#ffffff', 0.9);
      c.line('head', 'Head / smile', [[cx - 30, cy - 84], [cx, cy - 64], [cx + 30, cy - 84]], pal.ink, 7);
      c.oval('head', 'Head / cheek', cx - 76, cy - 88, 20, 12, '#f0a8a0', 0.6);
      c.oval('head', 'Head / cheek', cx + 76, cy - 88, 20, 12, '#f0a8a0', 0.6);
      break;
    }
  }
  drawAccessories(c, 430, groundY - 360, 500, groundY - 410, 92);
}

/* ---------------- Vehicles ----------------------------------------- */

function drawVehicle(c: BrainCanvas, spec: VehicleSpec) {
  const pal = c.pal, plan = c.plan;
  const flying = plan.pose === 'flying';
  const groundY = flying ? GROUND - 140 : GROUND;
  c.shadow(500, GROUND + 8, 700);
  const wheel = (x: number, r: number) => {
    c.oval('wheels', 'Wheels / tire', x, groundY - r, r, r, pal.ink);
    c.oval('wheels', 'Wheels / hub', x, groundY - r, r * 0.52, r * 0.52, '#e8e2d4');
    c.oval('wheels', 'Wheels / axle', x, groundY - r, r * 0.2, r * 0.2, pal.shade);
  };
  switch (spec.kind) {
    case 'bus': {
      const top = groundY - 470;
      c.shape('body', 'Body', [
        [118, top + 60], [170, top], [800, top], [876, top + 70], [882, groundY - 96],
        [118, groundY - 96],
      ], pal.body);
      c.poly('body', 'Body / stripe', [[118, groundY - 210], [882, groundY - 210], [882, groundY - 150], [118, groundY - 150]], pal.accent);
      for (let i = 0; i < 5; i++)
        c.shape('windows', 'Windows / pane', [[162 + i * 118, top + 52], [258 + i * 118, top + 52], [258 + i * 118, top + 168], [162 + i * 118, top + 168]], '#bfe0ea');
      c.shape('windows', 'Windows / windshield', [[770, top + 52], [842, top + 92], [844, top + 168], [770, top + 168]], '#bfe0ea');
      c.shape('detail', 'Detail / door', [[700, top + 196], [786, top + 196], [786, groundY - 104], [700, groundY - 104]], pal.accent, 0.9, 0.55);
      c.line('detail', 'Detail / door split', [[743, top + 196], [743, groundY - 104]], pal.light, 8);
      c.oval('detail', 'Detail / headlight', 858, groundY - 238, 24, 24, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[826, groundY - 128], [892, groundY - 128], [892, groundY - 88], [826, groundY - 88]], pal.detail);
      c.shape('detail', 'Detail / route sign', [[430, top + 196], [610, top + 196], [610, top + 248], [430, top + 248]], pal.light);
      for (const wx of [262, 700]) c.oval('body', 'Body / wheel arch', wx, groundY - 92, 104, 96, pal.shade);
      wheel(262, 84); wheel(700, 84);
      break;
    }
    case 'truck': {
      const bedTop = groundY - 400, cabTop = groundY - 452;
      // Cargo bed + crates.
      c.shape('body', 'Body / cargo bed', [[104, bedTop], [548, bedTop], [548, groundY - 110], [104, groundY - 110]], pal.shade);
      c.shape('detail', 'Detail / crate', [[140, bedTop - 118], [300, bedTop - 118], [300, bedTop], [140, bedTop]], '#c98d54');
      c.shape('detail', 'Detail / crate', [[322, bedTop - 92], [462, bedTop - 92], [462, bedTop], [322, bedTop]], '#b07a4a');
      c.line('detail', 'Detail / crate cross', [[140, bedTop - 118], [300, bedTop]], '#8a5f3d', 10);
      c.line('detail', 'Detail / crate cross', [[300, bedTop - 118], [140, bedTop]], '#8a5f3d', 10);
      c.shape('body', 'Body / bed rail', [[104, bedTop], [548, bedTop], [548, bedTop + 44], [104, bedTop + 44]], pal.body);
      // Cab.
      c.shape('body', 'Body / cab', [
        [560, groundY - 110], [560, cabTop], [712, cabTop], [824, cabTop + 130],
        [880, cabTop + 196], [884, groundY - 110],
      ], pal.body);
      c.shape('windows', 'Windows / windshield', [[716, cabTop + 36], [800, cabTop + 140], [716, cabTop + 140]], '#bfe0ea');
      c.shape('windows', 'Windows / side window', [[592, cabTop + 36], [688, cabTop + 36], [688, cabTop + 140], [592, cabTop + 140]], '#bfe0ea');
      c.shape('detail', 'Detail / door', [[584, cabTop + 162], [700, cabTop + 162], [700, groundY - 122], [584, groundY - 122]], pal.shade, 0.9, 0.6);
      c.line('detail', 'Detail / door handle', [[648, cabTop + 196], [688, cabTop + 196]], pal.light, 10);
      c.oval('detail', 'Detail / headlight', 862, groundY - 210, 24, 24, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[824, groundY - 140], [896, groundY - 140], [896, groundY - 100], [824, groundY - 100]], pal.detail);
      c.poly('body', 'Body / stripe', [[560, groundY - 196], [884, groundY - 196], [884, groundY - 156], [560, groundY - 156]], pal.accent);
      for (const wx of [252, 716]) c.oval('body', 'Body / wheel arch', wx, groundY - 104, 108, 100, pal.ink, 0.85);
      wheel(252, 88); wheel(716, 88);
      break;
    }
    case 'helicopter': {
      const cy = groundY - 330;
      // Tail boom + tail rotor.
      c.limb('body', 'Body / tail boom', [[430, cy - 30], [196, cy - 96]], [74, 40], pal.body);
      c.shape('detail', 'Detail / tail fin', [[196, cy - 96], [140, cy - 208], [216, cy - 196], [226, cy - 60]], pal.accent);
      c.limb('detail', 'Detail / tail rotor', [[168, cy - 196], [168, cy - 40]], [22, 22], pal.detail);
      c.oval('detail', 'Detail / tail rotor hub', 168, cy - 118, 20, 20, pal.shade);
      // Cabin egg + glass bubble.
      c.shape('body', 'Body / cabin', [
        [420, cy - 190], [620, cy - 220], [786, cy - 110], [820, cy + 60],
        [700, cy + 176], [480, cy + 176], [380, cy + 60], [380, cy - 110],
      ], pal.body);
      c.shape('windows', 'Windows / glass bubble', [
        [560, cy - 176], [700, cy - 150], [786, cy - 60], [782, cy + 70], [620, cy + 96], [548, cy - 20],
      ], pal.accent, 0.9, 0.95);
      c.shape('windows', 'Windows / glass shine', [[612, cy - 140], [676, cy - 128], [620, cy + 30], [576, cy + 16]], '#ffffff', 0.9, 0.55);
      c.shape('detail', 'Detail / door', [[440, cy - 120], [536, cy - 120], [536, cy + 140], [440, cy + 140]], pal.shade, 0.9, 0.55);
      c.shape('body', 'Body / stripe', [[384, cy + 96], [806, cy + 96], [760, cy + 150], [430, cy + 150]], pal.accent, 0.9, 0.9);
      // Mast + main rotor.
      c.limb('detail', 'Detail / mast', [[576, cy - 206], [576, cy - 282]], [34, 30], pal.detail);
      c.limb('detail', 'Detail / main rotor', [[176, cy - 306], [976, cy - 272]], [26, 20], pal.detail);
      c.oval('detail', 'Detail / rotor hub', 576, cy - 290, 34, 24, pal.shade);
      // Skids.
      for (const dx of [-96, 110]) c.limb('wheels', 'Wheels / skid strut', [[576 + dx, cy + 168], [576 + dx, groundY - 34]], [24, 20], pal.detail);
      c.limb('wheels', 'Wheels / skid', [[392, groundY - 26], [820, groundY - 26]], [30, 30], pal.detail);
      c.limb('wheels', 'Wheels / skid tip', [[820, groundY - 26], [876, groundY - 66]], [28, 20], pal.detail);
      break;
    }
    case 'scooter': {
      // Step-through scooter: rear cowl + seat, flat floorboard,
      // curved front leg shield, steering column with headlamp.
      const rearX = 268, frontX = 756, wheelR = 86;
      c.shape('body', 'Body / rear cowl', [
        [150, groundY - 120], [168, groundY - 300], [300, groundY - 356], [452, groundY - 330],
        [486, groundY - 196], [420, groundY - 118],
      ], pal.body);
      c.shape('body', 'Body / cowl shade', [
        [168, groundY - 300], [300, groundY - 356], [330, groundY - 200], [240, groundY - 140], [168, groundY - 180],
      ], pal.shade, 0.9, 0.7);
      // Side vent redrawn (round 5: the pale oval read as a moon):
      // a recessed shade panel with three slanted vent slats.
      c.shape('detail', 'Detail / vent panel', [
        [238, groundY - 268], [356, groundY - 282], [372, groundY - 222], [254, groundY - 206],
      ], pal.shade, 0.9, 0.85);
      for (let i = 0; i < 3; i++)
        c.line('detail', 'Detail / vent slat', [
          [262 + i * 8, groundY - 254 + i * 17], [344 + i * 8, groundY - 266 + i * 17],
        ], pal.detail, 11);
      // Seat: thick teardrop, raised rear, nose tapering down to
      // the tunnel, shaded underside on a post — round 3's flat
      // slab read as a tray.
      c.limb('detail', 'Detail / seat post', [[330, groundY - 318], [330, groundY - 238]], [44, 52], pal.shade);
      c.shape('detail', 'Detail / seat underside', [
        [206, groundY - 330], [470, groundY - 336], [522, groundY - 306], [452, groundY - 282],
        [258, groundY - 284], [202, groundY - 306],
      ], pal.shade);
      c.shape('detail', 'Detail / seat', [
        [196, groundY - 344], [262, groundY - 396], [430, groundY - 392], [512, groundY - 352],
        [528, groundY - 318], [452, groundY - 306], [252, groundY - 308], [196, groundY - 324],
      ], pal.detail);
      c.line('detail', 'Detail / seat stitch', [[248, groundY - 356], [380, groundY - 368], [486, groundY - 344]], pal.light, 7);
      // Centre tunnel rising from floorboard to the seat nose.
      c.shape('body', 'Body / tunnel', [
        [448, groundY - 150], [470, groundY - 300], [540, groundY - 312], [566, groundY - 150],
      ], pal.body);
      // Floorboard with depth: top mat with ribs, side skirt below.
      c.shape('body', 'Body / floorboard skirt', [[452, groundY - 128], [648, groundY - 128], [632, groundY - 88], [468, groundY - 88]], pal.shade);
      c.shape('body', 'Body / floorboard', [[452, groundY - 150], [648, groundY - 150], [648, groundY - 122], [452, groundY - 122]], pal.body);
      c.shape('detail', 'Detail / floor mat', [[472, groundY - 150], [628, groundY - 150], [628, groundY - 130], [472, groundY - 130]], pal.detail);
      for (const rx of [502, 542, 582])
        c.line('detail', 'Detail / floor rib', [[rx, groundY - 148], [rx, groundY - 132]], pal.light, 6);
      // Front leg shield curving up to the handlebar.
      c.shape('body', 'Body / leg shield', [
        [618, groundY - 104], [660, groundY - 330], [726, groundY - 470], [806, groundY - 452],
        [812, groundY - 300], [748, groundY - 120],
      ], pal.body);
      c.shape('accent', 'Accent / shield stripe', [
        [700, groundY - 452], [748, groundY - 444], [730, groundY - 180], [688, groundY - 180],
      ], pal.accent);
      c.oval('detail', 'Detail / horn cover', 726, groundY - 330, 30, 44, pal.accent);
      // Steering column, handlebar, mirror, headlamp.
      c.limb('detail', 'Detail / steering column', [[758, groundY - 452], [724, groundY - 548]], [40, 34], pal.shade);
      c.limb('detail', 'Detail / handlebar', [[646, groundY - 566], [724, groundY - 548], [806, groundY - 570]], [26, 26, 22], pal.detail);
      c.oval('detail', 'Detail / grip', 642, groundY - 568, 30, 17, pal.detail);
      c.oval('detail', 'Detail / grip', 810, groundY - 572, 30, 17, pal.detail);
      c.limb('detail', 'Detail / mirror stalk', [[700, groundY - 556], [664, groundY - 650]], [15, 12], pal.detail);
      c.oval('windows', 'Windows / mirror', 656, groundY - 664, 42, 32, '#bfe0ea');
      c.oval('detail', 'Detail / headlamp rim', 756, groundY - 512, 46, 46, pal.detail);
      c.oval('detail', 'Detail / headlamp', 756, groundY - 512, 36, 36, '#f6e7c8');
      c.oval('detail', 'Detail / tail light', 168, groundY - 300, 22, 30, '#c84b54');
      // Mudguards + wheels.
      c.shape('body', 'Body / front mudguard', [[frontX - 104, groundY - 96], [frontX - 60, groundY - 188], [frontX + 66, groundY - 188], [frontX + 108, groundY - 92], [frontX + 60, groundY - 128], [frontX - 58, groundY - 128]], pal.body);
      c.shape('body', 'Body / rear mudguard', [[rearX - 108, groundY - 92], [rearX - 64, groundY - 182], [rearX + 70, groundY - 182], [rearX + 110, groundY - 90], [rearX + 58, groundY - 124], [rearX - 60, groundY - 124]], pal.shade);
      wheel(rearX, wheelR); wheel(frontX, wheelR);
      c.limb('detail', 'Detail / stand', [[520, groundY - 110], [470, groundY - 8]], [20, 15], pal.detail);
      break;
    }
    case 'ambulance': {
      const top = groundY - 500;
      // Shade silhouette offset behind the white body so it never
      // melts into a cream ground (round-3 contrast flaw).
      c.shape('body', 'Body / outline shade', [
        [126, top + 54], [174, top + 14], [662, top + 14], [662, groundY - 90], [126, groundY - 90],
      ], pal.shade, 0.9, 0.85);
      c.shape('body', 'Body / outline shade', [
        [662, top + 134], [778, top + 164], [876, top + 282], [898, top + 354],
        [898, groundY - 90], [662, groundY - 90],
      ], pal.shade, 0.9, 0.85);
      // Box body (patient compartment) + cab nose.
      c.shape('body', 'Body', [
        [112, top + 40], [160, top], [648, top], [648, groundY - 104], [112, groundY - 104],
      ], pal.body);
      c.shape('body', 'Body / cab', [
        [648, top + 120], [764, top + 150], [862, top + 268], [884, top + 340],
        [884, groundY - 104], [648, groundY - 104],
      ], pal.body);
      c.poly('body', 'Body / shade skirt', [[112, groundY - 168], [884, groundY - 168], [884, groundY - 104], [112, groundY - 104]], pal.shade, 0.55);
      // Red stripe the length of the vehicle.
      c.poly('accent', 'Accent / stripe', [[112, groundY - 268], [884, groundY - 268], [884, groundY - 212], [112, groundY - 212]], pal.accent);
      // Windows: compartment window + cab glass.
      c.shape('windows', 'Windows / compartment window', [[176, top + 64], [330, top + 64], [330, top + 168], [176, top + 168]], '#bfe0ea');
      c.poly('windows', 'Windows / cab window', [[676, top + 150], [758, top + 176], [836, top + 272], [676, top + 272]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[706, top + 176], [762, top + 262]], '#ffffff', 13);
      // Red cross symbol on the flank (no text, ever).
      c.poly('accent', 'Accent / cross', [
        [452, top + 56], [516, top + 56], [516, top + 108], [568, top + 108], [568, top + 172],
        [516, top + 172], [516, top + 224], [452, top + 224], [452, top + 172], [400, top + 172],
        [400, top + 108], [452, top + 108],
      ], pal.accent);
      // Sliding door outline + handle.
      c.line('detail', 'Detail / roof edge', [[150, top + 8], [646, top + 8]], pal.shade, 10);
      c.line('detail', 'Detail / rear edge', [[118, top + 48], [118, groundY - 112]], pal.shade, 10);
      c.line('detail', 'Detail / door outline', [[356, top + 52], [356, groundY - 116]], pal.shade, 9);
      c.line('detail', 'Detail / door handle', [[372, groundY - 300], [420, groundY - 300]], pal.detail, 11);
      c.line('detail', 'Detail / cab door', [[660, top + 292], [660, groundY - 116]], pal.shade, 9);
      // Roof siren lights: red + blue domes on a bar.
      c.shape('detail', 'Detail / siren bar', [[300, top - 26], [560, top - 26], [560, top + 2], [300, top + 2]], pal.detail);
      c.shape('accent', 'Accent / siren red', [[322, top - 26], [330, top - 76], [404, top - 76], [412, top - 26]], '#c84b54');
      c.shape('detail', 'Detail / siren blue', [[448, top - 26], [456, top - 76], [530, top - 76], [538, top - 26]], '#4379c8');
      c.oval('accent', 'Accent / siren glow', 367, top - 58, 74, 30, '#c84b54', 0.28);
      c.oval('detail', 'Detail / siren glow', 493, top - 58, 74, 30, '#4379c8', 0.28);
      c.oval('detail', 'Detail / headlight', 862, groundY - 238, 24, 24, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[820, groundY - 140], [896, groundY - 140], [896, groundY - 100], [820, groundY - 100]], pal.detail);
      c.oval('accent', 'Accent / tail light', 128, groundY - 238, 16, 30, pal.accent);
      for (const wx of [268, 716]) c.oval('body', 'Body / wheel arch', wx, groundY - 100, 106, 98, pal.detail, 0.9);
      wheel(268, 86); wheel(716, 86);
      break;
    }
    case 'tractor': {
      // Huge rear wheel, small front wheel, hood, glass cab, stack.
      const rearX = 292, frontX = 756;
      // Hood + grille.
      c.shape('body', 'Body / hood', [
        [520, groundY - 330], [800, groundY - 330], [856, groundY - 280], [856, groundY - 150],
        [520, groundY - 150],
      ], pal.body);
      c.shape('detail', 'Detail / grille', [[800, groundY - 318], [850, groundY - 276], [850, groundY - 168], [800, groundY - 168]], pal.detail);
      for (const gy of [-292, -254, -216])
        c.line('detail', 'Detail / grille bar', [[806, groundY + gy], [846, groundY + gy]], pal.light, 8);
      c.oval('detail', 'Detail / headlight', 782, groundY - 292, 24, 24, '#f6e7c8');
      c.shape('body', 'Body / hood stripe', [[520, groundY - 206], [800, groundY - 206], [800, groundY - 172], [520, groundY - 172]], pal.accent);
      // Cab with glass all round and a roof.
      c.shape('body', 'Body / cab', [
        [196, groundY - 150], [196, groundY - 520], [250, groundY - 566], [486, groundY - 566],
        [520, groundY - 520], [520, groundY - 150],
      ], pal.body);
      c.shape('windows', 'Windows / cab glass', [[232, groundY - 520], [486, groundY - 520], [486, groundY - 330], [232, groundY - 330]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[282, groundY - 500], [356, groundY - 356]], '#ffffff', 14);
      c.line('detail', 'Detail / cab pillar', [[362, groundY - 520], [362, groundY - 330]], pal.shade, 16);
      c.shape('detail', 'Detail / roof', [[178, groundY - 566], [538, groundY - 566], [518, groundY - 606], [198, groundY - 606]], pal.shade);
      c.shape('detail', 'Detail / door', [[232, groundY - 310], [486, groundY - 310], [486, groundY - 166], [232, groundY - 166]], pal.shade, 0.9, 0.55);
      c.line('detail', 'Detail / door handle', [[420, groundY - 272], [466, groundY - 272]], pal.light, 10);
      // Exhaust stack with a smoke puff, steps, rear fender.
      c.limb('detail', 'Detail / exhaust stack', [[556, groundY - 330], [556, groundY - 540]], [30, 24], pal.detail);
      c.oval('detail', 'Detail / smoke', 556, groundY - 584, 34, 26, '#cfd8dc', 0.85);
      c.oval('detail', 'Detail / smoke', 590, groundY - 624, 26, 20, '#cfd8dc', 0.7);
      c.shape('detail', 'Detail / step', [[470, groundY - 150], [560, groundY - 150], [560, groundY - 118], [470, groundY - 118]], pal.detail);
      c.shape('body', 'Body / rear fender', [
        [rearX - 178, groundY - 196], [rearX - 150, groundY - 330], [rearX + 130, groundY - 344],
        [rearX + 184, groundY - 210], [rearX + 128, groundY - 238], [rearX - 116, groundY - 240],
      ], pal.shade);
      // Wheels: rear enormous with tread lugs, front small.
      wheel(rearX, 168);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        c.line('wheels', 'Wheels / tread', [
          [rearX + Math.cos(a) * 138, groundY - 168 + Math.sin(a) * 138],
          [rearX + Math.cos(a) * 164, groundY - 168 + Math.sin(a) * 164],
        ], pal.detail, 17);
      }
      c.oval('wheels', 'Wheels / rear hub', rearX, groundY - 168, 62, 62, pal.accent);
      c.oval('wheels', 'Wheels / rear axle', rearX, groundY - 168, 24, 24, pal.detail);
      wheel(frontX, 88);
      c.oval('wheels', 'Wheels / front hub', frontX, groundY - 88, 36, 36, pal.accent);
      break;
    }
    case 'firetruck': {
      const top = groundY - 486;
      // Long body + cab nose, cream stripe the length of it.
      c.shape('body', 'Body', [
        [104, top + 44], [152, top], [612, top], [612, groundY - 104], [104, groundY - 104],
      ], pal.body);
      c.shape('body', 'Body / cab', [
        [612, top + 96], [744, top + 122], [848, top + 250], [876, top + 330],
        [876, groundY - 104], [612, groundY - 104],
      ], pal.body);
      c.poly('accent', 'Accent / stripe', [[104, groundY - 252], [876, groundY - 252], [876, groundY - 200], [104, groundY - 200]], pal.accent);
      c.poly('body', 'Body / shade skirt', [[104, groundY - 164], [876, groundY - 164], [876, groundY - 104], [104, groundY - 104]], pal.shade, 0.55);
      // Cab glass + door.
      c.poly('windows', 'Windows / cab window', [[640, top + 130], [736, top + 152], [828, top + 262], [640, top + 262]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[676, top + 156], [734, top + 252]], '#ffffff', 13);
      c.line('detail', 'Detail / cab door', [[628, top + 282], [628, groundY - 116]], pal.shade, 9);
      c.line('detail', 'Detail / door handle', [[648, groundY - 296], [694, groundY - 296]], pal.light, 10);
      // Shuttered side compartments + hose reel.
      for (const sx of [140, 322]) {
        c.shape('detail', 'Detail / shutter', [[sx, top + 56], [sx + 156, top + 56], [sx + 156, top + 216], [sx, top + 216]], pal.shade, 0.9, 0.65);
        for (let i = 1; i < 5; i++)
          c.line('detail', 'Detail / shutter slat', [[sx + 8, top + 56 + i * 32], [sx + 148, top + 56 + i * 32]], pal.light, 6);
      }
      c.oval('detail', 'Detail / hose reel', 548, top + 136, 52, 52, pal.accent);
      c.oval('detail', 'Detail / hose reel hub', 548, top + 136, 30, 30, pal.shade);
      c.oval('detail', 'Detail / hose reel axle', 548, top + 136, 12, 12, pal.detail);
      // Silver ladder on the roof: two rails, rungs between.
      c.limb('detail', 'Detail / ladder rail', [[128, top - 58], [640, top - 58]], [17, 17], '#a4b5bd');
      c.limb('detail', 'Detail / ladder rail', [[128, top - 18], [640, top - 18]], [17, 17], '#a4b5bd');
      for (let i = 0; i < 9; i++)
        c.line('detail', 'Detail / ladder rung', [[160 + i * 56, top - 58], [160 + i * 56, top - 18]], '#7d94a8', 11);
      c.limb('detail', 'Detail / ladder support', [[220, top - 14], [220, top + 4]], [20, 20], pal.detail);
      c.limb('detail', 'Detail / ladder support', [[560, top - 14], [560, top + 4]], [20, 20], pal.detail);
      // Siren lights on the cab roof.
      c.shape('accent', 'Accent / siren red', [[648, top + 96], [656, top + 48], [716, top + 48], [724, top + 96]], '#c84b54');
      c.shape('detail', 'Detail / siren blue', [[736, top + 100], [744, top + 54], [798, top + 62], [802, top + 106]], '#4379c8');
      c.oval('accent', 'Accent / siren glow', 686, top + 66, 66, 26, '#c84b54', 0.28);
      c.oval('detail', 'Detail / headlight', 856, groundY - 232, 24, 24, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[812, groundY - 140], [890, groundY - 140], [890, groundY - 100], [812, groundY - 100]], pal.detail);
      c.oval('accent', 'Accent / tail light', 120, groundY - 232, 16, 30, pal.accent);
      for (const wx of [262, 700]) c.oval('body', 'Body / wheel arch', wx, groundY - 100, 106, 98, pal.detail, 0.9);
      wheel(262, 86); wheel(700, 86);
      break;
    }
    case 'policecar': {
      // Sedan: white body, navy stripe, roof light bar, door badge.
      c.shape('body', 'Body / outline shade', [
        [104, groundY - 196], [150, groundY - 300], [300, groundY - 322], [392, groundY - 452],
        [640, groundY - 452], [770, groundY - 330], [878, groundY - 292], [896, groundY - 196],
        [896, groundY - 104], [104, groundY - 104],
      ], pal.shade, 0.9, 0.85);
      c.shape('body', 'Body', [
        [96, groundY - 210], [142, groundY - 314], [292, groundY - 336], [384, groundY - 466],
        [632, groundY - 466], [762, groundY - 344], [870, groundY - 306], [888, groundY - 210],
        [888, groundY - 118], [96, groundY - 118],
      ], pal.body);
      c.poly('windows', 'Windows / windshield', [[648, groundY - 440], [738, groundY - 346], [648, groundY - 346]], '#bfe0ea');
      c.shape('windows', 'Windows / side window', [[420, groundY - 440], [620, groundY - 440], [620, groundY - 346], [396, groundY - 346]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[462, groundY - 424], [522, groundY - 360]], '#ffffff', 13);
      c.line('detail', 'Detail / door outline', [[408, groundY - 332], [408, groundY - 130]], pal.shade, 9);
      c.line('detail', 'Detail / door outline', [[636, groundY - 332], [636, groundY - 130]], pal.shade, 9);
      c.line('detail', 'Detail / door handle', [[576, groundY - 306], [622, groundY - 306]], pal.detail, 11);
      c.poly('accent', 'Accent / stripe', [[96, groundY - 252], [888, groundY - 252], [888, groundY - 206], [96, groundY - 206]], pal.accent);
      // Star badge on the door (symbol only, no text).
      const badge: Pt[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2, rr = i % 2 ? 26 : 58;
        badge.push([522 + Math.cos(a) * rr, groundY - 300 + Math.sin(a) * rr]);
      }
      c.poly('accent', 'Accent / badge', badge, '#e8c84a');
      c.oval('accent', 'Accent / badge centre', 522, groundY - 300, 17, 17, pal.accent);
      // Roof light bar: red + blue domes with glow.
      c.shape('detail', 'Detail / light bar', [[430, groundY - 492], [604, groundY - 492], [604, groundY - 464], [430, groundY - 464]], pal.detail);
      c.shape('accent', 'Accent / siren red', [[444, groundY - 492], [452, groundY - 540], [506, groundY - 540], [514, groundY - 492]], '#c84b54');
      c.shape('detail', 'Detail / siren blue', [[524, groundY - 492], [532, groundY - 540], [586, groundY - 540], [594, groundY - 492]], '#4379c8');
      c.oval('accent', 'Accent / siren glow', 479, groundY - 522, 66, 26, '#c84b54', 0.28);
      c.oval('detail', 'Detail / siren glow', 559, groundY - 522, 66, 26, '#4379c8', 0.28);
      c.oval('detail', 'Detail / headlight', 862, groundY - 262, 26, 20, '#f6e7c8');
      c.oval('accent', 'Accent / tail light', 116, groundY - 262, 18, 24, '#c84b54');
      c.shape('detail', 'Detail / bumper', [[820, groundY - 152], [896, groundY - 152], [896, groundY - 112], [820, groundY - 112]], pal.detail);
      for (const wx of [262, 716]) c.oval('body', 'Body / wheel arch', wx, groundY - 112, 104, 96, pal.detail, 0.9);
      wheel(262, 84); wheel(716, 84);
      break;
    }
    case 'icecreamvan': {
      const top = groundY - 486;
      // Box body + cab nose, serving hatch, roof cone.
      c.shape('body', 'Body', [
        [104, top + 44], [152, top], [612, top], [612, groundY - 104], [104, groundY - 104],
      ], pal.body);
      c.shape('body', 'Body / cab', [
        [612, top + 110], [740, top + 138], [846, top + 262], [874, top + 336],
        [874, groundY - 104], [612, groundY - 104],
      ], pal.body);
      c.poly('accent', 'Accent / stripe', [[104, groundY - 216], [874, groundY - 216], [874, groundY - 168], [104, groundY - 168]], pal.accent);
      c.poly('windows', 'Windows / cab window', [[640, top + 146], [730, top + 168], [820, top + 272], [640, top + 272]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[676, top + 172], [732, top + 262]], '#ffffff', 13);
      c.line('detail', 'Detail / cab door', [[628, top + 292], [628, groundY - 116]], pal.shade, 9);
      c.line('detail', 'Detail / door handle', [[648, groundY - 296], [694, groundY - 296]], pal.light, 10);
      // Open serving hatch with striped awning and counter.
      c.shape('detail', 'Detail / hatch', [[170, top + 92], [470, top + 92], [470, top + 272], [170, top + 272]], '#4a3626');
      c.shape('detail', 'Detail / hatch interior', [[190, top + 112], [450, top + 112], [450, top + 252], [190, top + 252]], '#f6e7c8');
      for (let i = 0; i < 4; i++) {
        const sx = 238 + i * 58;
        c.poly('detail', 'Detail / mini cone', [[sx - 17, top + 196], [sx + 17, top + 196], [sx, top + 244]], '#c98d54');
        c.oval('accent', 'Accent / mini scoop', sx, top + 182, 24, 24, ['#cf7299', '#7fc8a9', '#e8c84a', '#a58fd0'][i]);
      }
      c.shape('accent', 'Accent / awning', [
        [146, top + 96], [494, top + 96], [524, top + 40], [116, top + 40],
      ], pal.accent);
      for (let i = 0; i < 5; i++)
        c.line('accent', 'Accent / awning stripe', [[176 + i * 72, top + 44], [192 + i * 72, top + 92]], '#f6f2e6', 20);
      c.shape('detail', 'Detail / counter', [[150, top + 272], [490, top + 272], [490, top + 302], [150, top + 302]], pal.shade);
      // Giant cone on the roof — the van's sign, no text needed.
      c.poly('detail', 'Detail / roof cone', [[520, top - 108], [600, top - 108], [560, top + 6]], '#c98d54');
      c.line('detail', 'Detail / cone hatch', [[534, top - 76], [586, top - 76]], '#8a5f3d', 8);
      c.line('detail', 'Detail / cone hatch', [[546, top - 44], [574, top - 44]], '#8a5f3d', 8);
      c.oval('accent', 'Accent / roof scoop', 560, top - 138, 58, 52, pal.accent);
      c.oval('accent', 'Accent / roof scoop drip', 528, top - 102, 20, 26, pal.accent);
      c.oval('accent', 'Accent / roof scoop drip', 588, top - 100, 18, 22, pal.accent);
      c.oval('accent', 'Accent / cherry', 560, top - 198, 18, 18, '#c84b54');
      c.line('detail', 'Detail / cherry stem', [[560, top - 212], [578, top - 232]], '#4d9161', 7);
      c.oval('detail', 'Detail / headlight', 850, groundY - 238, 24, 24, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[806, groundY - 140], [884, groundY - 140], [884, groundY - 100], [806, groundY - 100]], pal.detail);
      for (const wx of [262, 700]) c.oval('body', 'Body / wheel arch', wx, groundY - 100, 106, 98, pal.detail, 0.9);
      wheel(262, 86); wheel(700, 86);
      break;
    }
    case 'cementmixer': {
      // Cab front, enormous tilted drum behind, chute at the rear.
      c.shape('body', 'Body / chassis', [[104, groundY - 170], [884, groundY - 170], [884, groundY - 112], [104, groundY - 112]], pal.detail);
      // Drum: pear tilted nose-down toward the cab, spiral stripe.
      c.shape('body', 'Body / drum', [
        [150, groundY - 300], [250, groundY - 520], [470, groundY - 580], [640, groundY - 500],
        [668, groundY - 330], [540, groundY - 216], [300, groundY - 200], [176, groundY - 238],
      ], pal.body);
      c.shape('accent', 'Accent / drum spiral', [
        [252, groundY - 512], [360, groundY - 556], [520, groundY - 300], [430, groundY - 232],
        [300, groundY - 420],
      ], pal.accent, 0.9, 0.92);
      c.shape('accent', 'Accent / drum spiral', [
        [470, groundY - 576], [566, groundY - 540], [652, groundY - 380], [596, groundY - 290],
        [520, groundY - 470],
      ], pal.accent, 0.9, 0.75);
      c.oval('detail', 'Detail / drum mouth', 178, groundY - 300, 44, 66, pal.detail);
      c.oval('detail', 'Detail / drum mouth inner', 178, groundY - 300, 26, 44, pal.shade);
      if (plan.pose === 'rotating') {
        // Rotation arcs around the drum with arrowheads (round 7).
        for (const [r, a0] of [[252, -2.5], [292, 0.4]] as [number, number][]) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 10; k++) {
            const a = a0 + (k / 10) * 1.7;
            arc.push([408 + Math.cos(a) * r, groundY - 392 + Math.sin(a) * r * 0.78]);
          }
          c.line('detail', 'Detail / drum rotation arc', arc, pal.detail, 13);
          const ae = a0 + 1.7, ex = 408 + Math.cos(ae) * r, ey = groundY - 392 + Math.sin(ae) * r * 0.78;
          c.poly('detail', 'Detail / drum rotation arrow', [[ex, ey], [ex - 44, ey - 8], [ex - 14, ey + 38]], pal.detail);
        }
      }
      // Discharge chute angling down behind the drum.
      c.limb('detail', 'Detail / chute', [[168, groundY - 262], [84, groundY - 150]], [40, 30], pal.shade);
      c.limb('detail', 'Detail / drum support', [[330, groundY - 220], [330, groundY - 160]], [36, 36], pal.detail);
      c.limb('detail', 'Detail / drum support', [[560, groundY - 240], [560, groundY - 160]], [36, 36], pal.detail);
      // Cab.
      c.shape('body', 'Body / cab', [
        [664, groundY - 112], [664, groundY - 452], [776, groundY - 452], [856, groundY - 330],
        [884, groundY - 262], [884, groundY - 112],
      ], pal.accent);
      c.poly('windows', 'Windows / cab window', [[688, groundY - 420], [768, groundY - 420], [836, groundY - 322], [688, groundY - 322]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[716, groundY - 402], [772, groundY - 330]], '#ffffff', 12);
      c.line('detail', 'Detail / cab door', [[680, groundY - 300], [680, groundY - 124]], pal.shade, 9);
      c.line('detail', 'Detail / door handle', [[700, groundY - 272], [744, groundY - 272]], pal.light, 10);
      c.oval('detail', 'Detail / headlight', 862, groundY - 226, 24, 24, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[820, groundY - 152], [896, groundY - 152], [896, groundY - 112], [820, groundY - 112]], pal.detail);
      for (const wx of [268, 716]) c.oval('body', 'Body / wheel arch', wx, groundY - 104, 106, 98, pal.detail, 0.9);
      wheel(268, 86); wheel(716, 86);
      break;
    }
    case 'excavator': {
      // Tracks, rotating house, boom + stick + toothed bucket, dirt.
      c.shape('wheels', 'Wheels / track', [
        [150, groundY - 128], [210, groundY - 176], [560, groundY - 176], [624, groundY - 128],
        [600, groundY - 44], [176, groundY - 44],
      ], pal.detail);
      for (const tx of [236, 330, 424, 518]) {
        c.oval('wheels', 'Wheels / track roller', tx, groundY - 108, 38, 38, pal.shade);
        c.oval('wheels', 'Wheels / track hub', tx, groundY - 108, 16, 16, pal.accent);
      }
      for (let i = 0; i < 9; i++)
        c.line('wheels', 'Wheels / track tread', [[190 + i * 50, groundY - 50], [190 + i * 50, groundY - 168]], pal.shade, 9);
      // House with cab glass and counterweight.
      c.shape('body', 'Body / house', [
        [196, groundY - 176], [196, groundY - 420], [300, groundY - 478], [520, groundY - 478],
        [576, groundY - 420], [576, groundY - 176],
      ], pal.body);
      c.shape('windows', 'Windows / cab glass', [[330, groundY - 446], [500, groundY - 446], [500, groundY - 300], [330, groundY - 300]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[368, groundY - 428], [432, groundY - 318]], '#ffffff', 13);
      c.line('detail', 'Detail / cab pillar', [[416, groundY - 446], [416, groundY - 300]], pal.shade, 15);
      c.shape('detail', 'Detail / counterweight', [[196, groundY - 420], [286, groundY - 420], [286, groundY - 196], [196, groundY - 196]], pal.shade, 0.9, 0.85);
      c.poly('accent', 'Accent / house stripe', [[196, groundY - 262], [576, groundY - 262], [576, groundY - 220], [196, groundY - 220]], pal.accent);
      c.limb('detail', 'Detail / exhaust', [[250, groundY - 478], [250, groundY - 540]], [26, 22], pal.detail);
      c.oval('detail', 'Detail / smoke', 250, groundY - 578, 30, 23, '#cfd8dc', 0.85);
      if (plan.pose === 'raised') {
        // Bucket raised high, full of dirt, clods spilling (round 7).
        c.limb('body', 'Body / boom', [[540, groundY - 430], [716, groundY - 660], [846, groundY - 700]], [86, 70, 54], pal.body);
        c.limb('body', 'Body / stick', [[846, groundY - 700], [902, groundY - 560]], [54, 42], pal.body);
        c.limb('detail', 'Detail / hydraulic', [[566, groundY - 470], [706, groundY - 622]], [24, 20], pal.detail);
        c.oval('detail', 'Detail / boom pin', 716, groundY - 660, 30, 30, pal.detail);
        c.oval('detail', 'Detail / stick pin', 846, groundY - 700, 26, 26, pal.detail);
        c.shape('detail', 'Detail / bucket raised', [
          [862, groundY - 586], [962, groundY - 552], [954, groundY - 436], [872, groundY - 410],
          [838, groundY - 500],
        ], pal.detail);
        c.shape('detail', 'Detail / bucket dirt', [
          [868, groundY - 580], [916, groundY - 622], [958, groundY - 580], [950, groundY - 548], [876, groundY - 548],
        ], '#8a5f3d');
        for (let i = 0; i < 4; i++)
          c.poly('detail', 'Detail / bucket tooth', [
            [876 + i * 22, groundY - 418], [894 + i * 22, groundY - 422], [882 + i * 22, groundY - 384],
          ], pal.shade);
        for (const [dx, dy, r] of [[892, -352, 15], [926, -300, 12], [900, -238, 13]] as [number, number, number][])
          c.oval('detail', 'Detail / falling dirt', dx, groundY + dy, r, r * 0.8, '#8a5f3d', 0.95);
      } else {
      // Boom up, stick down, bucket in the dirt pile.
      c.limb('body', 'Body / boom', [[540, groundY - 430], [740, groundY - 600], [856, groundY - 540]], [86, 70, 54], pal.body);
      c.limb('body', 'Body / stick', [[856, groundY - 540], [902, groundY - 330]], [54, 42], pal.body);
      c.limb('detail', 'Detail / hydraulic', [[566, groundY - 470], [726, groundY - 566]], [24, 20], pal.detail);
      c.oval('detail', 'Detail / boom pin', 740, groundY - 600, 30, 30, pal.detail);
      c.oval('detail', 'Detail / stick pin', 856, groundY - 540, 26, 26, pal.detail);
      c.shape('detail', 'Detail / bucket', [
        [852, groundY - 352], [946, groundY - 316], [938, groundY - 196], [856, groundY - 168],
        [820, groundY - 256],
      ], pal.detail);
      for (let i = 0; i < 4; i++)
        c.poly('detail', 'Detail / bucket tooth', [
          [856 + i * 24, groundY - 176], [876 + i * 24, groundY - 180], [862 + i * 24, groundY - 138],
        ], pal.shade);
      }
      // Dirt pile the bucket is digging.
      c.shape('detail', 'Detail / dirt pile', [
        [700, groundY - 10], [790, groundY - 120], [880, groundY - 150], [956, groundY - 84], [972, groundY - 10],
      ], '#8a5f3d');
      c.oval('detail', 'Detail / dirt clod', 820, groundY - 96, 34, 24, '#6e4a2a');
      c.oval('detail', 'Detail / dirt clod', 896, groundY - 62, 26, 19, '#6e4a2a');
      c.oval('detail', 'Detail / dirt clod', 762, groundY - 48, 24, 17, '#a87a4e');
      break;
    }
    case 'bulldozer': {
      // Round 10: tracks, cab, enormous front blade shoving dirt.
      const pushing = plan.pose === 'digging';
      // Round 11 blade raised: blade + arms lifted clear of the
      // ground, dirt mound left behind below, lift arrows up.
      const lift = plan.pose === 'raised' ? 168 : 0;
      // Dirt mound in front of the blade (bigger when pushing).
      c.shape('detail', 'Detail / dirt mound', [
        [806, groundY - 6], [852, groundY - (pushing ? 210 : 150)], [928, groundY - (pushing ? 236 : 168)],
        [972, groundY - 90], [972, groundY - 6],
      ], '#8a5f3d');
      for (const [dx, dy, r] of [[872, -150, 26], [922, -104, 20], [846, -76, 17]] as [number, number, number][])
        c.oval('detail', 'Detail / dirt clod', dx, groundY + dy - (pushing ? 40 : 0), r, r * 0.74, '#6e4a2a');
      // Tracks with road wheels.
      c.shape('detail', 'Detail / track', [
        [150, groundY - 196], [560, groundY - 196], [612, groundY - 130], [612, groundY - 52],
        [560, groundY - 8], [150, groundY - 8], [104, groundY - 60], [104, groundY - 140],
      ], pal.detail);
      for (let i = 0; i < 7; i++)
        c.line('detail', 'Detail / track pad', [[150 + i * 66, groundY - 188], [150 + i * 66, groundY - 18]], pal.shade, 13);
      for (const wx of [196, 320, 444, 548]) {
        c.oval('wheels', 'Wheels / road wheel', wx, groundY - 100, 44, 44, pal.accent);
        c.oval('wheels', 'Wheels / road wheel hub', wx, groundY - 100, 18, 18, pal.detail);
      }
      // Body + cab + exhaust.
      c.shape('body', 'Body', [
        [170, groundY - 196], [170, groundY - 330], [330, groundY - 330], [330, groundY - 196],
      ], pal.body);
      c.shape('body', 'Body / cab', [
        [348, groundY - 196], [348, groundY - 520], [540, groundY - 520], [588, groundY - 420], [588, groundY - 196],
      ], pal.body);
      c.poly('windows', 'Windows / cab glass', [[376, groundY - 488], [528, groundY - 488], [562, groundY - 404], [376, groundY - 404]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[404, groundY - 468], [464, groundY - 420]], '#ffffff', 12);
      c.shape('detail', 'Detail / cab roof', [[332, groundY - 552], [560, groundY - 552], [560, groundY - 514], [332, groundY - 514]], pal.detail);
      c.oval('accent', 'Accent / beacon', 446, groundY - 574, 24, 22, '#e8763a');
      c.limb('detail', 'Detail / exhaust stack', [[258, groundY - 330], [258, groundY - 486]], [30, 26], pal.detail);
      c.oval('detail', 'Detail / exhaust smoke', 258, groundY - 532, 30, 24, '#d8e2e6', 0.85);
      c.oval('detail', 'Detail / exhaust smoke', 292, groundY - 578, 38, 28, '#e8eef0', 0.7);
      c.line('detail', 'Detail / grille', [[196, groundY - 300], [304, groundY - 300]], pal.shade, 12);
      c.line('detail', 'Detail / grille', [[196, groundY - 262], [304, groundY - 262]], pal.shade, 12);
      c.oval('detail', 'Detail / headlight', 196, groundY - 356, 20, 20, '#f6e7c8');
      // Push arms + the blade itself.
      c.limb('detail', 'Detail / push arm', [[540, groundY - 240], [742, groundY - 196 - lift]], [40, 34], pal.detail);
      c.limb('detail', 'Detail / lift ram', [[588, groundY - 380], [726, groundY - 300 - lift]], [28, 24], pal.shade);
      c.shape('accent', 'Accent / blade', [
        [706, groundY - 448 - lift], [812, groundY - 404 - lift], [842, groundY - 190 - lift], [812, groundY - 24 - lift],
        [706, groundY - 24 - lift], [682, groundY - 220 - lift],
      ], pal.body);
      c.shape('accent', 'Accent / blade face', [
        [748, groundY - 420 - lift], [812, groundY - 404 - lift], [842, groundY - 190 - lift], [812, groundY - 24 - lift], [748, groundY - 24 - lift], [724, groundY - 220 - lift],
      ], pal.shade, 0.9, 0.85);
      c.shape('detail', 'Detail / cutting edge', [[716, groundY - 52 - lift], [812, groundY - 52 - lift], [806, groundY - 10 - lift], [724, groundY - 10 - lift]], pal.detail);
      if (lift) for (const ax of [724, 800]) {
        c.line('detail', 'Detail / lift arrow', [[ax, groundY - 60], [ax, groundY - 150]], '#7fc4d8', 12);
        c.poly('detail', 'Detail / lift arrow head', [[ax - 22, groundY - 138], [ax + 22, groundY - 138], [ax, groundY - 182]], '#7fc4d8');
      }
      if (pushing)
        for (const [x0, y0, x1] of [[120, -120, 250], [90, -210, 220]] as [number, number, number][])
          c.line('detail', 'Detail / push streak', [[x0, groundY + y0], [x1, groundY + y0]], pal.shade, 10);
      break;
    }
    case 'roadroller': {
      // Round 11: enormous front drum flattening fresh asphalt.
      c.poly('detail', 'Detail / fresh asphalt', [[560, groundY - 4], [972, groundY - 4], [972, groundY + 30], [560, groundY + 30]], '#46566a');
      c.line('detail', 'Detail / asphalt edge', [[560, groundY - 4], [972, groundY - 4]], '#f6e7c8', 8);
      // Rear body + cab.
      c.shape('body', 'Body', [[120, groundY - 150], [120, groundY - 360], [430, groundY - 360], [470, groundY - 150]], pal.body);
      c.shape('body', 'Body / cab', [[196, groundY - 360], [196, groundY - 580], [420, groundY - 580], [452, groundY - 470], [452, groundY - 360]], pal.body);
      c.poly('windows', 'Windows / cab glass', [[224, groundY - 548], [400, groundY - 548], [428, groundY - 452], [224, groundY - 452]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[258, groundY - 528], [318, groundY - 466]], '#ffffff', 12);
      c.shape('detail', 'Detail / cab roof', [[182, groundY - 612], [436, groundY - 612], [436, groundY - 572], [182, groundY - 572]], pal.detail);
      c.oval('accent', 'Accent / beacon', 309, groundY - 634, 24, 22, '#e8763a');
      c.limb('detail', 'Detail / exhaust stack', [[150, groundY - 360], [150, groundY - 500]], [28, 24], pal.detail);
      c.oval('detail', 'Detail / exhaust smoke', 150, groundY - 542, 28, 22, '#d8e2e6', 0.85);
      c.poly('accent', 'Accent / stripe', [[120, groundY - 248], [452, groundY - 248], [460, groundY - 196], [120, groundY - 196]], pal.accent);
      c.oval('detail', 'Detail / headlight', 448, groundY - 320, 20, 20, '#f6e7c8');
      // Rear wheels.
      for (const wx of [216, 372]) { c.oval('body', 'Body / wheel arch', wx, groundY - 92, 96, 88, pal.detail, 0.9); wheel(wx, 78); }
      // Frame arms to the drum + scraper bar.
      c.limb('detail', 'Detail / drum arm', [[452, groundY - 330], [640, groundY - 300]], [42, 38], pal.detail);
      c.limb('detail', 'Detail / drum arm', [[452, groundY - 180], [640, groundY - 190]], [38, 34], pal.shade);
      // The drum itself: one huge smooth steel cylinder.
      c.oval('accent', 'Accent / drum', 756, groundY - 196, 196, 196, '#a4b5bd');
      c.oval('accent', 'Accent / drum face', 756, groundY - 196, 158, 158, '#c3d2d9');
      c.oval('detail', 'Detail / drum hub', 756, groundY - 196, 52, 52, pal.detail);
      c.oval('detail', 'Detail / drum axle', 756, groundY - 196, 22, 22, pal.accent);
      c.line('accent', 'Accent / drum shine', [[646, groundY - 320], [724, groundY - 372]], '#ffffff', 18);
      c.limb('detail', 'Detail / scraper bar', [[600, groundY - 392], [918, groundY - 392]], [24, 24], pal.detail);
      if (plan.pose === 'flattening') {
        // Round 12 flattening: the fresh asphalt streak trails
        // behind the drum with a pale centre line, steam wisps rise
        // off the hot surface, pressure chevrons over the drum.
        c.poly('detail', 'Detail / asphalt streak', [[96, groundY + 6], [756, groundY + 6], [756, groundY + 44], [96, groundY + 44]], '#39485c');
        for (let i = 0; i < 5; i++)
          c.poly('detail', 'Detail / asphalt dash', [[150 + i * 118, groundY + 20], [224 + i * 118, groundY + 20], [224 + i * 118, groundY + 32], [150 + i * 118, groundY + 32]], '#f6e7c8');
        for (const sx of [620, 760, 892])
          c.line('pattern', 'Pattern / asphalt steam', [[sx, groundY - 18], [sx - 26, groundY - 96], [sx + 8, groundY - 168]], '#d8e2e6', 13);
        for (const ax of [676, 756, 836]) {
          c.line('detail', 'Detail / pressure arrow', [[ax, groundY - 486], [ax, groundY - 414]], pal.shade, 12);
          c.poly('detail', 'Detail / pressure arrow head', [[ax - 19, groundY - 420], [ax + 19, groundY - 420], [ax, groundY - 382]], pal.shade);
        }
      }
      break;
    }
    case 'airship': {
      // Round 11: elongated envelope, tail fins, gondola below.
      const cy = groundY - 520;
      // Tail fins behind the envelope.
      c.shape('accent', 'Accent / tail fin', [[196, cy - 30], [96, cy - 216], [196, cy - 196], [268, cy - 80]], pal.accent);
      c.shape('accent', 'Accent / tail fin', [[196, cy + 30], [104, cy + 196], [212, cy + 176], [268, cy + 80]], pal.shade);
      // Envelope.
      c.shape('body', 'Body / envelope', [
        [150, cy], [240, cy - 150], [430, cy - 218], [680, cy - 208], [850, cy - 128],
        [932, cy - 30], [932, cy + 44], [800, cy + 156], [520, cy + 204],
        [272, cy + 160], [168, cy + 60],
      ], pal.body);
      c.shape('accent', 'Accent / envelope stripe', [
        [196, cy + 66], [520, cy + 118], [852, cy + 84], [800, cy + 156], [520, cy + 204], [272, cy + 160],
      ], pal.accent, 0.9, 0.95);
      for (const gx of [330, 500, 670])
        c.line('detail', 'Detail / panel seam', [[gx, cy - 196 + Math.abs(gx - 500) * 0.16], [gx - 16, cy], [gx, cy + 188 - Math.abs(gx - 500) * 0.16]], pal.shade, 9);
      c.oval('accent', 'Accent / nose cap', 916, cy + 4, 34, 58, pal.accent);
      c.line('accent', 'Accent / envelope shine', [[360, cy - 168], [640, cy - 186]], '#ffffff', 16);
      // Gondola on struts (round 12: four splayed struts with
      // cross-bracing and bolt joints — round 11's three thin
      // posts vanished against the envelope stripe).
      for (const [tx, bx2] of [[420, 452], [512, 532], [608, 588], [700, 668]] as [number, number][]) {
        c.limb('detail', 'Detail / gondola strut', [[tx, cy + 168], [bx2, cy + 272]], [26, 22], pal.detail);
        c.oval('detail', 'Detail / strut bolt', bx2, cy + 268, 17, 17, pal.accent);
        c.oval('detail', 'Detail / strut bolt', tx, cy + 176, 15, 15, pal.accent);
      }
      c.line('detail', 'Detail / strut brace', [[452, cy + 268], [588, cy + 196]], pal.shade, 11);
      c.line('detail', 'Detail / strut brace', [[668, cy + 268], [532, cy + 196]], pal.shade, 11);
      c.shape('body', 'Body / gondola', [
        [404, cy + 268], [716, cy + 268], [748, cy + 330], [700, cy + 396], [436, cy + 396], [380, cy + 330],
      ], pal.detail);
      for (let i = 0; i < 4; i++)
        c.shape('windows', 'Windows / gondola window', [[436 + i * 72, cy + 292], [492 + i * 72, cy + 292], [492 + i * 72, cy + 340], [436 + i * 72, cy + 340]], '#bfe0ea');
      // Propellers at the gondola sides.
      for (const px of [372, 756]) {
        c.limb('detail', 'Detail / propeller', [[px, cy + 262], [px, cy + 402]], [20, 20], pal.shade);
        c.oval('detail', 'Detail / propeller hub', px, cy + 332, 18, 18, pal.detail);
      }
      // Cloud wisps below.
      for (const [dx, dy, w] of [[-320, 330, 104], [300, 380, 88], [-60, 430, 120]] as [number, number, number][])
        c.oval('pattern', 'Pattern / cloud wisp', 500 + dx, cy + dy, w, w * 0.32, '#dceef5', 0.9);
      if (plan.pose === 'drifting') {
        // Round 12 drifting: a cloud bank passing IN FRONT of the
        // envelope nose and behind the tail, wind streaks trailing
        // — the airship moves through sky, not parked in it.
        for (const [dx, dy, w] of [[-392, -60, 120], [-318, -108, 92]] as [number, number, number][])
          c.oval('pattern', 'Pattern / passing cloud', 500 + dx, cy + dy, w, w * 0.34, '#eef4f6', 0.95);
        for (const [dx, dy, w] of [[330, 40, 150], [420, 96, 110], [262, 108, 96]] as [number, number, number][])
          c.oval('pattern', 'Pattern / passing cloud front', 500 + dx, cy + dy, w, w * 0.36, '#ffffff', 0.96);
        for (const [wy, wl] of [[-150, 190], [-60, 250], [60, 210], [150, 160]] as [number, number][])
          c.line('pattern', 'Pattern / wind streak', [[120, cy + wy], [120 + wl, cy + wy]], '#bfe0ea', 12);
      }
      break;
    }
    case 'snowplow': {
      // Round 12: angled blade shoving a curling snow wave aside,
      // cleared dark road behind, salt spreader on the dump bed.
      // Snow ground + cleared strip.
      c.poly('detail', 'Detail / snow ground', [[28, groundY - 6], [972, groundY - 6], [972, groundY + 40], [28, groundY + 40]], '#eef4f8');
      c.poly('detail', 'Detail / cleared road', [[28, groundY + 8], [640, groundY + 8], [640, groundY + 40], [28, groundY + 40]], '#46566a');
      // Dump bed with salt load + spreader disc.
      c.shape('body', 'Body / dump bed', [[104, groundY - 470], [452, groundY - 470], [452, groundY - 150], [104, groundY - 150]], pal.body);
      c.shape('detail', 'Detail / salt load', [[128, groundY - 470], [220, groundY - 540], [340, groundY - 546], [428, groundY - 470]], '#d8cdb2');
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / bed rib', [[168 + i * 76, groundY - 458], [168 + i * 76, groundY - 162]], pal.shade, 13);
      c.poly('accent', 'Accent / bed stripe', [[104, groundY - 262], [452, groundY - 262], [452, groundY - 212], [104, groundY - 212]], pal.accent);
      c.oval('detail', 'Detail / spreader disc', 128, groundY - 108, 52, 20, pal.detail);
      for (const [dx, dy] of [[70, -66], [112, -48], [156, -62]] as [number, number][])
        c.oval('detail', 'Detail / salt spray', dx, groundY + dy, 11, 8, '#d8cdb2', 0.95);
      // Cab.
      c.shape('body', 'Body / cab', [
        [464, groundY - 150], [464, groundY - 520], [596, groundY - 520], [688, groundY - 392],
        [716, groundY - 280], [716, groundY - 150],
      ], pal.body);
      c.poly('windows', 'Windows / cab glass', [[488, groundY - 486], [584, groundY - 486], [660, groundY - 384], [488, groundY - 384]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[520, groundY - 466], [580, groundY - 400]], '#ffffff', 11);
      c.line('detail', 'Detail / cab door', [[566, groundY - 368], [566, groundY - 162]], pal.shade, 9);
      c.oval('accent', 'Accent / beacon', 530, groundY - 552, 25, 23, '#e8763a');
      c.oval('detail', 'Detail / headlight', 694, groundY - 252, 21, 21, '#f6e7c8');
      c.limb('detail', 'Detail / exhaust stack', [[452, groundY - 470], [452, groundY - 596]], [26, 22], pal.detail);
      // Chained wheels.
      for (const wx of [240, 600]) {
        c.oval('body', 'Body / wheel arch', wx, groundY - 100, 104, 96, pal.detail, 0.9);
        wheel(wx, 82);
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          c.line('detail', 'Detail / tire chain', [
            [wx + Math.cos(a) * 62, groundY - 82 + Math.sin(a) * 62],
            [wx + Math.cos(a + 0.5) * 62, groundY - 82 + Math.sin(a + 0.5) * 62],
          ], '#a4b5bd', 9);
        }
      }
      // Push frame + the enormous angled blade.
      c.limb('detail', 'Detail / push frame', [[700, groundY - 300], [806, groundY - 330]], [36, 32], pal.detail);
      c.limb('detail', 'Detail / push frame', [[700, groundY - 170], [820, groundY - 190]], [32, 28], pal.shade);
      c.shape('accent', 'Accent / plow blade', [
        [788, groundY - 452], [902, groundY - 404], [944, groundY - 160], [884, groundY - 44],
        [778, groundY - 76], [762, groundY - 316],
      ], pal.accent);
      c.line('accent', 'Accent / blade edge', [[872, groundY - 52], [928, groundY - 150]], '#dceef5', 14);
      c.line('detail', 'Detail / blade rib', [[824, groundY - 380], [852, groundY - 110]], pal.shade, 12);
      c.line('detail', 'Detail / blade rib', [[862, groundY - 368], [892, groundY - 140]], pal.shade, 12);
      // Curling snow wave thrown off the blade + spray.
      c.shape('pattern', 'Pattern / snow wave', [
        [884, groundY - 320], [962, groundY - 424], [990, groundY - 312], [950, groundY - 196],
        [976, groundY - 56], [888, groundY - 36], [912, groundY - 186],
      ], '#dceef5', 0.9, 0.98);
      c.shape('pattern', 'Pattern / snow wave crest', [
        [884, groundY - 320], [962, groundY - 424], [990, groundY - 312], [936, groundY - 300], [900, groundY - 250],
      ], '#ffffff', 0.9, 0.98);
      for (const [dx, dy, r] of [[918, -452, 22], [962, -398, 17], [884, -486, 15], [946, -512, 12]] as [number, number, number][])
        c.oval('pattern', 'Pattern / snow spray', dx, groundY + dy, r, r * 0.8, '#ffffff', 0.95);
      if (plan.pose === 'spraying') {
        // Round 13 spraying: a tall rooster-tail fan thrown off
        // the blade, spray arcs and a churned wake behind.
        // Round 14: contrast — a blue-shadow fan behind the
        // white fan so the spray reads on a pale sky, darker
        // blue arcs and rimmed spray balls.
        c.shape('pattern', 'Pattern / spray fan shade', [
          [876, groundY - 340], [946, groundY - 668], [994, groundY - 430], [962, groundY - 160], [888, groundY - 104],
        ], '#7fb8d8', 0.9, 0.95);
        c.shape('pattern', 'Pattern / spray fan', [
          [892, groundY - 360], [966, groundY - 640], [992, groundY - 420], [958, groundY - 180], [900, groundY - 120],
        ], '#ffffff', 0.9, 0.96);
        c.line('pattern', 'Pattern / spray fan edge', [[892, groundY - 360], [958, groundY - 620], [984, groundY - 430]], '#5a9ec4', 12);
        for (const [dx, dy, r] of [[936, -680, 24], [892, -600, 19], [968, -560, 17], [858, -520, 15], [920, -740, 16]] as [number, number, number][])
          c.oval('pattern', 'Pattern / snow spray', dx, groundY + dy, r, r * 0.82, '#ffffff', 0.97);
        for (const [x0, y0, x1, y1] of [[880, -420, 950, -640], [856, -360, 906, -560], [900, -300, 962, -470]] as [number, number, number, number][])
          c.line('pattern', 'Pattern / spray arc', [[x0, groundY + y0], [(x0 + x1) / 2 + 26, groundY + (y0 + y1) / 2], [x1, groundY + y1]], '#5a9ec4', 12);
        for (const [dx, r] of [[120, 60], [300, 74], [480, 62]] as [number, number][])
          c.oval('pattern', 'Pattern / churned wake', dx, groundY - 16, r, 17, '#ffffff', 0.9);
      }
      // Falling snow.
      for (const [dx, dy] of [[150, -680], [330, -720], [560, -700], [780, -660], [920, -620], [440, -640]] as [number, number][])
        c.oval('pattern', 'Pattern / snowfall', dx, groundY + dy, 10, 10, '#ffffff', 0.9);
      break;
    }
    case 'cablecar': {
      // Round 12: cabin hanging from a bogie on two taut cables,
      // lattice tower, snowy slope far below.
      const slopeY = GROUND + 6;
      c.shape('pattern', 'Pattern / snowy slope', [
        [28, slopeY], [300, slopeY - 150], [620, slopeY - 96], [972, slopeY - 210], [972, slopeY + 40], [28, slopeY + 40],
      ], '#e8f0f4');
      for (const [px, ph] of [[150, 120], [238, 92], [800, 108], [884, 140]] as [number, number][]) {
        c.poly('pattern', 'Pattern / pine', [[px, slopeY - 70 - ph], [px - 42, slopeY - 56], [px + 42, slopeY - 56]], '#3a6e68');
        c.poly('pattern', 'Pattern / pine snow', [[px, slopeY - 70 - ph], [px - 20, slopeY - 56 - ph * 0.55], [px + 20, slopeY - 56 - ph * 0.55]], '#ffffff', 0.9);
      }
      // Lattice support tower at the right.
      const tx = 856;
      c.limb('detail', 'Detail / tower leg', [[tx - 86, slopeY - 120], [tx - 26, 300]], [26, 20], pal.detail);
      c.limb('detail', 'Detail / tower leg', [[tx + 86, slopeY - 168], [tx + 26, 300]], [26, 20], pal.detail);
      for (let i = 0; i < 4; i++) {
        const y0 = 640 - i * 96, spread = 74 - i * 13;
        c.line('detail', 'Detail / tower brace', [[tx - spread, y0], [tx + spread, y0 - 84]], pal.shade, 10);
        c.line('detail', 'Detail / tower brace', [[tx + spread, y0], [tx - spread, y0 - 84]], pal.shade, 10);
      }
      c.shape('detail', 'Detail / tower head', [[tx - 96, 316], [tx + 96, 316], [tx + 96, 262], [tx - 96, 262]], pal.detail);
      c.oval('detail', 'Detail / tower sheave', tx - 52, 289, 26, 26, pal.accent);
      c.oval('detail', 'Detail / tower sheave', tx + 52, 289, 26, 26, pal.accent);
      // Two taut cables running diagonally across the frame.
      c.line('detail', 'Detail / cable', [[28, 470], [tx - 52, 289]], pal.detail, 10);
      c.line('detail', 'Detail / cable', [[28, 522], [tx + 52, 289]], pal.shade, 8);
      // Hanger arm + wheeled bogie gripping the cables.
      // Round 13 swinging: cabin + hanger sway out from the
      // bogie, swing arc under the cabin.
      const swinging = plan.pose === 'swinging';
      const sway = swinging ? 86 : 0;
      const cabX = 430 + sway, cabTop = 470 + (swinging ? 26 : 0);
      c.limb('detail', 'Detail / hanger arm', [[cabX, cabTop - 6], [430 - 34 + sway * 0.4, 372], [422, 330]], [34, 30, 26], pal.detail);
      c.shape('detail', 'Detail / bogie', [[430 - 118, 356], [430 + 102, 300], [430 + 116, 344], [430 - 104, 400]], pal.detail);
      for (const [wx, wy] of [[-78, 360], [-8, 342], [64, 324]] as [number, number][]) {
        c.oval('detail', 'Detail / bogie wheel', 430 + wx, wy, 27, 27, pal.accent);
        c.oval('detail', 'Detail / bogie hub', 430 + wx, wy, 11, 11, pal.detail);
      }
      if (swinging) {
        c.line('pattern', 'Pattern / swing arc', [[cabX - 260, cabTop + 392], [cabX - 40, cabTop + 448], [cabX + 190, cabTop + 380]], '#bfe0ea', 12);
        c.shape('body', 'Body / cabin ghost', [
          [cabX - 372, cabTop + 34], [cabX - 344, cabTop - 26], [cabX - 8, cabTop - 26], [cabX + 20, cabTop + 34],
          [cabX + 6, cabTop + 266], [cabX - 356, cabTop + 266],
        ], pal.shade, 0.9, 0.16);
      }
      // Cabin: rounded body, wraparound window band, skirt, vent.
      c.shape('body', 'Body / cabin', [
        [cabX - 196, cabTop + 60], [cabX - 168, cabTop], [cabX + 168, cabTop], [cabX + 196, cabTop + 60],
        [cabX + 182, cabTop + 292], [cabX + 120, cabTop + 340], [cabX - 120, cabTop + 340], [cabX - 182, cabTop + 292],
      ], pal.body);
      c.shape('windows', 'Windows / window band', [
        [cabX - 184, cabTop + 66], [cabX + 184, cabTop + 66], [cabX + 176, cabTop + 196], [cabX - 176, cabTop + 196],
      ], '#bfe0ea');
      for (const dx of [-92, 0, 92])
        c.line('detail', 'Detail / window mullion', [[cabX + dx, cabTop + 66], [cabX + dx, cabTop + 196]], pal.detail, 11);
      c.line('windows', 'Windows / glass shine', [[cabX - 140, cabTop + 84], [cabX - 64, cabTop + 178]], '#ffffff', 13);
      c.poly('accent', 'Accent / cabin stripe', [[cabX - 180, cabTop + 224], [cabX + 180, cabTop + 224], [cabX + 172, cabTop + 272], [cabX - 172, cabTop + 272]], pal.accent);
      c.shape('detail', 'Detail / roof vent', [[cabX - 64, cabTop - 34], [cabX + 64, cabTop - 34], [cabX + 48, cabTop + 2], [cabX - 48, cabTop + 2]], pal.detail);
      c.oval('accent', 'Accent / cabin light', cabX, cabTop + 306, 20, 20, '#f6e7c8');
      break;
    }
    case 'dumptruck': {
      // Round 13: open dump bed heaped with gravel; raised pose
      // tips the bed on its hydraulic ram and pours the load out.
      const tipping = plan.pose === 'raised';
      // Round 14: bed raised EMPTY — no load, no pour, clean
      // ribbed interior visible, tailgate hanging open.
      const emptyBed = tipping && /\bempty\b/i.test(plan.prompt);
      // Gravel pile behind (tipping) drawn first.
      if (tipping && !emptyBed) {
        c.shape('detail', 'Detail / gravel pile', [
          [8, groundY], [90, groundY - 150], [210, groundY - 96], [268, groundY],
        ], '#9a8a72');
        for (const [dx, dy, rr] of [[80, -70, 20], [140, -46, 16], [196, -60, 14]] as [number, number, number][])
          c.oval('detail', 'Detail / gravel rock', dx, groundY + dy, rr, rr * 0.78, '#7d6e58');
        // Pouring stream from the raised bed mouth to the pile.
        c.shape('detail', 'Detail / pouring gravel', [
          [196, groundY - 560], [262, groundY - 540], [196, groundY - 150], [120, groundY - 150],
        ], '#b3a284', 0.9, 0.95);
        for (const [dx, dy, rr] of [[196, -470, 15], [168, -380, 13], [206, -300, 12], [150, -230, 11]] as [number, number, number][])
          c.oval('detail', 'Detail / falling gravel', dx, groundY + dy, rr, rr * 0.82, '#8a7a5e');
      }
      // Chassis + hydraulic ram.
      c.poly('detail', 'Detail / chassis', [[120, groundY - 168], [880, groundY - 168], [880, groundY - 128], [120, groundY - 128]], pal.detail);
      if (tipping)
        c.limb('detail', 'Detail / hydraulic ram', [[430, groundY - 150], [392, groundY - 420]], [40, 30], '#a4b5bd');
      // Dump bed: flat loaded, or tipped up at the rear hinge.
      if (!tipping) {
        c.shape('body', 'Body / dump bed', [[104, groundY - 520], [560, groundY - 520], [560, groundY - 168], [104, groundY - 168]], pal.body);
        c.shape('detail', 'Detail / gravel load', [[128, groundY - 520], [240, groundY - 606], [420, groundY - 612], [536, groundY - 520]], '#9a8a72');
        for (const [dx, dy, rr] of [[240, -560, 22], [340, -578, 18], [440, -556, 16]] as [number, number, number][])
          c.oval('detail', 'Detail / gravel rock', dx, groundY + dy, rr, rr * 0.78, '#7d6e58');
        for (let i = 0; i < 4; i++)
          c.line('detail', 'Detail / bed rib', [[172 + i * 104, groundY - 508], [172 + i * 104, groundY - 180]], pal.shade, 14);
        c.poly('accent', 'Accent / bed stripe', [[104, groundY - 300], [560, groundY - 300], [560, groundY - 248], [104, groundY - 248]], pal.accent);
        c.poly('detail', 'Detail / tailgate', [[104, groundY - 520], [140, groundY - 520], [140, groundY - 168], [104, groundY - 168]], pal.shade);
      } else {
        // Bed rotated up: rear mouth high at the left, hinge low.
        c.shape('body', 'Body / dump bed', [
          [168, groundY - 660], [588, groundY - 392], [540, groundY - 196], [150, groundY - 440],
        ], pal.body);
        if (emptyBed) {
          // Clean empty interior: pale floor panel + ribs inside.
          c.shape('detail', 'Detail / empty bed floor', [
            [196, groundY - 640], [420, groundY - 520], [560, groundY - 408], [300, groundY - 520], [210, groundY - 580],
          ], '#eef4f8', 0.9, 0.98);
          for (let i = 0; i < 4; i++) {
            const t = i / 3;
            c.line('detail', 'Detail / empty bed rib', [
              [230 + t * 300, groundY - 600 + t * 180], [280 + t * 260, groundY - 520 + t * 120],
            ], '#a4b5bd', 11);
          }
          c.line('pattern', 'Pattern / empty sparkle', [[300, groundY - 620], [316, groundY - 584]], '#f7c948', 10);
          c.line('pattern', 'Pattern / empty sparkle', [[420, groundY - 540], [436, groundY - 504]], '#f7c948', 10);
        } else
        c.shape('detail', 'Detail / gravel load', [
          [196, groundY - 640], [420, groundY - 520], [560, groundY - 408], [300, groundY - 520], [210, groundY - 580],
        ], '#9a8a72', 0.9, 0.95);
        for (let i = 0; i < 4; i++) {
          const t = i / 3;
          c.line('detail', 'Detail / bed rib', [
            [210 + t * 330, groundY - 616 + t * 210], [196 + t * 316, groundY - 428 + t * 196],
          ], pal.shade, 14);
        }
        c.poly('detail', 'Detail / tailgate open', [[150, groundY - 440], [196, groundY - 560], [238, groundY - 540], [196, groundY - 424]], pal.shade);
        c.oval('detail', 'Detail / hinge', 522, groundY - 212, 26, 26, pal.detail);
      }
      // Cab.
      c.shape('body', 'Body / cab', [
        [584, groundY - 168], [584, groundY - 500], [716, groundY - 500], [824, groundY - 376],
        [856, groundY - 262], [856, groundY - 168],
      ], pal.accent);
      c.poly('windows', 'Windows / cab glass', [[608, groundY - 466], [706, groundY - 466], [794, groundY - 368], [608, groundY - 368]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[640, groundY - 446], [700, groundY - 384]], '#ffffff', 11);
      c.line('detail', 'Detail / cab door', [[700, groundY - 356], [700, groundY - 180]], pal.shade, 9);
      c.oval('detail', 'Detail / headlight', 836, groundY - 240, 22, 22, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[812, groundY - 196], [884, groundY - 196], [884, groundY - 152], [812, groundY - 152]], pal.detail);
      c.oval('accent', 'Accent / beacon', 640, groundY - 528, 24, 22, '#e8763a');
      c.limb('detail', 'Detail / exhaust stack', [[566, groundY - 500], [566, groundY - 620]], [26, 22], pal.detail);
      for (const wx of [252, 452, 716]) {
        c.oval('body', 'Body / wheel arch', wx, groundY - 104, 102, 94, pal.detail, 0.9);
        wheel(wx, 82);
      }
      break;
    }

    case 'towtruck': {
      // Round 14: cab, flat bed, A-frame boom + hook lifting the
      // front of a small broken-down car tilted behind.
      const lifting = plan.pose === 'raised';
      // Round 15 hook lowering: car nearly level, nose coming
      // down to the road, down arrows + landing dust.
      const lowering = plan.pose === 'lowering';
      const carTilt = lifting ? 118 : lowering ? 10 : 54;
      // Broken-down car behind (drawn first), nose lifted by hook.
      c.shape('detail', 'Detail / towed car', [
        [16, groundY - 92], [34, groundY - 224 - carTilt * 0.3], [142, groundY - 276 - carTilt * 0.55],
        [272, groundY - 268 - carTilt], [364, groundY - 176 - carTilt], [372, groundY - 104 - carTilt * 0.72],
        [300, groundY - 88 - carTilt * 0.6], [110, groundY - 88],
      ], '#7d9bb5');
      c.shape('windows', 'Windows / towed car glass', [
        [142, groundY - 258 - carTilt * 0.55], [256, groundY - 252 - carTilt], [324, groundY - 188 - carTilt], [142, groundY - 196 - carTilt * 0.5],
      ], '#bfe0ea');
      c.oval('detail', 'Detail / towed car headlight', 352, groundY - 128 - carTilt * 0.8, 17, 17, '#f6e7c8');
      c.line('detail', 'Detail / towed car door', [[210, groundY - 210 - carTilt * 0.7], [216, groundY - 96 - carTilt * 0.35]], pal.shade, 9);
      wheel(112, 54);
      c.oval('wheels', 'Wheels / lifted tire', 316, groundY - 84 - carTilt * 0.72, 52, 52, pal.ink);
      c.oval('wheels', 'Wheels / lifted hub', 316, groundY - 84 - carTilt * 0.72, 27, 27, '#e8e2d4');
      // Steam puffs from the broken bonnet.
      for (const [dx, dy, r] of [[330, -300, 22], [366, -356, 28], [404, -404, 34]] as [number, number, number][])
        c.oval('pattern', 'Pattern / steam', dx, groundY + dy - carTilt * 0.5, r, r * 0.74, '#e8eef0', 0.85);
      // Chassis + flat bed.
      c.poly('detail', 'Detail / chassis', [[380, groundY - 168], [892, groundY - 168], [892, groundY - 126], [380, groundY - 126]], pal.detail);
      c.shape('body', 'Body / flat bed', [[392, groundY - 252], [640, groundY - 252], [640, groundY - 168], [392, groundY - 168]], pal.shade);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / bed rail', [[424 + i * 62, groundY - 252], [424 + i * 62, groundY - 196]], pal.detail, 11);
      c.poly('accent', 'Accent / bed stripe', [[392, groundY - 206], [640, groundY - 206], [640, groundY - 168], [392, groundY - 168]], pal.accent);
      // A-frame boom over the bed rear + winch drum.
      const boomTop: Pt = [452, groundY - (lifting ? 560 : 500)];
      c.limb('body', 'Body / tow boom', [[596, groundY - 252], boomTop], [46, 34], pal.body);
      c.limb('body', 'Body / tow boom brace', [[440, groundY - 252], boomTop], [34, 28], pal.shade);
      c.oval('detail', 'Detail / winch drum', 540, groundY - 300, 44, 44, pal.detail);
      c.oval('accent', 'Accent / winch hub', 540, groundY - 300, 19, 19, pal.accent);
      // Cable from boom tip down to the hook under the car nose.
      const hookX = 348, hookY = groundY - 150 - carTilt;
      c.line('detail', 'Detail / tow cable', [boomTop, [hookX, hookY]], pal.detail, 10);
      c.shape('detail', 'Detail / hook block', [[hookX - 24, hookY - 8], [hookX + 24, hookY - 8], [hookX + 24, hookY + 40], [hookX - 24, hookY + 40]], pal.detail);
      c.line('detail', 'Detail / hook', [[hookX, hookY + 40], [hookX, hookY + 78], [hookX - 30, hookY + 90]], pal.detail, 13);
      c.line('detail', 'Detail / tow chain', [[hookX - 8, hookY + 60], [316, groundY - 110 - carTilt * 0.72]], pal.shade, 9);
      if (lowering) {
        for (const ax of [286, 392]) {
          c.line('pattern', 'Pattern / lowering arrow', [[ax, groundY - 330], [ax, groundY - 252]], '#8c61b7', 12);
          c.poly('pattern', 'Pattern / lowering arrow head', [[ax - 18, groundY - 258], [ax + 18, groundY - 258], [ax, groundY - 218]], '#8c61b7');
        }
        for (const [dx, r] of [[250, 34], [330, 42], [412, 32]] as [number, number][])
          c.oval('pattern', 'Pattern / landing dust', dx, groundY - 26, r, r * 0.4, '#d8cdb2', 0.85);
      }
      // Cab.
      c.shape('body', 'Body / cab', [
        [652, groundY - 168], [652, groundY - 500], [784, groundY - 500], [876, groundY - 376],
        [900, groundY - 262], [900, groundY - 168],
      ], pal.body);
      c.poly('windows', 'Windows / cab glass', [[676, groundY - 466], [774, groundY - 466], [850, groundY - 368], [676, groundY - 368]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[706, groundY - 446], [762, groundY - 384]], '#ffffff', 11);
      c.line('detail', 'Detail / cab door', [[758, groundY - 356], [758, groundY - 180]], pal.shade, 9);
      c.poly('accent', 'Accent / cab stripe', [[652, groundY - 262], [900, groundY - 262], [900, groundY - 216], [652, groundY - 216]], pal.accent);
      c.oval('detail', 'Detail / headlight', 880, groundY - 300, 21, 21, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[856, groundY - 196], [920, groundY - 196], [920, groundY - 152], [856, groundY - 152]], pal.detail);
      c.oval('accent', 'Accent / beacon', 712, groundY - 528, 25, 23, '#e8a83c');
      c.oval('accent', 'Accent / beacon glow', 712, groundY - 528, 52, 30, '#e8a83c', 0.3);
      c.limb('detail', 'Detail / exhaust stack', [[640, groundY - 500], [640, groundY - 612]], [25, 21], pal.detail);
      // Toolbox + spare wheel on the bed.
      c.shape('detail', 'Detail / toolbox', [[560, groundY - 340], [636, groundY - 340], [636, groundY - 252], [560, groundY - 252]], pal.detail);
      c.oval('wheels', 'Wheels / spare tire', 604, groundY - 396, 42, 42, pal.ink);
      c.oval('wheels', 'Wheels / spare hub', 604, groundY - 396, 22, 22, '#e8e2d4');
      for (const wx of [500, 788]) {
        c.oval('body', 'Body / wheel arch', wx, groundY - 104, 102, 94, pal.detail, 0.9);
        wheel(wx, 82);
      }
      break;
    }
    case 'garbagetruck': {
      // Ribbed compactor box, sloped rear hopper, cab, bin beside.
      c.shape('body', 'Body / compactor', [
        [150, groundY - 560], [610, groundY - 560], [610, groundY - 150], [196, groundY - 150],
        [132, groundY - 300],
      ], pal.body);
      for (let i = 0; i < 5; i++)
        c.line('detail', 'Detail / compactor rib', [[226 + i * 84, groundY - 548], [226 + i * 84, groundY - 162]], pal.shade, 15);
      c.shape('accent', 'Accent / hopper', [[132, groundY - 300], [196, groundY - 150], [150, groundY - 150], [104, groundY - 262]], pal.accent);
      c.shape('accent', 'Accent / stripe', [[196, groundY - 252], [610, groundY - 252], [610, groundY - 206], [196, groundY - 206]], pal.accent, 0.9, 0.95);
      // Recycling ring symbol (three chasing arcs, no text).
      for (let i = 0; i < 3; i++) {
        const a0 = i / 3 * Math.PI * 2;
        const arc: Pt[] = [];
        for (let k = 0; k <= 6; k++) {
          const a = a0 + (k / 6) * Math.PI * 0.52;
          arc.push([404 + Math.cos(a) * 66, groundY - 404 + Math.sin(a) * 66]);
        }
        c.line('accent', 'Accent / recycle ring', arc, '#f6f2e6', 17);
        const ae = a0 + Math.PI * 0.52;
        c.poly('accent', 'Accent / recycle arrow', [
          [404 + Math.cos(ae) * 66, groundY - 404 + Math.sin(ae) * 66],
          [404 + Math.cos(ae + 0.42) * 88, groundY - 404 + Math.sin(ae + 0.42) * 88],
          [404 + Math.cos(ae + 0.30) * 44, groundY - 404 + Math.sin(ae + 0.30) * 44],
        ], '#f6f2e6');
      }
      // Cab.
      c.shape('body', 'Body / cab', [
        [624, groundY - 150], [624, groundY - 470], [742, groundY - 470], [836, groundY - 340],
        [862, groundY - 252], [862, groundY - 150],
      ], pal.accent);
      c.poly('windows', 'Windows / cab window', [[648, groundY - 436], [734, groundY - 436], [808, groundY - 330], [648, groundY - 330]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[676, groundY - 416], [736, groundY - 344]], '#ffffff', 12);
      c.line('detail', 'Detail / cab door', [[646, groundY - 312], [646, groundY - 162]], pal.shade, 9);
      c.oval('detail', 'Detail / headlight', 842, groundY - 226, 23, 23, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[806, groundY - 186], [880, groundY - 186], [880, groundY - 146], [806, groundY - 146]], pal.detail);
      for (const wx of [300, 700]) c.oval('body', 'Body / wheel arch', wx, groundY - 104, 106, 98, pal.detail, 0.9);
      wheel(300, 86); wheel(700, 86);
      if (plan.pose === 'raised') {
        // Bin lifting (round 8): the wheeled bin hoisted over the
        // rear hopper on two lift arms, tilted, rubbish pouring in.
        c.limb('detail', 'Detail / lift arm', [[168, groundY - 330], [96, groundY - 520]], [30, 24], pal.detail);
        c.limb('detail', 'Detail / lift arm', [[216, groundY - 300], [150, groundY - 500]], [26, 22], pal.shade);
        c.shape('detail', 'Detail / lifted bin', [
          [18, groundY - 640], [168, groundY - 596], [196, groundY - 440], [72, groundY - 408],
        ], '#5a6b7d');
        c.shape('detail', 'Detail / bin lid', [
          [8, groundY - 656], [150, groundY - 618], [172, groundY - 580], [34, groundY - 606],
        ], pal.detail);
        c.line('detail', 'Detail / bin rib', [[66, groundY - 622], [104, groundY - 428]], pal.shade, 12);
        c.line('detail', 'Detail / bin rib', [[118, groundY - 608], [152, groundY - 436]], pal.shade, 12);
        c.oval('wheels', 'Wheels / bin wheel', 92, groundY - 404, 26, 26, pal.ink);
        // Round 9: the trash stream reads — big varied pieces
        // (bag, can, bottle, paper) tumbling in an arc from the
        // bin mouth down into the hopper, motion streaks behind.
        for (const [x0, y0, x1, y1] of [[196, -520, 232, -440], [226, -452, 254, -372], [204, -382, 228, -312]] as [number, number, number, number][])
          c.line('detail', 'Detail / rubbish streak', [[x0, groundY + y0], [x1, groundY + y1]], pal.shade, 8);
        c.shape('detail', 'Detail / rubbish bag', [
          [168, groundY - 540], [228, groundY - 518], [218, groundY - 452], [172, groundY - 464],
        ], '#353d4d');
        c.poly('detail', 'Detail / rubbish bag knot', [[188, groundY - 540], [206, groundY - 572], [220, groundY - 536]], '#353d4d');
        c.shape('detail', 'Detail / falling can', [
          [252, groundY - 452], [300, groundY - 436], [288, groundY - 380], [242, groundY - 394],
        ], '#a4b5bd');
        c.line('detail', 'Detail / can stripe', [[248, groundY - 420], [294, groundY - 406]], '#c84b54', 12);
        c.shape('detail', 'Detail / falling bottle', [
          [212, groundY - 366], [246, groundY - 352], [264, groundY - 292], [222, groundY - 276], [202, groundY - 324],
        ], '#7fc4d8');
        c.shape('detail', 'Detail / falling paper', [
          [266, groundY - 330], [322, groundY - 346], [330, groundY - 290], [274, groundY - 276],
        ], '#f6f2e6');
        // Round 10: pieces bigger and scattered wider — a second
        // bag, a box and chunks spilling past the hopper edge and
        // onto the ground, so the stream reads at thumbnail size.
        c.shape('detail', 'Detail / rubbish bag', [
          [286, groundY - 420], [352, groundY - 398], [344, groundY - 322], [290, groundY - 334],
        ], '#4a4238');
        c.poly('detail', 'Detail / rubbish bag knot', [[308, groundY - 420], [330, groundY - 452], [344, groundY - 414]], '#4a4238');
        c.shape('detail', 'Detail / falling box', [
          [150, groundY - 330], [224, groundY - 306], [214, groundY - 238], [146, groundY - 258],
        ], '#c98d54');
        c.line('detail', 'Detail / box tape', [[184, groundY - 320], [180, groundY - 248]], '#8a5f3d', 10);
        for (const [dx, dy, r] of [[176, -428, 24], [262, -292, 21], [216, -272, 19], [330, -268, 17], [128, -196, 20], [368, -348, 15]] as [number, number, number][])
          c.oval('detail', 'Detail / falling rubbish', dx, groundY + dy, r, r * 0.82, '#c9b896', 0.95);
        for (const [dx, r] of [[96, 26], [168, 20], [252, 17]] as [number, number][])
          c.oval('detail', 'Detail / spilled rubbish', dx, groundY - 22, r, r * 0.55, '#c9b896', 0.95);
      } else {
        // Wheeled bin standing at the rear hopper, ready to lift.
        c.shape('detail', 'Detail / bin', [
          [36, groundY - 300], [158, groundY - 300], [146, groundY - 84], [52, groundY - 84],
        ], '#5a6b7d');
        c.shape('detail', 'Detail / bin lid', [[28, groundY - 332], [166, groundY - 332], [160, groundY - 298], [36, groundY - 298]], pal.detail);
        c.line('detail', 'Detail / bin rib', [[76, groundY - 292], [80, groundY - 96]], pal.shade, 11);
        c.line('detail', 'Detail / bin rib', [[118, groundY - 292], [118, groundY - 96]], pal.shade, 11);
        c.oval('wheels', 'Wheels / bin wheel', 66, groundY - 58, 27, 27, pal.ink);
        c.oval('wheels', 'Wheels / bin wheel', 132, groundY - 58, 27, 27, pal.ink);
        c.shape('detail', 'Detail / rubbish bag', [
          [58, groundY - 386], [104, groundY - 410], [140, groundY - 378], [128, groundY - 334], [66, groundY - 334],
        ], '#353d4d');
      }
      break;
    }
    case 'cranetruck': {
      // Cab, flatbed, pedestal, telescopic boom, hook + crate,
      // outriggers planted (round 8).
      c.shape('body', 'Body / chassis', [[120, groundY - 176], [768, groundY - 176], [768, groundY - 128], [120, groundY - 128]], pal.shade);
      // Flatbed with side rails.
      c.shape('body', 'Body / flatbed', [[104, groundY - 252], [560, groundY - 252], [560, groundY - 176], [104, groundY - 176]], pal.shade);
      for (let i = 0; i < 5; i++)
        c.line('detail', 'Detail / bed rail', [[140 + i * 96, groundY - 252], [140 + i * 96, groundY - 196]], pal.detail, 12);
      // Outrigger legs planted on pads.
      for (const ox of [196, 508]) {
        c.limb('detail', 'Detail / outrigger', [[ox, groundY - 170], [ox - 44, groundY - 34]], [30, 24], pal.detail);
        c.shape('detail', 'Detail / outrigger pad', [[ox - 96, groundY - 34], [ox + 8, groundY - 34], [ox + 8, groundY - 8], [ox - 96, groundY - 8]], pal.detail);
      }
      // Rotating pedestal + operator cab on the bed.
      c.shape('body', 'Body / pedestal', [[268, groundY - 252], [268, groundY - 420], [452, groundY - 420], [452, groundY - 252]], pal.body);
      c.shape('windows', 'Windows / operator glass', [[300, groundY - 396], [420, groundY - 396], [420, groundY - 300], [300, groundY - 300]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[326, groundY - 382], [372, groundY - 316]], '#ffffff', 11);
      c.poly('accent', 'Accent / pedestal stripe', [[268, groundY - 292], [452, groundY - 292], [452, groundY - 258], [268, groundY - 258]], pal.accent);
      c.oval('detail', 'Detail / slew ring', 360, groundY - 252, 104, 22, pal.detail);
      // Telescopic boom angled up over the cab, two sections.
      c.limb('body', 'Body / boom', [[408, groundY - 404], [660, groundY - 640]], [76, 58], pal.body);
      c.limb('body', 'Body / boom section', [[660, groundY - 640], [862, groundY - 784]], [50, 36], pal.accent);
      c.line('detail', 'Detail / boom stripe', [[452, groundY - 452], [640, groundY - 626]], pal.shade, 14);
      c.limb('detail', 'Detail / hydraulic ram', [[452, groundY - 330], [612, groundY - 560]], [30, 24], pal.detail);
      c.oval('detail', 'Detail / boom pin', 408, groundY - 404, 30, 30, pal.detail);
      // Cable, hook block and the crate hanging from it. Lowering
      // (round 9): cable paid out, crate near the ground, down
      // arrows and dust where it is about to land.
      const lowering = plan.pose === 'lowering';
      const drop = lowering ? 196 : 0;
      c.line('detail', 'Detail / cable', [[862, groundY - 784], [862, groundY - 520 + drop]], pal.detail, 9);
      c.shape('detail', 'Detail / hook block', [[836, groundY - 528 + drop], [888, groundY - 528 + drop], [888, groundY - 472 + drop], [836, groundY - 472 + drop]], pal.detail);
      c.line('detail', 'Detail / hook', [[862, groundY - 472 + drop], [862, groundY - 436 + drop], [838, groundY - 424 + drop]], pal.detail, 13);
      c.line('detail', 'Detail / sling', [[862, groundY - 440 + drop], [802, groundY - 392 + drop]], pal.detail, 9);
      c.line('detail', 'Detail / sling', [[862, groundY - 440 + drop], [922, groundY - 392 + drop]], pal.detail, 9);
      c.shape('detail', 'Detail / lifted crate', [[786, groundY - 396 + drop], [938, groundY - 396 + drop], [938, groundY - 252 + drop], [786, groundY - 252 + drop]], '#c98d54');
      c.line('detail', 'Detail / crate cross', [[786, groundY - 396 + drop], [938, groundY - 252 + drop]], '#8a5f3d', 12);
      c.line('detail', 'Detail / crate cross', [[938, groundY - 396 + drop], [786, groundY - 252 + drop]], '#8a5f3d', 12);
      c.shape('detail', 'Detail / crate frame', [[786, groundY - 396 + drop], [938, groundY - 396 + drop], [938, groundY - 366 + drop], [786, groundY - 366 + drop]], '#a87a4e');
      if (lowering) {
        for (const ax of [812, 912]) {
          c.line('detail', 'Detail / lowering arrow', [[ax, groundY - 470], [ax, groundY - 396]], pal.shade, 11);
          c.poly('detail', 'Detail / lowering arrow head', [[ax - 17, groundY - 402], [ax + 17, groundY - 402], [ax, groundY - 366]], pal.shade);
        }
        for (const [dx, r] of [[800, 30], [862, 38], [928, 30]] as [number, number][])
          c.oval('detail', 'Detail / landing dust', dx, groundY - 30, r, r * 0.42, '#d8cdb2', 0.8);
      }
      // Cab forward (round 9): pushed to the front of the chassis
      // so it stands clear of the crate's swing, never under it.
      c.shape('body', 'Body / cab', [
        [624, groundY - 116], [624, groundY - 420], [712, groundY - 420], [752, groundY - 330],
        [752, groundY - 116],
      ], pal.accent);
      c.poly('windows', 'Windows / cab window', [[644, groundY - 392], [700, groundY - 392], [730, groundY - 318], [644, groundY - 318]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[668, groundY - 382], [706, groundY - 328]], '#ffffff', 11);
      c.line('detail', 'Detail / cab door', [[640, groundY - 300], [640, groundY - 128]], pal.shade, 9);
      c.oval('detail', 'Detail / headlight', 738, groundY - 220, 20, 20, '#f6e7c8');
      c.shape('detail', 'Detail / bumper', [[700, groundY - 160], [768, groundY - 160], [768, groundY - 118], [700, groundY - 118]], pal.detail);
      for (const wx of [252, 688]) c.oval('body', 'Body / wheel arch', wx, groundY - 104, 106, 98, pal.detail, 0.9);
      wheel(252, 86); wheel(688, 86);
      break;
    }
    case 'forklift': {
      // Round 9: counterweight rear, overhead guard, mast + forks
      // carrying a crate (raised pose lifts it higher).
      const lift = plan.pose === 'raised' ? 150 : 0;
      // Body with rounded counterweight.
      c.shape('body', 'Body', [
        [180, groundY - 300], [300, groundY - 356], [560, groundY - 340], [612, groundY - 250],
        [612, groundY - 140], [220, groundY - 140], [150, groundY - 220],
      ], pal.body);
      c.shape('accent', 'Accent / counterweight stripe', [
        [176, groundY - 262], [268, groundY - 306], [292, groundY - 252], [196, groundY - 206],
      ], pal.accent, 0.9, 0.9);
      c.oval('detail', 'Detail / rear light', 196, groundY - 196, 17, 17, '#c84b54');
      // Seat + steering wheel under the guard.
      c.shape('detail', 'Detail / seat', [[330, groundY - 356], [452, groundY - 356], [452, groundY - 312], [330, groundY - 312]], pal.detail);
      c.shape('detail', 'Detail / seat back', [[318, groundY - 452], [356, groundY - 452], [356, groundY - 340], [318, groundY - 340]], pal.detail);
      c.limb('detail', 'Detail / steering column', [[520, groundY - 330], [478, groundY - 412]], [18, 15], pal.detail);
      c.oval('detail', 'Detail / steering wheel', 466, groundY - 428, 42, 30, pal.detail);
      c.oval('detail', 'Detail / steering wheel inner', 466, groundY - 428, 27, 18, '#f6f2e6');
      // Overhead guard frame.
      for (const gx of [300, 566])
        c.limb('detail', 'Detail / guard post', [[gx, groundY - 330], [gx, groundY - 596]], [26, 24], pal.detail);
      c.shape('detail', 'Detail / guard roof', [[272, groundY - 632], [596, groundY - 632], [596, groundY - 588], [272, groundY - 588]], pal.detail);
      for (const gx of [356, 434, 512])
        c.line('detail', 'Detail / guard roof bar', [[gx, groundY - 630], [gx, groundY - 590]], '#f6f2e6', 10);
      c.oval('accent', 'Accent / beacon', 434, groundY - 656, 26, 24, '#e8763a');
      // Mast at the front + carriage + forks + crate.
      for (const mx of [636, 692])
        c.shape('detail', 'Detail / mast rail', [[mx, groundY - 690], [mx + 30, groundY - 690], [mx + 30, groundY - 120], [mx, groundY - 120]], pal.detail);
      c.shape('detail', 'Detail / mast top bar', [[624, groundY - 712], [734, groundY - 712], [734, groundY - 674], [624, groundY - 674]], pal.detail);
      for (let i = 0; i < 3; i++)
        c.line('detail', 'Detail / mast crossbar', [[636, groundY - 560 + i * 130], [722, groundY - 560 + i * 130]], pal.shade, 13);
      c.limb('detail', 'Detail / lift chain', [[679, groundY - 690], [679, groundY - 300 - lift]], [11, 11], pal.shade);
      c.shape('detail', 'Detail / carriage', [[628, groundY - 330 - lift], [730, groundY - 330 - lift], [730, groundY - 196 - lift], [628, groundY - 196 - lift]], pal.shade);
      c.shape('detail', 'Detail / fork', [[700, groundY - 196 - lift], [938, groundY - 196 - lift], [938, groundY - 172 - lift], [700, groundY - 172 - lift]], pal.detail);
      c.shape('detail', 'Detail / lifted crate', [[740, groundY - 392 - lift], [930, groundY - 392 - lift], [930, groundY - 196 - lift], [740, groundY - 196 - lift]], '#c98d54');
      c.line('detail', 'Detail / crate cross', [[740, groundY - 392 - lift], [930, groundY - 196 - lift]], '#8a5f3d', 12);
      c.line('detail', 'Detail / crate cross', [[930, groundY - 392 - lift], [740, groundY - 196 - lift]], '#8a5f3d', 12);
      c.shape('detail', 'Detail / crate frame', [[740, groundY - 392 - lift], [930, groundY - 392 - lift], [930, groundY - 360 - lift], [740, groundY - 360 - lift]], '#a87a4e');
      // Wheels: big front, small rear.
      c.oval('body', 'Body / wheel arch', 548, groundY - 108, 104, 96, pal.detail, 0.9);
      wheel(548, 84);
      c.oval('body', 'Body / wheel arch', 262, groundY - 82, 76, 70, pal.detail, 0.9);
      wheel(262, 60);
      break;
    }
    case 'concretepump': {
      // Round 15: cab + chassis, outriggers planted, turret with
      // one long articulated boom arching overhead, hose pouring
      // a grey concrete stream onto a fresh slab.
      const pumping = plan.pose === 'pumping' || plan.pose === 'standing';
      // Fresh concrete slab + formwork at the pour point.
      c.shape('detail', 'Detail / concrete slab', [[596, groundY - 34], [956, groundY - 34], [956, groundY], [596, groundY]], '#b8bcc0');
      c.line('detail', 'Detail / slab edge', [[596, groundY - 34], [956, groundY - 34]], '#8a9096', 9);
      for (const fx of [640, 760, 880])
        c.line('detail', 'Detail / formwork', [[fx, groundY - 34], [fx, groundY - 2]], '#8a5f3d', 10);
      // Chassis + pump body + hopper.
      c.poly('detail', 'Detail / chassis', [[96, groundY - 168], [640, groundY - 168], [640, groundY - 126], [96, groundY - 126]], pal.detail);
      c.shape('body', 'Body / pump body', [[120, groundY - 330], [470, groundY - 330], [470, groundY - 168], [120, groundY - 168]], pal.body);
      c.poly('accent', 'Accent / body stripe', [[120, groundY - 238], [470, groundY - 238], [470, groundY - 196], [120, groundY - 196]], pal.accent);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / body vent', [[156 + i * 44, groundY - 312], [156 + i * 44, groundY - 256]], pal.shade, 11);
      c.shape('detail', 'Detail / hopper', [[96, groundY - 420], [232, groundY - 420], [208, groundY - 330], [120, groundY - 330]], pal.detail);
      c.oval('detail', 'Detail / wet concrete', 164, groundY - 420, 62, 18, '#9aa0a6');
      // Outrigger legs planted on pads.
      for (const ox of [220, 520]) {
        c.limb('detail', 'Detail / outrigger', [[ox, groundY - 170], [ox - 52, groundY - 36]], [30, 24], pal.detail);
        c.shape('detail', 'Detail / outrigger pad', [[ox - 104, groundY - 36], [ox, groundY - 36], [ox, groundY - 10], [ox - 104, groundY - 10]], pal.detail);
      }
      // Turret + articulated boom arching over the slab.
      c.shape('body', 'Body / turret', [[330, groundY - 330], [330, groundY - 470], [470, groundY - 470], [470, groundY - 330]], pal.shade);
      c.oval('detail', 'Detail / slew ring', 400, groundY - 330, 84, 20, pal.detail);
      // Round 16: rotating slews the boom toward the viewer-left,
      // hose swinging out, rotation arc around the turret.
      const rotating = plan.pose === 'rotating';
      const j1: Pt = rotating ? [330, groundY - 760] : [420, groundY - 740];
      const j2: Pt = rotating ? [560, groundY - 850] : [700, groundY - 800];
      const j3: Pt = rotating ? [790, groundY - 640] : [856, groundY - 560];
      c.limb('body', 'Body / boom section', [[400, groundY - 460], j1], [64, 50], pal.body);
      c.limb('body', 'Body / boom section', [j1, j2], [50, 42], pal.accent);
      c.limb('body', 'Body / boom section', [j2, j3], [42, 34], pal.body);
      for (const j of [j1, j2]) c.oval('detail', 'Detail / boom joint', j[0], j[1], 34, 34, pal.detail);
      c.limb('detail', 'Detail / hydraulic ram', [[452, groundY - 420], [560, groundY - 640]], [26, 20], pal.detail);
      // Delivery pipe along the boom.
      c.line('detail', 'Detail / delivery pipe', [[400, groundY - 486], [420, groundY - 766], [700, groundY - 826], [856, groundY - 586]], pal.detail, 13);
      // Hanging hose + concrete stream onto the slab.
      c.limb('detail', 'Detail / hanging hose', rotating ? [j3, [846, groundY - 430], [820, groundY - 270]] : [j3, [872, groundY - 380], [864, groundY - 240]], [30, 26, 22], pal.detail);
      if (rotating) {
        const arc: Pt[] = [];
        for (let k = 0; k <= 14; k++) { const a = Math.PI * (0.95 - (k / 14) * 1.15); arc.push([400 + Math.cos(a) * 310, groundY - 520 - Math.sin(a) * 150]); }
        c.line('pattern', 'Pattern / rotation arc', arc, '#4379c8', 13);
        c.poly('pattern', 'Pattern / rotation arrow', [[712, groundY - 548], [656, groundY - 604], [644, groundY - 522]], '#4379c8');
        for (const dy of [-700, -620])
          c.line('pattern', 'Pattern / slew streak', [[120, groundY + dy], [250, groundY + dy - 14]], '#7fc4d8', 10);
      }
      if (pumping) {
        c.shape('pattern', 'Pattern / concrete stream', [
          [848, groundY - 240], [880, groundY - 240], [892, groundY - 40], [836, groundY - 40],
        ], '#9aa0a6', 0.9, 0.95);
        c.oval('pattern', 'Pattern / concrete puddle', 864, groundY - 38, 96, 20, '#aab0b6');
        for (const [dx, dy, r] of [[-70, -90, 14], [66, -120, 12], [-44, -170, 10], [52, -64, 11]] as [number, number, number][])
          c.oval('pattern', 'Pattern / concrete splash', 864 + dx, groundY + dy, r, r * 0.8, '#9aa0a6', 0.9);
      }
      // Cab at the front.
      c.shape('body', 'Body / cab', [
        [486, groundY - 168], [486, groundY - 470], [596, groundY - 470], [668, groundY - 360],
        [686, groundY - 168],
      ], pal.accent);
      c.poly('windows', 'Windows / cab glass', [[508, groundY - 438], [588, groundY - 438], [644, groundY - 356], [508, groundY - 356]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[532, groundY - 420], [578, groundY - 368]], '#ffffff', 10);
      c.line('detail', 'Detail / cab door', [[584, groundY - 344], [584, groundY - 180]], pal.shade, 9);
      c.oval('detail', 'Detail / headlight', 664, groundY - 286, 19, 19, '#f6e7c8');
      c.oval('accent', 'Accent / beacon', 540, groundY - 496, 23, 21, '#e8a83c');
      for (const wx of [216, 556]) {
        c.oval('body', 'Body / wheel arch', wx, groundY - 104, 100, 92, pal.detail, 0.9);
        wheel(wx, 80);
      }
      break;
    }
    case 'bumpercar': {
      // Round 15: oval fairground car in one fat rubber bumper
      // ring, open seat + steering wheel, pole to the ceiling grid.
      const bumping = plan.pose === 'bumping', spinning = plan.pose === 'rotating';
      // Fairground floor + ceiling grid.
      c.shape('detail', 'Detail / fairground floor', [[28, groundY - 16], [972, groundY - 16], [972, groundY + 40], [28, groundY + 40]], '#7d9bb5');
      for (let i = 0; i < 6; i++)
        c.line('detail', 'Detail / floor stripe', [[90 + i * 164, groundY + 34], [150 + i * 164, groundY - 12]], '#5a7a96', 12);
      c.line('detail', 'Detail / ceiling grid', [[60, 96], [940, 96]], pal.detail, 16);
      for (let i = 0; i < 7; i++)
        c.line('detail', 'Detail / grid bar', [[110 + i * 130, 74], [110 + i * 130, 118]], pal.shade, 10);
      for (const gx of [180, 500, 820])
        c.oval('accent', 'Accent / grid light', gx, 96, 15, 15, '#f7c948');
      // Power pole from behind the seat up to the grid + spark.
      c.limb('detail', 'Detail / power pole', [[330, groundY - 330], [268, 108]], [24, 17], pal.detail);
      c.shape('pattern', 'Pattern / pole spark', [
        [268, 62], [284, 96], [318, 100], [290, 118], [298, 152], [268, 128], [238, 152], [246, 118], [218, 100], [252, 96],
      ], '#f7c948');
      // Fat rubber bumper ring around the whole car.
      c.oval('detail', 'Detail / bumper ring', 500, groundY - 190, 428, 168, pal.ink);
      c.oval('detail', 'Detail / bumper ring shine', 500, groundY - 216, 408, 146, '#4a5568', 0.85);
      // Car body inside the ring: rounded nose, cockpit opening.
      c.shape('body', 'Body', [
        [150, groundY - 210], [240, groundY - 330], [470, groundY - 366], [720, groundY - 330],
        [856, groundY - 240], [838, groundY - 140], [640, groundY - 96], [330, groundY - 96], [168, groundY - 140],
      ], pal.body);
      c.poly('accent', 'Accent / side stripe', [[196, groundY - 216], [820, groundY - 216], [806, groundY - 168], [214, groundY - 168]], pal.accent, 0.95);
      c.oval('accent', 'Accent / nose badge', 796, groundY - 262, 34, 28, pal.accent);
      c.oval('detail', 'Detail / headlight', 838, groundY - 300, 20, 17, '#f6e7c8');
      // Cockpit: seat back, cushion, steering column + wheel.
      c.shape('detail', 'Detail / cockpit', [
        [300, groundY - 340], [560, groundY - 340], [600, groundY - 240], [330, groundY - 240],
      ], '#2c3542');
      c.shape('accent', 'Accent / seat back', [[316, groundY - 452], [428, groundY - 452], [440, groundY - 300], [330, groundY - 300]], pal.accent);
      c.line('detail', 'Detail / seat stitch', [[336, groundY - 420], [424, groundY - 420]], pal.shade, 9);
      c.line('detail', 'Detail / seat stitch', [[340, groundY - 372], [428, groundY - 372]], pal.shade, 9);
      c.shape('accent', 'Accent / seat cushion', [[420, groundY - 300], [576, groundY - 300], [592, groundY - 252], [436, groundY - 252]], pal.shade);
      c.limb('detail', 'Detail / steering column', [[640, groundY - 280], [576, groundY - 392]], [24, 19], pal.detail);
      const sw: Pt[] = [];
      for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2; sw.push([562 + Math.cos(a) * 58, groundY - 408 + Math.sin(a) * 58]); }
      c.line('detail', 'Detail / steering wheel', sw, pal.detail, 17);
      c.line('detail', 'Detail / wheel spoke', [[562, groundY - 408], [562, groundY - 356]], pal.detail, 11);
      c.oval('accent', 'Accent / wheel hub', 562, groundY - 408, 17, 17, pal.accent);
      // Small wheels tucked under the skirt.
      wheel(300, 46); wheel(700, 46);
      if (spinning) {
        // Round 16: spinning — orbit arcs around the car, spark
        // trail off the pole, motion curls at both bumpers.
        for (const [ry, rw] of [[-300, 470], [-190, 500], [-96, 460]] as [number, number][]) {
          const arc: Pt[] = [];
          for (let k = 0; k <= 16; k++) { const a = Math.PI * (0.08 + (k / 16) * 0.84); arc.push([500 + Math.cos(a) * rw, groundY + ry + Math.sin(a) * 54]); }
          c.line('pattern', 'Pattern / spin arc', arc, '#4379c8', 12);
        }
        c.poly('pattern', 'Pattern / spin arrow', [[966, groundY - 250], [906, groundY - 292], [910, groundY - 214]], '#4379c8');
        for (const [dx, dy] of [[-420, -380], [420, -380], [-450, -160], [450, -160]] as [number, number][])
          c.line('pattern', 'Pattern / spin streak', [[500 + dx, groundY + dy], [500 + dx * 1.08, groundY + dy + 40]], '#7fc4d8', 11);
      }
      if (bumping) {
        // Impact burst at the nose + jolt arcs.
        c.shape('pattern', 'Pattern / impact burst', [
          [902, groundY - 330], [926, groundY - 262], [978, groundY - 252], [936, groundY - 214],
          [952, groundY - 146], [902, groundY - 186], [856, groundY - 150], [868, groundY - 222], [822, groundY - 262], [874, groundY - 274],
        ], '#f7c948');
        for (const dy of [-420, -350, -280])
          c.line('pattern', 'Pattern / jolt streak', [[70, groundY + dy], [180, groundY + dy]], '#7fc4d8', 11);
      }
      break;
    }
    case 'asphaltpaver': {
      // Round 16: front hopper of black mix, cab with canopy,
      // auger, rear screed laying a fresh strip — never a roller.
      const paving = plan.pose === 'flattening' || plan.pose === 'standing';
      const screedDown = plan.pose === 'lowering';
      // Round 17: fresh strip LONGER and deeper, running the
      // whole rear of the frame behind the bigger screed.
      c.poly('detail', 'Detail / fresh asphalt', [[4, groundY - 6], [430, groundY - 6], [430, groundY + 56], [4, groundY + 56]], '#39485c');
      c.line('detail', 'Detail / asphalt edge', [[4, groundY - 6], [430, groundY - 6]], '#f6e7c8', 10);
      for (let i = 0; i < 4; i++)
        c.poly('detail', 'Detail / asphalt dash', [[44 + i * 100, groundY + 14], [108 + i * 100, groundY + 14], [108 + i * 100, groundY + 26], [44 + i * 100, groundY + 26]], '#f6e7c8');
      // Tracks.
      for (const tx of [330, 640]) {
        c.shape('wheels', 'Wheels / track', [[tx - 130, groundY - 96], [tx + 130, groundY - 96], [tx + 150, groundY - 18], [tx - 150, groundY - 18]], pal.ink);
        for (let i = 0; i < 4; i++)
          c.oval('wheels', 'Wheels / track wheel', tx - 84 + i * 56, groundY - 56, 24, 24, '#e8e2d4');
      }
      // Main body + screed arm to the rear (left).
      c.shape('body', 'Body', [[300, groundY - 420], [760, groundY - 420], [790, groundY - 110], [290, groundY - 110]], pal.body);
      c.poly('accent', 'Accent / body stripe', [[300, groundY - 250], [782, groundY - 250], [786, groundY - 204], [296, groundY - 204]], pal.accent);
      c.limb('detail', 'Detail / screed arm', [[330, groundY - 320], [210, groundY - (screedDown ? 190 : 220)]], [38, 32], pal.detail);
      // Round 17: screed BIGGER — a tall wide plate with end
      // gates; lowered pose drops it flat onto the fresh strip.
      const scTop = groundY - (screedDown ? 216 : 262), scBot = groundY - (screedDown ? 4 : 44);
      c.shape('detail', 'Detail / screed', [[72, scTop], [330, scTop], [330, scBot], [72, scBot]], pal.detail);
      c.poly('accent', 'Accent / screed stripe', [[72, scTop + 34], [330, scTop + 34], [330, scTop + 66], [72, scTop + 66]], pal.accent, 0.95);
      c.shape('detail', 'Detail / screed end gate', [[52, scTop - 26], [92, scTop - 26], [92, scBot], [52, scBot]], pal.shade);
      c.line('detail', 'Detail / screed edge', [[72, scBot - 14], [330, scBot - 14]], '#a4b5bd', 12);
      for (let i = 0; i < 3; i++)
        c.line('detail', 'Detail / screed rib', [[130 + i * 72, scTop + 78], [130 + i * 72, scBot - 24]], '#a4b5bd', 8);
      // Auger spiral spreading mix before the screed.
      c.limb('detail', 'Detail / auger', [[250, groundY - 120], [250, groundY - 40]], [30, 30], '#8a9096');
      for (let i = 0; i < 3; i++)
        c.line('detail', 'Detail / auger flight', [[222, groundY - 112 + i * 26], [278, groundY - 96 + i * 26]], pal.detail, 9);
      // Operator cab with canopy + glass.
      c.shape('body', 'Body / cab', [[430, groundY - 420], [430, groundY - 640], [620, groundY - 640], [660, groundY - 540], [660, groundY - 420]], pal.accent);
      c.poly('windows', 'Windows / cab glass', [[452, groundY - 612], [606, groundY - 612], [636, groundY - 540], [452, groundY - 540]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[482, groundY - 600], [524, groundY - 552]], '#ffffff', 10);
      c.shape('detail', 'Detail / canopy', [[404, groundY - 692], [668, groundY - 692], [700, groundY - 640], [384, groundY - 640]], pal.detail);
      c.oval('accent', 'Accent / beacon', 536, groundY - 712, 23, 21, '#e8a83c');
      // Front hopper (right) heaped with black asphalt.
      c.shape('body', 'Body / hopper', [[700, groundY - 470], [956, groundY - 470], [916, groundY - 170], [730, groundY - 170]], pal.shade);
      c.shape('detail', 'Detail / asphalt heap', [[716, groundY - 470], [790, groundY - 548], [868, groundY - 520], [940, groundY - 470]], '#2c3542');
      for (const [hx, hy, hr] of [[780, -500, 15], [848, -488, 12], [812, -528, 10]] as [number, number, number][])
        c.oval('detail', 'Detail / asphalt lump', hx, groundY + hy, hr, hr * 0.8, '#46566a');
      c.line('detail', 'Detail / hopper edge', [[700, groundY - 470], [956, groundY - 470]], pal.detail, 12);
      // Conveyor tunnel from hopper to screed.
      c.poly('detail', 'Detail / conveyor', [[330, groundY - 380], [720, groundY - 380], [720, groundY - 330], [330, groundY - 330]], pal.detail, 0.85);
      if (paving || screedDown)
        for (const sx2 of [110, 200, 290])
          c.line('pattern', 'Pattern / asphalt steam', [[sx2, groundY - 282], [sx2 - 26, groundY - 380], [sx2 + 8, groundY - 470]], '#c3d2d8', 13);
      break;
    }
    case 'gokart': {
      // Round 16: low tube frame, bucket seat, steering wheel,
      // rear engine, wide slicks — never a bumper car (no ring,
      // no pole).
      const racing = plan.pose === 'running';
      const drifting = plan.pose === 'drifting';
      // Track stripes.
      c.shape('detail', 'Detail / track', [[28, groundY - 14], [972, groundY - 14], [972, groundY + 40], [28, groundY + 40]], '#46566a');
      for (let i = 0; i < 5; i++)
        c.poly('detail', 'Detail / track dash', [[70 + i * 186, groundY + 8], [150 + i * 186, groundY + 8], [150 + i * 186, groundY + 20], [70 + i * 186, groundY + 20]], '#f6e7c8');
      // Far wheels shaded behind the frame.
      wheel(268, 62); wheel(756, 52);
      // Tube frame rails.
      c.limb('detail', 'Detail / frame rail', [[210, groundY - 150], [520, groundY - 176], [820, groundY - 150]], [30, 26, 30], pal.detail);
      c.limb('detail', 'Detail / frame rail', [[260, groundY - 236], [520, groundY - 252], [780, groundY - 226]], [24, 22, 24], pal.shade);
      for (const fx of [320, 520, 700])
        c.limb('detail', 'Detail / frame upright', [[fx, groundY - 240], [fx + 18, groundY - 150]], [20, 18], pal.detail);
      // Side pod + floor tray.
      c.shape('body', 'Body / side pod', [[380, groundY - 258], [660, groundY - 258], [690, groundY - 160], [360, groundY - 160]], pal.body);
      c.poly('accent', 'Accent / pod stripe', [[380, groundY - 216], [676, groundY - 216], [686, groundY - 186], [368, groundY - 186]], pal.accent);
      // Nose cone at the front (right) + blank number plate.
      c.shape('body', 'Body / nose cone', [[660, groundY - 270], [856, groundY - 226], [896, groundY - 150], [690, groundY - 140]], pal.body);
      c.shape('accent', 'Accent / number plate', [[792, groundY - 318], [884, groundY - 318], [884, groundY - 232], [792, groundY - 232]], '#f6f2e6');
      c.oval('accent', 'Accent / plate disc', 838, groundY - 275, 30, 30, pal.accent);
      // Bucket seat with high back (left-centre).
      c.shape('detail', 'Detail / seat back', [[300, groundY - 500], [428, groundY - 500], [452, groundY - 240], [330, groundY - 240]], '#2c3542');
      c.shape('accent', 'Accent / seat pad', [[326, groundY - 468], [404, groundY - 468], [420, groundY - 300], [344, groundY - 300]], pal.accent, 0.92);
      c.shape('detail', 'Detail / seat base', [[330, groundY - 280], [560, groundY - 280], [580, groundY - 216], [350, groundY - 216]], '#2c3542');
      // Steering column + wheel.
      c.limb('detail', 'Detail / steering column', [[620, groundY - 250], [540, groundY - 410]], [24, 19], pal.detail);
      const sw: Pt[] = [];
      for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2; sw.push([528 + Math.cos(a) * 56, groundY - 428 + Math.sin(a) * 56]); }
      c.line('detail', 'Detail / steering wheel', sw, pal.detail, 17);
      c.line('detail', 'Detail / wheel spoke', [[528, groundY - 428], [528, groundY - 378]], pal.detail, 11);
      c.oval('accent', 'Accent / wheel hub', 528, groundY - 428, 16, 16, pal.accent);
      // Rear engine block + exhaust (left).
      c.shape('detail', 'Detail / engine', [[128, groundY - 360], [300, groundY - 360], [300, groundY - 190], [128, groundY - 190]], pal.detail);
      for (let i = 0; i < 3; i++)
        c.line('detail', 'Detail / engine fin', [[148, groundY - 326 + i * 40], [280, groundY - 326 + i * 40]], '#8a9096', 10);
      c.limb('detail', 'Detail / exhaust', [[150, groundY - 330], [84, groundY - 400]], [26, 20], '#a4b5bd');
      c.oval('accent', 'Accent / fuel tank', 470, groundY - 330, 52, 40, pal.accent);
      // Near wide slick wheels over the frame.
      wheel(250, 84); wheel(770, 72);
      if (racing || drifting) {
        for (const dy of [-430, -350, -270])
          c.line('pattern', 'Pattern / speed streak', [[60, groundY + dy], [196, groundY + dy]], '#7fc4d8', 11);
        for (const [dx, r] of [[-360, 40], [-220, 50]] as [number, number][])
          c.oval('pattern', 'Pattern / track dust', 500 + dx, groundY - 16, r, r * 0.36, '#d8cdb2', 0.85);
      }
      if (drifting) {
        // Round 17 drift: rear tyre smoke, skid arcs on the
        // track, front wheel turned into the slide.
        for (const [dx, dy, rr] of [[150, -70, 52], [96, -120, 66], [170, -160, 44]] as [number, number, number][])
          c.oval('pattern', 'Pattern / tyre smoke', dx, groundY + dy, rr, rr * 0.74, '#e8eef0', 0.85);
        c.line('pattern', 'Pattern / skid mark', [[120, groundY + 30], [420, groundY - 6], [760, groundY + 22]], '#2c3542', 13);
        c.line('pattern', 'Pattern / skid mark', [[180, groundY + 44], [470, groundY + 8], [800, groundY + 36]], '#2c3542', 10);
        c.oval('wheels', 'Wheels / turned front wheel', 770, groundY - 72, 44, 72, pal.ink);
        c.oval('wheels', 'Wheels / turned hub', 770, groundY - 72, 20, 34, '#e8e2d4');
        c.line('pattern', 'Pattern / drift arc', [[90, groundY - 260], [500, groundY - 430], [910, groundY - 240]], '#7fc4d8', 11);
      }
      break;
    }
    case 'snowgroomer': {
      // Round 19: tracks + front blade + rear tiller corduroy —
      // never a bulldozer (no wheels, tiller behind).
      const grooming = plan.pose === 'flattening' || plan.pose === 'standing' || plan.pose === 'running';
      // Snow ground; corduroy grooves trailing at the left.
      c.shape('detail', 'Detail / snow ground', [[16, groundY - 16], [360, groundY - 40], [700, groundY - 30], [984, groundY - 48], [984, groundY + 44], [16, groundY + 44]], '#eef4f8');
      for (let i = 0; i < 6; i++)
        c.line('pattern', 'Pattern / corduroy groove', [[36, groundY - 6 + i * 8], [300, groundY - 14 + i * 8]], '#bfe0ea', 6);
      // Rear tiller comb on arms, snow spray off it.
      c.limb('detail', 'Detail / tiller arm', [[300, groundY - 210], [168, groundY - 120]], [30, 26], pal.detail);
      c.shape('detail', 'Detail / tiller comb', [[84, groundY - 128], [300, groundY - 128], [316, groundY - 52], [96, groundY - 52]], pal.shade);
      for (let i = 0; i < 7; i++)
        c.line('detail', 'Detail / tiller tooth', [[116 + i * 28, groundY - 58], [116 + i * 28, groundY - 22]], pal.detail, 9);
      if (grooming)
        for (const [dx, dy, rr] of [[120, -170, 26], [70, -220, 19], [180, -230, 15]] as [number, number, number][])
          c.oval('pattern', 'Pattern / snow spray', dx, groundY + dy, rr, rr * 0.72, '#ffffff', 0.95);
      // Wide rubber tracks with lugs + road wheels.
      c.shape('wheels', 'Wheels / track', [[250, groundY - 190], [760, groundY - 190], [810, groundY - 90], [770, groundY - 18], [300, groundY - 18], [240, groundY - 90]], pal.ink);
      for (let i = 0; i < 8; i++)
        c.line('wheels', 'Wheels / track lug', [[300 + i * 62, groundY - 176], [300 + i * 62, groundY - 32]], '#5a6b7d', 12);
      for (const wx of [360, 520, 680])
        c.oval('wheels', 'Wheels / road wheel', wx, groundY - 100, 44, 44, '#e8e2d4');
      // Body deck + engine vents + exhaust.
      c.shape('body', 'Body', [[280, groundY - 420], [780, groundY - 420], [820, groundY - 190], [280, groundY - 190]], pal.body);
      c.poly('accent', 'Accent / body stripe', [[284, groundY - 300], [812, groundY - 300], [818, groundY - 248], [284, groundY - 248]], pal.accent);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / engine vent', [[330, groundY - 392 + i * 26], [470, groundY - 392 + i * 26]], pal.detail, 10);
      c.limb('detail', 'Detail / exhaust stack', [[340, groundY - 420], [340, groundY - 540]], [26, 22], pal.detail);
      // Glass cab high at the front (right) + roof lights + mirror.
      c.shape('body', 'Body / cab', [[540, groundY - 420], [540, groundY - 640], [760, groundY - 640], [850, groundY - 520], [850, groundY - 420]], pal.body);
      c.poly('windows', 'Windows / cab glass', [[566, groundY - 610], [748, groundY - 610], [822, groundY - 520], [566, groundY - 520]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[604, groundY - 596], [652, groundY - 534]], '#ffffff', 10);
      c.line('detail', 'Detail / door split', [[650, groundY - 510], [650, groundY - 428]], pal.detail, 8);
      for (const lx of [590, 660, 730])
        c.oval('accent', 'Accent / roof light', lx, groundY - 664, 20, 17, '#f7c948');
      c.oval('detail', 'Detail / headlight', 836, groundY - 452, 24, 22, '#f6e7c8');
      // Wide front blade pushing a snow roll.
      c.limb('detail', 'Detail / blade arm', [[790, groundY - 260], [884, groundY - 210]], [32, 28], pal.detail);
      c.shape('detail', 'Detail / front blade', [[856, groundY - 300], [950, groundY - 268], [962, groundY - 70], [868, groundY - 52]], pal.shade);
      c.line('accent', 'Accent / blade edge', [[868, groundY - 52], [962, groundY - 70]], pal.accent, 14);
      c.oval('pattern', 'Pattern / snow roll', 930, groundY - 44, 62, 34, '#ffffff', 0.98);
      break;
    }
    case 'hovercraft': {
      // Round 19: inflated skirt + fan duct — never a boat.
      const spraying = plan.pose === 'spraying' || plan.pose === 'running' || plan.pose === 'standing';
      // Water plane + wake.
      c.shape('detail', 'Detail / water', [[16, groundY - 26], [330, groundY - 48], [680, groundY - 40], [984, groundY - 54], [984, groundY + 44], [16, groundY + 44]], '#7fb8d8');
      c.shape('detail', 'Detail / water shade', [[16, groundY + 4], [420, groundY - 12], [984, groundY], [984, groundY + 44], [16, groundY + 44]], '#5a93b8', 0.9, 0.85);
      for (const [wx, wy, ww] of [[150, -70, 120], [850, -84, 110]] as [number, number, number][])
        c.line('pattern', 'Pattern / ripple', [[wx - ww / 2, groundY + wy], [wx, groundY + wy - 14], [wx + ww / 2, groundY + wy]], '#dceef5', 9);
      // Spray bursting from under the skirt.
      if (spraying)
        for (const [dx, dy, rr] of [[140, -120, 30], [92, -180, 22], [880, -130, 28], [930, -190, 20], [500, -96, 20]] as [number, number, number][])
          c.oval('pattern', 'Pattern / skirt spray', dx, groundY + dy, rr, rr * 0.72, '#ffffff', 0.95);
      // Inflated skirt ring with segment seams (the wheels part:
      // it is what grounds/lifts the craft).
      c.shape('wheels', 'Wheels / skirt', [
        [150, groundY - 190], [260, groundY - 250], [740, groundY - 250], [860, groundY - 190],
        [846, groundY - 84], [700, groundY - 52], [300, groundY - 52], [164, groundY - 84],
      ], pal.ink);
      for (let i = 0; i < 7; i++)
        c.line('wheels', 'Wheels / skirt seam', [[240 + i * 86, groundY - 238], [252 + i * 86, groundY - 66]], '#5a6b7d', 10);
      c.shape('wheels', 'Wheels / skirt shade', [[164, groundY - 84], [846, groundY - 84], [700, groundY - 52], [300, groundY - 52]], '#5a6b7d', 0.9, 0.6);
      // Flat hull deck + cabin with window band.
      c.shape('body', 'Body / hull deck', [[210, groundY - 330], [800, groundY - 330], [862, groundY - 236], [196, groundY - 236]], pal.body);
      c.poly('accent', 'Accent / hull stripe', [[206, groundY - 282], [838, groundY - 282], [856, groundY - 244], [200, groundY - 244]], pal.accent);
      c.shape('body', 'Body / cabin', [[380, groundY - 330], [380, groundY - 520], [660, groundY - 520], [730, groundY - 420], [730, groundY - 330]], pal.body);
      for (let i = 0; i < 3; i++)
        c.shape('windows', 'Windows / cabin pane', [[404 + i * 92, groundY - 492], [478 + i * 92, groundY - 492], [478 + i * 92, groundY - 404], [404 + i * 92, groundY - 404]], '#bfe0ea');
      c.poly('windows', 'Windows / windshield', [[662, groundY - 492], [716, groundY - 420], [662, groundY - 404]], '#bfe0ea');
      c.line('detail', 'Detail / cabin door', [[404, groundY - 392], [404, groundY - 338]], pal.detail, 8);
      c.oval('accent', 'Accent / beacon', 520, groundY - 548, 20, 18, '#e8a83c');
      // Enormous rear fan duct (left) with blades + guard rings.
      c.oval('detail', 'Detail / fan duct', 262, groundY - 470, 148, 148, pal.shade);
      c.oval('detail', 'Detail / fan duct inner', 262, groundY - 470, 122, 122, pal.detail);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        c.shape('accent', 'Accent / fan blade', [
          [262, groundY - 470],
          [262 + Math.cos(a) * 112, groundY - 470 + Math.sin(a) * 112],
          [262 + Math.cos(a + 0.62) * 104, groundY - 470 + Math.sin(a + 0.62) * 104],
        ], pal.accent, 0.9, 0.95);
      }
      c.oval('detail', 'Detail / fan hub', 262, groundY - 470, 34, 34, pal.body);
      for (const rr of [132, 96, 60]) {
        const ring: Pt[] = [];
        for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2; ring.push([262 + Math.cos(a) * rr, groundY - 470 + Math.sin(a) * rr]); }
        c.line('detail', 'Detail / fan guard ring', ring, '#e8e2d4', 6);
      }
      // Twin rudders behind the duct + support struts.
      for (const rx of [128, 196]) {
        c.shape('detail', 'Detail / rudder', [[rx, groundY - 580], [rx + 34, groundY - 580], [rx + 34, groundY - 372], [rx, groundY - 372]], pal.body);
        c.line('accent', 'Accent / rudder stripe', [[rx + 4, groundY - 500], [rx + 30, groundY - 500]], pal.accent, 10);
      }
      c.limb('detail', 'Detail / duct strut', [[330, groundY - 380], [420, groundY - 330]], [28, 24], pal.detail);
      break;
    }
    case 'combineharvester': {
      // Round 18: header reel + auger + grain tank — never a tractor.
      const harvesting = plan.pose === 'flattening' || plan.pose === 'standing';
      const augerRaised = plan.pose === 'raised';
      // Wheat field: stubble behind, standing wheat at the header.
      c.poly('detail', 'Detail / stubble field', [[16, groundY - 6], [984, groundY - 6], [984, groundY + 42], [16, groundY + 42]], '#e3d3ae');
      for (let i = 0; i < 14; i++) {
        const wx = 40 + i * 34;
        c.line('detail', 'Detail / stubble', [[wx, groundY], [wx + 6, groundY - 44]], '#c9a84e', 7);
      }
      for (let i = 0; i < 5; i++) {
        const wx = 884 + i * 22;
        c.limb('detail', 'Detail / wheat stalk', [[wx, groundY], [wx + 8, groundY - 190]], [11, 8], '#d9a83c');
        c.oval('detail', 'Detail / wheat head', wx + 10, groundY - 214, 15, 34, '#e8c84a');
      }
      // Unloading auger angled out over the left side + grain stream.
      // Round 19 auger raised: the pipe swings steep and high,
      // spout clear of the grain pile, lift arc showing the raise.
      if (augerRaised) {
        c.limb('detail', 'Detail / unloading auger', [[470, groundY - 560], [230, groundY - 740], [110, groundY - 726]], [52, 46, 40], pal.shade);
        c.limb('detail', 'Detail / auger spout', [[110, groundY - 726], [104, groundY - 646]], [38, 34], pal.detail);
        c.line('pattern', 'Pattern / auger lift arc', [[150, groundY - 560], [210, groundY - 700], [330, groundY - 760]], '#7fc4d8', 11);
        c.limb('detail', 'Detail / auger strut', [[430, groundY - 520], [300, groundY - 688]], [24, 20], pal.detail);
      } else {
        c.limb('detail', 'Detail / unloading auger', [[470, groundY - 560], [210, groundY - 660], [120, groundY - 620]], [52, 46, 40], pal.shade);
        c.limb('detail', 'Detail / auger spout', [[120, groundY - 620], [116, groundY - 540]], [38, 34], pal.detail);
      }
      if (harvesting) {
        for (let i = 0; i < 6; i++)
          c.oval('pattern', 'Pattern / grain stream', 112 + (i % 3) * 14, groundY - 500 + i * 42, 9, 13, '#e8c84a');
        c.shape('detail', 'Detail / grain pile', [[52, groundY], [92, groundY - 64], [150, groundY - 78], [196, groundY]], '#e8c84a');
      }
      // Main body + grain tank + engine deck.
      c.shape('body', 'Body', [[300, groundY - 520], [760, groundY - 520], [800, groundY - 220], [330, groundY - 220]], pal.body);
      c.poly('accent', 'Accent / body stripe', [[308, groundY - 360], [792, groundY - 360], [798, groundY - 306], [316, groundY - 306]], pal.accent);
      c.shape('body', 'Body / grain tank', [[360, groundY - 520], [400, groundY - 620], [700, groundY - 620], [740, groundY - 520]], pal.shade);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / tank rib', [[440 + i * 80, groundY - 612], [432 + i * 80, groundY - 528]], pal.detail, 9);
      c.oval('accent', 'Accent / beacon', 640, groundY - 652, 20, 18, '#e8a83c');
      // Glass cab high at the front (right), ladder up to it.
      c.shape('body', 'Body / cab', [[660, groundY - 520], [660, groundY - 700], [820, groundY - 700], [884, groundY - 580], [884, groundY - 520]], pal.accent);
      c.poly('windows', 'Windows / cab glass', [[684, groundY - 672], [812, groundY - 672], [860, groundY - 580], [684, groundY - 580]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[716, groundY - 660], [760, groundY - 592]], '#ffffff', 10);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / cab ladder rung', [[636, groundY - 470 + i * 56], [700, groundY - 470 + i * 56]], pal.detail, 10);
      c.limb('detail', 'Detail / exhaust stack', [[356, groundY - 520], [356, groundY - 660]], [26, 22], pal.detail);
      // Feeder house down to the wide cutter header + reel.
      c.shape('body', 'Body / feeder house', [[760, groundY - 300], [884, groundY - 220], [884, groundY - 120], [740, groundY - 180]], pal.shade);
      // Round 19: header WIDER, reel BIGGER (round 18's reel was
      // small against the body and the header read narrow).
      c.shape('detail', 'Detail / header', [[656, groundY - 156], [968, groundY - 156], [986, groundY - 62], [674, groundY - 62]], pal.accent);
      c.line('detail', 'Detail / header beam', [[664, groundY - 156], [972, groundY - 156]], pal.detail, 12);
      for (let i = 0; i < 11; i++)
        c.poly('detail', 'Detail / header tooth', [[686 + i * 28, groundY - 62], [699 + i * 28, groundY - 22], [712 + i * 28, groundY - 62]], pal.detail);
      // Spinning reel: ring, spokes, bats.
      const reelX = 846, reelY = groundY - 244, reelR = 132;
      c.oval('detail', 'Detail / reel ring', reelX, reelY, reelR, reelR, 'none');
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + (harvesting ? 0.5 : 0);
        c.line('detail', 'Detail / reel spoke', [[reelX, reelY], [reelX + Math.cos(a) * (reelR - 4), reelY + Math.sin(a) * (reelR - 4)]], pal.detail, 12);
        c.oval('detail', 'Detail / reel bat', reelX + Math.cos(a) * reelR, reelY + Math.sin(a) * reelR, 19, 19, pal.detail);
      }
      c.oval('detail', 'Detail / reel hub', reelX, reelY, 28, 28, pal.accent);
      if (harvesting)
        c.line('pattern', 'Pattern / reel motion arc', [[reelX - 156, reelY - 70], [reelX - 70, reelY - 158], [reelX + 50, reelY - 166]], '#7fc4d8', 11);
      // Huge front wheel, small rear wheel.
      c.oval('body', 'Body / wheel arch', 640, groundY - 150, 150, 140, pal.shade);
      wheel(640, 132); wheel(392, 78);
      break;
    }
    case 'jetski': {
      // Round 18: hull on water, spray at the stern — never a scooter.
      const jumping = plan.pose === 'jumping';
      const spraying = plan.pose === 'spraying';
      const lift = jumping ? 130 : spraying ? 36 : 0;
      const hy = groundY - lift;
      // Water plane + wake.
      c.shape('detail', 'Detail / water', [[16, groundY - 30], [330, groundY - 52], [680, groundY - 44], [984, groundY - 58], [984, groundY + 44], [16, groundY + 44]], '#7fb8d8');
      c.shape('detail', 'Detail / water shade', [[16, groundY + 2], [420, groundY - 14], [984, groundY], [984, groundY + 44], [16, groundY + 44]], '#5a93b8', 0.9, 0.85);
      for (const [wx, wy, ww] of [[150, -66, 120], [820, -78, 100], [480, -92, 84]] as [number, number, number][])
        c.line('pattern', 'Pattern / ripple', [[wx - ww / 2, groundY + wy], [wx, groundY + wy - 14], [wx + ww / 2, groundY + wy]], '#dceef5', 9);
      // Jet spray bursting from the stern (left).
      for (const [dx, dy, rr] of [[150, -150, 34], [96, -210, 26], [196, -226, 20], [70, -140, 18]] as [number, number, number][])
        c.oval('pattern', 'Pattern / jet spray', dx, hy + dy, rr, rr * 0.72, '#ffffff', 0.95);
      c.line('pattern', 'Pattern / spray arc', [[230, hy - 170], [140, hy - 260], [60, hy - 250]], '#dceef5', 12);
      // Hull: pointed bow right, flat stern left.
      c.shape('body', 'Body / hull', [
        [210, hy - 190], [520, hy - 250], [800, hy - 240], [936, hy - 150],
        [880, hy - 70], [420, hy - 52], [240, hy - 90],
      ], pal.body);
      c.shape('body', 'Body / hull shade', [[240, hy - 90], [420, hy - 52], [880, hy - 70], [820, hy - 116], [360, hy - 126]], pal.shade, 0.9, 0.8);
      c.poly('accent', 'Accent / hull stripe', [[250, hy - 168], [820, hy - 208], [900, hy - 158], [300, hy - 128]], pal.accent, 0.95);
      c.oval('detail', 'Detail / bow splash', 916, hy - 96, 52, 26, '#ffffff', 0.95);
      // Stepped seat + rear deck.
      c.shape('detail', 'Detail / seat', [
        [268, hy - 300], [430, hy - 318], [520, hy - 286], [640, hy - 280],
        [660, hy - 224], [330, hy - 212], [262, hy - 252],
      ], pal.detail);
      c.line('accent', 'Accent / seat stitch', [[300, hy - 282], [480, hy - 292], [620, hy - 262]], pal.accent, 8);
      // Steering column + handlebar + nose cowl.
      c.shape('body', 'Body / nose cowl', [[640, hy - 280], [760, hy - 330], [866, hy - 262], [820, hy - 210], [660, hy - 214]], pal.body);
      c.limb('detail', 'Detail / steering column', [[706, hy - 290], [668, hy - 430]], [36, 30], pal.shade);
      c.limb('detail', 'Detail / handlebar', [[586, hy - 452], [668, hy - 430], [752, hy - 456]], [24, 24, 20], pal.detail);
      c.oval('detail', 'Detail / grip', 582, hy - 454, 28, 16, pal.detail);
      c.oval('detail', 'Detail / grip', 756, hy - 458, 28, 16, pal.detail);
      c.oval('windows', 'Windows / mirror', 640, hy - 500, 38, 28, '#bfe0ea');
      c.limb('detail', 'Detail / mirror stalk', [[664, hy - 438], [642, hy - 486]], [13, 11], pal.detail);
      if (spraying) {
        // Round 19 spraying: a tall rooster-tail fan bursting from
        // the stern jet, droplets and a V wake — spray IS the pose.
        for (let i = 0; i < 5; i++)
          c.line('pattern', 'Pattern / rooster tail', [[236, hy - 150], [140 - i * 16, hy - 300 - i * 34], [52 + i * 26, hy - 380 + i * 22]], '#dceef5', 15 - i);
        for (const [dx, dy, rr] of [[70, -420, 24], [150, -470, 19], [230, -430, 16], [40, -330, 17], [300, -480, 13]] as [number, number, number][])
          c.oval('pattern', 'Pattern / spray droplet', dx, hy + dy, rr, rr * 0.78, '#ffffff', 0.97);
        c.line('pattern', 'Pattern / wake V', [[250, groundY - 40], [90, groundY + 26]], '#dceef5', 12);
        c.line('pattern', 'Pattern / wake V', [[250, groundY - 66], [120, groundY - 118]], '#dceef5', 10);
      }
      if (jumping)
        for (const dy of [-520, -440, -360])
          c.line('pattern', 'Pattern / speed streak', [[60, groundY + dy], [200, groundY + dy]], '#7fc4d8', 11);
      break;
    }
    case 'motorgrader': {
      // Round 17: long frame, mid moldboard, tandem rears —
      // never a bulldozer (blade is mid-frame, wheels not tracks).
      const grading = plan.pose === 'flattening' || plan.pose === 'standing' || plan.pose === 'angled';
      const angled = plan.pose === 'angled';
      // Graded gravel strip under the blade.
      c.poly('detail', 'Detail / graded gravel', [[60, groundY - 4], [760, groundY - 4], [760, groundY + 40], [60, groundY + 40]], '#c9b896');
      for (let i = 0; i < 5; i++)
        c.line('detail', 'Detail / gravel line', [[110 + i * 130, groundY + 16], [190 + i * 130, groundY + 16]], '#a89372', 8);
      // Long main frame beam.
      c.limb('body', 'Body / frame beam', [[170, groundY - 300], [520, groundY - 360], [820, groundY - 330]], [56, 50, 54], pal.body);
      // Front axle leaning + front wheel.
      c.limb('detail', 'Detail / front axle', [[210, groundY - 300], [196, groundY - 110]], [34, 30], pal.detail);
      wheel(196, 82);
      // Moldboard blade slung under the middle, angled.
      c.limb('detail', 'Detail / blade arm', [[470, groundY - 350], [430, groundY - 190]], [30, 26], pal.detail);
      c.limb('detail', 'Detail / blade arm', [[560, groundY - 350], [590, groundY - 190]], [30, 26], pal.detail);
      // Round 18 blade-angled: the moldboard swings steeper,
      // gravel windrows off its low end.
      const drop = angled ? 150 : 80;
      c.shape('detail', 'Detail / moldboard', [[300, groundY - 230 - (angled ? 40 : 0)], [700, groundY - 150], [716, groundY - 52], [316, groundY - 52 - drop]], '#8a9096');
      c.line('accent', 'Accent / moldboard stripe', [[312, groundY - 196 - (angled ? 30 : 0)], [706, groundY - 118]], pal.accent, 16);
      c.line('detail', 'Detail / moldboard edge', [[316, groundY - 52 - drop], [716, groundY - 52]], '#a4b5bd', 13);
      for (let i = 0; i < 4; i++)
        c.line('detail', 'Detail / moldboard rib', [[380 + i * 86, groundY - 206 - (angled ? 34 - i * 8 : 0) + i * 17], [392 + i * 86, groundY - 112 + i * 17]], pal.shade, 9);
      if (angled) {
        c.shape('detail', 'Detail / gravel windrow', [[640, groundY - 8], [716, groundY - 72], [792, groundY - 84], [852, groundY - 8]], '#c9b896');
        c.line('pattern', 'Pattern / angle arc', [[430, groundY - 300], [540, groundY - 340], [650, groundY - 300]], '#7fc4d8', 11);
      }
      if (grading)
        for (const [dx, dy, rr] of [[330, -60, 26], [280, -110, 19], [660, -40, 22]] as [number, number, number][])
          c.oval('pattern', 'Pattern / gravel spray', dx, groundY + dy, rr, rr * 0.7, '#d8cdb2', 0.9);
      // Rear body + cab over tandem wheels.
      c.shape('body', 'Body', [[620, groundY - 470], [920, groundY - 470], [940, groundY - 180], [620, groundY - 180]], pal.body);
      c.poly('accent', 'Accent / body stripe', [[620, groundY - 300], [936, groundY - 300], [938, groundY - 252], [620, groundY - 252]], pal.accent);
      c.shape('body', 'Body / cab', [[648, groundY - 470], [648, groundY - 680], [830, groundY - 680], [884, groundY - 560], [884, groundY - 470]], pal.accent);
      c.poly('windows', 'Windows / cab glass', [[670, groundY - 650], [820, groundY - 650], [858, groundY - 560], [670, groundY - 560]], '#bfe0ea');
      c.line('windows', 'Windows / glass shine', [[700, groundY - 638], [744, groundY - 584]], '#ffffff', 10);
      c.limb('detail', 'Detail / exhaust stack', [[896, groundY - 470], [896, groundY - 640]], [26, 22], pal.detail);
      c.oval('accent', 'Accent / beacon', 742, groundY - 706, 22, 20, '#e8a83c');
      // Ripper teeth at the very back.
      for (let i = 0; i < 3; i++)
        c.shape('detail', 'Detail / ripper tooth', [[930, groundY - 210 + i * 8], [972, groundY - 120 + i * 10], [938, groundY - 108 + i * 10]], pal.detail);
      wheel(712, 88); wheel(868, 88);
      break;
    }
    case 'snowmobile': {
      // Round 17: ski + track + windshield — never a scooter.
      // Round 18: jumping lifts the whole machine off the snow.
      const racing = plan.pose === 'running';
      const jumping = plan.pose === 'jumping';
      const lift = jumping ? 150 : 0;
      const gy = groundY - lift;
      // Snow ground + spray.
      c.shape('detail', 'Detail / snow ground', [[16, groundY - 16], [360, groundY - 40], [700, groundY - 30], [984, groundY - 48], [984, groundY + 44], [16, groundY + 44]], '#eef4f8');
      for (const [dx, dy, rr] of [[150, -50, 30], [96, -96, 22], [220, -120, 17]] as [number, number, number][])
        c.oval('pattern', 'Pattern / snow spray', dx, gy + dy, rr, rr * 0.72, '#ffffff', 0.95);
      // Rear track with lugs.
      c.shape('wheels', 'Wheels / track', [[150, gy - 150], [520, gy - 150], [560, gy - 60], [520, gy - 18], [190, gy - 18], [140, gy - 70]], pal.ink);
      for (let i = 0; i < 6; i++)
        c.line('wheels', 'Wheels / track lug', [[196 + i * 56, gy - 138], [196 + i * 56, gy - 32]], '#5a6b7d', 11);
      c.oval('wheels', 'Wheels / track wheel', 250, gy - 84, 40, 40, '#e8e2d4');
      c.oval('wheels', 'Wheels / track wheel', 440, gy - 84, 40, 40, '#e8e2d4');
      // Tunnel + long stepped seat.
      c.shape('body', 'Body / tunnel', [[170, gy - 210], [560, gy - 210], [560, gy - 140], [170, gy - 140]], pal.shade);
      // Round 18 seat: contoured stepped saddle — raised rear
      // pad, dipped rider pocket, nose tapering to the cowl,
      // shaded underside (round 17 read as a dark slab stack).
      c.shape('detail', 'Detail / seat underside', [
        [186, gy - 252], [330, gy - 238], [470, gy - 226], [548, gy - 204],
        [520, gy - 188], [300, gy - 192], [196, gy - 214],
      ], pal.shade);
      c.shape('detail', 'Detail / seat', [
        [180, gy - 300], [262, gy - 330], [348, gy - 322], [398, gy - 282],
        [478, gy - 274], [548, gy - 238], [552, gy - 206], [470, gy - 218],
        [340, gy - 228], [216, gy - 242], [182, gy - 268],
      ], '#2c3542');
      c.line('accent', 'Accent / seat stitch', [[216, gy - 292], [330, gy - 300], [420, gy - 264], [520, gy - 232]], pal.body, 8);
      c.shape('detail', 'Detail / seat rear pad', [[186, gy - 304], [258, gy - 332], [300, gy - 316], [252, gy - 282], [196, gy - 276]], pal.detail);
      // Nose cowl + headlight.
      c.shape('body', 'Body', [[520, gy - 330], [760, gy - 360], [900, gy - 260], [920, gy - 150], [620, gy - 130], [520, gy - 200]], pal.body);
      c.poly('accent', 'Accent / cowl stripe', [[560, gy - 240], [896, gy - 216], [906, gy - 176], [580, gy - 186]], pal.accent, 0.9);
      c.oval('detail', 'Detail / headlight', 856, gy - 282, 34, 26, '#f6e7c8');
      // Windshield + handlebar.
      c.shape('windows', 'Windows / windshield', [[600, gy - 330], [640, gy - 540], [760, gy - 520], [790, gy - 350]], '#bfe0ea', 0.9, 0.92);
      c.line('windows', 'Windows / glass shine', [[656, gy - 510], [700, gy - 400]], '#ffffff', 11);
      c.limb('detail', 'Detail / handlebar', [[560, gy - 300], [600, gy - 430]], [24, 20], pal.detail);
      c.limb('detail', 'Detail / handlebar grip', [[552, gy - 448], [648, gy - 428]], [22, 22], pal.detail);
      // Front ski on suspension arm.
      c.limb('detail', 'Detail / ski arm', [[760, gy - 220], [820, gy - 90]], [30, 26], pal.detail);
      c.shape('detail', 'Detail / ski', [[700, gy - 44], [930, gy - 44], [972, gy - 96], [940, gy - 108], [892, gy - 66], [716, gy - 66]], pal.accent);
      c.line('detail', 'Detail / ski runner', [[716, gy - 34], [936, gy - 34]], pal.detail, 9);
      if (racing || jumping)
        for (const dy of [-460, -380, -300])
          c.line('pattern', 'Pattern / speed streak', [[50, gy + dy], [190, gy + dy]], '#7fc4d8', 11);
      if (jumping) {
        // Snow bursting off the track + a launch mound below.
        c.shape('detail', 'Detail / launch mound', [[560, groundY - 6], [700, groundY - 96], [830, groundY - 104], [940, groundY - 6]], '#eef4f8');
        for (const [dx, dy, rr] of [[210, -60, 30], [140, -130, 24], [300, -110, 19]] as [number, number, number][])
          c.oval('pattern', 'Pattern / snow burst', dx, gy + dy, rr, rr * 0.72, '#ffffff', 0.95);
      }
      break;
    }
    case 'hotdogcart': {
      // Cart body, glass case, striped umbrella, giant hot dog sign.
      c.limb('detail', 'Detail / push handle', [[806, groundY - 330], [902, groundY - 286]], [26, 22], pal.detail);
      c.limb('detail', 'Detail / leg', [[760, groundY - 180], [796, groundY - 16]], [28, 24], pal.detail);
      c.shape('body', 'Body', [
        [170, groundY - 420], [790, groundY - 420], [790, groundY - 170], [170, groundY - 170],
      ], pal.body);
      c.poly('accent', 'Accent / cart stripe', [[170, groundY - 252], [790, groundY - 252], [790, groundY - 206], [170, groundY - 206]], pal.accent);
      c.shape('detail', 'Detail / counter', [[150, groundY - 452], [810, groundY - 452], [810, groundY - 420], [150, groundY - 420]], pal.detail);
      // Glass case with hot dogs inside.
      c.poly('windows', 'Windows / glass case', [[230, groundY - 620], [560, groundY - 620], [560, groundY - 452], [230, groundY - 452]], '#bfe0ea', 0.92);
      for (let i = 0; i < 3; i++) {
        const hy = groundY - 566 + i * 46;
        c.limb('accent', 'Accent / bun', [[268, hy], [522, hy]], [30, 30], '#e8c98a');
        c.limb('detail', 'Detail / sausage', [[282, hy - 8], [508, hy - 8]], [17, 17], '#b3543d');
        c.line('accent', 'Accent / mustard', [[300, hy - 14], [360, hy - 2], [420, hy - 14], [480, hy - 2]], '#e8c84a', 7);
      }
      c.line('windows', 'Windows / glass shine', [[290, groundY - 600], [380, groundY - 472]], '#ffffff', 13);
      c.line('detail', 'Detail / case frame', [[230, groundY - 620], [560, groundY - 620]], pal.detail, 12);
      // Umbrella pole + striped canopy.
      c.limb('detail', 'Detail / umbrella pole', [[640, groundY - 452], [640, groundY - 760]], [20, 17], pal.detail);
      c.shape('accent', 'Accent / umbrella', [
        [330, groundY - 700], [420, groundY - 806], [640, groundY - 842], [860, groundY - 806],
        [950, groundY - 700], [850, groundY - 664], [740, groundY - 700], [640, groundY - 664],
        [540, groundY - 700], [430, groundY - 664],
      ], pal.body);
      for (const ux of [480, 640, 800])
        c.shape('accent', 'Accent / umbrella stripe', [
          [ux - 52, groundY - 676], [ux, groundY - 836], [ux + 52, groundY - 676], [ux, groundY - 700],
        ], pal.accent, 0.9, 0.95);
      c.oval('detail', 'Detail / umbrella tip', 640, groundY - 856, 16, 22, pal.detail);
      // Giant hot dog sign on the counter end.
      c.limb('accent', 'Accent / sign bun', [[606, groundY - 560], [760, groundY - 596]], [52, 52], '#e8c98a');
      c.limb('detail', 'Detail / sign sausage', [[620, groundY - 576], [746, groundY - 610]], [30, 30], '#b3543d');
      c.line('accent', 'Accent / sign mustard', [[640, groundY - 588], [682, groundY - 568], [724, groundY - 596]], '#e8c84a', 9);
      // Big spoked wheels.
      for (const wx of [300, 660]) {
        c.oval('wheels', 'Wheels / tire', wx, groundY - 104, 104, 104, pal.ink);
        c.oval('wheels', 'Wheels / rim', wx, groundY - 104, 84, 84, pal.accent);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          c.line('wheels', 'Wheels / spoke', [[wx, groundY - 104], [wx + Math.cos(a) * 78, groundY - 104 + Math.sin(a) * 78]], pal.detail, 10);
        }
        c.oval('wheels', 'Wheels / hub', wx, groundY - 104, 24, 24, pal.detail);
      }
      break;
    }
  }
  if (c.plan.accessory) {
    // Anchor the accessory on the vehicle part it belongs to:
    // scooter handlebar, tractor cab glass, ambulance siren bar.
    // Round 5: glasses sit on the glass, not centred on the frame.
    const anchor = spec.kind === 'scooter' ? { top: groundY - 548, x: 724, mid: groundY - 452, half: 150 }
      : spec.kind === 'ambulance' ? { top: groundY - 540, x: 430, mid: groundY - 380, half: 260 }
      : spec.kind === 'tractor' ? { top: groundY - 606, x: 358, mid: groundY - 425, half: 170 }
      : spec.kind === 'firetruck' ? { top: groundY - 560, x: 384, mid: groundY - 380, half: 260 }
      : spec.kind === 'policecar' ? { top: groundY - 540, x: 517, mid: groundY - 392, half: 240 }
      : spec.kind === 'icecreamvan' ? { top: groundY - 648, x: 560, mid: groundY - 360, half: 175 }
      : spec.kind === 'cementmixer' ? { top: groundY - 580, x: 420, mid: groundY - 380, half: 240 }
      : spec.kind === 'excavator' ? { top: groundY - 478, x: 416, mid: groundY - 373, half: 170 }
      : spec.kind === 'hotdogcart' ? { top: groundY - 856, x: 640, mid: groundY - 536, half: 220 }
      : spec.kind === 'garbagetruck' ? { top: groundY - 560, x: 404, mid: groundY - 360, half: 220 }
      : spec.kind === 'cranetruck' ? { top: groundY - 640, x: 688, mid: groundY - 360, half: 150 }
      : spec.kind === 'forklift' ? { top: groundY - 620, x: 420, mid: groundY - 420, half: 190 }
      : spec.kind === 'bulldozer' ? { top: groundY - 552, x: 446, mid: groundY - 430, half: 170 }
      : spec.kind === 'roadroller' ? { top: groundY - 612, x: 309, mid: groundY - 500, half: 150 }
      : spec.kind === 'airship' ? { top: groundY - 736, x: 560, mid: groundY - 520, half: 260 }
      : spec.kind === 'snowplow' ? { top: groundY - 552, x: 530, mid: groundY - 430, half: 170 }
      : spec.kind === 'cablecar' ? { top: 436, x: 430, mid: 600, half: 180 }
      : spec.kind === 'dumptruck' ? { top: groundY - 612, x: 332, mid: groundY - 380, half: 200 }
      : spec.kind === 'towtruck' ? { top: groundY - 560, x: 776, mid: groundY - 380, half: 170 }
      : spec.kind === 'concretepump' ? { top: groundY - 520, x: 586, mid: groundY - 380, half: 160 }
      : spec.kind === 'bumpercar' ? { top: groundY - 500, x: 372, mid: groundY - 360, half: 200 }
      : spec.kind === 'asphaltpaver' ? { top: groundY - 712, x: 536, mid: groundY - 430, half: 170 }
      : spec.kind === 'gokart' ? { top: groundY - 520, x: 364, mid: groundY - 360, half: 180 }
      : spec.kind === 'snowgroomer' ? { top: groundY - 664, x: 692, mid: groundY - 470, half: 170 }
      : spec.kind === 'hovercraft' ? { top: groundY - 548, x: 552, mid: groundY - 430, half: 190 }
      : spec.kind === 'combineharvester' ? { top: groundY - 700, x: 770, mid: groundY - 430, half: 190 }
      : spec.kind === 'jetski' ? { top: groundY - 500, x: 668, mid: groundY - 300, half: 190 }
      : spec.kind === 'motorgrader' ? { top: groundY - 706, x: 742, mid: groundY - 430, half: 170 }
      : spec.kind === 'snowmobile' ? { top: groundY - 540, x: 700, mid: groundY - 360, half: 180 }
      : { top: groundY - 470, x: 500, mid: groundY - 300, half: 300 };
    drawThingAccessory(c, anchor.top, anchor.mid, anchor.half, anchor.x);
  }
}

/* ------------------------------------------------------------------ */
/* Plan -> VectorForge direction, self-critique, shared-model format.  */
/* ------------------------------------------------------------------ */

/** Brain repair step: if the decomposition overshoots the safe frame
 * (peacock fan, flamingo neck, lion mane), scale the whole drawing
 * into 40..960 instead of clipping a part off. Proportions inside
 * the drawing are preserved exactly. */
function fitCommandsToFrame(c: BrainCanvas) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const cmd of c.commands) {
    if (cmd.kind !== 'path') continue;
    for (const n of cmd.path.nodes) {
      minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y);
    }
  }
  if (!Number.isFinite(minX)) return;
  const lo = 40, hi = 960;
  if (minX >= lo && maxX <= hi && minY >= lo && maxY <= hi) return;
  const scale = Math.min((hi - lo) / (maxX - minX), (hi - lo) / (maxY - minY), 1);
  const tx = (lo + hi) / 2 - scale * (minX + maxX) / 2;
  const ty = hi - scale * maxY; // keep feet on the ground side
  const pt = (p: Pt): Pt => [Math.round((p[0] * scale + tx) * 100) / 100, Math.round((p[1] * scale + ty) * 100) / 100];
  for (const cmd of c.commands) {
    if (cmd.kind !== 'path') continue;
    cmd.path.nodes = cmd.path.nodes.map(n => {
      const [x, y] = pt([n.x, n.y]);
      return { x, y, ...(n.in ? { in: pt(n.in) } : {}), ...(n.out ? { out: pt(n.out) } : {}) };
    });
    if (cmd.path.width) cmd.path.width = Math.round(cmd.path.width * scale * 100) / 100;
  }
}

export function drawVectorForgeBrainPlan(plan: VectorForgeBrainPlan): VectorDrawingDirection {
  const c = new BrainCanvas(plan);
  if (plan.family === 'quadruped') drawQuadruped(c, QUADRUPEDS[plan.subject]);
  else if (plan.family === 'bird') drawBird(c, BIRDS[plan.subject]);
  else if (plan.family === 'aquatic') drawAquatic(c, AQUATIC[plan.subject]);
  else if (plan.family === 'object') drawObject(c, OBJECTS[plan.subject]);
  else if (plan.family === 'insect') drawInsect(c, INSECTS[plan.subject]);
  else if (plan.family === 'vehicle') drawVehicle(c, VEHICLES[plan.subject]);
  else drawPlantFood(c, PLANT_FOOD[plan.subject]);

  fitCommandsToFrame(c);
  const drawnNames = c.commands.map(cmd => cmd.kind === 'path' ? cmd.path.name : cmd.name);
  const parts: VectorPartDirection[] = plan.parts
    .filter(part => drawnNames.some(n => n === part.name || n.startsWith(part.name + ' / ')))
    .map(part => ({
    id: part.id, name: part.name, role: part.role, zIndex: part.zIndex,
    palette: [plan.palette.body, plan.palette.shade, plan.palette.light, plan.palette.accent],
    animation: part.id === 'ground-shadow'
      ? { kind: 'fade', durationSec: 0.4 }
      : part.id === 'head'
        ? { kind: 'pop', delaySec: 0.18, durationSec: 0.5, easing: 'spring', loop: 'bob' }
        : part.id === 'tail'
          ? { kind: 'sway', delaySec: 0.3, durationSec: 0.6, loop: 'sway' }
          : { kind: 'rise', delaySec: 0.08 * part.zIndex, durationSec: 0.55, easing: 'ease-out' },
  }));
  const title = plan.subject[0].toUpperCase() + plan.subject.slice(1) + ' illustration';
  return {
    version: 1, title,
    description: `${plan.prompt} — VectorForge brain: ${plan.family} decomposition, ${plan.pose}, ${plan.mood}. ${plan.proportions}`,
    commands: c.commands, parts,
    palette: [plan.palette.body, plan.palette.shade, plan.palette.light, plan.palette.accent, plan.palette.detail],
    requirements: {
      // Required colours are the colours actually painted on that part,
      // read back from the drawing so the contract can verify them.
      parts: plan.parts.filter(p => p.role !== 'shadow').map(p => {
        const colors = new Set<string>();
        for (const cmd of c.commands) {
          if (cmd.kind !== 'path') continue;
          if (cmd.path.name !== p.name && !cmd.path.name.startsWith(p.name + ' / ')) continue;
          if (/^#[\da-f]{6}$/i.test(cmd.path.fill)) colors.add(cmd.path.fill.toLowerCase());
          if (cmd.path.width > 0 && /^#[\da-f]{6}$/i.test(cmd.path.stroke)) colors.add(cmd.path.stroke.toLowerCase());
        }
        return { name: p.name, colors: [...colors].slice(0, 8) };
      }).filter(p => p.colors.length).slice(0, 20),
    },
  };
}

/** Prompt -> drawing direction through the brain. Throws honestly on
 * subjects the brain does not know; never substitutes. */
export function planVectorForgeBrainPrompt(prompt: string): VectorDrawingDirection {
  return drawVectorForgeBrainPlan(planVectorForgeBrain(prompt));
}

export interface BrainCritique { ok: boolean; issues: string[]; pathCount: number; partCount: number }

/** Self-check the brain runs on its own drawing before handing it over:
 * named parts present, geometry inside the frame, ground contact,
 * palette contrast between body and accent. */
export function critiqueVectorForgeBrain(direction: VectorDrawingDirection): BrainCritique {
  const issues: string[] = [];
  const names = direction.commands.map(cmd => cmd.kind === 'path' ? cmd.path.name : cmd.name);
  for (const part of direction.parts ?? [])
    if (!names.some(n => n === part.name || n.startsWith(part.name + ' / ')))
      issues.push(`Part "${part.name}" was planned but not drawn.`);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const cmd of direction.commands) {
    const nodes = cmd.kind === 'path' ? cmd.path.nodes : [];
    for (const n of nodes) {
      minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y);
    }
  }
  if (minX < 8 || maxX > 992 || minY < 8 || maxY > 992)
    issues.push(`Drawing leaves the safe frame (${Math.round(minX)}..${Math.round(maxX)} x ${Math.round(minY)}..${Math.round(maxY)}).`);
  if (maxY < GROUND - 60) issues.push('Subject floats: nothing reaches the ground line.');
  if (direction.commands.length < 7) issues.push('Too few parts: reads as a symbol, not an illustration.');
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const palette = direction.palette ?? [];
  const hue = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max === min) return 0;
    const d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return h * 60 < 0 ? h * 60 + 360 : h * 60;
  };
  if (palette.length >= 4 && Math.abs(lum(palette[0]) - lum(palette[3])) < 0.08) {
    const dh = Math.abs(hue(palette[0]) - hue(palette[3]));
    if (Math.min(dh, 360 - dh) < 40)
      issues.push('Body and accent are too close in tone and hue; the accent moment will not read.');
  }
  return { ok: issues.length === 0, issues, pathCount: direction.commands.length, partCount: direction.parts?.length ?? 0 };
}

/* ---- Shared Qwen3 4B plan format ---------------------------------- */
/**
 * The same single Qwen3 4B that plans PulseCut scenes can plan a
 * VectorForge illustration: it decides subject reading, pose, mood,
 * accessory and palette; the brain's geometry executes the plan.
 * Validation repairs a model plan instead of trusting it: unknown
 * subjects, invented parts and bad colours fall back to the rule
 * brain, so a weak model answer can never produce a worse drawing
 * than no model at all.
 */
export const VECTOR_FORGE_BRAIN_MODEL_PROMPT = `You are VectorForge's illustration brain inside Kinocraft. Read the drawing prompt and return JSON only:
{"subject":"one subject word","pose":"standing|sitting|running|sleeping|jumping|flying|swimming|alert|digging|climbing|yawning","mood":"happy|calm|sad|sleepy","accessory":"collar|scarf|bow|bandana|glasses|sunglasses|necklace|null","palette":{"body":"#rrggbb","accent":"#rrggbb"},"parts":["body","head","tail","legs","markings"]}
Think like an illustrator: decompose the subject into its real parts with correct proportions, choose a flat explainer palette (solid fills, one shade tone, one accent), never realistic, never text. Only name parts the subject truly has.`;

export const VECTOR_FORGE_BRAIN_PLAN_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['subject', 'pose', 'mood', 'palette', 'parts'],
  properties: {
    subject: { type: 'string', minLength: 1, maxLength: 40 },
    pose: { type: 'string', enum: ['standing', 'sitting', 'running', 'sleeping', 'jumping', 'flying', 'swimming', 'alert', 'chest-beating', 'digging', 'climbing', 'yawning', 'raised', 'rotating', 'tongue-out', 'kneeling', 'stitching', 'ejecting', 'pronking', 'glissando', 'stretched', 'open', 'growing'] },
    mood: { type: 'string', enum: ['happy', 'calm', 'sad', 'sleepy'] },
    accessory: { type: ['string', 'null'], enum: ['collar', 'scarf', 'bow', 'bandana', 'glasses', 'sunglasses', 'necklace', null] },
    palette: {
      type: 'object', additionalProperties: false, required: ['body', 'accent'],
      properties: {
        body: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        accent: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
      },
    },
    parts: { type: 'array', minItems: 3, maxItems: 12, items: { type: 'string', maxLength: 40 } },
  },
} as const;

export interface VectorForgeModelPlan {
  subject: string; pose: BrainPose; mood: BrainMood;
  accessory?: string; palette: { body: string; accent: string }; parts: string[];
}

/** Validate/repair a shared-model plan against the prompt. Returns a
 * brain plan ready to draw; anything invented or malformed is replaced
 * by the rule brain's reading of the same prompt. */
export function repairVectorForgeModelPlan(raw: unknown, prompt: string): VectorForgeBrainPlan {
  const fallback = planVectorForgeBrain(prompt);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
  const m = raw as Record<string, unknown>;
  // The model may not change the subject: the prompt is the authority.
  const modelSubject = typeof m.subject === 'string'
    ? vectorForgeBrainSubject(m.subject)?.subject : undefined;
  if (modelSubject !== fallback.subject) return fallback;
  const poses: BrainPose[] = ['standing', 'sitting', 'running', 'sleeping', 'jumping', 'flying', 'swimming', 'alert', 'chest-beating', 'digging', 'climbing', 'yawning', 'raised', 'rotating', 'tongue-out', 'kneeling', 'stitching', 'ejecting', 'pronking', 'glissando', 'stretched', 'open', 'growing'];
  const moods: BrainMood[] = ['happy', 'calm', 'sad', 'sleepy'];
  const pose = poses.includes(m.pose as BrainPose) ? m.pose as BrainPose : fallback.pose;
  const mood = moods.includes(m.mood as BrainMood) ? m.mood as BrainMood : fallback.mood;
  const accessory = typeof m.accessory === 'string' && (ACCESSORIES as readonly string[]).includes(m.accessory)
    ? m.accessory : fallback.accessory;
  const pal = (m.palette && typeof m.palette === 'object' && !Array.isArray(m.palette))
    ? m.palette as Record<string, unknown> : {};
  const body = typeof pal.body === 'string' && HEX.test(pal.body) ? pal.body.toLowerCase() : fallback.palette.body;
  const accent = typeof pal.accent === 'string' && HEX.test(pal.accent) ? pal.accent.toLowerCase() : fallback.palette.accent;
  const palette = paletteFrom(body, accent, fallback.palette.detail);
  if (fallback.subject === 'panda' && body === fallback.palette.body) { palette.shade = '#353d4d'; palette.light = '#ffffff'; }
  return {
    ...fallback, pose, mood, palette,
    ...(accessory ? { accessory } : {}),
    parts: partPlanFor(fallback.subject, fallback.family, accessory),
  };
}
