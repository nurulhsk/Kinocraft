import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_DESIGN_BRIEF,vectorDesignBriefInstruction,type VectorDesignBrief} from './vectorDesignBrief';

test('default is transparent and text-free without replacing the subject or treatment',()=>{
 const output=vectorDesignBriefInstruction(DEFAULT_VECTOR_DESIGN_BRIEF);
 assert.match(output,/without replacing the user-provided subject or the chosen drawing treatment/);
 assert.match(output,/negative space transparent/);
 assert.match(output,/Do not add visible characters/);
});
test('label-aided layouts reserve space and preserve editable path semantics instead of drawing fake text',()=>{
 const output=vectorDesignBriefInstruction({intent:'diagram',background:'intentional',labels:'room'});
 assert.match(output,/clear reading order/);
 assert.match(output,/separate editable paths/);
 assert.match(output,/descriptive names/);
 assert.match(output,/Do not draw any letters or numerals/);
});
test('unsupported keys and prototype names are rejected instead of entering the generation prompt',()=>{
 for(const wrong of ['__proto__','constructor','toString','unlisted'])
  assert.throws(()=>vectorDesignBriefInstruction({intent:wrong,background:'transparent',labels:'none'} as VectorDesignBrief));
});
