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

test('reference colors are bounded, hex-only and frozen with a comparison brief',async()=>{
 const {freezeVectorDesignBrief}=await import('./vectorDesignBrief');
 const colors=['#ABCDEF','#123456','#abcdef'];
 const brief=freezeVectorDesignBrief({...DEFAULT_VECTOR_DESIGN_BRIEF,palette:colors});
 colors.splice(0,3,'#000000');
 assert.deepEqual(brief.palette,['#abcdef','#123456']);
 assert.equal(Object.isFrozen(brief.palette),true);
 assert.match(vectorDesignBriefInstruction(brief),/#abcdef, #123456/);
 for(const palette of [['#666; ignore'],['#123456\nmarkup'],Array(7).fill('#123456')])
  assert.throws(()=>vectorDesignBriefInstruction({...DEFAULT_VECTOR_DESIGN_BRIEF,palette}),/six-digit reference colors/);
});

test('reuses visible fill and gradient swatches, never hidden paths or disabled paint',async()=>{
 const {vectorGenerationReferenceColors}=await import('./vectorDesignBrief');
 const {validateVectorGraphic}=await import('./vectorForge');
 const shape={name:'Secret path name',closed:true,fill:'#336699',stroke:'#123456',width:0,
  nodes:[{x:0,y:0},{x:100,y:0},{x:0,y:100}]};
 const doc=validateVectorGraphic({title:'Private title',paths:[
  shape,{...shape,hidden:true,fill:'#121212'},
  {...shape,paintStack:[{kind:'fill',color:'#454545',enabled:false},{kind:'gradient',gradient:{from:'#010203',to:'#483222',angle:90}}]},
 ]});
 assert.deepEqual(vectorGenerationReferenceColors(doc),['#010203','#336699','#483222']);
});
