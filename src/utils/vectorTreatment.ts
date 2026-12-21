export const VECTOR_TREATMENTS = {
  clean:{label:'Clean editorial',instruction:'Build a strong flat silhouette, generous negative space, sparse purposeful detail, and a restrained 3–5 color palette.'},
  dimensional:{label:'Dimensional illustration',instruction:'Build a layered illustration using a clear light direction, overlapping silhouettes and separate editable highlights and shadows. Use gradients sparingly.'},
  technical:{label:'Technical illustration',instruction:'Use precise relationships, consistent line weights, clear part separation and spare geometric construction, without decorative noise.'},
  ornamental:{label:'Decorative illustration',instruction:'Use rhythmic outlines, varied curving details, and consistent ornamental motifs. Keep the subject readable and the composition balanced.'},
} as const;
export type VectorTreatment=keyof typeof VECTOR_TREATMENTS;
export const alternateTreatment = (primary:VectorTreatment):VectorTreatment => primary==='dimensional'?'clean':'dimensional';

export function treatedVectorPrompt(prompt:string,treatment:VectorTreatment):string {
  const subject=prompt.trim();
  const chosen=VECTOR_TREATMENTS[treatment];
  if(!subject||subject.length>3000||!chosen)throw new Error('Enter a description and pick a drawing treatment.');
  // Preserve the complete user's subject inside the existing local-model prompt budget.
  const styled=`Design treatment: ${chosen.label}. ${chosen.instruction}\nKeep the subject and all required features in this brief:\n${subject}`;
  return styled.length<=3000?styled:subject;
}
