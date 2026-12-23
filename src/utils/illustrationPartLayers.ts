/** Multi-layer part movement with joint pivots (owner 2026-12-23).
 *
 * Appendage/detail paths become their own sublayers so a hero is not
 * one flat card: arms swing from the shoulder, legs from the hip,
 * heads nod from the neck, wings/tails from their root, paper boats
 * bob on the water, rain falls as its own plane.
 *
 * Grouping is by OWNER + part + side ("Farmer arm left",
 * "Child one arm right", "Boat two"): both arms of two people must
 * never share one layer, or they would rotate as one rigid piece
 * around the frame centre. Sleeve/hand/foot/trouser paths travel
 * with their limb; hair/ear/eye/beard travel with the head.
 *
 * Each part carries its pivot: the part node nearest the body
 * centroid — the shoulder/hip/neck/root joint — in canvas coords.
 * The element builder compensates rotation about that joint instead
 * of the frame centre.
 *
 * Budget: at most eight part groups (limbs and heads first); overflow
 * paths stay in the static body in original order — no geometry is
 * lost, duplicated or fabricated. */
const PART_RX = /\b(tail|fin|flipper|wing|arm|leg|head|hair|sail|mast|flag|smoke|flame|tentacle|ear|beak|trunk|branch|leaf|glow|lure|propeller|wheel|scarf|dress hem|funnel|chimney|hose|tank|mask|jaw|claw|antenna)\b/i;
const LIMB_RX = /^(.+?)\s+(arm|leg|sleeve|hand|foot|trouser(?:\s+(?:crease|cuff|knee fold))?)\s+(left|right)\b/i;
const HEAD_RX = /^(.+?)\s+(head|hair|ear|eye|beard|cheek|brow|nose|mouth|beak)\b/i;

function partKey(name: string): string | null {
  const boat = /^boat\s+(one|two|three|four|\d+)\b/i.exec(name);
  if (boat) return `boat ${boat[1].toLowerCase()}`;
  if (/\brain\s+(streak|drop)\b/i.test(name)) return 'rain';
  const limb = LIMB_RX.exec(name);
  if (limb) {
    const kind = /^(arm|sleeve|hand)$/i.test(limb[2]) ? 'arm' : 'leg';
    return `${limb[1].toLowerCase()} ${kind} ${limb[3].toLowerCase()}`;
  }
  const head = HEAD_RX.exec(name);
  if (head && !/\b(boat|well|canal|paddy|cooking|hut|tree|cloud)\b/i.test(head[1])) {
    return `${head[1].toLowerCase()} head`;
  }
  const m = PART_RX.exec(name);
  if (!m) return null;
  const part = m[1].toLowerCase();
  // Owner words before the part distinguish instances ("Boat one",
  // "Butterfly upper wing left", "Digger one arm right spade" is a
  // limb above); a trailing side/number distinguishes pairs.
  const before = name.slice(0, m.index).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const after = name.slice(m.index + m[1].length).trim().toLowerCase();
  const side = /^(left|right|one|two|three|four)\b/.exec(after)?.[1] ?? '';
  const owner = before.slice(-2).join(' ');
  return [owner, part, side].filter(Boolean).join(' ');
}

interface PtLike { x: number; y: number }
function pivotFor<T extends { name: string; nodes?: PtLike[] }>(paths: T[], body: T[], part = ''): PtLike | null {
  // Joint = part node nearest the OWNER's torso, not the whole scene
  // centroid (a pond or field would pull the pivot to the hand).
  const owner = part.replace(/\s+(arm|leg)\s+(left|right)$/, '').replace(/\s+head$/, '');
  const ownerBody = owner && owner !== part
    ? body.filter((p) => p.name.toLowerCase().startsWith(`${owner} `))
    : [];
  const bodyNodes = (ownerBody.length ? ownerBody : body).flatMap((p) => p.nodes ?? []);
  const partNodes = paths.flatMap((p) => p.nodes ?? []);
  if (!bodyNodes.length || !partNodes.length) return null;
  const cx = bodyNodes.reduce((a, n) => a + n.x, 0) / bodyNodes.length;
  const cy = bodyNodes.reduce((a, n) => a + n.y, 0) / bodyNodes.length;
  let best = partNodes[0], bestD = Infinity;
  for (const n of partNodes) {
    const d = (n.x - cx) ** 2 + (n.y - cy) ** 2;
    if (d < bestD) { bestD = d; best = n; }
  }
  return { x: best.x, y: best.y };
}

export interface IllustrationPart<T> {
  name: string;
  paths: T[];
  part: string;
  pivot: PtLike | null;
}

export function splitAnimatedIllustrationParts<T extends { name: string; nodes?: PtLike[] }>(
  layer: { name: string; paths: T[] },
): IllustrationPart<T>[] {
  const unsplit: IllustrationPart<T>[] = [{ name: layer.name, paths: layer.paths, part: '', pivot: null }];
  if (/relation/i.test(layer.name) || layer.paths.length < 4) return unsplit;
  if (/place background|midground|foreground/i.test(layer.name)) {
    // Atmosphere (bubbles/motes/rain/snow/leaves/stars) is its own
    // independently moving layer, not baked into the place plane.
    const atm = layer.paths.filter(pth => /bubble|mote|marine snow|plankton|rain|snow|leaf drift|star|sediment|caustic|particle/i.test(pth.name));
    if (atm.length >= 3 && atm.length < layer.paths.length) {
      return [
        { name: layer.name, paths: layer.paths.filter(pth => !atm.includes(pth)), part: '', pivot: null },
        { name: `${layer.name} / atmosphere`, paths: atm, part: 'atmosphere', pivot: null },
      ];
    }
    return unsplit;
  }
  const groups = new Map<string, T[]>();
  for (const path of layer.paths) {
    const key = partKey(path.name);
    if (!key) continue;
    const members = groups.get(key);
    if (members) members.push(path);
    else groups.set(key, [path]);
  }
  if (!groups.size) return unsplit;
  // Limbs and heads animate first; decorative parts fill the budget.
  const priority = (key: string) => (/\b(arm|leg)\b/.test(key) ? 0 : /\b(head|flame|smoke|boat|rain)\b/.test(key) ? 1 : 2);
  const chosen = [...groups.keys()]
    .sort((a, b) => priority(a) - priority(b))
    .slice(0, 8);
  const chosenSet = new Set(chosen);
  const body = layer.paths.filter((path) => {
    const key = partKey(path.name);
    return !key || !chosenSet.has(key);
  });
  if (!body.length) return unsplit;
  // Keep the original discovery order among chosen groups.
  const ordered = [...groups.keys()].filter((key) => chosenSet.has(key));
  return [
    { name: layer.name, paths: body, part: '', pivot: null },
    ...ordered.map((part) => ({
      name: `${layer.name} / part ${part}`,
      paths: groups.get(part)!,
      part,
      pivot: pivotFor(groups.get(part)!, body, part),
    })),
  ];
}
