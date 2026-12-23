/** Only animate up to four distinct appendage/detail groups, but never lose
 * any remaining geometry. Overflow paths remain in the static body in
 * their original order (no fabricated or duplicated geometry). */
const PART_RX = /\b(tail|fin|wing|arm|leg|head|hair|sail|flag|smoke|flame|tentacle|ear|beak|trunk|branch|glow|lure|propeller|wheel|scarf|dress hem)\b/i;
export function splitAnimatedIllustrationParts<T extends {name: string}>(layer: {name:string;paths:T[]}) {
  const unsplit = [{name:layer.name,paths:layer.paths,part:''}];
  if (/place background|midground|foreground|relation/i.test(layer.name) || layer.paths.length < 4) return unsplit;
  const selected = new Map<string,T[]>();
  const body:T[]=[];
  for(const path of layer.paths) {
    const key=PART_RX.exec(path.name)?.[1].toLowerCase();
    if(!key || (!selected.has(key) && selected.size>=4)) body.push(path);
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
