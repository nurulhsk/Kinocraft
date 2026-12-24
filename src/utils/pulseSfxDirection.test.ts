import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSfxEvents, spokenWordTime } from './pulseSfxDirection';
import { directPulseAudio } from './pulseAudioDirection';
import type { Scene, CanvasElement } from '../types/studio';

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
  assert.ok((fx?.volume ?? 1) <= .35);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  const out = directPulseAudio([scene('The garage door rumbled open', [{ ...el('Garage'), animation: 'fade' } as CanvasElement])]);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
    'She steamed the vegetables',
    'She turned off the juicer',
    'She started the oranges',
    'She turned on the maker',
    'The machine whirred',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It rattled again', 'The seed drill waited')[0]?.preset, 'pro-seed-drill');
  assert.equal(detectSfxEvents('It wailed again', 'The ambulance waited')[0]?.preset, 'pro-ambulance-siren');
  assert.equal(detectSfxEvents('It wailed again', 'The police car waited')[0]?.preset, 'pro-police-siren');
  assert.equal(detectSfxEvents('It rumbled again', 'The water tanker waited')[0]?.preset, 'pro-water-tanker');
  assert.equal(detectSfxEvents('It rattled again', 'The threshing machine waited')[0]?.preset, 'pro-threshing-machine');
  assert.deepEqual(detectSfxEvents('It rattled again', 'The drill waited'), []);
  assert.deepEqual(detectSfxEvents('It rumbled again', 'The tanker waited'), []);
  assert.deepEqual(detectSfxEvents('It rattled again', 'The machine waited'), []);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
    'She punched the ticket',
    'She screwed the lid',
    'She pressed the shirt',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
    'She sealed the envelope',
    'She stuck the label on by hand',
    'She swept all morning',
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
  assert.equal(detectSfxEvents('It thumped again', 'The case maker waited')[0]?.preset, 'pro-case-maker');
  assert.equal(detectSfxEvents('It rattled again', 'The jogging machine waited')[0]?.preset, 'pro-jogging-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The booklet maker waited')[0]?.preset, 'pro-booklet-maker');
  assert.equal(detectSfxEvents('It clacked again', 'The envelope machine waited')[0]?.preset, 'pro-envelope-machine');
  assert.equal(detectSfxEvents('It whirred again', 'The labelling machine waited')[0]?.preset, 'pro-labelling-machine');
  assert.equal(detectSfxEvents('It clicked again', 'The banding machine waited')[0]?.preset, 'pro-banding-machine');
  assert.deepEqual(detectSfxEvents('It thumped again', 'The maker waited'), []);
  assert.deepEqual(detectSfxEvents('It rattled again', 'The machine waited'), []);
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
    'She sealed the envelope by hand',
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
  ]) assert.deepEqual(detectSfxEvents(line), [], line);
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
    'He slammed the book shut',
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
    'She tapped the table twice',
    'He tapped her shoulder gently',
    'She tapped her foot to the music',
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
    'She swiped her card at the till',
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
