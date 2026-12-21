import type {VectorGraphic} from './vectorForge';
import {visibleVectorPaint} from './vectorPaintExtent';
import {vectorArtworkSwatches} from './vectorRecolor';
import {vectorStrokeVisible} from './vectorStroke';

export const VECTOR_BRIEF_INTENTS={
 standalone:{label:'Standalone asset',instruction:'Build one recognizable subject that can be placed over varied scenes. Keep intentional margins, separate its main forms and accents, and avoid incidental scenery.'},
 diagram:{label:'Explainer diagram',instruction:'Organize a clear reading order around the described relationships. Give each meaningful part a distinct editable path and purposeful spacing; only add connectors when they clarify a specified relationship.'},
 scene:{label:'Full illustration',instruction:'Compose foreground and context around the main subject, using larger shapes to establish depth and a clear focus. Only add supporting objects requested by the description.'},
} as const;
export const VECTOR_BRIEF_BACKGROUNDS={
 transparent:{label:'Transparent',instruction:'Leave negative space transparent. Do not draw a solid backdrop, framing rectangle, or enclosing badge unless that shape is the actual subject.'},
 intentional:{label:'Draw a background',instruction:'Create a deliberate backdrop that supports the described subject. Keep its main surfaces behind the subject as separate editable paths, not merged with the foreground.'},
} as const;
export const VECTOR_BRIEF_LABELS={
 none:{label:'No labels',instruction:'Do not add visible characters, letter-like decoration or decorative blank caption cards. Use concise path names for editing.'},
 room:{label:'Leave room for labels',instruction:'Reserve clear negative space near parts that need labels later. Give those editable paths descriptive names. Do not draw any letters or numerals, and do not insert placeholder boxes unless the user requests them.'},
} as const;
export type VectorDesignBrief={
 intent:keyof typeof VECTOR_BRIEF_INTENTS;
 background:keyof typeof VECTOR_BRIEF_BACKGROUNDS;
 labels:keyof typeof VECTOR_BRIEF_LABELS;
 palette?:readonly string[];
};
export const DEFAULT_VECTOR_DESIGN_BRIEF:VectorDesignBrief={intent:'standalone',background:'transparent',labels:'none'};

const MAX_REFERENCE_COLORS=6;
function validatedPalette(input:VectorDesignBrief['palette']):readonly string[]|undefined{
 if(input===undefined)return;
 if(!Array.isArray(input)||input.length>MAX_REFERENCE_COLORS||input.some(hex=>typeof hex!=='string'||!/^#[a-f0-9]{6}$/i.test(hex)))
  throw Error('Use up to six six-digit reference colors.');
 const unique=[...new Set(input.map(hex=>hex.toLowerCase()))];
 return unique.length?Object.freeze(unique):undefined;
}

export function freezeVectorDesignBrief(brief:VectorDesignBrief):Readonly<VectorDesignBrief>{
 return Object.freeze({...brief,palette:validatedPalette(brief.palette)});
}

/** Read only visible authored paints; no path names, coordinates or source art enter the brief. */
export function vectorGenerationReferenceColors(graphic:VectorGraphic|undefined):readonly string[]{
 if(!graphic)return [];
 const paths=graphic.paths.filter(visibleVectorPaint).map(path=>({
  ...path,fill:path.closed&&!path.gradient?path.fill:'none',
  stroke:vectorStrokeVisible(path)?path.stroke:'none',
  paintStack:path.paintStack?.filter(entry=>entry.enabled!==false&&(entry.kind==='stroke'
    ?vectorStrokeVisible(entry):path.closed&&(entry.opacity??1)>0)),
 }));
 return vectorArtworkSwatches({paths}).slice(0,MAX_REFERENCE_COLORS).map(swatch=>swatch.color);
}

export function vectorDesignBriefInstruction(brief:VectorDesignBrief):string{
 if(!Object.hasOwn(VECTOR_BRIEF_INTENTS,brief.intent)||!Object.hasOwn(VECTOR_BRIEF_BACKGROUNDS,brief.background)||!Object.hasOwn(VECTOR_BRIEF_LABELS,brief.labels))
  throw Error('Choose supported design brief options.');
 const palette=validatedPalette(brief.palette);
 return [
  'Apply these layout constraints without replacing the user-provided subject or the chosen drawing treatment.',
  VECTOR_BRIEF_INTENTS[brief.intent].instruction,VECTOR_BRIEF_BACKGROUNDS[brief.background].instruction,VECTOR_BRIEF_LABELS[brief.labels].instruction,
  ...(palette?['Use these reference swatches as the primary palette: '+palette.join(', ')+
   '. Use the colors to separate important forms, with lighter or darker variants as needed for contrast. Do not add shapes just to use every swatch.']:[]),
 ].join('\n');
}
