import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
const expect=(v:any)=>({toBe:(e:any)=>assert.equal(v,e),toBeTruthy:()=>assert.ok(v),toBeNull:()=>assert.equal(v,null),not:{toBeNull:()=>assert.ok(v!==null)},toHaveLength:(n:number)=>assert.equal(v.length,n),toBeGreaterThanOrEqual:(n:number)=>assert.ok(v>=n,String(v)),toBeLessThanOrEqual:(n:number)=>assert.ok(v<=n,String(v)),toBeGreaterThan:(n:number)=>assert.ok(v>n,String(v))});
import {generateOfflineVectorFromPrompt, vectorLayerCount} from './vectorPromptPlanner';
import {directPulseVectorScene} from './pulseVectorForgeProducer';
import {planVectorCard, detectPresentationMode} from './vectorCards';
import {compileVectorForgeDirection} from './vectorDirectedDrawing';
import {directPulseScript} from './pulseSceneDirector';

const NEW_FAMILIES = ['elephant','giraffe','tiger','whale','eagle','fish','bee','snake','cow','goat','horse','monkey','camel',
  'woman','child','elderly','farmer','doctor','teacher','fisherman','worker','scientist',
  'volcano','glacier','waterfall','desert','coral','dna','atom','virus','telescope','microscope','dam','wind turbine',
  'solar panel','oil rig','submarine','lighthouse','balloon','drone','robot','temple','pyramid','hut','rickshaw',
  'bullock cart','fishing boat','tea garden','rice paddy','flood','drought','wildfire','earthquake','crowd',
  'parliament','court','hospital','bazaar','vault','crash','hourglass','domino','puzzle','magnet','anchor','crown','mask','scales'];

describe('Phase 5 uncommon families', () => {
  it('all 68 new families generate deep-layered illustrations', () => {
    expect(NEW_FAMILIES).toHaveLength(68);
    for (const subject of NEW_FAMILIES) {
      const graphic = generateOfflineVectorFromPrompt('A polished detailed ' + subject).graphic;
      expect(graphic.paths.length).toBeGreaterThanOrEqual(28);
      expect(graphic.paths.length).toBeLessThanOrEqual(80);
      expect(vectorLayerCount(graphic)).toBeGreaterThanOrEqual(60);
    }
  });
});

describe('Phase 5 trilingual held-out prompts (written before building)', () => {
  const english = [
    'elephant and giraffe in the savanna at sunset', 'tiger in the jungle at night',
    'whale and boat in the ocean', 'volcano erupting over a village',
    'glacier melting into the sea', 'wind turbine and solar panel in a field',
    'rickshaw in a crowded bazaar', 'fisherman with fishing boat and net at sunrise',
    'DNA helix and virus in a laboratory', 'pyramid and camel in the desert',
    'lighthouse and submarine in a stormy sea', 'protest crowd in the city',
    'cracked earth and dead tree in drought', 'hourglass and dominoes falling'];
  const bengali = [
    'বন্যায় ডুবে যাওয়া গ্রাম আর নৌকা', 'সন্ধ্যায় নদীর পাশে হাতি আর জিরাফ',
    'বর্ষায় গ্রামে রিকশা আর বাজারে ভিড়', 'খরায় ফাটা মাটি আর মরা গাছের পাশে কৃষক',
    'রাতে সমুদ্রে জেলে আর মাছ ধরার নৌকা', 'শহরে হাসপাতালের পাশে ডাক্তার আর শিশু'];
  const hindi = [
    'शाम को नदी के पास हाथी और जिराफ़', 'बारिश में गाँव में रिक्शा और बाज़ार में भीड़',
    'सूखे में फटी ज़मीन और किसान', 'रात में समुद्र में मछुआरा और मछली पकड़ने की नाव',
    'शहर में अस्पताल के पास डॉक्टर और बच्चा', 'पहाड़ के ऊपर मंदिर और दो पेड़',
    'gaon me baadh aur naav', 'sheher me hospital ke paas doctor'];
  for (const [lang, prompts] of [['English', english], ['Bengali', bengali], ['Hindi', hindi]] as const) it(lang + ' held-out prompts compose clear scenes', () => {
      for (const prompt of prompts) {
        const scene = directPulseVectorScene({caption: prompt, durationSec: 6, accentColor: '#B6DCA0'});
        expect(scene).not.toBeNull();
        assert.ok(scene!.quality.ok, prompt + ' ' + scene!.quality.issues.join(';'));
      }
    });
  it('still-unsupported subjects decline honestly in all languages', () => {
    expect(directPulseVectorScene({caption: 'astronaut and telescope under the stars', durationSec: 6})).toBeNull();
    expect(directPulseVectorScene({caption: 'পাহাড়ের উপরে মন্দির আর দুটি পাখি', durationSec: 6})).toBeNull();
  });
});

describe('Phase 5 presentation modes', () => {
  it('same subject renders in every card mode, layered with animation intent', () => {
    for (const mode of ['floating-card', 'cutout', 'overlay-badge', 'polaroid', 'news-clipping'] as const) {
      const card = planVectorCard('elephant', mode, mode === 'news-clipping' ? 'news' : 'paper');
      expect(card.layers.length).toBeGreaterThanOrEqual(2);
      expect(card.animation).toBeTruthy();
      for (const element of card.elements)
        expect(compileVectorForgeDirection(element.direction).graphic.paths.length).toBeLessThanOrEqual(80);
    }
  });
  it('mode cues work in English, Bengali and Hindi', () => {
    expect(detectPresentationMode('breaking news headline')).toBe('news-clipping');
    expect(detectPresentationMode('খবরের কার্ড')).toBe('news-clipping');
    expect(detectPresentationMode('खबर का कार्ड')).toBe('news-clipping');
    expect(detectPresentationMode('a floating card')).toBe('floating-card');
    expect(detectPresentationMode('ভাসমান কার্ড')).toBe('floating-card');
    expect(detectPresentationMode('sticker cutout')).toBe('cutout');
    expect(detectPresentationMode('elephant in the savanna')).toBe('scene');
  });
});

describe('PulseCut scene director', () => {
  const hindiScript = [
    'क्या आप जानते हैं, इस गाँव में हर साल बाढ़ क्यों आती है?',
    'किसान सुबह खेत में काम करता है और नदी के पास घर बनाता है।',
    'लेकिन बारिश में नदी उफनती है और बाज़ार में भीड़ भागती है।',
    'सूखे में फटी ज़मीन पर किसान फिर भी उम्मीद रखता है।',
    'इसलिए गाँव के लोग मिलकर बाँध बनाते हैं और भविष्य बदलता है।'];
  const bengaliScript = [
    'কেন প্রতি বছর এই গ্রামে বন্যা আসে?',
    'কৃষক মাঠে কাজ করে, জেলে নদীতে নৌকা চালায়।',
    'কিন্তু বর্ষায় বন্যা ঘর ভাসিয়ে দেয়, মানুষ ভয়ে থাকে।',
    'তাই সবাই মিলে বাঁধ বানায় আর আশা ফিরে আসে।'];
  const englishScript = [
    'What if the sea could swallow a whole city?',
    'Fishermen launch their boats at sunrise every day.',
    'But the storm destroyed the lighthouse and fear spread.',
    '70 percent of the coast is now protected by the new dam.',
    'Finally the village is safe, and hope returns.'];
  for (const [lang, script] of [['Hindi', hindiScript], ['Bengali', bengaliScript], ['English', englishScript]] as const) it(lang + ' script gets explainable arc/tone/mode decisions', () => {
      const decisions = directPulseScript(script);
      expect(decisions).toHaveLength(script.length);
      for (const d of decisions) {
        expect(d.reasons.length).toBeGreaterThan(0);
        expect(d.arc).toBeTruthy();
        expect(d.transition).toBeTruthy();
      }
      expect(decisions[0].arc).toBe('hook');
      expect(decisions.some(d => d.mode === 'scene')).toBe(true);
    });
  it('statistic lines become data visuals, quotes become news cards', () => {
    const [stat, quote] = directPulseScript([
      '70 percent of farmers lost their crop this year.',
      '“We will rebuild,” the farmer said.']);
    expect(stat.mode).toBe('data-visual');
    expect(quote.mode).toBe('news-clipping');
  });
});
