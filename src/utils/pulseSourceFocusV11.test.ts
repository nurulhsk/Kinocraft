import test from 'node:test';
import assert from 'node:assert/strict';
import {matchGeneral,planGeneral} from './sentenceGeneral';
import {analyzeIntention} from './sentenceIntention';
import {understandScript,ruleVisualHint} from './scriptUnderstanding';
import {sentenceIllustrationElements} from './sentenceIllustration';
test('motion words do not turn physical narration into financial charts',()=>{
 for(const caption of ['A rock falls.','A child grows.','An apple drops.','A bridge collapsed.','The sun rises.'])assert.ok(!matchGeneral(caption).hero?.startsWith('chart-'),caption);
 assert.equal(matchGeneral('The market prices fell.').hero,'chart-fall');
 assert.equal(matchGeneral('Annual revenue grew by 20 percent.').hero,'chart-growth');
 assert.equal(matchGeneral('A plant grows.').hero,'farm-crop');
});
test('financial and geographic bank senses use neighbouring literal nouns, not financial defaults',()=>{
 assert.notEqual(matchGeneral('The bank of the river floods.').hero,'bank');
 assert.notEqual(matchGeneral('The banks of the canal erode.').hero,'bank');
 assert.equal(matchGeneral('The bank receives a loan deposit.').hero,'bank');
});
test('new caption without a supported hero does not inherit unrelated prior subjects or style hints',()=>{
 const captions=['The market prices fell.','A boat floats on the river.','A cart rolls to the right.','The sky brightens.'];
 for(let i=2;i<4;i++){
  const p=planGeneral(captions[i],i,{captions,index:i,visualHint:'financial bank hall, office market chart'});
  assert.equal(p.hero,null,captions[i]);
 }
 const standalone=planGeneral('A bicycle stays still.',0,{visualHint:'financial bank hall, office market chart'});
 assert.notEqual(standalone.hero,'bank');
 assert.notEqual(standalone.hero,'briefcase-office');
});
test('resolved pronoun retains actual prior subject and unrelated/expletive sentences do not',()=>{
 const captions=['A boat floats on the river.','It moves slowly.','It is important to pay attention.','The sky brightens.'];
 assert.equal(planGeneral(captions[1],1,{captions,index:1}).hero,'ship-boat');
 assert.equal(planGeneral(captions[2],2,{captions,index:2}).hero,null);
 assert.equal(planGeneral(captions[3],3,{captions,index:3}).hero,null);
});
test('direction hint carries a referent, not settings or decorative editorial tokens',()=>{
 const d=understandScript(['A bicycle stays still.']).directions[0];
 const hint=ruleVisualHint(d);
 assert.equal(hint,d.subject);
});
test('actual composed fallback is neutral, not a guessed person, vehicle or scenery',()=>{
 const captions=['The market prices fell.','A cart rolls to the right.'];
 const made=sentenceIllustrationElements(captions[1],1,'t',0,'16:9',{captions,index:1});
 assert.match(made.family,/^abstract-/);
 const paths=made.elements.flatMap(e=>e.vectorGraphic?.paths.map(p=>p.name)??[]);
 assert.ok(paths.some(p=>p?.startsWith('Neutral ')));
 assert.ok(!paths.some(p=>/speaker|watcher|person|figure|bank|boat|flag|river|house|shop|school|mountain|chart/i.test(p??'')));
 assert.ok(made.elements.length>0);
});
test('actual hero planes carry literal foreground source instead of competing with decorative grain',()=>{
 const c='A laptop sits on a table.';
 const r=sentenceIllustrationElements(c,0,'source',0,'16:9');
 const heroes=r.elements.filter(e=>/\/ Hero\b/.test(e.label));
 assert.ok(heroes.length>0);
 for(const e of heroes){assert.equal(e.semanticVisualAnchor?.sourceText.toLowerCase(),'laptop');assert.equal(e.semanticVisualAnchor?.role,'subject');}
 const grain=r.elements.filter(e=>/Paper grain/.test(e.label));assert.ok(grain.every(e=>e.semanticVisualAnchor?.role!=='subject'));
});
test('inclusive phrasing and action denial share one authoritative negation meaning',()=>{
 assert.notEqual(analyzeIntention('Not only the farmers but also the workers arrived.').intention,'negation');
 assert.equal(analyzeIntention('The bicycle doesn’t move.').intention,'negation');
 assert.equal(analyzeIntention('The bicycle doesn’t move.').focusText,'The bicycle');
 assert.equal(analyzeIntention('The bicycle doesn’t move.').negatedText,'move.');
});
