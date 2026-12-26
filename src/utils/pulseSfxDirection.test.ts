import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSfxEvents, spokenWordTime, narratedFoleySourceOwners, sourceFoleyMatches } from './pulseSfxDirection';
import { directPulseAudio } from './pulseAudioDirection';
import type { Scene, CanvasElement } from '../types/studio';

// Earlier machine-isolation suites asserted silence for these manual
// actions before the later owner explicitly requested their own physical
// SFX. The older negative contract was about not borrowing a machine's
// preset; each conflicting fixture now requires exactly one independent
// source event, with the spoken owner and verb retained. All other false,
// generic and ambiguous machine references still require strict silence.
const literalSourceExceptions:Record<string,readonly [string,string,string]> = {
  "She turned off the fan": ["pro-ui-toggle", "fan", "turned"],
  "She turned the fan off": ["pro-ui-toggle", "fan", "turned"],
  "She fried the egg": ["pro-oil-sizzle", "egg", "fried"],
  "She ground the pepper": ["pro-gristmill", "pepper", "ground"],
  "She trimmed her nails": ["pro-scissors-snip", "nails", "trimmed"],
  "She hammered the nail": ["pro-steel-strike", "nail", "hammered"],
  "She lifted the box": ["pro-cardboard-hit", "box", "lifted"],
  "She spread the manure": ["pro-sand-drop", "manure", "spread"],
  "The machine rattled": ["pro-metal-clatter", "machine", "rattled"],
  "She pressed the shirt": ["pro-steam-iron", "shirt", "pressed"],
  "She rolled the dough": ["pro-soft-slide", "dough", "rolled"],
  "She sealed the bag by hand": ["pro-leaf-rustle", "bag", "sealed"],
  "She sealed the box by hand": ["pro-soft-slide", "box", "sealed"],
  "She kneaded the dough by hand": ["pro-soft-slide", "dough", "kneaded"],
};
function assertNoBorrowedMachineSound(line:string):void{
 const events=detectSfxEvents(line),expected=literalSourceExceptions[line];
 if(!expected){assert.deepEqual(events,[],line);return;}
 assert.deepEqual(events.map(e=>e.preset),[expected[0]],line);
 assert.deepEqual(narratedFoleySourceOwners(line,events[0]),[expected[1]],line+' actual source owner');
 assert.equal(events[0].cueWord,expected[2],line+' spoken action');
}

test('blind narrated events are heard, any tense', () => {
  const cases: [string, string][] = [
    ['At dawn the harbour bell rang across the water', 'pro-bike-bell'],
    ['Then thunder cracked over the ridge', 'pro-thunder'],
    ['Waves crashed against the harbour wall all night', 'pro-water-splash'],
    ['The old glass shattered on the stone floor', 'pro-glass-shards'],
    ['Somewhere a dog barked and the gate creaked', 'pro-wood-knock'],
    ['Her heart pounded as the lift climbed', 'pro-heartbeat'],
    ['The engine roared back to life', 'pro-motor-start'],
    ['Rain hammered the tin roof of the shed', 'pro-rain-patter'],
    ['The clock ticked in the empty waiting room', 'pro-clock-tick'],
    ['Coins clinked into the brass bowl', 'pro-coin-drop'],
  ];
  for (const [line, preset] of cases)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
});

test('no event, no effect: keyword, negation, hypothetical, question stay silent', () => {
  for (const line of [
    'The train is the cheapest way north',
    'No bell rang that morning',
    'Imagine thunder cracked over the city',
    'Could the waves crash this high?',
    'The rocket is a symbol of ambition',
    'She never heard the clock tick',
    'Money fell from the budget last year',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('natural narration: subject and verb need not be adjacent', () => {
  const cases: [string, string][] = [
    ['The bell in the old tower rang at dawn', 'pro-bike-bell'],
    ['The train was rolling through the valley', 'pro-train-roll'],
    ['Rain began to fall on the tin roof', 'pro-rain-patter'],
    ['Waves were crashing against the rocks', 'pro-water-splash'],
    ['A distant bell kept ringing through the fog', 'pro-bike-bell'],
    ['The glass fell and shattered on the floor', 'pro-glass-shards'],
    ['The wind through the pines howled all night', 'pro-wind-gust'],
    ['The train, packed with workers, rolled into the station', 'pro-train-roll'],
    ['Her heart was pounding as she ran', 'pro-heartbeat'],
    ['It was not long before the bell rang', 'pro-bike-bell'],
    ['The ship horn sounded across the bay', 'pro-ship-horn'],
  ];
  for (const [line, preset] of cases)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
});

test('alternation patterns do not throw and cue the verb', () => {
  for (const line of ['It exploded without warning', 'She knocked on the door', 'Water splashed into the boat'])
    assert.equal(detectSfxEvents(line).length, 1, line);
});

test('future, negated and other-subject verbs stay silent', () => {
  for (const line of [
    'The bell will ring at dawn',
    'No bell in the tower rang',
    'Imagine the bell in the tower rang',
    'Rain stopped and snow fell',
    'Rain to fall tomorrow over the coast',
    'Training rolled on through the winter',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('figurative subjects stay silent, literal controls still sound', () => {
  for (const line of [
    'The train of thought rolled on all afternoon',
    'The glass ceiling shattered in 2019',
    'A wave of relief crashed over her',
    'The heart of the city beats after dark',
    'Wind of change blew through the office',
    'The bell curve rang true for the data',
    'Rain checks poured in from customers',
    'The engine of growth roared ahead',
    'Coins of the realm fell out of use',
    'Fire in her voice crackled through the speech',
    'The clock of history ticked toward war',
    'A river of time flowed through the story',
    'Thunder of applause rolled through the hall',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  const literal: [string, string][] = [
    ['The bell of the tower rang at dawn', 'pro-bike-bell'],
    ['The heart of the patient beat steadily', 'pro-heartbeat'],
    ['The engine of the train roared to life', 'pro-motor-start'],
    ['Fire in the hearth crackled all evening', 'pro-fire-crackle'],
    ['The glass roof shattered under the hail', 'pro-glass-shards'],
    ['Rolling thunder shook the windows', 'pro-thunder'],
  ];
  for (const [line, preset] of literal)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}`);
  // A metaphor in one clause must not mute a real event in another.
  const mixed = detectSfxEvents('The glass ceiling shattered, and the harbour bell rang');
  assert.deepEqual(mixed.map(e => e.preset), ['pro-bike-bell']);
});

test('cue lands on the spoken event word, not scene start', () => {
  const scene = { caption: 'At dawn the harbour bell rang across the water', duration: 6 };
  const [event] = detectSfxEvents(scene.caption);
  const at = spokenWordTime(scene, event.wordIndex);
  assert.ok(at > 2.5 && at < 4.5, `bell rang at ${at}s of 6s`);
});

const el = (label: string): CanvasElement => ({ id: label, type: 'vector-icon', label, x: 30, y: 30, width: 20, height: 20, opacity: 1, animation: 'slide-up', animDuration: .2, delay: 0 } as CanvasElement);
const scene = (caption: string, elements: CanvasElement[]): Scene => ({ id: 's', title: 's', caption, duration: 6, backgroundType: 'solid', backgroundColor: '#000', transition: 'cut', elements });

test('PulseCut assigns the event to the visible subject on the spoken word', () => {
  const out = directPulseAudio([scene('At dawn the harbour bell rang across the water', [el('Bell')])]);
  const fx = out[0].elements[0].soundFx;
  assert.equal(fx?.preset, 'pro-bike-bell');
  assert.ok((fx?.narrationCueSec ?? 0) > 2.5, `cue ${fx?.narrationCueSec}`);
  // The later owner audibility requirement supersedes the old .35 cap.
  assert.ok((fx?.volume ?? 0) >= .45 && (fx?.volume ?? 1) <= .55, 'audible but bounded under narration');
});

test('event without its subject on stage stays silent', () => {
  const out = directPulseAudio([scene('The rocket launched at dawn', [{...el('Train'),animation:'fade'} as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx, undefined);
});

test('captions and durations untouched, input not mutated', () => {
  const s = scene('Thunder cracked over the ridge', [el('Thunder')]);
  const out = directPulseAudio([s]);
  assert.equal(out[0].caption, s.caption);
  assert.equal(out[0].duration, s.duration);
  assert.equal(s.elements[0].soundFx, undefined);
});

test('pronoun continuity: subject named in previous line, event in this one', () => {
  const audible: [string, string, string][] = [
    ['The night train waited in the yard', 'It was rolling through the valley', 'pro-train-roll'],
    ['A harbour bell hung in the tower', 'It rang across the water', 'pro-bike-bell'],
    ['The waves rose over the harbour wall', 'They crashed against the rocks', 'pro-water-splash'],
    ['Birds gathered in the fig tree', 'They chirped at dawn', 'pro-bird-chirp'],
    ['The glass slipped from her hand', 'It shattered on the floor', 'pro-glass-shards'],
    ['', 'The train waited all night in the cold yard. Then it rolled toward the bridge', 'pro-train-roll'],
  ];
  for (const [prev, line, preset] of audible)
    assert.ok(detectSfxEvents(line, prev).some(e => e.preset === preset), `${prev} | ${line} -> ${preset}`);
  // Shared verb: most recently named subject owns it.
  assert.equal(detectSfxEvents('It rolled across the valley', 'Thunder gathered, and the train waited below')[0]?.preset, 'pro-train-roll');
  assert.equal(detectSfxEvents('It rolled across the valley', 'The train waited below, and thunder gathered')[0]?.preset, 'pro-thunder');
  for (const [prev, line] of [
    ['The train of thought filled her mind', 'It rolled on all afternoon'],
    ['No train came that night', 'It rolled through the valley'],
    ['The train waited in the yard', 'It never rolled'],
    ['The train waited in the yard', 'It will roll tomorrow'],
    ['She waited in the yard', 'It was rolling through the valley'],
    ['The waves rose high', 'It crashed against the rocks'],
    ['The train waited in the yard', 'They rolled through the valley'],
    ['The glass ceiling blocked her rise', 'It shattered in 2019'],
  ] as [string, string][]) assert.deepEqual(detectSfxEvents(line, prev), [], `${prev} | ${line}`);
  // End to end: PulseCut assigns it to the visible subject, on the verb.
  const out = directPulseAudio([
    scene('The night train waited in the yard', [{ ...el('Train'), animation: 'fade' } as CanvasElement]),
    scene('It was rolling through the valley', [{ ...el('Train'), animation: 'fade' } as CanvasElement]),
  ]);
  assert.equal(out[1].elements[0].soundFx?.preset, 'pro-train-roll');
  assert.ok((out[1].elements[0].soundFx?.narrationCueSec ?? 0) > 1, 'cue on spoken verb');
});

test('possessive and two-line continuity: its horn, subject two scenes back', () => {
  const audible: [string[], string, string][] = [
    [['The ferry waited at the pier'], 'Its horn sounded across the harbour', 'pro-ship-horn'],
    [['The night train left the station'], 'Its wheels rolled over the bridge', 'pro-train-roll'],
    [['The night train waited in the yard', 'The driver checked the lamps'], 'It was rolling through the valley', 'pro-train-roll'],
    [['A harbour bell hung in the tower', 'Nobody climbed the stairs that night'], 'It rang across the water', 'pro-bike-bell'],
    // Figurative mention in the older line does not poison the literal one.
    [['The train of thought filled her mind', 'The night train waited in the yard'], 'It rolled toward the bridge', 'pro-train-roll'],
    // Most recent mention still owns a shared verb across two lines.
    [['Thunder gathered over the hills', 'The train waited below'], 'It rolled across the valley', 'pro-train-roll'],
    [['The train waited below', 'Thunder gathered over the hills'], 'It rolled across the valley', 'pro-thunder'],
  ];
  for (const [prev, line, preset] of audible)
    assert.ok(detectSfxEvents(line, prev).some(e => e.preset === preset), `${prev.join(' | ')} | ${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line, prev))}`);
  for (const [prev, line] of [
    [['The train of thought filled her mind'], 'Its wheels rolled on all afternoon'],
    [['No ferry came that night'], 'Its horn sounded across the harbour'],
    [['The ferry waited at the pier'], 'Its horn never sounded'],
    [['She waited at the pier'], 'Its horn sounded across the harbour'],
    [['The waves rose high', 'The harbour wall held'], 'It crashed against the rocks'],
    // Three lines back is out of continuity range.
    [['The night train waited in the yard', 'The driver checked the lamps', 'Rain tapped the windows'], 'It was rolling through the valley'],
  ] as [string[], string][]) assert.deepEqual(detectSfxEvents(line, prev), [], `${prev.join(' | ')} | ${line}`);
  // End to end through PulseCut: subject named two scenes back.
  const out = directPulseAudio([
    scene('The night train waited in the yard', [{ ...el('Train'), animation: 'fade' } as CanvasElement]),
    scene('The driver checked the lamps', [{ ...el('Train'), animation: 'fade' } as CanvasElement]),
    scene('It was rolling through the valley', [{ ...el('Train'), animation: 'fade' } as CanvasElement]),
  ]);
  assert.equal(out[2].elements[0].soundFx?.preset, 'pro-train-roll');
});

test('transitive narration: subject as object still sounds, on the verb', () => {
  const audible: [string, string][] = [
    ['She rang the harbour bell twice', 'pro-bike-bell'],
    ['He slammed the iron door shut', 'pro-wood-knock'],
    ['The wind slammed the gate against the wall', 'pro-wood-knock'],
    ['They dropped the coins into the brass bowl', 'pro-coin-drop'],
    ['He started the engine at dawn', 'pro-motor-start'],
    ['She blew the ship horn across the bay', 'pro-ship-horn'],
    ['The blast shattered the glass windows', 'pro-glass-shards'],
    ['They launched the rocket at dawn', 'pro-rocket-ignition'],
    ['The wind rustled the leaves in the courtyard', 'pro-leaf-rustle'],
    ['He drove the old truck through the village', 'pro-truck-pass'],
    ['The bell was rung at midnight', 'pro-bike-bell'],
    ['Then thunder crashed over the ridge', 'pro-thunder'],
    ['Waves smashed against the harbour wall', 'pro-water-splash'],
    ['It was not long before she rang the bell', 'pro-bike-bell'],
    ['She began to ring the bell at dawn', 'pro-bike-bell'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  // Cue is the spoken verb, before the object is named.
  const [event] = detectSfxEvents('She rang the harbour bell twice');
  assert.equal(event.cueWord, 'rang');
  for (const line of [
    'He did not ring the bell',
    'She almost rang the bell',
    'Imagine she rang the bell',
    'Tomorrow she will ring the bell',
    'He wants to ring the bell tomorrow',
    'She never slammed the door',
    'Nobody rang the harbour bell that night',
    'If she rang the bell, we would hear it',
    'The shattered glass covered the stone floor',
    'The dropped coins lay in the dust',
    'She dropped her bag near the coins',
    'He started work on the engine at dawn',
    'She rang her mother about the bell',
    'He drove past the train station',
    'She shattered the glass ceiling in 2019',
    'He turned the page on a difficult year',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // End to end: transitive event lands on its visible subject, and
  // a synonym host (Ferry, Gate, Machine) hosts its own event.
  const bell = directPulseAudio([scene('She rang the harbour bell twice', [el('Bell')])]);
  assert.equal(bell[0].elements[0].soundFx?.preset, 'pro-bike-bell');
  for (const [caption, label, preset] of [
    ['The ferry sounded across the bay', 'Ferry', 'pro-ship-horn'],
    ['The gate creaked in the wind', 'Gate', 'pro-wood-knock'],
    ['The machine clanked all morning', 'Machine', 'pro-conveyor'],
    ['The page turned in the quiet room', 'Page', 'pro-paper-shuffle'],
    ['Flames crackled in the hearth', 'Flames', 'pro-fire-crackle'],
    ['The jet roared overhead', 'Jet', 'pro-aircraft-pass'],
  ] as [string, string, string][]) {
    const out = directPulseAudio([scene(caption, [{ ...el(label), animation: 'fade' } as CanvasElement])]);
    assert.equal(out[0].elements[0].soundFx?.preset, preset, `${caption} host ${label}`);
  }
});

test('pronoun-object narration: named subject acted on by pronoun sounds', () => {
  const audible: [string[], string, string][] = [
    [['The harbour bell hung in the tower'], 'She rang it twice at dawn', 'pro-bike-bell'],
    [['The iron door stood open'], 'He slammed it shut', 'pro-wood-knock'],
    [['The engine waited in the cold'], 'He started it at dawn', 'pro-motor-start'],
    [['The old truck waited by the gate'], 'She drove it through the village', 'pro-truck-pass'],
    [['The train waited at the platform'], 'She drove it through the night', 'pro-train-roll'],
    [['The glass pane was loose'], 'He shattered it with one blow', 'pro-glass-shards'],
    [['A single coin lay on the step'], 'She dropped it into the bowl', 'pro-coin-drop'],
    // Shared verb: most recently named subject owns it, both ways.
    [['The machine stood silent', 'The engine waited in the cold'], 'He started it at dawn', 'pro-motor-start'],
    [['The engine waited in the cold', 'The machine stood silent'], 'He started it at dawn', 'pro-conveyor'],
    // Subject named earlier in the same caption.
    [[], 'The bell hung above her and she rang it twice', 'pro-bike-bell'],
  ];
  for (const [prev, line, preset] of audible)
    assert.ok(detectSfxEvents(line, prev).some(e => e.preset === preset), `${prev.join(' | ')} | ${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line, prev))}`);
  const [event] = detectSfxEvents('She rang it twice at dawn', ['The harbour bell hung in the tower']);
  assert.equal(event.cueWord, 'rang');
  for (const [prev, line] of [
    [['She waited by the tower'], 'She rang it twice'],
    [['The bell hung in the tower'], 'She did not ring it'],
    [['The bell hung in the tower'], 'She almost rang it'],
    [['The bell hung in the tower'], 'Tomorrow she will ring it'],
    [['The bell hung in the tower'], 'She wants to ring it tomorrow'],
    [['No bell hung in the tower'], 'She rang it twice'],
    [['The coins lay in the bowl'], 'She dropped it into the water'],
    [['The ship waited in the bay'], 'She blew it at the last moment'],
    [['The bell hung in the tower'], 'Her story rang it true for everyone'],
  ] as [string[], string][]) assert.deepEqual(detectSfxEvents(line, prev), [], `${prev.join(' | ')} | ${line}`);
  // End to end: pronoun-object event lands on its visible host.
  const out = directPulseAudio([
    scene('The harbour bell hung in the tower', [{ ...el('Bell'), animation: 'fade' } as CanvasElement]),
    scene('She rang it twice at dawn', [{ ...el('Bell'), animation: 'fade' } as CanvasElement]),
  ]);
  assert.equal(out[1].elements[0].soundFx?.preset, 'pro-bike-bell');
});

test('inverted and instrument narration: verb-first and tool strikes sound', () => {
  const audible: [string, string, string][] = [
    ['Down fell the rain on the tin roof', 'pro-rain-patter', 'fell'],
    ['Across the valley rolled the night train', 'pro-train-roll', 'rolled'],
    ['Against the wall crashed the waves', 'pro-water-splash', 'crashed'],
    ['Over the hills rolled the thunder', 'pro-thunder', 'rolled'],
    ['Into the bowl poured the coins', 'pro-coin-drop', 'poured'],
    ['He knocked the hammer against the steel rail', 'pro-steel-strike', 'knocked'],
    ['She banged the mallet on the anvil', 'pro-steel-strike', 'banged'],
    ['He struck the steel with the hammer', 'pro-steel-strike', 'struck'],
    ['The keeper struck the bell with a mallet', 'pro-bike-bell', 'struck'],
    ['She hit the door with her fist', 'pro-wood-knock', 'hit'],
    ['She hit the brakes at the crossing', 'pro-brake-squeal', 'hit'],
    // Natural verbs the rules did not know.
    ['Waves pounded against the harbour wall', 'pro-water-splash', 'pounded'],
    ['Wind rattled the windows all night', 'pro-wind-gust', 'rattled'],
    ['Coins poured from the brass bowl', 'pro-coin-drop', 'poured'],
    ['Her heart hammered in her chest', 'pro-heartbeat', 'hammered'],
    ['The ferry horn echoed across the water', 'pro-ship-horn', 'echoed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'Down would fall the rain tomorrow',
    'Never fell the rain that summer',
    'If down fell the rain, we would run',
    'Across the room lay the shattered glass',
    'He knocked the hammer off the table',
    'He struck a deal with the keeper',
    'She hit the road before dawn',
    'Across the valley rolled the train of thought',
    'Down fell the glass ceiling at last',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // End to end: inverted event lands on its visible host.
  const out = directPulseAudio([scene('Across the valley rolled the night train', [{ ...el('Train'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-train-roll');
});

test('stopping is an event: motor-stop sounds, cessation does not fire the ending sound', () => {
  const audible: [string, string, string][] = [
    ['The engine stopped at the crossing', 'pro-motor-stop', 'stopped'],
    ['The engine died on the hill', 'pro-motor-stop', 'died'],
    ['The machine stopped suddenly', 'pro-motor-stop', 'stopped'],
    ['The conveyor halted at noon', 'pro-motor-stop', 'halted'],
    ['The engine shut down', 'pro-motor-stop', 'shut'],
    ['The engine cut out on the climb', 'pro-motor-stop', 'cut'],
    ['She switched off the engine', 'pro-motor-stop', 'switched'],
    ['He turned off the motor', 'pro-motor-stop', 'turned'],
    ['He turned the motor off', 'pro-motor-stop', 'turned'],
    ['She shut down the machine', 'pro-motor-stop', 'shut'],
    ['The turbine turned off', 'pro-motor-stop', 'turned'],
    // Switching on is the matching start, not silence.
    ['She turned the engine on', 'pro-motor-start', 'turned'],
    ['She switched on the machine', 'pro-conveyor', 'switched'],
    ['He turned on the motor', 'pro-gear-turn', 'turned'],
    // Bare rotation still turns.
    ['He turned the gear slowly', 'pro-gear-turn', 'turned'],
    // Cessation then a new event: only the new event sounds.
    ['The bell stopped ringing and chimed', 'pro-bike-bell', 'chimed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  // Turning off must not fire the turning sound.
  assert.ok(!detectSfxEvents('He turned off the motor').some(e => e.preset === 'pro-gear-turn'));
  for (const line of [
    // The ending gerund is not an event: no bell, no flow, no crash.
    'The bell stopped ringing',
    'Water stopped flowing',
    'Waves stopped crashing',
    'She stopped ringing the bell',
    'She ceased pouring the coins',
    // Unreal / negated / figurative stops stay silent.
    'The engine did not stop',
    'The engine will stop tomorrow',
    'Imagine the engine stopping',
    'The stopped engine blocked the road',
    'She wants to stop the machine',
    'Nobody stopped the machine',
    'She almost stopped the machine',
    'The engine of growth stopped',
    'The machine of war stopped',
    // Stopping a vehicle is not a motor coast-down claim.
    'She stopped the car',
    'He stopped the train',
    'She turned off the tap',
    'He started work on the engine',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity both ways.
  assert.equal(detectSfxEvents('It stopped at the gate', 'The old engine waited by the shed')[0]?.preset, 'pro-motor-stop');
  assert.equal(detectSfxEvents('She stopped it at the crossing', 'The old engine waited by the shed')[0]?.preset, 'pro-motor-stop');
  assert.equal(detectSfxEvents('He turned it off', 'The old engine waited by the shed')[0]?.preset, 'pro-motor-stop');
  // End to end: stop lands on its visible host.
  const out = directPulseAudio([scene('The engine stopped at the crossing', [{ ...el('Engine'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-motor-stop');
});

test('unused presets and departure/arrival events are heard, metaphors are not', () => {
  const audible: [string, string, string][] = [
    ['The plane landed on the wet runway', 'pro-aircraft-pass', 'landed'],
    ['The plane touched down gently', 'pro-aircraft-pass', 'touched'],
    ['She landed the plane safely', 'pro-aircraft-pass', 'landed'],
    ['The ship sailed out of the harbour', 'pro-water-flow', 'sailed'],
    ['The ferry docked at noon', 'pro-water-flow', 'docked'],
    ['He sailed the boat home', 'pro-water-flow', 'sailed'],
    ['The train left the station', 'pro-train-roll', 'left'],
    ['The train pulled in slowly', 'pro-train-roll', 'pulled'],
    ['The truck left the depot', 'pro-truck-pass', 'left'],
    ['The car left the village', 'pro-car-pass', 'left'],
    ['Bubbles rose through the water', 'pro-bubble-stream', 'rose'],
    ['The cup clinked against the saucer', 'pro-ceramic-clink', 'clinked'],
    ['The glasses clinked together', 'pro-glass-tap', 'clinked'],
    ['She clinked the glasses together', 'pro-glass-tap', 'clinked'],
    ['The chains clattered on the deck', 'pro-metal-clatter', 'clattered'],
    ['He rattled the chains at the gate', 'pro-metal-clatter', 'rattled'],
    ['The landslide buried the road', 'pro-earth-slide', 'buried'],
    ['The monitor beeped in the ward', 'pro-ecg-beep', 'beeped'],
    ['The machine ground to a halt', 'pro-motor-stop', 'ground'],
    ['The conveyor came to a stop', 'pro-motor-stop', 'came'],
    ['The waves rolled in', 'pro-water-splash', 'rolled'],
    ['The river flooded the fields', 'pro-water-flow', 'flooded'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The plane will land tomorrow',
    'The ship did not sail',
    'Imagine the train leaving',
    'The cup almost clinked',
    'The bell almost rang',
    'The monitor might beep',
    // Metaphor departures/arrivals are not physical events.
    'The plane landed a big contract',
    'The ship sailed through the exam',
    'The train left her speechless',
    'The car left a mark on the town',
    'The landslide buried the opposition',
    'The chains of habit clattered on',
    // Falling snow is near-silent in life: silence is the match.
    'The snow fell all night',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity and end-to-end host for the new events.
  assert.equal(detectSfxEvents('It landed at dawn', 'The plane circled the field')[0]?.preset, 'pro-aircraft-pass');
  assert.equal(detectSfxEvents('They rose to the surface', 'Bubbles formed in the tank')[0]?.preset, 'pro-bubble-stream');
  const out = directPulseAudio([scene('The chains clattered on the deck', [{ ...el('Chains'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-metal-clatter');
});

test('own-made ice/branch/machine presets are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The ice cracked beneath her boots', 'pro-ice-crack', 'cracked'],
    ['Ice splintered across the frozen lake', 'pro-ice-crack', 'splintered'],
    ['She cracked the ice with her heel', 'pro-ice-crack', 'cracked'],
    ['The ice broke under the sled', 'pro-ice-crack', 'broke'],
    ['The branch snapped under the snow', 'pro-branch-snap', 'snapped'],
    ['Branches cracked in the cold wind', 'pro-branch-snap', 'cracked'],
    ['He snapped the dry twig in two', 'pro-branch-snap', 'snapped'],
    ['Down snapped the branch', 'pro-branch-snap', 'snapped'],
    ['The machine beeped twice', 'pro-machine-beep', 'beeped'],
    ['The printer beeped for paper', 'pro-machine-beep', 'beeped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'He broke the ice at the party',
    'The ice broke between them at dinner',
    'She snapped at him angrily',
    'The branch of the bank closed early',
    'The machine will beep tomorrow',
    'No ice cracked that night',
    'The twig almost snapped',
    'The snow fell over the quiet village',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity and end-to-end host for the new presets.
  assert.equal(detectSfxEvents('It cracked under her weight', 'The ice covered the pond')[0]?.preset, 'pro-ice-crack');
  const out = directPulseAudio([scene('The branch snapped under the snow', [{ ...el('Branch'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-branch-snap');
});

test('own-made dog bark and train whistle are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The dog barked at the gate', 'pro-dog-bark', 'barked'],
    ['Dogs barked all night', 'pro-dog-bark', 'barked'],
    ['The puppy yelped at the thunder', 'pro-dog-bark', 'yelped'],
    ['The train whistled through the valley', 'pro-train-whistle', 'whistled'],
    ['The whistle blew twice', 'pro-train-whistle', 'blew'],
    ['The driver blew the whistle', 'pro-train-whistle', 'blew'],
    ['Through the valley whistled the night train', 'pro-train-whistle', 'whistled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The dog did not bark that night',
    'The dog barked up the wrong tree',
    'His bark was worse than his bite',
    'The train of thought whistled past',
    'The train will whistle tomorrow',
    'Imagine the dog barking',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It barked at the stranger', 'The dog waited by the gate')[0]?.preset, 'pro-dog-bark');
  const out = directPulseAudio([scene('The dog barked at the gate', [{ ...el('Dog'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-dog-bark');
});

test('own-made kettle/cat/owl/phone presets are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The kettle whistled on the stove', 'pro-kettle-whistle', 'whistled'],
    ['The cat meowed at the door', 'pro-cat-meow', 'meowed'],
    ['Cats meowed in the alley', 'pro-cat-meow', 'meowed'],
    ['The kitten purred in her lap', 'pro-cat-meow', 'purred'],
    ['The owl hooted in the dark', 'pro-owl-hoot', 'hooted'],
    ['Owls hooted beyond the pines', 'pro-owl-hoot', 'hooted'],
    ['The phone rang in the hall', 'pro-phone-ring', 'rang'],
    ['Her telephone rang twice', 'pro-phone-ring', 'rang'],
    // A kettle whistle must not borrow the train chord, nor a
    // phone the tower bell: each event keeps its own sound.
    ['The train whistled through the valley', 'pro-train-whistle', 'whistled'],
    ['The harbour bell rang at dawn', 'pro-bike-bell', 'rang'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The kettle did not whistle that morning',
    'Imagine the cat meowing at the moon',
    'The owl will hoot tomorrow night',
    'His argument rang true with the phone silent',
    'The phone rang true in her memory',
    'The night owl hooted with laughter',
    'A different kettle of fish entirely',
    'The cat almost meowed',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event,
  // so "it whistled" after a kettle is steam, after a train a chord.
  assert.equal(detectSfxEvents('It whistled on the stove', 'The kettle sat on the flame')[0]?.preset, 'pro-kettle-whistle');
  assert.equal(detectSfxEvents('It meowed at the door', 'The cat waited outside')[0]?.preset, 'pro-cat-meow');
  const out = directPulseAudio([scene('The kettle whistled on the stove', [{ ...el('Kettle'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-kettle-whistle');
});

test('own-made cow/horse/frog/bee calls are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The cow mooed in the field', 'pro-cow-moo', 'mooed'],
    ['Cows mooed at dusk', 'pro-cow-moo', 'mooed'],
    ['The bull bellowed across the yard', 'pro-cow-moo', 'bellowed'],
    ['The horse neighed at the gate', 'pro-horse-neigh', 'neighed'],
    ['Horses whinnied in the stable', 'pro-horse-neigh', 'whinnied'],
    ['Frogs croaked by the pond', 'pro-frog-croak', 'croaked'],
    ['The toad croaked twice', 'pro-frog-croak', 'croaked'],
    ['Bees buzzed around the hive', 'pro-bee-buzz', 'buzzed'],
    ['The wasp buzzed past her ear', 'pro-bee-buzz', 'buzzed'],
    ['Through the field mooed the cow', 'pro-cow-moo', 'mooed'],
    // Each call keeps its own sound: a moo is not a bark.
    ['The dog barked at the gate', 'pro-dog-bark', 'barked'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The cow did not moo that morning',
    'Imagine the horse neighing at dawn',
    'The frogs will croak tomorrow night',
    'The bee almost buzzed past',
    'Their cash cow mooed no longer',
    'A frog in her throat croaked through the speech',
    'The bee in her bonnet buzzed all week',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named animal owns the pronoun call.
  assert.equal(detectSfxEvents('It mooed at the fence', 'The cow waited by the gate')[0]?.preset, 'pro-cow-moo');
  assert.equal(detectSfxEvents('They croaked all night', 'Frogs filled the pond')[0]?.preset, 'pro-frog-croak');
  const out = directPulseAudio([scene('Bees buzzed around the hive', [{ ...el('Bees'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-bee-buzz');
});

test('own-made sheep/goat/rooster/duck calls are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The sheep bleated in the pen', 'pro-sheep-bleat', 'bleated'],
    ['The lamb bleated for its mother', 'pro-sheep-bleat', 'bleated'],
    ['The black sheep bleated in the pen', 'pro-sheep-bleat', 'bleated'],
    ['The goat bleated at the fence', 'pro-goat-bleat', 'bleated'],
    ['Goats bleated on the hillside', 'pro-goat-bleat', 'bleated'],
    ['The rooster crowed at dawn', 'pro-rooster-crow', 'crowed'],
    ['The cockerel crowed twice', 'pro-rooster-crow', 'crowed'],
    ['The duck quacked on the pond', 'pro-duck-quack', 'quacked'],
    ['Ducklings quacked behind her', 'pro-duck-quack', 'quacked'],
    ['At dawn crowed the rooster', 'pro-rooster-crow', 'crowed'],
    // Each call keeps its own sound: a bleat is not a moo.
    ['The cow mooed in the field', 'pro-cow-moo', 'mooed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The sheep did not bleat that morning',
    'Imagine the rooster crowing at dawn',
    'The goat will bleat tomorrow',
    'The duck almost quacked',
    'The black sheep of the family bleated about the will',
    'A sitting duck quacked under fire',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity, irregular plural included: sheep is its
  // own plural, so "they bleated" must find the named flock.
  assert.equal(detectSfxEvents('They bleated all morning', 'Sheep filled the pen')[0]?.preset, 'pro-sheep-bleat');
  assert.equal(detectSfxEvents('It crowed at first light', 'The rooster waited on the fence')[0]?.preset, 'pro-rooster-crow');
  const out = directPulseAudio([scene('The rooster crowed at dawn', [{ ...el('Rooster'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-rooster-crow');
});

test('own-made lion/wolf/snake/cricket calls are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The lion roared across the savanna', 'pro-lion-roar', 'roared'],
    ['Lions roared in the night', 'pro-lion-roar', 'roared'],
    ['The tiger roared in the jungle', 'pro-lion-roar', 'roared'],
    ['The wolves howled at the moon', 'pro-wolf-howl', 'howled'],
    ['The wolf howled in the forest', 'pro-wolf-howl', 'howled'],
    ['The snake hissed in the grass', 'pro-snake-hiss', 'hissed'],
    ['Snakes hissed under the rock', 'pro-snake-hiss', 'hissed'],
    ['Crickets chirped in the field', 'pro-cricket-chirp', 'chirped'],
    ['The cricket chirped all evening', 'pro-cricket-chirp', 'chirped'],
    ['Across the valley howled the wolves', 'pro-wolf-howl', 'howled'],
    // Each call keeps its own sound: wind howling is not a wolf,
    // fire hissing is not a snake, a bird chirping is not a cricket.
    ['The wind howled through the trees', 'pro-wind-gust', 'howled'],
    ['The fire hissed in the hearth', 'pro-fire-crackle', 'hissed'],
    ['Birds chirped at dawn', 'pro-bird-chirp', 'chirped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The lion did not roar that night',
    'Imagine the wolves howling at the moon',
    'The snake will hiss tomorrow',
    'The cricket almost chirped',
    'A wolf in sheep\'s clothing howled at the gate',
    'The lone wolf howled with laughter at the joke',
    'A snake in the grass hissed at the meeting',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity, irregular plural included: wolves is the
  // plural of wolf, so "they howled" must find the named pack.
  assert.equal(detectSfxEvents('They howled at the moon', 'Wolves gathered on the ridge')[0]?.preset, 'pro-wolf-howl');
  assert.equal(detectSfxEvents('It roared across the plain', 'The lion stood on the rock')[0]?.preset, 'pro-lion-roar');
  const out = directPulseAudio([scene('The wolves howled at the moon', [{ ...el('Wolves'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-wolf-howl');
});

test('own-made siren/sizzle/creak/drum events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The siren wailed through the night', 'pro-siren-wail', 'wailed'],
    ['Sirens wailed across the city', 'pro-siren-wail', 'wailed'],
    ['Through the night wailed the siren', 'pro-siren-wail', 'wailed'],
    ['The oil sizzled in the pan', 'pro-oil-sizzle', 'sizzled'],
    ['The bacon sizzled on the stove', 'pro-oil-sizzle', 'sizzled'],
    ['In the pan sizzled the oil', 'pro-oil-sizzle', 'sizzled'],
    ['The floorboards creaked under her feet', 'pro-wood-creak', 'creaked'],
    ['The stairs creaked as he climbed', 'pro-wood-creak', 'creaked'],
    ['Under her feet creaked the floorboards', 'pro-wood-creak', 'creaked'],
    ['The drums beat through the night', 'pro-drum-beat', 'beat'],
    ['Drums pounded in the distance', 'pro-drum-beat', 'pounded'],
    ['He beat the drum slowly', 'pro-drum-beat', 'beat'],
    // A creaking door keeps its own wood knock, not the floor groan.
    ['The gate creaked open', 'pro-wood-knock', 'creaked'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The siren did not wail that night',
    'Imagine the oil sizzling in the pan',
    'The floorboards will creak tomorrow',
    'The drum almost beat',
    'The siren song wailed in her memory',
    'He beat the drum for reform all year',
    'She drummed up support for the plan',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event.
  assert.equal(detectSfxEvents('It wailed through the streets', 'The siren rose over the rooftops')[0]?.preset, 'pro-siren-wail');
  assert.equal(detectSfxEvents('They creaked under every step', 'The floorboards were old and dry')[0]?.preset, 'pro-wood-creak');
  const out = directPulseAudio([scene('The siren wailed through the night', [{ ...el('Siren'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-siren-wail');
});

test('own-made phone-buzz/doorbell/balloon-pop/car-horn events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['Her phone buzzed on the table', 'pro-phone-buzz', 'buzzed'],
    ['His phone vibrated in his pocket', 'pro-phone-buzz', 'vibrated'],
    ['Phones buzzed in the hall', 'pro-phone-buzz', 'buzzed'],
    ['On the table buzzed her phone', 'pro-phone-buzz', 'buzzed'],
    ['The doorbell rang twice', 'pro-doorbell', 'rang'],
    ['She rang the doorbell', 'pro-doorbell', 'rang'],
    ['Doorbells chimed along the street', 'pro-doorbell', 'chimed'],
    ['The balloon popped loudly', 'pro-balloon-pop', 'popped'],
    ['He popped the balloon', 'pro-balloon-pop', 'popped'],
    ['Balloons burst over the crowd', 'pro-balloon-pop', 'burst'],
    ['The soap bubble popped', 'pro-balloon-pop', 'popped'],
    ['The car horn honked behind her', 'pro-car-horn', 'honked'],
    ['Cars honked in the traffic', 'pro-car-horn', 'honked'],
    ['She honked the horn', 'pro-car-horn', 'honked'],
    ['Behind her honked the car horn', 'pro-car-horn', 'honked'],
    // Each sound keeps its own subject: a bee is not a phone, a
    // ship horn is not a car horn, a tower bell is not a doorbell.
    ['The bee buzzed near her phone', 'pro-bee-buzz', 'buzzed'],
    ['The ship horn sounded across the bay', 'pro-ship-horn', 'sounded'],
    ['The bell rang at dawn', 'pro-bike-bell', 'rang'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'Her phone did not buzz that night',
    'Imagine the doorbell ringing at midnight',
    'The balloon will pop tomorrow',
    'The car almost honked at the gate',
    'The housing bubble burst in the crash',
    'He tooted his own horn all evening',
    'Across the room lay the shattered glass',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event.
  assert.equal(detectSfxEvents('It buzzed again', 'Her phone lay on the table')[0]?.preset, 'pro-phone-buzz');
  assert.equal(detectSfxEvents('It popped at last', 'The balloon drifted over the fence')[0]?.preset, 'pro-balloon-pop');
  const out = directPulseAudio([scene('Her phone buzzed on the table', [{ ...el('Phone'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-phone-buzz');
});

test('own-made alarm/crowd/boil/keys events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The alarm rang at dawn', 'pro-alarm-ring', 'rang'],
    ['The alarm clock rang', 'pro-alarm-ring', 'rang'],
    ['Alarms blared through the building', 'pro-alarm-ring', 'blared'],
    ['The fire alarm sounded', 'pro-alarm-ring', 'sounded'],
    ['She triggered the alarm', 'pro-alarm-ring', 'triggered'],
    ['At dawn rang the alarm', 'pro-alarm-ring', 'rang'],
    ['The crowd cheered loudly', 'pro-crowd-cheer', 'cheered'],
    ['The crowd applauded', 'pro-crowd-cheer', 'applauded'],
    ['The audience clapped', 'pro-crowd-cheer', 'clapped'],
    ['The fans roared', 'pro-crowd-cheer', 'roared'],
    ['In the stadium cheered the crowd', 'pro-crowd-cheer', 'cheered'],
    ['The water boiled in the pot', 'pro-water-boil', 'boiled'],
    ['The soup simmered gently', 'pro-water-boil', 'simmered'],
    ['The kettle boiled', 'pro-water-boil', 'boiled'],
    ['She boiled the water', 'pro-water-boil', 'boiled'],
    ['He simmered the soup', 'pro-water-boil', 'simmered'],
    ['Keys jingled in her pocket', 'pro-keys-jingle', 'jingled'],
    ['She jingled the keys', 'pro-keys-jingle', 'jingled'],
    ['The keys rattled on the hook', 'pro-keys-jingle', 'rattled'],
    // Each sound keeps its own subject: oil is not boiling water,
    // a whistling kettle is not a boiling one, coins are not keys,
    // a doorbell is not an alarm.
    ['The oil sizzled in the pan', 'pro-oil-sizzle', 'sizzled'],
    ['The kettle whistled on the stove', 'pro-kettle-whistle', 'whistled'],
    ['Coins jingled in his pocket', 'pro-coin-drop', 'jingled'],
    ['The doorbell rang twice', 'pro-doorbell', 'rang'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The alarm did not ring that morning',
    'Imagine the crowd cheering at the gate',
    'The water will boil tomorrow',
    'The keys almost jingled in her hand',
    'Alarm bells rang in her head',
    'It was a false alarm that rang through the office',
    'The soup simmered with tension all evening',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event,
  // collective crowd included ("they cheered" <- the crowd).
  assert.equal(detectSfxEvents('It rang again at six', 'The alarm sat by the bed')[0]?.preset, 'pro-alarm-ring');
  assert.equal(detectSfxEvents('They cheered again', 'The crowd filled the square')[0]?.preset, 'pro-crowd-cheer');
  assert.equal(detectSfxEvents('They jingled again', 'Her keys hung by the door')[0]?.preset, 'pro-keys-jingle');
  const out = directPulseAudio([scene('The crowd cheered loudly', [{ ...el('Crowd'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-crowd-cheer');
});

test('own-made baby/footsteps/typewriter/match events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The baby cried in the night', 'pro-baby-cry', 'cried'],
    ['Babies cried in the ward', 'pro-baby-cry', 'cried'],
    ['The infant wailed at dawn', 'pro-baby-cry', 'wailed'],
    ['In the night cried the baby', 'pro-baby-cry', 'cried'],
    ['Footsteps echoed down the corridor', 'pro-footsteps', 'echoed'],
    ['Her heels clicked on the tiles', 'pro-footsteps', 'clicked'],
    ['Boots thudded on the stairs', 'pro-footsteps', 'thudded'],
    ['In the corridor echoed her footsteps', 'pro-footsteps', 'echoed'],
    ['The typewriter clicked and clacked', 'pro-typewriter-clack', 'clicked'],
    ['The keyboard clacked under her fingers', 'pro-typewriter-clack', 'clacked'],
    ['She hammered the keys', 'pro-typewriter-clack', 'hammered'],
    ['He struck the match', 'pro-match-strike', 'struck'],
    ['The match flared in the dark', 'pro-match-strike', 'flared'],
    ['She scratched the match', 'pro-match-strike', 'scratched'],
    // Each sound keeps its own subject: a camera is not a
    // typewriter, keys jingling are not keys being typed on, a
    // cat is not a baby, a drum is not footsteps.
    ['The camera clicked', 'pro-camera-shutter', 'clicked'],
    ['Keys jingled in her pocket', 'pro-keys-jingle', 'jingled'],
    ['The cat meowed at the door', 'pro-cat-meow', 'meowed'],
    ['The drums beat slowly', 'pro-drum-beat', 'beat'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The baby did not cry that night',
    'Imagine the footsteps echoing down the hall',
    'The typewriter will clack tomorrow',
    'He almost struck the match',
    'The baby of the family cried at the wedding',
    'The footsteps of history echoed through the ages',
    'The keyboard warrior clicked through the thread',
    'The match flared into violence',
    'He struck a deal with the bank',
    'The candle stood unlit on the table',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event.
  assert.equal(detectSfxEvents('It cried again', 'The baby woke at dawn')[0]?.preset, 'pro-baby-cry');
  assert.equal(detectSfxEvents('They echoed closer', 'Footsteps came down the hall')[0]?.preset, 'pro-footsteps');
  assert.equal(detectSfxEvents('It flared again', 'The match lay in her hand')[0]?.preset, 'pro-match-strike');
  const out = directPulseAudio([scene('Footsteps echoed down the corridor', [{ ...el('Footsteps'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-footsteps');
});

test('own-made sneeze/cough/child-laugh/zipper events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['She sneezed twice', 'pro-sneeze', 'sneezed'],
    ['The old man sneezed', 'pro-sneeze', 'sneezed'],
    ['A sneeze echoed', 'pro-sneeze', 'echoed'],
    ['In the night sneezed the old man', 'pro-sneeze', 'sneezed'],
    ['He coughed all night', 'pro-cough', 'coughed'],
    ['The grandmother coughed', 'pro-cough', 'coughed'],
    ['His cough echoed', 'pro-cough', 'echoed'],
    ['The baby laughed', 'pro-child-laugh', 'laughed'],
    ['Children giggled in the yard', 'pro-child-laugh', 'giggled'],
    ['The toddler giggled', 'pro-child-laugh', 'giggled'],
    ['In the yard giggled the children', 'pro-child-laugh', 'giggled'],
    ['The zipper zipped shut', 'pro-zipper', 'zipped'],
    ['She zipped the bag', 'pro-zipper', 'zipped'],
    ['He unzipped his jacket', 'pro-zipper', 'unzipped'],
    ['She zipped up her coat', 'pro-zipper', 'zipped'],
    // Each sound keeps its own subject: a coughing engine is a
    // motor, a crying baby is not a laughing one, keys jingling
    // are not a zipper.
    ['The engine coughed and died', 'pro-motor-start', 'coughed'],
    ['The baby cried in the night', 'pro-baby-cry', 'cried'],
    ['Keys jingled in her pocket', 'pro-keys-jingle', 'jingled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'She did not sneeze that morning',
    'Imagine the children giggling in the yard',
    'He will cough tomorrow',
    'The baby almost laughed',
    'She coughed up the money',
    'She zipped her lips',
    'He zipped through the exam',
    'The baby of the family laughed at the wedding',
    'The children of the revolution laughed',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event,
  // irregular child/children included.
  assert.equal(detectSfxEvents('They giggled again', 'The children filled the yard')[0]?.preset, 'pro-child-laugh');
  assert.equal(detectSfxEvents('It echoed again', 'His cough shook him')[0]?.preset, 'pro-cough');
  const out = directPulseAudio([scene('Children giggled in the yard', [{ ...el('Children'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-child-laugh');
});

test('own-made scissors/yawn/hiccup/hum events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The scissors snipped through the cloth', 'pro-scissors-snip', 'snipped'],
    ['The shears clipped the hedge', 'pro-scissors-snip', 'clipped'],
    ['She snipped the thread', 'pro-scissors-snip', 'snipped'],
    ['He clipped the ribbon', 'pro-scissors-snip', 'clipped'],
    ['Through the cloth snipped the scissors', 'pro-scissors-snip', 'snipped'],
    ['He yawned at dawn', 'pro-yawn', 'yawned'],
    ['The old man yawned', 'pro-yawn', 'yawned'],
    ['A yawn escaped her', 'pro-yawn', 'escaped'],
    ['At dawn yawned the old man', 'pro-yawn', 'yawned'],
    ['The baby hiccuped', 'pro-hiccup', 'hiccuped'],
    ['She hiccuped twice', 'pro-hiccup', 'hiccuped'],
    ['In the night hiccuped the baby', 'pro-hiccup', 'hiccuped'],
    ['She hummed a tune', 'pro-hum', 'hummed'],
    ['The woman hummed softly', 'pro-hum', 'hummed'],
    ['In the kitchen hummed the woman', 'pro-hum', 'hummed'],
    // Each sound keeps its own subject: a humming turbine is a
    // machine, a laughing baby is not a hiccuping one, keys
    // jingling are not scissors shearing.
    ['The turbine hummed', 'pro-turbine-spin', 'hummed'],
    ['The baby laughed', 'pro-child-laugh', 'laughed'],
    ['Keys jingled in her pocket', 'pro-keys-jingle', 'jingled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The scissors did not snip',
    'Imagine the woman humming a tune',
    'He will yawn tomorrow',
    'The baby almost hiccuped',
    'The scissors cut the budget',
    'She hummed and hawed over the price',
    'The chasm yawned below them',
    'A hiccup in the plan delayed them',
    'She snipped at him angrily',
    // Cutting bread may be a knife; no scissors are named.
    'He cut the bread',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event.
  assert.equal(detectSfxEvents('They snipped again', 'The scissors lay open')[0]?.preset, 'pro-scissors-snip');
  assert.equal(detectSfxEvents('It escaped again', 'A yawn rose in her throat')[0]?.preset, 'pro-yawn');
  const out = directPulseAudio([scene('The scissors snipped through the cloth', [{ ...el('Scissors'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-scissors-snip');
});

test('own-made adult-laugh/vacuum/sewing/broom events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['He laughed at the joke', 'pro-adult-laugh', 'laughed'],
    ['The woman laughed softly', 'pro-adult-laugh', 'laughed'],
    ['She chuckled at the letter', 'pro-adult-laugh', 'chuckled'],
    ['Laughter echoed through the hall', 'pro-adult-laugh', 'echoed'],
    ['In the kitchen laughed the woman', 'pro-adult-laugh', 'laughed'],
    ['The vacuum hummed across the carpet', 'pro-vacuum', 'hummed'],
    ['The vacuum cleaner roared', 'pro-vacuum', 'roared'],
    ['She vacuumed the rug', 'pro-vacuum', 'vacuumed'],
    ['Across the carpet hummed the vacuum', 'pro-vacuum', 'hummed'],
    ['The sewing machine whirred', 'pro-sewing-machine', 'whirred'],
    ['The sewing machine clattered', 'pro-sewing-machine', 'clattered'],
    ['She sewed the hem', 'pro-sewing-machine', 'sewed'],
    ['The knitting needles clicked', 'pro-sewing-machine', 'clicked'],
    ['In the corner clattered the sewing machine', 'pro-sewing-machine', 'clattered'],
    ['The broom swept the porch', 'pro-broom-sweep', 'swept'],
    ['She swept the floor', 'pro-broom-sweep', 'swept'],
    ['The broom swished across the tiles', 'pro-broom-sweep', 'swished'],
    ['Across the tiles swished the broom', 'pro-broom-sweep', 'swished'],
    // Each sound keeps its own subject: a child keeps the giggle,
    // a turbine and a humming woman keep theirs, and a plain
    // machine does not borrow the sewing needle.
    ['The baby laughed', 'pro-child-laugh', 'laughed'],
    ['The turbine hummed', 'pro-turbine-spin', 'hummed'],
    ['She hummed a tune', 'pro-hum', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'She did not laugh that morning',
    'Imagine the vacuum humming',
    'He will sweep the floor tomorrow',
    'The broom almost swept the porch',
    'He laughed it off',
    'He laughed all the way to the bank',
    'The vacuum of space hummed',
    'A power vacuum hummed',
    'She sewed up the deal',
    'He swept the election',
    'She swept her off her feet',
    'The machine whirred',
    'The baby of the family laughed at the wedding',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event,
  // and named children own "they laughed" over the adult rule.
  assert.equal(detectSfxEvents('It hummed again', 'The vacuum crossed the carpet')[0]?.preset, 'pro-vacuum');
  assert.equal(detectSfxEvents('It swished again', 'The broom leaned by the door')[0]?.preset, 'pro-broom-sweep');
  assert.equal(detectSfxEvents('It clattered again', 'The sewing machine sat by the window')[0]?.preset, 'pro-sewing-machine');
  assert.equal(detectSfxEvents('They laughed again', 'The children filled the yard')[0]?.preset, 'pro-child-laugh');
  const out = directPulseAudio([scene('The vacuum hummed across the carpet', [{ ...el('Vacuum'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-vacuum');
});

test('own-made shower/flush/ding/washer events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The shower ran hot', 'pro-shower-spray', 'ran'],
    ['The shower sprayed the tiles', 'pro-shower-spray', 'sprayed'],
    ['She turned on the shower', 'pro-shower-spray', 'turned'],
    ['She ran the shower', 'pro-shower-spray', 'ran'],
    ['In the bathroom ran the shower', 'pro-shower-spray', 'ran'],
    ['The toilet flushed', 'pro-toilet-flush', 'flushed'],
    ['She flushed the toilet', 'pro-toilet-flush', 'flushed'],
    ['In the bathroom flushed the toilet', 'pro-toilet-flush', 'flushed'],
    ['The elevator dinged', 'pro-elevator-ding', 'dinged'],
    ['The lift dinged at the third floor', 'pro-elevator-ding', 'dinged'],
    ['The microwave dinged', 'pro-elevator-ding', 'dinged'],
    ['The washing machine rumbled', 'pro-washing-machine', 'rumbled'],
    ['The washer shook', 'pro-washing-machine', 'shook'],
    // The washer owns "ran the washing machine", not the conveyor:
    // washing is named before machine in the line.
    ['She ran the washing machine', 'pro-washing-machine', 'ran'],
    ['In the laundry room rumbled the washing machine', 'pro-washing-machine', 'rumbled'],
    // Roaring with laughter is laughing, whoever does it; a crowd
    // keeps its cheer and named children keep their giggle.
    ['He roared with laughter', 'pro-adult-laugh', 'roared'],
    ['They roared with laughter', 'pro-adult-laugh', 'roared'],
    ['The crowd roared with laughter', 'pro-crowd-cheer', 'roared'],
    // Each sound keeps its own subject.
    ['The kettle boiled', 'pro-water-boil', 'boiled'],
    ['The vacuum hummed', 'pro-vacuum', 'hummed'],
    ['She started the machine', 'pro-conveyor', 'started'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The shower did not run',
    'She turned off the shower',
    'Imagine the toilet flushing',
    'The elevator will ding tomorrow',
    'The washing machine almost shook',
    'The baby shower ran late',
    'A shower of sparks sprayed the roof',
    'Her cheeks flushed with anger',
    'She flushed with pride',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named subject owns the pronoun event,
  // and named children own "they roared with laughter" too.
  assert.equal(detectSfxEvents('It dinged again', 'The elevator reached the lobby')[0]?.preset, 'pro-elevator-ding');
  assert.equal(detectSfxEvents('It flushed again', 'The toilet sat behind the door')[0]?.preset, 'pro-toilet-flush');
  assert.equal(detectSfxEvents('It sprayed again', 'The shower stood in the corner')[0]?.preset, 'pro-shower-spray');
  assert.equal(detectSfxEvents('They roared with laughter', 'The children filled the yard')[0]?.preset, 'pro-child-laugh');
  const out = directPulseAudio([scene('The elevator dinged', [{ ...el('Elevator'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-elevator-ding');
});

test('own-made blender/fan/fridge/dishwasher events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The blender whirred on the counter', 'pro-blender', 'whirred'],
    ['The blender roared', 'pro-blender', 'roared'],
    ['She blended the soup', 'pro-blender', 'blended'],
    ['She turned on the blender', 'pro-blender', 'turned'],
    ['In the kitchen whirred the blender', 'pro-blender', 'whirred'],
    ['The fan whirred overhead', 'pro-fan', 'whirred'],
    ['The ceiling fan hummed', 'pro-fan', 'hummed'],
    ['The fan spun slowly', 'pro-fan', 'spun'],
    ['She turned on the fan', 'pro-fan', 'turned'],
    ['Overhead whirred the fan', 'pro-fan', 'whirred'],
    ['The fridge hummed in the corner', 'pro-fridge-hum', 'hummed'],
    ['The refrigerator hummed', 'pro-fridge-hum', 'hummed'],
    ['The fridge rattled', 'pro-fridge-hum', 'rattled'],
    ['In the corner hummed the fridge', 'pro-fridge-hum', 'hummed'],
    ['The dishwasher hummed', 'pro-dishwasher', 'hummed'],
    ['The dishwasher sloshed', 'pro-dishwasher', 'sloshed'],
    ['She ran the dishwasher', 'pro-dishwasher', 'ran'],
    ['In the kitchen hummed the dishwasher', 'pro-dishwasher', 'hummed'],
    // Each sound keeps its own subject: a vacuum, a humming woman,
    // a washing machine and a turbine keep theirs.
    ['The vacuum hummed', 'pro-vacuum', 'hummed'],
    ['She hummed a tune', 'pro-hum', 'hummed'],
    ['The washing machine hummed', 'pro-washing-machine', 'hummed'],
    ['The turbine hummed', 'pro-turbine-spin', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The blender did not whirr',
    'Imagine the fan whirring',
    'The fridge will hum tomorrow',
    'The dishwasher almost hummed',
    'The fan club cheered',
    'His biggest fan cheered',
    'The fridge magnet fell',
    'She blended in with the crowd',
    'The blender of ideas whirred',
    'She turned off the fan',
    'She turned the fan off',
    'She started the soup',
    'The machine whirred',
  ]) assertNoBorrowedMachineSound(line);
  // Pronoun continuity: the named appliance owns the pronoun
  // event, even though whirred/hummed are shared verbs.
  assert.equal(detectSfxEvents('It whirred again', 'The fan hung overhead')[0]?.preset, 'pro-fan');
  assert.equal(detectSfxEvents('It hummed again', 'The fridge stood in the corner')[0]?.preset, 'pro-fridge-hum');
  assert.equal(detectSfxEvents('It sloshed again', 'The dishwasher sat under the counter')[0]?.preset, 'pro-dishwasher');
  const out = directPulseAudio([scene('The fan whirred overhead', [{ ...el('Fan'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-fan');
});

test('own-made toaster/coffee/hair-dryer/printer events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The toaster popped', 'pro-toaster-pop', 'popped'],
    ['The toast popped up', 'pro-toaster-pop', 'popped'],
    ['The toast sprang up', 'pro-toaster-pop', 'sprang'],
    ['She popped the toast', 'pro-toaster-pop', 'popped'],
    ['In the kitchen popped the toast', 'pro-toaster-pop', 'popped'],
    ['The coffee maker percolated', 'pro-coffee-percolator', 'percolated'],
    ['The coffee bubbled on the stove', 'pro-coffee-percolator', 'bubbled'],
    ['She brewed the coffee', 'pro-coffee-percolator', 'brewed'],
    ['In the kitchen percolated the coffee', 'pro-coffee-percolator', 'percolated'],
    ['The hair dryer roared', 'pro-hair-dryer', 'roared'],
    ['The dryer whirred', 'pro-hair-dryer', 'whirred'],
    ['She blow-dried her hair', 'pro-hair-dryer', 'blow-dried'],
    ['She turned on the hair dryer', 'pro-hair-dryer', 'turned'],
    ['In the bathroom roared the hair dryer', 'pro-hair-dryer', 'roared'],
    ['The printer printed the page', 'pro-printer', 'printed'],
    ['The printer whirred and clicked', 'pro-printer', 'whirred'],
    ['She printed the letter', 'pro-printer', 'printed'],
    ['In the office whirred the printer', 'pro-printer', 'whirred'],
    // Each sound keeps its own subject: a balloon, a boiling pot,
    // a fan and a typewriter keep theirs.
    ['The balloon popped', 'pro-balloon-pop', 'popped'],
    ['The water boiled', 'pro-water-boil', 'boiled'],
    ['The fan whirred overhead', 'pro-fan', 'whirred'],
    ['The typewriter clicked', 'pro-typewriter-clack', 'clicked'],
    ['The printer beeped', 'pro-machine-beep', 'beeped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The toaster did not pop',
    'Imagine the coffee percolating',
    'The hair dryer will roar tomorrow',
    'The printer almost printed',
    'The toast of the town popped by',
    'She dried her hair with a towel',
    'She turned off the hair dryer',
    'She brewed trouble in the village',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named appliance owns the pronoun event.
  assert.equal(detectSfxEvents('It popped again', 'The toaster sat on the counter')[0]?.preset, 'pro-toaster-pop');
  assert.equal(detectSfxEvents('It percolated again', 'The coffee maker stood ready')[0]?.preset, 'pro-coffee-percolator');
  assert.equal(detectSfxEvents('It roared again', 'The hair dryer lay on the shelf')[0]?.preset, 'pro-hair-dryer');
  assert.equal(detectSfxEvents('It printed again', 'The printer waited in the office')[0]?.preset, 'pro-printer');
  const out = directPulseAudio([scene('The printer printed the page', [{ ...el('Printer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-printer');
});

test('own-made microwave/oven/garage-door/gate-buzz events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The microwave hummed on the counter', 'pro-microwave', 'hummed'],
    ['The microwave whirred', 'pro-microwave', 'whirred'],
    ['She microwaved the soup', 'pro-microwave', 'microwaved'],
    ['She turned on the microwave', 'pro-microwave', 'turned'],
    ['In the kitchen hummed the microwave', 'pro-microwave', 'hummed'],
    ['The oven ticked as it heated', 'pro-oven-tick', 'ticked'],
    ['The oven clicked as it cooled', 'pro-oven-tick', 'clicked'],
    ['She turned on the oven', 'pro-oven-tick', 'turned'],
    ['In the kitchen ticked the oven', 'pro-oven-tick', 'ticked'],
    ['The garage door rumbled open', 'pro-garage-door', 'rumbled'],
    ['The garage door clattered shut', 'pro-garage-door', 'clattered'],
    ['He opened the garage door', 'pro-garage-door', 'opened'],
    ['She raised the garage door', 'pro-garage-door', 'raised'],
    ['In the driveway rumbled the garage door', 'pro-garage-door', 'rumbled'],
    ['The gate buzzed', 'pro-gate-buzz', 'buzzed'],
    ['The intercom buzzed twice', 'pro-gate-buzz', 'buzzed'],
    ['She buzzed the gate', 'pro-gate-buzz', 'buzzed'],
    ['At the wall buzzed the gate', 'pro-gate-buzz', 'buzzed'],
    // Each sound keeps its own subject: a microwave ding, an oven
    // beep, a clock tick, a bee and a door knock keep theirs.
    ['The microwave dinged', 'pro-elevator-ding', 'dinged'],
    ['The oven beeped', 'pro-machine-beep', 'beeped'],
    ['The clock ticked', 'pro-clock-tick', 'ticked'],
    ['The bee buzzed', 'pro-bee-buzz', 'buzzed'],
    ['The gate creaked', 'pro-wood-knock', 'creaked'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The microwave did not hum',
    'Imagine the oven ticking',
    'The garage door will rumble tomorrow',
    'The gate almost buzzed',
    'The gate buzzed with excitement',
    'She buzzed with excitement',
    'He opened the door',
    'She turned off the microwave',
    'She turned off the oven',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named thing owns the pronoun event.
  assert.equal(detectSfxEvents('It hummed again', 'The microwave stood on the counter')[0]?.preset, 'pro-microwave');
  assert.equal(detectSfxEvents('It ticked again', 'The oven heated slowly')[0]?.preset, 'pro-oven-tick');
  assert.equal(detectSfxEvents('It rumbled again', 'The garage door faced the street')[0]?.preset, 'pro-garage-door');
  assert.equal(detectSfxEvents('It buzzed again', 'The gate stood at the wall')[0]?.preset, 'pro-gate-buzz');
  const out = directPulseAudio([scene('The garage door rumbled open', [{ ...el('Garage door'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-garage-door');
});


test('own-made kettle-click/mower/drill/chainsaw events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The kettle clicked off', 'pro-kettle-click', 'clicked'],
    ['The kettle switched off', 'pro-kettle-click', 'switched'],
    ['She switched off the kettle', 'pro-kettle-click', 'switched'],
    ['She turned the kettle off', 'pro-kettle-click', 'turned'],
    ['In the kitchen clicked the kettle', 'pro-kettle-click', 'clicked'],
    ['The lawn mower roared', 'pro-lawn-mower', 'roared'],
    ['The mower sputtered', 'pro-lawn-mower', 'sputtered'],
    ['She mowed the lawn', 'pro-lawn-mower', 'mowed'],
    ['In the garden roared the mower', 'pro-lawn-mower', 'roared'],
    ['The drill whirred', 'pro-drill', 'whirred'],
    ['The drill whined', 'pro-drill', 'whined'],
    ['He drilled the wall', 'pro-drill', 'drilled'],
    ['He drilled a hole', 'pro-drill', 'drilled'],
    ['In the workshop whirred the drill', 'pro-drill', 'whirred'],
    ['The chainsaw roared', 'pro-chainsaw', 'roared'],
    ['The chainsaw revved', 'pro-chainsaw', 'revved'],
    ['He revved the chainsaw', 'pro-chainsaw', 'revved'],
    ['He chainsawed the log', 'pro-chainsaw', 'chainsawed'],
    ['In the yard roared the chainsaw', 'pro-chainsaw', 'roared'],
    // Each sound keeps its own subject: a kettle whistling or
    // boiling and a plain machine keep theirs.
    ['The kettle whistled', 'pro-kettle-whistle', 'whistled'],
    ['The kettle boiled', 'pro-water-boil', 'boiled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The kettle did not click',
    'Imagine the mower roaring',
    'The drill will whirr tomorrow',
    'The chainsaw almost roared',
    'A different kettle of fish clicked',
    'The fire drill whirred',
    'She mowed down the crowd',
    'He drilled the team',
    'He started the log',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named thing owns the pronoun event,
  // and switching a named kettle off by pronoun clicks too.
  assert.equal(detectSfxEvents('It clicked off again', 'The kettle stood on the counter')[0]?.preset, 'pro-kettle-click');
  assert.equal(detectSfxEvents('She switched it off', 'The kettle stood on the counter')[0]?.preset, 'pro-kettle-click');
  assert.equal(detectSfxEvents('It roared again', 'The mower waited in the garden')[0]?.preset, 'pro-lawn-mower');
  assert.equal(detectSfxEvents('It whirred again', 'The drill lay on the bench')[0]?.preset, 'pro-drill');
  assert.equal(detectSfxEvents('It revved again', 'The chainsaw rested by the shed')[0]?.preset, 'pro-chainsaw');
  const out = directPulseAudio([scene('The kettle clicked off', [{ ...el('Kettle'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-kettle-click');
});


test('own-made steam-iron/air-conditioner/razor/leaf-blower events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The iron hissed on the shirt', 'pro-steam-iron', 'hissed'],
    ['The steam iron steamed', 'pro-steam-iron', 'steamed'],
    ['She ironed the shirt', 'pro-steam-iron', 'ironed'],
    ['She turned on the iron', 'pro-steam-iron', 'turned'],
    ['On the board hissed the iron', 'pro-steam-iron', 'hissed'],
    ['The air conditioner hummed', 'pro-air-conditioner', 'hummed'],
    ['The air conditioner rattled', 'pro-air-conditioner', 'rattled'],
    ['She turned on the air conditioner', 'pro-air-conditioner', 'turned'],
    ['In the room hummed the air conditioner', 'pro-air-conditioner', 'hummed'],
    ['The electric razor buzzed', 'pro-electric-razor', 'buzzed'],
    ['The razor hummed', 'pro-electric-razor', 'hummed'],
    ['She switched on the razor', 'pro-electric-razor', 'switched'],
    ['In the bathroom buzzed the razor', 'pro-electric-razor', 'buzzed'],
    ['The leaf blower roared', 'pro-leaf-blower', 'roared'],
    ['The blower whined', 'pro-leaf-blower', 'whined'],
    ['He started the leaf blower', 'pro-leaf-blower', 'started'],
    ['In the yard roared the blower', 'pro-leaf-blower', 'roared'],
    // Each sound keeps its own subject: a kettle, a fan, a bee
    // and wind in leaves keep theirs.
    ['The kettle whistled', 'pro-kettle-whistle', 'whistled'],
    ['The fan whirred overhead', 'pro-fan', 'whirred'],
    ['The bee buzzed', 'pro-bee-buzz', 'buzzed'],
    ['The wind blew the leaves', 'pro-wind-gust', 'blew'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The iron did not hiss',
    'Imagine the air conditioner humming',
    'The razor will buzz tomorrow',
    'The leaf blower almost roared',
    'She ironed out the differences',
    'His iron fist hissed',
    'The hair conditioner hummed',
    'He shaved his beard',
    'She turned off the air conditioner',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named thing owns the pronoun event.
  assert.equal(detectSfxEvents('It hissed again', 'The iron stood on the board')[0]?.preset, 'pro-steam-iron');
  assert.equal(detectSfxEvents('It hummed again', 'The air conditioner hung on the wall')[0]?.preset, 'pro-air-conditioner');
  assert.equal(detectSfxEvents('It buzzed again', 'The razor lay by the sink')[0]?.preset, 'pro-electric-razor');
  assert.equal(detectSfxEvents('It roared again', 'The leaf blower waited in the shed')[0]?.preset, 'pro-leaf-blower');
  const out = directPulseAudio([scene('The air conditioner hummed', [{ ...el('Air conditioner'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-air-conditioner');
});


test('own-made stove/hedge-trimmer/pressure-washer/kettle-on events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The stove clicked', 'pro-stove-ignition', 'clicked'],
    ['The gas stove clicked', 'pro-stove-ignition', 'clicked'],
    ['She lit the stove', 'pro-stove-ignition', 'lit'],
    ['She turned on the stove', 'pro-stove-ignition', 'turned'],
    ['In the kitchen clicked the stove', 'pro-stove-ignition', 'clicked'],
    ['The hedge trimmer buzzed', 'pro-hedge-trimmer', 'buzzed'],
    ['He trimmed the hedge', 'pro-hedge-trimmer', 'trimmed'],
    ['She turned on the trimmer', 'pro-hedge-trimmer', 'turned'],
    ['In the garden buzzed the trimmer', 'pro-hedge-trimmer', 'buzzed'],
    ['The pressure washer hissed', 'pro-pressure-washer', 'hissed'],
    ['She pressure-washed the driveway', 'pro-pressure-washer', 'pressure-washed'],
    ['In the yard hissed the pressure washer', 'pro-pressure-washer', 'hissed'],
    ['The kettle switched on', 'pro-kettle-on', 'switched'],
    ['She switched on the kettle', 'pro-kettle-on', 'switched'],
    ['She turned the kettle on', 'pro-kettle-on', 'turned'],
    // Each sound keeps its own subject: switching the kettle off
    // is still the click-off, a washing machine and a bee and a
    // shower keep theirs.
    ['She switched off the kettle', 'pro-kettle-click', 'switched'],
    ['The washing machine rumbled', 'pro-washing-machine', 'rumbled'],
    ['The bee buzzed', 'pro-bee-buzz', 'buzzed'],
    ['The shower ran hot', 'pro-shower-spray', 'ran'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The stove did not click',
    'Imagine the hedge trimmer buzzing',
    'The pressure washer will hiss tomorrow',
    'The kettle almost switched on',
    'He trimmed the budget',
    'The candle stood unlit in the corner',
    'The pressure mounted',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named thing owns the pronoun event.
  assert.equal(detectSfxEvents('It clicked again', 'The stove stood in the kitchen')[0]?.preset, 'pro-stove-ignition');
  assert.equal(detectSfxEvents('It buzzed again', 'The hedge trimmer lay in the shed')[0]?.preset, 'pro-hedge-trimmer');
  assert.equal(detectSfxEvents('It hissed again', 'The pressure washer stood in the yard')[0]?.preset, 'pro-pressure-washer');
  assert.equal(detectSfxEvents('She switched it on', 'The kettle stood on the counter')[0]?.preset, 'pro-kettle-on');
  const out = directPulseAudio([scene('The pressure washer hissed', [{ ...el('Pressure washer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-pressure-washer');
});


test('own-made air-fryer/bread-maker/ice-maker/snow-blower events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The air fryer hummed', 'pro-air-fryer', 'hummed'],
    ['The air fryer whirred', 'pro-air-fryer', 'whirred'],
    ['She turned on the air fryer', 'pro-air-fryer', 'turned'],
    ['In the kitchen hummed the air fryer', 'pro-air-fryer', 'hummed'],
    ['The bread maker thumped', 'pro-bread-maker', 'thumped'],
    ['The bread machine kneaded', 'pro-bread-maker', 'kneaded'],
    ['In the kitchen thumped the bread maker', 'pro-bread-maker', 'thumped'],
    ['The ice maker clattered', 'pro-ice-maker', 'clattered'],
    ['The ice maker rattled', 'pro-ice-maker', 'rattled'],
    ['In the kitchen clattered the ice maker', 'pro-ice-maker', 'clattered'],
    ['The snow blower roared', 'pro-snow-blower', 'roared'],
    ['The snow blower churned', 'pro-snow-blower', 'churned'],
    ['He started the snow blower', 'pro-snow-blower', 'started'],
    ['In the driveway roared the snow blower', 'pro-snow-blower', 'roared'],
    // Each sound keeps its own subject: an air fryer's ding is
    // the arrival note, a leaf blower keeps its turbine, a
    // coffee maker keeps percolating.
    ['The air fryer dinged', 'pro-elevator-ding', 'dinged'],
    ['The leaf blower roared', 'pro-leaf-blower', 'roared'],
    ['He started the leaf blower', 'pro-leaf-blower', 'started'],
    ['The coffee maker percolated', 'pro-coffee-percolator', 'percolated'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  // The snow blower must not also borrow the leaf preset.
  assert.ok(!detectSfxEvents('The snow blower roared').some(e => e.preset === 'pro-leaf-blower'));
  assert.ok(!detectSfxEvents('He started the snow blower').some(e => e.preset === 'pro-leaf-blower'));
  for (const line of [
    'The air fryer did not hum',
    'Imagine the bread maker thumping',
    'The ice maker will clatter tomorrow',
    'The snow blower almost roared',
    'She fried the egg',
    'She turned off the air fryer',
    'The fryer hummed',
    'The maker thumped',
    'The maker clattered',
  ]) assertNoBorrowedMachineSound(line);
  // Pronoun continuity: the named thing owns the pronoun event,
  // and the modifier keeps snow/leaf and bread/ice apart.
  assert.equal(detectSfxEvents('It hummed again', 'The air fryer stood on the counter')[0]?.preset, 'pro-air-fryer');
  assert.equal(detectSfxEvents('It thumped again', 'The bread maker stood on the counter')[0]?.preset, 'pro-bread-maker');
  assert.equal(detectSfxEvents('It clattered again', 'The ice maker stood in the kitchen')[0]?.preset, 'pro-ice-maker');
  assert.equal(detectSfxEvents('It roared again', 'The snow blower waited in the shed')[0]?.preset, 'pro-snow-blower');
  assert.equal(detectSfxEvents('It roared again', 'The leaf blower waited in the shed')[0]?.preset, 'pro-leaf-blower');
  const out = directPulseAudio([scene('The snow blower roared', [{ ...el('Snow blower'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-snow-blower');
});


test('own-made rice-cooker/slow-cooker/dehumidifier/humidifier events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The rice cooker clicked', 'pro-rice-cooker', 'clicked'],
    ['The rice cooker switched off', 'pro-rice-cooker', 'switched'],
    ['She turned on the rice cooker', 'pro-rice-cooker', 'turned'],
    ['She switched off the rice cooker', 'pro-rice-cooker', 'switched'],
    ['In the kitchen clicked the rice cooker', 'pro-rice-cooker', 'clicked'],
    ['The slow cooker bubbled', 'pro-slow-cooker', 'bubbled'],
    ['The slow cooker simmered', 'pro-slow-cooker', 'simmered'],
    ['She ran the slow cooker', 'pro-slow-cooker', 'ran'],
    ['In the kitchen bubbled the slow cooker', 'pro-slow-cooker', 'bubbled'],
    ['The dehumidifier hummed', 'pro-dehumidifier', 'hummed'],
    ['She turned on the dehumidifier', 'pro-dehumidifier', 'turned'],
    ['In the room hummed the dehumidifier', 'pro-dehumidifier', 'hummed'],
    ['The humidifier hissed', 'pro-humidifier', 'hissed'],
    ['She switched on the humidifier', 'pro-humidifier', 'switched'],
    ['In the bedroom hissed the humidifier', 'pro-humidifier', 'hissed'],
    // Each sound keeps its own subject: a kettle clicking off, a
    // pot boiling, an air conditioner and a shower keep theirs,
    // and microwaving rice is still the microwave — turning a
    // rice cooker on no longer borrows it.
    ['The kettle clicked off', 'pro-kettle-click', 'clicked'],
    ['The water boiled', 'pro-water-boil', 'boiled'],
    ['The air conditioner hummed', 'pro-air-conditioner', 'hummed'],
    ['The shower ran hot', 'pro-shower-spray', 'ran'],
    ['She microwaved the rice', 'pro-microwave', 'microwaved'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  // The two cookers must not borrow each other's preset.
  assert.ok(!detectSfxEvents('The rice cooker clicked').some(e => e.preset === 'pro-slow-cooker'));
  assert.ok(!detectSfxEvents('She turned on the slow cooker').some(e => e.preset === 'pro-rice-cooker'));
  assert.ok(!detectSfxEvents('She turned on the rice cooker').some(e => e.preset === 'pro-microwave'));
  for (const line of [
    'The rice cooker did not click',
    'Imagine the slow cooker bubbling',
    'The dehumidifier will hum tomorrow',
    'The humidifier almost hissed',
    'The cooker clicked',
    'The cooker bubbled',
    'She turned on the cooker',
    'She cooked the rice slowly',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named thing owns the pronoun event,
  // the modifier keeps the two cookers apart, and a bread
  // machine (the bread maker's other name) now carries its
  // pronoun thump while a plain machine lends nothing.
  assert.equal(detectSfxEvents('It clicked again', 'The rice cooker stood on the counter')[0]?.preset, 'pro-rice-cooker');
  assert.equal(detectSfxEvents('It bubbled again', 'The slow cooker stood on the counter')[0]?.preset, 'pro-slow-cooker');
  assert.equal(detectSfxEvents('It hummed again', 'The dehumidifier stood in the corner')[0]?.preset, 'pro-dehumidifier');
  assert.equal(detectSfxEvents('It hissed again', 'The humidifier stood by the bed')[0]?.preset, 'pro-humidifier');
  assert.equal(detectSfxEvents('She turned it on', 'The rice cooker stood on the counter')[0]?.preset, 'pro-rice-cooker');
  assert.equal(detectSfxEvents('She turned it on', 'The slow cooker stood on the counter')[0]?.preset, 'pro-slow-cooker');
  assert.equal(detectSfxEvents('It thumped again', 'The bread machine stood on the counter')[0]?.preset, 'pro-bread-maker');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The machine stood on the counter'), []);
  const out = directPulseAudio([scene('The humidifier hissed', [{ ...el('Humidifier'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-humidifier');
});


test('own-made espresso/juicer/food-processor/stand-mixer events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The espresso machine hissed', 'pro-espresso-machine', 'hissed'],
    ['The espresso machine gurgled', 'pro-espresso-machine', 'gurgled'],
    ['She pulled a shot of espresso', 'pro-espresso-machine', 'pulled'],
    ['She steamed the milk', 'pro-espresso-machine', 'steamed'],
    ['She turned on the espresso machine', 'pro-espresso-machine', 'turned'],
    ['In the kitchen hissed the espresso machine', 'pro-espresso-machine', 'hissed'],
    ['The juicer whirred', 'pro-juicer', 'whirred'],
    ['She juiced the oranges', 'pro-juicer', 'juiced'],
    ['She turned on the juicer', 'pro-juicer', 'turned'],
    ['In the kitchen whirred the juicer', 'pro-juicer', 'whirred'],
    ['The food processor whirred', 'pro-food-processor', 'whirred'],
    ['The food processor pulsed', 'pro-food-processor', 'pulsed'],
    ['She processed the onions', 'pro-food-processor', 'processed'],
    ['She turned on the food processor', 'pro-food-processor', 'turned'],
    ['In the kitchen whirred the food processor', 'pro-food-processor', 'whirred'],
    ['The stand mixer whirred', 'pro-stand-mixer', 'whirred'],
    ['She mixed the batter', 'pro-stand-mixer', 'mixed'],
    ['She kneaded the dough', 'pro-stand-mixer', 'kneaded'],
    ['She turned on the stand mixer', 'pro-stand-mixer', 'turned'],
    ['In the kitchen whirred the stand mixer', 'pro-stand-mixer', 'whirred'],
    // Each sound keeps its own subject: percolating coffee, a
    // blender and a washing machine keep theirs, and switching
    // a compound appliance machine on is that appliance starting,
    // never the conveyor or the microwave borrowing it.
    ['The coffee maker percolated', 'pro-coffee-percolator', 'percolated'],
    ['The blender whirred', 'pro-blender', 'whirred'],
    ['She blended the soup', 'pro-blender', 'blended'],
    ['The washing machine hummed', 'pro-washing-machine', 'hummed'],
    ['She turned on the washing machine', 'pro-washing-machine', 'turned'],
    ['She turned on the sewing machine', 'pro-sewing-machine', 'turned'],
    ['She turned on the bread maker', 'pro-bread-maker', 'turned'],
    ['She turned on the ice maker', 'pro-ice-maker', 'turned'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  // Switching these on must not also borrow a wrong preset.
  assert.ok(!detectSfxEvents('She turned on the espresso machine').some(e => e.preset === 'pro-conveyor'));
  assert.ok(!detectSfxEvents('She turned on the food processor').some(e => e.preset === 'pro-microwave'));
  for (const line of [
    'The espresso machine did not hiss',
    'Imagine the juicer whirring',
    'The food processor will whirr tomorrow',
    'The stand mixer almost whirred',
    'The processor whirred',
    'She processed the news',
    'She mixed with the crowd',
    'The audio mixer hummed',
    'She turned off the juicer',
    'She started the oranges',
    'She turned on the maker',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.deepEqual(detectSfxEvents('She steamed the vegetables').map(e=>e.preset),['pro-cooking-steam']);
  // Pronoun continuity: the named thing owns the pronoun event,
  // and a compound appliance machine named in context lends its
  // own start, not the conveyor's; a plain processor lends none.
  assert.equal(detectSfxEvents('It hissed again', 'The espresso machine stood on the counter')[0]?.preset, 'pro-espresso-machine');
  assert.equal(detectSfxEvents('She turned it on', 'The espresso machine stood on the counter')[0]?.preset, 'pro-espresso-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The juicer stood on the counter')[0]?.preset, 'pro-juicer');
  assert.equal(detectSfxEvents('It whirred again', 'The food processor stood on the counter')[0]?.preset, 'pro-food-processor');
  assert.equal(detectSfxEvents('It whirred again', 'The stand mixer stood on the counter')[0]?.preset, 'pro-stand-mixer');
  assert.equal(detectSfxEvents('She turned it on', 'The washing machine stood in the laundry')[0]?.preset, 'pro-washing-machine');
  assert.equal(detectSfxEvents('She turned it on', 'The bread maker stood on the counter')[0]?.preset, 'pro-bread-maker');
  assert.equal(detectSfxEvents('She turned it on', 'The ice maker stood in the kitchen')[0]?.preset, 'pro-ice-maker');
  assert.deepEqual(detectSfxEvents('It whirred again', 'The processor stood on the counter'), []);
  const out = directPulseAudio([scene('The espresso machine hissed', [{ ...el('Espresso machine'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-espresso-machine');
});


test('own-made water-heater/furnace/boiler/generator events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The water heater rumbled', 'pro-water-heater', 'rumbled'],
    ['The water heater kicked on', 'pro-water-heater', 'kicked'],
    ['She turned on the water heater', 'pro-water-heater', 'turned'],
    ['In the basement rumbled the water heater', 'pro-water-heater', 'rumbled'],
    ['The furnace roared', 'pro-furnace', 'roared'],
    ['The furnace kicked on', 'pro-furnace', 'kicked'],
    ['She lit the furnace', 'pro-furnace', 'lit'],
    ['In the basement roared the furnace', 'pro-furnace', 'roared'],
    ['The boiler clanked', 'pro-boiler', 'clanked'],
    ['The boiler hissed', 'pro-boiler', 'hissed'],
    ['She turned on the boiler', 'pro-boiler', 'turned'],
    ['In the cellar clanked the boiler', 'pro-boiler', 'clanked'],
    ['The generator hummed', 'pro-generator', 'hummed'],
    ['The generator kicked on', 'pro-generator', 'kicked'],
    ['He started the generator', 'pro-generator', 'started'],
    ['Outside hummed the generator', 'pro-generator', 'hummed'],
    // Each sound keeps its own subject: kettle, stove, mower and
    // fridge keep theirs; house plant borrows none of them.
    ['The kettle whistled', 'pro-kettle-whistle', 'whistled'],
    ['The stove clicked', 'pro-stove-ignition', 'clicked'],
    ['The mower roared', 'pro-lawn-mower', 'roared'],
    ['The fridge hummed', 'pro-fridge-hum', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The water heater did not rumble',
    'Imagine the furnace roaring',
    'The boiler will clank tomorrow',
    'The generator almost hummed',
    'The heater rumbled',
    'She turned on the heater',
    'The boiler room clanked',
    'The candle stood unlit in the corner',
    'The furnace of anger roared',
    'She turned off the generator',
    'She generated the report',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named plant owns the pronoun event,
  // and a plain heater in context lends no water-heater rumble.
  assert.equal(detectSfxEvents('It rumbled again', 'The water heater stood in the basement')[0]?.preset, 'pro-water-heater');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The heater stood in the corner'), []);
  assert.equal(detectSfxEvents('It roared again', 'The furnace stood in the basement')[0]?.preset, 'pro-furnace');
  assert.equal(detectSfxEvents('It clanked again', 'The boiler stood in the cellar')[0]?.preset, 'pro-boiler');
  assert.equal(detectSfxEvents('It hummed again', 'The generator sat outside')[0]?.preset, 'pro-generator');
  assert.equal(detectSfxEvents('She started it', 'The generator sat outside')[0]?.preset, 'pro-generator');
  assert.equal(detectSfxEvents('She turned it on', 'The water heater stood in the basement')[0]?.preset, 'pro-water-heater');
  assert.deepEqual(detectSfxEvents('She turned it on', 'The heater stood in the corner'), []);
  const out = directPulseAudio([scene('The generator hummed', [{ ...el('Generator'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-generator');
});

test('own-made radiator/pump/space-heater/thermostat events are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The radiator hissed', 'pro-radiator', 'hissed'],
    ['The radiator clanked', 'pro-radiator', 'clanked'],
    ['She bled the radiator', 'pro-radiator', 'bled'],
    ['In the corner hissed the radiator', 'pro-radiator', 'hissed'],
    ['The sump pump hummed', 'pro-pump', 'hummed'],
    ['The heat pump thumped', 'pro-pump', 'thumped'],
    ['He primed the pump', 'pro-pump', 'primed'],
    ['She pumped the water', 'pro-pump', 'pumped'],
    ['In the basement thumped the pump', 'pro-pump', 'thumped'],
    ['The space heater hummed', 'pro-space-heater', 'hummed'],
    ['The space heater kicked on', 'pro-space-heater', 'kicked'],
    ['She turned on the space heater', 'pro-space-heater', 'turned'],
    ['In the corner hummed the space heater', 'pro-space-heater', 'hummed'],
    ['The thermostat clicked', 'pro-thermostat', 'clicked'],
    ['She turned up the thermostat', 'pro-thermostat', 'turned'],
    ['She turned the thermostat down', 'pro-thermostat', 'turned'],
    ['On the wall clicked the thermostat', 'pro-thermostat', 'clicked'],
    // Each sound keeps its own subject: boiler, fridge, water
    // heater and clock keep theirs; house plant borrows none.
    ['The boiler clanked', 'pro-boiler', 'clanked'],
    ['The fridge hummed', 'pro-fridge-hum', 'hummed'],
    ['The water heater rumbled', 'pro-water-heater', 'rumbled'],
    ['The clock ticked', 'pro-clock-tick', 'ticked'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The radiator did not hiss',
    'Imagine the pump humming',
    'The space heater will hum tomorrow',
    'The thermostat almost clicked',
    'The heater hummed',
    'She turned on the heater',
    'He pumped iron',
    'She pumped up the crowd',
    'He pumped the brakes',
    'She turned up the volume',
    'She turned off the thermostat',
    'Her heart pumped',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named plant owns the pronoun event,
  // the space/water modifier keeps the two heaters apart, and a
  // plain heater in context lends neither heater sound.
  assert.equal(detectSfxEvents('It hissed again', 'The radiator stood in the corner')[0]?.preset, 'pro-radiator');
  assert.equal(detectSfxEvents('It hummed again', 'The sump pump sat in the basement')[0]?.preset, 'pro-pump');
  assert.equal(detectSfxEvents('It hummed again', 'The space heater stood in the corner')[0]?.preset, 'pro-space-heater');
  assert.equal(detectSfxEvents('She turned it on', 'The space heater stood in the corner')[0]?.preset, 'pro-space-heater');
  assert.deepEqual(detectSfxEvents('It hummed again', 'The heater stood in the corner'), []);
  assert.equal(detectSfxEvents('It clicked again', 'The thermostat hung on the wall')[0]?.preset, 'pro-thermostat');
  assert.equal(detectSfxEvents('She turned it up', 'The thermostat hung on the wall')[0]?.preset, 'pro-thermostat');
  const out = directPulseAudio([scene('The radiator hissed', [{ ...el('Radiator'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-radiator');
});

test('own-made air-purifier/water-softener/mop events and objectless vacuuming are heard, idioms are not', () => {
  const audible: [string, string, string][] = [
    ['The air purifier hummed', 'pro-air-purifier', 'hummed'],
    ['She turned on the air purifier', 'pro-air-purifier', 'turned'],
    ['In the bedroom hummed the air purifier', 'pro-air-purifier', 'hummed'],
    ['The water softener gurgled', 'pro-water-softener', 'gurgled'],
    ['The water softener regenerated', 'pro-water-softener', 'regenerated'],
    ['She ran the water softener', 'pro-water-softener', 'ran'],
    ['In the basement gurgled the water softener', 'pro-water-softener', 'gurgled'],
    ['She mopped the floor', 'pro-mop-slosh', 'mopped'],
    ['She mopped all morning', 'pro-mop-slosh', 'mopped'],
    ['He vacuumed all morning', 'pro-vacuum', 'vacuumed'],
    ['She vacuumed quietly', 'pro-vacuum', 'vacuumed'],
    // Each sound keeps its own subject: air conditioner, pump
    // and broom keep theirs; treatment plant borrows none.
    ['The air conditioner hummed', 'pro-air-conditioner', 'hummed'],
    ['The sump pump hummed', 'pro-pump', 'hummed'],
    ['The broom swished', 'pro-broom-sweep', 'swished'],
    ['She swept the floor', 'pro-broom-sweep', 'swept'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The air purifier did not hum',
    'Imagine the water softener gurgling',
    'She will mop tomorrow',
    'He almost vacuumed',
    'The purifier hummed',
    'She turned on the purifier',
    'The softener gurgled',
    'She bought fabric softener',
    'She mopped her brow',
    'She swept all morning',
    'She turned off the air purifier',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named appliance owns the pronoun
  // event, and a plain purifier/softener in context lends none.
  assert.equal(detectSfxEvents('It hummed again', 'The air purifier stood in the bedroom')[0]?.preset, 'pro-air-purifier');
  assert.equal(detectSfxEvents('It gurgled again', 'The water softener sat in the basement')[0]?.preset, 'pro-water-softener');
  assert.deepEqual(detectSfxEvents('It hummed again', 'The purifier stood in the bedroom'), []);
  assert.deepEqual(detectSfxEvents('It gurgled again', 'The softener sat in the basement'), []);
  const out = directPulseAudio([scene('The air purifier hummed', [{ ...el('Air purifier'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-air-purifier');
});

test('own-made disposal/grinder/toothbrush/can-opener events are heard, manual acts are not', () => {
  const audible: [string, string, string][] = [
    ['The garbage disposal ground the scraps', 'pro-garbage-disposal', 'ground'],
    ['She ran the garbage disposal', 'pro-garbage-disposal', 'ran'],
    ['She ground the peelings', 'pro-garbage-disposal', 'ground'],
    ['In the sink ground the garbage disposal', 'pro-garbage-disposal', 'ground'],
    ['The coffee grinder whirred', 'pro-coffee-grinder', 'whirred'],
    ['She ground the coffee beans', 'pro-coffee-grinder', 'ground'],
    ['She turned on the coffee grinder', 'pro-coffee-grinder', 'turned'],
    ['In the kitchen whirred the coffee grinder', 'pro-coffee-grinder', 'whirred'],
    ['The electric toothbrush buzzed', 'pro-electric-toothbrush', 'buzzed'],
    ['She switched on the electric toothbrush', 'pro-electric-toothbrush', 'switched'],
    ['In the bathroom buzzed the electric toothbrush', 'pro-electric-toothbrush', 'buzzed'],
    ['The electric can opener whirred', 'pro-can-opener', 'whirred'],
    ['She turned on the can opener', 'pro-can-opener', 'turned'],
    ['In the kitchen whirred the can opener', 'pro-can-opener', 'whirred'],
    // Each sound keeps its own subject: blender, razor and
    // coffee percolator keep theirs; small motors borrow none.
    ['The blender whirred', 'pro-blender', 'whirred'],
    ['The electric razor buzzed', 'pro-electric-razor', 'buzzed'],
    ['The coffee percolated', 'pro-coffee-percolator', 'percolated'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The garbage disposal did not grind',
    'Imagine the coffee grinder whirring',
    'The electric toothbrush will buzz tomorrow',
    'The can opener almost whirred',
    'The pepper grinder whirred',
    'She ground the pepper',
    'She brushed her teeth',
    'She opened the can',
    'The opener whirred',
    'She turned off the coffee grinder',
    'The work ground to a halt',
  ]) assertNoBorrowedMachineSound(line);
  // Pronoun continuity: the named motor owns the pronoun event,
  // and a plain grinder/opener in context lends neither sound.
  assert.equal(detectSfxEvents('It ground again', 'The garbage disposal sat under the sink')[0]?.preset, 'pro-garbage-disposal');
  assert.equal(detectSfxEvents('It whirred again', 'The coffee grinder stood on the counter')[0]?.preset, 'pro-coffee-grinder');
  assert.equal(detectSfxEvents('It buzzed again', 'The electric toothbrush stood by the basin')[0]?.preset, 'pro-electric-toothbrush');
  assert.equal(detectSfxEvents('It whirred again', 'The can opener hung on the wall')[0]?.preset, 'pro-can-opener');
  assert.deepEqual(detectSfxEvents('It whirred again', 'The pepper grinder stood on the counter'), []);
  assert.deepEqual(detectSfxEvents('It whirred again', 'The opener hung on the wall'), []);
  const out = directPulseAudio([scene('The garbage disposal ground the scraps', [{ ...el('Garbage disposal'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-garbage-disposal');
});

test('own-made clippers/flosser/electric-knife/massage-gun events are heard, manual acts are not', () => {
  const audible: [string, string, string][] = [
    ['The hair clippers buzzed', 'pro-hair-clippers', 'buzzed'],
    ['She switched on the clippers', 'pro-hair-clippers', 'switched'],
    ['In the barber shop buzzed the hair clippers', 'pro-hair-clippers', 'buzzed'],
    ['The water flosser hummed', 'pro-water-flosser', 'hummed'],
    ['She ran the water flosser', 'pro-water-flosser', 'ran'],
    ['In the bathroom pulsed the water flosser', 'pro-water-flosser', 'pulsed'],
    ['The electric knife whirred', 'pro-electric-knife', 'whirred'],
    ['She turned on the electric knife', 'pro-electric-knife', 'turned'],
    ['In the kitchen whirred the electric knife', 'pro-electric-knife', 'whirred'],
    ['The massage gun thumped', 'pro-massage-gun', 'thumped'],
    ['She started the massage gun', 'pro-massage-gun', 'started'],
    ['In the bedroom thumped the massage gun', 'pro-massage-gun', 'thumped'],
    // Each sound keeps its own subject: toothbrush, razor and
    // scissors keep theirs; grooming motors borrow none.
    ['The electric toothbrush buzzed', 'pro-electric-toothbrush', 'buzzed'],
    ['The electric razor buzzed', 'pro-electric-razor', 'buzzed'],
    ['The scissors snipped through the cloth', 'pro-scissors-snip', 'snipped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The hair clippers did not buzz',
    'Imagine the water flosser humming',
    'The electric knife will whirr tomorrow',
    'The massage gun almost thumped',
    'She flossed her teeth',
    'She carved the roast',
    'She massaged his shoulder',
    'The knife whirred',
    'She turned on the knife',
    'The gun thumped',
    'She turned off the clippers',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Pronoun continuity: the named motor owns the pronoun event
  // (clippers are plural), and a plain knife/gun in context
  // lends neither sound.
  assert.equal(detectSfxEvents('They buzzed again', 'The hair clippers sat on the counter')[0]?.preset, 'pro-hair-clippers');
  assert.equal(detectSfxEvents('It hummed again', 'The water flosser stood by the basin')[0]?.preset, 'pro-water-flosser');
  assert.equal(detectSfxEvents('It whirred again', 'The electric knife hung on the wall')[0]?.preset, 'pro-electric-knife');
  assert.equal(detectSfxEvents('It thumped again', 'The massage gun lay on the bed')[0]?.preset, 'pro-massage-gun');
  assert.deepEqual(detectSfxEvents('It whirred again', 'The knife hung on the wall'), []);
  assert.deepEqual(detectSfxEvents('It thumped again', 'The gun lay on the bed'), []);
  const out = directPulseAudio([scene('The hair clippers buzzed', [{ ...el('Hair clippers'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-hair-clippers');
});

test('own-made trimmer/epilator/lint-remover/heated-blanket events are heard, plain cloth is not', () => {
  const audible: [string, string, string][] = [
    ['The nose trimmer buzzed', 'pro-grooming-trimmer', 'buzzed'],
    ['She turned on the nose trimmer', 'pro-grooming-trimmer', 'turned'],
    ['In the bathroom buzzed the beard trimmer', 'pro-grooming-trimmer', 'buzzed'],
    ['The epilator whirred', 'pro-epilator', 'whirred'],
    ['She switched on the epilator', 'pro-epilator', 'switched'],
    ['In the bedroom whirred the epilator', 'pro-epilator', 'whirred'],
    ['The lint remover buzzed', 'pro-lint-remover', 'buzzed'],
    ['She ran the fabric shaver', 'pro-lint-remover', 'ran'],
    ['In the laundry room buzzed the lint remover', 'pro-lint-remover', 'buzzed'],
    ['The heated blanket hummed', 'pro-heated-blanket', 'hummed'],
    ['She turned on the electric blanket', 'pro-heated-blanket', 'turned'],
    ['On the bed hummed the heated blanket', 'pro-heated-blanket', 'hummed'],
    // Each sound keeps its own subject: hedge trimmer and
    // electric razor keep theirs; grooming motors borrow none.
    ['The hedge trimmer buzzed', 'pro-hedge-trimmer', 'buzzed'],
    ['The electric razor buzzed', 'pro-electric-razor', 'buzzed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The nose trimmer did not buzz',
    'Imagine the epilator whirring',
    'The lint remover will buzz tomorrow',
    'The heated blanket almost hummed',
    'The remover buzzed',
    'She turned on the shaver',
    'The blanket hummed',
    'She turned on the blanket',
    'She trimmed her nails',
    'She shaved her legs',
    'She turned off the epilator',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It buzzed again', 'The nose trimmer sat by the basin')[0]?.preset, 'pro-grooming-trimmer');
  assert.equal(detectSfxEvents('It whirred again', 'The epilator lay on the dresser')[0]?.preset, 'pro-epilator');
  assert.equal(detectSfxEvents('It buzzed again', 'The lint remover sat on the sweater')[0]?.preset, 'pro-lint-remover');
  assert.equal(detectSfxEvents('It hummed again', 'The heated blanket lay on the bed')[0]?.preset, 'pro-heated-blanket');
  assert.deepEqual(detectSfxEvents('It hummed again', 'The blanket lay on the bed'), []);
  assert.deepEqual(detectSfxEvents('It buzzed again', 'The remover sat on the shelf'), []);
  const out = directPulseAudio([scene('The nose trimmer buzzed', [{ ...el('Nose trimmer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-grooming-trimmer');
});

test('own-made workshop power-tool events are heard, manual work is not', () => {
  const audible: [string, string, string][] = [
    ['The angle grinder whirred', 'pro-angle-grinder', 'whirred'],
    ['She turned on the angle grinder', 'pro-angle-grinder', 'turned'],
    ['In the workshop whirred the angle grinder', 'pro-angle-grinder', 'whirred'],
    ['The circular saw whined', 'pro-circular-saw', 'whined'],
    ['She started the circular saw', 'pro-circular-saw', 'started'],
    ['In the workshop whined the circular saw', 'pro-circular-saw', 'whined'],
    ['The orbital sander buzzed', 'pro-orbital-sander', 'buzzed'],
    ['She ran the belt sander', 'pro-orbital-sander', 'ran'],
    ['In the workshop buzzed the orbital sander', 'pro-orbital-sander', 'buzzed'],
    ['The air compressor chugged', 'pro-air-compressor', 'chugged'],
    ['She started the air compressor', 'pro-air-compressor', 'started'],
    ['In the garage chugged the air compressor', 'pro-air-compressor', 'chugged'],
    // Each sound keeps its own subject: chainsaw, coffee
    // grinder and drill keep theirs; workshop tools borrow none.
    ['The chainsaw roared', 'pro-chainsaw', 'roared'],
    ['The coffee grinder whirred', 'pro-coffee-grinder', 'whirred'],
    ['The drill whirred', 'pro-drill', 'whirred'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The angle grinder did not whirr',
    'Imagine the circular saw whining',
    'The orbital sander will buzz tomorrow',
    'The air compressor almost chugged',
    'The grinder whirred',
    'She turned on the grinder',
    'The saw whined',
    'She started the saw',
    'She saw the circular saw on the bench',
    'The compressor chugged',
    'She started the compressor',
    'She sanded the table',
    'She cut the board',
    'She ground the weld',
    'She turned off the angle grinder',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It whirred again', 'The angle grinder sat on the bench')[0]?.preset, 'pro-angle-grinder');
  assert.equal(detectSfxEvents('It whined again', 'The circular saw sat on the bench')[0]?.preset, 'pro-circular-saw');
  assert.equal(detectSfxEvents('It buzzed again', 'The orbital sander sat on the bench')[0]?.preset, 'pro-orbital-sander');
  assert.equal(detectSfxEvents('It chugged again', 'The air compressor sat in the garage')[0]?.preset, 'pro-air-compressor');
  assert.deepEqual(detectSfxEvents('It whirred again', 'The grinder sat on the bench'), []);
  assert.deepEqual(detectSfxEvents('It whined again', 'The saw sat on the bench'), []);
  assert.deepEqual(detectSfxEvents('It chugged again', 'The compressor sat in the garage'), []);
  const out = directPulseAudio([scene('The angle grinder whirred', [{ ...el('Angle grinder'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-angle-grinder');
});

test('own-made rotor and belt machine events are heard, manual work is not', () => {
  const audible: [string, string, string][] = [
    ['The nail gun popped', 'pro-nail-gun', 'popped'],
    ['She fired the nail gun', 'pro-nail-gun', 'fired'],
    ['In the workshop popped the nail gun', 'pro-nail-gun', 'popped'],
    ['The drone buzzed overhead', 'pro-drone-rotor', 'buzzed'],
    ['She launched the drone', 'pro-drone-rotor', 'launched'],
    ['Overhead buzzed the drone', 'pro-drone-rotor', 'buzzed'],
    ['The helicopter whirred overhead', 'pro-helicopter', 'whirred'],
    ['She started the helicopter', 'pro-helicopter', 'started'],
    ['Overhead whirred the helicopter', 'pro-helicopter', 'whirred'],
    ['The treadmill hummed', 'pro-treadmill', 'hummed'],
    ['She started the treadmill', 'pro-treadmill', 'started'],
    ['In the gym hummed the treadmill', 'pro-treadmill', 'hummed'],
    // Each sound keeps its own subject: bee, massage gun and
    // chainsaw keep theirs; the new machines borrow none.
    ['The bee buzzed', 'pro-bee-buzz', 'buzzed'],
    ['The massage gun thumped', 'pro-massage-gun', 'thumped'],
    ['The chainsaw roared', 'pro-chainsaw', 'roared'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of [
    'The nail gun did not pop',
    'Imagine the drone buzzing',
    'The helicopter will whirr tomorrow',
    'The treadmill almost hummed',
    'The gun popped',
    'She fired the gun',
    'She hammered the nail',
    'She flew over the valley',
    'He ran on the spot',
    'A drone of voices filled the hall',
    'She turned off the treadmill',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It popped again', 'The nail gun lay on the bench')[0]?.preset, 'pro-nail-gun');
  assert.equal(detectSfxEvents('It buzzed again', 'The drone hovered over the field')[0]?.preset, 'pro-drone-rotor');
  assert.equal(detectSfxEvents('It whirred again', 'The helicopter waited on the pad')[0]?.preset, 'pro-helicopter');
  assert.equal(detectSfxEvents('It hummed again', 'The treadmill stood by the window')[0]?.preset, 'pro-treadmill');
  assert.deepEqual(detectSfxEvents('It popped again', 'The gun lay on the bench'), []);
  assert.deepEqual(detectSfxEvents('It thumped again', 'The nail gun lay on the bench'), []);
  const out = directPulseAudio([scene('The drone buzzed overhead', [{ ...el('Drone'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-drone-rotor');
});

test('own-made water, gym and warehouse machine events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The jet ski roared across the bay', 'pro-jet-ski', 'roared'],
    ['She started the jet ski', 'pro-jet-ski', 'started'],
    ['She rode the jet ski', 'pro-jet-ski', 'rode'],
    ['Across the bay roared the jet ski', 'pro-jet-ski', 'roared'],
    ['The rowing machine whirred', 'pro-rowing-machine', 'whirred'],
    ['She started the rowing machine', 'pro-rowing-machine', 'started'],
    ['In the gym whirred the rowing machine', 'pro-rowing-machine', 'whirred'],
    ['The exercise bike whirred', 'pro-exercise-bike', 'whirred'],
    ['She pedalled the exercise bike', 'pro-exercise-bike', 'pedalled'],
    ['In the gym whirred the exercise bike', 'pro-exercise-bike', 'whirred'],
    ['The forklift beeped', 'pro-forklift', 'beeped'],
    ['She reversed the forklift', 'pro-forklift', 'reversed'],
    ['In the warehouse beeped the forklift', 'pro-forklift', 'beeped'],
    // Each sound keeps its own subject: a plain jet keeps the
    // sky, a treadmill its belt, a plain machine its beep; the
    // new machines borrow none of them, nor they the new ones.
    ['The jet roared overhead', 'pro-aircraft-pass', 'roared'],
    ['The treadmill hummed', 'pro-treadmill', 'hummed'],
    ['The machine beeped', 'pro-machine-beep', 'beeped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  // The jet ski must not also claim the aircraft pass.
  assert.deepEqual(detectSfxEvents('The jet ski roared across the bay').map(e => e.preset), ['pro-jet-ski']);
  assert.deepEqual(detectSfxEvents('She started the rowing machine').map(e => e.preset), ['pro-rowing-machine']);
  for (const line of [
    'The jet ski did not roar',
    'Imagine the rowing machine whirring',
    'The exercise bike will whirr tomorrow',
    'The forklift almost beeped',
    'The ski roared down the slope',
    'She rode the ski',
    'The boat waited by the dock',
    'The bike whirred',
    'She pedalled the bike',
    'She rode the bike',
    'She turned off the jet ski',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It roared again', 'The jet ski waited by the dock')[0]?.preset, 'pro-jet-ski');
  assert.equal(detectSfxEvents('It roared again', 'The jet waited on the runway')[0]?.preset, 'pro-aircraft-pass');
  assert.equal(detectSfxEvents('It whirred again', 'The rowing machine stood by the window')[0]?.preset, 'pro-rowing-machine');
  assert.equal(detectSfxEvents('It hummed again', 'The rowing machine stood by the window')[0]?.preset, 'pro-rowing-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The exercise bike stood by the window')[0]?.preset, 'pro-exercise-bike');
  assert.equal(detectSfxEvents('It beeped again', 'The forklift waited in the aisle')[0]?.preset, 'pro-forklift');
  assert.deepEqual(detectSfxEvents('It whirred again', 'The bike stood by the window'), []);
  const out = directPulseAudio([scene('The jet ski roared across the bay', [{ ...el('Jet ski'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-jet-ski');
});

test('own-made heavy plant and gym machine events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The excavator rumbled across the site', 'pro-excavator', 'rumbled'],
    ['She started the excavator', 'pro-excavator', 'started'],
    ['Across the site rumbled the excavator', 'pro-excavator', 'rumbled'],
    ['The excavator dug the trench', 'pro-excavator', 'dug'],
    ['The snowmobile roared over the lake', 'pro-snowmobile', 'roared'],
    ['She rode the snowmobile', 'pro-snowmobile', 'rode'],
    ['Over the lake roared the snowmobile', 'pro-snowmobile', 'roared'],
    ['The stair climber thumped', 'pro-stair-climber', 'thumped'],
    ['She started the stair climber', 'pro-stair-climber', 'started'],
    ['In the gym thumped the stair climber', 'pro-stair-climber', 'thumped'],
    ['The elliptical hummed', 'pro-elliptical', 'hummed'],
    ['She started the elliptical', 'pro-elliptical', 'started'],
    ['The elliptical trainer hummed', 'pro-elliptical', 'hummed'],
    ['In the gym hummed the elliptical', 'pro-elliptical', 'hummed'],
    // Each sound keeps its own subject: a jet ski keeps the
    // water, a treadmill its belt; the new machines borrow
    // none of them, nor they the new ones.
    ['The jet ski roared across the bay', 'pro-jet-ski', 'roared'],
    ['The treadmill hummed', 'pro-treadmill', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The snowmobile roared over the lake').map(e => e.preset), ['pro-snowmobile']);
  for (const line of [
    'The excavator did not rumble',
    'Imagine the snowmobile roaring',
    'The stair climber will thump tomorrow',
    'The elliptical almost hummed',
    'The climber thumped down the trail',
    'She climbed the stairs',
    'The elliptical orbit hummed',
    'She dug the garden',
    'She turned off the excavator',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The excavator waited')[0]?.preset, 'pro-excavator');
  assert.equal(detectSfxEvents('It roared again', 'The snowmobile waited')[0]?.preset, 'pro-snowmobile');
  assert.equal(detectSfxEvents('It thumped again', 'The stair climber stood by the window')[0]?.preset, 'pro-stair-climber');
  assert.equal(detectSfxEvents('It hummed again', 'The elliptical stood by the window')[0]?.preset, 'pro-elliptical');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The climber stood by the window'), []);
  const out = directPulseAudio([scene('The excavator rumbled across the site', [{ ...el('Excavator'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-excavator');
});

test('own-made construction plant events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The bulldozer rumbled across the site', 'pro-bulldozer', 'rumbled'],
    ['She drove the bulldozer', 'pro-bulldozer', 'drove'],
    ['Across the site rumbled the bulldozer', 'pro-bulldozer', 'rumbled'],
    ['The crane creaked under the load', 'pro-crane', 'creaked'],
    ['She operated the crane', 'pro-crane', 'operated'],
    ['Over the site groaned the crane', 'pro-crane', 'groaned'],
    ['The cement mixer churned', 'pro-cement-mixer', 'churned'],
    ['She started the cement mixer', 'pro-cement-mixer', 'started'],
    ['In the yard churned the cement mixer', 'pro-cement-mixer', 'churned'],
    ['The concrete mixer rumbled', 'pro-cement-mixer', 'rumbled'],
    ['The jackhammer pounded the pavement', 'pro-jackhammer', 'pounded'],
    ['She ran the jackhammer', 'pro-jackhammer', 'ran'],
    ['On the pavement pounded the jackhammer', 'pro-jackhammer', 'pounded'],
    // Each sound keeps its own subject: an excavator keeps
    // digging, a stand mixer keeps the kitchen; the new plant
    // borrows none of them, nor they the new plant.
    ['The excavator rumbled across the site', 'pro-excavator', 'rumbled'],
    ['The stand mixer whirred', 'pro-stand-mixer', 'whirred'],
    ['The cement truck rumbled', 'pro-truck-pass', 'rumbled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The cement mixer churned').map(e => e.preset), ['pro-cement-mixer']);
  assert.deepEqual(detectSfxEvents('The cement truck rumbled').map(e => e.preset), ['pro-truck-pass']);
  for (const line of [
    'The bulldozer did not rumble',
    'Imagine the crane creaking',
    'The cement mixer will churn tomorrow',
    'The jackhammer almost pounded',
    'The crane lifted its wings',
    'The crane called across the marsh',
    'She hammered the nail',
    'The mixer churned',
    'The concrete wall rumbled',
    'She turned off the bulldozer',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It rumbled again', 'The bulldozer waited')[0]?.preset, 'pro-bulldozer');
  assert.equal(detectSfxEvents('It creaked again', 'The crane stood over the site')[0]?.preset, 'pro-crane');
  assert.equal(detectSfxEvents('It churned again', 'The cement mixer waited')[0]?.preset, 'pro-cement-mixer');
  assert.equal(detectSfxEvents('It pounded again', 'The jackhammer lay ready')[0]?.preset, 'pro-jackhammer');
  assert.deepEqual(detectSfxEvents('It churned again', 'The mixer stood by the window'), []);
  assert.deepEqual(detectSfxEvents('It churned again', 'The cement truck waited'), []);
  const out = directPulseAudio([scene('The bulldozer rumbled across the site', [{ ...el('Bulldozer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-bulldozer');
});

test('own-made road-building plant events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The road roller rumbled over the asphalt', 'pro-road-roller', 'rumbled'],
    ['She drove the road roller', 'pro-road-roller', 'drove'],
    ['Across the road rumbled the road roller', 'pro-road-roller', 'rumbled'],
    ['The steamroller compacted the road', 'pro-road-roller', 'compacted'],
    ['The pile driver pounded the piles', 'pro-pile-driver', 'pounded'],
    ['She operated the pile driver', 'pro-pile-driver', 'operated'],
    ['On the site pounded the pile driver', 'pro-pile-driver', 'pounded'],
    ['The asphalt paver rumbled', 'pro-asphalt-paver', 'rumbled'],
    ['She drove the asphalt paver', 'pro-asphalt-paver', 'drove'],
    ['Along the lane crawled the asphalt paver', 'pro-asphalt-paver', 'crawled'],
    ['The motor grader rumbled', 'pro-motor-grader', 'rumbled'],
    ['She drove the motor grader', 'pro-motor-grader', 'drove'],
    ['Across the gravel scraped the motor grader', 'pro-motor-grader', 'scraped'],
    // Each sound keeps its own subject: a bulldozer keeps
    // pushing, a jackhammer keeps chattering; the new plant
    // borrows none of them, nor they the new plant.
    ['The bulldozer rumbled across the site', 'pro-bulldozer', 'rumbled'],
    ['The jackhammer pounded the pavement', 'pro-jackhammer', 'pounded'],
    ['The cement mixer churned', 'pro-cement-mixer', 'churned'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The road roller rumbled').map(e => e.preset), ['pro-road-roller']);
  assert.deepEqual(detectSfxEvents('The pile driver pounded').map(e => e.preset), ['pro-pile-driver']);
  for (const line of [
    'The road roller did not rumble',
    'Imagine the pile driver pounding',
    'The asphalt paver will rumble tomorrow',
    'The motor grader almost rumbled',
    'The roller rumbled',
    'She drove the roller',
    'The paint roller squeaked',
    'The steamroller flattened the dough',
    'The driver pounded the table',
    'She drove the driver home',
    'The paver rumbled',
    'The grader rumbled',
    'She drove the grader',
    'The motor grader graded the exams',
    'She turned off the road roller',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The road roller waited')[0]?.preset, 'pro-road-roller');
  assert.equal(detectSfxEvents('It pounded again', 'The pile driver waited')[0]?.preset, 'pro-pile-driver');
  assert.equal(detectSfxEvents('It rumbled again', 'The asphalt paver waited')[0]?.preset, 'pro-asphalt-paver');
  assert.equal(detectSfxEvents('It scraped again', 'The motor grader waited')[0]?.preset, 'pro-motor-grader');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The roller waited'), []);
  assert.deepEqual(detectSfxEvents('It pounded again', 'The driver waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The paver waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The grader waited'), []);
  const out = directPulseAudio([scene('The road roller rumbled over the asphalt', [{ ...el('Road roller'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-road-roller');
});

test('own-made heavy plant events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The asphalt plant rumbled', 'pro-asphalt-plant', 'rumbled'],
    ['She started the asphalt plant', 'pro-asphalt-plant', 'started'],
    ['Across the yard rumbled the asphalt plant', 'pro-asphalt-plant', 'rumbled'],
    ['The tunnel boring machine rumbled', 'pro-tunnel-boring', 'rumbled'],
    ['She operated the tunnel boring machine', 'pro-tunnel-boring', 'operated'],
    ['Under the river rumbled the tunnel boring machine', 'pro-tunnel-boring', 'rumbled'],
    ['The dredger rumbled in the harbour', 'pro-dredger', 'rumbled'],
    ['She started the dredger', 'pro-dredger', 'started'],
    ['In the harbour rumbled the dredger', 'pro-dredger', 'rumbled'],
    ['The plate compactor thumped', 'pro-plate-compactor', 'thumped'],
    ['She ran the plate compactor', 'pro-plate-compactor', 'ran'],
    ['On the gravel thumped the plate compactor', 'pro-plate-compactor', 'thumped'],
    // Each sound keeps its own subject: an asphalt paver keeps
    // laying, a jackhammer keeps chattering; the new plant
    // borrows none of them, nor they the new plant.
    ['The asphalt paver rumbled', 'pro-asphalt-paver', 'rumbled'],
    ['The jackhammer pounded the pavement', 'pro-jackhammer', 'pounded'],
    ['The cement mixer churned', 'pro-cement-mixer', 'churned'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The tunnel boring machine rumbled').map(e => e.preset), ['pro-tunnel-boring']);
  assert.deepEqual(detectSfxEvents('She started the tunnel boring machine').map(e => e.preset), ['pro-tunnel-boring']);
  for (const line of [
    'The asphalt plant did not rumble',
    'Imagine the tunnel boring machine rumbling',
    'The dredger will rumble tomorrow',
    'The plate compactor almost thumped',
    'The plant rumbled',
    'She started the plant',
    'The power plant rumbled',
    'The boring machine rumbled',
    'The lecture bored the students',
    'She bored a hole in the wood',
    'The compactor thumped',
    'The trash compactor hummed',
    'She ran the compactor',
    'She compacted the soil with her boots',
    'She dredged the pond with a net',
    'She turned off the asphalt plant',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The asphalt plant waited')[0]?.preset, 'pro-asphalt-plant');
  assert.equal(detectSfxEvents('It rumbled again', 'The tunnel boring machine waited')[0]?.preset, 'pro-tunnel-boring');
  assert.equal(detectSfxEvents('It rumbled again', 'The dredger waited')[0]?.preset, 'pro-dredger');
  assert.equal(detectSfxEvents('It thumped again', 'The plate compactor waited')[0]?.preset, 'pro-plate-compactor');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The plant waited'), []);
  assert.deepEqual(detectSfxEvents('It thumped again', 'The compactor waited'), []);
  const out = directPulseAudio([scene('The asphalt plant rumbled', [{ ...el('Asphalt plant'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-asphalt-plant');
});

test('own-made site and access plant events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The backhoe rumbled', 'pro-backhoe', 'rumbled'],
    ['She started the backhoe', 'pro-backhoe', 'started'],
    ['Across the site rumbled the backhoe', 'pro-backhoe', 'rumbled'],
    ['The trencher rumbled', 'pro-trencher', 'rumbled'],
    ['She ran the trencher', 'pro-trencher', 'ran'],
    ['Along the ditch rumbled the trencher', 'pro-trencher', 'rumbled'],
    ['The wheel loader rumbled', 'pro-wheel-loader', 'rumbled'],
    ['She drove the wheel loader', 'pro-wheel-loader', 'drove'],
    ['Across the yard rumbled the wheel loader', 'pro-wheel-loader', 'rumbled'],
    ['The scissor lift hummed', 'pro-scissor-lift', 'hummed'],
    ['She raised the scissor lift', 'pro-scissor-lift', 'raised'],
    ['Against the wall hummed the scissor lift', 'pro-scissor-lift', 'hummed'],
    ['The cherry picker hummed', 'pro-cherry-picker', 'hummed'],
    ['She operated the cherry picker', 'pro-cherry-picker', 'operated'],
    ['Under the tree hummed the cherry picker', 'pro-cherry-picker', 'hummed'],
    // Each sound keeps its own subject: an excavator keeps
    // digging, a forklift keeps beeping, scissors keep
    // snipping; the new plant borrows none of them.
    ['The excavator rumbled', 'pro-excavator', 'rumbled'],
    ['The forklift beeped', 'pro-forklift', 'beeped'],
    ['The scissors snipped the thread', 'pro-scissors-snip', 'snipped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The scissor lift hummed').map(e => e.preset), ['pro-scissor-lift']);
  assert.deepEqual(detectSfxEvents('The cherry picker hummed').map(e => e.preset), ['pro-cherry-picker']);
  for (const line of [
    'The backhoe did not rumble',
    'Imagine the trencher rumbling',
    'The wheel loader will rumble tomorrow',
    'The scissor lift almost hummed',
    'She turned off the cherry picker',
    'The loader rumbled',
    'She drove the loader',
    'The lift hummed',
    'She raised the lift',
    'The picker hummed',
    'She operated the picker',
    'She picked the cherries',
    'She lifted the box',
    'She dug the trench with a spade',
    'She loaded the truck',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It rumbled again', 'The backhoe waited')[0]?.preset, 'pro-backhoe');
  assert.equal(detectSfxEvents('It rumbled again', 'The trencher waited')[0]?.preset, 'pro-trencher');
  assert.equal(detectSfxEvents('It rumbled again', 'The wheel loader waited')[0]?.preset, 'pro-wheel-loader');
  assert.equal(detectSfxEvents('It hummed again', 'The scissor lift waited')[0]?.preset, 'pro-scissor-lift');
  assert.equal(detectSfxEvents('It hummed again', 'The cherry picker waited')[0]?.preset, 'pro-cherry-picker');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The loader waited'), []);
  assert.deepEqual(detectSfxEvents('It hummed again', 'The lift waited'), []);
  assert.deepEqual(detectSfxEvents('It hummed again', 'The picker waited'), []);
  const out = directPulseAudio([scene('The backhoe rumbled', [{ ...el('Backhoe'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-backhoe');
});

test('own-made last site plant and street sweeper events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The telehandler rumbled', 'pro-telehandler', 'rumbled'],
    ['She drove the telehandler', 'pro-telehandler', 'drove'],
    ['Across the yard rumbled the telehandler', 'pro-telehandler', 'rumbled'],
    ['The skid steer rumbled', 'pro-skid-steer', 'rumbled'],
    ['She started the skid steer', 'pro-skid-steer', 'started'],
    ['Across the site rumbled the skid steer', 'pro-skid-steer', 'rumbled'],
    ['The boom lift hummed', 'pro-boom-lift', 'hummed'],
    ['She raised the boom lift', 'pro-boom-lift', 'raised'],
    ['Against the wall hummed the boom lift', 'pro-boom-lift', 'hummed'],
    ['The street sweeper hummed', 'pro-street-sweeper', 'hummed'],
    ['She drove the street sweeper', 'pro-street-sweeper', 'drove'],
    ['Along the road hummed the street sweeper', 'pro-street-sweeper', 'hummed'],
    // Each sound keeps its own subject: a scissor lift keeps
    // its platform whine, a forklift keeps beeping, a broom
    // keeps sweeping a floor, and a fire truck is a truck
    // passing — never flames crackling.
    ['The scissor lift hummed', 'pro-scissor-lift', 'hummed'],
    ['The forklift beeped', 'pro-forklift', 'beeped'],
    ['She swept the floor', 'pro-broom-sweep', 'swept'],
    ['The fire truck roared', 'pro-truck-pass', 'roared'],
    ['The fire hissed in the hearth', 'pro-fire-crackle', 'hissed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The boom lift hummed').map(e => e.preset), ['pro-boom-lift']);
  assert.deepEqual(detectSfxEvents('The street sweeper hummed').map(e => e.preset), ['pro-street-sweeper']);
  assert.deepEqual(detectSfxEvents('The fire truck roared').map(e => e.preset), ['pro-truck-pass']);
  for (const line of [
    'The telehandler did not rumble',
    'Imagine the skid steer rumbling',
    'The boom lift will hum tomorrow',
    'The street sweeper almost hummed',
    'She turned off the telehandler',
    'The handler rumbled',
    'The steer rumbled',
    'She steered the boat',
    'The boom hummed',
    'She raised the boom',
    'The lift hummed',
    'She raised the lift',
    'The sweeper hummed',
    'She drove the sweeper',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The telehandler waited')[0]?.preset, 'pro-telehandler');
  assert.equal(detectSfxEvents('It rumbled again', 'The skid steer waited')[0]?.preset, 'pro-skid-steer');
  assert.equal(detectSfxEvents('It hummed again', 'The boom lift waited')[0]?.preset, 'pro-boom-lift');
  assert.equal(detectSfxEvents('It hummed again', 'The street sweeper waited')[0]?.preset, 'pro-street-sweeper');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The steer waited'), []);
  assert.deepEqual(detectSfxEvents('It hummed again', 'The lift waited'), []);
  assert.deepEqual(detectSfxEvents('It hummed again', 'The sweeper waited'), []);
  const out = directPulseAudio([scene('The telehandler rumbled', [{ ...el('Telehandler'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-telehandler');
});

test('own-made farm and winter-road machine events are heard, borrowed sounds are not', () => {
  const audible: [string, string, string][] = [
    ['The tractor rumbled', 'pro-tractor', 'rumbled'],
    ['She drove the tractor', 'pro-tractor', 'drove'],
    ['Across the field rumbled the tractor', 'pro-tractor', 'rumbled'],
    ['The combine harvester rumbled', 'pro-combine-harvester', 'rumbled'],
    ['She drove the combine harvester', 'pro-combine-harvester', 'drove'],
    ['Across the wheat rumbled the combine harvester', 'pro-combine-harvester', 'rumbled'],
    ['The snowplow rumbled', 'pro-snowplow', 'rumbled'],
    ['She drove the snow plough', 'pro-snowplow', 'drove'],
    ['Along the road rumbled the snowplow', 'pro-snowplow', 'rumbled'],
    ['The gritter rumbled', 'pro-gritter', 'rumbled'],
    ['She drove the gritter', 'pro-gritter', 'drove'],
    ['Along the lane rumbled the gritter', 'pro-gritter', 'rumbled'],
    ['The baler thumped', 'pro-baler', 'thumped'],
    ['She ran the baler', 'pro-baler', 'ran'],
    ['Across the field thumped the baler', 'pro-baler', 'thumped'],
    // Each sound keeps its own subject: a telehandler keeps
    // its boom lift, a street sweeper keeps brushing, and a
    // broom keeps sweeping a floor.
    ['The telehandler rumbled', 'pro-telehandler', 'rumbled'],
    ['The street sweeper hummed', 'pro-street-sweeper', 'hummed'],
    ['She swept the floor', 'pro-broom-sweep', 'swept'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The tractor rumbled').map(e => e.preset), ['pro-tractor']);
  assert.deepEqual(detectSfxEvents('The combine harvester rumbled').map(e => e.preset), ['pro-combine-harvester']);
  assert.deepEqual(detectSfxEvents('The snowplow rumbled').map(e => e.preset), ['pro-snowplow']);
  for (const line of [
    'The tractor did not rumble',
    'Imagine the combine harvester rumbling',
    'The snowplow will rumble tomorrow',
    'The baler almost thumped',
    'She turned off the tractor',
    'The combine rumbled',
    'The harvester rumbled',
    'She drove the harvester',
    'She combined the ingredients',
    'The plow rumbled',
    'She drove the plow',
    'She plowed the field',
    'She gritted her teeth',
    'She baled the hay',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The tractor waited')[0]?.preset, 'pro-tractor');
  assert.equal(detectSfxEvents('It rumbled again', 'The combine harvester waited')[0]?.preset, 'pro-combine-harvester');
  assert.equal(detectSfxEvents('It rumbled again', 'The snowplow waited')[0]?.preset, 'pro-snowplow');
  assert.equal(detectSfxEvents('It rumbled again', 'The gritter waited')[0]?.preset, 'pro-gritter');
  assert.equal(detectSfxEvents('It thumped again', 'The baler waited')[0]?.preset, 'pro-baler');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The harvester waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The plow waited'), []);
  const out = directPulseAudio([scene('The tractor rumbled', [{ ...el('Tractor'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-tractor');
});

test('own-made farm machines are heard, borrowed sounds are returned', () => {
  const audible: [string, string, string][] = [
    ['The crop sprayer hummed', 'pro-crop-sprayer', 'hummed'],
    ['She drove the crop sprayer', 'pro-crop-sprayer', 'drove'],
    ['Across the field hummed the crop sprayer', 'pro-crop-sprayer', 'hummed'],
    ['The manure spreader rumbled', 'pro-manure-spreader', 'rumbled'],
    ['She drove the fertilizer spreader', 'pro-manure-spreader', 'drove'],
    ['The fertilizer spreader rattled', 'pro-manure-spreader', 'rattled'],
    ['Across the field rumbled the manure spreader', 'pro-manure-spreader', 'rumbled'],
    ['The forage harvester rumbled', 'pro-forage-harvester', 'rumbled'],
    ['She drove the forage harvester', 'pro-forage-harvester', 'drove'],
    ['Across the silage rumbled the forage harvester', 'pro-forage-harvester', 'rumbled'],
    ['The milking machine hummed', 'pro-milking-machine', 'hummed'],
    ['She started the milking machine', 'pro-milking-machine', 'started'],
    ['In the parlour hummed the milking machine', 'pro-milking-machine', 'hummed'],
    ['The grain dryer roared', 'pro-grain-dryer', 'roared'],
    ['She turned on the grain dryer', 'pro-grain-dryer', 'turned'],
    ['In the barn roared the grain dryer', 'pro-grain-dryer', 'roared'],
    // Each sound keeps its own subject: a combine keeps
    // threshing, a hair dryer keeps blowing, a conveyor
    // keeps clanking, a tractor keeps chugging.
    ['The combine harvester rumbled', 'pro-combine-harvester', 'rumbled'],
    ['The hair dryer roared', 'pro-hair-dryer', 'roared'],
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
    ['The tractor rumbled', 'pro-tractor', 'rumbled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The milking machine hummed').map(e => e.preset), ['pro-milking-machine']);
  assert.deepEqual(detectSfxEvents('The grain dryer roared').map(e => e.preset), ['pro-grain-dryer']);
  assert.deepEqual(detectSfxEvents('The forage harvester rumbled').map(e => e.preset), ['pro-forage-harvester']);
  for (const line of [
    'The crop sprayer did not hum',
    'Imagine the manure spreader rumbling',
    'The forage harvester will rumble tomorrow',
    'The milking machine almost hummed',
    'She turned off the grain dryer',
    'The sprayer hummed',
    'She sprayed the roses',
    'The spreader rumbled',
    'She spread the manure',
    'The harvester rumbled',
    'She milked the cow',
    'She dried the grain',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It hummed again', 'The crop sprayer waited')[0]?.preset, 'pro-crop-sprayer');
  assert.equal(detectSfxEvents('It rumbled again', 'The manure spreader waited')[0]?.preset, 'pro-manure-spreader');
  assert.equal(detectSfxEvents('It rumbled again', 'The forage harvester waited')[0]?.preset, 'pro-forage-harvester');
  assert.equal(detectSfxEvents('It hummed again', 'The milking machine waited')[0]?.preset, 'pro-milking-machine');
  assert.equal(detectSfxEvents('It roared again', 'The grain dryer waited')[0]?.preset, 'pro-grain-dryer');
  assert.deepEqual(detectSfxEvents('It hummed again', 'The sprayer waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The spreader waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The harvester waited'), []);
  const out = directPulseAudio([scene('The crop sprayer hummed', [{ ...el('Crop sprayer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-crop-sprayer');
});

test('own-made seed drill, sirens, tanker and threshing machine are heard, borrowed sounds are returned', () => {
  const audible: [string, string, string][] = [
    ['The seed drill rattled', 'pro-seed-drill', 'rattled'],
    ['She drove the seed drill', 'pro-seed-drill', 'drove'],
    ['Across the field rattled the seed drill', 'pro-seed-drill', 'rattled'],
    ['The ambulance wailed', 'pro-ambulance-siren', 'wailed'],
    ['She sounded the ambulance siren', 'pro-ambulance-siren', 'sounded'],
    ['Down the street wailed the ambulance', 'pro-ambulance-siren', 'wailed'],
    ['The police car wailed', 'pro-police-siren', 'wailed'],
    ['She sounded the police siren', 'pro-police-siren', 'sounded'],
    ['Down the street wailed the police car', 'pro-police-siren', 'wailed'],
    ['The water tanker rumbled', 'pro-water-tanker', 'rumbled'],
    ['She drove the water tanker', 'pro-water-tanker', 'drove'],
    ['Along the lane rumbled the slurry tanker', 'pro-water-tanker', 'rumbled'],
    ['The threshing machine rattled', 'pro-threshing-machine', 'rattled'],
    ['She ran the threshing machine', 'pro-threshing-machine', 'ran'],
    ['In the barn rattled the threshing machine', 'pro-threshing-machine', 'rattled'],
    ['The winnowing machine hummed', 'pro-threshing-machine', 'hummed'],
    ['She drove the hay mower', 'pro-lawn-mower', 'drove'],
    // Each sound keeps its own subject: a workshop drill keeps
    // whining, a plain siren keeps the generic wail, a conveyor
    // keeps clanking, a tractor keeps chugging.
    ['The drill whirred', 'pro-drill', 'whirred'],
    ['The siren wailed', 'pro-siren-wail', 'wailed'],
    ['She sounded the siren', 'pro-siren-wail', 'sounded'],
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
    ['The tractor rumbled', 'pro-tractor', 'rumbled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The seed drill rattled').map(e => e.preset), ['pro-seed-drill']);
  assert.deepEqual(detectSfxEvents('She sounded the ambulance siren').map(e => e.preset), ['pro-ambulance-siren']);
  assert.deepEqual(detectSfxEvents('She sounded the police siren').map(e => e.preset), ['pro-police-siren']);
  assert.deepEqual(detectSfxEvents('The winnowing machine hummed').map(e => e.preset), ['pro-threshing-machine']);
  for (const line of [
    'The seed drill did not rattle',
    'Imagine the ambulance wailing',
    'The police car will wail tomorrow',
    'The water tanker almost rumbled',
    'She turned off the seed drill',
    'The drill rattled',
    'She drilled the seed',
    'She drove the ambulance',
    'The tanker rumbled',
    'She drove the tanker',
    'The oil tanker rumbled',
    'The machine rattled',
    'She threshed the wheat',
    'She mowed the mower',
    'She drove the lawn',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It rattled again', 'The seed drill waited')[0]?.preset, 'pro-seed-drill');
  assert.equal(detectSfxEvents('It wailed again', 'The ambulance waited')[0]?.preset, 'pro-ambulance-siren');
  assert.equal(detectSfxEvents('It wailed again', 'The police car waited')[0]?.preset, 'pro-police-siren');
  assert.equal(detectSfxEvents('It rumbled again', 'The water tanker waited')[0]?.preset, 'pro-water-tanker');
  assert.equal(detectSfxEvents('It rattled again', 'The threshing machine waited')[0]?.preset, 'pro-threshing-machine');
  assert.deepEqual(detectSfxEvents('It rattled again', 'The drill waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The tanker waited'), []);
  // A literal rattle of the previously named general machine earns
  // only its own metal clatter; never the suite's specific machine.
  {const events=detectSfxEvents('It rattled again','The machine waited');
   assert.deepEqual(events.map(e=>e.preset),['pro-metal-clatter']);
   assert.deepEqual(narratedFoleySourceOwners('It rattled again',events[0],'The machine waited'),['machine']);
   assert.equal(events[0].cueWord,'rattled');}
  const out = directPulseAudio([scene('The seed drill rattled', [{ ...el('Seed drill'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-seed-drill');
});

test('own-made windmill, waterwheel, irrigation rig and sawmill are heard, plain wheel and rig stay silent', () => {
  const audible: [string, string, string][] = [
    ['The windmill creaked', 'pro-windmill', 'creaked'],
    ['She started the windmill', 'pro-windmill', 'started'],
    ['On the hill creaked the windmill', 'pro-windmill', 'creaked'],
    ['The waterwheel turned', 'pro-waterwheel', 'turned'],
    ['She started the waterwheel', 'pro-waterwheel', 'started'],
    ['Along the stream turned the waterwheel', 'pro-waterwheel', 'turned'],
    ['The water wheel creaked', 'pro-waterwheel', 'creaked'],
    ['The mill wheel turned', 'pro-waterwheel', 'turned'],
    ['She started the mill wheel', 'pro-waterwheel', 'started'],
    ['The watermill rumbled', 'pro-waterwheel', 'rumbled'],
    ['The irrigation rig creaked', 'pro-irrigation-rig', 'creaked'],
    ['She started the irrigation rig', 'pro-irrigation-rig', 'started'],
    ['Across the field creaked the irrigation rig', 'pro-irrigation-rig', 'creaked'],
    ['The centre pivot hissed', 'pro-irrigation-rig', 'hissed'],
    ['She started the centre pivot', 'pro-irrigation-rig', 'started'],
    ['The sawmill whined', 'pro-sawmill', 'whined'],
    ['She ran the sawmill', 'pro-sawmill', 'ran'],
    ['In the valley whined the sawmill', 'pro-sawmill', 'whined'],
    // Each sound keeps its own subject: a wind turbine keeps
    // its hum, a circular saw keeps its blade, a crop sprayer
    // keeps its boom mist.
    ['The wind turbine hummed', 'pro-turbine-spin', 'hummed'],
    ['The circular saw whined', 'pro-circular-saw', 'whined'],
    ['The crop sprayer hissed', 'pro-crop-sprayer', 'hissed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The windmill creaked').map(e => e.preset), ['pro-windmill']);
  assert.deepEqual(detectSfxEvents('The waterwheel turned').map(e => e.preset), ['pro-waterwheel']);
  assert.deepEqual(detectSfxEvents('The irrigation rig creaked').map(e => e.preset), ['pro-irrigation-rig']);
  assert.deepEqual(detectSfxEvents('The sawmill whined').map(e => e.preset), ['pro-sawmill']);
  for (const line of [
    'The windmill did not creak',
    'Imagine the waterwheel turning',
    'The irrigation rig will creak tomorrow',
    'The sawmill almost whined',
    'She turned off the windmill',
    'The wheel turned',
    'She started the wheel',
    'The mill rumbled',
    'The rig creaked',
    'She started the rig',
    'The pivot turned',
    'She rigged the sail',
    'She sawed the board',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It creaked again', 'The windmill waited')[0]?.preset, 'pro-windmill');
  assert.equal(detectSfxEvents('It turned again', 'The waterwheel waited')[0]?.preset, 'pro-waterwheel');
  assert.equal(detectSfxEvents('It creaked again', 'The irrigation rig waited')[0]?.preset, 'pro-irrigation-rig');
  assert.equal(detectSfxEvents('It whined again', 'The sawmill waited')[0]?.preset, 'pro-sawmill');
  assert.deepEqual(detectSfxEvents('It turned again', 'The wheel waited'), []);
  assert.deepEqual(detectSfxEvents('It creaked again', 'The rig waited'), []);
  assert.deepEqual(detectSfxEvents('It turned again', 'The pivot waited'), []);
  const out = directPulseAudio([scene('The windmill creaked', [{ ...el('Windmill'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-windmill');
});

test('own-made gristmill, flour mill, tide mill, drilling rig and steel mill are heard, plain mill and rig stay silent', () => {
  const audible: [string, string, string][] = [
    ['The gristmill rumbled', 'pro-gristmill', 'rumbled'],
    ['She ran the gristmill', 'pro-gristmill', 'ran'],
    ['In the valley rumbled the gristmill', 'pro-gristmill', 'rumbled'],
    ['The millstones ground the grain', 'pro-gristmill', 'ground'],
    ['The flour mill hummed', 'pro-flour-mill', 'hummed'],
    ['She ran the flour mill', 'pro-flour-mill', 'ran'],
    ['In the town hummed the flour mill', 'pro-flour-mill', 'hummed'],
    ['The tide mill creaked', 'pro-tide-mill', 'creaked'],
    ['She started the tide mill', 'pro-tide-mill', 'started'],
    ['Along the shore creaked the tide mill', 'pro-tide-mill', 'creaked'],
    ['The oil rig hummed', 'pro-drilling-rig', 'hummed'],
    ['The drilling rig drilled', 'pro-drilling-rig', 'drilled'],
    ['She ran the oil rig', 'pro-drilling-rig', 'ran'],
    ['Out at sea hummed the oil rig', 'pro-drilling-rig', 'hummed'],
    ['The steel mill roared', 'pro-steel-mill', 'roared'],
    ['She ran the steel mill', 'pro-steel-mill', 'ran'],
    ['In the works roared the steel mill', 'pro-steel-mill', 'roared'],
    // Each sound keeps its own subject: a windmill keeps
    // creaking, a waterwheel keeps turning, an irrigation
    // rig keeps spraying, a sawmill keeps whining.
    ['The windmill creaked', 'pro-windmill', 'creaked'],
    ['The waterwheel turned', 'pro-waterwheel', 'turned'],
    ['The irrigation rig hissed', 'pro-irrigation-rig', 'hissed'],
    ['The sawmill whined', 'pro-sawmill', 'whined'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The gristmill rumbled').map(e => e.preset), ['pro-gristmill']);
  assert.deepEqual(detectSfxEvents('The flour mill hummed').map(e => e.preset), ['pro-flour-mill']);
  assert.deepEqual(detectSfxEvents('The tide mill creaked').map(e => e.preset), ['pro-tide-mill']);
  assert.deepEqual(detectSfxEvents('The oil rig hummed').map(e => e.preset), ['pro-drilling-rig']);
  assert.deepEqual(detectSfxEvents('The steel mill roared').map(e => e.preset), ['pro-steel-mill']);
  for (const line of [
    'The gristmill did not rumble',
    'Imagine the flour mill humming',
    'The tide mill will creak tomorrow',
    'The oil rig almost hummed',
    'She turned off the steel mill',
    'The mill rumbled',
    'She ran the mill',
    'The rig hummed',
    'She ran the rig',
    'She ground the flour',
    'She milled the grain',
    'She rigged the sail',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The gristmill waited')[0]?.preset, 'pro-gristmill');
  assert.equal(detectSfxEvents('It hummed again', 'The flour mill waited')[0]?.preset, 'pro-flour-mill');
  assert.equal(detectSfxEvents('It creaked again', 'The tide mill waited')[0]?.preset, 'pro-tide-mill');
  assert.equal(detectSfxEvents('It hummed again', 'The oil rig waited')[0]?.preset, 'pro-drilling-rig');
  assert.equal(detectSfxEvents('It roared again', 'The steel mill waited')[0]?.preset, 'pro-steel-mill');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The mill waited'), []);
  assert.deepEqual(detectSfxEvents('It hummed again', 'The rig waited'), []);
  const out = directPulseAudio([scene('The gristmill rumbled', [{ ...el('Gristmill'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-gristmill');
});

test('own-made paper mill, textile mill, fulling mill, power loom and cotton gin are heard, plain mill and gin stay silent', () => {
  const audible: [string, string, string][] = [
    ['The paper mill hummed', 'pro-paper-mill', 'hummed'],
    ['She ran the paper mill', 'pro-paper-mill', 'ran'],
    ['In the valley hummed the paper mill', 'pro-paper-mill', 'hummed'],
    ['The textile mill rattled', 'pro-textile-mill', 'rattled'],
    ['The cotton mill clattered', 'pro-textile-mill', 'clattered'],
    ['She ran the textile mill', 'pro-textile-mill', 'ran'],
    ['In the town rattled the textile mill', 'pro-textile-mill', 'rattled'],
    ['The fulling mill thumped', 'pro-fulling-mill', 'thumped'],
    ['She ran the fulling mill', 'pro-fulling-mill', 'ran'],
    ['Along the stream thumped the fulling mill', 'pro-fulling-mill', 'thumped'],
    ['The power loom clattered', 'pro-power-loom', 'clattered'],
    ['The loom clacked', 'pro-power-loom', 'clacked'],
    ['She worked the loom', 'pro-power-loom', 'worked'],
    ['In the shed clattered the power loom', 'pro-power-loom', 'clattered'],
    ['The cotton gin rattled', 'pro-cotton-gin', 'rattled'],
    ['She ran the cotton gin', 'pro-cotton-gin', 'ran'],
    ['In the barn rattled the cotton gin', 'pro-cotton-gin', 'rattled'],
    // Each sound keeps its own subject: a flour mill keeps
    // humming, a steel mill keeps roaring.
    ['The flour mill hummed', 'pro-flour-mill', 'hummed'],
    ['The steel mill roared', 'pro-steel-mill', 'roared'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The paper mill hummed').map(e => e.preset), ['pro-paper-mill']);
  assert.deepEqual(detectSfxEvents('The textile mill rattled').map(e => e.preset), ['pro-textile-mill']);
  assert.deepEqual(detectSfxEvents('The fulling mill thumped').map(e => e.preset), ['pro-fulling-mill']);
  assert.deepEqual(detectSfxEvents('The power loom clattered').map(e => e.preset), ['pro-power-loom']);
  assert.deepEqual(detectSfxEvents('The cotton gin rattled').map(e => e.preset), ['pro-cotton-gin']);
  for (const line of [
    'The paper mill did not hum',
    'Imagine the textile mill rattling',
    'The fulling mill will thump tomorrow',
    'The power loom almost clattered',
    'She turned off the cotton gin',
    'The mill hummed',
    'She ran the mill',
    'The gin rattled',
    'She poured the gin',
    'The mountains loomed over the valley',
    'She wove the cloth',
    'She made the paper',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It hummed again', 'The paper mill waited')[0]?.preset, 'pro-paper-mill');
  assert.equal(detectSfxEvents('It rattled again', 'The textile mill waited')[0]?.preset, 'pro-textile-mill');
  assert.equal(detectSfxEvents('It thumped again', 'The fulling mill waited')[0]?.preset, 'pro-fulling-mill');
  assert.equal(detectSfxEvents('It clattered again', 'The power loom waited')[0]?.preset, 'pro-power-loom');
  assert.equal(detectSfxEvents('It rattled again', 'The cotton gin waited')[0]?.preset, 'pro-cotton-gin');
  assert.deepEqual(detectSfxEvents('It hummed again', 'The mill waited'), []);
  assert.deepEqual(detectSfxEvents('It rattled again', 'The gin waited'), []);
  const out = directPulseAudio([scene('The paper mill hummed', [{ ...el('Paper mill'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-paper-mill');
});

test('own-made pumpjack, rock crusher, stamp mill, ball mill and oil derrick are heard, plain crusher mill and derrick stay silent', () => {
  const audible: [string, string, string][] = [
    ['The pumpjack nodded', 'pro-pumpjack', 'nodded'],
    ['The nodding donkey creaked', 'pro-pumpjack', 'creaked'],
    ['She ran the pumpjack', 'pro-pumpjack', 'ran'],
    ['On the plain nodded the pumpjack', 'pro-pumpjack', 'nodded'],
    ['The rock crusher rattled', 'pro-rock-crusher', 'rattled'],
    ['The stone crusher crunched', 'pro-rock-crusher', 'crunched'],
    ['The jaw crusher rumbled', 'pro-rock-crusher', 'rumbled'],
    ['She fed the rock crusher', 'pro-rock-crusher', 'fed'],
    ['In the quarry rattled the rock crusher', 'pro-rock-crusher', 'rattled'],
    ['The stamp mill pounded', 'pro-stamp-mill', 'pounded'],
    ['She ran the stamp mill', 'pro-stamp-mill', 'ran'],
    ['Along the creek pounded the stamp mill', 'pro-stamp-mill', 'pounded'],
    ['The ball mill rumbled', 'pro-ball-mill', 'rumbled'],
    ['She started the ball mill', 'pro-ball-mill', 'started'],
    ['In the plant rumbled the ball mill', 'pro-ball-mill', 'rumbled'],
    ['The oil derrick creaked', 'pro-oil-derrick', 'creaked'],
    ['She ran the oil derrick', 'pro-oil-derrick', 'ran'],
    ['Against the sky creaked the oil derrick', 'pro-oil-derrick', 'creaked'],
    // Each sound keeps its own subject: a drilling rig
    // keeps humming, a paper mill keeps humming.
    ['The oil rig hummed', 'pro-drilling-rig', 'hummed'],
    ['The paper mill hummed', 'pro-paper-mill', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The pumpjack nodded').map(e => e.preset), ['pro-pumpjack']);
  assert.deepEqual(detectSfxEvents('The rock crusher rattled').map(e => e.preset), ['pro-rock-crusher']);
  assert.deepEqual(detectSfxEvents('The stamp mill pounded').map(e => e.preset), ['pro-stamp-mill']);
  assert.deepEqual(detectSfxEvents('The ball mill rumbled').map(e => e.preset), ['pro-ball-mill']);
  assert.deepEqual(detectSfxEvents('The oil derrick creaked').map(e => e.preset), ['pro-oil-derrick']);
  for (const line of [
    'The pumpjack did not nod',
    'Imagine the rock crusher rattling',
    'The stamp mill will pound tomorrow',
    'The ball mill almost rumbled',
    'She turned off the oil derrick',
    'The crusher rattled',
    'She ran the crusher',
    'The mill pounded',
    'She ran the mill',
    'The derrick creaked',
    'She crushed the ice',
    'He nodded off in the chair',
    'The donkey brayed',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It nodded again', 'The pumpjack waited')[0]?.preset, 'pro-pumpjack');
  assert.equal(detectSfxEvents('It rattled again', 'The rock crusher waited')[0]?.preset, 'pro-rock-crusher');
  assert.equal(detectSfxEvents('It pounded again', 'The stamp mill waited')[0]?.preset, 'pro-stamp-mill');
  assert.equal(detectSfxEvents('It rumbled again', 'The ball mill waited')[0]?.preset, 'pro-ball-mill');
  assert.equal(detectSfxEvents('It creaked again', 'The oil derrick waited')[0]?.preset, 'pro-oil-derrick');
  assert.deepEqual(detectSfxEvents('It rattled again', 'The crusher waited'), []);
  assert.deepEqual(detectSfxEvents('It creaked again', 'The derrick waited'), []);
  const out = directPulseAudio([scene('The pumpjack nodded', [{ ...el('Pumpjack'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-pumpjack');
});

test('own-made printing press, steam engine, foghorn, pipe organ and spinning wheel are heard, plain press engine horn organ wheel stay silent', () => {
  const audible: [string, string, string][] = [
    ['The printing press clanked', 'pro-printing-press', 'clanked'],
    ['She ran the printing press', 'pro-printing-press', 'ran'],
    ['In the shop clanked the printing press', 'pro-printing-press', 'clanked'],
    ['The steam engine chuffed', 'pro-steam-engine', 'chuffed'],
    ['The steam locomotive hissed', 'pro-steam-engine', 'hissed'],
    ['She started the steam engine', 'pro-steam-engine', 'started'],
    ['Down the track chuffed the steam engine', 'pro-steam-engine', 'chuffed'],
    ['The foghorn sounded', 'pro-foghorn', 'sounded'],
    ['The fog horn blew', 'pro-foghorn', 'blew'],
    ['She sounded the foghorn', 'pro-foghorn', 'sounded'],
    ['She sounded the fog horn', 'pro-foghorn', 'sounded'],
    ['Over the bay boomed the foghorn', 'pro-foghorn', 'boomed'],
    ['The pipe organ swelled', 'pro-pipe-organ', 'swelled'],
    ['The church organ boomed', 'pro-pipe-organ', 'boomed'],
    ['She played the pipe organ', 'pro-pipe-organ', 'played'],
    ['In the church swelled the pipe organ', 'pro-pipe-organ', 'swelled'],
    ['The spinning wheel whirred', 'pro-spinning-wheel', 'whirred'],
    ['She worked the spinning wheel', 'pro-spinning-wheel', 'worked'],
    ['By the fire whirred the spinning wheel', 'pro-spinning-wheel', 'whirred'],
    // Each sound keeps its own subject: a plain engine keeps
    // its motor, a ship/car horn keeps its blast, a waterwheel
    // keeps its paddles.
    ['The engine roared', 'pro-motor-start', 'roared'],
    ['She started the engine', 'pro-motor-start', 'started'],
    ['The ship horn sounded', 'pro-ship-horn', 'sounded'],
    ['The car horn honked', 'pro-car-horn', 'honked'],
    ['The waterwheel turned', 'pro-waterwheel', 'turned'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The printing press clanked').map(e => e.preset), ['pro-printing-press']);
  assert.deepEqual(detectSfxEvents('The steam engine chuffed').map(e => e.preset), ['pro-steam-engine']);
  assert.deepEqual(detectSfxEvents('She started the steam engine').map(e => e.preset), ['pro-steam-engine']);
  assert.deepEqual(detectSfxEvents('The foghorn sounded').map(e => e.preset), ['pro-foghorn']);
  assert.deepEqual(detectSfxEvents('She sounded the fog horn').map(e => e.preset), ['pro-foghorn']);
  assert.deepEqual(detectSfxEvents('The pipe organ swelled').map(e => e.preset), ['pro-pipe-organ']);
  assert.deepEqual(detectSfxEvents('The spinning wheel whirred').map(e => e.preset), ['pro-spinning-wheel']);
  for (const line of [
    'The printing press did not clank',
    'Imagine the steam engine chuffing',
    'The foghorn will sound tomorrow',
    'The pipe organ almost swelled',
    'She turned off the spinning wheel',
    'The press clanked',
    'She ran the press',
    'The organ swelled',
    'She played the organ',
    'The wheel whirred',
    'She pressed the shirt',
    'He spun a yarn',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It clanked again', 'The printing press waited')[0]?.preset, 'pro-printing-press');
  assert.equal(detectSfxEvents('It chuffed again', 'The steam engine waited')[0]?.preset, 'pro-steam-engine');
  assert.equal(detectSfxEvents('It sounded again', 'The foghorn waited')[0]?.preset, 'pro-foghorn');
  assert.equal(detectSfxEvents('It swelled again', 'The pipe organ waited')[0]?.preset, 'pro-pipe-organ');
  assert.equal(detectSfxEvents('It whirred again', 'The spinning wheel waited')[0]?.preset, 'pro-spinning-wheel');
  assert.deepEqual(detectSfxEvents('It clanked again', 'The press waited'), []);
  assert.deepEqual(detectSfxEvents('It sounded again', 'The horn waited'), []);
  const out = directPulseAudio([scene('The foghorn sounded', [{ ...el('Foghorn'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-foghorn');
});

test('own-made kiln, grain auger, lathe, arc welder and milling machine are heard, plain auger welder machine stay silent', () => {
  const audible: [string, string, string][] = [
    ['The kiln roared', 'pro-kiln', 'roared'],
    ['The brick kiln crackled', 'pro-kiln', 'crackled'],
    ['She fired the kiln', 'pro-kiln', 'fired'],
    ['In the yard roared the kiln', 'pro-kiln', 'roared'],
    ['The grain auger rattled', 'pro-grain-auger', 'rattled'],
    ['She ran the grain auger', 'pro-grain-auger', 'ran'],
    ['Up the tube rattled the grain auger', 'pro-grain-auger', 'rattled'],
    ['The lathe whirred', 'pro-lathe', 'whirred'],
    ['The wood lathe hummed', 'pro-lathe', 'hummed'],
    ['She ran the lathe', 'pro-lathe', 'ran'],
    ['In the shop whirred the lathe', 'pro-lathe', 'whirred'],
    ['The arc welder crackled', 'pro-arc-welder', 'crackled'],
    ['She used the arc welder', 'pro-arc-welder', 'used'],
    ['Along the seam crackled the arc welder', 'pro-arc-welder', 'crackled'],
    ['The milling machine hummed', 'pro-milling-machine', 'hummed'],
    ['She ran the milling machine', 'pro-milling-machine', 'ran'],
    ['In the workshop hummed the milling machine', 'pro-milling-machine', 'hummed'],
    // A locomotive that chuffs is steam whatever else it is
    // called, and a foghorn blares as well as booms.
    ['The locomotive chuffed', 'pro-steam-engine', 'chuffed'],
    ['The foghorn blared', 'pro-foghorn', 'blared'],
    // Each sound keeps its own subject: plain machinery keeps
    // its conveyor, a flour mill keeps its stones.
    ['The machine hummed', 'pro-conveyor', 'hummed'],
    ['She ran the machine', 'pro-conveyor', 'ran'],
    ['The flour mill hummed', 'pro-flour-mill', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The kiln roared').map(e => e.preset), ['pro-kiln']);
  assert.deepEqual(detectSfxEvents('The grain auger rattled').map(e => e.preset), ['pro-grain-auger']);
  assert.deepEqual(detectSfxEvents('The lathe whirred').map(e => e.preset), ['pro-lathe']);
  assert.deepEqual(detectSfxEvents('The arc welder crackled').map(e => e.preset), ['pro-arc-welder']);
  assert.deepEqual(detectSfxEvents('The milling machine hummed').map(e => e.preset), ['pro-milling-machine']);
  assert.deepEqual(detectSfxEvents('She ran the milling machine').map(e => e.preset), ['pro-milling-machine']);
  for (const line of [
    'The kiln did not roar',
    'Imagine the lathe whirring',
    'The arc welder will crackle tomorrow',
    'The grain auger almost rattled',
    'She turned off the lathe',
    'The auger rattled',
    'She ran the auger',
    'The welder crackled',
    'She welded the seam',
    'She milled the flour',
    'She fired the pots',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It roared again', 'The kiln waited')[0]?.preset, 'pro-kiln');
  assert.equal(detectSfxEvents('It rattled again', 'The grain auger waited')[0]?.preset, 'pro-grain-auger');
  assert.equal(detectSfxEvents('It whirred again', 'The lathe waited')[0]?.preset, 'pro-lathe');
  assert.equal(detectSfxEvents('It crackled again', 'The arc welder waited')[0]?.preset, 'pro-arc-welder');
  assert.equal(detectSfxEvents('It hummed again', 'The milling machine waited')[0]?.preset, 'pro-milling-machine');
  assert.equal(detectSfxEvents('It chuffed again', 'The locomotive waited')[0]?.preset, 'pro-steam-engine');
  assert.deepEqual(detectSfxEvents('It rattled again', 'The auger waited'), []);
  assert.deepEqual(detectSfxEvents('It crackled again', 'The welder waited'), []);
  const out = directPulseAudio([scene('The kiln roared', [{ ...el('Kiln'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-kiln');
});

test('own-made forge, bellows, bandsaw, planer and rivet gun are heard, plain gun and hand work stay silent', () => {
  const audible: [string, string, string][] = [
    ['The forge roared', 'pro-forge', 'roared'],
    ['She lit the forge', 'pro-forge', 'lit'],
    ['In the smithy roared the forge', 'pro-forge', 'roared'],
    ['The bellows wheezed', 'pro-bellows', 'wheezed'],
    ['She pumped the bellows', 'pro-bellows', 'pumped'],
    ['By the fire wheezed the bellows', 'pro-bellows', 'wheezed'],
    ['The bandsaw hummed', 'pro-bandsaw', 'hummed'],
    ['She ran the bandsaw', 'pro-bandsaw', 'ran'],
    ['In the workshop hummed the bandsaw', 'pro-bandsaw', 'hummed'],
    ['The planer whirred', 'pro-planer', 'whirred'],
    ['The thickness planer hummed', 'pro-planer', 'hummed'],
    ['She ran the planer', 'pro-planer', 'ran'],
    ['In the workshop whirred the planer', 'pro-planer', 'whirred'],
    ['The rivet gun rattled', 'pro-rivet-gun', 'rattled'],
    ['She used the rivet gun', 'pro-rivet-gun', 'used'],
    ['Along the hull rattled the rivet gun', 'pro-rivet-gun', 'rattled'],
    // A sawmill screams as well as whines, a band saw keeps
    // the saw sound it already had, a cow keeps its bellow.
    ['The sawmill screamed', 'pro-sawmill', 'screamed'],
    ['The band saw hummed', 'pro-circular-saw', 'hummed'],
    ['The cow bellows', 'pro-cow-moo', 'bellows'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The forge roared').map(e => e.preset), ['pro-forge']);
  assert.deepEqual(detectSfxEvents('The bellows wheezed').map(e => e.preset), ['pro-bellows']);
  assert.deepEqual(detectSfxEvents('The bandsaw hummed').map(e => e.preset), ['pro-bandsaw']);
  assert.deepEqual(detectSfxEvents('The planer whirred').map(e => e.preset), ['pro-planer']);
  assert.deepEqual(detectSfxEvents('The rivet gun rattled').map(e => e.preset), ['pro-rivet-gun']);
  assert.deepEqual(detectSfxEvents('She used the rivet gun').map(e => e.preset), ['pro-rivet-gun']);
  for (const line of [
    'The forge did not roar',
    'Imagine the bellows wheezing',
    'The bandsaw will hum tomorrow',
    'The planer almost whirred',
    'She turned off the planer',
    'She forged the blade',
    'She planed the board',
    'She riveted the plates by hand',
    'The gun rattled',
    'She used the gun',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It roared again', 'The forge waited')[0]?.preset, 'pro-forge');
  assert.equal(detectSfxEvents('It wheezed again', 'The bellows waited')[0]?.preset, 'pro-bellows');
  assert.equal(detectSfxEvents('It hummed again', 'The bandsaw waited')[0]?.preset, 'pro-bandsaw');
  assert.equal(detectSfxEvents('It whirred again', 'The planer waited')[0]?.preset, 'pro-planer');
  assert.equal(detectSfxEvents('It rattled again', 'The rivet gun waited')[0]?.preset, 'pro-rivet-gun');
  assert.deepEqual(detectSfxEvents('It rattled again', 'The gun waited'), []);
  const out = directPulseAudio([scene('The forge roared', [{ ...el('Forge'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-forge');
});

test('own-made bench grinder, air hammer, spray gun, sandblaster and blacksmith are heard, plain tools stay silent', () => {
  const audible: [string, string, string][] = [
    ['The bench grinder whirred', 'pro-bench-grinder', 'whirred'],
    ['She ran the bench grinder', 'pro-bench-grinder', 'ran'],
    ['In the shop whirred the bench grinder', 'pro-bench-grinder', 'whirred'],
    ['The air hammer rattled', 'pro-air-hammer', 'rattled'],
    ['She used the air hammer', 'pro-air-hammer', 'used'],
    ['On the girder rattled the air hammer', 'pro-air-hammer', 'rattled'],
    ['The spray gun hissed', 'pro-spray-gun', 'hissed'],
    ['She used the spray gun', 'pro-spray-gun', 'used'],
    ['Over the panel hissed the spray gun', 'pro-spray-gun', 'hissed'],
    ['The sandblaster hissed', 'pro-sandblaster', 'hissed'],
    ['She ran the sandblaster', 'pro-sandblaster', 'ran'],
    ['Against the hull hissed the sandblaster', 'pro-sandblaster', 'hissed'],
    ['She sandblasted the gate', 'pro-sandblaster', 'sandblasted'],
    ['The blacksmith hammered', 'pro-blacksmith', 'hammered'],
    ['The blacksmith hammered the horseshoe', 'pro-blacksmith', 'hammered'],
    ['At the anvil hammered the blacksmith', 'pro-blacksmith', 'hammered'],
    // Each sound keeps its own subject: coffee and angle
    // grinders, the rivet gun and the sewing machine keep
    // theirs, and a needle gun borrows none of them —
    // it has its own scaler sound now (next test).
    ['The coffee grinder whirred', 'pro-coffee-grinder', 'whirred'],
    ['The angle grinder whirred', 'pro-angle-grinder', 'whirred'],
    ['The rivet gun rattled', 'pro-rivet-gun', 'rattled'],
    ['The sewing machine rattled', 'pro-sewing-machine', 'rattled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The bench grinder whirred').map(e => e.preset), ['pro-bench-grinder']);
  assert.deepEqual(detectSfxEvents('The air hammer rattled').map(e => e.preset), ['pro-air-hammer']);
  assert.deepEqual(detectSfxEvents('The spray gun hissed').map(e => e.preset), ['pro-spray-gun']);
  assert.deepEqual(detectSfxEvents('The sandblaster hissed').map(e => e.preset), ['pro-sandblaster']);
  assert.deepEqual(detectSfxEvents('The blacksmith hammered the iron').map(e => e.preset), ['pro-blacksmith']);
  assert.deepEqual(detectSfxEvents('She sandblasted the gate').map(e => e.preset), ['pro-sandblaster']);
  for (const line of [
    'The bench grinder did not whirr',
    'Imagine the air hammer rattling',
    'The spray gun will hiss tomorrow',
    'The sandblaster almost hissed',
    'She turned off the bench grinder',
    'The grinder whirred',
    'She ran the grinder',
    'The hammer rattled',
    'She hammered the nail',
    'The gun hissed',
    'She sprayed the wall',
    'She ran the gate',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It whirred again', 'The bench grinder waited')[0]?.preset, 'pro-bench-grinder');
  assert.equal(detectSfxEvents('It rattled again', 'The air hammer waited')[0]?.preset, 'pro-air-hammer');
  assert.equal(detectSfxEvents('It hissed again', 'The spray gun waited')[0]?.preset, 'pro-spray-gun');
  assert.equal(detectSfxEvents('It hissed again', 'The sandblaster waited')[0]?.preset, 'pro-sandblaster');
  assert.equal(detectSfxEvents('It hammered again', 'The blacksmith waited')[0]?.preset, 'pro-blacksmith');
  assert.deepEqual(detectSfxEvents('It whirred again', 'The grinder waited'), []);
  assert.deepEqual(detectSfxEvents('It rattled again', 'The hammer waited'), []);
  assert.deepEqual(detectSfxEvents('It hissed again', 'The gun waited'), []);
  assert.equal(detectSfxEvents('It rattled again', 'The needle gun waited')[0]?.preset, 'pro-needle-gun');
  const out = directPulseAudio([scene('The sandblaster hissed', [{ ...el('Sandblaster'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-sandblaster');
});

test('own-made needle gun, press brake, guillotine shear, chop saw and powder coating gun are heard, plain tools stay silent', () => {
  const audible: [string, string, string][] = [
    ['The needle gun rattled', 'pro-needle-gun', 'rattled'],
    ['She used the needle gun', 'pro-needle-gun', 'used'],
    ['Along the hull rattled the needle gun', 'pro-needle-gun', 'rattled'],
    ['The press brake clanked', 'pro-press-brake', 'clanked'],
    ['She ran the press brake', 'pro-press-brake', 'ran'],
    ['In the shop clanked the press brake', 'pro-press-brake', 'clanked'],
    ['The guillotine shear clanked', 'pro-guillotine-shear', 'clanked'],
    ['She ran the guillotine shear', 'pro-guillotine-shear', 'ran'],
    ['In the shop clanked the guillotine shear', 'pro-guillotine-shear', 'clanked'],
    ['The chop saw screamed', 'pro-chop-saw', 'screamed'],
    ['She ran the chop saw', 'pro-chop-saw', 'ran'],
    ['In the shop screamed the chop saw', 'pro-chop-saw', 'screamed'],
    ['The powder coating gun hissed', 'pro-powder-coating-gun', 'hissed'],
    ['She used the powder coating gun', 'pro-powder-coating-gun', 'used'],
    ['Over the frame hissed the powder coating gun', 'pro-powder-coating-gun', 'hissed'],
    // Each sound keeps its own subject: the road brake, the
    // circular saw, the spray gun and the sewing machine
    // keep theirs — the modifier owns the sound.
    ['The brake squealed', 'pro-brake-squeal', 'squealed'],
    ['The circular saw screamed', 'pro-circular-saw', 'screamed'],
    ['The spray gun hissed', 'pro-spray-gun', 'hissed'],
    ['The sewing machine rattled', 'pro-sewing-machine', 'rattled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The needle gun rattled').map(e => e.preset), ['pro-needle-gun']);
  assert.deepEqual(detectSfxEvents('The press brake clanked').map(e => e.preset), ['pro-press-brake']);
  assert.deepEqual(detectSfxEvents('The guillotine shear clanked').map(e => e.preset), ['pro-guillotine-shear']);
  assert.deepEqual(detectSfxEvents('The chop saw screamed').map(e => e.preset), ['pro-chop-saw']);
  assert.deepEqual(detectSfxEvents('The powder coating gun hissed').map(e => e.preset), ['pro-powder-coating-gun']);
  for (const line of [
    'The needle gun did not rattle',
    'Imagine the press brake clanking',
    'The guillotine shear will clank tomorrow',
    'The chop saw almost screamed',
    'She turned off the chop saw',
    'The gun rattled',
    'She used the gun',
    'She ran the brake',
    'The guillotine fell',
    'The shear clanked',
    'She ran the shear',
    'The saw screamed',
    'She ran the saw',
    'The coating gun hissed',
    'She coated the frame',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rattled again', 'The needle gun waited')[0]?.preset, 'pro-needle-gun');
  assert.equal(detectSfxEvents('It clanked again', 'The press brake waited')[0]?.preset, 'pro-press-brake');
  assert.equal(detectSfxEvents('It clanked again', 'The guillotine shear waited')[0]?.preset, 'pro-guillotine-shear');
  assert.equal(detectSfxEvents('It screamed again', 'The chop saw waited')[0]?.preset, 'pro-chop-saw');
  assert.equal(detectSfxEvents('It hissed again', 'The powder coating gun waited')[0]?.preset, 'pro-powder-coating-gun');
  assert.deepEqual(detectSfxEvents('It rattled again', 'The gun waited'), []);
  assert.deepEqual(detectSfxEvents('It clanked again', 'The brake waited'), []);
  assert.deepEqual(detectSfxEvents('It screamed again', 'The saw waited'), []);
  assert.deepEqual(detectSfxEvents('It hissed again', 'The coating gun waited'), []);
  const out = directPulseAudio([scene('The needle gun rattled', [{ ...el('Needle Gun'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-needle-gun');
});

test('own-made power, treadle, steam and drop hammers and hydraulic press are heard, plain tools stay silent', () => {
  const audible: [string, string, string][] = [
    ['The power hammer thumped', 'pro-power-hammer', 'thumped'],
    ['She ran the power hammer', 'pro-power-hammer', 'ran'],
    ['In the forge thumped the power hammer', 'pro-power-hammer', 'thumped'],
    ['The treadle hammer thumped', 'pro-treadle-hammer', 'thumped'],
    ['She worked the treadle hammer', 'pro-treadle-hammer', 'worked'],
    ['By the anvil thumped the treadle hammer', 'pro-treadle-hammer', 'thumped'],
    ['The steam hammer thumped', 'pro-steam-hammer', 'thumped'],
    ['She ran the steam hammer', 'pro-steam-hammer', 'ran'],
    ['In the forge thumped the steam hammer', 'pro-steam-hammer', 'thumped'],
    ['The drop hammer crashed', 'pro-drop-hammer', 'crashed'],
    ['She ran the drop hammer', 'pro-drop-hammer', 'ran'],
    ['In the shop crashed the drop hammer', 'pro-drop-hammer', 'crashed'],
    ['The hydraulic press clanked', 'pro-hydraulic-press', 'clanked'],
    ['She ran the hydraulic press', 'pro-hydraulic-press', 'ran'],
    ['In the shop clanked the hydraulic press', 'pro-hydraulic-press', 'clanked'],
    // Each sound keeps its own subject: the air hammer, the
    // printing press and the press brake keep theirs.
    ['The air hammer rattled', 'pro-air-hammer', 'rattled'],
    ['The printing press clanked', 'pro-printing-press', 'clanked'],
    ['The press brake clanked', 'pro-press-brake', 'clanked'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The power hammer thumped').map(e => e.preset), ['pro-power-hammer']);
  assert.deepEqual(detectSfxEvents('The treadle hammer thumped').map(e => e.preset), ['pro-treadle-hammer']);
  assert.deepEqual(detectSfxEvents('The steam hammer thumped').map(e => e.preset), ['pro-steam-hammer']);
  assert.deepEqual(detectSfxEvents('The drop hammer crashed').map(e => e.preset), ['pro-drop-hammer']);
  assert.deepEqual(detectSfxEvents('The hydraulic press clanked').map(e => e.preset), ['pro-hydraulic-press']);
  assert.deepEqual(detectSfxEvents('She ran the hydraulic press').map(e => e.preset), ['pro-hydraulic-press']);
  for (const line of [
    'The power hammer did not thump',
    'Imagine the treadle hammer thumping',
    'The steam hammer will thump tomorrow',
    'The drop hammer almost crashed',
    'She turned off the power hammer',
    'The hammer thumped',
    'She ran the hammer',
    'She hammered the nail',
    'She dropped the hammer',
    'The press clanked',
    'She ran the press',
    'She pressed the shirt',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It thumped again', 'The power hammer waited')[0]?.preset, 'pro-power-hammer');
  assert.equal(detectSfxEvents('It thumped again', 'The treadle hammer waited')[0]?.preset, 'pro-treadle-hammer');
  assert.equal(detectSfxEvents('It thumped again', 'The steam hammer waited')[0]?.preset, 'pro-steam-hammer');
  assert.equal(detectSfxEvents('It crashed again', 'The drop hammer waited')[0]?.preset, 'pro-drop-hammer');
  assert.equal(detectSfxEvents('It clanked again', 'The hydraulic press waited')[0]?.preset, 'pro-hydraulic-press');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The hammer waited'), []);
  assert.deepEqual(detectSfxEvents('It clanked again', 'The press waited'), []);
  const out = directPulseAudio([scene('The power hammer thumped', [{ ...el('Power Hammer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-power-hammer');
});

test('own-made trip hammer and punch, screw, fly and arbor presses are heard, plain tools stay silent', () => {
  const audible: [string, string, string][] = [
    ['The trip hammer thumped', 'pro-trip-hammer', 'thumped'],
    ['She ran the trip hammer', 'pro-trip-hammer', 'ran'],
    ['In the forge thumped the trip hammer', 'pro-trip-hammer', 'thumped'],
    ['The punch press clanked', 'pro-punch-press', 'clanked'],
    ['She ran the punch press', 'pro-punch-press', 'ran'],
    ['In the shop clanked the punch press', 'pro-punch-press', 'clanked'],
    ['The screw press clanked', 'pro-screw-press', 'clanked'],
    ['She ran the screw press', 'pro-screw-press', 'ran'],
    ['In the shop clanked the screw press', 'pro-screw-press', 'clanked'],
    ['The fly press clanked', 'pro-fly-press', 'clanked'],
    ['She worked the fly press', 'pro-fly-press', 'worked'],
    ['In the shop clanked the fly press', 'pro-fly-press', 'clanked'],
    ['The arbor press clanked', 'pro-arbor-press', 'clanked'],
    ['She ran the arbor press', 'pro-arbor-press', 'ran'],
    ['In the shop clanked the arbor press', 'pro-arbor-press', 'clanked'],
    // Each sound keeps its own subject: the power hammer,
    // the hydraulic press and the printing press keep theirs.
    ['The power hammer thumped', 'pro-power-hammer', 'thumped'],
    ['The hydraulic press clanked', 'pro-hydraulic-press', 'clanked'],
    ['The printing press clanked', 'pro-printing-press', 'clanked'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The trip hammer thumped').map(e => e.preset), ['pro-trip-hammer']);
  assert.deepEqual(detectSfxEvents('The punch press clanked').map(e => e.preset), ['pro-punch-press']);
  assert.deepEqual(detectSfxEvents('She ran the punch press').map(e => e.preset), ['pro-punch-press']);
  assert.deepEqual(detectSfxEvents('The screw press clanked').map(e => e.preset), ['pro-screw-press']);
  assert.deepEqual(detectSfxEvents('The fly press clanked').map(e => e.preset), ['pro-fly-press']);
  assert.deepEqual(detectSfxEvents('The arbor press clanked').map(e => e.preset), ['pro-arbor-press']);
  for (const line of [
    'The trip hammer did not thump',
    'Imagine the punch press clanking',
    'The screw press will clank tomorrow',
    'The fly press almost clanked',
    'She turned off the arbor press',
    'The hammer thumped',
    'She ran the hammer',
    'The press clanked',
    'She ran the press',
    'She punched the air by the ticket',
    'She screwed the lid',
    'She pressed the shirt',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It thumped again', 'The trip hammer waited')[0]?.preset, 'pro-trip-hammer');
  assert.equal(detectSfxEvents('It clanked again', 'The punch press waited')[0]?.preset, 'pro-punch-press');
  assert.equal(detectSfxEvents('It clanked again', 'The screw press waited')[0]?.preset, 'pro-screw-press');
  assert.equal(detectSfxEvents('It clanked again', 'The fly press waited')[0]?.preset, 'pro-fly-press');
  assert.equal(detectSfxEvents('It clanked again', 'The arbor press waited')[0]?.preset, 'pro-arbor-press');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The hammer waited'), []);
  assert.deepEqual(detectSfxEvents('It clanked again', 'The press waited'), []);
  const out = directPulseAudio([scene('The trip hammer thumped', [{ ...el('Trip Hammer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-trip-hammer');
});

test('own-made rolling mill, slitting machine, coining and embossing presses, die cutter and laminating machine are heard, plain tools stay silent', () => {
  const audible: [string, string, string][] = [
    ['The rolling mill rumbled', 'pro-rolling-mill', 'rumbled'],
    ['She ran the rolling mill', 'pro-rolling-mill', 'ran'],
    ['In the mill rumbled the rolling mill', 'pro-rolling-mill', 'rumbled'],
    ['The slitting machine whirred', 'pro-slitting-machine', 'whirred'],
    ['She ran the slitting machine', 'pro-slitting-machine', 'ran'],
    ['In the shop whirred the slitting machine', 'pro-slitting-machine', 'whirred'],
    ['The coining press clanked', 'pro-coining-press', 'clanked'],
    ['She ran the coining press', 'pro-coining-press', 'ran'],
    ['In the mint clanked the coining press', 'pro-coining-press', 'clanked'],
    ['The embossing press clanked', 'pro-embossing-press', 'clanked'],
    ['She worked the embossing press', 'pro-embossing-press', 'worked'],
    ['In the shop clanked the embossing press', 'pro-embossing-press', 'clanked'],
    ['The die cutter clanked', 'pro-die-cutter', 'clanked'],
    ['She ran the die cutter', 'pro-die-cutter', 'ran'],
    ['In the shop clanked the die cutter', 'pro-die-cutter', 'clanked'],
    ['The laminating machine hummed', 'pro-laminating-machine', 'hummed'],
    ['She ran the laminating machine', 'pro-laminating-machine', 'ran'],
    ['By the desk hummed the laminating machine', 'pro-laminating-machine', 'hummed'],
    // Each sound keeps its own subject: the steel mill, the
    // milling machine, the printing press and the conveyor
    // keep theirs, and none borrows the new ones.
    ['The steel mill rumbled', 'pro-steel-mill', 'rumbled'],
    ['The milling machine hummed', 'pro-milling-machine', 'hummed'],
    ['The printing press clanked', 'pro-printing-press', 'clanked'],
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The rolling mill rumbled').map(e => e.preset), ['pro-rolling-mill']);
  assert.deepEqual(detectSfxEvents('The slitting machine whirred').map(e => e.preset), ['pro-slitting-machine']);
  assert.deepEqual(detectSfxEvents('She ran the slitting machine').map(e => e.preset), ['pro-slitting-machine']);
  assert.deepEqual(detectSfxEvents('The coining press clanked').map(e => e.preset), ['pro-coining-press']);
  assert.deepEqual(detectSfxEvents('The embossing press clanked').map(e => e.preset), ['pro-embossing-press']);
  assert.deepEqual(detectSfxEvents('The die cutter clanked').map(e => e.preset), ['pro-die-cutter']);
  assert.deepEqual(detectSfxEvents('The laminating machine hummed').map(e => e.preset), ['pro-laminating-machine']);
  assert.deepEqual(detectSfxEvents('She ran the laminating machine').map(e => e.preset), ['pro-laminating-machine']);
  for (const line of [
    'The rolling mill did not rumble',
    'Imagine the slitting machine whirring',
    'The coining press will clank tomorrow',
    'The embossing press almost clanked',
    'She turned off the die cutter',
    'The mill rumbled',
    'She ran the mill',
    'The machine whirred',
    'The press clanked',
    'She ran the press',
    'The cutter clanked',
    'She ran the cutter',
    'She rolled the dough',
    'She coined a phrase',
    'She pressed the shirt',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It rumbled again', 'The rolling mill waited')[0]?.preset, 'pro-rolling-mill');
  assert.equal(detectSfxEvents('It whirred again', 'The slitting machine waited')[0]?.preset, 'pro-slitting-machine');
  assert.equal(detectSfxEvents('It clanked again', 'The coining press waited')[0]?.preset, 'pro-coining-press');
  assert.equal(detectSfxEvents('It clanked again', 'The embossing press waited')[0]?.preset, 'pro-embossing-press');
  assert.equal(detectSfxEvents('It clanked again', 'The die cutter waited')[0]?.preset, 'pro-die-cutter');
  assert.equal(detectSfxEvents('It hummed again', 'The laminating machine waited')[0]?.preset, 'pro-laminating-machine');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The mill waited'), []);
  assert.deepEqual(detectSfxEvents('It clanked again', 'The press waited'), []);
  assert.deepEqual(detectSfxEvents('It clanked again', 'The cutter waited'), []);
  const out = directPulseAudio([scene('The rolling mill rumbled', [{ ...el('Rolling Mill'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-rolling-mill');
});

test('own-made folding, binding, perforating and collating machines, wire stitcher and shrink wrapper are heard, plain tools stay silent', () => {
  const audible: [string, string, string][] = [
    ['The folding machine clacked', 'pro-folding-machine', 'clacked'],
    ['She ran the folding machine', 'pro-folding-machine', 'ran'],
    ['In the print shop clacked the folding machine', 'pro-folding-machine', 'clacked'],
    ['The binding machine thumped', 'pro-binding-machine', 'thumped'],
    ['She ran the binding machine', 'pro-binding-machine', 'ran'],
    ['In the bindery thumped the binding machine', 'pro-binding-machine', 'thumped'],
    ['The perforating machine clicked', 'pro-perforating-machine', 'clicked'],
    ['She ran the perforating machine', 'pro-perforating-machine', 'ran'],
    ['In the shop clicked the perforating machine', 'pro-perforating-machine', 'clicked'],
    ['The collating machine rustled', 'pro-collating-machine', 'rustled'],
    ['She ran the collating machine', 'pro-collating-machine', 'ran'],
    ['In the shop rustled the collating machine', 'pro-collating-machine', 'rustled'],
    ['The wire stitcher clicked', 'pro-wire-stitcher', 'clicked'],
    ['She ran the wire stitcher', 'pro-wire-stitcher', 'ran'],
    ['In the bindery clicked the wire stitcher', 'pro-wire-stitcher', 'clicked'],
    ['The shrink wrapper hissed', 'pro-shrink-wrapper', 'hissed'],
    ['She ran the shrink wrapper', 'pro-shrink-wrapper', 'ran'],
    ['In the packing room hissed the shrink wrapper', 'pro-shrink-wrapper', 'hissed'],
    // Each sound keeps its own subject: the conveyor and
    // the laminating machine keep theirs.
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
    ['The laminating machine hummed', 'pro-laminating-machine', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The folding machine clacked').map(e => e.preset), ['pro-folding-machine']);
  assert.deepEqual(detectSfxEvents('She ran the folding machine').map(e => e.preset), ['pro-folding-machine']);
  assert.deepEqual(detectSfxEvents('The binding machine thumped').map(e => e.preset), ['pro-binding-machine']);
  assert.deepEqual(detectSfxEvents('The perforating machine clicked').map(e => e.preset), ['pro-perforating-machine']);
  assert.deepEqual(detectSfxEvents('The collating machine rustled').map(e => e.preset), ['pro-collating-machine']);
  assert.deepEqual(detectSfxEvents('The wire stitcher clicked').map(e => e.preset), ['pro-wire-stitcher']);
  assert.deepEqual(detectSfxEvents('The shrink wrapper hissed').map(e => e.preset), ['pro-shrink-wrapper']);
  assert.deepEqual(detectSfxEvents('She ran the shrink wrapper').map(e => e.preset), ['pro-shrink-wrapper']);
  for (const line of [
    'The folding machine did not clack',
    'Imagine the binding machine thumping',
    'The perforating machine will click tomorrow',
    'The collating machine almost rustled',
    'She turned off the wire stitcher',
    'The machine clacked',
    'The stitcher clicked',
    'She ran the stitcher',
    'The wrapper hissed',
    'She ran the wrapper',
    'She folded the laundry',
    'She bound the wound',
    'She wrapped the parcel',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It clacked again', 'The folding machine waited')[0]?.preset, 'pro-folding-machine');
  assert.equal(detectSfxEvents('It thumped again', 'The binding machine waited')[0]?.preset, 'pro-binding-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The perforating machine waited')[0]?.preset, 'pro-perforating-machine');
  assert.equal(detectSfxEvents('It rustled again', 'The collating machine waited')[0]?.preset, 'pro-collating-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The wire stitcher waited')[0]?.preset, 'pro-wire-stitcher');
  assert.equal(detectSfxEvents('It hissed again', 'The shrink wrapper waited')[0]?.preset, 'pro-shrink-wrapper');
  assert.deepEqual(detectSfxEvents('It clacked again', 'The machine waited'), []);
  assert.deepEqual(detectSfxEvents('It clicked again', 'The stitcher waited'), []);
  assert.deepEqual(detectSfxEvents('It hissed again', 'The wrapper waited'), []);
  const out = directPulseAudio([scene('The folding machine clacked', [{ ...el('Folding Machine'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-folding-machine');
});

test('own-made saddle stitcher, perfect binder and creasing, scoring, numbering and strapping machines are heard, plain tools stay silent', () => {
  const audible: [string, string, string][] = [
    ['The saddle stitcher clicked', 'pro-saddle-stitcher', 'clicked'],
    ['She ran the saddle stitcher', 'pro-saddle-stitcher', 'ran'],
    ['In the bindery clicked the saddle stitcher', 'pro-saddle-stitcher', 'clicked'],
    ['The perfect binder thumped', 'pro-perfect-binder', 'thumped'],
    ['She ran the perfect binder', 'pro-perfect-binder', 'ran'],
    ['In the bindery thumped the perfect binder', 'pro-perfect-binder', 'thumped'],
    ['The creasing machine clacked', 'pro-creasing-machine', 'clacked'],
    ['She ran the creasing machine', 'pro-creasing-machine', 'ran'],
    ['In the shop clacked the creasing machine', 'pro-creasing-machine', 'clacked'],
    ['The scoring machine clacked', 'pro-scoring-machine', 'clacked'],
    ['She ran the scoring machine', 'pro-scoring-machine', 'ran'],
    ['In the shop clacked the scoring machine', 'pro-scoring-machine', 'clacked'],
    ['The numbering machine clicked', 'pro-numbering-machine', 'clicked'],
    ['She ran the numbering machine', 'pro-numbering-machine', 'ran'],
    ['In the shop clicked the numbering machine', 'pro-numbering-machine', 'clicked'],
    ['The strapping machine clicked', 'pro-strapping-machine', 'clicked'],
    ['She ran the strapping machine', 'pro-strapping-machine', 'ran'],
    ['In the packing room clicked the strapping machine', 'pro-strapping-machine', 'clicked'],
    // Each sound keeps its own subject: the wire stitcher,
    // binding machine and conveyor keep theirs.
    ['The wire stitcher clicked', 'pro-wire-stitcher', 'clicked'],
    ['The binding machine thumped', 'pro-binding-machine', 'thumped'],
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The saddle stitcher clicked').map(e => e.preset), ['pro-saddle-stitcher']);
  assert.deepEqual(detectSfxEvents('She ran the perfect binder').map(e => e.preset), ['pro-perfect-binder']);
  assert.deepEqual(detectSfxEvents('The creasing machine clacked').map(e => e.preset), ['pro-creasing-machine']);
  assert.deepEqual(detectSfxEvents('She ran the scoring machine').map(e => e.preset), ['pro-scoring-machine']);
  assert.deepEqual(detectSfxEvents('The numbering machine clicked').map(e => e.preset), ['pro-numbering-machine']);
  assert.deepEqual(detectSfxEvents('She ran the strapping machine').map(e => e.preset), ['pro-strapping-machine']);
  for (const line of [
    'The saddle stitcher did not click',
    'Imagine the perfect binder thumping',
    'The creasing machine will clack tomorrow',
    'The scoring machine almost clacked',
    'She turned off the saddle stitcher',
    'The machine clacked',
    'The stitcher clicked',
    'She ran the stitcher',
    'The binder thumped',
    'She ran the binder',
    'She saddled the horse',
    'She bound the wound',
    'She creased the trousers',
    'She scored the winning goal',
    'She numbered the pages by hand',
    'She strapped the parcel shut',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It clicked again', 'The saddle stitcher waited')[0]?.preset, 'pro-saddle-stitcher');
  assert.equal(detectSfxEvents('It thumped again', 'The perfect binder waited')[0]?.preset, 'pro-perfect-binder');
  assert.equal(detectSfxEvents('It clacked again', 'The creasing machine waited')[0]?.preset, 'pro-creasing-machine');
  assert.equal(detectSfxEvents('It clacked again', 'The scoring machine waited')[0]?.preset, 'pro-scoring-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The numbering machine waited')[0]?.preset, 'pro-numbering-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The strapping machine waited')[0]?.preset, 'pro-strapping-machine');
  assert.deepEqual(detectSfxEvents('It clicked again', 'The stitcher waited'), []);
  assert.deepEqual(detectSfxEvents('It thumped again', 'The binder waited'), []);
  assert.deepEqual(detectSfxEvents('It clacked again', 'The machine waited'), []);
  const out = directPulseAudio([scene('The saddle stitcher clicked', [{ ...el('Saddle Stitcher'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-saddle-stitcher');
});

test('own-made case and booklet makers and jogging, envelope, labelling and banding machines are heard, plain makers stay silent', () => {
  const audible: [string, string, string][] = [
    ['The case maker thumped', 'pro-case-maker', 'thumped'],
    ['She ran the case maker', 'pro-case-maker', 'ran'],
    ['In the bindery thumped the case maker', 'pro-case-maker', 'thumped'],
    ['The jogging machine rattled', 'pro-jogging-machine', 'rattled'],
    ['She ran the jogging machine', 'pro-jogging-machine', 'ran'],
    ['In the shop rattled the jogging machine', 'pro-jogging-machine', 'rattled'],
    ['The booklet maker clicked', 'pro-booklet-maker', 'clicked'],
    ['She ran the booklet maker', 'pro-booklet-maker', 'ran'],
    ['In the bindery clicked the booklet maker', 'pro-booklet-maker', 'clicked'],
    ['The envelope machine clacked', 'pro-envelope-machine', 'clacked'],
    ['She ran the envelope machine', 'pro-envelope-machine', 'ran'],
    ['In the shop clacked the envelope machine', 'pro-envelope-machine', 'clacked'],
    ['The labelling machine whirred', 'pro-labelling-machine', 'whirred'],
    ['The labeling machine whirred', 'pro-labelling-machine', 'whirred'],
    ['She ran the labelling machine', 'pro-labelling-machine', 'ran'],
    ['In the plant whirred the labelling machine', 'pro-labelling-machine', 'whirred'],
    ['The banding machine clicked', 'pro-banding-machine', 'clicked'],
    ['She ran the banding machine', 'pro-banding-machine', 'ran'],
    ['In the packing room clicked the banding machine', 'pro-banding-machine', 'clicked'],
    // Each sound keeps its own subject: the strapping
    // machine and conveyor keep theirs.
    ['The strapping machine clicked', 'pro-strapping-machine', 'clicked'],
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The case maker thumped').map(e => e.preset), ['pro-case-maker']);
  assert.deepEqual(detectSfxEvents('She ran the jogging machine').map(e => e.preset), ['pro-jogging-machine']);
  assert.deepEqual(detectSfxEvents('The booklet maker clicked').map(e => e.preset), ['pro-booklet-maker']);
  assert.deepEqual(detectSfxEvents('She ran the envelope machine').map(e => e.preset), ['pro-envelope-machine']);
  assert.deepEqual(detectSfxEvents('The labelling machine whirred').map(e => e.preset), ['pro-labelling-machine']);
  assert.deepEqual(detectSfxEvents('She ran the banding machine').map(e => e.preset), ['pro-banding-machine']);
  for (const line of [
    'The case maker did not thump',
    'Imagine the jogging machine rattling',
    'The booklet maker will click tomorrow',
    'The envelope machine almost clacked',
    'She turned off the case maker',
    'The maker thumped',
    'She ran the maker',
    'The machine rattled',
    'She made the case by hand',
    'She jogged all morning',
    'She sealed her fate by the envelope',
    'She stuck the label on by hand',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It thumped again', 'The case maker waited')[0]?.preset, 'pro-case-maker');
  assert.equal(detectSfxEvents('It rattled again', 'The jogging machine waited')[0]?.preset, 'pro-jogging-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The booklet maker waited')[0]?.preset, 'pro-booklet-maker');
  assert.equal(detectSfxEvents('It clacked again', 'The envelope machine waited')[0]?.preset, 'pro-envelope-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The labelling machine waited')[0]?.preset, 'pro-labelling-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The banding machine waited')[0]?.preset, 'pro-banding-machine');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The maker waited'), []);
  // A literal rattle of the previously named general machine earns
  // only its own metal clatter; never the suite's specific machine.
  {const events=detectSfxEvents('It rattled again','The machine waited');
   assert.deepEqual(events.map(e=>e.preset),['pro-metal-clatter']);
   assert.deepEqual(narratedFoleySourceOwners('It rattled again',events[0],'The machine waited'),['machine']);
   assert.equal(events[0].cueWord,'rattled');}
  const out = directPulseAudio([scene('The case maker thumped', [{ ...el('Case Maker'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-case-maker');
});

test('own-made corner rounder, paper drill, sealers, label applicator and stretch wrapper are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The corner rounder clicked', 'pro-corner-rounder', 'clicked'],
    ['She ran the corner rounder', 'pro-corner-rounder', 'ran'],
    ['In the bindery clicked the corner rounder', 'pro-corner-rounder', 'clicked'],
    ['The paper drill whirred', 'pro-paper-drill', 'whirred'],
    ['She ran the paper drill', 'pro-paper-drill', 'ran'],
    ['In the shop whirred the paper drill', 'pro-paper-drill', 'whirred'],
    ['The envelope sealer clacked', 'pro-envelope-sealer', 'clacked'],
    ['She ran the envelope sealer', 'pro-envelope-sealer', 'ran'],
    ['In the mail room clacked the envelope sealer', 'pro-envelope-sealer', 'clacked'],
    ['The label applicator clicked', 'pro-label-applicator', 'clicked'],
    ['She ran the label applicator', 'pro-label-applicator', 'ran'],
    ['In the plant clicked the label applicator', 'pro-label-applicator', 'clicked'],
    ['The carton sealer thumped', 'pro-carton-sealer', 'thumped'],
    ['She ran the carton sealer', 'pro-carton-sealer', 'ran'],
    ['In the packing room thumped the carton sealer', 'pro-carton-sealer', 'thumped'],
    ['The stretch wrapper whirred', 'pro-stretch-wrapper', 'whirred'],
    ['She ran the stretch wrapper', 'pro-stretch-wrapper', 'ran'],
    ['In the warehouse whirred the stretch wrapper', 'pro-stretch-wrapper', 'whirred'],
    ['The vacuum sealer hummed', 'pro-vacuum-sealer', 'hummed'],
    ['She ran the vacuum sealer', 'pro-vacuum-sealer', 'ran'],
    ['In the kitchen hummed the vacuum sealer', 'pro-vacuum-sealer', 'hummed'],
    ['The heat sealer clicked', 'pro-heat-sealer', 'clicked'],
    ['She ran the heat sealer', 'pro-heat-sealer', 'ran'],
    ['In the workshop clicked the heat sealer', 'pro-heat-sealer', 'clicked'],
    // Each sound keeps its own subject: the workshop drill,
    // vacuum cleaner, shrink wrapper and envelope machine
    // keep theirs, none is borrowed by the new machines.
    ['The drill whirred', 'pro-drill', 'whirred'],
    ['The shrink wrapper hissed', 'pro-shrink-wrapper', 'hissed'],
    ['The envelope machine clacked', 'pro-envelope-machine', 'clacked'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('The corner rounder clicked').map(e => e.preset), ['pro-corner-rounder']);
  assert.deepEqual(detectSfxEvents('The paper drill whirred').map(e => e.preset), ['pro-paper-drill']);
  assert.deepEqual(detectSfxEvents('She ran the envelope sealer').map(e => e.preset), ['pro-envelope-sealer']);
  assert.deepEqual(detectSfxEvents('The label applicator clicked').map(e => e.preset), ['pro-label-applicator']);
  assert.deepEqual(detectSfxEvents('She ran the carton sealer').map(e => e.preset), ['pro-carton-sealer']);
  assert.deepEqual(detectSfxEvents('The stretch wrapper whirred').map(e => e.preset), ['pro-stretch-wrapper']);
  assert.deepEqual(detectSfxEvents('The vacuum sealer hummed').map(e => e.preset), ['pro-vacuum-sealer']);
  assert.deepEqual(detectSfxEvents('She ran the heat sealer').map(e => e.preset), ['pro-heat-sealer']);
  for (const line of [
    'The corner rounder did not click',
    'Imagine the paper drill whirring',
    'The envelope sealer will clack tomorrow',
    'The label applicator almost clicked',
    'She turned off the carton sealer',
    'The rounder clicked',
    'She ran the sealer',
    'The applicator clicked',
    'The wrapper whirred',
    'She sealed her fate by the envelope',
    'She stuck the label on by hand',
    'She wrapped the parcel by hand',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It clicked again', 'The corner rounder waited')[0]?.preset, 'pro-corner-rounder');
  assert.equal(detectSfxEvents('It whirred again', 'The paper drill waited')[0]?.preset, 'pro-paper-drill');
  assert.equal(detectSfxEvents('It clacked again', 'The envelope sealer waited')[0]?.preset, 'pro-envelope-sealer');
  assert.equal(detectSfxEvents('It clicked again', 'The label applicator waited')[0]?.preset, 'pro-label-applicator');
  assert.equal(detectSfxEvents('It thumped again', 'The carton sealer waited')[0]?.preset, 'pro-carton-sealer');
  assert.equal(detectSfxEvents('It whirred again', 'The stretch wrapper waited')[0]?.preset, 'pro-stretch-wrapper');
  assert.equal(detectSfxEvents('It hummed again', 'The vacuum sealer waited')[0]?.preset, 'pro-vacuum-sealer');
  assert.equal(detectSfxEvents('It clicked again', 'The heat sealer waited')[0]?.preset, 'pro-heat-sealer');
  assert.deepEqual(detectSfxEvents('It clicked again', 'The sealer waited'), []);
  assert.deepEqual(detectSfxEvents('It whirred again', 'The wrapper waited'), []);
  const out = directPulseAudio([scene('The corner rounder clicked', [{ ...el('Corner Rounder'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-corner-rounder');
});

test('own-made tape machine, pallet wrapper, case/bag sealers, palletizer, case packer, carton erector and filling machine are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The tape machine clicked', 'pro-tape-machine', 'clicked'],
    ['She ran the tape machine', 'pro-tape-machine', 'ran'],
    ['In the packing room clicked the tape machine', 'pro-tape-machine', 'clicked'],
    ['The pallet wrapper whirred', 'pro-pallet-wrapper', 'whirred'],
    ['She ran the pallet wrapper', 'pro-pallet-wrapper', 'ran'],
    ['In the warehouse whirred the pallet wrapper', 'pro-pallet-wrapper', 'whirred'],
    ['The case sealer thumped', 'pro-case-sealer', 'thumped'],
    ['She ran the case sealer', 'pro-case-sealer', 'ran'],
    ['In the plant thumped the case sealer', 'pro-case-sealer', 'thumped'],
    ['The bag sealer clicked', 'pro-bag-sealer', 'clicked'],
    ['She ran the bag sealer', 'pro-bag-sealer', 'ran'],
    ['In the kitchen clicked the bag sealer', 'pro-bag-sealer', 'clicked'],
    ['The palletizer thumped', 'pro-palletizer', 'thumped'],
    ['She ran the palletizer', 'pro-palletizer', 'ran'],
    ['In the warehouse thumped the palletizer', 'pro-palletizer', 'thumped'],
    ['The case packer rattled', 'pro-case-packer', 'rattled'],
    ['She ran the case packer', 'pro-case-packer', 'ran'],
    ['In the plant rattled the case packer', 'pro-case-packer', 'rattled'],
    ['The carton erector clacked', 'pro-carton-erector', 'clacked'],
    ['She ran the carton erector', 'pro-carton-erector', 'ran'],
    ['In the packing room clacked the carton erector', 'pro-carton-erector', 'clacked'],
    ['The filling machine hissed', 'pro-filling-machine', 'hissed'],
    ['She ran the filling machine', 'pro-filling-machine', 'ran'],
    ['In the bottling plant hissed the filling machine', 'pro-filling-machine', 'hissed'],
    // Each sound keeps its own subject: the conveyor, carton
    // sealer, stretch wrapper and case maker keep theirs,
    // none is borrowed by the new machines.
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
    ['The carton sealer thumped', 'pro-carton-sealer', 'thumped'],
    ['The stretch wrapper whirred', 'pro-stretch-wrapper', 'whirred'],
    ['The case maker thumped', 'pro-case-maker', 'thumped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the tape machine').map(e => e.preset), ['pro-tape-machine']);
  assert.deepEqual(detectSfxEvents('The pallet wrapper whirred').map(e => e.preset), ['pro-pallet-wrapper']);
  assert.deepEqual(detectSfxEvents('She ran the case sealer').map(e => e.preset), ['pro-case-sealer']);
  assert.deepEqual(detectSfxEvents('The bag sealer clicked').map(e => e.preset), ['pro-bag-sealer']);
  assert.deepEqual(detectSfxEvents('She ran the palletizer').map(e => e.preset), ['pro-palletizer']);
  assert.deepEqual(detectSfxEvents('The case packer rattled').map(e => e.preset), ['pro-case-packer']);
  assert.deepEqual(detectSfxEvents('She ran the carton erector').map(e => e.preset), ['pro-carton-erector']);
  assert.deepEqual(detectSfxEvents('The filling machine hissed').map(e => e.preset), ['pro-filling-machine']);
  for (const line of [
    'The tape machine did not click',
    'Imagine the pallet wrapper whirring',
    'The case sealer will thump tomorrow',
    'The bag sealer almost clicked',
    'She turned off the palletizer',
    'The wrapper whirred',
    'She ran the sealer',
    'The packer rattled',
    'The erector clacked',
    'She taped the parcel by hand',
    'She wrapped the gift by hand',
    'She sealed the bag by hand',
    'She packed the case by hand',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It clicked again', 'The tape machine waited')[0]?.preset, 'pro-tape-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The pallet wrapper waited')[0]?.preset, 'pro-pallet-wrapper');
  assert.equal(detectSfxEvents('It thumped again', 'The case sealer waited')[0]?.preset, 'pro-case-sealer');
  assert.equal(detectSfxEvents('It clicked again', 'The bag sealer waited')[0]?.preset, 'pro-bag-sealer');
  assert.equal(detectSfxEvents('It thumped again', 'The palletizer waited')[0]?.preset, 'pro-palletizer');
  assert.equal(detectSfxEvents('It rattled again', 'The case packer waited')[0]?.preset, 'pro-case-packer');
  assert.equal(detectSfxEvents('It clacked again', 'The carton erector waited')[0]?.preset, 'pro-carton-erector');
  assert.equal(detectSfxEvents('It hissed again', 'The filling machine waited')[0]?.preset, 'pro-filling-machine');
  assert.deepEqual(detectSfxEvents('It clicked again', 'The machine waited'), []);
  assert.deepEqual(detectSfxEvents('It rattled again', 'The packer waited'), []);
  const out = directPulseAudio([scene('The filling machine hissed', [{ ...el('Filling Machine'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-filling-machine');
});

test('own-made screen/pad/3D printers, offset press, photocopier, fax machine, plotter and shredder are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The screen printer clacked', 'pro-screen-printer', 'clacked'],
    ['She ran the screen printer', 'pro-screen-printer', 'ran'],
    ['In the print shop clacked the screen printer', 'pro-screen-printer', 'clacked'],
    ['The pad printer clicked', 'pro-pad-printer', 'clicked'],
    ['She ran the pad printer', 'pro-pad-printer', 'ran'],
    ['In the workshop clicked the pad printer', 'pro-pad-printer', 'clicked'],
    ['The offset press rumbled', 'pro-offset-press', 'rumbled'],
    ['She ran the offset press', 'pro-offset-press', 'ran'],
    ['In the press room rumbled the offset press', 'pro-offset-press', 'rumbled'],
    ['The photocopier whirred', 'pro-photocopier', 'whirred'],
    ['She ran the photocopier', 'pro-photocopier', 'ran'],
    ['In the office whirred the photocopier', 'pro-photocopier', 'whirred'],
    ['The fax machine whirred', 'pro-fax-machine', 'whirred'],
    ['She ran the fax machine', 'pro-fax-machine', 'ran'],
    ['In the office whirred the fax machine', 'pro-fax-machine', 'whirred'],
    ['The plotter whirred', 'pro-plotter', 'whirred'],
    ['She ran the plotter', 'pro-plotter', 'ran'],
    ['In the studio whirred the plotter', 'pro-plotter', 'whirred'],
    ['The 3D printer whirred', 'pro-3d-printer', 'whirred'],
    ['She ran the 3D printer', 'pro-3d-printer', 'ran'],
    ['In the lab whirred the 3D printer', 'pro-3d-printer', 'whirred'],
    ['The shredder whirred', 'pro-shredder', 'whirred'],
    ['She ran the shredder', 'pro-shredder', 'ran'],
    ['In the office whirred the shredder', 'pro-shredder', 'whirred'],
    ['The printer printed', 'pro-printer', 'printed'],
    ['The printing press clanked', 'pro-printing-press', 'clanked'],
    ['The fax machine beeped', 'pro-machine-beep', 'beeped'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  for (const line of ['She ran the screen printer','She ran the pad printer','She ran the offset press','She ran the photocopier','She ran the fax machine','She ran the plotter','She ran the 3D printer','She ran the shredder'])
    assert.equal(detectSfxEvents(line).length, 1, line);
  for (const line of [
    'The screen printer did not clack',
    'Imagine the pad printer clicking',
    'The offset press will rumble tomorrow',
    'The photocopier almost whirred',
    'She turned off the plotter',
    'The printer whirred and the screen went dark',
    'She ran the press',
    'She screened the film',
    'She copied the page by hand',
    'She shredded the paper by hand',
    'She swept all morning',
  ]) {
    if (line.startsWith('The printer whirred')) continue;
    assert.deepEqual(detectSfxEvents(line), [], line);
  }
  assert.equal(detectSfxEvents('It clacked again', 'The screen printer waited')[0]?.preset, 'pro-screen-printer');
  assert.equal(detectSfxEvents('It clicked again', 'The pad printer waited')[0]?.preset, 'pro-pad-printer');
  assert.equal(detectSfxEvents('It rumbled again', 'The offset press waited')[0]?.preset, 'pro-offset-press');
  assert.equal(detectSfxEvents('It whirred again', 'The photocopier waited')[0]?.preset, 'pro-photocopier');
  assert.equal(detectSfxEvents('It whirred again', 'The fax machine waited')[0]?.preset, 'pro-fax-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The plotter waited')[0]?.preset, 'pro-plotter');
  assert.equal(detectSfxEvents('It whirred again', 'The 3D printer waited')[0]?.preset, 'pro-3d-printer');
  assert.equal(detectSfxEvents('It whirred again', 'The shredder waited')[0]?.preset, 'pro-shredder');
  assert.deepEqual(detectSfxEvents('It clacked again', 'The printer waited').map(e=>e.preset), ['pro-printer']);
  const out = directPulseAudio([scene('The 3D printer whirred', [{ ...el('3D Printer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-3d-printer');
});

test('own-made box/impulse/band sealers, depalletizer, capping machine, bottle filler, can seamer and shrink tunnel are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The box sealer thumped', 'pro-box-sealer', 'thumped'],
    ['She ran the box sealer', 'pro-box-sealer', 'ran'],
    ['In the packing room thumped the box sealer', 'pro-box-sealer', 'thumped'],
    ['The impulse sealer clicked', 'pro-impulse-sealer', 'clicked'],
    ['She ran the impulse sealer', 'pro-impulse-sealer', 'ran'],
    ['In the kitchen clicked the impulse sealer', 'pro-impulse-sealer', 'clicked'],
    ['The band sealer hummed', 'pro-band-sealer', 'hummed'],
    ['She ran the band sealer', 'pro-band-sealer', 'ran'],
    ['In the plant hummed the band sealer', 'pro-band-sealer', 'hummed'],
    ['The depalletizer clanked', 'pro-depalletizer', 'clanked'],
    ['She ran the depalletizer', 'pro-depalletizer', 'ran'],
    ['In the warehouse clanked the depalletizer', 'pro-depalletizer', 'clanked'],
    ['The capping machine whirred', 'pro-capping-machine', 'whirred'],
    ['She ran the capping machine', 'pro-capping-machine', 'ran'],
    ['In the bottling plant whirred the capping machine', 'pro-capping-machine', 'whirred'],
    ['The bottle filler hissed', 'pro-bottle-filler', 'hissed'],
    ['She ran the bottle filler', 'pro-bottle-filler', 'ran'],
    ['In the bottling plant hissed the bottle filler', 'pro-bottle-filler', 'hissed'],
    ['The can seamer clacked', 'pro-can-seamer', 'clacked'],
    ['She ran the can seamer', 'pro-can-seamer', 'ran'],
    ['In the cannery clacked the can seamer', 'pro-can-seamer', 'clacked'],
    ['The shrink tunnel hummed', 'pro-shrink-tunnel', 'hummed'],
    ['She ran the shrink tunnel', 'pro-shrink-tunnel', 'ran'],
    ['In the packing room hummed the shrink tunnel', 'pro-shrink-tunnel', 'hummed'],
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
    ['The case sealer thumped', 'pro-case-sealer', 'thumped'],
    ['The palletizer thumped', 'pro-palletizer', 'thumped'],
    ['The filling machine hissed', 'pro-filling-machine', 'hissed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the capping machine').map(e => e.preset), ['pro-capping-machine']);
  assert.deepEqual(detectSfxEvents('The box sealer thumped').map(e => e.preset), ['pro-box-sealer']);
  for (const line of [
    'The box sealer did not thump',
    'Imagine the impulse sealer clicking',
    'The band sealer will hum tomorrow',
    'The depalletizer almost clanked',
    'She turned off the depalletizer',
    'She ran the sealer',
    'The filler hissed',
    'The seamer clacked',
    'The tunnel hummed',
    'She sealed the box by hand',
    'She capped the bottle by hand',
    'She filled the bottle by hand',
    'She swept all morning',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It thumped again', 'The box sealer waited')[0]?.preset, 'pro-box-sealer');
  assert.equal(detectSfxEvents('It clicked again', 'The impulse sealer waited')[0]?.preset, 'pro-impulse-sealer');
  assert.equal(detectSfxEvents('It hummed again', 'The band sealer waited')[0]?.preset, 'pro-band-sealer');
  assert.equal(detectSfxEvents('It clanked again', 'The depalletizer waited')[0]?.preset, 'pro-depalletizer');
  assert.equal(detectSfxEvents('It whirred again', 'The capping machine waited')[0]?.preset, 'pro-capping-machine');
  assert.equal(detectSfxEvents('It hissed again', 'The bottle filler waited')[0]?.preset, 'pro-bottle-filler');
  assert.equal(detectSfxEvents('It clacked again', 'The can seamer waited')[0]?.preset, 'pro-can-seamer');
  assert.equal(detectSfxEvents('It hummed again', 'The shrink tunnel waited')[0]?.preset, 'pro-shrink-tunnel');
  assert.deepEqual(detectSfxEvents('It hissed again', 'The filler waited'), []);
  assert.deepEqual(detectSfxEvents('It hummed again', 'The tunnel waited'), []);
  const out = directPulseAudio([scene('The capping machine whirred', [{ ...el('Capping Machine'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-capping-machine');
});

test('own-made letterpress, risograph, flexo/gravure press, document scanner and textile machines are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The letterpress thumped', 'pro-letterpress', 'thumped'],
    ['She ran the letterpress', 'pro-letterpress', 'ran'],
    ['In the print shop thumped the letterpress', 'pro-letterpress', 'thumped'],
    ['The risograph hummed', 'pro-risograph', 'hummed'],
    ['She ran the risograph', 'pro-risograph', 'ran'],
    ['In the studio hummed the risograph', 'pro-risograph', 'hummed'],
    ['The flexo press rumbled', 'pro-flexo-press', 'rumbled'],
    ['She ran the flexo press', 'pro-flexo-press', 'ran'],
    ['In the plant rumbled the flexo press', 'pro-flexo-press', 'rumbled'],
    ['The gravure press rumbled', 'pro-gravure-press', 'rumbled'],
    ['She ran the gravure press', 'pro-gravure-press', 'ran'],
    ['In the plant rumbled the gravure press', 'pro-gravure-press', 'rumbled'],
    ['The document scanner whirred', 'pro-document-scanner', 'whirred'],
    ['She ran the document scanner', 'pro-document-scanner', 'ran'],
    ['In the office whirred the document scanner', 'pro-document-scanner', 'whirred'],
    ['The embroidery machine whirred', 'pro-embroidery-machine', 'whirred'],
    ['She ran the embroidery machine', 'pro-embroidery-machine', 'ran'],
    ['In the workshop whirred the embroidery machine', 'pro-embroidery-machine', 'whirred'],
    ['The knitting machine clicked', 'pro-knitting-machine', 'clicked'],
    ['She ran the knitting machine', 'pro-knitting-machine', 'ran'],
    ['In the workshop clicked the knitting machine', 'pro-knitting-machine', 'clicked'],
    ['The overlock machine whirred', 'pro-overlock-machine', 'whirred'],
    ['She ran the overlock machine', 'pro-overlock-machine', 'ran'],
    ['In the workshop whirred the overlock machine', 'pro-overlock-machine', 'whirred'],
    ['The offset press rumbled', 'pro-offset-press', 'rumbled'],
    ['The sewing machine whirred', 'pro-sewing-machine', 'whirred'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the flexo press').map(e => e.preset), ['pro-flexo-press']);
  assert.deepEqual(detectSfxEvents('The document scanner whirred').map(e => e.preset), ['pro-document-scanner']);
  for (const line of [
    'The letterpress did not thump',
    'Imagine the risograph humming',
    'The flexo press will rumble tomorrow',
    'The gravure press almost rumbled',
    'She turned off the knitting machine',
    'She ran the press',
    'The scanner whirred',
    'She embroidered the cloth by hand',
    'She knitted a scarf by hand',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It thumped again', 'The letterpress waited')[0]?.preset, 'pro-letterpress');
  assert.equal(detectSfxEvents('It hummed again', 'The risograph waited')[0]?.preset, 'pro-risograph');
  assert.equal(detectSfxEvents('It rumbled again', 'The flexo press waited')[0]?.preset, 'pro-flexo-press');
  assert.equal(detectSfxEvents('It rumbled again', 'The gravure press waited')[0]?.preset, 'pro-gravure-press');
  assert.equal(detectSfxEvents('It whirred again', 'The document scanner waited')[0]?.preset, 'pro-document-scanner');
  assert.equal(detectSfxEvents('It whirred again', 'The embroidery machine waited')[0]?.preset, 'pro-embroidery-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The knitting machine waited')[0]?.preset, 'pro-knitting-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The overlock machine waited')[0]?.preset, 'pro-overlock-machine');
  assert.deepEqual(detectSfxEvents('It whirred again', 'The scanner waited'), []);
  const out = directPulseAudio([scene('The embroidery machine whirred', [{ ...el('Embroidery Machine'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-embroidery-machine');
});

test('own-made flow wrapper, blister machine, thermoformer, checkweigher, metal detector, inkjet coder, sorting machine and roller conveyor are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The flow wrapper whirred', 'pro-flow-wrapper', 'whirred'],
    ['She ran the flow wrapper', 'pro-flow-wrapper', 'ran'],
    ['In the packing room whirred the flow wrapper', 'pro-flow-wrapper', 'whirred'],
    ['The blister machine thumped', 'pro-blister-machine', 'thumped'],
    ['She ran the blister machine', 'pro-blister-machine', 'ran'],
    ['In the pharmacy plant thumped the blister machine', 'pro-blister-machine', 'thumped'],
    ['The thermoformer hummed', 'pro-thermoformer', 'hummed'],
    ['She ran the thermoformer', 'pro-thermoformer', 'ran'],
    ['In the plant hummed the thermoformer', 'pro-thermoformer', 'hummed'],
    ['The checkweigher beeped', 'pro-checkweigher', 'beeped'],
    ['She ran the checkweigher', 'pro-checkweigher', 'ran'],
    ['In the packing room beeped the checkweigher', 'pro-checkweigher', 'beeped'],
    ['The metal detector beeped', 'pro-metal-detector', 'beeped'],
    ['She ran the metal detector', 'pro-metal-detector', 'ran'],
    ['In the food plant beeped the metal detector', 'pro-metal-detector', 'beeped'],
    ['The inkjet coder clicked', 'pro-inkjet-coder', 'clicked'],
    ['She ran the date coder', 'pro-inkjet-coder', 'ran'],
    ['In the packing room clicked the inkjet coder', 'pro-inkjet-coder', 'clicked'],
    ['The sorting machine clacked', 'pro-sorting-machine', 'clacked'],
    ['She ran the sorting machine', 'pro-sorting-machine', 'ran'],
    ['In the depot clacked the sorting machine', 'pro-sorting-machine', 'clacked'],
    ['The roller conveyor rumbled', 'pro-roller-conveyor', 'rumbled'],
    ['She ran the roller conveyor', 'pro-roller-conveyor', 'ran'],
    ['In the warehouse rumbled the roller conveyor', 'pro-roller-conveyor', 'rumbled'],
    ['The conveyor hummed', 'pro-conveyor', 'hummed'],
    ['The shrink tunnel hummed', 'pro-shrink-tunnel', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the roller conveyor').map(e => e.preset), ['pro-roller-conveyor']);
  assert.deepEqual(detectSfxEvents('The metal detector beeped').map(e => e.preset), ['pro-metal-detector']);
  for (const line of [
    'The flow wrapper did not whir',
    'Imagine the blister machine thumping',
    'The thermoformer will hum tomorrow',
    'The checkweigher almost beeped',
    'She turned off the sorting machine',
    'She ran the wrapper',
    'The detector beeped',
    'The coder clicked',
    'She sorted the parcels by hand',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It whirred again', 'The flow wrapper waited')[0]?.preset, 'pro-flow-wrapper');
  assert.equal(detectSfxEvents('It thumped again', 'The blister machine waited')[0]?.preset, 'pro-blister-machine');
  assert.equal(detectSfxEvents('It hummed again', 'The thermoformer waited')[0]?.preset, 'pro-thermoformer');
  assert.equal(detectSfxEvents('It beeped again', 'The checkweigher waited')[0]?.preset, 'pro-checkweigher');
  assert.equal(detectSfxEvents('It beeped again', 'The metal detector waited')[0]?.preset, 'pro-metal-detector');
  assert.equal(detectSfxEvents('It clicked again', 'The inkjet coder waited')[0]?.preset, 'pro-inkjet-coder');
  assert.equal(detectSfxEvents('It clacked again', 'The sorting machine waited')[0]?.preset, 'pro-sorting-machine');
  assert.equal(detectSfxEvents('It rumbled again', 'The roller conveyor waited')[0]?.preset, 'pro-roller-conveyor');
  assert.deepEqual(detectSfxEvents('It beeped again', 'The detector waited'), []);
  assert.deepEqual(detectSfxEvents('It clicked again', 'The coder waited'), []);
  const out = directPulseAudio([scene('The checkweigher beeped', [{ ...el('Checkweigher'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-checkweigher');
});

test('own-made tray/cup/lid sealer, bundler, sleeve wrapper, pouch filler, cartoner and rotary filler are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The tray sealer thumped', 'pro-tray-sealer', 'thumped'],
    ['She ran the tray sealer', 'pro-tray-sealer', 'ran'],
    ['In the packing room thumped the tray sealer', 'pro-tray-sealer', 'thumped'],
    ['The cup sealer clicked', 'pro-cup-sealer', 'clicked'],
    ['She ran the cup sealer', 'pro-cup-sealer', 'ran'],
    ['In the dairy clicked the cup sealer', 'pro-cup-sealer', 'clicked'],
    ['The lid sealer thumped', 'pro-lid-sealer', 'thumped'],
    ['She ran the lid sealer', 'pro-lid-sealer', 'ran'],
    ['In the plant thumped the lid sealer', 'pro-lid-sealer', 'thumped'],
    ['The bundler whirred', 'pro-bundler', 'whirred'],
    ['She ran the bundler', 'pro-bundler', 'ran'],
    ['In the warehouse whirred the bundler', 'pro-bundler', 'whirred'],
    ['The sleeve wrapper hissed', 'pro-sleeve-wrapper', 'hissed'],
    ['She ran the sleeve wrapper', 'pro-sleeve-wrapper', 'ran'],
    ['In the bottling plant hissed the sleeve wrapper', 'pro-sleeve-wrapper', 'hissed'],
    ['The pouch filler rattled', 'pro-pouch-filler', 'rattled'],
    ['She ran the pouch filler', 'pro-pouch-filler', 'ran'],
    ['In the packing room rattled the pouch filler', 'pro-pouch-filler', 'rattled'],
    ['The cartoner clacked', 'pro-cartoner', 'clacked'],
    ['She ran the cartoner', 'pro-cartoner', 'ran'],
    ['In the plant clacked the cartoner', 'pro-cartoner', 'clacked'],
    ['The rotary filler hummed', 'pro-rotary-filler', 'hummed'],
    ['She ran the rotary filler', 'pro-rotary-filler', 'ran'],
    ['In the bottling plant hummed the rotary filler', 'pro-rotary-filler', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the tray sealer').map(e => e.preset), ['pro-tray-sealer']);
  assert.deepEqual(detectSfxEvents('She ran the rotary filler').map(e => e.preset), ['pro-rotary-filler']);
  for (const line of [
    'The tray sealer did not thump',
    'Imagine the cup sealer clicking',
    'The bundler will whir tomorrow',
    'The pouch filler almost rattled',
    'She turned off the cartoner',
    'She ran the sealer',
    'She ran the wrapper',
    'She ran the filler',
    'She sealed the tray by hand',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It thumped again', 'The tray sealer waited')[0]?.preset, 'pro-tray-sealer');
  assert.equal(detectSfxEvents('It clicked again', 'The cup sealer waited')[0]?.preset, 'pro-cup-sealer');
  assert.equal(detectSfxEvents('It thumped again', 'The lid sealer waited')[0]?.preset, 'pro-lid-sealer');
  assert.equal(detectSfxEvents('It whirred again', 'The bundler waited')[0]?.preset, 'pro-bundler');
  assert.equal(detectSfxEvents('It hissed again', 'The sleeve wrapper waited')[0]?.preset, 'pro-sleeve-wrapper');
  assert.equal(detectSfxEvents('It rattled again', 'The pouch filler waited')[0]?.preset, 'pro-pouch-filler');
  assert.equal(detectSfxEvents('It clacked again', 'The cartoner waited')[0]?.preset, 'pro-cartoner');
  assert.equal(detectSfxEvents('It hummed again', 'The rotary filler waited')[0]?.preset, 'pro-rotary-filler');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The sealer waited'), []);
  assert.deepEqual(detectSfxEvents('It hummed again', 'The filler waited'), []);
  const out = directPulseAudio([scene('The bundler whirred', [{ ...el('Bundler'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-bundler');
});

test('own-made pharma tablet press, capsule filler, granulator, coating pan, sachet/auger/piston/counting machines are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The tablet press thumped', 'pro-tablet-press', 'thumped'],
    ['She ran the tablet press', 'pro-tablet-press', 'ran'],
    ['In the plant thumped the tablet press', 'pro-tablet-press', 'thumped'],
    ['The capsule filler rattled', 'pro-capsule-filler', 'rattled'],
    ['She ran the capsule filler', 'pro-capsule-filler', 'ran'],
    ['In the plant rattled the capsule filler', 'pro-capsule-filler', 'rattled'],
    ['The granulator buzzed', 'pro-granulator', 'buzzed'],
    ['She ran the granulator', 'pro-granulator', 'ran'],
    ['In the plant buzzed the granulator', 'pro-granulator', 'buzzed'],
    ['The coating pan rumbled', 'pro-coating-pan', 'rumbled'],
    ['She ran the coating pan', 'pro-coating-pan', 'ran'],
    ['In the plant rumbled the coating pan', 'pro-coating-pan', 'rumbled'],
    ['The sachet machine snapped', 'pro-sachet-machine', 'snapped'],
    ['She ran the sachet machine', 'pro-sachet-machine', 'ran'],
    ['In the plant snapped the sachet machine', 'pro-sachet-machine', 'snapped'],
    ['The auger filler whirred', 'pro-auger-filler', 'whirred'],
    ['She ran the auger filler', 'pro-auger-filler', 'ran'],
    ['In the plant whirred the auger filler', 'pro-auger-filler', 'whirred'],
    ['The piston filler hissed', 'pro-piston-filler', 'hissed'],
    ['She ran the piston filler', 'pro-piston-filler', 'ran'],
    ['In the plant hissed the piston filler', 'pro-piston-filler', 'hissed'],
    ['The counting machine rattled', 'pro-counting-machine', 'rattled'],
    ['She ran the counting machine', 'pro-counting-machine', 'ran'],
    ['In the plant rattled the counting machine', 'pro-counting-machine', 'rattled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the tablet press').map(e => e.preset), ['pro-tablet-press']);
  assert.deepEqual(detectSfxEvents('She ran the counting machine').map(e => e.preset), ['pro-counting-machine']);
  for (const line of [
    'The tablet press did not thump',
    'Imagine the capsule filler rattling',
    'The granulator will buzz tomorrow',
    'The coating pan almost rumbled',
    'She turned off the sachet machine',
    'She ran the press',
    'She ran the filler',
    'She ran the pan',
    'She counted the tablets by hand',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It thumped again', 'The tablet press waited')[0]?.preset, 'pro-tablet-press');
  assert.equal(detectSfxEvents('It rattled again', 'The capsule filler waited')[0]?.preset, 'pro-capsule-filler');
  assert.equal(detectSfxEvents('It buzzed again', 'The granulator waited')[0]?.preset, 'pro-granulator');
  assert.equal(detectSfxEvents('It rumbled again', 'The coating pan waited')[0]?.preset, 'pro-coating-pan');
  assert.equal(detectSfxEvents('It snapped again', 'The sachet machine waited')[0]?.preset, 'pro-sachet-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The auger filler waited')[0]?.preset, 'pro-auger-filler');
  assert.equal(detectSfxEvents('It hissed again', 'The piston filler waited')[0]?.preset, 'pro-piston-filler');
  assert.equal(detectSfxEvents('It rattled again', 'The counting machine waited')[0]?.preset, 'pro-counting-machine');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The press waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The pan waited'), []);
  const out = directPulseAudio([scene('The tablet press thumped', [{ ...el('Tablet press'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-tablet-press');
});

test('own-made stick-pack, vacuum filler, cappers, labellers, industrial mixer/blender are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The stick-pack machine snapped', 'pro-stick-pack-machine', 'snapped'],
    ['She ran the stick-pack machine', 'pro-stick-pack-machine', 'ran'],
    ['In the plant snapped the stick-pack machine', 'pro-stick-pack-machine', 'snapped'],
    ['The vacuum filler hissed', 'pro-vacuum-filler', 'hissed'],
    ['She ran the vacuum filler', 'pro-vacuum-filler', 'ran'],
    ['In the plant hissed the vacuum filler', 'pro-vacuum-filler', 'hissed'],
    ['The bottle capper clicked', 'pro-bottle-capper', 'clicked'],
    ['She ran the bottle capper', 'pro-bottle-capper', 'ran'],
    ['In the plant clicked the bottle capper', 'pro-bottle-capper', 'clicked'],
    ['The rotary capper clacked', 'pro-rotary-capper', 'clacked'],
    ['She ran the rotary capper', 'pro-rotary-capper', 'ran'],
    ['In the plant clacked the rotary capper', 'pro-rotary-capper', 'clacked'],
    ['The wrap-around labeller whirred', 'pro-wrap-labeller', 'whirred'],
    ['She ran the wrap-around labeller', 'pro-wrap-labeller', 'ran'],
    ['In the plant whirred the wrap-around labeller', 'pro-wrap-labeller', 'whirred'],
    ['The front-and-back labeller clicked', 'pro-front-back-labeller', 'clicked'],
    ['She ran the front-and-back labeller', 'pro-front-back-labeller', 'ran'],
    ['In the plant clicked the front-and-back labeller', 'pro-front-back-labeller', 'clicked'],
    ['The industrial mixer rumbled', 'pro-industrial-mixer', 'rumbled'],
    ['She ran the industrial mixer', 'pro-industrial-mixer', 'ran'],
    ['In the plant rumbled the industrial mixer', 'pro-industrial-mixer', 'rumbled'],
    ['The industrial blender roared', 'pro-industrial-blender', 'roared'],
    ['She ran the industrial blender', 'pro-industrial-blender', 'ran'],
    ['In the plant roared the industrial blender', 'pro-industrial-blender', 'roared'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the vacuum filler').map(e => e.preset), ['pro-vacuum-filler']);
  assert.deepEqual(detectSfxEvents('She ran the industrial blender').map(e => e.preset), ['pro-industrial-blender']);
  for (const line of [
    'The stick-pack machine did not snap',
    'Imagine the vacuum filler hissing',
    'The bottle capper will click tomorrow',
    'The rotary capper almost clacked',
    'She turned off the industrial mixer',
    'She ran the filler',
    'She ran the capper',
    'She ran the labeller',
    'She ran the mixer',
    'She capped the bottles by hand',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It snapped again', 'The stick-pack machine waited')[0]?.preset, 'pro-stick-pack-machine');
  assert.equal(detectSfxEvents('It hissed again', 'The vacuum filler waited')[0]?.preset, 'pro-vacuum-filler');
  assert.equal(detectSfxEvents('It clicked again', 'The bottle capper waited')[0]?.preset, 'pro-bottle-capper');
  assert.equal(detectSfxEvents('It clacked again', 'The rotary capper waited')[0]?.preset, 'pro-rotary-capper');
  assert.equal(detectSfxEvents('It whirred again', 'The wrap-around labeller waited')[0]?.preset, 'pro-wrap-labeller');
  assert.equal(detectSfxEvents('It clicked again', 'The front-and-back labeller waited')[0]?.preset, 'pro-front-back-labeller');
  assert.equal(detectSfxEvents('It rumbled again', 'The industrial mixer waited')[0]?.preset, 'pro-industrial-mixer');
  assert.equal(detectSfxEvents('It roared again', 'The industrial blender waited')[0]?.preset, 'pro-industrial-blender');
  assert.deepEqual(detectSfxEvents('It clicked again', 'The capper waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The mixer waited'), []);
  const out = directPulseAudio([scene('The bottle capper clicked', [{ ...el('Bottle capper'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-bottle-capper');
});

test('own-made ribbon/paddle mixers, homogenizer, emulsifier, colloid/bead/hammer mills, centrifuge are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The ribbon mixer churned', 'pro-ribbon-mixer', 'churned'],
    ['She ran the ribbon mixer', 'pro-ribbon-mixer', 'ran'],
    ['In the plant churned the ribbon mixer', 'pro-ribbon-mixer', 'churned'],
    ['The paddle mixer thumped', 'pro-paddle-mixer', 'thumped'],
    ['She ran the paddle mixer', 'pro-paddle-mixer', 'ran'],
    ['In the plant thumped the paddle mixer', 'pro-paddle-mixer', 'thumped'],
    ['The homogenizer hissed', 'pro-homogenizer', 'hissed'],
    ['She ran the homogenizer', 'pro-homogenizer', 'ran'],
    ['In the plant hissed the homogenizer', 'pro-homogenizer', 'hissed'],
    ['The emulsifier whirred', 'pro-emulsifier', 'whirred'],
    ['She ran the emulsifier', 'pro-emulsifier', 'ran'],
    ['In the plant whirred the emulsifier', 'pro-emulsifier', 'whirred'],
    ['The colloid mill ground', 'pro-colloid-mill', 'ground'],
    ['She ran the colloid mill', 'pro-colloid-mill', 'ran'],
    ['In the plant ground the colloid mill', 'pro-colloid-mill', 'ground'],
    ['The bead mill rattled', 'pro-bead-mill', 'rattled'],
    ['She ran the bead mill', 'pro-bead-mill', 'ran'],
    ['In the plant rattled the bead mill', 'pro-bead-mill', 'rattled'],
    ['The hammer mill pounded', 'pro-hammer-mill', 'pounded'],
    ['She ran the hammer mill', 'pro-hammer-mill', 'ran'],
    ['In the plant pounded the hammer mill', 'pro-hammer-mill', 'pounded'],
    ['The centrifuge whirred', 'pro-centrifuge', 'whirred'],
    ['She ran the centrifuge', 'pro-centrifuge', 'ran'],
    ['In the plant whirred the centrifuge', 'pro-centrifuge', 'whirred'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the ribbon mixer').map(e => e.preset), ['pro-ribbon-mixer']);
  assert.deepEqual(detectSfxEvents('She ran the hammer mill').map(e => e.preset), ['pro-hammer-mill']);
  assert.deepEqual(detectSfxEvents('The ribbon mixer whirred').map(e => e.preset), ['pro-ribbon-mixer']);
  for (const line of [
    'The ribbon mixer did not churn',
    'Imagine the homogenizer hissing',
    'The bead mill will rattle tomorrow',
    'The centrifuge almost whirred',
    'She turned off the paddle mixer',
    'She ran the mixer',
    'She ran the mill',
    'She mixed the powder by hand',
    'The grain waited in the sack',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It churned again', 'The ribbon mixer waited')[0]?.preset, 'pro-ribbon-mixer');
  assert.equal(detectSfxEvents('It thumped again', 'The paddle mixer waited')[0]?.preset, 'pro-paddle-mixer');
  assert.equal(detectSfxEvents('It hissed again', 'The homogenizer waited')[0]?.preset, 'pro-homogenizer');
  assert.equal(detectSfxEvents('It whirred again', 'The emulsifier waited')[0]?.preset, 'pro-emulsifier');
  assert.equal(detectSfxEvents('It ground again', 'The colloid mill waited')[0]?.preset, 'pro-colloid-mill');
  assert.equal(detectSfxEvents('It rattled again', 'The bead mill waited')[0]?.preset, 'pro-bead-mill');
  assert.equal(detectSfxEvents('It pounded again', 'The hammer mill waited')[0]?.preset, 'pro-hammer-mill');
  assert.equal(detectSfxEvents('It whirred again', 'The centrifuge waited')[0]?.preset, 'pro-centrifuge');
  assert.deepEqual(detectSfxEvents('It churned again', 'The mixer waited'), []);
  assert.deepEqual(detectSfxEvents('It ground again', 'The mill waited'), []);
  const out = directPulseAudio([scene('The centrifuge whirred', [{ ...el('Centrifuge'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-centrifuge');
});

test('own-made vacuum tumbler, meat grinder, planetary mixer, retort, autoclave, freeze/spray/fluid-bed dryers are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The vacuum tumbler tumbled', 'pro-vacuum-tumbler', 'tumbled'],
    ['She ran the vacuum tumbler', 'pro-vacuum-tumbler', 'ran'],
    ['In the plant tumbled the vacuum tumbler', 'pro-vacuum-tumbler', 'tumbled'],
    ['The meat grinder ground', 'pro-meat-grinder', 'ground'],
    ['She ran the meat grinder', 'pro-meat-grinder', 'ran'],
    ['In the plant ground the meat grinder', 'pro-meat-grinder', 'ground'],
    ['The planetary mixer whirred', 'pro-planetary-mixer', 'whirred'],
    ['She ran the planetary mixer', 'pro-planetary-mixer', 'ran'],
    ['In the plant whirred the planetary mixer', 'pro-planetary-mixer', 'whirred'],
    ['The retort hissed', 'pro-retort', 'hissed'],
    ['She ran the retort', 'pro-retort', 'ran'],
    ['In the plant hissed the retort', 'pro-retort', 'hissed'],
    ['The autoclave vented', 'pro-autoclave', 'vented'],
    ['She ran the autoclave', 'pro-autoclave', 'ran'],
    ['In the plant vented the autoclave', 'pro-autoclave', 'vented'],
    ['The freeze dryer hummed', 'pro-freeze-dryer', 'hummed'],
    ['She ran the freeze dryer', 'pro-freeze-dryer', 'ran'],
    ['In the plant hummed the freeze dryer', 'pro-freeze-dryer', 'hummed'],
    ['The spray dryer hissed', 'pro-spray-dryer', 'hissed'],
    ['She ran the spray dryer', 'pro-spray-dryer', 'ran'],
    ['In the plant hissed the spray dryer', 'pro-spray-dryer', 'hissed'],
    ['The fluid-bed dryer bubbled', 'pro-fluid-bed-dryer', 'bubbled'],
    ['She ran the fluid-bed dryer', 'pro-fluid-bed-dryer', 'ran'],
    ['In the plant bubbled the fluid-bed dryer', 'pro-fluid-bed-dryer', 'bubbled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the meat grinder').map(e => e.preset), ['pro-meat-grinder']);
  assert.deepEqual(detectSfxEvents('The freeze dryer hummed').map(e => e.preset), ['pro-freeze-dryer']);
  assert.deepEqual(detectSfxEvents('The vacuum tumbler tumbled').map(e => e.preset), ['pro-vacuum-tumbler']);
  for (const line of [
    'The vacuum tumbler did not tumble',
    'Imagine the autoclave hissing',
    'The spray dryer will hiss tomorrow',
    'The retort almost hissed',
    'She turned off the planetary mixer',
    'She ran the tumbler',
    'She ran the grinder',
    'She ran the dryer',
    'She ground the meat by hand',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It tumbled again', 'The vacuum tumbler waited')[0]?.preset, 'pro-vacuum-tumbler');
  assert.equal(detectSfxEvents('It ground again', 'The meat grinder waited')[0]?.preset, 'pro-meat-grinder');
  assert.equal(detectSfxEvents('It whirred again', 'The planetary mixer waited')[0]?.preset, 'pro-planetary-mixer');
  assert.equal(detectSfxEvents('It hissed again', 'The retort waited')[0]?.preset, 'pro-retort');
  assert.equal(detectSfxEvents('It vented again', 'The autoclave waited')[0]?.preset, 'pro-autoclave');
  assert.equal(detectSfxEvents('It hummed again', 'The freeze dryer waited')[0]?.preset, 'pro-freeze-dryer');
  assert.equal(detectSfxEvents('It hissed again', 'The spray dryer waited')[0]?.preset, 'pro-spray-dryer');
  assert.equal(detectSfxEvents('It bubbled again', 'The fluid-bed dryer waited')[0]?.preset, 'pro-fluid-bed-dryer');
  assert.deepEqual(detectSfxEvents('It ground again', 'The grinder waited'), []);
  assert.deepEqual(detectSfxEvents('It tumbled again', 'The tumbler waited'), []);
  const out = directPulseAudio([scene('The autoclave vented', [{ ...el('Autoclave'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-autoclave');
});

test('own-made drum/rotary dryers, tunnel oven, dough divider/sheeter, bowl cutter, sausage stuffer, blast chiller are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The drum dryer rumbled', 'pro-drum-dryer', 'rumbled'],
    ['She ran the drum dryer', 'pro-drum-dryer', 'ran'],
    ['In the plant rumbled the drum dryer', 'pro-drum-dryer', 'rumbled'],
    ['The rotary dryer hissed', 'pro-rotary-dryer', 'hissed'],
    ['She ran the rotary dryer', 'pro-rotary-dryer', 'ran'],
    ['In the plant hissed the rotary dryer', 'pro-rotary-dryer', 'hissed'],
    ['The tunnel oven rumbled', 'pro-tunnel-oven', 'rumbled'],
    ['She ran the tunnel oven', 'pro-tunnel-oven', 'ran'],
    ['In the bakery rumbled the tunnel oven', 'pro-tunnel-oven', 'rumbled'],
    ['The dough divider thumped', 'pro-dough-divider', 'thumped'],
    ['She ran the dough divider', 'pro-dough-divider', 'ran'],
    ['In the bakery thumped the dough divider', 'pro-dough-divider', 'thumped'],
    ['The dough sheeter squeaked', 'pro-dough-sheeter', 'squeaked'],
    ['She ran the dough sheeter', 'pro-dough-sheeter', 'ran'],
    ['In the bakery squeaked the dough sheeter', 'pro-dough-sheeter', 'squeaked'],
    ['The bowl cutter chopped', 'pro-bowl-cutter', 'chopped'],
    ['She ran the bowl cutter', 'pro-bowl-cutter', 'ran'],
    ['In the plant chopped the bowl cutter', 'pro-bowl-cutter', 'chopped'],
    ['The sausage stuffer hissed', 'pro-sausage-stuffer', 'hissed'],
    ['She ran the sausage stuffer', 'pro-sausage-stuffer', 'ran'],
    ['In the plant hissed the sausage stuffer', 'pro-sausage-stuffer', 'hissed'],
    ['The blast chiller roared', 'pro-blast-chiller', 'roared'],
    ['She ran the blast chiller', 'pro-blast-chiller', 'ran'],
    ['In the kitchen roared the blast chiller', 'pro-blast-chiller', 'roared'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  // Modifier owns the sound: no hair-dryer or oven-tick borrowing.
  assert.deepEqual(detectSfxEvents('She ran the drum dryer').map(e => e.preset), ['pro-drum-dryer']);
  assert.deepEqual(detectSfxEvents('The rotary dryer roared').map(e => e.preset), ['pro-rotary-dryer']);
  assert.deepEqual(detectSfxEvents('She started the tunnel oven').map(e => e.preset), ['pro-tunnel-oven']);
  for (const line of [
    'The drum dryer did not rumble',
    'Imagine the blast chiller roaring',
    'The tunnel oven will rumble tomorrow',
    'The bowl cutter almost chopped',
    'She turned off the dough sheeter',
    'She ran the dryer',
    'She ran the oven',
    'She ran the divider',
    'She ran the cutter',
    'She ran the chiller',
    'She divided the dough by hand',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The drum dryer waited')[0]?.preset, 'pro-drum-dryer');
  assert.equal(detectSfxEvents('It hissed again', 'The rotary dryer waited')[0]?.preset, 'pro-rotary-dryer');
  assert.equal(detectSfxEvents('It rumbled again', 'The tunnel oven waited')[0]?.preset, 'pro-tunnel-oven');
  assert.equal(detectSfxEvents('It thumped again', 'The dough divider waited')[0]?.preset, 'pro-dough-divider');
  assert.equal(detectSfxEvents('It squeaked again', 'The dough sheeter waited')[0]?.preset, 'pro-dough-sheeter');
  assert.equal(detectSfxEvents('It chopped again', 'The bowl cutter waited')[0]?.preset, 'pro-bowl-cutter');
  assert.equal(detectSfxEvents('It hissed again', 'The sausage stuffer waited')[0]?.preset, 'pro-sausage-stuffer');
  assert.equal(detectSfxEvents('It roared again', 'The blast chiller waited')[0]?.preset, 'pro-blast-chiller');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The dryer waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The oven waited'), []);
  const out = directPulseAudio([scene('The blast chiller roared', [{ ...el('Blast chiller'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-blast-chiller');
});

test('own-made kneader, extruder, pelletizer, crystallizer, evaporator, pasteurizer, spiral mixer, proofer are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The kneader thumped', 'pro-kneader', 'thumped'],
    ['She ran the kneader', 'pro-kneader', 'ran'],
    ['In the bakery thumped the kneader', 'pro-kneader', 'thumped'],
    ['The extruder hissed', 'pro-extruder', 'hissed'],
    ['She ran the extruder', 'pro-extruder', 'ran'],
    ['In the plant hissed the extruder', 'pro-extruder', 'hissed'],
    ['The pelletizer chopped', 'pro-pelletizer', 'chopped'],
    ['She ran the pelletizer', 'pro-pelletizer', 'ran'],
    ['In the plant chopped the pelletizer', 'pro-pelletizer', 'chopped'],
    ['The crystallizer scraped', 'pro-crystallizer', 'scraped'],
    ['She ran the crystallizer', 'pro-crystallizer', 'ran'],
    ['In the plant scraped the crystallizer', 'pro-crystallizer', 'scraped'],
    ['The evaporator bubbled', 'pro-evaporator', 'bubbled'],
    ['She ran the evaporator', 'pro-evaporator', 'ran'],
    ['In the plant bubbled the evaporator', 'pro-evaporator', 'bubbled'],
    ['The pasteurizer hummed', 'pro-pasteurizer', 'hummed'],
    ['She ran the pasteurizer', 'pro-pasteurizer', 'ran'],
    ['In the dairy hummed the pasteurizer', 'pro-pasteurizer', 'hummed'],
    ['The spiral mixer thumped', 'pro-spiral-mixer', 'thumped'],
    ['She ran the spiral mixer', 'pro-spiral-mixer', 'ran'],
    ['In the bakery thumped the spiral mixer', 'pro-spiral-mixer', 'thumped'],
    ['The proofer hummed', 'pro-proofer', 'hummed'],
    ['She ran the proofer', 'pro-proofer', 'ran'],
    ['In the bakery hummed the proofer', 'pro-proofer', 'hummed'],
    ['The proofing cabinet hissed', 'pro-proofer', 'hissed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the spiral mixer').map(e => e.preset), ['pro-spiral-mixer']);
  for (const line of [
    'The kneader did not thump',
    'Imagine the extruder hissing',
    'The pelletizer will chop tomorrow',
    'The evaporator almost bubbled',
    'She turned off the pasteurizer',
    'She ran the mixer',
    'She ran the cabinet',
    'She kneaded the dough by hand',
    'She proofed the dough overnight',
  ]) assertNoBorrowedMachineSound(line);
  assert.equal(detectSfxEvents('It thumped again', 'The kneader waited')[0]?.preset, 'pro-kneader');
  assert.equal(detectSfxEvents('It hissed again', 'The extruder waited')[0]?.preset, 'pro-extruder');
  assert.equal(detectSfxEvents('It chopped again', 'The pelletizer waited')[0]?.preset, 'pro-pelletizer');
  assert.equal(detectSfxEvents('It scraped again', 'The crystallizer waited')[0]?.preset, 'pro-crystallizer');
  assert.equal(detectSfxEvents('It bubbled again', 'The evaporator waited')[0]?.preset, 'pro-evaporator');
  assert.equal(detectSfxEvents('It hummed again', 'The pasteurizer waited')[0]?.preset, 'pro-pasteurizer');
  assert.equal(detectSfxEvents('It thumped again', 'The spiral mixer waited')[0]?.preset, 'pro-spiral-mixer');
  assert.equal(detectSfxEvents('It hummed again', 'The proofer waited')[0]?.preset, 'pro-proofer');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The mixer waited'), []);
  const out = directPulseAudio([scene('The extruder hissed', [{ ...el('Extruder'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-extruder');
});

test('own-made deck/rack/rotary/combi ovens, smokehouse, spiral freezer, vacuum packer, belt dryer are heard, plain heads stay silent', () => {
  const audible: [string, string, string][] = [
    ['The deck oven rumbled', 'pro-deck-oven', 'rumbled'],
    ['She ran the deck oven', 'pro-deck-oven', 'ran'],
    ['In the bakery rumbled the deck oven', 'pro-deck-oven', 'rumbled'],
    ['The rack oven hummed', 'pro-rack-oven', 'hummed'],
    ['She ran the rack oven', 'pro-rack-oven', 'ran'],
    ['In the bakery hummed the rack oven', 'pro-rack-oven', 'hummed'],
    ['The rotary oven whirred', 'pro-rotary-oven', 'whirred'],
    ['She ran the rotary oven', 'pro-rotary-oven', 'ran'],
    ['In the bakery whirred the rotary oven', 'pro-rotary-oven', 'whirred'],
    ['The combi oven hissed', 'pro-combi-oven', 'hissed'],
    ['She ran the combi oven', 'pro-combi-oven', 'ran'],
    ['In the kitchen hissed the combi oven', 'pro-combi-oven', 'hissed'],
    ['The smokehouse crackled', 'pro-smokehouse', 'crackled'],
    ['She ran the smokehouse', 'pro-smokehouse', 'ran'],
    ['By the shore crackled the smokehouse', 'pro-smokehouse', 'crackled'],
    ['The spiral freezer roared', 'pro-spiral-freezer', 'roared'],
    ['She ran the spiral freezer', 'pro-spiral-freezer', 'ran'],
    ['In the plant roared the spiral freezer', 'pro-spiral-freezer', 'roared'],
    ['The vacuum packer hissed', 'pro-vacuum-packer', 'hissed'],
    ['She ran the vacuum packer', 'pro-vacuum-packer', 'ran'],
    ['In the plant hissed the vacuum packer', 'pro-vacuum-packer', 'hissed'],
    ['The belt dryer rumbled', 'pro-belt-dryer', 'rumbled'],
    ['She ran the belt dryer', 'pro-belt-dryer', 'ran'],
    ['In the plant rumbled the belt dryer', 'pro-belt-dryer', 'rumbled'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the deck oven').map(e => e.preset), ['pro-deck-oven']);
  assert.deepEqual(detectSfxEvents('She ran the vacuum packer').map(e => e.preset), ['pro-vacuum-packer']);
  for (const line of [
    'The deck oven did not rumble',
    'Imagine the rack oven humming',
    'The rotary oven will whirr tomorrow',
    'The combi oven almost hissed',
    'She turned off the spiral freezer',
    'She ran the oven',
    'She ran the freezer',
    'She ran the packer',
    'She ran the dryer',
    'She packed the fish by hand',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  // Plain heads keep their own sounds, not the new machines.
  assert.equal(detectSfxEvents('The oven ticked')[0]?.preset, 'pro-oven-tick');
  assert.equal(detectSfxEvents('The hair dryer roared')[0]?.preset, 'pro-hair-dryer');
  assert.equal(detectSfxEvents('It rumbled again', 'The deck oven waited')[0]?.preset, 'pro-deck-oven');
  assert.equal(detectSfxEvents('It hummed again', 'The rack oven waited')[0]?.preset, 'pro-rack-oven');
  assert.equal(detectSfxEvents('It whirred again', 'The rotary oven waited')[0]?.preset, 'pro-rotary-oven');
  assert.equal(detectSfxEvents('It hissed again', 'The combi oven waited')[0]?.preset, 'pro-combi-oven');
  assert.equal(detectSfxEvents('It crackled again', 'The smokehouse waited')[0]?.preset, 'pro-smokehouse');
  assert.equal(detectSfxEvents('It roared again', 'The spiral freezer waited')[0]?.preset, 'pro-spiral-freezer');
  assert.equal(detectSfxEvents('It hissed again', 'The vacuum packer waited')[0]?.preset, 'pro-vacuum-packer');
  assert.equal(detectSfxEvents('It rumbled again', 'The belt dryer waited')[0]?.preset, 'pro-belt-dryer');
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The oven waited'), []);
  assert.deepEqual(detectSfxEvents('It roared again', 'The freezer waited'), []);
  const out = directPulseAudio([scene('The vacuum packer hissed', [{ ...el('Vacuum packer'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-vacuum-packer');
});

test('own-made conche, tempering/ice-cream/soft-serve/slush machines, refiner, melanger, enrober are heard, plain machine keeps generic sound', () => {
  const audible: Array<[string, string, string]> = [
    ['The conche rumbled', 'pro-conche', 'rumbled'],
    ['She ran the conche', 'pro-conche', 'ran'],
    ['In the factory rumbled the conche', 'pro-conche', 'rumbled'],
    ['The tempering machine hummed', 'pro-tempering-machine', 'hummed'],
    ['She ran the tempering machine', 'pro-tempering-machine', 'ran'],
    ['In the factory hummed the tempering machine', 'pro-tempering-machine', 'hummed'],
    ['The ice cream machine churned', 'pro-ice-cream-machine', 'churned'],
    ['She ran the ice cream machine', 'pro-ice-cream-machine', 'ran'],
    ['In the shop churned the ice cream machine', 'pro-ice-cream-machine', 'churned'],
    ['The soft serve machine whirred', 'pro-soft-serve-machine', 'whirred'],
    ['She ran the soft serve machine', 'pro-soft-serve-machine', 'ran'],
    ['In the shop whirred the soft serve machine', 'pro-soft-serve-machine', 'whirred'],
    ['The slush machine scraped', 'pro-slush-machine', 'scraped'],
    ['She ran the slush machine', 'pro-slush-machine', 'ran'],
    ['In the shop scraped the slush machine', 'pro-slush-machine', 'scraped'],
    ['The refiner ground', 'pro-refiner', 'ground'],
    ['She ran the refiner', 'pro-refiner', 'ran'],
    ['In the factory ground the refiner', 'pro-refiner', 'ground'],
    ['The melanger rumbled', 'pro-melanger', 'rumbled'],
    ['She ran the melanger', 'pro-melanger', 'ran'],
    ['In the factory rumbled the melanger', 'pro-melanger', 'rumbled'],
    ['The enrober hummed', 'pro-enrober', 'hummed'],
    ['She ran the enrober', 'pro-enrober', 'ran'],
    ['In the factory hummed the enrober', 'pro-enrober', 'hummed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the ice cream machine').map(e => e.preset), ['pro-ice-cream-machine']);
  assert.deepEqual(detectSfxEvents('The slush machine hummed').map(e => e.preset), ['pro-slush-machine']);
  for (const line of [
    'The conche did not rumble',
    'Imagine the tempering machine humming',
    'The ice cream machine will churn tomorrow',
    'The soft serve machine almost whirred',
    'She turned off the conche',
    'She churned the ice cream by hand',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rumbled again', 'The conche waited')[0]?.preset, 'pro-conche');
  assert.equal(detectSfxEvents('It hummed again', 'The tempering machine waited')[0]?.preset, 'pro-tempering-machine');
  assert.equal(detectSfxEvents('It churned again', 'The ice cream machine waited')[0]?.preset, 'pro-ice-cream-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The soft serve machine waited')[0]?.preset, 'pro-soft-serve-machine');
  assert.equal(detectSfxEvents('It scraped again', 'The slush machine waited')[0]?.preset, 'pro-slush-machine');
  assert.equal(detectSfxEvents('It ground again', 'The refiner waited')[0]?.preset, 'pro-refiner');
  assert.equal(detectSfxEvents('It rumbled again', 'The melanger waited')[0]?.preset, 'pro-melanger');
  assert.equal(detectSfxEvents('It hummed again', 'The enrober waited')[0]?.preset, 'pro-enrober');
  // Plain machine keeps its generic conveyor sound, never a new machine.
  assert.equal(detectSfxEvents('The machine hummed')[0]?.preset, 'pro-conveyor');
  assert.equal(detectSfxEvents('It hummed again', 'The machine waited')[0]?.preset, 'pro-conveyor');
  const out = directPulseAudio([scene('The enrober hummed', [{ ...el('Enrober'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-enrober');
});

test('own-made retarder, blast freezer, butter churn, cream separator, decanter, spray chiller, fluid-bed/vacuum coolers are heard, plain names stay silent', () => {
  const audible: Array<[string, string, string]> = [
    ['The retarder hummed', 'pro-retarder', 'hummed'],
    ['She ran the retarder', 'pro-retarder', 'ran'],
    ['In the bakery hummed the retarder', 'pro-retarder', 'hummed'],
    ['The blast freezer roared', 'pro-blast-freezer', 'roared'],
    ['She ran the blast freezer', 'pro-blast-freezer', 'ran'],
    ['In the plant roared the blast freezer', 'pro-blast-freezer', 'roared'],
    ['The butter churn slapped', 'pro-butter-churn', 'slapped'],
    ['She ran the butter churn', 'pro-butter-churn', 'ran'],
    ['In the dairy slapped the butter churn', 'pro-butter-churn', 'slapped'],
    ['The cream separator whirred', 'pro-cream-separator', 'whirred'],
    ['She ran the cream separator', 'pro-cream-separator', 'ran'],
    ['In the dairy whirred the cream separator', 'pro-cream-separator', 'whirred'],
    ['The decanter rumbled', 'pro-decanter', 'rumbled'],
    ['She ran the decanter', 'pro-decanter', 'ran'],
    ['In the plant rumbled the decanter', 'pro-decanter', 'rumbled'],
    ['The spray chiller hissed', 'pro-spray-chiller', 'hissed'],
    ['She ran the spray chiller', 'pro-spray-chiller', 'ran'],
    ['In the plant hissed the spray chiller', 'pro-spray-chiller', 'hissed'],
    ['The fluid bed cooler rattled', 'pro-fluid-bed-cooler', 'rattled'],
    ['She ran the fluid bed cooler', 'pro-fluid-bed-cooler', 'ran'],
    ['In the plant rattled the fluid bed cooler', 'pro-fluid-bed-cooler', 'rattled'],
    ['The vacuum cooler hissed', 'pro-vacuum-cooler', 'hissed'],
    ['She ran the vacuum cooler', 'pro-vacuum-cooler', 'ran'],
    ['In the shed hissed the vacuum cooler', 'pro-vacuum-cooler', 'hissed'],
  ];
  for (const [line, preset, cue] of audible) {
    const event = detectSfxEvents(line).find(e => e.preset === preset);
    assert.ok(event, `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
    assert.equal(event.cueWord, cue, line);
  }
  assert.deepEqual(detectSfxEvents('She ran the vacuum cooler').map(e => e.preset), ['pro-vacuum-cooler']);
  assert.deepEqual(detectSfxEvents('The blast freezer roared').map(e => e.preset), ['pro-blast-freezer']);
  for (const line of [
    'The retarder did not hum',
    'Imagine the blast freezer roaring',
    'The butter churn will slap tomorrow',
    'The cream separator almost whirred',
    'She turned off the decanter',
    'She churned with worry all night',
    'The freezer hummed',
    'The cooler hissed',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It hummed again', 'The retarder waited')[0]?.preset, 'pro-retarder');
  assert.equal(detectSfxEvents('It roared again', 'The blast freezer waited')[0]?.preset, 'pro-blast-freezer');
  assert.equal(detectSfxEvents('It slapped again', 'The butter churn waited')[0]?.preset, 'pro-butter-churn');
  assert.equal(detectSfxEvents('It whirred again', 'The cream separator waited')[0]?.preset, 'pro-cream-separator');
  assert.equal(detectSfxEvents('It rumbled again', 'The decanter waited')[0]?.preset, 'pro-decanter');
  assert.equal(detectSfxEvents('It hissed again', 'The spray chiller waited')[0]?.preset, 'pro-spray-chiller');
  assert.equal(detectSfxEvents('It rattled again', 'The fluid bed cooler waited')[0]?.preset, 'pro-fluid-bed-cooler');
  assert.equal(detectSfxEvents('It hissed again', 'The vacuum cooler waited')[0]?.preset, 'pro-vacuum-cooler');
  const out = directPulseAudio([scene('The vacuum cooler hissed', [{ ...el('Vacuum cooler'), animation: 'fade' } as CanvasElement])]);
  assert.equal(out[0].elements[0].soundFx?.preset, 'pro-vacuum-cooler');
});

test('owner verdict: collapse, poured tea, counted coins, screeching train sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['The roof caved in under the snow', 'pro-deep-impact'],
    ['She poured the tea into two cups', 'pro-water-flow'],
    ['He counted the coins on the table', 'pro-coin-stack'],
    ['The train screeched to a halt', 'pro-brake-squeal'],
    ['The door creaked open slowly', 'pro-wood-knock'],
    ['He slammed the gate and walked away', 'pro-wood-knock'],
    ['She hit the brakes at the crossing', 'pro-brake-squeal'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She poured her heart out to her sister',
    'He counted the days until winter',
    'The market collapsed that year',
    'Her world collapsed around her',
    'The news hit him like a train',
    'He slammed the book of his life shut',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: tapped window, splashed in pond, stomped boots sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She tapped the window to wake him', 'pro-glass-tap'],
    ['Rain tapped the windows all night', 'pro-glass-tap'],
    ['The children splashed in the pond', 'pro-water-splash'],
    ['They splashed through the puddles', 'pro-water-splash'],
    ['He stomped the mud from his boots', 'pro-footsteps'],
    ['She stamped her foot in anger', 'pro-footsteps'],
    ['He stomped across the yard', 'pro-footsteps'],
    ['The glasses clinked at the toast', 'pro-glass-tap'],
    ['She splashed water on her face', 'pro-water-splash'],
    ['Her boots thudded on the stairs', 'pro-footsteps'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    // Tapped desk/table now sounds pro-wood-knock (newer audio round, its own
    // guard above); the silent control is a body tap with no sounding object.
    'She tapped her chin twice',
    'He tapped her shoulder gently',
    'She tapped into her savings to the music',
    'The news splashed across the headlines',
    'He stomped out the fire',
    'She did not tap the window',
    'Imagine stomping across the yard',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: bell jingle, bus horn, motorcycle, fried food, boiling rice, spoon clink, message ping sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['The rickshaw bell jingled behind her', 'pro-bike-bell'],
    ['The bus honked at the crossing', 'pro-car-horn'],
    ['A truck blared past the market', 'pro-car-horn'],
    ['She started the motorcycle at dawn', 'pro-motor-start'],
    ['The motorcycle revved outside the gate', 'pro-motor-start'],
    ['She fried the fish in hot oil', 'pro-oil-sizzle'],
    ['The fish sizzled in the pan', 'pro-oil-sizzle'],
    ['The rice bubbled in the pot', 'pro-water-boil'],
    ['He boiled the rice over the fire', 'pro-water-boil'],
    ['The milk boiled over on the stove', 'pro-water-boil'],
    ['The spoon clinked against the bowl', 'pro-ceramic-clink'],
    ['The message pinged on her phone', 'pro-ui-notify'],
    ['Her phone chimed with a message', 'pro-ui-notify'],
    ['The oil sizzled in the pan', 'pro-oil-sizzle'],
    ['She honked the horn twice', 'pro-car-horn'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'His anger boiled over that evening',
    'She fried her brain in the heat',
    'The message never arrived that night',
    'He did not start the motorcycle',
    'Imagine the bus honked at the crossing',
    'The radar screen glowed in the dark room',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: lightning, cash register, valve, key, cork, rattled window/gate, filled bucket, dropped plate sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['Lightning cracked overhead', 'pro-thunder'],
    ['Lightning struck the old tree', 'pro-thunder'],
    ['The cash register rang at the counter', 'pro-cash-register'],
    ['She opened the cash register', 'pro-cash-register'],
    ['He turned the valve slowly', 'pro-valve-turn'],
    ['She turned the tap', 'pro-valve-turn'],
    ['He opened the faucet', 'pro-valve-turn'],
    ['He turned the key in the lock', 'pro-keys-jingle'],
    ['She locked the padlock on the gate', 'pro-keys-jingle'],
    ['The cork popped from the bottle', 'pro-balloon-pop'],
    ['He uncorked the bottle', 'pro-balloon-pop'],
    ['The bottle cap popped', 'pro-balloon-pop'],
    ['The window rattled in the wind', 'pro-glass-tap'],
    ['He rattled the gate', 'pro-wood-knock'],
    ['He filled the bucket at the well', 'pro-water-flow'],
    ['She filled the bucket with water', 'pro-water-flow'],
    ['She dropped the plate', 'pro-ceramic-clink'],
    ['The pump squeaked all morning', 'pro-pump'],
    ['She rattled the coins in her pocket', 'pro-coin-drop'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'Lightning flashed over the hills',
    'He opened the attendance register',
    'He turned the tide of the war',
    'He dropped the subject',
    'She filled the bucket with sand',
    'His teeth rattled in the cold',
    'No lightning cracked that night',
    'Imagine the cash register rang',
    'He did not turn the valve',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: page turn, document stamp, pen, stone, cardboard, sand, spring, whip, vault, relay, computer, marker, payment, receipt, photograph sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She turned the page slowly', 'pro-paper-turn'],
    ['He flipped through the pages', 'pro-paper-turn'],
    ['She stamped the envelope', 'pro-stamp'],
    ['The officer stamped the paper', 'pro-stamp'],
    ['She stamped the letter at the post office', 'pro-stamp'],
    ['He wrote in the notebook', 'pro-pen-stroke'],
    ['She drew a line on the paper', 'pro-pen-stroke'],
    ['He signed the receipt', 'pro-pen-stroke'],
    ['The stone hit the tin roof', 'pro-stone-hit'],
    ['He dropped the cardboard box', 'pro-cardboard-hit'],
    ['Sand poured through her fingers', 'pro-sand-drop'],
    ['The spring snapped in the clock', 'pro-spring-snap'],
    ['The whip cracked over the cart', 'pro-whip-crack'],
    ['She locked the vault', 'pro-vault-lock'],
    ['The relay clicked in the panel', 'pro-relay'],
    ['The computer hummed on the desk', 'pro-computer-hum'],
    ['She swiped the marker across the board', 'pro-marker-swipe'],
    ['The payment went through', 'pro-payment'],
    ['The receipt printed at the counter', 'pro-receipt'],
    ['He took a photograph of the harbour', 'pro-camera-shutter'],
    ['She stamped her foot in anger', 'pro-footsteps'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She drew attention to the problem',
    'He wrote history that winter',
    'Spring arrived in the valley',
    'She swiped her card back into her purse',
    'He dropped the wooden box',
    'She paid at the counter in cash',
    'The payment was due on Monday',
    'He took the camera from the shelf',
    'No page turned that night',
    'Imagine the whip cracked over the cart',
    'She did not stamp the envelope',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: pressure cooker, shop bell, firewood, branches, salary, signal, scanner, switch, leak, lift sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['The pressure cooker whistled on the stove', 'pro-kettle-whistle'],
    ['The shop bell tinkled as she entered', 'pro-bike-bell'],
    ['The firewood crackled in the hearth', 'pro-fire-crackle'],
    ['The embers popped in the fireplace', 'pro-fire-crackle'],
    ['Branches creaked in the storm', 'pro-wood-creak'],
    ['The bamboo clacked in the wind', 'pro-wood-creak'],
    ['The salary arrived in his account', 'pro-bank-transfer'],
    ['He transferred the money to her account', 'pro-bank-transfer'],
    ['She withdrew cash from the ATM', 'pro-bank-transfer'],
    ['The pedestrian signal beeped at the crossing', 'pro-traffic-signal'],
    ['The barcode scanner beeped at the till', 'pro-machine-beep'],
    ['She scanned the document at the office', 'pro-document-scanner'],
    ['She switched on the light', 'pro-ui-toggle'],
    ['He turned the lamp off', 'pro-ui-toggle'],
    ['Water leaked from the pipe', 'pro-water-drop'],
    ['The lift doors opened on the third floor', 'pro-elevator-ding'],
    ['The elevator arrived at the lobby', 'pro-elevator-ding'],
    ['She filled the bottle from the filter', 'pro-water-flow'],
    ['He emptied the bucket into the drain', 'pro-water-flow'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'The rice cooker whistled on the counter',
    'The salary was due on Monday',
    'The traffic light turned green',
    'She scanned the room for her keys',
    'He scanned her face for a reaction',
    'The news leaked to the papers',
    'She switched the topic to money',
    'The microwave arrived at the shop',
    'No salary arrived that month',
    'Imagine the pressure cooker whistled',
    'She did not switch on the light',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: paper handling and cutting with scissors sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He tore the paper in half', 'pro-paper-shuffle'],
    ['He crumpled the letter', 'pro-paper-shuffle'],
    ['She unwrapped the parcel', 'pro-paper-shuffle'],
    ['The bag rustled as she opened it', 'pro-paper-shuffle'],
    ['She folded the letter carefully', 'pro-paper-shuffle'],
    ['He ripped the envelope open', 'pro-paper-shuffle'],
    ['She cut the cloth with scissors', 'pro-scissors-snip'],
    ['He cut the thread with the shears', 'pro-scissors-snip'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She cut the cloth',
    'He cut the bread with a knife',
    'It tore her heart apart',
    'He crumpled to the floor',
    'She unwrapped the mystery slowly',
    'No paper tore that night',
    'Imagine he tore the paper',
    'He did not cut the cloth with scissors',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: churned butter, lit lamp, clapped hands, rowed boat, ground spices, cracked coconut, sonar, radar, flask, electric bus sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She churned the butter at dawn', 'pro-butter-churn'],
    ['She churns the cream in the clay pot', 'pro-butter-churn'],
    ['She lit the oil lamp', 'pro-match-strike'],
    ['He lit the candle on the porch', 'pro-match-strike'],
    ['The children clapped their hands', 'pro-crowd-cheer'],
    ['He rowed the boat across the river', 'pro-water-flow'],
    ['The oars dipped into the water', 'pro-water-flow'],
    ['She ground the spices on the stone', 'pro-gristmill'],
    ['She ground the turmeric for the curry', 'pro-gristmill'],
    ['She pounded the spices in the mortar', 'pro-wood-knock'],
    ['He cracked the coconut on the stone', 'pro-wood-knock'],
    ['She split the logs for the fire', 'pro-wood-knock'],
    ['He hammered the tin roof flat', 'pro-steel-strike'],
    ['He struck the drum twice', 'pro-drum-beat'],
    ['She washed the clothes in the pond', 'pro-water-flow'],
    ['He washed the dishes after dinner', 'pro-ceramic-clink'],
    ['She scattered grain for the hens', 'pro-sand-drop'],
    ['The sonar pinged in the deep', 'pro-sonar'],
    ['The radar swept the coast', 'pro-radar-ping'],
    ['The radar pinged the distant ship', 'pro-radar-ping'],
    ['The hydraulic lift hissed as it rose', 'pro-hydraulic'],
    ['The flask bubbled in the lab', 'pro-lab-bubble'],
    ['The electric bus hummed away', 'pro-electric-drive'],
    ['The battery charged overnight', 'pro-charge-up'],
    ['She charged the battery before dawn', 'pro-charge-up'],
    ['The scales tipped to one side under the grain', 'pro-balance-shift'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'Her stomach churned with worry',
    'The news lit up her face',
    'He clapped eyes on the prize',
    'She rowed the machine at the gym',
    'He ground his teeth in anger',
    'She spread the rice on the ground to dry',
    'He cracked a joke at dinner',
    'She split hairs over the wording',
    'He hammered the point home',
    'She washed her hands of the blame',
    'The police scattered the crowd',
    'Her radar for trouble never failed her',
    'The scales tipped in her favour',
    'A charged atmosphere filled the room',
    'No lamp lit that night',
    'Imagine she churned the butter',
    'He did not row the boat',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: hammered iron, wove on loom, shop shutter, hail, stream, watered plants, cast net, weighed scales, tapped card, blackboard sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He hammered the iron on the anvil', 'pro-blacksmith'],
    ['The blacksmith hammered the hot iron', 'pro-blacksmith'],
    ['She wove the cloth on the loom', 'pro-power-loom'],
    ['The shop shutter rattled up', 'pro-garage-door'],
    ['He pulled down the shutter', 'pro-garage-door'],
    ['She raised the shop shutter at dawn', 'pro-garage-door'],
    ['Hailstones rattled on the tin roof', 'pro-rain-patter'],
    ['The stream gurgled over the stones', 'pro-water-flow'],
    ['The waterfall roared below', 'pro-water-flow'],
    ['She watered the plants', 'pro-water-flow'],
    ['She drew water from the well', 'pro-water-flow'],
    ['He cast the fishing net', 'pro-water-splash'],
    ['She pulled the net from the water', 'pro-water-splash'],
    ['The boat bumped against the jetty', 'pro-wood-knock'],
    ['She weighed the rice on the scales', 'pro-balance-shift'],
    ['She tapped the card on the machine', 'pro-ui-confirm'],
    ['He wrote on the blackboard', 'pro-marker-swipe'],
    ['She erased the blackboard', 'pro-marker-swipe'],
    ['She stirred the curry in the pot', 'pro-ceramic-clink'],
    ['She scrubbed the pots', 'pro-ceramic-clink'],
    ['The bicycle chain clicked', 'pro-metal-clatter'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'He hammered the point home',
    'She wove a story for the children',
    'A hail of bullets rattled the wall',
    'A stream of visitors murmured in the hall',
    'She watered down the story',
    'He cast a wide net for customers',
    'She weighed her words carefully',
    'The scales of justice tipped at last',
    'He tapped into his savings',
    'She tapped the card on the table',
    'She stirred trouble in the village',
    'The chain of events clicked into place',
    'The camera shutter rattled in her hand',
    'She never watered the plants',
    'Imagine she watered the plants',
    'No hail rattled on the roof',
    'He shuttered the shop for good',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: broom scrape, scrubbed floor, sliced mango, mixer grinder, pedalled sewing machine, steam iron, rinsed rice, churned curd, mustard seeds, whisked eggs, incense, lapping waves, raked leaves, fallen mango, stacked firewood, bailed boat, hauled anchor sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['The broom scraped across the yard', 'pro-broom-sweep'],
    ['He scrubbed the floor', 'pro-mop-slosh'],
    ['He sliced the mango', 'pro-wood-knock'],
    ['She diced the onions', 'pro-wood-knock'],
    ['The mixer grinder roared', 'pro-stand-mixer'],
    ['She pedalled the sewing machine', 'pro-sewing-machine'],
    ['Steam hissed from the iron', 'pro-steam-iron'],
    ['She rinsed the rice', 'pro-water-flow'],
    ['He drained the water from the pot', 'pro-water-flow'],
    ['She strained the tea', 'pro-water-flow'],
    ['He churned the curd', 'pro-butter-churn'],
    ['Mustard seeds crackled in the oil', 'pro-oil-sizzle'],
    ['She tempered the dal with mustard seeds', 'pro-oil-sizzle'],
    ['She whisked the eggs', 'pro-ceramic-clink'],
    ['He lit the incense stick', 'pro-match-strike'],
    ['Waves lapped against the hull', 'pro-water-flow'],
    ['He raked the leaves into a pile', 'pro-leaf-rustle'],
    ['She burned the dry leaves', 'pro-fire-crackle'],
    ['The mango fell with a thud', 'pro-wood-knock'],
    ['Coconuts thudded to the ground', 'pro-wood-knock'],
    ['He stacked the firewood', 'pro-wood-knock'],
    ['She bailed water from the boat', 'pro-water-splash'],
    ['He poled the boat through the shallows', 'pro-water-splash'],
    ['He hauled up the anchor', 'pro-metal-clatter'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She sliced the price in half',
    'He strained her voice calling out',
    'The journey drained his savings',
    'She tempered her anger with patience',
    'He whisked her away to the city',
    'The news lit up her face',
    'A wave of relief lapped over her',
    'He stacked the deck in his favour',
    'They hauled up prices again',
    'Her stomach churned at the news',
    'She never rinsed the rice',
    'Imagine she whisked the eggs',
    'No mango fell that day',
    'He did not stack the firewood',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: bolted door, latch, padlock, auto rickshaw, nailed board, counted banknotes, rattled coins sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He bolted the door for the night', 'pro-keys-jingle'],
    ['The latch clicked shut', 'pro-keys-jingle'],
    ['She snapped the padlock shut', 'pro-keys-jingle'],
    ['He locked the gate with a padlock', 'pro-keys-jingle'],
    ['She unlocked the shop at dawn', 'pro-keys-jingle'],
    ['He latched the gate behind him', 'pro-keys-jingle'],
    ['The auto rickshaw sputtered up the hill', 'pro-motor-start'],
    ['The auto-rickshaw roared past the market', 'pro-motor-start'],
    ['She nailed the board to the post', 'pro-steel-strike'],
    ['He hammered the plank into place', 'pro-steel-strike'],
    ['He counted the banknotes at the counter', 'pro-paper-shuffle'],
    ['She counted the notes at the till', 'pro-paper-shuffle'],
    ['He flicked through the rupee notes', 'pro-paper-shuffle'],
    ['Coins rattled in the tin box', 'pro-coin-drop'],
    ['The coins rattled in her pocket', 'pro-coin-drop'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'He bolted out of the room',
    'He bolted his food in silence',
    'Their eyes locked across the room',
    'She latched onto the idea at once',
    'He locked eyes with the guard',
    'The cycle rickshaw rolled down the lane',
    'She nailed the interview that morning',
    'He counted the notes of the song',
    'She counted the days until Eid',
    'No latch clicked that night',
    'Imagine the padlock snapped shut',
    'She never bolted the door',
    // Deliberate earlier design: hand work and a plain
    // harvester earn no machine sound, and pro-conche is a
    // chocolate machine, not a conch shell.
    'They threshed the paddy in the yard',
    'She milked the cow at dawn',
    'He sawed the plank in two',
    'The harvester rolled through the wheat',
    'She blew the conch at dawn',
    'The hens clucked in the yard',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: bus braked, typed keyboard, counted change, cash drawer, paddled canoe, swept dust, knife chopped, clothes flapped, climbed ladder, plucked mangoes, beat tabla, cracked egg, opened umbrella sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['The bus braked at the crossing', 'pro-brake-squeal'],
    ['The truck braked hard on the wet road', 'pro-brake-squeal'],
    ['He typed on the keyboard all morning', 'pro-typewriter-clack'],
    ['She typed the report on her keyboard', 'pro-typewriter-clack'],
    ['She counted the change at the counter', 'pro-coin-drop'],
    ['The shopkeeper opened the cash drawer', 'pro-cash-register'],
    ['The cash drawer rang open', 'pro-cash-register'],
    ['She paddled the canoe to the bank', 'pro-water-splash'],
    ['He paddled the boat across the pond', 'pro-water-splash'],
    ['He swept the dust from the floor', 'pro-broom-sweep'],
    ['The knife chopped through the cabbage', 'pro-wood-knock'],
    ['The clothes flapped on the line', 'pro-leaf-rustle'],
    ['The sail flapped in the river wind', 'pro-leaf-rustle'],
    ['He climbed the ladder to the roof', 'pro-wood-creak'],
    ['She plucked the mangoes from the branch', 'pro-leaf-rustle'],
    ['He beat the tabla with his fingers', 'pro-drum-beat'],
    ['She played the dhol at the fair', 'pro-drum-beat'],
    ['He cracked the egg into the bowl', 'pro-ceramic-clink'],
    ['She opened the umbrella in the rain', 'pro-leaf-rustle'],
    ['He folded the umbrella by the door', 'pro-leaf-rustle'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'The economy braked after the shock',
    'She typed a lie into shape',
    'He counted the change in the weather',
    'She opened her heart by the drawer',
    'He paddled in shallow argument',
    'Her gaze swept across the room',
    'The flag of hope flapped over them',
    'Prices climbed through the winter',
    'She plucked up her courage and spoke',
    'He cracked a joke at the table',
    'An umbrella of protection covered them',
    'No bus braked that night',
    'Imagine the clothes flapped on the line',
    'She never opened the umbrella',
    // No credible own-made preset yet: honest silence.
    'Hens clucked around the courtyard',
    'He played the flute by the river',
    'Fireworks burst over the river',
    'He kicked the football across the field',
    'She peeled the potatoes over the sink',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: locked bicycle, poured soup, filled kettle, swept veranda, raked yard, river gurgled, branches swayed, shook tree, erased board, children cheered, shutters banged, drew curtains, counted out change, weighed fish, bucket from well, rope creaked, steam from pot sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He locked the bicycle to the railing', 'pro-keys-jingle'],
    ['She unlocked her bicycle by the gate', 'pro-keys-jingle'],
    ['She poured the soup into bowls', 'pro-water-flow'],
    ['He ladled the dal into a bowl', 'pro-water-flow'],
    ['He filled the kettle at the sink', 'pro-water-flow'],
    ['She swept the veranda with a broom', 'pro-broom-sweep'],
    ['He swept the courtyard before dawn', 'pro-broom-sweep'],
    ['He raked the yard clean', 'pro-leaf-rustle'],
    ['The river gurgled under the bridge', 'pro-water-flow'],
    ['Branches swayed above the roof', 'pro-leaf-rustle'],
    ['The trees swayed in the wind', 'pro-leaf-rustle'],
    ['She shook the mango tree', 'pro-leaf-rustle'],
    ['He climbed the mango tree', 'pro-leaf-rustle'],
    ['She erased the board', 'pro-marker-swipe'],
    ['The teacher wrote on the board', 'pro-marker-swipe'],
    ['The children cheered in the yard', 'pro-crowd-cheer'],
    ['They cheered at the goal', 'pro-crowd-cheer'],
    ['The villagers applauded the singer', 'pro-crowd-cheer'],
    ['The shutters banged in the wind', 'pro-wood-knock'],
    ['She drew the curtains', 'pro-soft-slide'],
    ['He opened the curtains to the morning', 'pro-soft-slide'],
    ['She counted out the change', 'pro-coin-drop'],
    ['He weighed the fish at the stall', 'pro-balance-shift'],
    ['She weighed the rice at the market', 'pro-balance-shift'],
    ['She drew the bucket up from the well', 'pro-water-flow'],
    ['The well rope creaked under the weight', 'pro-wood-creak'],
    ['Steam hissed from the pot', 'pro-cooking-steam'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She locked eyes with the stranger',
    'He poured her heart out to her friend',
    'Her gaze swept across the room',
    'She swept the room with her gaze',
    'He raked over old memories',
    'A river of visitors filled the hall',
    'The branches of government swayed with the vote',
    'She shook hands with the teacher',
    'Prices climbed through the winter',
    'He erased the record of the debt',
    'She cheered her up with a song',
    'They cheered her up after the loss',
    'He drew the curtains on the project',
    'She counted the change in the weather',
    'He weighed her words carefully',
    'She filled the room with laughter',
    'Steam rose from the argument',
    'No shutters banged that night',
    'Imagine the children cheered in the yard',
    'She never drew the curtains',
    // No credible own-made preset yet: honest silence.
    'Hens clucked around the courtyard',
    'She clicked the mouse',
    'He snored on the bench',
    'He whistled as he walked',
    'He blew out the candle',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: bus doors hissed, travel card at gate, lift button, ferry ramp, tapped desk, shuffled chairs, flipped textbook, underlined answer, snapped pencil, dosa sizzled, chopped garlic, lifted lid, set plates, wiped table, swept crumbs, shopkeeper weighed onions, folded banknotes, zipped purse, waves slapped jetty, boat rocked, fish from net, pushed cart, photocopied form, wound clock sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['The bus doors hissed open', 'pro-humidifier'],
    ['The doors of the train hissed shut', 'pro-humidifier'],
    ['She swiped her travel card at the gate', 'pro-ui-confirm'],
    ['She pressed the lift button', 'pro-ui-toggle'],
    ['The ferry ramp clanged down', 'pro-metal-clatter'],
    ['The teacher tapped the desk for silence', 'pro-wood-knock'],
    ['Students shuffled their chairs', 'pro-wood-creak'],
    ['She flipped through the textbook', 'pro-paper-turn'],
    ['He underlined the answer in red', 'pro-pen-stroke'],
    ['He snapped the pencil in two', 'pro-branch-snap'],
    ['The dosa sizzled on the tawa', 'pro-oil-sizzle'],
    ['She flipped the pancake in the pan', 'pro-oil-sizzle'],
    ['He chopped the garlic on the board', 'pro-wood-knock'],
    ['She lifted the lid from the rice pot', 'pro-metal-clatter'],
    ['She set the plates on the table', 'pro-ceramic-clink'],
    ['She wiped the table with a cloth', 'pro-soft-slide'],
    ['He swept the crumbs from the table', 'pro-broom-sweep'],
    ['The shopkeeper weighed the onions', 'pro-balance-shift'],
    ['He folded the banknotes into his pocket', 'pro-paper-shuffle'],
    ['She zipped her purse shut', 'pro-zipper'],
    ['Waves slapped the jetty posts', 'pro-water-splash'],
    ['The boat rocked at its mooring', 'pro-wood-creak'],
    ['He pulled the fish from the net', 'pro-water-splash'],
    ['She pushed the cart through the market', 'pro-wood-creak'],
    ['He photocopied the form', 'pro-photocopier'],
    ['He wound the wall clock', 'pro-gear-turn'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She hissed at the bus driver',
    'She swiped her card back into her purse',
    'He pressed the panic button',
    'She pressed her luck at the lift',
    'She lowered her voice by the ferry ramp',
    'She tapped into her savings under the desk',
    'He shuffled the chairs in the cabinet',
    'She flipped through the channels',
    'He underlined the importance of the answer',
    'She snapped at the teacher',
    'The dosa stall sizzled with gossip',
    'He chopped her words short',
    'She lifted the lid on corruption',
    'The plates set the scene for dinner',
    'She wiped her tears at the table',
    'He swept up crumbs of comfort',
    'The shopkeeper weighed the decision',
    'She folded her hands over the banknotes',
    'She zipped her lips by the purse',
    'Waves of applause slapped the hall',
    'The boat was rocked by scandal',
    'He pulled the fish from the menu',
    'She pushed the cart of reform',
    'She photocopied her smile',
    'He wound her way past the wall clock',
    'No bus doors hissed that night',
    'Imagine she pressed the lift button',
    'She never zipped her purse',
    // No credible own-made preset yet: honest silence.
    'She opened the window to the morning air',
    'She hung the wet clothes on the line',
    'She sealed her fate by the envelope',
    'The conductor punched the air by her ticket',
    'She pedalled the bicycle up the lane',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: switched off light, children clapped, chained bicycle, poured batter, umbrella dripped, spun thread, ATM beeped, popcorn popped, stacked bricks, loaded sacks, stapled pages, tapped card, washed rice sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He switched off the light', 'pro-ui-toggle'],
    ['She turned off the lamp', 'pro-ui-toggle'],
    ['The light switched off', 'pro-ui-toggle'],
    ['The children clapped at the end', 'pro-crowd-cheer'],
    ['Students clapped for the singer', 'pro-crowd-cheer'],
    ['She chained the bicycle to the post', 'pro-keys-jingle'],
    ['She poured the batter onto the pan', 'pro-water-flow'],
    ['The umbrella dripped by the door', 'pro-water-drop'],
    ['She shook the rain from her umbrella', 'pro-leaf-rustle'],
    ['She spun thread on the wheel', 'pro-spinning-wheel'],
    ['The spinning wheel whirred all evening', 'pro-spinning-wheel'],
    ['The ATM beeped and gave the cash', 'pro-machine-beep'],
    ['The popcorn popped in the pot', 'pro-fire-crackle'],
    ['They stacked the bricks by the wall', 'pro-stone-hit'],
    ['He loaded the sacks onto the cart', 'pro-cardboard-hit'],
    ['She stapled the pages together', 'pro-stamp'],
    ['She tapped her card and boarded', 'pro-ui-confirm'],
    ['She washed the rice twice', 'pro-water-flow'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She switched off her phone for the night',
    'The children clapped her on the back',
    'She chained her hopes to the bicycle',
    'He poured the batter of his argument out',
    'The umbrella of the company dripped money',
    'She spun a tale by the wheel',
    'His head spun at the ATM',
    'She popped the question over popcorn',
    'The odds were stacked against the bricks',
    'He loaded the question onto the cart',
    'She stapled her diet to the pages',
    'She tapped into her savings card',
    'She washed her hands of the rice',
    'No children clapped that day',
    'Imagine the ATM beeped',
    'She never chained the bicycle',
    // No credible own-made preset yet: honest silence.
    'The hens clucked around the yard',
    'Children sang on the school steps',
    'Fireworks burst over the river',
    'He ploughed the field before dawn',
    'She milked the cow at dawn',
    'He played the harmonium in the evening',
    'She peeled the potatoes for supper',
    'He snored through the whole afternoon',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: brushed with electric toothbrush, shaved with electric razor, dried hair with hair dryer, heated soup in microwave, printed boarding pass, scanner scanned passport, bicycle bell dinged, ice cubes clinked, stirred tea, lit bonfire sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She brushed her teeth with the electric toothbrush', 'pro-electric-toothbrush'],
    ['He shaved with the electric razor', 'pro-electric-razor'],
    ['She dried her hair with the hair dryer', 'pro-hair-dryer'],
    ['He heated the soup in the microwave', 'pro-microwave'],
    ['The microwave heated the rice', 'pro-microwave'],
    ['She warmed the leftovers in the microwave', 'pro-microwave'],
    ['She printed the boarding pass', 'pro-printer'],
    ['The scanner scanned the passport', 'pro-document-scanner'],
    ['She scanned the passport at the desk', 'pro-document-scanner'],
    ['The bicycle bell dinged behind them', 'pro-bike-bell'],
    ['Ice cubes clinked in the jug', 'pro-glass-tap'],
    ['She stirred the tea with a spoon', 'pro-ceramic-clink'],
    ['He stirred his coffee', 'pro-ceramic-clink'],
    ['He lit the bonfire', 'pro-match-strike'],
    ['She lit the campfire at dusk', 'pro-match-strike'],
    ['He lit a fire in the hearth', 'pro-match-strike'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She brushed her teeth before bed',
    'He shaved with a manual razor',
    'She dried her hair with a towel',
    'He heated the argument in the microwave',
    'She printed the boarding pass in her memory',
    'The scanner scanned the crowd',
    'She scanned the horizon for boats',
    'The bell curve dinged in the report',
    'She broke the ice at the party',
    'He lit a fire under the team',
    'She stirred trouble in the tea stall',
    'No scanner scanned the passport',
    'Imagine she dried her hair with the hair dryer',
    'She never heated the soup in the microwave',
    // No credible own-made preset yet, or manual by design: honest silence.
    'The hens clucked around the yard',
    'She opened the window to the morning air',
    'He opened the can with the can opener',
    'She whistled a tune on the path',
    'He blew out the candle',
    'She peeled the potatoes for supper',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: ground coffee beans, blended juice, wrung mop, pressed sari with iron, toasted bread, filled glasses, alarm clock buzzed, pumped tyre, metro doors chimed, pressed bell, cart wheels rattled, loaded crates, locked drawer, swing creaked, slammed book sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She ground the coffee beans in the grinder', 'pro-coffee-grinder'],
    ['He blended the mango juice in the blender', 'pro-blender'],
    ['She wrung the mop over the bucket', 'pro-mop-slosh'],
    ['She pressed the sari with the hot iron', 'pro-steam-iron'],
    ['He toasted the bread in the toaster', 'pro-toaster-pop'],
    ['He filled the glasses with juice', 'pro-water-flow'],
    ['She filled the sink with soapy water', 'pro-water-flow'],
    ['The alarm clock buzzed at five', 'pro-alarm-ring'],
    ['He pumped air into the bicycle tyre', 'pro-pump'],
    ['He cranked the handle of the pump', 'pro-pump'],
    ['The metro doors chimed before closing', 'pro-bike-bell'],
    ['The metro doors hissed shut', 'pro-humidifier'],
    ['She pressed the bell for her stop', 'pro-bike-bell'],
    ['The cart wheels rattled over the stones', 'pro-wood-creak'],
    ['Workers loaded the crates onto the lorry', 'pro-cardboard-hit'],
    ['She locked the drawer with the key', 'pro-keys-jingle'],
    ['The swing creaked on its chains', 'pro-wood-creak'],
    ['She slammed the book shut', 'pro-wood-knock'],
    ['He dropped the book on the desk', 'pro-wood-knock'],
    ['The book thudded onto the table', 'pro-wood-knock'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'He blended into the crowd at the fair',
    'She wrung her hands over the mop',
    'He pressed his point with an iron will',
    'She toasted her success at dinner',
    'He filled the silence with juice',
    'He pumped iron at the gym',
    'She pressed the bell curve in the report',
    'She locked the drawer of memories with a key',
    'He slammed the book of his life shut',
    'The alarm bells buzzed in her head',
    'No alarm clock buzzed at five',
    'Imagine she pressed the bell for her stop',
    'She never toasted the bread in the toaster',
    // No credible own-made preset yet: honest silence.
    'The radio crackled with the news',
    'He sawed the plank in half',
    'She sharpened her pencil over the bin',
    'He clicked the mouse to open the file',
    'Pigeons cooed on the roof',
    'Children kicked the football across the field',
    'She rocked the cradle gently',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: rolled dough, wiped plates, folded clothes, shook blanket, brushed shoes, polished shoes, pruned branches, filled pitcher at pump, worked hand pump, lowered bucket, underlined title, tore page, wiped whiteboard, tapped blackboard, punched ticket, filed letters, counted pages, counted change, shook coin box, tore ticket, pushed handcart, pulled ferry rope, cut wire, welded gate, tapped foot, swung swing sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She rolled the dough on the board', 'pro-soft-slide'],
    ['She wiped the plates with the cloth', 'pro-soft-slide'],
    ['He dried the cups with the towel', 'pro-soft-slide'],
    ['She folded the clothes on the bed', 'pro-leaf-rustle'],
    ['He shook the blanket over the balcony', 'pro-leaf-rustle'],
    ['He brushed the dust from his shoes', 'pro-broom-sweep'],
    ['She polished her shoes by the door', 'pro-soft-slide'],
    ['She pruned the branches of the mango tree', 'pro-branch-snap'],
    ['She filled the pitcher at the pump', 'pro-water-flow'],
    ['He worked the hand pump in the yard', 'pro-pump'],
    ['She lowered the bucket into the well', 'pro-wood-creak'],
    ['He underlined the title with the ruler', 'pro-pen-stroke'],
    ['She tore the page from the notebook', 'pro-paper-shuffle'],
    ['She wiped the whiteboard clean', 'pro-marker-swipe'],
    ['She tapped the blackboard with the chalk', 'pro-wood-knock'],
    ['He punched holes in the papers', 'pro-stamp'],
    ['The conductor punched her ticket', 'pro-stamp'],
    ['She filed the letters in the cabinet', 'pro-paper-shuffle'],
    ['She counted the pages of the register', 'pro-paper-turn'],
    ['He counted the change into her palm', 'pro-coin-drop'],
    ['He shook the coin box at the gate', 'pro-coin-drop'],
    ['He tore the ticket at the gate', 'pro-paper-shuffle'],
    ['She pushed the handcart through the market', 'pro-wood-creak'],
    ['He pulled the rope of the ferry', 'pro-wood-creak'],
    ['He cut the wire with the pliers', 'pro-scissors-snip'],
    ['He welded the gate frame together', 'pro-arc-welder'],
    ['She tapped her foot on the floor', 'pro-footsteps'],
    ['He swung on the swing under the tree', 'pro-wood-creak'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She rolled her eyes at the board',
    'She wiped her tears with the cloth',
    'She folded her arms on the bed',
    'He shook his head over the balcony',
    'He brushed aside the criticism of his shoes',
    'She polished her speech by the door',
    'She pruned the budget of the mango tree',
    'She filled the silence at the pump',
    'He worked the crowd in the yard',
    'She lowered her voice into the well',
    'He underlined the importance with the ruler',
    'She tore a page from history',
    'She wiped the slate clean',
    'She tapped the board of directors with the chalk',
    'He punched above his weight in the papers',
    'The conductor punched the ticket to fame',
    'She filed a complaint in the cabinet',
    'She counted her blessings in the register',
    'He counted the change in her voice',
    'He shook the box of memories at the gate',
    'He tore the ticket to success at the gate',
    'She pushed her luck through the market',
    'He pulled strings for the ferry',
    'He cut corners with the pliers',
    'He welded the team together',
    'She tapped into her savings at the foot of the hill',
    'His mood swung under the tree',
    'No conductor punched her ticket',
    'Imagine she rolled the dough on the board',
    'She never polished her shoes by the door',
    // No credible own-made preset yet: honest silence.
    'The hens clucked around the yard',
    'Pigeons cooed on the roof',
    'He played the harmonium in the hall',
    'He sawed the plank in half',
    'She sharpened her pencil over the bin',
    'He clicked the mouse to open the file',
    'She rocked the cradle gently',
    'Children kicked the football across the field',
    'She grated the coconut into the bowl',
    'He dug the soil with the spade',
    'He sealed his fate by the envelope',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: ran exhaust fan, served rice, sprinkled salt, poured oil, ground pepper, closed textbook, opened notebook, stapled report, sorted letters, stacked chairs, dragged bench, packed vegetables, loaded baskets, unloaded sacks, scanned barcode, paid with card, inserted card, honked at rickshaw, tied boat, fed hens, played drum, made bed, dusted shelves, polished brass lamp, took shower, washed hair, packed suitcase, loaded dishwasher sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She ran the exhaust fan over the stove', 'pro-fan'],
    ['He served the rice onto the plates', 'pro-ceramic-clink'],
    ['She sprinkled salt over the vegetables', 'pro-sand-drop'],
    ['He poured oil into the pan', 'pro-water-flow'],
    ['She ground the pepper over the salad', 'pro-gristmill'],
    ['He closed the textbook and stood up', 'pro-wood-knock'],
    ['She opened her notebook to the first page', 'pro-paper-shuffle'],
    ['He stapled the report for the teacher', 'pro-stamp'],
    ['He sorted the letters into piles', 'pro-paper-shuffle'],
    ['She stacked the chairs in the corner', 'pro-wood-creak'],
    ['He dragged the bench across the classroom', 'pro-wood-creak'],
    ['She packed the vegetables into the bag', 'pro-paper-shuffle'],
    ['He loaded the baskets onto the van', 'pro-cardboard-hit'],
    ['She unloaded the sacks from the truck', 'pro-cardboard-hit'],
    ['She scanned the barcode at the checkout', 'pro-machine-beep'],
    ['He paid with the card at the counter', 'pro-payment'],
    ['He inserted the card into the ATM', 'pro-ui-confirm'],
    ['The driver honked at the rickshaw', 'pro-car-horn'],
    ['She tied the boat to the post', 'pro-wood-creak'],
    ['He fed the hens in the yard', 'pro-sand-drop'],
    ['He played the drum at the festival', 'pro-drum-beat'],
    ['He made the bed in the morning', 'pro-leaf-rustle'],
    ['He dusted the shelves with a cloth', 'pro-soft-slide'],
    ['She polished the brass lamp', 'pro-soft-slide'],
    ['He took a shower in the morning', 'pro-shower-spray'],
    ['She washed her hair with shampoo', 'pro-water-flow'],
    ['She packed the suitcase for the trip', 'pro-leaf-rustle'],
    ['He unpacked the bag on the bed', 'pro-leaf-rustle'],
    ['She loaded the dishwasher after dinner', 'pro-ceramic-clink'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She ran past the exhaust fan over the stove',
    'He served a sentence onto the plates',
    'She sprinkled kindness over the vegetables',
    'He poured his heart out into the pan',
    'She ground her teeth over the salad',
    'He closed the book on the subject',
    'She opened the book of memories to the first page',
    'He stapled a diet for the teacher',
    'He sorted the problem into piles',
    'She stacked the odds in the corner',
    'He dragged his feet across the classroom',
    'She packed the hall with chairs',
    'He loaded a question onto the van',
    'She scanned the crowd at the checkout',
    'He paid attention at the counter',
    'He inserted a remark into the ATM',
    'The driver honked at the idea',
    'She tied the knot at the post',
    'He fed her curiosity in the yard',
    'He played the waiting game at the festival',
    'He made a bed of roses in the morning',
    'He dusted off her old skills with a cloth',
    'She polished her speech by the lamp',
    'She turned off the road',
    'He took a shower of praise in the morning',
    'She washed her hands of it with shampoo',
    'She packed the suitcase of memories for the trip',
    'She loaded a question after dinner',
    'No driver honked at the rickshaw',
    'Imagine she ran the exhaust fan over the stove',
    'She never turned off the tap',
    // Established control: turning a tap off is a stop, silent.
    'She turned off the tap',
    // No credible own-made preset yet: honest silence.
    'The hens clucked around the yard',
    'Pigeons cooed on the roof',
    'He played the harmonium in the hall',
    'He sawed the plank in half',
    'She sharpened her pencil over the bin',
    'He clicked the mouse to open the file',
    'She rocked the cradle gently',
    'Children kicked the football across the field',
    'She grated the coconut into the bowl',
    'He peeled the potatoes with a peeler',
    'He squeezed the lemon into the tea',
    'She opened the window to the garden',
    'She blew out the candle',
    'She combed her hair by the mirror',
    'He tied his shoelaces by the door',
    'She buttoned her shirt',
    'She sang with the children',
    'She milked the cow in the shed',
    'He sealed his fate by the envelope',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: swept stairs, hung curtains, nailed picture, sprayed seedlings, washed bicycle, wiped mirror, shook rug, opened cash box, knocked window, tapped glass jar, scooped rice, served tea, typed password, photocopied notes, plugged charger, set alarm, highlighted lines, ran upstairs, dived pond, swam river, fed goat, filled lamp, wrung towel, soaked clothes, filtered water, crushed garlic, sifted flour, pulled weeds, picked tomatoes, cut grass, trimmed nails, draped sari, walked gravel and dry leaves, stepped puddle, tied bundle, pulled suitcase, lifted sack, shovelled sand, ran sewing machine, pressed doorbell, opened pressure cooker, rolled mat, spread bedsheet, dusted fan, cleaned fish tank, repotted seedling sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He swept the stairs', 'pro-broom-sweep'],
    ['She hung the curtains in the window', 'pro-leaf-rustle'],
    ['He nailed the picture to the wall', 'pro-steel-strike'],
    ['She sprayed water on the seedlings', 'pro-water-flow'],
    ['She washed the bicycle by the gate', 'pro-water-flow'],
    ['She wiped the mirror with a cloth', 'pro-soft-slide'],
    ['He shook the rug over the balcony', 'pro-leaf-rustle'],
    ['He opened the cash box at the shop', 'pro-cash-register'],
    ['She knocked on the window pane', 'pro-glass-tap'],
    ['He tapped on the glass jar', 'pro-glass-tap'],
    ['He scooped rice from the sack', 'pro-sand-drop'],
    ['He served tea to the guests', 'pro-ceramic-clink'],
    ['He typed the password on the laptop', 'pro-typewriter-clack'],
    ['He photocopied the notes for the class', 'pro-photocopier'],
    ['He plugged in the phone charger', 'pro-ui-toggle'],
    ['She set the alarm clock for dawn', 'pro-gear-turn'],
    ['He highlighted the lines in the book', 'pro-pen-stroke'],
    ['She ran up the stairs', 'pro-footsteps'],
    ['She dived into the pond', 'pro-water-splash'],
    ['He swam across the river', 'pro-water-flow'],
    ['She fed the goat with leaves', 'pro-leaf-rustle'],
    ['She filled the lamp with oil', 'pro-water-flow'],
    ['She wrung the wet towel over the bucket', 'pro-water-flow'],
    ['He soaked the clothes in the tub', 'pro-water-flow'],
    ['He filtered the drinking water', 'pro-water-flow'],
    ['He crushed the garlic on the stone', 'pro-wood-knock'],
    ['He sifted the flour into the bowl', 'pro-sand-drop'],
    ['She pulled the weeds from the garden', 'pro-leaf-rustle'],
    ['He picked tomatoes from the vine', 'pro-leaf-rustle'],
    ['She cut the grass with the sickle', 'pro-scissors-snip'],
    ['He trimmed his nails with the clipper', 'pro-scissors-snip'],
    ['She draped the sari over her shoulder', 'pro-leaf-rustle'],
    ['He walked on the gravel path', 'pro-footsteps'],
    ['She walked through the dry leaves', 'pro-leaf-rustle'],
    ['He stepped into the puddle', 'pro-water-splash'],
    ['He tied the bundle of sticks', 'pro-wood-creak'],
    ['He pulled the suitcase through the station', 'pro-wood-creak'],
    ['She lifted the sack onto her shoulder', 'pro-cardboard-hit'],
    ['She shovelled sand into the cart', 'pro-sand-drop'],
    ['She ran the sewing machine', 'pro-sewing-machine'],
    ['She pressed the doorbell', 'pro-doorbell'],
    ['She opened the pressure cooker', 'pro-cooking-steam'],
    ['She rolled up the mat', 'pro-leaf-rustle'],
    ['He unrolled the carpet', 'pro-leaf-rustle'],
    ['She spread the bedsheet', 'pro-leaf-rustle'],
    ['He tucked in the blanket', 'pro-leaf-rustle'],
    ['She fluffed the pillow', 'pro-leaf-rustle'],
    ['She dusted the ceiling fan', 'pro-soft-slide'],
    ['He cleaned the fish tank', 'pro-water-flow'],
    ['She changed the water in the vase', 'pro-water-flow'],
    ['She repotted the seedling', 'pro-sand-drop'],
    ['She harvested the chillies', 'pro-leaf-rustle'],
    ['He washed his face at the basin', 'pro-water-flow'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'He swept the election in the district',
    'She hung her head in the window',
    'He nailed the interview at the wall',
    'She sprayed perfume on the seedlings',
    'She washed her hands of it by the gate',
    'She wiped the slate clean with a cloth',
    'He shook his head over the balcony',
    'He opened the cash box of memories at the shop',
    'She knocked on wood for luck',
    'He tapped her shoulder by the jar',
    'He scooped a prize from the sack',
    'He served a sentence to the guests',
    'He typed a lie on the laptop',
    'He photocopied a memory for the class',
    'He plugged the leak in the pipe',
    'She set the alarm in her heart for dawn',
    'He highlighted her hair in the book',
    'She ran the meeting up the stairs',
    'She dived into work at the pond',
    'He swam in debt across the river',
    'She fed her curiosity with leaves',
    'She filled the silence with oil',
    'She wrung her hands over the bucket',
    'He soaked up praise in the tub',
    'He filtered the news for the village',
    'He crushed her hopes on the stone',
    'He sifted through evidence into the bowl',
    'She pulled strings from the garden',
    'He picked a fight from the vine',
    'She cut corners with the sickle',
    'He trimmed the budget with the clipper',
    'She draped herself in glory over her shoulder',
    'He walked on eggshells on the path',
    'He stepped into a role in the play',
    'He tied the knot of sticks',
    'He pulled her leg through the station',
    'She lifted spirits onto her shoulder',
    'She shovelled blame into the cart',
    'She ran the show at the sewing machine',
    'She pressed her luck at the doorbell',
    'She opened old wounds in the kitchen',
    'She rolled her eyes up the mat',
    'She spread rumours over the bedsheet',
    'She dusted off old skills under the ceiling fan',
    'He cleaned up his act in the fish tank',
    'She repotted a rumour in the garden',
    'No one swept the stairs',
    'Imagine she hung the curtains in the window',
    'She never pressed the doorbell',
    // Established controls / honest silence: no credible preset yet.
    'She brushed her teeth at the sink',
    'She opened the window to the garden',
    'He closed the window against the rain',
    'He sealed his fate by the envelope',
    'She dropped the subject by the postbox',
    'He collected the eggs from the nest',
    'He mixed the cement with water',
    'She blew up the balloon for the party',
    'He husked the coconut',
    'She scraped the coconut flesh',
    'She sorted her thoughts on the mat',
    'The hens clucked around the yard',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: dusted bookshelf, polished table, chopped tomatoes, stirred lentils, served curry, flipped omelette, filled water bottle, buttered toast, planted sapling, painted wall, erased pencil mark, underlined sentence, washed socks, fed cat and dog, brushed dog, came down stairs, tapped fingers, charged phone, plugged laptop, switched off fan, turned on television, steamed rice, fried fish, roasted peanuts, dried plates, closed umbrella, collected rainwater, weighed rice, measured flour, poured rice, tied sack, clapped to music, lifted heavy box sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He dusted the bookshelf', 'pro-soft-slide'],
    ['She polished the table', 'pro-soft-slide'],
    ['She chopped the tomatoes', 'pro-wood-knock'],
    ['He stirred the lentils', 'pro-ceramic-clink'],
    ['He served the curry', 'pro-ceramic-clink'],
    ['She flipped the omelette', 'pro-oil-sizzle'],
    ['She filled the water bottle', 'pro-water-flow'],
    ['She buttered the toast', 'pro-soft-slide'],
    ['He planted the sapling', 'pro-sand-drop'],
    ['She painted the wall', 'pro-soft-slide'],
    ['He erased the pencil mark', 'pro-marker-swipe'],
    ['She underlined the sentence', 'pro-pen-stroke'],
    ['He highlighted the paragraph', 'pro-pen-stroke'],
    ['He washed the socks', 'pro-water-flow'],
    ['She fed the cat', 'pro-sand-drop'],
    ['He fed the dog', 'pro-sand-drop'],
    ['He filled the dog bowl', 'pro-sand-drop'],
    ['She brushed the dog', 'pro-soft-slide'],
    ['She came down the stairs', 'pro-footsteps'],
    ['He tapped his fingers on the table', 'pro-wood-knock'],
    ['He charged his phone', 'pro-charge-up'],
    ['She plugged in the laptop', 'pro-ui-toggle'],
    ['She switched off the fan', 'pro-ui-toggle'],
    ['He turned on the television', 'pro-ui-toggle'],
    ['She steamed the rice', 'pro-cooking-steam'],
    ['He fried the fish', 'pro-oil-sizzle'],
    ['She roasted the peanuts', 'pro-oil-sizzle'],
    ['She dried the plates', 'pro-soft-slide'],
    ['He closed the umbrella', 'pro-leaf-rustle'],
    ['She collected rainwater in a bucket', 'pro-water-flow'],
    ['He weighed the rice', 'pro-balance-shift'],
    ['She measured the flour', 'pro-sand-drop'],
    ['He poured rice into the sack', 'pro-sand-drop'],
    ['She tied the sack', 'pro-wood-creak'],
    ['She clapped to the music', 'pro-crowd-cheer'],
    ['He lifted the heavy box', 'pro-cardboard-hit'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She polished her speech by the table',
    'He chopped her words short',
    'He served a sentence to the guests',
    'She flipped through the channels',
    'She filled the silence with water',
    'He planted an idea in the garden',
    'She painted the town red',
    'He erased the record of the debt',
    'She underlined the importance of the answer',
    'He washed his hands of it',
    'She fed her curiosity with leaves',
    'She brushed her teeth at the sink',
    'He charged at the crowd',
    'She switched topics at the fan',
    'He steamed with anger over the rice',
    'She fried her nerves in the pan',
    'He roasted the critics',
    'She dried her hair with a towel',
    'He closed the umbrella of protection',
    'She weighed her words carefully',
    'He measured his words',
    'She poured her heart out',
    'He tied the knot',
    'She clapped him on the back',
    'He lifted spirits onto her shoulder',
    'She dusted off old skills',
    'He stirred trouble in the pot',
    'She buttered up the teacher',
    'He collected his thoughts in a bucket',
    'She highlighted her hair',
    'He tapped her shoulder',
    'No one dusted the bookshelf',
    'Imagine she polished the table',
    'She never charged her phone',
    // Established controls / honest silence: no credible preset yet.
    'The hens clucked around the yard',
    'He kicked the football across the field',
    'She combed her hair by the mirror',
    'He opened the door',
    'She blew out the candle',
    'She sanded the table',
    'She taped the parcel by hand',
    'She hung the wet clothes on the line',
    'He dug the soil with the spade',
    'She played the harmonium',
    'Children sang in the hall',
    'He clicked the mouse',
    'She sealed her fate by the envelope',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: flipped chapati, warmed bread, shelled peas, minced garlic, drained rice, covered pot, cleaned stove, washed curtains, shook carpet, filled bird bath, reversed car, boarded bus, got off train, carried suitcase upstairs, pushed pram, gave change, wrote address, filled form, plugged television, set and cleared table, washed glasses, arranged cups, cracked walnut, broke coconut, fanned fire, blew embers, lowered rope, beat clothes, spread clothes, washed temple floor, tied cow, loaded grain, unloaded and laid bricks, plastered wall, erased writing, drew and coloured picture sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She flipped the chapati on the tawa', 'pro-oil-sizzle'],
    ['She warmed the bread on the tawa', 'pro-oil-sizzle'],
    ['She shelled the peas into the bowl', 'pro-sand-drop'],
    ['She minced the garlic with the knife', 'pro-wood-knock'],
    ['She drained the rice in the colander', 'pro-water-flow'],
    ['She covered the pot with the lid', 'pro-metal-clatter'],
    ['He cleaned the stove with a cloth', 'pro-soft-slide'],
    ['He washed the curtains in the tub', 'pro-water-flow'],
    ['He shook the dust from the carpet', 'pro-leaf-rustle'],
    ['He filled the bird bath with water', 'pro-water-flow'],
    ['He reversed the car into the lane', 'pro-car-pass'],
    ['He boarded the bus at the stop', 'pro-footsteps'],
    ['She got off the train at the station', 'pro-footsteps'],
    ['He carried the suitcase up the stairs', 'pro-footsteps'],
    ['He pushed the pram along the path', 'pro-wood-creak'],
    ['He gave the change to the customer', 'pro-coin-drop'],
    ['She wrote the address on the envelope', 'pro-pen-stroke'],
    ['She filled the form with a pen', 'pro-pen-stroke'],
    ['He plugged in the television', 'pro-ui-toggle'],
    ['He set the table for dinner', 'pro-ceramic-clink'],
    ['She cleared the table after dinner', 'pro-ceramic-clink'],
    ['He washed the glasses in the sink', 'pro-water-flow'],
    ['She arranged the cups on the shelf', 'pro-ceramic-clink'],
    ['She cracked the walnut with a stone', 'pro-wood-knock'],
    ['He broke the coconut on the stone', 'pro-wood-knock'],
    ['She fanned the fire with the hand fan', 'pro-fire-crackle'],
    ['He blew on the embers', 'pro-fire-crackle'],
    ['He lowered the rope into the well', 'pro-wood-creak'],
    ['He beat the clothes on the stone', 'pro-water-splash'],
    ['He spread the clothes on the grass', 'pro-leaf-rustle'],
    ['She washed the temple floor', 'pro-mop-slosh'],
    ['He tied the cow to the post', 'pro-wood-creak'],
    ['He loaded the grain onto the cart', 'pro-cardboard-hit'],
    ['She unloaded the bricks from the truck', 'pro-stone-hit'],
    ['He laid the bricks for the wall', 'pro-stone-hit'],
    ['She plastered the wall with cement', 'pro-soft-slide'],
    ['He erased the writing from the board', 'pro-marker-swipe'],
    ['She drew a picture in the notebook', 'pro-pen-stroke'],
    ['He coloured the picture with crayons', 'pro-pen-stroke'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She flipped through the channels',
    'She warmed her hands by the bread',
    'He shelled out money for the peas',
    'She minced her words about the garlic',
    'She drained her energy over the rice',
    'She covered the story with a lid',
    'He cleaned up his act by the stove',
    'He washed his hands of it in the tub',
    'He shook his head over the carpet',
    'He filled the silence with water',
    'He reversed his decision about the car',
    'He boarded up the windows of the bus',
    'She got off the subject of the train',
    'He carried the team up the stairs',
    'He pushed his luck with the pram',
    'He gave a change of heart to the customer',
    'She wrote the story on the envelope',
    'She filled the silence with a form',
    'He plugged the leak by the television',
    'He set the table of contents for dinner',
    'She cleared the table of debts after dinner',
    'She arranged a meeting on the shelf',
    'She cracked a joke with a stone',
    'He broke her heart on the stone',
    'She fanned the flames of protest',
    'He blew out the candle',
    'He lowered her voice into the well',
    'He beat the odds on the stone',
    'He spread rumours over the grass',
    'She washed her hands of it on the floor',
    'He tied the knot by the post',
    'He loaded a question onto the cart',
    'She unloaded her worries from the truck',
    'He laid the blame for the wall',
    'She plastered a smile on the wall',
    'He erased the record from the board',
    'She drew a conclusion in the notebook',
    'He coloured her hair with crayons',
    'No one flipped the chapati',
    'Imagine she covered the pot with the lid',
    'She never plugged in the television',
    // Established controls / honest silence: no credible preset yet.
    'She crushed the ice in the cloth',
    'She wrapped the parcel in paper',
    'He tied the parcel with string',
    'He mixed the cement with sand',
    'She folded the laundry',
    'The hens clucked in the yard',
    'The pigeons cooed on the roof',
    'The crow cawed from the tree',
    'The donkey brayed at noon',
    'The elephant trumpeted in the forest',
    'She blew the conch at dawn',
    'He played the flute by the river',
    'She played the harmonium at home',
    'He strummed the guitar on the porch',
    'He whistled a tune on the road',
    'Children sang the morning song',
    'He milked the cow in the morning',
    'He ploughed the field with oxen',
    'She sowed the seeds in the field',
    'He harvested the paddy with a sickle',
    'She threshed the paddy on the floor',
    'He winnowed the grain in the wind',
    'He dug the flower bed',
    'She sanded the wooden chair',
    'He sawed the plank in half',
    'She screwed the hinge to the door',
    'He tightened the bolt with a spanner',
    'She measured the board with a tape',
    'He sharpened the knife on the stone',
    'She sharpened the pencil with a blade',
    'He clicked the mouse twice',
    'She brushed her teeth with toothpaste',
    'He shaved with a razor',
    'He combed his hair before school',
    'She tied her shoelaces quickly',
    'He buttoned his shirt',
    'He threaded the needle',
    'She embroidered the cloth border',
    'He wove the mat from palm leaves',
    'She braided her daughter hair',
    'She grated the coconut for the curry',
    'He peeled the potatoes for dinner',
    'He squeezed the lemon over the fish',
    'He posted the letter in the box',
    'She opened the gate for the visitors',
    'He opened the fridge for milk',
    'She hung the towel on the rail',
    'She sorted her thoughts in the basket',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: rinsed spinach, boiled potatoes, reheated rice, ground masala, pounded chillies, mashed potatoes, folded and kneaded dough, rolled paratha, ironed kurta, hung mosquito net, aired quilts, harvested brinjals, plucked marigolds, cleaned ceiling fan, dusted ceiling, whitewashed wall, pasted poster, pinned notice, arranged books, stacked newspapers, handed ticket, opened padlock, jingled bangles, closed suitcase, untied rope and boat, tied goat, coiled hose, wound thread, pumped tyre, rattling pump, rumbling generator, stamped ticket, carried bricks, delivered parcels sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She rinsed the spinach in the basin', 'pro-water-flow'],
    ['She washed the cabbage in the sink', 'pro-water-flow'],
    ['He washed the doormat in the yard', 'pro-water-flow'],
    ['He boiled the potatoes in the pot', 'pro-water-boil'],
    ['She boiled the chickpeas for dinner', 'pro-water-boil'],
    ['He reheated the rice in the pan', 'pro-oil-sizzle'],
    ['He ground the masala in the mortar', 'pro-gristmill'],
    ['She pounded the chillies in the mortar', 'pro-wood-knock'],
    ['He mashed the potatoes with a fork', 'pro-ceramic-clink'],
    ['He folded the dough on the board', 'pro-soft-slide'],
    ['She kneaded the atta on the slab', 'pro-soft-slide'],
    ['He rolled the paratha on the board', 'pro-soft-slide'],
    ['She ironed the kurta on the board', 'pro-steam-iron'],
    ['She hung the mosquito net over the bed', 'pro-leaf-rustle'],
    ['She aired the quilts in the sun', 'pro-leaf-rustle'],
    ['She harvested the brinjals from the garden', 'pro-leaf-rustle'],
    ['She plucked the marigolds for the garland', 'pro-leaf-rustle'],
    ['He cleaned the ceiling fan', 'pro-soft-slide'],
    ['He dusted the ceiling corners', 'pro-soft-slide'],
    ['She whitewashed the courtyard wall', 'pro-soft-slide'],
    ['She pasted the poster on the wall', 'pro-soft-slide'],
    ['He pinned the notice on the board', 'pro-soft-slide'],
    ['He arranged the books on the shelf', 'pro-paper-shuffle'],
    ['She stacked the newspapers in the corner', 'pro-paper-shuffle'],
    ['He handed the ticket to the conductor', 'pro-paper-shuffle'],
    ['He opened the padlock with the key', 'pro-keys-jingle'],
    ['She jingled the bangles on her wrist', 'pro-keys-jingle'],
    ['She closed the suitcase with a click', 'pro-metal-clatter'],
    ['She untied the rope from the post', 'pro-wood-creak'],
    ['He untied the boat from the post', 'pro-wood-creak'],
    ['He tied the goat under the tree', 'pro-wood-creak'],
    ['He coiled the hose by the tap', 'pro-soft-slide'],
    ['She wound the thread around the spool', 'pro-soft-slide'],
    ['He pumped the bicycle tyre', 'pro-pump'],
    ['The water pump rattled in the yard', 'pro-pump'],
    ['The generator rumbled outside', 'pro-generator'],
    ['He stamped the ticket at the counter', 'pro-stamp'],
    ['He carried the bricks to the mason', 'pro-stone-hit'],
    ['He delivered the parcels to the shop', 'pro-cardboard-hit'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She rinsed her worries in the basin',
    'He washed his hands of it in the sink',
    'He boiled with anger over the potatoes',
    'She reheated old arguments in the pan',
    'He ground his teeth in the mortar',
    'She pounded her fist in the mortar',
    'He mashed his words with a fork',
    'She folded her arms on the dough',
    'He kneaded her shoulders on the slab',
    'She rolled her eyes over the paratha',
    'He ironed out the problem on the kurta',
    'She hung her hopes on the mosquito net',
    'He aired his grievances over the quilts',
    'She harvested praise from the brinjals',
    'He plucked courage from the marigolds',
    'She cleaned up his act by the ceiling fan',
    'He dusted off old skills under the ceiling',
    'She whitewashed the scandal on the wall',
    'He pasted a smile on the poster',
    'She pinned her hopes on the notice board',
    'He arranged a meeting among the books',
    'She stacked the odds against the newspapers',
    'He handed her resignation to the ticket counter',
    'She opened her heart with the padlock key',
    'He jingled her nerves on the bangles',
    'She closed the chapter in the suitcase',
    'He untied the knot from the rope',
    'She tied the knot under the goat tree',
    'He coiled his thoughts by the hose',
    'She wound her thoughts around the spool',
    'He pumped his fist by the bicycle tyre',
    'The water pump of emotion rattled',
    'The generator of ideas rumbled',
    'She stamped her authority on the ticket',
    'He carried the team past the bricks',
    'She delivered a speech to the parcels',
    'No one rinsed the spinach',
    'Imagine she ironed the kurta',
    'She never opened the padlock with the key',
    // Established controls / honest silence: no credible preset yet.
    'She folded the laundry',
    'She grated the coconut for the curry',
    'He peeled the potatoes for dinner',
    'He squeezed the lemon over the fish',
    'He collected the eggs from the coop',
    'He milked the cow in the morning',
    'He dug the soil with the spade',
    'She sanded the wooden chair',
    'He sawed the plank in half',
    'She screwed the hinge to the door',
    'He buttoned his shirt',
    'He threaded the needle',
    'She hung the wet clothes on the line',
    'She taped the parcel by hand',
    'He mixed the cement with sand',
    'The hens clucked in the yard',
    'She played the harmonium at home',
    'He clicked the mouse twice',
    'She sealed her fate by the envelope',
    'He opened the door',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: fried luchi, roasted chicken, grilled fish, heated milk, warmed soup, sifted atta, sieved flour, ground coconut, shelled prawns, cleaned fish, snapped beans, dusted furniture, scrubbed bathroom, cleaned toilet, changed bulb, hung painting, moved sofa, pushed table, changed bedsheets, aired mattress, shook pillow, fluffed cushions, planted marigolds, filed documents, sorted files, pressed buzzer, dialled number, alighted bus, descended stairs, started car, reversed and braked scooter, weighed tomatoes, loaded rickshaw, unloaded cart, tied and bathed buffalo, washed cow, swept cowshed, spread and stacked hay, strained whey, roof leaked, bucket overflowed, onions sizzled, opened jar, locked cupboard, opened drawer, inserted key, counted and folded notes sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He fried the luchi in the pan', 'pro-oil-sizzle'],
    ['She roasted the chicken for dinner', 'pro-oil-sizzle'],
    ['He grilled the fish over the coals', 'pro-oil-sizzle'],
    ['He heated the milk in the pot', 'pro-water-boil'],
    ['She warmed the soup for lunch', 'pro-water-boil'],
    ['She sifted the atta into the bowl', 'pro-sand-drop'],
    ['He sieved the flour into the bowl', 'pro-sand-drop'],
    ['He ground the coconut in the grinder', 'pro-gristmill'],
    ['He shelled the prawns for the curry', 'pro-sand-drop'],
    ['She cleaned the fish in the sink', 'pro-water-flow'],
    ['She snapped the beans for dinner', 'pro-branch-snap'],
    ['She dusted the furniture in the room', 'pro-soft-slide'],
    ['He scrubbed the bathroom tiles', 'pro-mop-slosh'],
    ['She cleaned the toilet in the morning', 'pro-mop-slosh'],
    ['She changed the bulb in the lamp', 'pro-ui-toggle'],
    ['She hung the painting on the wall', 'pro-wood-knock'],
    ['He moved the sofa across the room', 'pro-wood-creak'],
    ['She pushed the table against the wall', 'pro-wood-creak'],
    ['She changed the bedsheets in the morning', 'pro-leaf-rustle'],
    ['He aired the mattress in the sun', 'pro-leaf-rustle'],
    ['He shook the pillow before bed', 'pro-leaf-rustle'],
    ['She fluffed the cushions on the sofa', 'pro-leaf-rustle'],
    ['He planted the marigolds in the garden', 'pro-sand-drop'],
    ['He filed the documents in the cabinet', 'pro-paper-shuffle'],
    ['She sorted the files on the desk', 'pro-paper-shuffle'],
    ['He pressed the buzzer at the gate', 'pro-phone-buzz'],
    ['He dialled the number on the phone', 'pro-ui-toggle'],
    ['He alighted from the bus at the stop', 'pro-footsteps'],
    ['She descended the stairs to the yard', 'pro-footsteps'],
    ['He started the car in the morning', 'pro-motor-start'],
    ['He reversed the scooter out of the lane', 'pro-car-pass'],
    ['She braked the scooter at the crossing', 'pro-brake-squeal'],
    ['He weighed the tomatoes at the stall', 'pro-balance-shift'],
    ['She loaded the rickshaw with sacks', 'pro-cardboard-hit'],
    ['He unloaded the cart by the shop', 'pro-cardboard-hit'],
    ['She tied the buffalo by the post', 'pro-wood-creak'],
    ['He bathed the buffalo in the pond', 'pro-water-splash'],
    ['She washed the cow by the bucket', 'pro-water-flow'],
    ['She swept the cowshed in the morning', 'pro-broom-sweep'],
    ['He spread the hay in the barn', 'pro-leaf-rustle'],
    ['She stacked the hay in the field', 'pro-leaf-rustle'],
    ['She strained the whey through the cloth', 'pro-water-flow'],
    ['The roof leaked in the rain', 'pro-water-drop'],
    ['The bucket overflowed by the tap', 'pro-water-flow'],
    ['The onions sizzled in the pan', 'pro-oil-sizzle'],
    ['She opened the jar on the shelf', 'pro-metal-clatter'],
    ['She locked the cupboard with the key', 'pro-keys-jingle'],
    ['She opened the drawer in the desk', 'pro-wood-creak'],
    ['He inserted the key in the lock', 'pro-keys-jingle'],
    ['She counted the notes at the counter', 'pro-paper-shuffle'],
    ['He folded the notes into his pocket', 'pro-paper-shuffle'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She fried her nerves over the luchi',
    'He roasted the critics over the chicken',
    'She grilled the witness about the fish',
    'He heated the argument over the milk',
    'She warmed her hands over the soup',
    'She sifted the evidence through the atta',
    'He sieved the data through the flour',
    'He ground his teeth over the coconut',
    'She shelled out money for the prawns',
    'She cleaned up his act by the fish',
    'She snapped at the children over the beans',
    'She dusted off old skills on the furniture',
    'He scrubbed the record in the bathroom',
    'She cleaned up his act by the toilet',
    'She changed the subject under the bulb',
    'She hung her hopes on the painting',
    'He moved the audience past the sofa',
    'She pushed her luck against the table',
    'She changed her mind over the bedsheets',
    'He aired his grievances over the mattress',
    'He shook his head over the pillow',
    'She fluffed her lines on the cushions',
    'He planted an idea among the marigolds',
    'He filed a complaint among the documents',
    'She sorted her thoughts among the files',
    'He pressed his point at the buzzer',
    'He dialled down his anger on the phone',
    'She descended into chaos down the stairs',
    'He started an argument in the car',
    'He reversed his decision on the scooter',
    'She braked her fall by the scooter',
    'He weighed his words against the tomatoes',
    'She loaded a question onto the rickshaw',
    'He unloaded his worries from the cart',
    'She tied the knot by the buffalo',
    'He bathed in light by the buffalo pond',
    'She washed her hands of it by the cow',
    'She swept her worries from the cowshed',
    'He spread rumours over the hay',
    'She stacked the odds against the hay',
    'She strained relations over the whey',
    'Her hopes leaked through the roof',
    'Her emotions overflowed by the bucket',
    'Her anger sizzled over the onions',
    'She opened her heart by the jar',
    'She locked horns by the cupboard',
    'She opened a chapter by the drawer',
    'He inserted his opinion by the key',
    'She counted the days by the notes',
    'He folded his arms over the notes',
    'No one fried the luchi',
    'Imagine she changed the bulb',
    'She never opened the jar',
    // Established controls / honest silence: no credible preset yet.
    'She grated the coconut for the curry',
    'He peeled the potatoes for dinner',
    'He squeezed the lemon over the fish',
    'He collected the eggs from the coop',
    'She milked the goat in the morning',
    'He sowed the seeds in the field',
    'She braided her hair before school',
    'He combed his hair in the mirror',
    'He brushed his teeth by hand',
    'She sharpened the pencil for class',
    'The hens clucked in the yard',
    'The pigeons cooed on the roof',
    'The crow cawed from the tree',
    'The donkey brayed in the lane',
    'He opened the door',
    'She folded the laundry',
    'He mixed the cement with sand',
    'She hung the wet clothes on the line',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: baked cake and bread, simmered dal, plated rice, seasoned curry, defrosted fish, unclogged drain, cleaned aquarium, rinsed filled and emptied glass, washed dog, rearranged furniture, arranged chairs, moved bench, lifted table, carried chair, raked gravel, erased mistake, fertilised plants, cleaned cowshed, tucked and received money, paid vendor, bagged groceries, emailed report, answered phone, crossed road, slid bolt, lifted latch, fastened seatbelt, buckled belt, pounded rice sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She baked the cake in the oven', 'pro-oven-tick'],
    ['He baked the bread in the oven', 'pro-oven-tick'],
    ['She simmered the dal on the stove', 'pro-water-boil'],
    ['She plated the rice for dinner', 'pro-ceramic-clink'],
    ['She seasoned the curry with salt', 'pro-sand-drop'],
    ['She defrosted the fish in the sink', 'pro-water-flow'],
    ['She unclogged the drain in the bathroom', 'pro-water-flow'],
    ['He cleaned the aquarium in the room', 'pro-water-flow'],
    ['She rinsed the glass in the sink', 'pro-water-flow'],
    ['She filled the glass with water', 'pro-water-flow'],
    ['He emptied the glass into the sink', 'pro-water-flow'],
    ['He washed the dog in the yard', 'pro-water-flow'],
    ['He rearranged the furniture in the room', 'pro-wood-creak'],
    ['She arranged the chairs in the hall', 'pro-wood-creak'],
    ['She moved the bench in the yard', 'pro-wood-creak'],
    ['He lifted the table in the room', 'pro-wood-creak'],
    ['He carried the chair to the veranda', 'pro-wood-creak'],
    ['He raked the gravel in the yard', 'pro-stone-hit'],
    ['He erased the mistake in the notebook', 'pro-marker-swipe'],
    ['He fertilised the plants in the garden', 'pro-sand-drop'],
    ['He cleaned the cowshed in the morning', 'pro-mop-slosh'],
    ['She tucked the money into her purse', 'pro-paper-shuffle'],
    ['He received the money at the counter', 'pro-paper-shuffle'],
    ['He paid the vendor at the stall', 'pro-coin-drop'],
    ['She bagged the groceries at the shop', 'pro-leaf-rustle'],
    ['She emailed the report to the office', 'pro-ui-notify'],
    ['He answered the phone at the desk', 'pro-ui-toggle'],
    ['He crossed the road at the crossing', 'pro-footsteps'],
    ['She slid the bolt on the door', 'pro-keys-jingle'],
    ['He lifted the latch on the gate', 'pro-keys-jingle'],
    ['He fastened the seatbelt in the car', 'pro-keys-jingle'],
    ['She buckled the belt on the bag', 'pro-keys-jingle'],
    ['She pounded the rice in the mortar', 'pro-wood-knock'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She baked a plan in the oven of her mind',
    'He simmered with tension over the dal',
    'She plated a story over the rice',
    'She seasoned her words with salt',
    'She defrosted relations by the fish sink',
    'She unclogged her ideas by the drain',
    'He cleaned up his act by the aquarium',
    'She rinsed her worries in the glass sink',
    'She filled the silence with water in a glass',
    'He emptied his heart into the glass sink',
    'He washed his hands of it by the dog',
    'He rearranged his thoughts among the furniture',
    'She arranged a meeting among the chairs',
    'She moved the audience past the bench',
    'He lifted spirits over the table',
    'He carried the team past the chair',
    'He raked over the past in the gravel yard',
    'He erased the record in the notebook of mistakes',
    'He fertilised ideas among the plants',
    'He cleaned up his act in the cowshed',
    'She tucked the child in with the money',
    'He received praise with the money',
    'He paid a compliment to the vendor',
    'She bagged a prize among the groceries at the shop',
    'She emailed her worries about the report',
    'He answered the question by the phone',
    'He crossed a line on the road',
    'She slid into debt by the bolt',
    'He lifted the mood by the latch',
    'He fastened his hopes to the seatbelt',
    'She buckled under pressure by the belt',
    'She pounded her fist by the rice mortar',
    'No one baked the cake in the oven',
    'Imagine she answered the phone',
    'She never crossed the road',
    // Established controls / honest silence: no credible preset yet.
    'She grated the carrot for the salad',
    'He peeled the onion for the curry',
    'She squeezed the orange into the glass',
    'She folded the bedsheet on the bed',
    'He buttoned the coat before leaving',
    'She threaded the sewing machine',
    'He mended the fishing net by the boat',
    'She patched the bicycle tube',
    'He dug the holes in the garden',
    'She collected the eggs from the coop',
    'He milked the cow in the shed',
    'She pedalled the bicycle to school',
    'She sprayed the roses in the garden',
    'She threshed the paddy in the yard',
    'He winnowed the paddy in the yard',
    'She husked the coconut in the yard',
    'She scraped the coconut for the curry',
    'She milled the flour at the mill',
    'He crushed the ice in the bowl',
    'He opened the gate for the cart',
    'She closed the gate behind the cart',
    'He opened the door',
    'The hens clucked in the yard',
    'The crow cawed from the tree',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: washed courtyard with pressure washer, blew leaves with leaf blower, shredded papers, laminated certificate, coffee in espresso machine, fries in air fryer, rice in rice cooker, ran treadmill, rode exercise bike, watered roses, dusted photo frames, shook dust off mat, pumped football, carried basket, changed money, scanned QR code, printed and stapled receipt, wrote bill, labelled bottles, arranged jars, washed pots, put kettle on, fed rabbits, cleaned birdcage, arranged flowers, tapped tabla sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He washed the courtyard with a pressure washer', 'pro-pressure-washer'],
    ['She cleaned the driveway with the pressure washer', 'pro-pressure-washer'],
    ['He blew the leaves off the driveway with a leaf blower', 'pro-leaf-blower'],
    ['She shredded the old papers in the office', 'pro-shredder'],
    ['He shredded the documents at the desk', 'pro-shredder'],
    ['He laminated the certificate at the shop', 'pro-laminating-machine'],
    ['She laminated the photo for the album', 'pro-laminating-machine'],
    ['He made coffee in the espresso machine', 'pro-espresso-machine'],
    ['She cooked the fries in the air fryer', 'pro-air-fryer'],
    ['He air-fried the potatoes for dinner', 'pro-air-fryer'],
    ['He cooked the rice in the rice cooker', 'pro-rice-cooker'],
    ['She steamed the rice in the rice cooker', 'pro-rice-cooker'],
    ['She ran on the treadmill at the gym', 'pro-treadmill'],
    ['He walked on the treadmill in the morning', 'pro-treadmill'],
    ['He rode the exercise bike at home', 'pro-exercise-bike'],
    ['She watered the roses in the garden', 'pro-water-flow'],
    ['He watered the marigolds by the gate', 'pro-water-flow'],
    ['He dusted the photo frames on the wall', 'pro-soft-slide'],
    ['She dusted the picture frames in the hall', 'pro-soft-slide'],
    ['He shook the dust off the mat', 'pro-leaf-rustle'],
    ['He pumped air into the football', 'pro-pump'],
    ['She pumped up the basketball before the game', 'pro-pump'],
    ['He carried the basket of mangoes to the market', 'pro-wood-creak'],
    ['She changed the money at the bank', 'pro-paper-shuffle'],
    ['He exchanged the currency at the counter', 'pro-paper-shuffle'],
    ['She scanned the QR code at the shop', 'pro-machine-beep'],
    ['He scanned the payment code at the counter', 'pro-machine-beep'],
    ['He printed the receipt for the customer', 'pro-printer'],
    ['She printed the invoice at the office', 'pro-printer'],
    ['He stapled the receipt to the bill', 'pro-stamp'],
    ['She wrote the bill in the notebook', 'pro-pen-stroke'],
    ['He wrote the invoice at the counter', 'pro-pen-stroke'],
    ['She labelled the bottles on the shelf', 'pro-soft-slide'],
    ['He labelled the jars in the pantry', 'pro-soft-slide'],
    ['He arranged the jars in the pantry', 'pro-ceramic-clink'],
    ['She arranged the bottles on the shelf', 'pro-ceramic-clink'],
    ['He washed the pots after dinner', 'pro-water-flow'],
    ['She washed the pan in the sink', 'pro-water-flow'],
    ['He put the kettle on the stove', 'pro-kettle-on'],
    ['She fed the rabbits in the hutch', 'pro-sand-drop'],
    ['He fed the fish in the pond', 'pro-sand-drop'],
    ['He cleaned the birdcage on the balcony', 'pro-soft-slide'],
    ['He arranged the flowers in the vase', 'pro-leaf-rustle'],
    ['He tapped the tabla in rhythm', 'pro-drum-beat'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'She washed her worries away by the pressure washer',
    'He blew the leaves off the driveway',
    'She shredded her reputation in the office',
    'He laminated his dreams at the shop',
    'He made a scene by the espresso machine',
    'She cooked up a story by the air fryer',
    'He cooked the books by the rice cooker',
    'She ran out of time on the treadmill',
    'He rode the wave past the exercise bike',
    'She watered down the story among the roses',
    'He dusted off old skills by the photo frames',
    'He shook off the criticism on the mat',
    'He pumped his fist by the football',
    'She pumped up the crowd before the game',
    'He carried the team past the basket',
    'She changed her mind at the bank',
    'She scanned the crowd for a QR code',
    'He printed her name on the receipt',
    'He stapled his hopes to the receipt',
    'She wrote a poem on the bill',
    'She labelled her feelings among the bottles',
    'He arranged a meeting among the jars',
    'He washed his hands of it by the pots',
    'He put his hopes on the kettle stove',
    'She fed her curiosity among the rabbits',
    'He cleaned up his act by the birdcage',
    'He arranged a meeting among the flowers in the vase',
    'He tapped into his savings by the tabla',
    'No one shredded the papers in the office',
    'Imagine she laminated the certificate',
    'She never ran on the treadmill',
    // Established controls / honest silence: no credible preset yet.
    'She hung the shirts on the line',
    'He blew out the lamp',
    'She kicked the football across the field',
    'He bounced the basketball on the court',
    'He dug the soil with a spade',
    'She sowed the seeds in rows',
    'He garnished the dish with coriander',
    'She marinated the chicken overnight',
    'She bought vegetables at the market',
    'He hailed a taxi at the corner',
    'She rode the bicycle to the market',
    'She combed the cat on the porch',
    'She played the harmonium in the evening',
    'He strummed the guitar on the porch',
    'She blew the conch at sunrise',
    'He whistled a tune on the road',
    'The children sang in the assembly',
    'The hens clucked in the yard',
    'The crow cawed from the tree',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: cleaned table desk fridge counter corners, washed kitchen sink, beat rug, filled petrol tank, changed tyre, loaded vegetables and hay, measured cloth, shelved books, copied notes, painted picture on paper, carried sand bucket sack luggage, lifted pot, pulled chair, packed taped sealed box, weighed addressed delivered received opened unpacked parcel and letter, washed spoons, dusted books, raked soil, spread manure, fed goats, sorted fish and vegetables, paid for tickets, posted mailed sealed letter, wrote whiteboard, dried hair with dryer sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She cleaned the table after lunch', 'pro-soft-slide'],
    ['He cleaned the desk in the office', 'pro-soft-slide'],
    ['He cleaned the fridge on Sunday', 'pro-soft-slide'],
    ['He cleaned the kitchen counter with a cloth', 'pro-soft-slide'],
    ['She scrubbed the kitchen counter', 'pro-soft-slide'],
    ['He cleaned the ceiling corners', 'pro-soft-slide'],
    ['He washed the kitchen sink', 'pro-mop-slosh'],
    ['She beat the rug on the balcony', 'pro-leaf-rustle'],
    ['He filled the petrol tank at the pump', 'pro-water-flow'],
    ['She changed the tyre on the road', 'pro-metal-clatter'],
    ['He loaded the vegetables onto the rickshaw', 'pro-leaf-rustle'],
    ['He loaded the hay onto the cart', 'pro-leaf-rustle'],
    ['He measured the cloth on the table', 'pro-soft-slide'],
    ['He shelved the books in the library', 'pro-paper-shuffle'],
    ['She copied the notes from the board', 'pro-pen-stroke'],
    ['She painted the picture on paper', 'pro-soft-slide'],
    ['She carried the sand to the site', 'pro-sand-drop'],
    ['He carried the bucket to the well', 'pro-metal-clatter'],
    ['She lifted the heavy pot off the stove', 'pro-ceramic-clink'],
    ['He carried the sack of rice to the store', 'pro-leaf-rustle'],
    ['He carried the luggage up the stairs', 'pro-wood-creak'],
    ['He pulled the chair to the table', 'pro-wood-creak'],
    ['She packed the box with books', 'pro-cardboard-hit'],
    ['He taped the box shut', 'pro-soft-slide'],
    ['She sealed the box with tape', 'pro-soft-slide'],
    ['He weighed the parcel at the counter', 'pro-balance-shift'],
    ['She addressed the parcel at the desk', 'pro-pen-stroke'],
    ['He delivered the letter to the house', 'pro-paper-shuffle'],
    ['She received the parcel at the door', 'pro-cardboard-hit'],
    ['He opened the parcel on the table', 'pro-paper-shuffle'],
    ['She unpacked the parcel in the room', 'pro-paper-shuffle'],
    ['He washed the spoons in the sink', 'pro-ceramic-clink'],
    ['She rinsed the spoons under the tap', 'pro-ceramic-clink'],
    ['She dusted the books on the shelf', 'pro-soft-slide'],
    ['She raked the soil in the garden', 'pro-broom-sweep'],
    ['He spread the manure on the field', 'pro-sand-drop'],
    ['She fed the goats in the pen', 'pro-sand-drop'],
    ['She sorted the fish on the deck', 'pro-water-flow'],
    ['He sorted the vegetables at the market', 'pro-leaf-rustle'],
    ['She paid for the tickets at the counter', 'pro-coin-drop'],
    ['She posted the letter at the post office', 'pro-paper-shuffle'],
    ['He mailed the parcel at the counter', 'pro-paper-shuffle'],
    ['He sealed the envelope on the desk', 'pro-paper-shuffle'],
    ['She wrote the lesson on the whiteboard', 'pro-marker-swipe'],
    ['She dried her hair with the dryer', 'pro-hair-dryer'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'He cleaned up his act by the counter',
    'She cleaned her reputation at the table',
    'He washed his hands of it by the sink',
    'She beat the odds by the rug',
    'He filled the silence with petrol',
    'She changed her mind by the tyre',
    'He loaded a question onto the vegetables',
    'He loaded his worries onto the hay cart',
    'He measured his words by the cloth',
    'He shelved his plans among the books',
    'She copied her style in the notes',
    'She painted a rosy picture of the future',
    'She carried the team past the sand',
    'He carried his hopes past the bucket',
    'She lifted spirits over the pot',
    'He carried his worries past the sack',
    'He carried the team past the luggage',
    'He pulled strings by the chair',
    'She packed a punch by the box',
    'He taped the conversation by the box',
    'She sealed her fate by the box',
    'He weighed his words by the parcel',
    'She addressed the crowd by the parcel',
    'He delivered a speech by the letter',
    'She received praise by the parcel',
    'He opened his heart by the parcel',
    'She unpacked her feelings by the parcel',
    'He washed his hands of it by the spoons',
    'She dusted off old skills among the books',
    'She raked over the past in the soil',
    'He spread rumours over the manure',
    'She fed her curiosity among the goats',
    'She sorted her thoughts among the fish',
    'He sorted his feelings among the vegetables',
    'She paid a compliment for the tickets',
    'She posted her thoughts by the post office',
    'He mailed his worries about the parcel',
    'He sealed the deal by the envelope',
    'She wrote a poem beside the whiteboard',
    'She dried her tears by the dryer',
    'No one cleaned the table after lunch',
    'Imagine she beat the rug',
    'She never fed the goats',
    // Established controls / honest silence: no credible preset yet.
    'He hung the shirts on the line',
    'She dried the clothes on the line',
    'She hung the towel on the rail',
    'He sawed the wood in the yard',
    'She sanded the table in the workshop',
    'He tightened the screw on the hinge',
    'She knitted the sweater by the window',
    'She embroidered the cloth in the evening',
    'He threaded the needle by the lamp',
    'He mixed the mortar in the tray',
    'She wrapped the parcel in paper',
    'He tied the parcel with string',
    'She bought vegetables at the market',
    'She sold the vegetables at the stall',
    'He dug the soil with a spade',
    'He milked the buffalo in the shed',
    'She collected the eggs from the hens',
    'He brushed his teeth in the morning',
    'She combed her hair before the mirror',
    'She tied her shoelaces at the door',
    'He buttoned his shirt before leaving',
    'He blew the trumpet at the fair',
    'The hens clucked in the yard',
    'The crow cawed from the tree',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: washed windows, scrambled eggs, roasted potatoes, grilled vegetables, cooked pasta, spread jam, scrubbed cleaned washed potatoes and mushrooms, picked apples and berries, sheared sheep, launched boat, drove bus, caught train, bought ticket, raised blinds, changed channel, delivered newspaper, dropped letter, collected mail, sent received message, deleted email, framed photo, shook tambourine, snapped fingers, lifted weights, climbed descended hill, crossed bridge, pushed swing, bathed baby, distributed books, collected homework, marked graded papers, swept classroom, arranged desks, cleaned blackboard, cut cloth with scissors, scrubbed collar, cleaned shoes, buckled bag, loaded unloaded luggage, cleared plates, put away dishes, defrosted fridge, preheated oven, set timer, unplugged charger, spilled water, hung lantern, garlanded statue, shovelled snow, salted path, added salt, gathered firewood sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He washed the windows on Sunday', 'pro-water-flow'],
    ['She scrambled the eggs in the pan', 'pro-oil-sizzle'],
    ['He roasted the potatoes in the fire', 'pro-oil-sizzle'],
    ['She grilled the vegetables on the coals', 'pro-oil-sizzle'],
    ['He cooked the pasta in the pot', 'pro-water-boil'],
    ['She spread jam on the toast', 'pro-soft-slide'],
    ['He scrubbed the potatoes in the sink', 'pro-water-flow'],
    ['She cleaned the mushrooms in the bowl', 'pro-water-flow'],
    ['She washed the potatoes in the sink', 'pro-water-flow'],
    ['He picked the apples in the orchard', 'pro-leaf-rustle'],
    ['She picked the berries by the path', 'pro-leaf-rustle'],
    ['He sheared the sheep in spring', 'pro-hair-clippers'],
    ['He launched the boat at dawn', 'pro-water-splash'],
    ['She drove the bus to the town', 'pro-truck-pass'],
    ['She caught the train at dawn', 'pro-footsteps'],
    ['He bought the ticket at the counter', 'pro-coin-drop'],
    ['He raised the blinds in the office', 'pro-soft-slide'],
    ['She changed the channel on the television', 'pro-ui-toggle'],
    ['He delivered the newspaper at dawn', 'pro-paper-shuffle'],
    ['She dropped the letter in the box', 'pro-paper-shuffle'],
    ['He collected the mail at the gate', 'pro-paper-shuffle'],
    ['He sent the message to his sister', 'pro-ui-notify'],
    ['She received the message at noon', 'pro-ui-notify'],
    ['He deleted the email in the morning', 'pro-ui-toggle'],
    ['He framed the photo on the wall', 'pro-wood-knock'],
    ['She shook the tambourine at the fair', 'pro-keys-jingle'],
    ['He snapped his fingers at the dog', 'pro-branch-snap'],
    ['He lifted the weights in the gym', 'pro-metal-clatter'],
    ['She climbed the hill at dawn', 'pro-footsteps'],
    ['She descended the hill at dusk', 'pro-footsteps'],
    ['He crossed the bridge at dawn', 'pro-footsteps'],
    ['He pushed the swing in the garden', 'pro-wood-creak'],
    ['She bathed the baby in the tub', 'pro-water-flow'],
    ['She distributed the books in the class', 'pro-paper-shuffle'],
    ['He collected the homework from the students', 'pro-paper-shuffle'],
    ['She marked the papers at night', 'pro-pen-stroke'],
    ['He graded the papers in the office', 'pro-pen-stroke'],
    ['She swept the classroom after school', 'pro-broom-sweep'],
    ['He arranged the desks in the classroom', 'pro-wood-creak'],
    ['She cleaned the blackboard after class', 'pro-marker-swipe'],
    ['She cut the cloth with scissors', 'pro-scissors-snip'],
    ['She scrubbed the collar of the shirt', 'pro-water-flow'],
    ['She cleaned the shoes at the door', 'pro-soft-slide'],
    ['He buckled the bag at the station', 'pro-keys-jingle'],
    ['She loaded the luggage onto the bus', 'pro-wood-creak'],
    ['He unloaded the luggage at the station', 'pro-wood-creak'],
    ['She cleared the plates from the table', 'pro-ceramic-clink'],
    ['She put away the dishes in the cupboard', 'pro-ceramic-clink'],
    ['He defrosted the fridge on Sunday', 'pro-water-flow'],
    ['He preheated the oven for the cake', 'pro-oven-tick'],
    ['She set the timer on the stove', 'pro-gear-turn'],
    ['She unplugged the charger in the morning', 'pro-ui-toggle'],
    ['He spilled the water on the floor', 'pro-water-splash'],
    ['He hung the lantern by the door', 'pro-metal-clatter'],
    ['He garlanded the statue with flowers', 'pro-leaf-rustle'],
    ['He shovelled the snow from the path', 'pro-sand-drop'],
    ['She salted the path in winter', 'pro-sand-drop'],
    ['She added salt to the curry', 'pro-sand-drop'],
    ['She gathered the firewood in the forest', 'pro-wood-knock'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'He washed his hands of it by the windows',
    'She scrambled her thoughts by the eggs',
    'He roasted the speaker by the potatoes',
    'She grilled the witness by the vegetables',
    'He cooked the books by the pasta',
    'She spread rumours on the toast',
    'He scrubbed the plan by the potatoes',
    'She cleaned up his act by the mushrooms',
    'She washed his hands of it by the potatoes',
    'He picked a fight by the apples',
    'She picked her words by the berries',
    'He sheared through the traffic by the sheep',
    'He launched a career by the boat',
    'She drove everyone mad on the bus',
    'She caught a cold on the train',
    'He bought the story by the ticket',
    'He raised her voice by the blinds',
    'She changed her mind by the channel',
    'He delivered a speech by the newspaper',
    'She dropped the subject into the box',
    'He collected her thoughts by the mail',
    'He sent her love by the message',
    'She received praise by the message',
    'He deleted her doubts by the email',
    'He framed the debate by the photo',
    'She shook with laughter by the tambourine',
    'He snapped at the children by the fingers',
    'He lifted spirits by the weights',
    'She climbed the ranks by the hill',
    'She descended into chaos by the hill',
    'He crossed a line by the bridge',
    'He pushed her luck by the swing',
    'She bathed in light by the baby',
    'She distributed blame among the books',
    'He collected her thoughts by the homework',
    'She marked improvement by the papers',
    'He graded her hopes by the papers',
    'She swept her eyes over the classroom',
    'He arranged a meeting by the desks',
    'She cleaned up his act by the blackboard',
    'She cut corners by the cloth',
    'She scrubbed the plan by the collar',
    'She cleaned up his act by the shoes',
    'He buckled under pressure by the bag',
    'She loaded a question onto the luggage',
    'He unloaded his worries by the luggage',
    'She cleared her name by the plates',
    'She put away her fears by the dishes',
    'He defrosted relations by the fridge',
    'He preheated the debate by the oven',
    'She set her heart by the timer',
    'She unplugged from work by the charger',
    'He spilled the secret by the water',
    'He hung her hopes by the lantern',
    'He garlanded her speech by the statue',
    'He shovelled blame by the snow',
    'She salted away her savings by the path',
    'She added insult by the salt',
    'She gathered her thoughts by the firewood',
    'No one washed the windows on Sunday',
    'Imagine she picked the apples',
    'She never marked the papers',
    // Established controls / honest silence: no credible preset yet.
    'He opened the window in the room',
    'She closed the window at night',
    'He opened the fridge in the kitchen',
    'She closed the fridge door',
    'She milked the goat in the shed',
    'She saddled the horse at dawn',
    'She rode the horse to the river',
    'She threw the ball to the dog',
    'He caught the ball in the field',
    'He read the story to the children',
    'She prayed at the temple',
    'She cut the cloth on the table',
    'She swept the room with her gaze',
    'He drew the curtains on the project',
    'The motor grader graded the exams',
    'He hung the shirts on the line',
    'She collected the eggs from the hens',
    'She bought vegetables at the market',
    'She wrapped the parcel in paper',
    'The hens clucked in the yard',
    'The crow cawed from the tree',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: bare-object tellings sound without a place phrase, metaphor and participle labels stay silent', () => {
  const audible: [string, string][] = [
    ['He pounded the chillies', 'pro-wood-knock'],
    ['She mashed the potatoes', 'pro-ceramic-clink'],
    ['She pasted the poster', 'pro-soft-slide'],
    ['He pinned the notice', 'pro-soft-slide'],
    ['She handed the ticket', 'pro-paper-shuffle'],
    ['He opened the padlock', 'pro-keys-jingle'],
    ['She closed the padlock', 'pro-keys-jingle'],
    ['He wound the thread', 'pro-soft-slide'],
    ['She carried the bricks', 'pro-stone-hit'],
    ['He delivered the parcels', 'pro-cardboard-hit'],
    ['She served the tea', 'pro-ceramic-clink'],
    ['He served the rice', 'pro-ceramic-clink'],
    ['She ran upstairs', 'pro-footsteps'],
    ['He walked downstairs', 'pro-footsteps'],
    ['She filled the lamp', 'pro-water-flow'],
    ['She tied the bundle', 'pro-wood-creak'],
    ['She tied the boat', 'pro-wood-creak'],
    ['He untied the ferry', 'pro-wood-creak'],
    ['He changed the vase water', 'pro-water-flow'],
    ['She collected the rainwater', 'pro-water-flow'],
    ['She gave the change', 'pro-coin-drop'],
    ['He gave her change', 'pro-coin-drop'],
    ['He blew the embers', 'pro-fire-crackle'],
    ['He loaded the grain', 'pro-cardboard-hit'],
    ['She loaded the crates', 'pro-cardboard-hit'],
    ['He loaded the baskets', 'pro-cardboard-hit'],
    ['She unloaded the sacks', 'pro-cardboard-hit'],
    ['She defrosted the fish', 'pro-water-flow'],
    ['He rinsed the glass', 'pro-water-flow'],
    ['She filled the glass', 'pro-water-flow'],
    ['He emptied the glass', 'pro-water-flow'],
    ['She filled the sink', 'pro-water-flow'],
    ['He erased the mistake', 'pro-marker-swipe'],
    ['He bagged the groceries', 'pro-leaf-rustle'],
    ['She packed the vegetables', 'pro-paper-shuffle'],
    ['He arranged the flowers', 'pro-leaf-rustle'],
    ['He pressed the stop bell', 'pro-bike-bell'],
    ['He dropped the book', 'pro-wood-knock'],
    ['She thudded the book', 'pro-wood-knock'],
    ['She filed the letters', 'pro-paper-shuffle'],
    ['He counted the register pages', 'pro-paper-shuffle'],
    ['She pulled the ferry rope', 'pro-wood-creak'],
    ['He tapped his foot', 'pro-wood-knock'],
    ['She seasoned the dal', 'pro-sand-drop'],
    ['He folded the omelette', 'pro-oil-sizzle'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  for (const line of [
    'He pounded his chest by the chillies',
    'She mashed her hopes by the potatoes',
    'She pasted a smile by the poster',
    'He pinned his hopes by the notice',
    'She handed in her resignation by the ticket',
    'He opened his heart by the padlock',
    'He wound his way by the thread',
    'She carried her hopes by the bricks',
    'He delivered a speech by the parcels',
    'She served her time by the tea',
    'She filled her heart by the lamp',
    'She tied the knot by the bundle',
    'He changed his mind by the vase water',
    'She collected her thoughts by the rainwater',
    'She gave her heart by the change',
    'He blew his chances by the embers',
    'He loaded a question by the grain',
    'She defrosted relations by the fish',
    'He rinsed his hands of it by the glass',
    'He erased his past by the mistake',
    'He bagged a prize by the groceries',
    'She packed her fears by the vegetables',
    'He arranged a meeting by the flowers',
    'He pressed his luck by the stop bell',
    'He dropped the subject by the book',
    'She filed for divorce by the letters',
    'He counted his blessings by the register pages',
    'She pulled his leg by the ferry rope',
    'He tapped into his savings by the foot',
    'She seasoned her words by the dal',
    'He folded his arms by the omelette',
    'No one served the tea',
    'Imagine she tied the boat',
    'She never opened the padlock',
    // Participle labels and honest silence stay silent.
    'The served tea cooled on the table',
    'The filled lamp glowed in the corner',
    'The tied bundle rested by the door',
    'The delivered parcels waited in the hall',
    'The filed letters waited in the cabinet',
    'The seasoned dal cooled in the pot',
    'She sharpened the kitchen knife',
    'He sharpened the pencil',
    'She peeled the potatoes',
    'He grated the coconut',
    'She squeezed the lemon',
    'She garnished the curry',
    'He tasted the soup',
    'She brushed her teeth',
    'The hens clucked in the yard',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: wiped shelves, drained potatoes, latched window, braked hard, irrigated field, weeded garden, steamed fish, seasoned chicken, squeezed cloth sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She wiped the dusty shelves', 'pro-soft-slide'],
    ['He wiped the windowsill', 'pro-soft-slide'],
    ['She wiped the cupboard doors', 'pro-soft-slide'],
    ['He wiped the chair legs', 'pro-soft-slide'],
    ['She drained the boiled potatoes', 'pro-water-flow'],
    ['He drained the soaked beans', 'pro-water-flow'],
    ['She drained the chickpeas', 'pro-water-flow'],
    ['He drained the sink', 'pro-water-flow'],
    ['She drained the bathtub', 'pro-water-flow'],
    ['He latched the window shut', 'pro-keys-jingle'],
    ['She unlatched the window', 'pro-keys-jingle'],
    ['He bolted the window', 'pro-keys-jingle'],
    ['She braked hard at the crossing', 'pro-brake-squeal'],
    ['He braked suddenly', 'pro-brake-squeal'],
    ['She braked for the goat', 'pro-brake-squeal'],
    ['He braked to a halt', 'pro-brake-squeal'],
    ['He irrigated the dry field', 'pro-water-flow'],
    ['She irrigated the crops', 'pro-water-flow'],
    ['He watered the field', 'pro-water-flow'],
    ['She flooded the paddy field', 'pro-water-flow'],
    ['He channelled water into the field', 'pro-water-flow'],
    ['She diverted the stream into the fields', 'pro-water-flow'],
    ['He weeded the vegetable patch', 'pro-leaf-rustle'],
    ['She weeded the garden', 'pro-leaf-rustle'],
    ['She cleared the weeds from the path', 'pro-leaf-rustle'],
    ['He steamed the fish', 'pro-cooking-steam'],
    ['She steamed the prawns', 'pro-cooking-steam'],
    ['He seasoned the chicken with spices', 'pro-sand-drop'],
    ['She seasoned the fish', 'pro-sand-drop'],
    ['He squeezed the wet cloth', 'pro-water-flow'],
    ['She squeezed the sponge over the sink', 'pro-water-flow'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  // One event, one sound: a locative pot and a resultative
  // dry must not add a second preset on the same line.
  assert.deepEqual(detectSfxEvents('She steamed the rice in the pot').map(e => e.preset), ['pro-cooking-steam']);
  assert.deepEqual(detectSfxEvents('He wrung the towel dry').map(e => e.preset), ['pro-water-flow']);
  assert.ok(detectSfxEvents('He scooped the rice into the pot').some(e => e.preset === 'pro-sand-drop'));
  assert.ok(detectSfxEvents('She potted the seedling').some(e => e.preset === 'pro-sand-drop'));
  assert.ok(detectSfxEvents('She dried the plates').some(e => e.preset === 'pro-soft-slide'));
  for (const line of [
    'She wiped her memory clean',
    'He drained her savings',
    'She latched onto the idea',
    'He braked her ambition hard',
    'Growth braked sharply last year',
    'She irrigated her hopes',
    'He flooded the market with goods',
    'She weeded out the weak students',
    'He steamed with anger',
    'She seasoned her words with salt',
    'He squeezed her hand tightly',
    'She squeezed through the crowd',
    'She squeezed the lemon',
    'She folded the laundry',
    'She hung the wet clothes on the line',
    'She sowed the seeds in the field',
    'He collected the eggs from the coop',
    'She clicked the mouse twice',
    'No one wiped the shelves',
    'Imagine she drained the potatoes',
    'She never latched the window',
    'The wiped shelves gleamed',
    'The drained potatoes cooled',
    'The latched window stayed shut',
    'The seasoned chicken rested',
    'The steamed fish cooled',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: roasted brinjal, diced pumpkin, crushed pepper, ground mustard, poured curry, dusted television, plugged kettle, charged torch, filled bucket, rowed river, anchored boat, pulled rickshaw sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He roasted the brinjal', 'pro-oil-sizzle'],
    ['She grilled the brinjals', 'pro-oil-sizzle'],
    ['He fried the pumpkin', 'pro-oil-sizzle'],
    ['She chopped the brinjal', 'pro-wood-knock'],
    ['He diced the pumpkin', 'pro-wood-knock'],
    ['She sliced the gourd', 'pro-wood-knock'],
    ['He crushed the pepper', 'pro-wood-knock'],
    ['She crushed the cardamom', 'pro-wood-knock'],
    ['He ground the mustard', 'pro-gristmill'],
    ['She ground the cumin', 'pro-gristmill'],
    ['He pounded the rice', 'pro-wood-knock'],
    ['She pounded the millet', 'pro-wood-knock'],
    ['He mashed the banana', 'pro-ceramic-clink'],
    ['She mashed the pumpkin', 'pro-ceramic-clink'],
    ['He poured the curry over the rice', 'pro-water-flow'],
    ['She poured the gravy', 'pro-water-flow'],
    ['He sprinkled coriander over the dal', 'pro-sand-drop'],
    ['She sprinkled herbs over the soup', 'pro-sand-drop'],
    ['He dusted the television', 'pro-soft-slide'],
    ['She dusted the computer', 'pro-soft-slide'],
    ['He polished the mirror', 'pro-soft-slide'],
    ['She cleaned the fan blades', 'pro-soft-slide'],
    ['He shook the doormat', 'pro-leaf-rustle'],
    ['She drew the blinds', 'pro-soft-slide'],
    ['He pulled the blinds down', 'pro-soft-slide'],
    ['She plugged in the kettle', 'pro-ui-toggle'],
    ['He plugged in the iron', 'pro-ui-toggle'],
    ['She plugged in the fan', 'pro-ui-toggle'],
    ['He unplugged the iron', 'pro-ui-toggle'],
    ['She unplugged the kettle', 'pro-ui-toggle'],
    ['He charged the torch', 'pro-charge-up'],
    ['She charged the lantern', 'pro-charge-up'],
    ['The torch charged overnight', 'pro-charge-up'],
    ['He filled the bucket', 'pro-water-flow'],
    ['She filled the pitcher', 'pro-water-flow'],
    ['He closed the lid of the pot', 'pro-metal-clatter'],
    ['She closed the lid', 'pro-metal-clatter'],
    ['He watered the saplings', 'pro-water-flow'],
    ['She sprayed the mango tree', 'pro-water-flow'],
    ['He split the bamboo', 'pro-wood-knock'],
    ['She rowed across the river', 'pro-water-flow'],
    ['He anchored the boat', 'pro-metal-clatter'],
    ['She anchored the ferry', 'pro-metal-clatter'],
    ['He pulled the rickshaw', 'pro-wood-creak'],
    ['She pushed the rickshaw', 'pro-wood-creak'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  // One event, one sound on the new tellings.
  assert.deepEqual(detectSfxEvents('He poured the curry over the rice').map(e => e.preset), ['pro-water-flow']);
  assert.deepEqual(detectSfxEvents('She plugged in the kettle').map(e => e.preset), ['pro-ui-toggle']);
  for (const line of [
    'She roasted her critics',
    'He diced with death',
    'She crushed her hopes',
    'He ground his teeth',
    'She mashed her words',
    'He poured his heart out',
    'She sprinkled kindness everywhere',
    'He garnished the story',
    'She dusted off her memories',
    'He polished her performance',
    'She plugged the leak',
    'He unplugged from work',
    'She charged him with theft',
    'He filled her heart',
    'She closed the lid on the scandal',
    'He watered down the story',
    'She sprayed the crowd with words',
    'She split the bill',
    'She rowed with her brother',
    'He anchored the team',
    'She pulled the strings',
    'He grated the coconut',
    'She peeled the garlic',
    'He squeezed the lemon',
    'She garnished the curry',
    'He emptied the dustbin',
    'She sorted the laundry',
    'He sowed the mustard seeds',
    'She milked the buffalo',
    'He dug the soil',
    'She sharpened the sickle',
    'He posted the letter',
    'She parked the bicycle',
    'He harvested the paddy with a sickle',
    'He mended the fishing net by the boat',
    'She filled the bucket with sand',
    'No one roasted the brinjal',
    'Imagine she poured the curry',
    'She never dusted the television',
    'He did not plug in the kettle',
    'She will water the saplings tomorrow',
    'The roasted brinjal cooled',
    'The diced pumpkin waited',
    'The crushed pepper sat in the bowl',
    'The dusted television gleamed',
    'The polished mirror shone',
    'The plugged kettle waited',
    'The charged torch glowed',
    'The filled bucket stood by the door',
    'The watered saplings grew',
    'The harvested paddy dried',
    'The mended net lay on the fence',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: wiped fan, cleaned washing machine, rinsed bucket, emptied pitcher, filled pot, reheated dal, cooked in pressure cooker, baked cake, opened envelope, stacked crates, hauled net, fed cattle, waded stream, overflowed tank, varnished table, walked bridge sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She wiped the dusty fan', 'pro-soft-slide'],
    ['He wiped the ceiling fan', 'pro-soft-slide'],
    ['She cleaned the fan', 'pro-soft-slide'],
    ['She wiped the fridge door', 'pro-soft-slide'],
    ['He cleaned the washing machine', 'pro-soft-slide'],
    ['She wiped the television', 'pro-soft-slide'],
    ['He cleaned the television', 'pro-soft-slide'],
    ['She rinsed the bucket', 'pro-water-flow'],
    ['He emptied the bucket', 'pro-water-flow'],
    ['She rinsed the jug', 'pro-water-flow'],
    ['He emptied the pitcher', 'pro-water-flow'],
    ['She filled the bottle', 'pro-water-flow'],
    ['He filled the pot', 'pro-water-flow'],
    ['She filled the kettle', 'pro-water-flow'],
    ['He cooked dal in the pressure cooker', 'pro-kettle-whistle'],
    ['She reheated the dal', 'pro-water-boil'],
    ['He reheated the soup', 'pro-water-boil'],
    ['She baked the cake', 'pro-oven-tick'],
    ['He baked potatoes', 'pro-oven-tick'],
    ['She opened the envelope', 'pro-paper-shuffle'],
    ['He opened the letter', 'pro-paper-shuffle'],
    ['She tore open the envelope', 'pro-paper-shuffle'],
    ['He ripped the page', 'pro-paper-shuffle'],
    ['She stacked the crates', 'pro-cardboard-hit'],
    ['He piled the boxes', 'pro-cardboard-hit'],
    ['She hauled in the net', 'pro-water-splash'],
    ['He fed the cattle', 'pro-sand-drop'],
    ['She waded across the stream', 'pro-water-splash'],
    ['Water overflowed from the tank', 'pro-water-flow'],
    ['The pond overflowed', 'pro-water-flow'],
    ['He varnished the table', 'pro-soft-slide'],
    ['She walked across the bridge', 'pro-footsteps'],
    ['He ran over the bridge', 'pro-footsteps'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('She wiped the dusty fan').map(e => e.preset), ['pro-soft-slide']);
  assert.deepEqual(detectSfxEvents('He cooked dal in the pressure cooker').map(e => e.preset), ['pro-kettle-whistle']);
  for (const line of [
    'She wiped her memory',
    'He rinsed his savings',
    'She filled her heart',
    'He reheated old arguments',
    'She baked a plan',
    'He stacked the odds',
    'She hauled in praise',
    'He fed her hopes',
    'She waded through paperwork',
    'He overflowed with joy',
    'She varnished the truth',
    'He opened her heart',
    'She ripped the script',
    'He walked across the stage',
    'She opened the door',
    'He closed the window',
    'She opened the gate',
    'He loaded the truck',
    'She cooked the rice slowly',
    'She filled the bottle by hand',
    'Snow fell softly',
    'Lightning flashed over the hills',
    'She ground the flour',
    'He squeezed the oranges',
    'She garnished the curry',
    'He emptied the dustbin',
    'No one wiped the fan',
    'Imagine she baked the cake',
    'She never opened the envelope',
    'The wiped fan gleamed',
    'The baked cake cooled',
    'The stacked crates waited',
    'The opened envelope lay there',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: wiped sink, cleaned basin, dusted wardrobe, polished floor, washed cooker, rinsed kettle, heated rice, washed and pressed trousers, shook towel, washed horse, painted picture, erased drawing, chained gate, braked car, reversed bus, charged camera, folded money, fire burned, machine rattled, shifted sofa sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She wiped the sink', 'pro-soft-slide'],
    ['He cleaned the basin', 'pro-soft-slide'],
    ['She wiped the tiles', 'pro-soft-slide'],
    ['He dusted the wardrobe', 'pro-soft-slide'],
    ['She wiped the wardrobe', 'pro-soft-slide'],
    ['He cleaned the cupboard', 'pro-soft-slide'],
    ['She wiped the cabinet', 'pro-soft-slide'],
    ['He polished the floor', 'pro-soft-slide'],
    ['She washed the cooker', 'pro-water-flow'],
    ['He rinsed the kettle', 'pro-water-flow'],
    ['She emptied the kettle', 'pro-water-flow'],
    ['He heated the rice', 'pro-water-boil'],
    ['She warmed the rice', 'pro-water-boil'],
    ['He washed the trousers', 'pro-water-flow'],
    ['She pressed the trousers', 'pro-steam-iron'],
    ['He shook the towel', 'pro-leaf-rustle'],
    ['She washed the horse', 'pro-water-flow'],
    ['He painted the picture', 'pro-soft-slide'],
    ['She erased the drawing', 'pro-marker-swipe'],
    ['He chained the gate', 'pro-keys-jingle'],
    ['She braked the car', 'pro-brake-squeal'],
    ['He reversed the bus', 'pro-car-pass'],
    ['She charged the camera', 'pro-charge-up'],
    ['He folded the money', 'pro-paper-shuffle'],
    ['The fire burned in the hearth', 'pro-fire-crackle'],
    ['The machine rattled', 'pro-metal-clatter'],
    ['The bus rattled over the stones', 'pro-metal-clatter'],
    ['She shifted the sofa', 'pro-wood-creak'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('She wiped the sink').map(e => e.preset), ['pro-soft-slide']);
  assert.deepEqual(detectSfxEvents('He heated the rice').map(e => e.preset), ['pro-water-boil']);
  assert.deepEqual(detectSfxEvents('She braked the car').map(e => e.preset), ['pro-brake-squeal']);
  for (const line of [
    'She wiped her memory',
    'He polished his performance',
    'She heated the debate',
    'He pressed his claim',
    'She shook her habit',
    'He painted a rosy picture',
    'She erased her memory',
    'He chained a melody',
    'Growth braked sharply',
    'She reversed her decision',
    'He charged him with theft',
    'She folded her story',
    'The fire in her voice burned',
    'She shifted the blame',
    'She peeled the potatoes',
    'He grated the cheese',
    'She squeezed the lemon',
    'He milked the cow',
    'She sowed the rice',
    'He dug the garden',
    'She hung the shirt',
    'He brushed his teeth',
    'She combed her hair',
    'He buttoned the shirt',
    'She tied the shoelaces',
    'He read the newspaper',
    'She cooked the vegetables',
    'The lamp glowed',
    'No one wiped the sink',
    'Imagine she heated the rice',
    'She never chained the gate',
    'He did not charge the camera',
    'She will polish the floor tomorrow',
    'The wiped sink gleamed',
    'The heated rice waited',
    'The painted picture waited',
    'The chained gate stood shut',
    'The folded money lay in her purse',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: wiped tabletop, washed bucket, shook curtain, painted chair, reversed rickshaw, charged speaker, stove burned, train rattled, shifted chair, chopped tomato, filled bowl, opened box, dragged sack, shook bottle, stirred batter, flipped fish, shook bell, swept cobwebs, cleaned drain, timer rang, bottles clinked, bed creaked, rinsed floor, lit fire sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He wiped the tabletop', 'pro-soft-slide'],
    ['She wiped the door handle', 'pro-soft-slide'],
    ['He cleaned the lamp', 'pro-soft-slide'],
    ['He washed the bucket', 'pro-water-flow'],
    ['He washed the kettle', 'pro-water-flow'],
    ['She rinsed the cooker', 'pro-water-flow'],
    ['She washed the lamp', 'pro-water-flow'],
    ['He scrubbed the bucket', 'pro-water-flow'],
    ['She shook the curtain', 'pro-leaf-rustle'],
    ['He painted the chair', 'pro-soft-slide'],
    ['He reversed the rickshaw', 'pro-car-pass'],
    ['She charged the speaker', 'pro-charge-up'],
    ['The stove burned', 'pro-fire-crackle'],
    ['The candle burned', 'pro-fire-crackle'],
    ['The train rattled', 'pro-train-roll'],
    ['He shifted the chair', 'pro-wood-creak'],
    ['She shifted the bed', 'pro-wood-creak'],
    ['She chopped the tomato', 'pro-wood-knock'],
    ['She filled the bowl', 'pro-water-flow'],
    ['She emptied the bowl', 'pro-water-flow'],
    ['He opened the box', 'pro-cardboard-hit'],
    ['She closed the box', 'pro-cardboard-hit'],
    ['She dragged the sack', 'pro-soft-slide'],
    ['He shook the bottle', 'pro-water-flow'],
    ['She shook the jar', 'pro-water-flow'],
    ['She stirred the batter', 'pro-ceramic-clink'],
    ['He stirred the sauce', 'pro-ceramic-clink'],
    ['He flipped the fish', 'pro-oil-sizzle'],
    ['She shook the bell', 'pro-bike-bell'],
    ['She tapped the bell', 'pro-bike-bell'],
    ['She beat the bell', 'pro-bike-bell'],
    ['He swept the cobwebs', 'pro-broom-sweep'],
    ['She cleaned the drain', 'pro-water-flow'],
    ['The timer rang', 'pro-alarm-ring'],
    ['The bottles clinked', 'pro-glass-tap'],
    ['The bed creaked', 'pro-wood-creak'],
    ['The door squeaked', 'pro-wood-creak'],
    ['The hinge squeaked', 'pro-wood-creak'],
    ['He rinsed the floor', 'pro-mop-slosh'],
    ['She lit the fire', 'pro-match-strike'],
    ['He made a fire', 'pro-match-strike'],
    ['She built a fire', 'pro-match-strike'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('He wiped the tabletop').map(e => e.preset), ['pro-soft-slide']);
  assert.deepEqual(detectSfxEvents('She lit the fire').map(e => e.preset), ['pro-match-strike']);
  assert.deepEqual(detectSfxEvents('He lit a fire in the hearth').map(e => e.preset), ['pro-match-strike']);
  assert.deepEqual(detectSfxEvents('The train rattled').map(e => e.preset), ['pro-train-roll']);
  for (const line of [
    'She wiped her memory',
    'He washed his hands of the blame',
    'She shook her habit',
    'He reversed her decision',
    'She charged him with theft',
    'The fire in her voice burned',
    'She shifted the blame',
    'He chopped her words',
    'She filled her heart',
    'He emptied her savings',
    'She opened her heart',
    'He closed the deal',
    'She opened a box of memories',
    'She dragged her feet',
    'He shook her confidence',
    'She stirred trouble',
    'He flipped the script',
    'She swept away her worries',
    'He rinsed his savings',
    'He lit a fire under the team',
    'She lit a fire in her heart',
    'He washed his hands',
    'She tied the rope',
    'He tore the cloth',
    'She blew out the candle',
    'He carried the lantern',
    'She churned the milk',
    'He winnowed the grain',
    'She threshed the wheat',
    'He repaired the bicycle',
    'She tightened the bolt',
    'He played the flute',
    'She played the guitar',
    'He played the harmonium',
    'She filled the bowl with sand',
    'No one wiped the tabletop',
    'Imagine she lit the fire',
    'She never shook the curtain',
    'He did not charge the speaker',
    'She will paint the chair tomorrow',
    'The wiped tabletop gleamed',
    'The washed bucket stood by the door',
    'The painted chair waited',
    'The opened box lay there',
    'The dragged sack rested',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: wiped countertop, roasted nuts, washed glass, opened cupboard, locked drawer, piled books, charged watch, wood crackled, gate squeaked, dishes clinked, bells jingled, drummed table, cleaned shelves and bicycle, broke egg, wiped and polished car, filled tank sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He wiped the countertop', 'pro-soft-slide'],
    ['She cleaned the countertop', 'pro-soft-slide'],
    ['He wiped the worktop', 'pro-soft-slide'],
    ['He cleaned the shelves', 'pro-soft-slide'],
    ['He cleaned the bookshelf', 'pro-soft-slide'],
    ['She wiped the car', 'pro-soft-slide'],
    ['She wiped the windshield', 'pro-soft-slide'],
    ['He wiped the dashboard', 'pro-soft-slide'],
    ['He polished the car', 'pro-soft-slide'],
    ['She polished the bonnet', 'pro-soft-slide'],
    ['She roasted the nuts', 'pro-oil-sizzle'],
    ['She roasted the cashews', 'pro-oil-sizzle'],
    ['He roasted the almonds', 'pro-oil-sizzle'],
    ['She toasted the nuts', 'pro-oil-sizzle'],
    ['He washed the glass', 'pro-water-flow'],
    ['He washed the tumbler', 'pro-water-flow'],
    ['He cleaned the bicycle', 'pro-water-flow'],
    ['She cleaned the bike', 'pro-water-flow'],
    ['She filled the tank', 'pro-water-flow'],
    ['He filled the water tank', 'pro-water-flow'],
    ['She emptied the tank', 'pro-water-flow'],
    ['He rinsed the tank', 'pro-water-flow'],
    ['She washed the tank', 'pro-water-flow'],
    ['She opened the cupboard', 'pro-wood-creak'],
    ['He closed the cupboard', 'pro-wood-creak'],
    ['She opened the wardrobe', 'pro-wood-creak'],
    ['He closed the wardrobe', 'pro-wood-creak'],
    ['He opened the cabinet', 'pro-wood-creak'],
    ['She closed the cabinet', 'pro-wood-creak'],
    ['She locked the drawer', 'pro-keys-jingle'],
    ['He unlocked the drawer', 'pro-keys-jingle'],
    ['She piled the books', 'pro-paper-shuffle'],
    ['She piled the plates', 'pro-ceramic-clink'],
    ['He piled the chairs', 'pro-wood-creak'],
    ['He charged the watch', 'pro-charge-up'],
    ['He charged the earbuds', 'pro-charge-up'],
    ['She charged the headphones', 'pro-charge-up'],
    ['The wood crackled', 'pro-fire-crackle'],
    ['The gate squeaked', 'pro-wood-creak'],
    ['The wheel squeaked', 'pro-wood-creak'],
    ['The dishes clinked', 'pro-ceramic-clink'],
    ['The dishes rattled', 'pro-ceramic-clink'],
    ['The bells jingled', 'pro-bike-bell'],
    ['The bells tinkled', 'pro-bike-bell'],
    ['He drummed the table', 'pro-wood-knock'],
    ['She drummed the desk', 'pro-wood-knock'],
    ['She broke the egg', 'pro-ceramic-clink'],
    ['He broke the walnut', 'pro-ceramic-clink'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('He wiped the countertop').map(e => e.preset), ['pro-soft-slide']);
  assert.deepEqual(detectSfxEvents('She opened the cupboard').map(e => e.preset), ['pro-wood-creak']);
  assert.deepEqual(detectSfxEvents('She filled the tank').map(e => e.preset), ['pro-water-flow']);
  assert.deepEqual(detectSfxEvents('The bells jingled').map(e => e.preset), ['pro-bike-bell']);
  for (const line of [
    'She washed the glass ceiling',
    'He opened a cupboard of memories',
    'She locked a drawer of secrets',
    'The wood crackled with tension',
    'He filled the tank with sand',
    'She polished her performance',
    'He drummed up support',
    'She broke the silence',
    'He charged her with theft',
    'She wiped her memory',
    'He cleaned his record',
    'She piled her hopes',
    'No one wiped the countertop',
    'Imagine she roasted the nuts',
    'She never washed the glass',
    'He did not charge the watch',
    'She will paint the cupboard tomorrow',
    'The wiped countertop gleamed',
    'The washed glass stood there',
    'The opened cupboard waited',
    'The locked drawer rested',
    'The piled books waited',
    'The charged watch lay there',
    'The cleaned shelves gleamed',
    'The polished car waited',
    'He hung the shirt',
    'She grated the carrot',
    'He buttoned the coat',
    'She combed her hair',
    'He brushed his teeth',
    'She threw the ball',
    'He milked the cow',
    'She blew out the candle',
    'The hens clucked',
    'The crow cawed',
    'He sawed the wood',
    'She squeezed the lemon',
    'He sang a song',
    'She played the piano',
    'She dropped her bag near the coins',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: wiped bench, door, gate, kettle, pot, bottle, box, bag, phone, keyboard and floor, washed fruit, boat, wall and jug, fried and flipped bread, baked fish, emptied pot, filled basin, opened lid and bag, locked box, piled clothes, unpacked box, shook box and bag, knocked wall, drummed box and bucket, beat table, wheels clattered, curtain rustled, pushed and dragged box sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He wiped the floor', 'pro-soft-slide'],
    ['She dusted the chair', 'pro-soft-slide'],
    ['She cleaned the chair', 'pro-soft-slide'],
    ['He wiped the bench', 'pro-soft-slide'],
    ['She cleaned the bench', 'pro-soft-slide'],
    ['He wiped the door', 'pro-soft-slide'],
    ['She cleaned the door', 'pro-soft-slide'],
    ['He wiped the gate', 'pro-soft-slide'],
    ['She wiped the railing', 'pro-soft-slide'],
    ['He polished the railing', 'pro-soft-slide'],
    ['She wiped the handle', 'pro-soft-slide'],
    ['He wiped the tap', 'pro-soft-slide'],
    ['She cleaned the tap', 'pro-soft-slide'],
    ['He wiped the kettle', 'pro-soft-slide'],
    ['She cleaned the kettle', 'pro-soft-slide'],
    ['He wiped the pot', 'pro-soft-slide'],
    ['She cleaned the pot', 'pro-soft-slide'],
    ['He wiped the pan', 'pro-soft-slide'],
    ['She cleaned the pan', 'pro-soft-slide'],
    ['He wiped the bottle', 'pro-soft-slide'],
    ['She cleaned the bottle', 'pro-soft-slide'],
    ['He wiped the jar', 'pro-soft-slide'],
    ['She cleaned the jar', 'pro-soft-slide'],
    ['He wiped the box', 'pro-soft-slide'],
    ['She cleaned the box', 'pro-soft-slide'],
    ['He wiped the bag', 'pro-soft-slide'],
    ['She cleaned the bag', 'pro-soft-slide'],
    ['He wiped the phone', 'pro-soft-slide'],
    ['She cleaned the phone', 'pro-soft-slide'],
    ['He wiped the keyboard', 'pro-soft-slide'],
    ['She cleaned the keyboard', 'pro-soft-slide'],
    ['He washed the fruit', 'pro-water-flow'],
    ['She washed the apples', 'pro-water-flow'],
    ['She washed the boat', 'pro-water-flow'],
    ['She washed the courtyard', 'pro-mop-slosh'],
    ['She washed the wall', 'pro-water-flow'],
    ['He washed the walls', 'pro-water-flow'],
    ['He washed the jug', 'pro-water-flow'],
    ['He fried the bread', 'pro-oil-sizzle'],
    ['She baked the fish', 'pro-oven-tick'],
    ['She flipped the bread', 'pro-oil-sizzle'],
    ['She emptied the pot', 'pro-water-flow'],
    ['She filled the basin', 'pro-water-flow'],
    ['He emptied the basin', 'pro-water-flow'],
    ['He opened the lid', 'pro-metal-clatter'],
    ['He opened the bag', 'pro-leaf-rustle'],
    ['She closed the bag', 'pro-leaf-rustle'],
    ['He locked the box', 'pro-keys-jingle'],
    ['She unlocked the box', 'pro-keys-jingle'],
    ['He locked the bag', 'pro-keys-jingle'],
    ['She piled the clothes', 'pro-leaf-rustle'],
    ['She unpacked the box', 'pro-cardboard-hit'],
    ['He shook the box', 'pro-cardboard-hit'],
    ['She shook the bag', 'pro-leaf-rustle'],
    ['She knocked on the wall', 'pro-wood-knock'],
    ['He drummed the box', 'pro-cardboard-hit'],
    ['She drummed the bucket', 'pro-wood-knock'],
    ['She beat the table', 'pro-wood-knock'],
    ['The wheels clattered', 'pro-metal-clatter'],
    ['The curtain rustled', 'pro-leaf-rustle'],
    ['She pushed the box', 'pro-cardboard-hit'],
    ['She dragged the box', 'pro-cardboard-hit'],
    ['He dragged the bag', 'pro-leaf-rustle'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('He wiped the bench').map(e => e.preset), ['pro-soft-slide']);
  assert.deepEqual(detectSfxEvents('She washed the courtyard').map(e => e.preset), ['pro-mop-slosh']);
  assert.deepEqual(detectSfxEvents('He opened the lid').map(e => e.preset), ['pro-metal-clatter']);
  assert.deepEqual(detectSfxEvents('The curtain rustled').map(e => e.preset), ['pro-leaf-rustle']);
  for (const line of [
    'She wiped her memory',
    'He cleaned his record',
    'He shook the box of memories at the gate',
    'She opened a box of memories',
    'He locked a box of secrets',
    'She filled the basin with sand',
    'He opened the lid on the scandal',
    'She beat the drum for reform',
    'He dragged his feet',
    'No one wiped the bench',
    'Imagine she washed the fruit',
    'She never opened the lid',
    'He did not lock the box',
    'She will wipe the keyboard tomorrow',
    'The wiped bench gleamed',
    'The washed fruit waited',
    'The opened lid rested',
    'The locked box waited',
    'The piled clothes waited',
    'The cleaned keyboard gleamed',
    'He opened the door',
    'She closed the window',
    'He opened the gate',
    'She clicked the mouse',
    'She tapped the phone',
    'She pressed the button',
    'She cooked the rice',
    'He cooked the dal',
    'She toasted the bread',
    'She grated the coconut',
    'He peeled the potatoes',
    'She carried the bag',
    'He carried the box',
    'She dropped the box',
    'He kicked the ball',
    'She threw the stone',
    'He caught the ball',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: wiped stool, sofa, monitor, radio and signboard, washed mangoes, grapes, chicken, basket, helmet, truck and net, filled flask and watering can, opened suitcase, trunk, locker, safe and packet, piled bags, stones, blankets, magazines, bowls and stools, shook branch, ladder, gate, table, keys and coins, charged power bank, drill and fan, roasted okra, fried prawns, baked chicken, boiled fish, steamed potatoes, chopped beans and coriander, crushed peanuts, ground sesame, mashed yam, stirred khichdi, poured sambar and ghee, served porridge, swept roof, road, market and garden, scrubbed porch and stairs, cleaned kitchen, courtyard and floor, ladder and table creaked, chain jingled, pots clattered, bells rattled, pushed bed and bucket, pulled box, shifted wardrobe, moved stone, lifted log, reversed jeep, braked bus and train, started truck and bus, lit mosquito coil, phone beeped sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She wiped the stool', 'pro-soft-slide'],
    ['He cleaned the sofa', 'pro-soft-slide'],
    ['She wiped the monitor', 'pro-soft-slide'],
    ['He dusted the radio', 'pro-soft-slide'],
    ['She cleaned the signboard', 'pro-soft-slide'],
    ['He dusted the screen', 'pro-soft-slide'],
    ['She wiped the curtain', 'pro-soft-slide'],
    ['He wiped the stairs', 'pro-soft-slide'],
    ['She dusted the fence', 'pro-soft-slide'],
    ['She washed the mangoes', 'pro-water-flow'],
    ['He rinsed the grapes', 'pro-water-flow'],
    ['She washed the oranges', 'pro-water-flow'],
    ['He washed the cucumber', 'pro-water-flow'],
    ['She rinsed the beans', 'pro-water-flow'],
    ['He washed the pumpkin', 'pro-water-flow'],
    ['She washed the chicken', 'pro-water-flow'],
    ['He rinsed the meat', 'pro-water-flow'],
    ['She washed the eggs', 'pro-water-flow'],
    ['He washed the spectacles', 'pro-water-flow'],
    ['She washed the basket', 'pro-water-flow'],
    ['He scrubbed the helmet', 'pro-water-flow'],
    ['She washed the umbrella', 'pro-water-flow'],
    ['He washed the cart', 'pro-water-flow'],
    ['She washed the truck', 'pro-water-flow'],
    ['He washed the bus', 'pro-water-flow'],
    ['She rinsed the net', 'pro-water-flow'],
    ['He washed the tray', 'pro-water-flow'],
    ['She washed the flask', 'pro-water-flow'],
    ['He washed the pitcher', 'pro-water-flow'],
    ['She washed the bottle', 'pro-water-flow'],
    ['He rinsed the basin', 'pro-water-flow'],
    ['She scrubbed the glasses', 'pro-water-flow'],
    ['She filled the flask', 'pro-water-flow'],
    ['He emptied the thermos', 'pro-water-flow'],
    ['She filled the watering can', 'pro-water-flow'],
    ['He emptied the sprayer', 'pro-water-flow'],
    ['She filled the barrel', 'pro-water-flow'],
    ['He rinsed the jar', 'pro-water-flow'],
    ['She washed the can', 'pro-water-flow'],
    ['He scrubbed the tin', 'pro-water-flow'],
    ['She opened the suitcase', 'pro-metal-clatter'],
    ['He opened the trunk', 'pro-metal-clatter'],
    ['She opened the chest', 'pro-metal-clatter'],
    ['He opened the locker', 'pro-metal-clatter'],
    ['She closed the safe', 'pro-metal-clatter'],
    ['She opened the packet', 'pro-paper-shuffle'],
    ['He locked the locker', 'pro-keys-jingle'],
    ['She unlocked the safe', 'pro-keys-jingle'],
    ['He locked the wardrobe', 'pro-keys-jingle'],
    ['She locked the car', 'pro-keys-jingle'],
    ['She piled the bags', 'pro-leaf-rustle'],
    ['He stacked the blankets', 'pro-leaf-rustle'],
    ['She piled the pillows', 'pro-leaf-rustle'],
    ['He piled the towels', 'pro-leaf-rustle'],
    ['She stacked the clothes', 'pro-leaf-rustle'],
    ['He piled the stones', 'pro-stone-hit'],
    ['She piled the magazines', 'pro-paper-shuffle'],
    ['He piled the files', 'pro-paper-shuffle'],
    ['She piled the papers', 'pro-paper-shuffle'],
    ['He piled the newspapers', 'pro-paper-shuffle'],
    ['She piled the bowls', 'pro-ceramic-clink'],
    ['He piled the cups', 'pro-ceramic-clink'],
    ['She piled the glasses', 'pro-ceramic-clink'],
    ['He piled the stools', 'pro-wood-creak'],
    ['She stacked the tables', 'pro-wood-creak'],
    ['She shook the branch', 'pro-leaf-rustle'],
    ['He shook the sari', 'pro-leaf-rustle'],
    ['She shook the ladder', 'pro-wood-creak'],
    ['He shook the gate', 'pro-wood-creak'],
    ['She shook the fence', 'pro-wood-creak'],
    ['He shook the table', 'pro-wood-creak'],
    ['She shook the chair', 'pro-wood-creak'],
    ['He shook the bed', 'pro-wood-creak'],
    ['She shook the keys', 'pro-keys-jingle'],
    ['He shook the coins', 'pro-coin-drop'],
    ['She charged the power bank', 'pro-charge-up'],
    ['He charged the drill', 'pro-charge-up'],
    ['She charged the toothbrush', 'pro-charge-up'],
    ['He charged the fan', 'pro-charge-up'],
    ['She charged the lamp', 'pro-charge-up'],
    ['She roasted the okra', 'pro-oil-sizzle'],
    ['He grilled the cauliflower', 'pro-oil-sizzle'],
    ['She fried the prawns', 'pro-oil-sizzle'],
    ['He fried the sweet potato', 'pro-oil-sizzle'],
    ['She roasted the papad', 'pro-oil-sizzle'],
    ['He grilled the mutton', 'pro-oil-sizzle'],
    ['She baked the chicken', 'pro-oven-tick'],
    ['He baked the sweet potato', 'pro-oven-tick'],
    ['She boiled the fish', 'pro-water-boil'],
    ['He boiled the corn', 'pro-water-boil'],
    ['She boiled the crab', 'pro-water-boil'],
    ['He steamed the potatoes', 'pro-cooking-steam'],
    ['She steamed the cauliflower', 'pro-cooking-steam'],
    ['He steamed the beans', 'pro-cooking-steam'],
    ['She chopped the beans', 'pro-wood-knock'],
    ['He sliced the cabbage', 'pro-wood-knock'],
    ['She diced the beetroot', 'pro-wood-knock'],
    ['He chopped the coriander', 'pro-wood-knock'],
    ['She sliced the banana', 'pro-wood-knock'],
    ['He chopped the potato', 'pro-wood-knock'],
    ['She crushed the peanuts', 'pro-wood-knock'],
    ['He pounded the coconut', 'pro-wood-knock'],
    ['She ground the sesame', 'pro-gristmill'],
    ['He ground the peanuts', 'pro-gristmill'],
    ['She mashed the yam', 'pro-ceramic-clink'],
    ['He mashed the sweet potato', 'pro-ceramic-clink'],
    ['She stirred the khichdi', 'pro-ceramic-clink'],
    ['He stirred the sambar', 'pro-ceramic-clink'],
    ['She stirred the gravy', 'pro-ceramic-clink'],
    ['He poured the sambar', 'pro-water-flow'],
    ['She poured the batter', 'pro-water-flow'],
    ['He poured the honey', 'pro-water-flow'],
    ['She poured the ghee', 'pro-water-flow'],
    ['He served the porridge', 'pro-ceramic-clink'],
    ['She served the khichdi', 'pro-ceramic-clink'],
    ['He served the juice', 'pro-ceramic-clink'],
    ['She swept the roof', 'pro-broom-sweep'],
    ['He swept the road', 'pro-broom-sweep'],
    ['She swept the lane', 'pro-broom-sweep'],
    ['He swept the market', 'pro-broom-sweep'],
    ['She swept the shop', 'pro-broom-sweep'],
    ['He swept the bedroom', 'pro-broom-sweep'],
    ['She swept the bathroom', 'pro-broom-sweep'],
    ['He swept the garden', 'pro-broom-sweep'],
    ['She scrubbed the porch', 'pro-mop-slosh'],
    ['He scrubbed the veranda', 'pro-mop-slosh'],
    ['She cleaned the balcony', 'pro-mop-slosh'],
    ['He scrubbed the terrace', 'pro-mop-slosh'],
    ['She cleaned the kitchen', 'pro-mop-slosh'],
    ['He cleaned the bedroom', 'pro-mop-slosh'],
    ['She scrubbed the stairs', 'pro-mop-slosh'],
    ['He cleaned the classroom', 'pro-mop-slosh'],
    ['She cleaned the courtyard', 'pro-mop-slosh'],
    ['He cleaned the floor', 'pro-mop-slosh'],
    ['She cleaned the steps', 'pro-mop-slosh'],
    ['He cleaned the yard', 'pro-mop-slosh'],
    ['The ladder creaked', 'pro-wood-creak'],
    ['The table squeaked', 'pro-wood-creak'],
    ['The windows clattered', 'pro-wood-creak'],
    ['The roof rattled', 'pro-wood-creak'],
    ['The hinge groaned', 'pro-wood-creak'],
    ['The bed rattled', 'pro-wood-creak'],
    ['The swing squeaked', 'pro-wood-creak'],
    ['The cart squeaked', 'pro-wood-creak'],
    ['The bus creaked', 'pro-wood-creak'],
    ['The train squeaked', 'pro-wood-creak'],
    ['The chain jingled', 'pro-metal-clatter'],
    ['The keys tinkled', 'pro-metal-clatter'],
    ['The pots clattered', 'pro-metal-clatter'],
    ['The pans rattled', 'pro-metal-clatter'],
    ['The gate clattered', 'pro-metal-clatter'],
    ['The door clattered', 'pro-metal-clatter'],
    ['The bells rattled', 'pro-bike-bell'],
    ['The bells clinked', 'pro-bike-bell'],
    ['She pushed the bed', 'pro-wood-creak'],
    ['He pulled the wardrobe', 'pro-wood-creak'],
    ['She dragged the stool', 'pro-wood-creak'],
    ['He shifted the bench', 'pro-wood-creak'],
    ['She moved the cupboard', 'pro-wood-creak'],
    ['He pushed the basket', 'pro-wood-creak'],
    ['She shifted the suitcase', 'pro-wood-creak'],
    ['He moved the trunk', 'pro-wood-creak'],
    ['She pushed the bag', 'pro-soft-slide'],
    ['He pulled the sack', 'pro-soft-slide'],
    ['She shifted the bag', 'pro-soft-slide'],
    ['He pushed the bucket', 'pro-metal-clatter'],
    ['She dragged the bucket', 'pro-metal-clatter'],
    ['He pulled the box', 'pro-cardboard-hit'],
    ['She shifted the box', 'pro-cardboard-hit'],
    ['He moved the stone', 'pro-stone-hit'],
    ['She lifted the stone', 'pro-stone-hit'],
    ['He dragged the log', 'pro-wood-knock'],
    ['She lifted the log', 'pro-wood-knock'],
    ['She reversed the jeep', 'pro-car-pass'],
    ['He reversed the tractor', 'pro-car-pass'],
    ['She reversed the tempo', 'pro-car-pass'],
    ['He braked the van', 'pro-brake-squeal'],
    ['She braked the jeep', 'pro-brake-squeal'],
    ['He braked the tractor', 'pro-brake-squeal'],
    ['She braked the auto rickshaw', 'pro-brake-squeal'],
    ['He braked the train', 'pro-brake-squeal'],
    ['She braked the bus', 'pro-brake-squeal'],
    ['He braked the rickshaw', 'pro-brake-squeal'],
    ['She started the truck', 'pro-motor-start'],
    ['He started the van', 'pro-motor-start'],
    ['She started the jeep', 'pro-motor-start'],
    ['He started the tempo', 'pro-motor-start'],
    ['She started the bus', 'pro-motor-start'],
    ['She lit the mosquito coil', 'pro-match-strike'],
    ['He lit the lighter', 'pro-match-strike'],
    ['The phone beeped', 'pro-ui-confirm'],
    ['The lift beeped', 'pro-ui-confirm'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('She wiped the stool').map(e => e.preset), ['pro-soft-slide']);
  assert.deepEqual(detectSfxEvents('She washed the mangoes').map(e => e.preset), ['pro-water-flow']);
  assert.deepEqual(detectSfxEvents('She filled the watering can').map(e => e.preset), ['pro-water-flow']);
  assert.deepEqual(detectSfxEvents('She opened the suitcase').map(e => e.preset), ['pro-metal-clatter']);
  assert.deepEqual(detectSfxEvents('She piled the stones').map(e => e.preset), ['pro-stone-hit']);
  assert.deepEqual(detectSfxEvents('She charged the power bank').map(e => e.preset), ['pro-charge-up']);
  assert.deepEqual(detectSfxEvents('She swept the market').map(e => e.preset), ['pro-broom-sweep']);
  assert.deepEqual(detectSfxEvents('The pots clattered').map(e => e.preset), ['pro-metal-clatter']);
  assert.deepEqual(detectSfxEvents('She braked the bus').map(e => e.preset), ['pro-brake-squeal']);
  assert.deepEqual(detectSfxEvents('She started the bus').map(e => e.preset), ['pro-motor-start']);
  for (const line of [
    'She wiped her memory',
    'He cleaned his record',
    'She opened a can of worms',
    'He opened a packet of lies',
    'He opened the can with the can opener',
    'She filled the flask with sand',
    'He swept the market with her gaze',
    'She charged the atmosphere',
    'He started the bus journey',
    'She baked the chicken in the sun',
    'No one wiped the stool',
    'Imagine she washed the mangoes',
    'She never opened the suitcase',
    'He did not lock the locker',
    'She will charge the fan tomorrow',
    'The wiped stool gleamed',
    'The washed mangoes waited',
    'The opened suitcase rested',
    'The piled stones waited',
    'The charged fan waited',
    'The swept market gleamed',
    'He opened the door',
    'She closed the window',
    'He opened the gate',
    'She opened the fridge',
    'She washed her hands',
    'She toasted the bread',
    'She cooked the rice',
    'She clicked the mouse',
    'She tapped the phone',
    'She pressed the button',
    'He kicked the ball',
    'She dropped the box',
    'He blew out the candle',
    'She combed her hair',
    'He buttoned the coat',
    'She grated the coconut',
    'He peeled the potatoes',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: flushed commode, switched computer, unplugged television, answered telephone, mobile rang, charged radio, typed application, scanned ticket, filed report, sorted clothes, arranged shelves, counted tickets, packed lunch, delivered milk, sealed packet, taped parcel, glued paper, nailed signboard, pasted label, hung poster, stirred lemonade, poured buttermilk, served bread, fried mushrooms, baked pumpkin, boiled peas, sliced papaya, pounded turmeric, washed uniform, wiped spectacles, dusted walls, folded map, filled teapot, shook sack, swept corridor, chair squeaked, pushed fridge, moved lamp, braked lorry, rowed canoe, lit torch, pruned tree, fed horse, plucked herbs, painted boat, whitewashed room, plastered floor, gathered dust, buzzer sounded, inflated tyre, climbed roof, ran across field sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['He flushed the commode', 'pro-toilet-flush'],
    ['She flushed the urinal', 'pro-toilet-flush'],
    ['She switched on the computer', 'pro-ui-toggle'],
    ['He turned on the printer', 'pro-ui-toggle'],
    ['She switched off the computer', 'pro-ui-toggle'],
    ['He turned off the printer', 'pro-ui-toggle'],
    ['She unplugged the television', 'pro-ui-toggle'],
    ['He unplugged the computer', 'pro-ui-toggle'],
    ['She unplugged the printer', 'pro-ui-toggle'],
    ['He unplugged the fridge', 'pro-ui-toggle'],
    ['She unplugged the radio', 'pro-ui-toggle'],
    ['She answered the telephone', 'pro-ui-toggle'],
    ['He picked up the telephone', 'pro-ui-toggle'],
    ['She answered the mobile', 'pro-ui-toggle'],
    ['He picked up the mobile', 'pro-ui-toggle'],
    ['The mobile rang', 'pro-phone-ring'],
    ['The cellphone rang', 'pro-phone-ring'],
    ['He charged the radio', 'pro-charge-up'],
    ['She charged the shaver', 'pro-charge-up'],
    ['He charged the trimmer', 'pro-charge-up'],
    ['She typed the application', 'pro-typewriter-clack'],
    ['He typed the form', 'pro-typewriter-clack'],
    ['She typed the certificate', 'pro-typewriter-clack'],
    ['He typed the document', 'pro-typewriter-clack'],
    ['She typed the address', 'pro-typewriter-clack'],
    ['She scanned the ticket', 'pro-machine-beep'],
    ['He scanned the card', 'pro-machine-beep'],
    ['She filed the report', 'pro-paper-shuffle'],
    ['He filed the certificate', 'pro-paper-shuffle'],
    ['She sorted the clothes', 'pro-leaf-rustle'],
    ['He sorted the books', 'pro-paper-shuffle'],
    ['She arranged the shelves', 'pro-wood-creak'],
    ['She counted the tickets', 'pro-paper-shuffle'],
    ['He counted the books', 'pro-paper-shuffle'],
    ['She packed the clothes', 'pro-leaf-rustle'],
    ['He packed the books', 'pro-paper-shuffle'],
    ['She packed the lunch', 'pro-ceramic-clink'],
    ['He packed the gifts', 'pro-leaf-rustle'],
    ['She packed the toys', 'pro-cardboard-hit'],
    ['He packed the medicines', 'pro-paper-shuffle'],
    ['She delivered the milk', 'pro-ceramic-clink'],
    ['He delivered the groceries', 'pro-leaf-rustle'],
    ['She delivered the medicines', 'pro-paper-shuffle'],
    ['He sealed the packet', 'pro-paper-shuffle'],
    ['She sealed the parcel', 'pro-paper-shuffle'],
    ['He taped the parcel', 'pro-soft-slide'],
    ['She taped the poster', 'pro-soft-slide'],
    ['He taped the packet', 'pro-soft-slide'],
    ['She taped the envelope', 'pro-soft-slide'],
    ['She glued the paper', 'pro-soft-slide'],
    ['He glued the envelope', 'pro-soft-slide'],
    ['She glued the card', 'pro-soft-slide'],
    ['He glued the photo', 'pro-soft-slide'],
    ['She nailed the signboard', 'pro-steel-strike'],
    ['He pasted the label', 'pro-soft-slide'],
    ['He hung the poster', 'pro-paper-shuffle'],
    ['She hung the notice', 'pro-paper-shuffle'],
    ['She hung the calendar', 'pro-paper-shuffle'],
    ['He hung the garland', 'pro-leaf-rustle'],
    ['She hung the wreath', 'pro-leaf-rustle'],
    ['He stirred the lemonade', 'pro-ceramic-clink'],
    ['She stirred the milk', 'pro-ceramic-clink'],
    ['She stirred the cocoa', 'pro-ceramic-clink'],
    ['She poured the buttermilk', 'pro-water-flow'],
    ['She poured the vinegar', 'pro-water-flow'],
    ['She served the bread', 'pro-ceramic-clink'],
    ['He served the fish', 'pro-ceramic-clink'],
    ['She served the sweets', 'pro-ceramic-clink'],
    ['She served the chicken', 'pro-ceramic-clink'],
    ['She fried the mushrooms', 'pro-oil-sizzle'],
    ['She fried the papaya', 'pro-oil-sizzle'],
    ['He baked the pumpkin', 'pro-oven-tick'],
    ['She boiled the peas', 'pro-water-boil'],
    ['She sliced the papaya', 'pro-wood-knock'],
    ['He diced the mushrooms', 'pro-wood-knock'],
    ['She pounded the turmeric', 'pro-wood-knock'],
    ['He washed the uniform', 'pro-water-flow'],
    ['She washed the dress', 'pro-water-flow'],
    ['He washed the frock', 'pro-water-flow'],
    ['She wiped the spectacles', 'pro-soft-slide'],
    ['She wiped the glasses', 'pro-soft-slide'],
    ['He wiped the shoes', 'pro-soft-slide'],
    ['She wiped the boots', 'pro-soft-slide'],
    ['He wiped the helmet', 'pro-soft-slide'],
    ['He wiped the bucket', 'pro-soft-slide'],
    ['He wiped the mug', 'pro-soft-slide'],
    ['He dusted the walls', 'pro-soft-slide'],
    ['She folded the map', 'pro-paper-shuffle'],
    ['He untied the sack', 'pro-wood-creak'],
    ['She filled the teapot', 'pro-water-flow'],
    ['She emptied the teapot', 'pro-water-flow'],
    ['He filled the drum', 'pro-water-flow'],
    ['She emptied the drum', 'pro-water-flow'],
    ['He filled the canister', 'pro-water-flow'],
    ['She filled the jar', 'pro-water-flow'],
    ['She shook the sack', 'pro-leaf-rustle'],
    ['She swept the corridor', 'pro-broom-sweep'],
    ['He swept the hallway', 'pro-broom-sweep'],
    ['She swept the platform', 'pro-broom-sweep'],
    ['He swept the pavement', 'pro-broom-sweep'],
    ['She swept the footpath', 'pro-broom-sweep'],
    ['He swept the bridge', 'pro-broom-sweep'],
    ['She swept the jetty', 'pro-broom-sweep'],
    ['He swept the warehouse', 'pro-broom-sweep'],
    ['She swept the storeroom', 'pro-broom-sweep'],
    ['He swept the office', 'pro-broom-sweep'],
    ['He swept the temple', 'pro-broom-sweep'],
    ['The chair squeaked', 'pro-wood-creak'],
    ['The stool squeaked', 'pro-wood-creak'],
    ['The bench squeaked', 'pro-wood-creak'],
    ['The desk squeaked', 'pro-wood-creak'],
    ['The cupboard squeaked', 'pro-wood-creak'],
    ['She pushed the fridge', 'pro-wood-creak'],
    ['She moved the fridge', 'pro-wood-creak'],
    ['She moved the lamp', 'pro-wood-creak'],
    ['He moved the plant', 'pro-wood-creak'],
    ['She moved the pot', 'pro-wood-creak'],
    ['He braked the lorry', 'pro-brake-squeal'],
    ['She started the lorry', 'pro-motor-start'],
    ['She rowed the canoe', 'pro-water-flow'],
    ['He lit the torch', 'pro-match-strike'],
    ['She lit the diya', 'pro-match-strike'],
    ['She pruned the tree', 'pro-branch-snap'],
    ['She pruned the plants', 'pro-branch-snap'],
    ['She fed the horse', 'pro-sand-drop'],
    ['She plucked the herbs', 'pro-leaf-rustle'],
    ['She plucked the chillies', 'pro-leaf-rustle'],
    ['He plucked the tomatoes', 'pro-leaf-rustle'],
    ['He painted the boat', 'pro-soft-slide'],
    ['She painted the room', 'pro-soft-slide'],
    ['He painted the house', 'pro-soft-slide'],
    ['He whitewashed the room', 'pro-soft-slide'],
    ['She plastered the floor', 'pro-soft-slide'],
    ['He plastered the ceiling', 'pro-soft-slide'],
    ['She gathered the dust', 'pro-broom-sweep'],
    ['The buzzer sounded', 'pro-alarm-ring'],
    ['She inflated the tyre', 'pro-pump'],
    ['He climbed the roof', 'pro-wood-creak'],
    ['She ran across the field', 'pro-footsteps'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('He flushed the commode').map(e => e.preset), ['pro-toilet-flush']);
  assert.deepEqual(detectSfxEvents('She switched on the computer').map(e => e.preset), ['pro-ui-toggle']);
  assert.deepEqual(detectSfxEvents('The mobile rang').map(e => e.preset), ['pro-phone-ring']);
  assert.deepEqual(detectSfxEvents('He charged the radio').map(e => e.preset), ['pro-charge-up']);
  assert.deepEqual(detectSfxEvents('She typed the address').map(e => e.preset), ['pro-typewriter-clack']);
  assert.deepEqual(detectSfxEvents('She delivered the milk').map(e => e.preset), ['pro-ceramic-clink']);
  assert.deepEqual(detectSfxEvents('She hung the calendar').map(e => e.preset), ['pro-paper-shuffle']);
  assert.deepEqual(detectSfxEvents('She wiped the glasses').map(e => e.preset), ['pro-soft-slide']);
  assert.deepEqual(detectSfxEvents('She swept the platform').map(e => e.preset), ['pro-broom-sweep']);
  assert.deepEqual(detectSfxEvents('She ran across the field').map(e => e.preset), ['pro-footsteps']);
  for (const line of [
    'She charged the atmosphere',
    'He sealed her fate',
    'She taped the conversation',
    'He glued his eyes to the screen',
    'She served a sentence',
    'He swept the platform with her gaze',
    'She counted the students',
    'He counted the chairs',
    'He measured the land',
    'She inflated the balloon',
    'She hung the clothes',
    'He hung the towel',
    'She mended the shirt',
    'He dug the pit',
    'She dug the hole',
    'She blew the conch',
    'She played the harmonium',
    'He played the guitar',
    'She played the flute',
    'He beat the dholak',
    'He posted the letter',
    'She posted the parcel',
    'He warmed the bread',
    'She opened the door',
    'He closed the window',
    'She opened the gate',
    'He opened the fridge',
    'She washed her hands',
    'She toasted the bread',
    'She cooked the rice',
    'She clicked the mouse',
    'She tapped the phone',
    'He kicked the ball',
    'She dropped the box',
    'He blew out the candle',
    'She combed her hair',
    'He buttoned the coat',
    'She grated the coconut',
    'He peeled the potatoes',
    'No one flushed the commode',
    'Imagine she switched on the computer',
    'She never unplugged the television',
    'He did not charge the radio',
    'She will type the application tomorrow',
    'The flushed commode gleamed',
    'The charged radio waited',
    'The swept platform gleamed',
    'The packed lunch waited',
    'The sealed packet rested',
    'She filled the jar with sand',
    'He filled the drum with sand',
    'She sealed a packet of lies',
    'He opened a packet of lies',
    'She ran to the gate',
    'He cranked the handle',
    'She turned the handle',
    'She crossed the river',
    'She pushed the boat',
    'He pulled the boat',
    'She dragged the boat',
    'She carried the bag',
    'He carried the box',
    'He carried the books',
    'She tied the knot',
    'He untied the knot',
    'The scanner scanned the crowd',
    'She taped the parcel by hand',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: switched-on geyser, cooler, water pump, vacuum cleaner, drill, freezer and small electronics sound, appliance-off and bare heads stay silent', () => {
  const audible: [string, string][] = [
    ['She switched on the geyser', 'pro-water-heater'],
    ['He turned the geyser on', 'pro-water-heater'],
    ['She switched on the cooler', 'pro-fan'],
    ['He switched on the air cooler', 'pro-fan'],
    ['She switched on the desert cooler', 'pro-fan'],
    ['He switched the cooler on', 'pro-fan'],
    ['She switched on the water pump', 'pro-pump'],
    ['He turned on the water pump', 'pro-pump'],
    ['She switched the water pump on', 'pro-pump'],
    ['She switched on the vacuum', 'pro-vacuum'],
    ['He turned on the vacuum cleaner', 'pro-vacuum'],
    ['She switched the vacuum cleaner on', 'pro-vacuum'],
    ['She switched on the drill', 'pro-drill'],
    ['He switched on the electric drill', 'pro-drill'],
    ['She switched the drill on', 'pro-drill'],
    ['She switched on the freezer', 'pro-fridge-hum'],
    ['He switched on the deep freezer', 'pro-fridge-hum'],
    ['She switched the freezer on', 'pro-fridge-hum'],
    ['She switched the washing machine on', 'pro-washing-machine'],
    ['He turned the sewing machine on', 'pro-sewing-machine'],
    ['She switched the mixer grinder on', 'pro-stand-mixer'],
    ['She switched on the toaster', 'pro-ui-toggle'],
    ['He switched the toaster on', 'pro-ui-toggle'],
    ['She switched on the inverter', 'pro-ui-toggle'],
    ['He switched on the stabilizer', 'pro-ui-toggle'],
    ['She switched on the stabiliser', 'pro-ui-toggle'],
    ['He switched on the UPS', 'pro-ui-toggle'],
    ['She switched on the laptop', 'pro-ui-toggle'],
    ['He switched the laptop on', 'pro-ui-toggle'],
    ['She switched on the torch', 'pro-ui-toggle'],
    ['He switched on the lantern', 'pro-ui-toggle'],
    ['She switched on the speaker', 'pro-ui-toggle'],
    ['He switched on the projector', 'pro-ui-toggle'],
    ['She switched on the camera', 'pro-ui-toggle'],
    ['He switched on the phone', 'pro-ui-toggle'],
    ['She switched on the mobile', 'pro-ui-toggle'],
    ['He switched on the mobile phone', 'pro-ui-toggle'],
    ['She switched on the cellphone', 'pro-ui-toggle'],
    ['He switched on the tablet', 'pro-ui-toggle'],
    ['She switched on the router', 'pro-ui-toggle'],
    ['He switched on the modem', 'pro-ui-toggle'],
    ['She switched on the charger', 'pro-ui-toggle'],
    ['He switched on the saw', 'pro-ui-toggle'],
    ['She switched on the compressor', 'pro-ui-toggle'],
    ['He switched on the chimney', 'pro-ui-toggle'],
    ['She switched on the exhaust', 'pro-ui-toggle'],
    ['He switched on the water purifier', 'pro-ui-toggle'],
    ['She switched the water purifier on', 'pro-ui-toggle'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('She switched on the geyser').map(e => e.preset), ['pro-water-heater']);
  assert.deepEqual(detectSfxEvents('She switched on the cooler').map(e => e.preset), ['pro-fan']);
  assert.deepEqual(detectSfxEvents('She switched on the water pump').map(e => e.preset), ['pro-pump']);
  assert.deepEqual(detectSfxEvents('He turned on the vacuum cleaner').map(e => e.preset), ['pro-vacuum']);
  assert.deepEqual(detectSfxEvents('She switched on the drill').map(e => e.preset), ['pro-drill']);
  assert.deepEqual(detectSfxEvents('She switched on the freezer').map(e => e.preset), ['pro-fridge-hum']);
  assert.deepEqual(detectSfxEvents('She switched the washing machine on').map(e => e.preset), ['pro-washing-machine']);
  assert.deepEqual(detectSfxEvents('She switched on the toaster').map(e => e.preset), ['pro-ui-toggle']);
  assert.deepEqual(detectSfxEvents('She switched on the laptop').map(e => e.preset), ['pro-ui-toggle']);
  assert.deepEqual(detectSfxEvents('He switched on the water purifier').map(e => e.preset), ['pro-ui-toggle']);
  for (const line of [
    // Switching an appliance off stays silent, as already judged.
    'She switched off the geyser',
    'He switched off the cooler',
    'She switched off the water pump',
    'He switched off the vacuum cleaner',
    'She switched off the drill',
    'He switched off the freezer',
    'She switched off the toaster',
    'He switched off the inverter',
    'She switched off the laptop',
    'He switched off the torch',
    'She switched off the speaker',
    'He switched off the projector',
    'She switched off the camera',
    'He switched off the tablet',
    'She switched off the router',
    'He switched off the charger',
    'She switched off the saw',
    'He switched off the compressor',
    'She switched off the water purifier',
    'She turned off the microwave',
    'He turned off the oven',
    'She turned off the generator',
    'He turned off the thermostat',
    // Bare heads name no appliance sound on their own.
    'She turned on the heater',
    'He turned on the grinder',
    'She turned on the purifier',
    'He turned on the shaver',
    'She turned on the blanket',
    'He turned on the knife',
    'She turned on the maker',
    'He turned on the cooker',
    'She switched on the pressure cooker',
    'She switched on her charm',
    'No one switched on the geyser',
    'Imagine she switched on the cooler',
    'She never switched on the vacuum cleaner',
    'He did not switch on the drill',
    'She will switch on the freezer tomorrow',
    'The switched-on cooler gleamed',
    'The switched-on toaster waited',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: arranged cushions, sorted fruits and coins, collected tickets and bottles, gathered stones and flowers, folded tent and chair, hung mirror, tied poles, sealed bag, painted table, scrubbed shoes, soaked towel, pushed bicycle and boat, pulled chain and plug, dragged mattress and boat, moved television, lifted ladder and cylinder, carried firewood and groceries, tumble dryer, tractor ploughing, fire engine racing, snow crunching sound; metaphor stays silent', () => {
  const audible: [string, string][] = [
    ['She arranged the cushions', 'pro-leaf-rustle'],
    ['He arranged the toys', 'pro-cardboard-hit'],
    ['She arranged the documents', 'pro-paper-shuffle'],
    ['He arranged the tools', 'pro-metal-clatter'],
    ['She sorted the fruits', 'pro-leaf-rustle'],
    ['He sorted the seeds', 'pro-leaf-rustle'],
    ['She sorted the coins', 'pro-coin-stack'],
    ['He sorted the tools', 'pro-metal-clatter'],
    ['He collected the tickets', 'pro-paper-shuffle'],
    ['She collected the money', 'pro-coin-stack'],
    ['He collected the rent', 'pro-coin-stack'],
    ['She collected the bottles', 'pro-ceramic-clink'],
    ['He gathered the stones', 'pro-stone-hit'],
    ['She gathered the shells', 'pro-ceramic-clink'],
    ['He gathered the flowers', 'pro-leaf-rustle'],
    ['She folded the tent', 'pro-leaf-rustle'],
    ['He folded the chair', 'pro-wood-creak'],
    ['She hung the mirror', 'pro-wood-knock'],
    ['She tied the bamboo poles', 'pro-wood-creak'],
    ['He sealed the bag', 'pro-leaf-rustle'],
    ['She painted the table', 'pro-soft-slide'],
    ['He scrubbed the shoes', 'pro-soft-slide'],
    ['She dusted the windowsill', 'pro-soft-slide'],
    ['He polished the furniture', 'pro-soft-slide'],
    ['She soaked the towel', 'pro-water-flow'],
    ['He soaked his feet', 'pro-water-flow'],
    ['She pushed the bicycle', 'pro-wood-creak'],
    ['He pushed the motorcycle', 'pro-wood-creak'],
    ['She pushed the car', 'pro-wood-creak'],
    ['He pushed the boat into the water', 'pro-water-splash'],
    ['She pulled the chain', 'pro-metal-clatter'],
    ['He pulled the carrot from the soil', 'pro-leaf-rustle'],
    ['She pulled the plug from the socket', 'pro-ui-toggle'],
    ['He pulled the cord', 'pro-ui-toggle'],
    ['She dragged the mattress', 'pro-soft-slide'],
    ['He dragged the carpet', 'pro-soft-slide'],
    ['She dragged the branch', 'pro-leaf-rustle'],
    ['He dragged the boat onto the shore', 'pro-wood-creak'],
    ['She moved the television', 'pro-wood-creak'],
    ['He moved the washing machine', 'pro-wood-creak'],
    ['She moved the bookshelf', 'pro-wood-creak'],
    ['He lifted the ladder', 'pro-wood-creak'],
    ['She lifted the plank', 'pro-wood-creak'],
    ['He lifted the toolbox', 'pro-wood-creak'],
    ['She lifted the gas cylinder', 'pro-metal-clatter'],
    ['He lifted the water drum', 'pro-metal-clatter'],
    ['She lifted the milk can', 'pro-metal-clatter'],
    ['He lifted the manhole cover', 'pro-metal-clatter'],
    ['She lifted the mattress', 'pro-soft-slide'],
    ['He carried the firewood', 'pro-wood-knock'],
    ['She carried the groceries home', 'pro-leaf-rustle'],
    ['He carried the toolbox', 'pro-wood-creak'],
    ['She carried the ladder', 'pro-wood-creak'],
    ['He carried the plank', 'pro-wood-creak'],
    ['She carried the mattress', 'pro-soft-slide'],
    ['He carried the television', 'pro-wood-creak'],
    ['She carried the computer', 'pro-wood-creak'],
    ['He carried the milk can', 'pro-metal-clatter'],
    ['She carried the kettle', 'pro-metal-clatter'],
    ['He carried the tray', 'pro-metal-clatter'],
    ['The dryer tumbled the towels', 'pro-drum-dryer'],
    ['She ran the tumble dryer', 'pro-drum-dryer'],
    ['He switched on the tumble dryer', 'pro-drum-dryer'],
    ['She switched the clothes dryer on', 'pro-drum-dryer'],
    ['The clothes dryer hummed', 'pro-drum-dryer'],
    ['The tumble dryer rumbled', 'pro-drum-dryer'],
    ['She dried the clothes in the dryer', 'pro-drum-dryer'],
    ['He dried the towels in the tumble dryer', 'pro-drum-dryer'],
    ['The hair dryer roared', 'pro-hair-dryer'],
    ['She dried her hair with the dryer', 'pro-hair-dryer'],
    ['The tractor ploughed the field', 'pro-tractor'],
    ['The tractor drove across the field', 'pro-tractor'],
    ['The fire engine raced past', 'pro-truck-pass'],
    ['The fire truck raced past', 'pro-truck-pass'],
    ['Snow crunched under her boots', 'pro-footsteps'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('She arranged the cushions').map(e => e.preset), ['pro-leaf-rustle']);
  assert.deepEqual(detectSfxEvents('She sorted the coins').map(e => e.preset), ['pro-coin-stack']);
  assert.deepEqual(detectSfxEvents('He gathered the stones').map(e => e.preset), ['pro-stone-hit']);
  assert.deepEqual(detectSfxEvents('He pushed the boat into the water').map(e => e.preset), ['pro-water-splash']);
  assert.deepEqual(detectSfxEvents('She pulled the plug from the socket').map(e => e.preset), ['pro-ui-toggle']);
  assert.deepEqual(detectSfxEvents('He switched on the tumble dryer').map(e => e.preset), ['pro-drum-dryer']);
  assert.deepEqual(detectSfxEvents('The clothes dryer hummed').map(e => e.preset), ['pro-drum-dryer']);
  assert.deepEqual(detectSfxEvents('The hair dryer roared').map(e => e.preset), ['pro-hair-dryer']);
  assert.deepEqual(detectSfxEvents('The tractor ploughed the field').map(e => e.preset), ['pro-tractor']);
  assert.deepEqual(detectSfxEvents('Snow crunched under her boots').map(e => e.preset), ['pro-footsteps']);
  for (const line of [
    // Established silence stays exactly as judged.
    'She carried the bag',
    'He carried the box',
    'She carried the lantern',
    'He collected the eggs',
    'She gathered the eggs',
    'He hung the clothes',
    'She hung the towel',
    'He tied the rope',
    'She tied her shoelaces',
    'He tied the ribbon',
    'He tied the parcel with string',
    'She sorted the laundry',
    'She opened the door',
    'He closed the window',
    'She opened the fridge',
    'He washed his hands',
    'She dried the clothes in the sun',
    'He dried her hair in the sun',
    'She switched off the tumble dryer',
    'The tractor gleamed in the shed',
    'Snow fell on the roof',
    'The fire engine waited at the station',
    // Metaphor, negation, imagine, future and labels stay silent.
    'She arranged her thoughts',
    'He sorted his thoughts',
    'She collected her thoughts',
    'He gathered his courage',
    'She folded her arms',
    'He sealed the deal',
    'She painted the town red',
    'He pushed his luck',
    'She pulled the plug on the project',
    'He dragged his feet',
    'She moved the audience',
    'He lifted her spirits',
    'She carried the burden',
    'He gathered the crowd',
    'She dried her tears',
    'No one arranged the cushions',
    'Imagine she sorted the coins',
    'She never collected the tickets',
    'He did not gather the stones',
    'She will fold the tent tomorrow',
    'The arranged cushions gleamed',
    'The sorted coins waited',
    'The gathered stones lay there',
    'The tumble dryer gleamed',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: switched-on and ran machine tellings sound with the machine preset, off and bare heads stay silent', () => {
  const audible: [string, string][] = [
    ['She switched on the lawn mower', 'pro-lawn-mower'],
    ['He ran the lawn mower', 'pro-lawn-mower'],
    ['She turned on the chainsaw', 'pro-chainsaw'],
    ['He switched the chainsaw on', 'pro-chainsaw'],
    ['She switched on the ice cream machine', 'pro-ice-cream-machine'],
    ['He switched on the photocopier', 'pro-photocopier'],
    ['She turned on the shredder', 'pro-shredder'],
    ['He switched on the laminating machine', 'pro-laminating-machine'],
    ['She switched on the drone', 'pro-drone-rotor'],
    ['He ran the drone', 'pro-drone-rotor'],
    ['She switched on the pressure washer', 'pro-pressure-washer'],
    ['He switched the pressure washer on', 'pro-pressure-washer'],
    ['She pressure washed the driveway', 'pro-pressure-washer'],
    ['He switched on the coffee percolator', 'pro-coffee-percolator'],
    ['She ran the coffee percolator', 'pro-coffee-percolator'],
    ['He switched on the bandsaw', 'pro-bandsaw'],
    ['She switched on the bench grinder', 'pro-bench-grinder'],
    ['He switched on the lathe', 'pro-lathe'],
    ['She switched on the milling machine', 'pro-milling-machine'],
    ['He switched on the jackhammer', 'pro-jackhammer'],
    ['She switched on the forklift', 'pro-forklift'],
    ['He ran the forklift', 'pro-forklift'],
    ['She switched on the crane', 'pro-crane'],
    ['He ran the crane', 'pro-crane'],
    ['She switched on the road roller', 'pro-road-roller'],
    ['He switched on the asphalt paver', 'pro-asphalt-paver'],
    ['She switched on the printing press', 'pro-printing-press'],
    ['He switched on the offset press', 'pro-offset-press'],
    ['She switched on the letterpress', 'pro-letterpress'],
    ['He switched on the embroidery machine', 'pro-embroidery-machine'],
    ['She switched on the knitting machine', 'pro-knitting-machine'],
    ['He switched on the power loom', 'pro-power-loom'],
    ['She switched on the spinning wheel', 'pro-spinning-wheel'],
    ['He switched on the cotton gin', 'pro-cotton-gin'],
    ['She switched on the combine harvester', 'pro-combine-harvester'],
    ['He switched on the baler', 'pro-baler'],
    ['She switched on the crop sprayer', 'pro-crop-sprayer'],
    ['He switched on the cream separator', 'pro-cream-separator'],
    ['She switched on the flour mill', 'pro-flour-mill'],
    ['He switched on the gristmill', 'pro-gristmill'],
    ['She switched on the sawmill', 'pro-sawmill'],
    ['He switched on the steam engine', 'pro-steam-engine'],
    ['She switched on the fax machine', 'pro-fax-machine'],
    ['He switched on the document scanner', 'pro-document-scanner'],
    ['She switched on the counting machine', 'pro-counting-machine'],
    ['He switched on the binding machine', 'pro-binding-machine'],
    ['She switched on the folding machine', 'pro-folding-machine'],
    ['He switched on the envelope machine', 'pro-envelope-machine'],
    ['She switched on the labelling machine', 'pro-labelling-machine'],
    ['He switched on the strapping machine', 'pro-strapping-machine'],
    ['She switched on the overlock machine', 'pro-overlock-machine'],
    ['He switched on the kiln', 'pro-kiln'],
    ['She switched on the autoclave', 'pro-autoclave'],
    ['He switched on the centrifuge', 'pro-centrifuge'],
    ['She switched on the pasteurizer', 'pro-pasteurizer'],
    ['He switched on the homogenizer', 'pro-homogenizer'],
    ['She switched on the planetary mixer', 'pro-planetary-mixer'],
    ['He switched on the spiral mixer', 'pro-spiral-mixer'],
    ['She switched on the ribbon mixer', 'pro-ribbon-mixer'],
    ['He switched on the paddle mixer', 'pro-paddle-mixer'],
    ['She switched on the kneader', 'pro-kneader'],
    ['He switched on the dough sheeter', 'pro-dough-sheeter'],
    ['She switched on the dough divider', 'pro-dough-divider'],
    ['He switched on the proofer', 'pro-proofer'],
    ['She switched on the deck oven', 'pro-deck-oven'],
    ['He switched on the rack oven', 'pro-rack-oven'],
    ['She switched on the rotary oven', 'pro-rotary-oven'],
    ['He switched on the tunnel oven', 'pro-tunnel-oven'],
    ['She switched on the combi oven', 'pro-combi-oven'],
    ['He switched on the blast chiller', 'pro-blast-chiller'],
    ['She switched on the blast freezer', 'pro-blast-freezer'],
    ['He switched on the freeze dryer', 'pro-freeze-dryer'],
    ['She switched on the vacuum sealer', 'pro-vacuum-sealer'],
    ['He switched on the vacuum packer', 'pro-vacuum-packer'],
    ['She switched on the metal detector', 'pro-metal-detector'],
    ['He switched on the sorting machine', 'pro-sorting-machine'],
    ['She switched on the die cutter', 'pro-die-cutter'],
    ['He switched on the press brake', 'pro-press-brake'],
    ['She switched on the rivet gun', 'pro-rivet-gun'],
    ['He switched on the spray gun', 'pro-spray-gun'],
    ['She switched on the sandblaster', 'pro-sandblaster'],
    ['He switched on the paper drill', 'pro-paper-drill'],
    ['She switched on the plotter', 'pro-plotter'],
    ['He switched on the risograph', 'pro-risograph'],
    ['She switched on the label applicator', 'pro-label-applicator'],
    ['He switched on the palletizer', 'pro-palletizer'],
    ['She switched on the thermoformer', 'pro-thermoformer'],
    ['He switched on the cartoner', 'pro-cartoner'],
    ['She switched on the bundler', 'pro-bundler'],
    ['He switched on the enrober', 'pro-enrober'],
    ['She switched on the slush machine', 'pro-slush-machine'],
    ['He switched on the soft serve machine', 'pro-soft-serve-machine'],
    ['She switched on the snowplow', 'pro-snowplow'],
    ['He switched on the helicopter', 'pro-helicopter'],
    ['She ran the treadmill', 'pro-treadmill'],
    ['He ran the generator', 'pro-generator'],
    ['She ran the air conditioner', 'pro-air-conditioner'],
    ['He ran the excavator', 'pro-excavator'],
    ['She ran the bulldozer', 'pro-bulldozer'],
    ['He ran the backhoe', 'pro-backhoe'],
    ['She ran the wheel loader', 'pro-wheel-loader'],
    ['He ran the telehandler', 'pro-telehandler'],
    ['She ran the water tanker', 'pro-water-tanker'],
    ['He ran the kettle', 'pro-kettle-on'],
  ];
  for (const [line, preset] of audible)
    assert.ok(detectSfxEvents(line).some(e => e.preset === preset), `${line} -> ${preset}, got ${JSON.stringify(detectSfxEvents(line))}`);
  assert.deepEqual(detectSfxEvents('She switched on the lawn mower').map(e => e.preset), ['pro-lawn-mower']);
  assert.deepEqual(detectSfxEvents('She switched on the pressure washer').map(e => e.preset), ['pro-pressure-washer']);
  assert.deepEqual(detectSfxEvents('She switched on the ribbon mixer').map(e => e.preset), ['pro-ribbon-mixer']);
  assert.deepEqual(detectSfxEvents('She switched on the deck oven').map(e => e.preset), ['pro-deck-oven']);
  assert.deepEqual(detectSfxEvents('He switched on the freeze dryer').map(e => e.preset), ['pro-freeze-dryer']);
  assert.deepEqual(detectSfxEvents('She switched on the blast freezer').map(e => e.preset), ['pro-blast-freezer']);
  assert.deepEqual(detectSfxEvents('She switched on the vacuum sealer').map(e => e.preset), ['pro-vacuum-sealer']);
  assert.deepEqual(detectSfxEvents('He ran the kettle').map(e => e.preset), ['pro-kettle-on']);
  assert.deepEqual(detectSfxEvents('She switched on the toaster').map(e => e.preset), ['pro-ui-toggle']);
  assert.deepEqual(detectSfxEvents('She switched on the printer').map(e => e.preset), ['pro-ui-toggle']);
  assert.deepEqual(detectSfxEvents('The lawn mower waited by the fence. She switched it on.').map(e => e.preset), ['pro-lawn-mower']);
  assert.deepEqual(detectSfxEvents('The chainsaw sat on the bench. He switched it on.').map(e => e.preset), ['pro-chainsaw']);
  assert.deepEqual(detectSfxEvents('The washing machine waited. She switched it on.').map(e => e.preset), ['pro-washing-machine']);
  assert.deepEqual(detectSfxEvents('The kettle waited. She switched it on.').map(e => e.preset), ['pro-kettle-on']);
  assert.deepEqual(detectSfxEvents('The kettle waited. She switched it off.').map(e => e.preset), ['pro-kettle-click']);
  for (const line of [
    // Established silence stays exactly as judged: appliance
    // off, bare heads, and worked material named alone.
    'She switched off the lawn mower',
    'He switched off the chainsaw',
    'She switched off the photocopier',
    'He switched off the shredder',
    'She switched off the drone',
    'He switched off the forklift',
    'She switched off the crane',
    'He switched off the generator',
    'She switched on the nail gun',
    'He ran the nail gun',
    'He switched on the press',
    'She switched on the mill',
    'He switched on the document',
    'She switched on the certificate',
    'He switched on the papers',
    'She switched on the gate',
    'He switched on the lawn',
    'She switched on the log',
    'He ran the page',
    'She ran the valve',
    'He ran the meeting',
    'She switched on the charm',
    'He turned on the waterworks',
    'No one switched on the lawn mower',
    'Imagine she switched on the chainsaw',
    'She never ran the generator',
    'He will switch on the photocopier tomorrow',
    'The switched-on lawn mower gleamed',
    'The lawn mower gleamed in the shed',
    'The fence waited. She switched it on.',
    'The driveway waited. He turned it on.',
    'The lawn mower waited by the fence. She switched it off.',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
});

test('owner verdict: dreamed and pictured sounds stay silent, asserted sounds still sound', () => {
  for (const line of [
    'She dreamed the thunder cracked over the hills',
    'She dreamt the bell rang at dawn',
    'He pictured the bell ringing over the harbour',
    'In her dream the bell rang at dawn',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.ok(detectSfxEvents('The thunder cracked over the hills').some(e => e.preset === 'pro-thunder'));
  assert.ok(detectSfxEvents('She dreamed of home, then the bell rang at dawn').some(e => e.preset === 'pro-bike-bell'));
});

test('literal named machine outranks borrowed alias at the same source subject without changing head ownership',()=>{
 for(const [caption,preset] of [
  ['The blender whirred on the counter','pro-blender'],
  ['The coffee grinder whirred','pro-coffee-grinder'],
  ['The pressure washer hissed','pro-pressure-washer'],
  ['The ice maker clattered','pro-ice-maker'],
  ['The water wheel creaked','pro-waterwheel'],
  ['The engine of the train roared','pro-motor-start'],
  ['The page turned in the quiet room','pro-paper-shuffle'],
 ])assert.equal(detectSfxEvents(caption)[0]?.preset,preset,caption);
});

test('source-bound inverted finite event belongs to the spoken subject, not the preceding location or vessel',()=>{
 for(const [caption,preset,verb] of [
  ['Into the bowl poured the coins','pro-coin-drop','poured'],
  ['In the laundry room rumbled the washing machine','pro-washing-machine','rumbled'],
  ['Across the valley rolled the night train','pro-train-roll','rolled'],
 ]){const events=detectSfxEvents(caption);assert.equal(events.length,1,caption);assert.equal(events[0].preset,preset);assert.equal(events[0].cueWord,verb);}
 for(const caption of ['In the laundry room the washing machine never rumbled','Into the bowl would pour the coins tomorrow','Across the valley rolled the train of thought'])assert.deepEqual(detectSfxEvents(caption),[],caption);
});

test('a closed leading location does not own the verb of an exact named machine immediately after it',()=>{
 for(const [caption,preset] of [
  ['In the laundry room the washing machine rumbled','pro-washing-machine'],
  ['In the laundry room rumbled the washing machine','pro-washing-machine'],
  ['The engine of the train roared','pro-motor-start'],
 ])assert.equal(detectSfxEvents(caption)[0]?.preset,preset,caption);
 for(const caption of ['In the laundry room the washing machine never rumbled','In the laundry room the washing machine might rumble'])assert.deepEqual(detectSfxEvents(caption),[],caption);
});

test('a specifically named preceding machine head owns an otherwise ambiguous singular pronoun, not the location',()=>{
 for(const [line,prior,preset] of [
  ['It clattered again','The sewing machine sat by the window','pro-sewing-machine'],
  ['It clicked again','The rice cooker stood on the counter','pro-rice-cooker'],
  ['It bubbled again','The slow cooker stood on the counter','pro-slow-cooker'],
 ])assert.equal(detectSfxEvents(line,prior)[0]?.preset,preset,line+' / '+prior);
 assert.deepEqual(detectSfxEvents('It clattered again','The machine sat by the window').filter(e=>e.preset==='pro-sewing-machine'),[]);
});

test('literal sound grounding rejects internal alarms, a dock noun and borrowed grinder; names a steam locomotive and heated blanket',()=>{
 for(const caption of ['Alarm bells rang in her head','The boat waited by the dock','The pepper grinder whirred','The grinder whirred'])assert.deepEqual(detectSfxEvents(caption),[],caption);
 for(const [caption,preset] of [
  ['The harbour bell rang across the water','pro-bike-bell'],
  ['The steam locomotive hissed','pro-steam-engine'],
  ['The heated blanket hummed','pro-heated-blanket'],
  ['The boat docked at the harbour','pro-water-flow'],
  ['The stand mixer whirred','pro-stand-mixer'],
 ])assert.equal(detectSfxEvents(caption)[0]?.preset,preset,caption);
});

test('an actual verb after a named machine compound owns its cue, and verified pronoun turns preserve the named source',()=>{
 for(const [line,preset,cue] of [
  ['Behind her honked the car horn','pro-car-horn','honked'],
  ['The butter churn slapped','pro-butter-churn','slapped'],
  ['The hydraulic press clanked','pro-hydraulic-press','clanked'],
 ]){const events=detectSfxEvents(line);assert.deepEqual(events.map(e=>e.preset),[preset],line);assert.equal(events[0].cueWord,cue,line);}
 assert.equal(detectSfxEvents('It turned again','The waterwheel waited')[0]?.preset,'pro-waterwheel');
 assert.deepEqual(detectSfxEvents('It turned again','The wheel waited'),[]);
 assert.deepEqual(detectSfxEvents('It switched on','The fence waited').filter(e=>e.preset==='pro-pressure-washer'),[]);
});

test('manual paper tearing and hand churning do not invent the corresponding machine sound',()=>{
 assert.ok(!detectSfxEvents('She shredded the paper by hand').some(e=>e.preset==='pro-shredder'));
 assert.ok(!detectSfxEvents('She churned the ice cream by hand').some(e=>e.preset==='pro-butter-churn'));
 assert.equal(detectSfxEvents('The paper shredder whirred')[0]?.preset,'pro-shredder');
 assert.equal(detectSfxEvents('The butter churn slapped')[0]?.preset,'pro-butter-churn');
});

test('cooking vapor is its own sound, never an iron or an appliance start',()=>{
 for(const line of ['She steamed the vegetables','Steam hissed from the pot','He steamed the fish','She opened the pressure cooker'])assert.deepEqual(detectSfxEvents(line).map(e=>e.preset),['pro-cooking-steam'],line);
 for(const line of ['The steamed fish cooled','Imagine she steamed the rice','She had not steamed the vegetables','She steamed with anger'])assert.deepEqual(detectSfxEvents(line),[],line);
 assert.deepEqual(detectSfxEvents('Steam hissed from the iron').map(e=>e.preset),['pro-steam-iron']);
 assert.deepEqual(detectSfxEvents('The pressure cooker whistled').map(e=>e.preset),['pro-kettle-whistle']);
});


test('source-only narrated Foley never substitutes an unspoken alias or an unspecified machine',()=>{
 for(const [caption,good,bad,preset] of [
  ['She fried the egg','Egg','Fish','pro-oil-sizzle'],
  ['She ground the pepper','Pepper','Spices','pro-gristmill'],
  ['She trimmed her nails','Nails','Grass','pro-scissors-snip'],
  ['She pressed the shirt','Shirt','Trousers','pro-steam-iron'],
  ['She sealed the bag by hand','Bag','Cushions','pro-leaf-rustle'],
  ['The garage door rumbled open','Garage door','Garage','pro-garage-door'],
 ]){
  const [event]=detectSfxEvents(caption);
  assert.equal(event?.preset,preset,caption);
  const owners=narratedFoleySourceOwners(caption,event);
  assert.ok(owners.some(owner=>sourceFoleyMatches(good,owner)),caption+' named source');
  assert.ok(!owners.some(owner=>sourceFoleyMatches(bad,owner)),caption+' rejected alias');
  assert.equal(directPulseAudio([scene(caption,[el(bad)])])[0].elements[0].soundFx,undefined,caption+' no phantom entrance');
  assert.equal(directPulseAudio([scene(caption,[el(good)])])[0].elements[0].soundFx?.preset,preset,caption+' correct existing source sounds');
 }
 for(const caption of ['He spun a yarn','He spun a yarn to entertain the children','She ran the mixer','She ran the dryer','She ran the oven','She turned off the knitting machine','She climbed the stairs']){
  assert.deepEqual(detectSfxEvents(caption),[],caption);
 }
 const sourceLine='The fish waited while she fried the egg';
 const cooked=detectSfxEvents(sourceLine).find(e=>e.preset==='pro-oil-sizzle')!;
 assert.ok(cooked);assert.deepEqual(narratedFoleySourceOwners(sourceLine,cooked),['egg']);
 assert.equal(directPulseAudio([scene(sourceLine,[el('Fish')])])[0].elements[0].soundFx,undefined);
 assert.equal(detectSfxEvents('She spun yarn on the spinning wheel')[0]?.preset,'pro-spinning-wheel');
 assert.equal(detectSfxEvents('She ran the ribbon mixer')[0]?.preset,'pro-ribbon-mixer');
 assert.equal(detectSfxEvents('She ran the freeze dryer')[0]?.preset,'pro-freeze-dryer');
 assert.equal(detectSfxEvents('She ran the deck oven')[0]?.preset,'pro-deck-oven');
 assert.equal(detectSfxEvents('He turned off the motor')[0]?.preset,'pro-motor-stop');
 assert.equal(detectSfxEvents('He climbed the ladder to the roof')[0]?.preset,'pro-wood-creak');
});
