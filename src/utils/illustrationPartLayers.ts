/** Only animate up to six distinct appendage/detail groups, but never lose
 * any remaining geometry. Overflow paths remain in the static body in
 * their original order (no fabricated or duplicated geometry). */
const PART_RX = /\b(tail|fin|flipper|wing|arm|leg|head|hair|sail|mast|flag|smoke|flame|tentacle|ear|beak|trunk|branch|leaf|glow|lure|propeller|wheel|scarf|dress hem|funnel|chimney|hose|tank|mask|jaw|claw|antenna)\b/i;
export function splitAnimatedIllustrationParts<T extends {name: string}>(layer: {name:string;paths:T[]}) {
  const unsplit = [{name:layer.name,paths:layer.paths,part:''}];
  if (/relation/i.test(layer.name) || layer.paths.length < 4) return unsplit;
  if (/place background|midground|foreground/i.test(layer.name)) {
    // Atmosphere (bubbles/motes/rain/snow/leaves/stars) is its own
    // independently moving layer, not baked into the place plane.
    const atm = layer.paths.filter(pth => /bubble|mote|marine snow|plankton|rain|snow|leaf drift|star|sediment|caustic|particle/i.test(pth.name));
    if (atm.length >= 3 && atm.length < layer.paths.length) {
      return [
        {name:layer.name,paths:layer.paths.filter(pth=>!atm.includes(pth)),part:''},
        {name:`${layer.name} / atmosphere`,paths:atm,part:'atmosphere'},
      ];
    }
    return unsplit;
  }
  const selected = new Map<string,T[]>();
  const body:T[]=[];
  for(const path of layer.paths) {
    const key=PART_RX.exec(path.name)?.[1].toLowerCase();
    if(!key || (!selected.has(key) && selected.size>=6)) body.push(path);
    else {
      const members=selected.get(key);
      if(members)members.push(path);
      else selected.set(key,[path]);
    }
  }
  if(!selected.size || !body.length) return unsplit;
  return [
    {name:layer.name,paths:body,part:''},
    ...[...selected.entries()].map(([part,paths])=>({name:`${layer.name} / part ${part}`,paths,part})),
  ];
}
