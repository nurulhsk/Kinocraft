import type { Scene } from '../types/studio';

/**
 * SFX event intelligence for PulseCut (owner directive 2026-12-24:
 * sound effects are very important, especially SFX).
 *
 * An effect earns its place only when the narration names a real
 * physical event — subject + sound-making verb, any tense — and it
 * fires on the spoken event word, not when a layer happens to enter.
 * No decorative whoosh/pop/chime, no keyword-only matches ("the
 * train is expensive" is silent), negation/hypothetical/question
 * clauses stay silent. All presets are the app's own procedural
 * synth recipes (proFoley.ts) — no external recordings, no licence
 * burden.
 */
export interface SfxEvent {
  preset: string;
  /** Subject stem that must also be visible (label/graphic) to assign. */
  subject: string;
  /** Every name the visible host may carry (ferry for a ship horn,
   *  gate for a door knock): the narration's own synonym must be
   *  able to host its event, not only the rule's canonical subject. */
  subjects?: string[];
  /** Index of the spoken event verb in the caption word list. */
  wordIndex: number;
  cueWord: string;
}

interface EventRule { preset: string; subject: string; subjects: string[]; pattern: RegExp }

// Subject + verb, present/past/continuous. Verb is the cue word:
// the sound lands when the narrator says what happened.
const RULES: EventRule[] = [
  { preset: 'pro-train-roll', subject: 'train', subjects: ['train'], pattern: /\btrain\s+(?:\w+ly\s+)?(moves|rolls|rolled|passes|passed|arrives|arrived|departs|departed|left|leaves|pulled in|pulled out|thundered|rumbled|roared)\b/i },
  { preset: 'pro-truck-pass', subject: 'truck', subjects: ['truck', 'lorry'], pattern: /\b(?:truck|lorry)\s+(?:\w+ly\s+)?(moves|passes|passed|drives|drove|arrives|arrived|left|leaves|rumbled|roared|roars)\b/i },
  { preset: 'pro-car-pass', subject: 'car', subjects: ['car'], pattern: /\bcar\s+(?:\w+ly\s+)?(passes|passed|drives|drove|speeds|sped|raced|left|leaves)\b/i },
  { preset: 'pro-aircraft-pass', subject: 'plane', subjects: ['plane', 'aircraft', 'jet'], pattern: /\b(?:plane|aircraft|jet)\s+(?:\w+ly\s+)?(passes|passed|flies|flew|roared|landed|lands|touched down|took off)\b/i },
  // Sailing/docking is a water event: the wake and hull, not a horn.
  { preset: 'pro-water-flow', subject: 'ship', subjects: ['ship', 'ferry', 'boat'], pattern: /\b(?:ship|ferry|boat)\s+(?:\w+ly\s+)?(sailed|sails|docked|docks|anchored)\b/i },
  { preset: 'pro-ship-horn', subject: 'ship', subjects: ['ship', 'ferry', 'boat'], pattern: /\b(?:ship|ferry|boat)\s+(?:\w+ly\s+)?(sounded|blew)\b|\b(?:ship|ferry|boat)(?:'s)? horn\s+(sounded|blew|echoed)\b|\b(?:the|a) horn\s+(echoed|sounded|blew)\b/i },
  { preset: 'pro-bike-bell', subject: 'bell', subjects: ['bell'], pattern: /\bbell\s+(?:\w+ly\s+)?(rang|rung|rings|ringing|tolled|chimed|clanged|jingled|jingles|jingling|tinkled|tinkles|tinkling)\b/i },
  { preset: 'pro-thunder', subject: 'thunder', subjects: ['thunder'], pattern: /\bthunder\s+(?:\w+ly\s+)?(cracked|crashes|crashed|rumbled|rolled|boomed|clapped|shook|shakes)\b/i },
  // Lightning cracking/striking is thunder's crack (probe
  // 2026-12-24: "lightning cracked overhead" was silent; only
  // the word thunder could rumble). Flashing alone is light,
  // not sound, so it stays silent.
  { preset: 'pro-thunder', subject: 'lightning', subjects: ['lightning'], pattern: /\blightning\s+(?:\w+ly\s+)?(cracked|cracks|struck|strikes|split|splits)\b/i },
  // Own-made presets no rule ever called (probe 2026-12-24):
  // a cash register ringing and a valve/tap turning were silent
  // while pro-cash-register and pro-valve-turn sat in the
  // library. The cash modifier owns the register (a school
  // register ringing is no till), and turning a tap/valve is
  // the seat scrape, not a machine starting.
  { preset: 'pro-cash-register', subject: 'register', subjects: ['register', 'registers', 'till', 'tills'], pattern: /\bcash\s+registers?\s+(?:\w+ly\s+)?(rang|rings|ringing|dinged|dings|clanged|clangs|chimed|chimes|opened|opens)\b|\btills?\s+(?:\w+ly\s+)?(rang|rings|ringing|dinged|dings|clanged|clangs)\b/i },
  { preset: 'pro-valve-turn', subject: 'valve', subjects: ['valve', 'valves', 'tap', 'taps', 'faucet', 'faucets'], pattern: /\b(?:valves?|taps?|faucets?)\s+(?:\w+ly\s+)?(turned|turns|squeaked|squeaks|creaked|creaks|groaned|groans)\b/i },
  { preset: 'pro-rain-patter', subject: 'rain', subjects: ['rain'], pattern: /\brain\s+(?:\w+ly\s+)?(falls|fell|pours|poured|patters|pattered|starts|started|hammered|drummed)\b/i },
  { preset: 'pro-water-flow', subject: 'water', subjects: ['water', 'river', 'stream'], pattern: /\b(?:water|river|stream)\s+(?:\w+ly\s+)?(flows|flowed|rushes|rushed|pours|poured|gushed|lapped|laps|flooded|floods)\b/i },
  // Splashing in a named water body is the same splash (probe
  // 2026-12-24: "the children splashed in the pond" was silent;
  // only "splashed water/into" sounded). Water-body list is the
  // guard: "splashed across the headlines" stays silent.
  { preset: 'pro-water-splash', subject: 'wave', subjects: ['wave', 'waves', 'pond', 'river', 'lake', 'pool', 'puddle', 'puddles'], pattern: /\bwaves?\s+(?:\w+ly\s+)?(crashed|crash|broke|break|slammed|smashed|smash|splashed|pounded|pounds|rolled|rolls)\b|\b\w+\s+(splashed)\s+into\b|\b(splashed|splashes|splashing)\s+(?:in|into|through)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:pond|river|lake|pool|sea|stream|puddles?|water)\b/i },
  { preset: 'pro-bubble-stream', subject: 'bubble', subjects: ['bubble', 'bubbles'], pattern: /\bbubbles?\s+(?:\w+ly\s+)?(rose|rises|rise|bubbled|streamed|fizzed)\b/i },
  { preset: 'pro-water-drop', subject: 'water', subjects: ['water', 'rain', 'tap'], pattern: /\b(?:water|rain|tap)\s+(?:\w+ly\s+)?(drips|dripped|drops|dropped|splashes|splashed)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'leaves', subjects: ['leaves', 'foliage'], pattern: /\b(?:leaves|foliage)\s+(?:\w+ly\s+)?(rustle|rustles|rustled|whispered)\b/i },
  { preset: 'pro-wind-gust', subject: 'wind', subjects: ['wind'], pattern: /\bwind\s+(?:\w+ly\s+)?(howled|howls|gusted|roared|whistled|blew|rattled|rattles)\b/i },
  { preset: 'pro-fire-crackle', subject: 'fire', subjects: ['fire', 'flame', 'flames', 'bonfire'], pattern: /\b(?:fire|flames?|bonfire)\s+(?:\w+ly\s+)?(crackled|crackles|roared|hissed|popped)\b/i },
  // The wood in the fire crackles, not only the flame named
  // (probe 2026-12-24: "the firewood crackled in the hearth"
  // was silent). Subject list is the guard: a log book and a
  // log of wood arriving earn none of it.
  { preset: 'pro-fire-crackle', subject: 'firewood', subjects: ['firewood', 'log', 'logs', 'ember', 'embers', 'hearth', 'fireplace'], pattern: /\b(?:firewood|logs?|embers?|hearth|fireplace)\s+(?:\w+ly\s+)?(crackled|crackles|crackling|popped|pops|hissed|hisses|spat|spits)\b/i },
  { preset: 'pro-glass-shards', subject: 'glass', subjects: ['glass'], pattern: /\bglass\s+(?:\w+ly\s+)?(shattered|shatters|broke|breaks|smashed|cracked|tinkled|tinkles)\b/i },
  { preset: 'pro-wood-knock', subject: 'door', subjects: ['door', 'gate'], pattern: /\b(?:door|gate)\s+(?:\w+ly\s+)?(slammed|slams|banged|creaked|knocked|groaned|rattled|rattles)\b|\b(knocked|knocks|knocking|rapped|tapped|slammed|slams|banged|rattled|rattles|rattling)\s+(?:\w+\s+){0,3}?(?:on\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(door|gate)\b/i },
  // Human verb-object actions (probe 2026-12-24): narration
  // normally says "she knocked twice on the wooden door / he
  // chopped the onions / hammered the nail / typed the letter",
  // not "the door knocked" — subject-first patterns alone left
  // these telling moments silent. Object decides the sound.
  { preset: 'pro-wood-knock', subject: 'onion', subjects: ['onion', 'onions', 'vegetable', 'vegetables', 'wood', 'board'], pattern: /\b(chopped|chops|chopping|sliced|slices|slicing|diced|dices)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(onions?|vegetables?|carrots?|potatoes?|wood|firewood)\b/i },
  { preset: 'pro-steel-strike', subject: 'nail', subjects: ['nail', 'nails', 'hammer'], pattern: /\b(hammered|hammers|hammering|nailed|nails|nailing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(nails?|peg|stake)\b/i },
  { preset: 'pro-typewriter-clack', subject: 'letter', subjects: ['letter', 'letters', 'message', 'messages', 'keyboard', 'typewriter'], pattern: /\b(typed|types|typing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(letter|message|email|report|story|page|keys?)\b/i },
  // More human actions narration actually uses (probe 2026-12-24:
  // poured tea / counted coins were silent). Object list is the
  // guard: "poured her heart out" and "counted the days" stay
  // silent because heart/days are not liquid/coin.
  { preset: 'pro-water-flow', subject: 'tea', subjects: ['tea', 'water', 'milk', 'coffee', 'kettle', 'cup', 'cups', 'bucket', 'pitcher', 'jug', 'bottle', 'well', 'tap'], pattern: /\b(poured|pours|pouring)\s+(?:the\s+|a\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(?:tea|water|milk|coffee)\b|\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bucket|pitcher|jug|bottle|pot)\b[^.]*\b(?:well|tap|water|filter|jug|pitcher)\b|\b(emptied|empties|emptying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bucket|pitcher|jug|bottle|pot|basin)\b[^.]*\b(?:drain|sink|river|pond|water)\b/i },
  { preset: 'pro-coin-stack', subject: 'coin', subjects: ['coin', 'coins', 'money', 'taka', 'rupees'], pattern: /\b(counted|counts|counting|stacked|stacks)\s+(?:the\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(coins?|money|taka|rupees?)\b/i },
  // Physical collapse (probe: "the roof caved in" was silent).
  // Subject list is physical only: "the market collapsed" and
  // "her world collapsed" stay silent.
  { preset: 'pro-deep-impact', subject: 'roof', subjects: ['roof', 'wall', 'bridge', 'building', 'house', 'tower', 'ceiling', 'shed', 'barn'], pattern: /\b(?:roof|wall|bridge|building|house|tower|ceiling|shed|barn)\s+(?:\w+ly\s+)?(caved in|caves in|collapsed|collapses|crumbled|crumbles|gave way|fell in)\b/i },
  // A screeching train is its brakes, not silence (probe: "the
  // train screeched to a halt" had no event; only the word
  // "brakes" could screech before).
  { preset: 'pro-brake-squeal', subject: 'train', subjects: ['train', 'tram', 'bus', 'car', 'truck'], pattern: /\b(?:train|tram|bus|car|truck)\s+(?:\w+ly\s+)?(screeched|screeches|squealed|squeals)\b/i },
  { preset: 'pro-wood-creak', subject: 'boat', subjects: ['boat', 'ship', 'ferry', 'cart', 'chair', 'bridge'], pattern: /\b(?:boat|ship|ferry|cart|chair|bridge)\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans)\b/i },
  // Branches and bamboo creak in a storm the same wood way
  // (probe 2026-12-24: "branches creaked in the storm" was
  // silent; only a snapping branch sounded). Snapping keeps
  // its own branch-snap preset.
  { preset: 'pro-wood-creak', subject: 'branch', subjects: ['branch', 'branches', 'tree', 'trees', 'bamboo', 'trunk', 'trunks'], pattern: /\b(?:branch|branches|trees?|bamboo|trunks?)\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans|clacked|clacks)\b/i },
  { preset: 'pro-footsteps', subject: 'horse', subjects: ['horse', 'horses', 'pony', 'ponies'], pattern: /\b(?:horses?|pon(?:y|ies))\s+(?:\w+ly\s+)?(galloped|gallops|galloping|trotted|trots|trotting|cantered|thundered)\b/i },
  { preset: 'pro-rocket-ignition', subject: 'rocket', subjects: ['rocket'], pattern: /\brocket\s+(?:\w+ly\s+)?(ignites|ignited|launches|launched|lifts off|lifted off|blasted off)\b/i },
  { preset: 'pro-gear-turn', subject: 'gear', subjects: ['gear', 'gears', 'motor'], pattern: /\b(?:gear|gears|motor)\s+(?:\w+ly\s+)?(turns|turned|spins|spun|starts|started|whirred)\b/i },
  { preset: 'pro-turbine-spin', subject: 'turbine', subjects: ['turbine'], pattern: /\bturbine\s+(?:\w+ly\s+)?(spins|spun|turns|turned|starts|started|hummed|switched on)\b/i },
  { preset: 'pro-motor-start', subject: 'engine', subjects: ['engine', 'motorcycle', 'motorbike', 'scooter'], pattern: /\b(?:engine|motorcycle|motorbike|scooter)\s+(?:\w+ly\s+)?(roared|roars|started|starts|revved|sputtered|coughed|turned on|switched on)\b/i },
  { preset: 'pro-motor-stop', subject: 'engine', subjects: ['engine', 'motor', 'machine', 'machines', 'conveyor', 'turbine', 'robot'], pattern: /\b(?:engine|motor|machines?|conveyor|turbine|robot)\s+(?:\w+ly\s+)?(stopped|stops|died|dies|halted|halts|stalled|stalls|coasted|shut down|cut out|turned off|switched off|ground to a halt|came to a halt|came to a stop|came to a standstill|rolled to a stop)\b/i },
  { preset: 'pro-brake-squeal', subject: 'brake', subjects: ['brake', 'brakes'], pattern: /\bbrakes?\s+(?:\w+ly\s+)?(screeched|squealed|screamed)\b/i },
  { preset: 'pro-heartbeat', subject: 'heart', subjects: ['heart'], pattern: /\bheart\s+(?:\w+ly\s+)?(beats|beat|pounds|pounded|races|raced|thumped|hammered|hammers)\b/i },
  { preset: 'pro-coin-drop', subject: 'coin', subjects: ['coin', 'coins'], pattern: /\bcoins?\s+(?:\w+ly\s+)?(falls|fell|drops|dropped|clatters|clattered|clinked|jingled|poured|pours)\b/i },
  { preset: 'pro-conveyor', subject: 'conveyor', subjects: ['conveyor', 'machinery', 'machine', 'machines'], pattern: /\b(?:conveyor|machinery|machines?)\s+(?:\w+ly\s+)?(moves|moved|runs|ran|starts|started|clanked|hummed|turned on|switched on)\b/i },
  { preset: 'pro-robot-servo', subject: 'robot', subjects: ['robot'], pattern: /\brobot\s+(?:\w+ly\s+)?(moves|moved|turns|turned|rotates|rotated|whirred)\b/i },
  { preset: 'pro-clock-tick', subject: 'clock', subjects: ['clock'], pattern: /\bclock\s+(?:\w+ly\s+)?(ticked|ticks|chimed|struck)\b/i },
  { preset: 'pro-camera-shutter', subject: 'camera', subjects: ['camera', 'photograph', 'photo', 'picture'], pattern: /\bcamera\s+(?:\w+ly\s+)?(clicked|clicks|snapped|flashed)\b|\b(took|takes|taking|snapped|snaps)\s+(?:a\s+|the\s+|her\s+|his\s+)?(?:\w+\s+)?(?:photographs?|photos?|pictures?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'paper', subjects: ['paper', 'page', 'pages', 'newspaper'], pattern: /\b(?:paper|pages?|newspaper)\s+(?:\w+ly\s+)?(rustled|shuffled|fluttered|turned)\b/i },
  // Paper handling narration actually uses (probe 2026-12-24:
  // "he tore the paper", "he crumpled the letter", "she
  // unwrapped the parcel", "the bag rustled" were silent; only
  // paper rustling/shuffling itself sounded). The paper object
  // list is the guard: "tore her heart", "crumpled to the
  // floor" and "unwrapped the mystery" name no paper and stay
  // silent. A rustling bag/sack is the same dry rattle.
  { preset: 'pro-paper-shuffle', subject: 'paper', subjects: ['paper', 'letter', 'letters', 'envelope', 'parcel', 'package', 'newspaper', 'bag', 'sack'], pattern: /\b(tore|tears|tearing|ripped|rips|ripping|crumpled|crumples|crumpling|unwrapped|unwraps|unwrapping|folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+|up\s+the\s+)?(?:\w+\s+)?(?:paper|letter|envelope|parcel|package|newspaper|note|receipt)\b|\b(?:bag|sack|parcel|package)\s+(?:\w+ly\s+)?(rustled|rustles|rustling|crinkled|crinkles)\b/i },
  // Village human verb-object tellings stayed silent (probe
  // 2026-12-24: churned butter, lit the oil lamp, clapped her
  // hands, rowed the boat, ground the spices, cracked the
  // coconut, split the logs, hammered the tin roof, struck the
  // drum, washed the clothes/dishes, scattered grain — all
  // silent, while credible own-made presets existed). Object
  // lists are the guards: churning a stomach, lighting her
  // face, clapping eyes on a prize, rowing a machine, grinding
  // teeth, cracking a joke, splitting hairs, hammering a point,
  // washing hands of blame and scattering a crowd earn none.
  { preset: 'pro-butter-churn', subject: 'butter', subjects: ['butter', 'cream', 'churn', 'churns'], pattern: /\b(churned|churns|churning)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:butter|cream)\b/i },
  { preset: 'pro-match-strike', subject: 'lamp', subjects: ['lamp', 'lamps', 'candle', 'candles', 'lantern', 'lanterns'], pattern: /\b(lit|lights|lighting|lighted)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?(?:lamps?|candles?|lanterns?)\b/i },
  { preset: 'pro-crowd-cheer', subject: 'hands', subjects: ['hand', 'hands'], pattern: /\b(clapped|claps|clapping)\s+(?:her\s+|his\s+|their\s+|the\s+)?hands\b|\bhands\s+(?:\w+ly\s+)?(clapped|claps|clapping)\b/i },
  { preset: 'pro-water-flow', subject: 'boat', subjects: ['boat', 'boats', 'ferry', 'oar', 'oars'], pattern: /\b(rowed|rows|rowing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:boats?|ferry)\b|\boars?\s+(?:\w+ly\s+)?(dipped|dips|dipping|splashed|splashes|pulled|pulls)\b/i },
  { preset: 'pro-gristmill', subject: 'spices', subjects: ['spice', 'spices', 'turmeric', 'rice', 'grain', 'mortar', 'stone'], pattern: /\b(ground|grinds|grinding)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:spices?|turmeric|rice|grain|wheat|dal|lentils?)\b/i },
  { preset: 'pro-wood-knock', subject: 'mortar', subjects: ['mortar', 'spice', 'spices', 'garlic', 'coconut', 'coconuts', 'log', 'logs', 'firewood'], pattern: /\b(pounded|pounds|pounding|crushed|crushes|crushing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:spices?|garlic|ginger)\b[^.]*\bmortar\b|\b(cracked|cracks|cracking|split|splits|splitting)\s+(?:open\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:coconuts?|logs?|firewood)\b/i },
  { preset: 'pro-steel-strike', subject: 'roof', subjects: ['roof', 'tin', 'sheet', 'sheets'], pattern: /\b(hammered|hammers|hammering|banged|bangs|banging)\s+(?:the\s+|a\s+)?(?:\w+\s+){0,2}?(?:tin\s+roof|roof|tin\s+sheets?|iron\s+sheets?)\b/i },
  { preset: 'pro-drum-beat', subject: 'drum', subjects: ['drum', 'drums'], pattern: /\b(struck|strikes|striking|hit|hits|hitting|beat|beats|beating|thumped|thumps|thumping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?drums?\b/i },
  { preset: 'pro-water-flow', subject: 'clothes', subjects: ['clothes', 'cloth', 'sari', 'shirt', 'shirts'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|wrung|wrings|wringing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:clothes|cloth|sari|shirts?|sheets?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'dishes', subjects: ['dishes', 'dish', 'plate', 'plates', 'bowl', 'bowls', 'cup', 'cups'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|stacked|stacks|stacking)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:dishes|plates?|bowls?|cups?)\b/i },
  { preset: 'pro-sand-drop', subject: 'grain', subjects: ['grain', 'seed', 'seeds', 'rice'], pattern: /\b(scattered|scatters|scattering|sprinkled|sprinkles|sprinkling)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:grain|seeds?|rice)\b/i },
  // Own-made science/transport presets no rule ever called
  // (probe 2026-12-24: sonar pinged, radar swept, hydraulic
  // press hissed, flask bubbled, electric bus hummed, battery
  // charged, scales tipped — all silent). Subject lists are
  // the guards: a phone pinging, a market tipping and a
  // charged atmosphere earn none of these.
  { preset: 'pro-sonar', subject: 'sonar', subjects: ['sonar'], pattern: /\bsonar\s+(?:\w+ly\s+)?(pinged|pings|pinging|sounded|sounds|echoed|echoes)\b/i },
  { preset: 'pro-radar-ping', subject: 'radar', subjects: ['radar'], pattern: /\bradar\s+(?:\w+ly\s+)?(pinged|pings|pinging|swept|sweeps|sweeping|scanned|scans|blipped|blips)\b/i },
  { preset: 'pro-hydraulic', subject: 'hydraulic', subjects: ['hydraulic', 'lift', 'jack'], pattern: /\bhydraulic\s+(?:lift|jack|arm|ram)\s+(?:\w+ly\s+)?(hissed|hisses|hissing|groaned|groans|whined|whines|lifted|lifts|pressed|presses)\b/i },
  { preset: 'pro-lab-bubble', subject: 'flask', subjects: ['flask', 'flasks', 'beaker', 'beakers', 'test'], pattern: /\b(?:flasks?|beakers?|test\s+tubes?)\s+(?:\w+ly\s+)?(bubbled|bubbles|bubbling|fizzed|fizzes|boiled|boils)\b/i },
  { preset: 'pro-electric-drive', subject: 'bus', subjects: ['bus', 'car', 'rickshaw', 'scooter', 'motor'], pattern: /\belectric\s+(?:bus|car|rickshaw|scooter|motor)\s+(?:\w+ly\s+)?(hummed|hums|humming|whined|whines|whirred|whirs|pulled away|drove|drives|arrived|arrives)\b/i },
  { preset: 'pro-charge-up', subject: 'battery', subjects: ['battery', 'batteries'], pattern: /\bbatter(?:y|ies)\s+(?:\w+ly\s+)?(charged|charges|charging)\b|\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?batter(?:y|ies)\b/i },
  { preset: 'pro-balance-shift', subject: 'scales', subjects: ['scale', 'scales', 'balance'], pattern: /\b(?:scales?|balance)\s+(?:\w+ly\s+)?(tipped|tips|tipping|tilted|tilts|swung|swings|settled|settles)\b/i },
  // Own-made presets no rule ever called (probe 2026-12-24):
  // turning a page, stamping a document, writing with a pen, a
  // stone landing, a cardboard box thumping, sand pouring, a
  // spring snapping, a whip cracking, a vault locking, a relay
  // clicking, a computer humming, a marker swiping, a payment
  // confirming and a receipt printing were all silent while
  // their sounds sat in the library. Object/subject lists are
  // the guards: "drew attention", "spring arrived", "stamped
  // her foot" (footsteps, below) and "swiped her card" earn
  // none of these.
  { preset: 'pro-paper-turn', subject: 'page', subjects: ['page', 'pages', 'paper', 'book'], pattern: /\bpages?\s+(?:\w+ly\s+)?(turned|flipped)\b|\b(flipped|flips|flipping)\s+through\s+(?:the\s+|her\s+|his\s+)?(?:\w+\s+)?pages?\b/i },
  { preset: 'pro-stamp', subject: 'stamp', subjects: ['stamp', 'envelope', 'paper', 'document', 'form', 'letter', 'passport'], pattern: /\bstamp\s+(?:\w+ly\s+)?(came down|thudded|landed|hit)\b/i },
  { preset: 'pro-pen-stroke', subject: 'pen', subjects: ['pen', 'pencil', 'notebook', 'paper', 'letter', 'diary', 'register', 'form', 'receipt'], pattern: /\b(?:pen|pencil)\s+(?:\w+ly\s+)?(scratched|scratches|squeaked|squeaks)\b/i },
  { preset: 'pro-stone-hit', subject: 'stone', subjects: ['stone', 'stones', 'rock', 'rocks'], pattern: /\b(?:stones?|rocks?)\s+(?:\w+ly\s+)?(hit|struck|thudded|landed|crashed|banged)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'cardboard', subjects: ['cardboard', 'box', 'boxes'], pattern: /\bcardboard\s+box(?:es)?\s+(?:\w+ly\s+)?(thudded|landed|dropped|fell|bumped|hit)\b/i },
  { preset: 'pro-sand-drop', subject: 'sand', subjects: ['sand'], pattern: /\bsand\s+(?:\w+ly\s+)?(poured|pours|trickled|trickles|fell|falls|landed|streamed|streams|ran|runs)\b/i },
  { preset: 'pro-spring-snap', subject: 'spring', subjects: ['spring', 'springs'], pattern: /\bsprings?\s+(?:\w+ly\s+)?(snapped|snaps|released|releases|sprang|popped|pops)\b/i },
  { preset: 'pro-whip-crack', subject: 'whip', subjects: ['whip', 'whips'], pattern: /\bwhips?\s+(?:\w+ly\s+)?(cracked|cracks|snapped|snaps)\b/i },
  { preset: 'pro-vault-lock', subject: 'vault', subjects: ['vault', 'vaults'], pattern: /\bvault(?:\s+door)?\s+(?:\w+ly\s+)?(locked|unlocked|clanged|shut|closed|opened)\b/i },
  { preset: 'pro-relay', subject: 'relay', subjects: ['relay', 'relays'], pattern: /\brelays?\s+(?:\w+ly\s+)?(clicked|clicks|snapped|snaps|ticked|ticks)\b/i },
  { preset: 'pro-computer-hum', subject: 'computer', subjects: ['computer', 'laptop', 'desktop'], pattern: /\b(?:computer|laptop|desktop)\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|droned|drones)\b/i },
  { preset: 'pro-marker-swipe', subject: 'marker', subjects: ['marker', 'markers', 'board'], pattern: /\bmarkers?\s+(?:\w+ly\s+)?(squeaked|squeaks|swiped|swipes|scratched|scratches)\b/i },
  { preset: 'pro-payment', subject: 'payment', subjects: ['payment', 'payments'], pattern: /\bpayments?\s+(?:\w+ly\s+)?(went through|goes through|confirmed|completed|succeeded|cleared)\b/i },
  { preset: 'pro-receipt', subject: 'receipt', subjects: ['receipt', 'receipts'], pattern: /\breceipts?\s+(?:\w+ly\s+)?(printed|came out|emerged|curled out)\b|\breceipt\s+printer\s+(?:\w+ly\s+)?(whirred|whirs|printed|prints|clicked|clicks)\b/i },
  // Own-made presets no rule ever called (probe 2026-12-24):
  // salary arriving, money transferred to an account, cash
  // withdrawn at an ATM, a pedestrian signal beeping, a
  // barcode scanner beeping and a light switch clicking were
  // all silent. Guards: salary due is not salary arrived, a
  // traffic light turning green makes no sound in life (only
  // the pedestrian signal beeps), and switching a topic is
  // not switching a light.
  { preset: 'pro-bank-transfer', subject: 'money', subjects: ['money', 'salary', 'wages', 'pension', 'remittance', 'account', 'atm', 'cash'], pattern: /\b(?:salary|wages|pension|remittance)\s+(?:\w+ly\s+)?(arrived|arrives|landed|lands|credited|came in|comes in)\b|\bmoney\s+(?:\w+ly\s+)?(transferred|transfers|credited|arrived|arrives)\b|\b(transferred|transfers|transferring|wired|wires|remitted|remits|deposited|deposits|withdrew|withdraws|withdrawing)\b[^.]*\b(?:money|cash|salary|taka|rupees?|cheque|check)\b[^.]*\b(?:account|atm|bank)\b/i },
  { preset: 'pro-traffic-signal', subject: 'signal', subjects: ['signal', 'signals'], pattern: /\b(?:traffic|pedestrian|crossing)\s+signals?\s+(?:\w+ly\s+)?(beeped|beeps|beeping|chirped|chirps|clicked|clicks)\b/i },
  { preset: 'pro-machine-beep', subject: 'scanner', subjects: ['scanner', 'scanners'], pattern: /\b(?:barcode|checkout|price)\s+scanners?\s+(?:\w+ly\s+)?(beeped|beeps|beeping)\b/i },
  { preset: 'pro-ui-toggle', subject: 'light', subjects: ['light', 'lights', 'lamp', 'lamps', 'switch'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:on|off)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:lights?|lamps?)\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:lights?|lamps?|switch)\s+(?:on|off)\b|\blight\s+switch\s+(?:\w+ly\s+)?(clicked|clicks)\b/i },
  // A leaking pipe drips (probe 2026-12-24: "water leaked
  // from the pipe" was silent; only a dripping tap sounded).
  // Subject list is the guard: news leaking is not water.
  { preset: 'pro-water-drop', subject: 'water', subjects: ['water', 'pipe', 'pipes', 'tap', 'taps', 'tank', 'tanks'], pattern: /\b(?:water|pipes?|taps?|tanks?)\s+(?:\w+ly\s+)?(leaked|leaks|leaking)\b/i },
  { preset: 'pro-bird-chirp', subject: 'bird', subjects: ['bird', 'birds'], pattern: /\bbirds?\s+(?:\w+ly\s+)?(chirped|chirps|sang|sings|called|twittered)\b/i },
  { preset: 'pro-steel-strike', subject: 'hammer', subjects: ['hammer', 'steel', 'iron', 'rail', 'anvil', 'metal'], pattern: /\bhammer\s+(?:\w+ly\s+)?(struck|strikes|banged|pounded|rang)\b/i },
  { preset: 'pro-low-rumble', subject: 'earth', subjects: ['earth', 'ground'], pattern: /\b(?:earth|ground)\s+(?:\w+ly\s+)?(shook|shakes|rumbled|trembled|quaked)\b/i },
  { preset: 'pro-deep-impact', subject: 'explosion', subjects: ['explosion', 'blast', 'bomb'], pattern: /\b(?:explosion|blast|bomb)\s+(?:\w+ly\s+)?(erupted|detonated|exploded|ripped|shook)\b|\b\w+\s+(exploded)\b/i },
  { preset: 'pro-electric-spark', subject: 'spark', subjects: ['spark', 'sparks', 'wire', 'wires'], pattern: /\bsparks?\s+(?:\w+ly\s+)?(flew|fly|crackled|showered)\b|\bwires?\s+(?:\w+ly\s+)?(crackled|sparked|hummed)\b/i },
  // Presets that existed in the library but no rule ever called:
  // ceramic/metal/earth/monitor events narrated every day stayed
  // silent while their own-made sounds sat unused.
  { preset: 'pro-ceramic-clink', subject: 'cup', subjects: ['cup', 'mug', 'plate', 'saucer', 'bowl', 'spoon', 'spoons'], pattern: /\b(?:cup|mug|plate|saucer|bowl|spoon)s?\s+(?:\w+ly\s+)?(clinked|clinks|rattled|clattered)\b/i },
  // A tapped window is thin glass tapping (probe 2026-12-24:
  // "she tapped the window" and "rain tapped the windows" were
  // silent). Object list is the guard: tapping a table, a foot
  // or a shoulder is not glass.
  { preset: 'pro-glass-tap', subject: 'glass', subjects: ['glass', 'glasses', 'window', 'windows', 'pane', 'panes'], pattern: /\b(?:glasses|glass|windows?|panes?)\s+(?:\w+ly\s+)?(clinked|clinks|tapped|taps|rattled|rattles)\b|\b(tapped|taps|tapping|rapped|raps|rapping|rattled|rattles|rattling)\s+(?:\w+\s+){0,3}?(?:on\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:windows?|panes?)\b/i },
  { preset: 'pro-metal-clatter', subject: 'chain', subjects: ['chain', 'chains'], pattern: /\bchains?\s+(?:\w+ly\s+)?(clattered|clatters|rattled|rattles|clanked|clinked)\b/i },
  { preset: 'pro-earth-slide', subject: 'landslide', subjects: ['landslide', 'mudslide', 'earth', 'soil'], pattern: /\b(?:landslide|mudslide)\s+(?:\w+ly\s+)?(buried|roared|crashed|slid|tore|swept)\b|\b(?:earth|soil)\s+(?:\w+ly\s+)?(slid|slides|gave way|collapsed)\b/i },
  { preset: 'pro-ecg-beep', subject: 'monitor', subjects: ['monitor'], pattern: /\bmonitor\s+(?:\w+ly\s+)?(beeped|beeps|flatlined|alarmed)\b/i },
  // Own-made presets created for events that had none (2026-12-24):
  // ice/branch/machine narration was honest silence only because
  // no believable sound existed. Falling snow stays silent — it
  // is near-silent in life, so silence is the match, not a gap.
  { preset: 'pro-ice-crack', subject: 'ice', subjects: ['ice'], pattern: /\bice\s+(?:\w+ly\s+)?(cracked|cracks|splintered|splinters|groaned|creaked|shattered|broke|breaks)\b/i },
  { preset: 'pro-branch-snap', subject: 'branch', subjects: ['branch', 'branches', 'twig', 'twigs'], pattern: /\b(?:branch|branches|twig|twigs)\s+(?:\w+ly\s+)?(snapped|snaps|cracked|cracks|broke|breaks|splintered|splinters)\b/i },
  { preset: 'pro-machine-beep', subject: 'machine', subjects: ['machine', 'machines', 'printer', 'oven', 'microwave'], pattern: /\b(?:machines?|printer|oven|microwave)\s+(?:\w+ly\s+)?(beeped|beeps|beeping)\b/i },
  // Dog bark and train whistle stayed silent for lack of a
  // believable preset; both are now own-made procedural recipes
  // (harmonic burst / steam chord), so the events can sound.
  { preset: 'pro-dog-bark', subject: 'dog', subjects: ['dog', 'dogs', 'puppy', 'puppies'], pattern: /\b(?:dogs?|pupp(?:y|ies))\s+(?:\w+ly\s+)?(barked|barks|barking|yelped|yelps|growled|growls)\b/i },
  { preset: 'pro-train-whistle', subject: 'train', subjects: ['train', 'whistle'], pattern: /\btrain\s+(?:\w+ly\s+)?(whistled|whistles)\b|\btrain(?:'s)? whistle\s+(blew|sounded|echoed)\b|\b(?:the|a) whistle\s+(blew|sounded|echoed)\b/i },
  // Everyday domestic/night events that stayed silent for lack of
  // a believable preset: kettle steam, cat, owl, phone. Each is
  // now an own-made procedural recipe, distinct in character —
  // a kettle is not a train whistle, a phone is not a tower bell.
  { preset: 'pro-kettle-whistle', subject: 'kettle', subjects: ['kettle'], pattern: /\bkettle\s+(?:\w+ly\s+)?(whistled|whistles|whistling|sang|screamed|shrieked)\b/i },
  // A pressure cooker whistles steam exactly as a kettle does
  // (probe 2026-12-24: "the pressure cooker whistled" was
  // silent — an everyday kitchen moment). The pressure
  // modifier owns it: a rice/slow cooker clicks and steams,
  // it does not whistle (guard in figurativeSubject).
  { preset: 'pro-kettle-whistle', subject: 'cooker', subjects: ['cooker', 'cookers', 'pressure'], pattern: /\bpressure\s+cookers?\s+(?:\w+ly\s+)?(whistled|whistles|whistling|hissed|hisses)\b/i },
  { preset: 'pro-cat-meow', subject: 'cat', subjects: ['cat', 'cats', 'kitten', 'kittens'], pattern: /\b(?:cats?|kittens?)\s+(?:\w+ly\s+)?(meowed|meows|meowing|purred|purrs|yowled|yowls)\b/i },
  { preset: 'pro-owl-hoot', subject: 'owl', subjects: ['owl', 'owls'], pattern: /\bowls?\s+(?:\w+ly\s+)?(hooted|hoots|hooting|called|calls|screeched)\b/i },
  { preset: 'pro-phone-ring', subject: 'phone', subjects: ['phone', 'phones', 'telephone'], pattern: /\b(?:phones?|telephone)\s+(?:\w+ly\s+)?(rang|rings|ringing)\b/i },
  // Farm/pond animal calls stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe with its own
  // character — a moo is not a bark, a buzz is not a phone vibrate.
  { preset: 'pro-cow-moo', subject: 'cow', subjects: ['cow', 'cows', 'bull', 'bulls', 'calf', 'calves'], pattern: /\b(?:cows?|bulls?|cal(?:f|ves))\s+(?:\w+ly\s+)?(mooed|moos|mooing|lowed|lows|bellowed|bellows)\b/i },
  { preset: 'pro-horse-neigh', subject: 'horse', subjects: ['horse', 'horses', 'pony', 'ponies'], pattern: /\b(?:horses?|pon(?:y|ies))\s+(?:\w+ly\s+)?(neighed|neighs|neighing|whinnied|whinnies|whinnying)\b/i },
  { preset: 'pro-frog-croak', subject: 'frog', subjects: ['frog', 'frogs', 'toad', 'toads'], pattern: /\b(?:frogs?|toads?)\s+(?:\w+ly\s+)?(croaked|croaks|croaking)\b/i },
  { preset: 'pro-bee-buzz', subject: 'bee', subjects: ['bee', 'bees', 'wasp', 'wasps'], pattern: /\b(?:bees?|wasps?)\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing)\b/i },
  // Farmyard dawn calls stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a bleat
  // wavers, a crow is three rough syllables, a quack is nasal
  // bursts. Sheep and goat share the throat, not the pitch.
  { preset: 'pro-sheep-bleat', subject: 'sheep', subjects: ['sheep', 'lamb', 'lambs', 'ewe', 'ewes'], pattern: /\b(?:sheep|lambs?|ewes?)\s+(?:\w+ly\s+)?(bleated|bleats|bleating|baaed|baas)\b/i },
  { preset: 'pro-goat-bleat', subject: 'goat', subjects: ['goat', 'goats'], pattern: /\bgoats?\s+(?:\w+ly\s+)?(bleated|bleats|bleating)\b/i },
  { preset: 'pro-rooster-crow', subject: 'rooster', subjects: ['rooster', 'roosters', 'cockerel', 'cockerels'], pattern: /\b(?:roosters?|cockerels?|cocks?)\s+(?:\w+ly\s+)?(crowed|crows|crowing)\b/i },
  { preset: 'pro-duck-quack', subject: 'duck', subjects: ['duck', 'ducks', 'duckling', 'ducklings'], pattern: /\b(?:ducks?|ducklings?)\s+(?:\w+ly\s+)?(quacked|quacks|quacking)\b/i },
  // Wild calls stayed silent for lack of a believable preset;
  // each is now an own-made procedural recipe — a roar is a rough
  // chest, a howl a pure climbing tone, a hiss shaped breath, a
  // cricket a train of high pulses. Wind howling and fire hissing
  // keep their own sounds; the subject decides.
  { preset: 'pro-lion-roar', subject: 'lion', subjects: ['lion', 'lions', 'tiger', 'tigers'], pattern: /\b(?:lions?|tigers?)\s+(?:\w+ly\s+)?(roared|roars|roaring|growled|growls)\b/i },
  { preset: 'pro-wolf-howl', subject: 'wolf', subjects: ['wolf', 'wolves'], pattern: /\bwol(?:f|ves)\s+(?:\w+ly\s+)?(howled|howls|howling)\b/i },
  { preset: 'pro-snake-hiss', subject: 'snake', subjects: ['snake', 'snakes', 'rattlesnake', 'rattlesnakes'], pattern: /\b(?:snakes?|rattlesnakes?)\s+(?:\w+ly\s+)?(hissed|hisses|hissing|rattled|rattles)\b/i },
  { preset: 'pro-cricket-chirp', subject: 'cricket', subjects: ['cricket', 'crickets'], pattern: /\bcrickets?\s+(?:\w+ly\s+)?(chirped|chirps|chirping)\b/i },
  // Street/kitchen/house events stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — a siren cycles, oil crackles, a floorboard groans under
  // weight, a drum is a membrane thump. A creaking door keeps its
  // wood knock; the subject decides.
  { preset: 'pro-siren-wail', subject: 'siren', subjects: ['siren', 'sirens'], pattern: /\bsirens?\s+(?:\w+ly\s+)?(wailed|wails|wailing|blared|blares|screamed|sounded)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'oil', subjects: ['oil', 'bacon', 'butter', 'pan', 'fish', 'egg', 'eggs', 'food'], pattern: /\b(?:oil|bacon|butter|pan|fish|eggs?|food)\s+(?:\w+ly\s+)?(sizzled|sizzles|sizzling|spat|spits|crackled)\b|\b(fried|fries|frying)\s+(?:the\s+|a\s+)?(?:\w+\s+){0,2}?(?:fish|eggs?|potatoes?|onions?|food|chicken|meat)\b[^.]*\b(?:oil|pan)\b/i },
  { preset: 'pro-wood-creak', subject: 'floorboard', subjects: ['floorboard', 'floorboards', 'stair', 'stairs', 'staircase', 'floor', 'board', 'boards'], pattern: /\b(?:floorboards?|stairs?|staircase|floor|boards?)\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans)\b/i },
  { preset: 'pro-drum-beat', subject: 'drum', subjects: ['drum', 'drums'], pattern: /\bdrums?\s+(?:\w+ly\s+)?(beat|beats|beating|pounded|pounds|thumped|thumps|rolled|rolls)\b/i },
  // Pocket/door/street events stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — a phone vibrates in low bursts (not a bee, not its own
  // ring), a doorbell steps ding-dong down, a balloon pops in
  // one burst, a car horn is a dual-tone blast (not a ship horn).
  { preset: 'pro-phone-buzz', subject: 'phone', subjects: ['phone', 'phones', 'telephone'], pattern: /\b(?:phones?|telephone)\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|vibrated|vibrates|vibrating)\b/i },
  // A message ping is the notification chord (probe 2026-12-24:
  // "the message pinged on her phone" was silent; the own-made
  // pro-ui-notify preset existed but no rule called it). Subject
  // list is the guard: a radar ping is not a phone message.
  { preset: 'pro-ui-notify', subject: 'message', subjects: ['message', 'messages', 'notification', 'notifications', 'phone'], pattern: /\b(?:messages?|notifications?)\s+(?:\w+ly\s+)?(pinged|pings|pinging|arrived|arrives|popped up)\b|\bphone\s+(?:\w+ly\s+)?(pinged|pings|pinging|chimed|chimes)\b/i },
  { preset: 'pro-doorbell', subject: 'doorbell', subjects: ['doorbell', 'doorbells'], pattern: /\bdoorbells?\s+(?:\w+ly\s+)?(rang|rings|ringing|chimed|chimes|buzzed|buzzes)\b/i },
  { preset: 'pro-balloon-pop', subject: 'balloon', subjects: ['balloon', 'balloons', 'bubble', 'bubbles', 'cork', 'corks', 'bottle', 'bottles'], pattern: /\b(?:balloons?|bubbles?|corks?)\s+(?:\w+ly\s+)?(popped|pops|popping|burst|bursts|bursting)\b|\bbottle\s+caps?\s+(?:\w+ly\s+)?(popped|pops|popping)\b|\b(uncorked|uncorks|uncorking)\s+(?:the\s+|a\s+)?(?:\w+\s+)?bottle\b/i },
  { preset: 'pro-car-horn', subject: 'car', subjects: ['car', 'cars', 'horn', 'bus', 'truck', 'van'], pattern: /\bcar horn\s+(honked|honks|blared|blares)\b|\b(?:cars?|bus|truck|van)\s+(?:\w+ly\s+)?(honked|honks|honking|blared|blares)\b|\b(?:the|a) horn\s+(honked|honks|blared)\b/i },
  // Alarm/crowd/kitchen/keys events stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — an alarm repeats two urgent tones (not a doorbell), a crowd
  // is a noise swell with claps, boiling is low bubbling (not oil
  // sizzling, not kettle steam), keys are bright metal strikes.
  { preset: 'pro-alarm-ring', subject: 'alarm', subjects: ['alarm', 'alarms'], pattern: /\balarms?\s+(?:clock\s+)?(?:\w+ly\s+)?(rang|rings|ringing|blared|blares|sounded|sounds|wailed|wails|beeped|beeps)\b/i },
  { preset: 'pro-crowd-cheer', subject: 'crowd', subjects: ['crowd', 'crowds', 'audience', 'fans'], pattern: /\b(?:crowds?|audience|fans)\s+(?:\w+ly\s+)?(cheered|cheers|cheering|applauded|applauds|clapped|claps|clapping|roared|roars)\b/i },
  { preset: 'pro-water-boil', subject: 'water', subjects: ['water', 'soup', 'stew', 'kettle', 'pot', 'rice', 'milk', 'curry', 'dal'], pattern: /\b(?:water|soup|stew|kettle|pot|rice|milk|curry|dal)\s+(?:\w+ly\s+)?(boiled|boils|boiling|simmered|simmers|simmering|bubbled|bubbles|bubbling)\b/i },
  { preset: 'pro-keys-jingle', subject: 'keys', subjects: ['keys', 'key'], pattern: /\bkeys?\s+(?:\w+ly\s+)?(jingled|jingles|jingling|jangled|jangles|rattled|rattles|clinked|clinks|turned|turns|clicked|clicks)\b/i },
  // Room/corridor/desk events stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — a baby wails in two cries, footsteps are alternating heel
  // strikes, a typewriter clacks in a train of key strikes (not
  // the single type-key of an animation), a match scrapes then
  // flares. Keys jingling and a camera clicking keep their own.
  { preset: 'pro-baby-cry', subject: 'baby', subjects: ['baby', 'babies', 'infant', 'infants', 'newborn', 'newborns'], pattern: /\b(?:bab(?:y|ies)|infants?|newborns?)\s+(?:\w+ly\s+)?(cried|cries|crying|wailed|wails|wailing|screamed|screams|screaming)\b/i },
  // Stomping is footsteps with weight (probe 2026-12-24: "he
  // stomped the mud from his boots" was silent). Object list is
  // the guard: stamping a letter or stomping out a fire is not
  // footsteps.
  { preset: 'pro-footsteps', subject: 'footsteps', subjects: ['footstep', 'footsteps', 'heel', 'heels', 'boot', 'boots', 'shoe', 'shoes', 'foot', 'feet'], pattern: /\b(?:footsteps?|heels?|boots?|shoes?|feet|foot)\s+(?:\w+ly\s+)?(echoed|echoes|clicked|clicks|clacked|clacks|thudded|thuds|crunched|crunches|approached|approaches|retreated|retreats|stomped|stomps|stamped|stamps)\b|\b(stomped|stomps|stomping|stamped|stamps|stamping)\s+(?:(?:the|her|his|their)\s+)?(?:\w+\s+){0,3}?(?:boots|shoes|feet|foot)\b|\b(stomped|stomps|stomping)\s+(?:across|through|around|into)\b/i },
  { preset: 'pro-typewriter-clack', subject: 'typewriter', subjects: ['typewriter', 'typewriters', 'keyboard', 'keyboards'], pattern: /\b(?:typewriters?|keyboards?)\s+(?:\w+ly\s+)?(clicked|clicks|clacked|clacks|clattered|clatters|rattled|rattles)\b/i },
  { preset: 'pro-match-strike', subject: 'match', subjects: ['match', 'matches'], pattern: /\bmatch(?:es)?\s+(?:\w+ly\s+)?(flared|flares|flaring|lit|ignited|ignites|hissed|hisses|caught)\b/i },
  // Body/household events stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a sneeze
  // inhales then bursts, a cough repeats rough bursts, a child's
  // laugh is bright voiced pulses (an adult laughing stays
  // silent rather than borrowing a child's voice), a zipper is a
  // tooth-rate click train. Sneezing/coughing verbs are
  // unambiguous, so a pronoun subject earns the sound too.
  { preset: 'pro-sneeze', subject: 'sneeze', subjects: ['sneeze', 'man', 'men', 'woman', 'women', 'girl', 'girls', 'boy', 'boys', 'child', 'children', 'baby', 'babies', 'grandfather', 'grandmother', 'mother', 'father', 'sister', 'brother', 'teacher', 'doctor', 'farmer', 'keeper'], pattern: /\b(?:she|he|they|man|men|woman|women|girl|girls|boy|boys|child|children|baby|babies|grandfather|grandmother|mother|father|sister|brother|teacher|doctor|farmer|keeper)\s+(?:\w+ly\s+)?(sneezed|sneezes|sneezing)\b|\bsneeze\s+(echoed|rang out)\b/i },
  { preset: 'pro-cough', subject: 'cough', subjects: ['cough', 'man', 'men', 'woman', 'women', 'girl', 'girls', 'boy', 'boys', 'child', 'children', 'baby', 'babies', 'grandfather', 'grandmother', 'mother', 'father', 'sister', 'brother', 'teacher', 'doctor', 'farmer', 'keeper'], pattern: /\b(?:she|he|they|man|men|woman|women|girl|girls|boy|boys|child|children|baby|babies|grandfather|grandmother|mother|father|sister|brother|teacher|doctor|farmer|keeper)\s+(?:\w+ly\s+)?(coughed|coughs|coughing)\b|\bcough\s+(echoed|rang out)\b/i },
  { preset: 'pro-child-laugh', subject: 'child', subjects: ['child', 'children', 'baby', 'babies', 'infant', 'infants', 'toddler', 'toddlers'], pattern: /\b(?:child|children|bab(?:y|ies)|infants?|toddlers?)\s+(?:\w+ly\s+)?(laughed|laughs|laughing|giggled|giggles|giggling)\b|\b(?:child|children|toddlers?)\s+(?:\w+ly\s+)?(roared|roars) with laughter\b/i },
  { preset: 'pro-zipper', subject: 'zipper', subjects: ['zipper', 'zippers'], pattern: /\bzippers?\s+(?:\w+ly\s+)?(zipped|zips|zipping|unzipped|unzips|closed|opened)\b/i },
  // Sewing-table and body events stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — scissors shear in bright paired clicks, a yawn is one slow
  // voiced inhale, a hiccup a sharp glottal catch, a hum four
  // closed-mouth notes. Yawning/hiccuping/humming verbs belong
  // to people here: a chasm yawning, a plan hiccuping and a
  // machine humming keep their silence or their own sounds.
  // Bare "cut" earns the shear only when scissors/shears are
  // named as the instrument (probe 2026-12-24: "she cut the
  // cloth with scissors" was silent; cutting with a knife may
  // be a knife, so "cut the cloth" alone stays silent).
  { preset: 'pro-scissors-snip', subject: 'scissors', subjects: ['scissors', 'shears'], pattern: /\b(?:scissors|shears)\s+(?:\w+ly\s+)?(snipped|snips|snipping|clipped|clips|clipping|cut|cuts|cutting)\b|\b(cut|cuts|cutting)\s+(?:\w+\s+){0,4}?with\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:scissors|shears)\b/i },
  { preset: 'pro-yawn', subject: 'yawn', subjects: ['yawn', 'man', 'men', 'woman', 'women', 'girl', 'girls', 'boy', 'boys', 'child', 'children', 'baby', 'babies', 'grandfather', 'grandmother', 'mother', 'father', 'sister', 'brother', 'teacher', 'doctor', 'farmer', 'keeper'], pattern: /\b(?:she|he|they|man|men|woman|women|girl|girls|boy|boys|child|children|baby|babies|grandfather|grandmother|mother|father|sister|brother|teacher|doctor|farmer|keeper)\s+(?:\w+ly\s+)?(yawned|yawns|yawning)\b|\byawn\s+(escaped|echoed)\b/i },
  { preset: 'pro-hiccup', subject: 'hiccup', subjects: ['hiccup', 'man', 'men', 'woman', 'women', 'girl', 'girls', 'boy', 'boys', 'child', 'children', 'baby', 'babies', 'grandfather', 'grandmother', 'mother', 'father', 'sister', 'brother', 'teacher', 'doctor', 'farmer', 'keeper'], pattern: /\b(?:she|he|they|man|men|woman|women|girl|girls|boy|boys|child|children|baby|babies|grandfather|grandmother|mother|father|sister|brother|teacher|doctor|farmer|keeper)\s+(?:\w+ly\s+)?(hiccuped|hiccupped|hiccups|hiccuping|hiccupping)\b|\bhiccup\s+(escaped|echoed)\b/i },
  { preset: 'pro-hum', subject: 'hum', subjects: ['hum', 'man', 'men', 'woman', 'women', 'girl', 'girls', 'boy', 'boys', 'child', 'children', 'grandfather', 'grandmother', 'mother', 'father', 'sister', 'brother', 'teacher', 'doctor', 'farmer', 'keeper'], pattern: /\b(?:she|he|they|man|men|woman|women|girl|girls|boy|boys|child|children|grandfather|grandmother|mother|father|sister|brother|teacher|doctor|farmer|keeper)\s+(?:\w+ly\s+)?(hummed|hums|humming)\b/i },
  // Housework and an adult's laugh stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — an adult laugh is chesty falling pulses (a child keeps the
  // giggle, never the other way round), a vacuum is motor drone
  // under suction noise (not a person humming), a sewing machine
  // clatters needle strikes, a broom swishes in bristle strokes.
  // "Machine" alone is not a sewing subject: a plain machine
  // whirring must not borrow the needle.
  { preset: 'pro-adult-laugh', subject: 'laugh', subjects: ['laugh', 'laughter', 'man', 'men', 'woman', 'women', 'grandfather', 'grandmother', 'mother', 'father', 'sister', 'brother', 'teacher', 'doctor', 'farmer', 'keeper'], pattern: /\b(?:she|he|they|man|men|woman|women|grandfather|grandmother|mother|father|sister|brother|teacher|doctor|farmer|keeper)\s+(?:\w+ly\s+)?(laughed|laughs|laughing|chuckled|chuckles|chuckling|guffawed|guffaws)\b|\b(?:she|he|they|man|men|woman|women|grandfather|grandmother|mother|father|sister|brother|teacher|doctor|farmer|keeper)\s+(?:\w+ly\s+)?(roared|roars) with laughter\b|\blaughter\s+(echoed|rang out|erupted|roared)\b/i },
  { preset: 'pro-vacuum', subject: 'vacuum', subjects: ['vacuum'], pattern: /\bvacuum(?:\s+cleaner)?\s+(?:\w+ly\s+)?(hummed|hums|humming|roared|roars|whirred|whirs|ran|runs|droned|drones|sucked|sucks)\b|\b(?:she|he|they|man|men|woman|women|mother|father|sister|brother|keeper)\s+(?:\w+ly\s+)?(vacuumed|vacuums|vacuuming)\b/i },
  { preset: 'pro-sewing-machine', subject: 'sewing', subjects: ['sewing', 'needle', 'needles'], pattern: /\bsewing\s+machine\s+(?:\w+ly\s+)?(whirred|whirs|clattered|clatters|hummed|hums|rattled|rattles|clicked|clicks|ran|runs)\b|\bneedles?\s+(?:\w+ly\s+)?(clicked|clicks|clacked|clacks|tapped|taps)\b/i },
  { preset: 'pro-broom-sweep', subject: 'broom', subjects: ['broom', 'brooms'], pattern: /\bbrooms?\s+(?:\w+ly\s+)?(swept|sweeps|sweeping|swished|swishes|swishing|brushed|brushes)\b/i },
  // Bathroom/building/laundry events stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — a shower sprays steady droplet noise, a flush surges then
  // refills, an elevator dings one clean bell note (a microwave
  // or oven timer dinging is the same arrival note), a washing
  // machine rumbles and sloshes as its drum turns. A baby shower
  // running late and cheeks flushing with anger make no sound.
  { preset: 'pro-shower-spray', subject: 'shower', subjects: ['shower', 'showers'], pattern: /\bshowers?\s+(?:\w+ly\s+)?(ran|runs|running|sprayed|sprays|spraying|poured|pours|hissed|hisses)\b/i },
  { preset: 'pro-toilet-flush', subject: 'toilet', subjects: ['toilet', 'toilets'], pattern: /\btoilets?\s+(?:\w+ly\s+)?(flushed|flushes|flushing|gurgled|gurgles)\b/i },
  { preset: 'pro-elevator-ding', subject: 'elevator', subjects: ['elevator', 'elevators', 'lift', 'lifts', 'microwave', 'oven', 'fryer'], pattern: /\b(?:elevators?|lifts?|microwave|oven|air\s+fryers?|bread\s+makers?)\s+(?:\w+ly\s+)?(dinged|dings|dinging|chimed|chimes)\b/i },
  // An arriving lift dings its arrival (probe 2026-12-24:
  // "the lift doors opened" had no event; the ding is the
  // arrival moment). A delivered microwave arriving earns
  // none of it, so arrival belongs to elevator/lift only.
  { preset: 'pro-elevator-ding', subject: 'elevator', subjects: ['elevator', 'elevators', 'lift', 'lifts'], pattern: /\b(?:elevators?|lifts?)\s+(?:\w+ly\s+)?(arrived|arrives|arriving)\b|\b(?:elevator|lift)\s+doors?\s+(?:\w+ly\s+)?(opened|opens|opening)\b/i },
  { preset: 'pro-washing-machine', subject: 'washing', subjects: ['washing', 'washer', 'washers'], pattern: /\bwashing\s+machine\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|whirred|whirs|clunked|clunks|shook|shakes|spun|spins|ran|runs)\b|\bwashers?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|whirred|whirs|clunked|clunks|shook|shakes|spun|spins)\b/i },
  // Kitchen/room appliances stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a blender
  // climbs as its blades catch, a fan whooshes at blade-pass rate,
  // a fridge idles on a steady compressor hum, a dishwasher sprays
  // in slow rotations. A fan club cheering, a fridge magnet and a
  // person blending into a crowd make none of these sounds, and a
  // plain machine whirring still borrows none of them.
  { preset: 'pro-blender', subject: 'blender', subjects: ['blender', 'blenders'], pattern: /\bblenders?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|roared|roars|hummed|hums|buzzed|buzzes|ground|grinds|rattled|rattles|spun|spins)\b/i },
  { preset: 'pro-fan', subject: 'fan', subjects: ['fan', 'fans'], pattern: /\bfans?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|humming|spun|spins|spinning|rattled|rattles)\b/i },
  { preset: 'pro-fridge-hum', subject: 'fridge', subjects: ['fridge', 'fridges', 'refrigerator', 'refrigerators'], pattern: /\b(?:fridges?|refrigerators?)\s+(?:\w+ly\s+)?(hummed|hums|humming|rattled|rattles|buzzed|buzzes|droned|drones|whirred|whirs|clunked|clunks)\b/i },
  { preset: 'pro-dishwasher', subject: 'dishwasher', subjects: ['dishwasher', 'dishwashers'], pattern: /\bdishwashers?\s+(?:\w+ly\s+)?(hummed|hums|humming|sloshed|sloshes|whirred|whirs|rumbled|rumbles|sprayed|sprays|ran|runs|rinsed|rinses)\b/i },
  // Breakfast/desk appliances stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — a toaster springs its toast up with a click and a chirp,
  // coffee percolates in rising bubble blips, a hair dryer roars
  // forced air over a fast motor, a printer buzzes in carriage
  // passes. The toast of the town and a coffee table make none
  // of these sounds, and a plain machine still borrows none.
  { preset: 'pro-toaster-pop', subject: 'toaster', subjects: ['toaster', 'toasters', 'toast'], pattern: /\btoasters?\s+(?:\w+ly\s+)?(popped|pops|popping|clicked|clicks|sprang|springs)\b|\btoast\s+(?:\w+ly\s+)?(popped|pops|popping|sprang|springs|jumped|jumps)\b/i },
  { preset: 'pro-coffee-percolator', subject: 'coffee', subjects: ['coffee', 'percolator', 'percolators'], pattern: /\bcoffee(?:\s+maker)?\s+(?:\w+ly\s+)?(percolated|percolates|percolating|bubbled|bubbles|brewed|brews|dripped|drips|gurgled|gurgles)\b|\bpercolators?\s+(?:\w+ly\s+)?(percolated|percolates|bubbled|bubbles|gurgled|gurgles)\b/i },
  { preset: 'pro-hair-dryer', subject: 'dryer', subjects: ['dryer', 'dryers'], pattern: /\b(?:hair\s+)?dryers?\s+(?:\w+ly\s+)?(roared|roars|roaring|whirred|whirs|whirring|hummed|hums|blew|blows|screamed|screams)\b/i },
  { preset: 'pro-printer', subject: 'printer', subjects: ['printer', 'printers'], pattern: /\bprinters?\s+(?:\w+ly\s+)?(printed|prints|printing|whirred|whirs|clicked|clicks|clattered|clatters|churned|churns|fed|feeds|hummed|hums)\b/i },
  // Kitchen/house events stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a
  // microwave drones under its cooling fan (its ding and beep
  // keep their own presets), an oven ticks as its metal heats
  // (not a clock), a garage door rumbles on its rollers, a gate
  // buzzer buzzes the latch open. A gate buzzing with excitement
  // and a plain door opening make none of these sounds.
  { preset: 'pro-microwave', subject: 'microwave', subjects: ['microwave', 'microwaves'], pattern: /\bmicrowaves?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|buzzed|buzzes|droned|drones|ran|runs)\b/i },
  { preset: 'pro-oven-tick', subject: 'oven', subjects: ['oven', 'ovens'], pattern: /\bovens?\s+(?:\w+ly\s+)?(ticked|ticks|ticking|clicked|clicks|clinked|clinks)\b/i },
  { preset: 'pro-garage-door', subject: 'garage', subjects: ['garage'], pattern: /\bgarage\s+door\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|clattered|clatters|groaned|groans|rolled|rolls|opened|opens|closed|closes|shook|shakes)\b/i },
  { preset: 'pro-gate-buzz', subject: 'gate', subjects: ['gate', 'gates', 'intercom', 'buzzer'], pattern: /\b(?:gates?|intercom|buzzer)\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing)\b/i },
  // A kettle clicking off and garden/workshop engines stayed
  // silent for lack of a believable preset; each is now an
  // own-made procedural recipe — the kettle's thermostat clicks
  // as its steam dies (not its whistle), a mower putters, a
  // drill whines upward as the bit bites, a chainsaw revs
  // rough. A different kettle of fish and a fire drill make
  // none of these sounds.
  { preset: 'pro-kettle-click', subject: 'kettle', subjects: ['kettle', 'kettles'], pattern: /\bkettles?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|switched off|switches off|turned off|turns off|shut off|shuts off)\b/i },
  { preset: 'pro-lawn-mower', subject: 'mower', subjects: ['mower', 'mowers'], pattern: /\b(?:lawn\s+)?mowers?\s+(?:\w+ly\s+)?(roared|roars|sputtered|sputters|hummed|hums|whirred|whirs|rumbled|rumbles|ran|runs|started|starts)\b/i },
  { preset: 'pro-drill', subject: 'drill', subjects: ['drill', 'drills'], pattern: /\bdrills?\s+(?:\w+ly\s+)?(whirred|whirs|whined|whines|screeched|screeches|buzzed|buzzes|spun|spins|started|starts)\b/i },
  { preset: 'pro-chainsaw', subject: 'chainsaw', subjects: ['chainsaw', 'chainsaws'], pattern: /\bchainsaws?\s+(?:\w+ly\s+)?(roared|roars|screamed|screams|whined|whines|revved|revs|sputtered|sputters|buzzed|buzzes|started|starts)\b/i },
  // Laundry/room/garden appliances stayed silent for lack of a
  // believable preset; each is now an own-made procedural recipe
  // — a steam iron hisses in bursts (not a snake, not oil), an
  // air conditioner hums under its fan wash (hair conditioner
  // makes no sound), an electric razor buzzes at cutting rate,
  // a leaf blower roars forced air. An iron fist and ironing out
  // differences make none of these sounds.
  { preset: 'pro-steam-iron', subject: 'iron', subjects: ['iron', 'irons'], pattern: /\birons?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|steamed|steams|steaming|sizzled|sizzles|clicked|clicks)\b/i },
  { preset: 'pro-air-conditioner', subject: 'conditioner', subjects: ['conditioner', 'conditioners'], pattern: /\bair\s+conditioners?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|rattled|rattles|droned|drones|ran|runs|clicked|clicks)\b/i },
  { preset: 'pro-electric-razor', subject: 'razor', subjects: ['razor', 'razors'], pattern: /\brazors?\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|hummed|hums|whirred|whirs)\b/i },
  { preset: 'pro-leaf-blower', subject: 'blower', subjects: ['blower', 'blowers'], pattern: /\b(?:leaf\s+)?blowers?\s+(?:\w+ly\s+)?(roared|roars|roaring|whined|whines|hummed|hums|blew|blows|screamed|screams)\b/i },
  // A stove igniter, a hedge trimmer, a pressure washer and a
  // kettle switching on stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — igniter
  // clicks then gas catching (not the kettle clicking off), a
  // reciprocating blade buzz, a pump under a fierce spray, and
  // the kettle lever going down as the element wakes (the
  // opposite gesture to clicking off). Trimming a budget and
  // pressure mounting make none of these sounds.
  { preset: 'pro-stove-ignition', subject: 'stove', subjects: ['stove', 'stoves', 'burner', 'burners', 'hob', 'hobs'], pattern: /\b(?:gas\s+)?(?:stoves?|burners?|hobs?)\s+(?:\w+ly\s+)?(clicked|clicks|clicking|ignited|ignites|whooshed|whooshes|lit|hissed|hisses)\b/i },
  { preset: 'pro-hedge-trimmer', subject: 'trimmer', subjects: ['trimmer', 'trimmers'], pattern: /\b(?:hedge\s+)?trimmers?\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|whirred|whirs|hummed|hums|clattered|clatters|roared|roars)\b/i },
  { preset: 'pro-pressure-washer', subject: 'washer', subjects: ['washer', 'washers'], pattern: /\bpressure\s+washers?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|roared|roars|sprayed|sprays|whined|whines)\b/i },
  { preset: 'pro-kettle-on', subject: 'kettle', subjects: ['kettle', 'kettles'], pattern: /\bkettles?\s+(?:\w+ly\s+)?(switched on|switches on|turned on|turns on)\b/i },
  // Countertop/yard appliances stayed silent, and a snow blower
  // borrowed the leaf blower's turbine — each is now an own-made
  // procedural recipe: an air fryer's fan wash (its ding keeps
  // the arrival note), a bread maker's kneading thumps, ice
  // cubes clattering into a bin, a snow blower's auger churn.
  // Frying an egg names no air fryer, and breaking the ice is
  // not an ice maker, so they make none of these sounds.
  { preset: 'pro-air-fryer', subject: 'fryer', subjects: ['fryer', 'fryers'], pattern: /\bair\s+fryers?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|roared|roars|buzzed|buzzes|ran|runs)\b/i },
  { preset: 'pro-bread-maker', subject: 'maker', subjects: ['maker', 'makers'], pattern: /\bbread\s+(?:makers?|machines?)\s+(?:\w+ly\s+)?(hummed|hums|humming|thumped|thumps|kneaded|kneads|whirred|whirs|rumbled|rumbles|ran|runs)\b/i },
  { preset: 'pro-ice-maker', subject: 'maker', subjects: ['maker', 'makers'], pattern: /\bice\s+makers?\s+(?:\w+ly\s+)?(clattered|clatters|rattled|rattles|dropped|drops|clicked|clicks|hummed|hums)\b/i },
  { preset: 'pro-snow-blower', subject: 'blower', subjects: ['blower', 'blowers'], pattern: /\bsnow\s+blowers?\s+(?:\w+ly\s+)?(roared|roars|roaring|whined|whines|hummed|hums|sputtered|sputters|churned|churns)\b/i },
  // Countertop cookers and room-air appliances stayed silent for
  // lack of a believable preset; each is now an own-made
  // procedural recipe — a rice cooker's lever clicks before its
  // simmer (not a kettle clicking off), a slow cooker murmurs
  // lazy bubbles (not a rolling boil), a dehumidifier hums under
  // its fan wash, a humidifier mists soft hiss. A plain cooker
  // names neither cooker, and the modifier keeps rice/slow and
  // humidifier/dehumidifier apart (see figurativeSubject).
  { preset: 'pro-rice-cooker', subject: 'cooker', subjects: ['cooker', 'cookers'], pattern: /\brice\s+cookers?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|switched on|switches on|switched off|switches off|turned on|turns on|turned off|turns off|steamed|steams|bubbled|bubbles)\b/i },
  { preset: 'pro-slow-cooker', subject: 'cooker', subjects: ['cooker', 'cookers'], pattern: /\bslow\s+cookers?\s+(?:\w+ly\s+)?(bubbled|bubbles|bubbling|simmered|simmers|simmering|gurgled|gurgles|hummed|hums)\b/i },
  { preset: 'pro-dehumidifier', subject: 'dehumidifier', subjects: ['dehumidifier', 'dehumidifiers'], pattern: /\bdehumidifiers?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|rattled|rattles|droned|drones|ran|runs|dripped|drips)\b/i },
  { preset: 'pro-humidifier', subject: 'humidifier', subjects: ['humidifier', 'humidifiers'], pattern: /\bhumidifiers?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|hummed|hums|bubbled|bubbles|gurgled|gurgles|ran|runs|misted|mists)\b/i },
  // Countertop prep appliances stayed silent for lack of a
  // believable preset — and switching an espresso machine on
  // borrowed the conveyor, a food processor the microwave.
  // Each is now an own-made procedural recipe: an espresso
  // machine pumps and steams (not a kettle, not percolating
  // coffee), a juicer grinds as it climbs, a food processor
  // pulses in chopped bursts, a stand mixer turns its beater
  // slowly through batter. A plain processor names no kitchen
  // appliance (see figurativeSubject), an audio or concrete
  // mixer is not mixing batter, and processing the news or
  // mixing with a crowd makes none of these sounds.
  { preset: 'pro-espresso-machine', subject: 'espresso', subjects: ['espresso'], pattern: /\bespresso\s+machine\s+(?:\w+ly\s+)?(hissed|hisses|hissing|gurgled|gurgles|sputtered|sputters|steamed|steams|pumped|pumps|whirred|whirs|hummed|hums)\b|\b(pulled|pulls|pulling) a shot of espresso\b/i },
  { preset: 'pro-juicer', subject: 'juicer', subjects: ['juicer', 'juicers'], pattern: /\bjuicers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|roared|roars|hummed|hums|ground|grinds|rattled|rattles|spun|spins)\b/i },
  { preset: 'pro-food-processor', subject: 'processor', subjects: ['processor', 'processors'], pattern: /\bfood\s+processors?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|pulsed|pulses|pulsing|chopped|chops|hummed|hums|roared|roars|ground|grinds|rattled|rattles)\b/i },
  { preset: 'pro-stand-mixer', subject: 'mixer', subjects: ['mixer', 'mixers'], pattern: /\b(?:stand\s+)?mixers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|humming|whipped|whips|kneaded|kneads|spun|spins|rattled|rattles)\b/i },
  // House heating/power plant stayed silent for lack of a
  // believable preset; each is now an own-made procedural
  // recipe — a water heater rumbles in its tank, a furnace
  // roars its burner and blower, a boiler clanks its steam
  // pipes, a generator putters under an electrical hum. A
  // plain heater names no water heater (see figurativeSubject),
  // a boiler room is a place, and generating ideas or heat in
  // an argument makes none of these sounds.
  { preset: 'pro-water-heater', subject: 'heater', subjects: ['heater', 'heaters'], pattern: /\bwater\s+heaters?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|hummed|hums|humming|clicked|clicks|clunked|clunks|popped|pops|gurgled|gurgles|ran|runs|kicked on)\b/i },
  { preset: 'pro-furnace', subject: 'furnace', subjects: ['furnace', 'furnaces'], pattern: /\bfurnaces?\s+(?:\w+ly\s+)?(roared|roars|roaring|hummed|hums|humming|whooshed|whooshes|blasted|blasts|rumbled|rumbles|kicked on|lit|ignited|ignites)\b/i },
  { preset: 'pro-boiler', subject: 'boiler', subjects: ['boiler', 'boilers'], pattern: /\bboilers?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|hissed|hisses|hissing|rumbled|rumbles|banged|bangs|hummed|hums|whistled|whistles|kicked on)\b/i },
  { preset: 'pro-generator', subject: 'generator', subjects: ['generator', 'generators'], pattern: /\bgenerators?\s+(?:\w+ly\s+)?(hummed|hums|humming|roared|roars|puttered|putters|sputtered|sputters|droned|drones|ran|runs|kicked on|started|starts)\b/i },
  // House heat/water plant stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a
  // radiator hisses and clanks as its pipes expand, a pump
  // thumps in slow strokes under its motor, a space heater
  // washes one room with fan air (the space modifier owns it,
  // a plain heater earns neither heater sound), a thermostat
  // clicks its relay. Pumping iron and a heart pumping make
  // none of these sounds.
  { preset: 'pro-radiator', subject: 'radiator', subjects: ['radiator', 'radiators'], pattern: /\bradiators?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|clanked|clanks|clanking|ticked|ticks|banged|bangs|gurgled|gurgles|steamed|steams|rattled|rattles|kicked on)\b/i },
  { preset: 'pro-pump', subject: 'pump', subjects: ['pump', 'pumps'], pattern: /\b(?:sump\s+|heat\s+|water\s+|well\s+)?pumps?\s+(?:\w+ly\s+)?(hummed|hums|humming|thumped|thumps|chugged|chugs|whirred|whirs|rumbled|rumbles|ran|runs|kicked on|cycled|cycles|squeaked|squeaks|creaked|creaks)\b/i },
  { preset: 'pro-space-heater', subject: 'heater', subjects: ['heater', 'heaters'], pattern: /\bspace\s+heaters?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|clicked|clicks|ticked|ticks|rattled|rattles|droned|drones|ran|runs|kicked on)\b/i },
  { preset: 'pro-thermostat', subject: 'thermostat', subjects: ['thermostat', 'thermostats'], pattern: /\bthermostats?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|ticked|ticks|snapped|snaps|kicked on)\b/i },
  // Room-air/water treatment and wet cleaning stayed silent for
  // lack of a believable preset; each is now an own-made
  // procedural recipe — an air purifier washes room air softly
  // (a plain purifier may treat water, so the air modifier owns
  // it), a water softener gurgles through regeneration (fabric
  // softener is a bottle, so the water modifier owns it), a mop
  // sloshes wet strokes (not a broom's dry swish). Mopping as a
  // verb names its tool, as vacuuming now does above; sweeping
  // alone still does not, because a sweep may be an election.
  { preset: 'pro-air-purifier', subject: 'purifier', subjects: ['purifier', 'purifiers'], pattern: /\bair\s+purifiers?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|droned|drones|rattled|rattles|ran|runs|kicked on)\b/i },
  { preset: 'pro-water-softener', subject: 'softener', subjects: ['softener', 'softeners'], pattern: /\bwater\s+softeners?\s+(?:\w+ly\s+)?(hummed|hums|humming|gurgled|gurgles|clunked|clunks|cycled|cycles|ran|runs|regenerated|regenerates|kicked on)\b/i },
  { preset: 'pro-mop-slosh', subject: 'mop', subjects: ['mop', 'mops'], pattern: /\bmops?\s+(?:\w+ly\s+)?(sloshed|sloshes|squeaked|squeaks|swished|swishes)\b|\b(?:she|he|they|man|men|woman|women|mother|father|sister|brother|keeper)\s+(?:\w+ly\s+)?(mopped|mops|mopping)\b/i },
  // Small kitchen/bathroom motors stayed silent for lack of a
  // believable preset; each is now an own-made procedural
  // recipe — a disposal chews scraps in grinding chops, a
  // coffee grinder cracks beans as it climbs (a plain grinder
  // may be pepper or meat, so the coffee modifier owns it), an
  // electric toothbrush buzzes thin and high (a manual brush
  // cannot buzz, and brushing teeth alone names no motor), a
  // can opener turns its gear against the rim (opening a can
  // alone may be manual, so only its whirr or switch earns it).
  { preset: 'pro-garbage-disposal', subject: 'disposal', subjects: ['disposal', 'disposals'], pattern: /\b(?:garbage\s+)?disposals?\s+(?:\w+ly\s+)?(ground|grinds|grinding|whirred|whirs|roared|roars|hummed|hums|rattled|rattles|churned|churns|ran|runs)\b/i },
  { preset: 'pro-coffee-grinder', subject: 'grinder', subjects: ['grinder', 'grinders'], pattern: /\bcoffee\s+grinders?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|ground|grinds|grinding|hummed|hums|buzzed|buzzes|rattled|rattles|roared|roars)\b/i },
  { preset: 'pro-electric-toothbrush', subject: 'toothbrush', subjects: ['toothbrush', 'toothbrushes'], pattern: /\b(?:electric\s+)?toothbrush(?:es)?\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|hummed|hums|humming|whirred|whirs|vibrated|vibrates)\b/i },
  { preset: 'pro-can-opener', subject: 'opener', subjects: ['opener', 'openers'], pattern: /\b(?:electric\s+)?can\s+openers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|buzzed|buzzes|ground|grinds|clicked|clicks)\b/i },
  // Grooming/kitchen percussive motors stayed silent for lack
  // of a believable preset; each is now an own-made procedural
  // recipe — hair clippers chatter at blade rate, a water
  // flosser pulses its jet (flossing teeth alone may be string,
  // so the water modifier owns it), an electric knife saws in
  // reciprocating strokes (a plain knife and carving alone may
  // be manual, so the electric modifier owns it), a massage
  // gun thumps deep percussion (a plain gun earns none of it).
  { preset: 'pro-hair-clippers', subject: 'clippers', subjects: ['clippers'], pattern: /\b(?:hair\s+|electric\s+)?clippers\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|hummed|hums|whirred|whirs|rattled|rattles|clattered|clatters)\b/i },
  { preset: 'pro-water-flosser', subject: 'flosser', subjects: ['flosser', 'flossers'], pattern: /\bwater\s+flossers?\s+(?:\w+ly\s+)?(hummed|hums|humming|buzzed|buzzes|whirred|whirs|pulsed|pulses|sprayed|sprays|sputtered|sputters)\b/i },
  { preset: 'pro-electric-knife', subject: 'knife', subjects: ['knife', 'knives'], pattern: /\belectric\s+(?:knife|knives)\s+(?:\w+ly\s+)?(whirred|whirs|whirring|buzzed|buzzes|hummed|hums|sawed|saws|rattled|rattles)\b/i },
  { preset: 'pro-massage-gun', subject: 'gun', subjects: ['gun', 'guns'], pattern: /\bmassage\s+guns?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|hummed|hums|buzzed|buzzes|whirred|whirs|pounded|pounds|hammered|hammers)\b/i },
  // Grooming/bedroom motors stayed silent for lack of a
  // believable preset; each is now an own-made procedural
  // recipe — a nose/beard trimmer buzzes thin (the hedge
  // trimmer keeps its garden blade), an epilator snaps its
  // tweezer discs, a lint remover shaves fuzz under mesh
  // (a plain remover/shaver names no appliance), a heated
  // blanket clicks its controller and hums faintly (a plain
  // blanket is silent cloth).
  { preset: 'pro-grooming-trimmer', subject: 'trimmer', subjects: ['trimmer', 'trimmers'], pattern: /\b(?:nose|beard|hair|electric)\s+trimmers?\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|hummed|hums|whirred|whirs|rattled|rattles)\b/i },
  { preset: 'pro-epilator', subject: 'epilator', subjects: ['epilator', 'epilators'], pattern: /\bepilators?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|buzzed|buzzes|hummed|hums|rattled|rattles|clicked|clicks)\b/i },
  { preset: 'pro-lint-remover', subject: 'remover', subjects: ['remover', 'removers', 'shaver', 'shavers'], pattern: /\b(?:lint|fabric)\s+(?:removers?|shavers?)\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|whirred|whirs|hummed|hums|rattled|rattles)\b/i },
  { preset: 'pro-heated-blanket', subject: 'blanket', subjects: ['blanket', 'blankets'], pattern: /\b(?:heated|electric)\s+blankets?\s+(?:\w+ly\s+)?(hummed|hums|humming|clicked|clicks|buzzed|buzzes|kicked on)\b/i },
  // Workshop power tools stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — an
  // angle grinder screams abrasive grit (a coffee grinder keeps
  // its beans, a plain grinder names no tool), a circular saw
  // whines its toothed blade (a plain saw may be manual, and
  // seeing is not sawing), an orbital sander washes abrasive
  // noise (sanding by hand earns no motor), an air compressor
  // chugs its piston (a plain compressor may be a fridge part
  // or a studio effect, so the air modifier owns it).
  { preset: 'pro-angle-grinder', subject: 'grinder', subjects: ['grinder', 'grinders'], pattern: /\bangle\s+grinders?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|screamed|screams|whined|whines|screeched|screeches|buzzed|buzzes|hummed|hums|roared|roars)\b/i },
  { preset: 'pro-circular-saw', subject: 'saw', subjects: ['saw', 'saws'], pattern: /\b(?:circular|table|mitre|miter|band)\s+saws?\s+(?:\w+ly\s+)?(whined|whines|whining|whirred|whirs|screamed|screams|screeched|screeches|buzzed|buzzes|hummed|hums|roared|roars)\b/i },
  { preset: 'pro-orbital-sander', subject: 'sander', subjects: ['sander', 'sanders'], pattern: /\b(?:orbital|belt|palm|electric\s+)?sanders?\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|whirred|whirs|hummed|hums|rattled|rattles|whined|whines)\b/i },
  { preset: 'pro-air-compressor', subject: 'compressor', subjects: ['compressor', 'compressors'], pattern: /\bair\s+compressors?\s+(?:\w+ly\s+)?(chugged|chugs|chugging|hummed|hums|humming|rattled|rattles|whirred|whirs|roared|roars|ran|runs|cycled|cycles|kicked on)\b/i },
  // Rotor/belt machines stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a nail
  // gun pops pneumatically (a plain gun and hammering a nail by
  // hand earn none of it, and a massage gun keeps its thump), a
  // drone buzzes its four props (a bee keeps its own buzz), a
  // helicopter chops deep rotor beats, a treadmill thuds its
  // belt under a motor (running on the spot names no machine).
  { preset: 'pro-nail-gun', subject: 'gun', subjects: ['gun', 'guns'], pattern: /\bnail\s+guns?\s+(?:\w+ly\s+)?(popped|pops|popping|fired|fires|banged|bangs|clicked|clicks|hissed|hisses)\b/i },
  { preset: 'pro-drone-rotor', subject: 'drone', subjects: ['drone', 'drones'], pattern: /\bdrones?\s+(?:\w+ly\s+)?(buzzed|buzzes|buzzing|hummed|hums|whirred|whirs|droned|drones|hovered|hovers)\b/i },
  { preset: 'pro-helicopter', subject: 'helicopter', subjects: ['helicopter', 'helicopters'], pattern: /\bhelicopters?\s+(?:\w+ly\s+)?(whirred|whirs|thumped|thumps|chopped|chops|roared|roars|hummed|hums|hovered|hovers|landed|lands|took off)\b/i },
  { preset: 'pro-treadmill', subject: 'treadmill', subjects: ['treadmill', 'treadmills'], pattern: /\btreadmills?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|thumped|thumps|rattled|rattles|ran|runs|started|starts)\b/i },
  // Water/gym/warehouse machines stayed silent — and a jet ski
  // borrowed the aircraft pass, a rowing machine the conveyor —
  // each is now an own-made procedural recipe: a jet ski tears
  // spray under a marine engine (a plain jet keeps the sky, a
  // snow ski earns no engine), a rowing machine whooshes its
  // flywheel (rowing a boat earns no fan), an exercise bike
  // hums its flywheel (a plain bike may be on a road, so the
  // exercise modifier owns it), a forklift beeps in reverse.
  { preset: 'pro-jet-ski', subject: 'ski', subjects: ['ski', 'skis'], pattern: /\bjet\s+skis?\s+(?:\w+ly\s+)?(roared|roars|roaring|whined|whines|screamed|screams|hummed|hums|raced|races|sped|speeds|started|starts)\b/i },
  { preset: 'pro-rowing-machine', subject: 'rowing', subjects: ['rowing'], pattern: /\browing\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|humming|whooshed|whooshes|rattled|rattles|ran|runs|started|starts)\b/i },
  { preset: 'pro-exercise-bike', subject: 'bike', subjects: ['bike', 'bikes'], pattern: /\b(?:exercise|stationary|spin)\s+bikes?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|humming|clicked|clicks|rattled|rattles|ran|runs|started|starts)\b/i },
  { preset: 'pro-forklift', subject: 'forklift', subjects: ['forklift', 'forklifts'], pattern: /\bforklifts?\s+(?:\w+ly\s+)?(beeped|beeps|beeping|reversed|reverses|hummed|hums|whirred|whirs|rumbled|rumbles|started|starts)\b/i },
  // Heavy plant and the last gym machines stayed silent for
  // lack of a believable preset; each is now an own-made
  // procedural recipe — an excavator chugs diesel under a
  // hydraulic whine, a snowmobile screams its two-stroke over
  // snow (a jet ski keeps the water), a stair climber thumps
  // its pedals (a plain climber is a person on a mountain, so
  // the stair modifier owns it), an elliptical glides smooth
  // strokes over its flywheel (an elliptical orbit names no
  // machine and earns none of it).
  { preset: 'pro-excavator', subject: 'excavator', subjects: ['excavator', 'excavators'], pattern: /\bexcavators?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|clanked|clanks|dug|digs|digging|hummed|hums|started|starts)\b/i },
  { preset: 'pro-snowmobile', subject: 'snowmobile', subjects: ['snowmobile', 'snowmobiles'], pattern: /\bsnowmobiles?\s+(?:\w+ly\s+)?(roared|roars|roaring|whined|whines|screamed|screams|hummed|hums|raced|races|sped|speeds|started|starts)\b/i },
  { preset: 'pro-stair-climber', subject: 'climber', subjects: ['climber', 'climbers'], pattern: /\bstair\s+climbers?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|hummed|hums|humming|whirred|whirs|clunked|clunks|rattled|rattles|ran|runs|started|starts)\b/i },
  { preset: 'pro-elliptical', subject: 'elliptical', subjects: ['elliptical', 'ellipticals'], pattern: /\bellipticals?(?:\s+trainers?)?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|whirring|squeaked|squeaks|rattled|rattles|ran|runs|started|starts)\b/i },
  // Construction plant stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a
  // bulldozer pushes earth on tracks (an excavator keeps
  // digging), a crane groans under its load (a crane bird
  // calling earns no steel), a cement/concrete mixer churns
  // its drum (a stand mixer keeps the kitchen, a plain mixer
  // names neither), a jackhammer pounds in rapid blows
  // (hammering a nail by hand earns none of it).
  { preset: 'pro-bulldozer', subject: 'bulldozer', subjects: ['bulldozer', 'bulldozers', 'dozer', 'dozers'], pattern: /\b(?:bulldozers?|dozers?)\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|clanked|clanks|scraped|scrapes|pushed|pushes|idled|idles|started|starts)\b/i },
  { preset: 'pro-crane', subject: 'crane', subjects: ['crane', 'cranes'], pattern: /\bcranes?\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans|lifted|lifts|lifting|swung|swings|hummed|hums|whirred|whirs|rumbled|rumbles|started|starts)\b/i },
  { preset: 'pro-cement-mixer', subject: 'cement', subjects: ['cement', 'concrete'], pattern: /\b(?:cement|concrete)\s+mixers?\s+(?:\w+ly\s+)?(churned|churns|churning|rumbled|rumbles|turned|turns|spun|spins|hummed|hums|started|starts)\b/i },
  { preset: 'pro-jackhammer', subject: 'jackhammer', subjects: ['jackhammer', 'jackhammers'], pattern: /\bjackhammers?\s+(?:\w+ly\s+)?(pounded|pounds|pounding|rattled|rattles|hammered|hammers|drummed|drums|chattered|chatters|started|starts)\b/i },
  // Road-building plant stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — a road
  // roller/steamroller compacts with its drum (a paint roller
  // earns no diesel), a pile driver pounds piles (a plain
  // driver is a person), an asphalt paver lays the road (a
  // plain paver names no machine), a motor grader levels with
  // its blade (a plain grader may be marking exams).
  { preset: 'pro-road-roller', subject: 'roller', subjects: ['roller', 'rollers', 'steamroller', 'steamrollers'], pattern: /\b(?:(?:road|steam)\s+rollers?|steamrollers?)\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|vibrated|vibrates|compacted|compacts|rolled|rolls|flattened|flattens|started|starts)\b/i },
  { preset: 'pro-pile-driver', subject: 'driver', subjects: ['driver', 'drivers'], pattern: /\bpile\s+drivers?\s+(?:\w+ly\s+)?(pounded|pounds|pounding|thumped|thumps|hammered|hammers|clanked|clanks|started|starts)\b/i },
  { preset: 'pro-asphalt-paver', subject: 'paver', subjects: ['paver', 'pavers'], pattern: /\b(?:asphalt|road)\s+pavers?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|hummed|hums|crawled|crawls|laid|lays|spread|spreads|started|starts)\b/i },
  { preset: 'pro-motor-grader', subject: 'grader', subjects: ['grader', 'graders'], pattern: /\b(?:motor|road)\s+graders?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|scraped|scrapes|graded|grades|levelled|levels|leveled|started|starts)\b/i },
  // The last heavy plant stayed silent for lack of a believable
  // preset; each is now an own-made procedural recipe — an
  // asphalt plant turns its dryer drum (a plain plant may be
  // growing), a tunnel boring machine grinds rock (a boring
  // lecture earns no cutterhead), a dredger sucks silt in a
  // harbour (dredging a pond with a net names no vessel), a
  // plate compactor thumps gravel firm (a plain or trash
  // compactor is not ground plant).
  { preset: 'pro-asphalt-plant', subject: 'plant', subjects: ['plant', 'plants'], pattern: /\basphalt\s+plants?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|hummed|hums|churned|churns|clanked|clanks|started|starts)\b/i },
  { preset: 'pro-tunnel-boring', subject: 'boring', subjects: ['boring'], pattern: /\btunnel\s+boring\s+machines?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|ground|grinds|grinding|bored|bores|hummed|hums|started|starts)\b/i },
  { preset: 'pro-dredger', subject: 'dredger', subjects: ['dredger', 'dredgers', 'dredge', 'dredges'], pattern: /\b(?:dredgers?|dredges?)\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|hummed|hums|churned|churns|sucked|sucks|started|starts)\b/i },
  { preset: 'pro-plate-compactor', subject: 'compactor', subjects: ['compactor', 'compactors'], pattern: /\bplate\s+compactors?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|hummed|hums|humming|rattled|rattles|vibrated|vibrates|started|starts)\b/i },
  // Site and access plant stayed silent for lack of a
  // believable preset; each is now an own-made procedural
  // recipe — a backhoe digs with its bucket (an excavator
  // keeps its tracks), a trencher cuts a ditch with its
  // chain (digging with a spade earns no engine), a wheel
  // loader scoops gravel (a plain loader names no machine),
  // a scissor lift whines its platform up and a cherry
  // picker strains its boom (a plain lift or picker, and
  // picking cherries by hand, earn neither).
  { preset: 'pro-backhoe', subject: 'backhoe', subjects: ['backhoe', 'backhoes'], pattern: /\bbackhoes?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|dug|digs|digging|clanked|clanks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-trencher', subject: 'trencher', subjects: ['trencher', 'trenchers'], pattern: /\btrenchers?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|dug|digs|digging|cut|cuts|cutting|hummed|hums|started|starts)\b/i },
  { preset: 'pro-wheel-loader', subject: 'loader', subjects: ['loader', 'loaders'], pattern: /\bwheel\s+loaders?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|scooped|scoops|lifted|lifts|hummed|hums|started|starts)\b/i },
  { preset: 'pro-scissor-lift', subject: 'lift', subjects: ['lift', 'lifts'], pattern: /\bscissor\s+lifts?\s+(?:\w+ly\s+)?(hummed|hums|humming|whined|whines|creaked|creaks|rose|rises|rising|climbed|climbs|started|starts)\b/i },
  { preset: 'pro-cherry-picker', subject: 'picker', subjects: ['picker', 'pickers'], pattern: /\bcherry\s+pickers?\s+(?:\w+ly\s+)?(hummed|hums|humming|whined|whines|creaked|creaks|rose|rises|rising|climbed|climbs|started|starts)\b/i },
  // The last site/access plant and the road-cleaning machine
  // stayed silent for lack of a believable preset; each is
  // now an own-made procedural recipe — a telehandler lifts
  // on its telescopic boom (a plain handler may be a person
  // with a dog), a skid steer scrapes a yard (a plain steer
  // is an animal, steering a boat names no machine), a boom
  // lift reaches out and up (a plain boom may be a sound
  // boom or a crash, a plain lift an elevator), a street
  // sweeper brushes a road (a plain sweeper may be a person
  // with a broom, and objectless "she swept" still earns no
  // sound — sweep could be an election).
  { preset: 'pro-telehandler', subject: 'telehandler', subjects: ['telehandler', 'telehandlers'], pattern: /\btelehandlers?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|lifted|lifts|hummed|hums|whined|whines|started|starts)\b/i },
  { preset: 'pro-skid-steer', subject: 'steer', subjects: ['steer', 'steers'], pattern: /\bskid\s+steers?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|scraped|scrapes|hummed|hums|started|starts)\b/i },
  { preset: 'pro-boom-lift', subject: 'lift', subjects: ['lift', 'lifts'], pattern: /\bboom\s+lifts?\s+(?:\w+ly\s+)?(hummed|hums|humming|whined|whines|creaked|creaks|rose|rises|rising|climbed|climbs|started|starts)\b/i },
  { preset: 'pro-street-sweeper', subject: 'sweeper', subjects: ['sweeper', 'sweepers'], pattern: /\b(?:street|road)\s+sweepers?\s+(?:\w+ly\s+)?(hummed|hums|humming|rumbled|rumbles|rumbling|roared|roars|brushed|brushes|swept|sweeps|started|starts)\b/i },
  // Farm and winter-road machines stayed silent for lack of
  // a believable preset; each is now an own-made procedural
  // recipe — a tractor chugs across a field, a combine
  // harvester cuts and threshes (combining ingredients earns
  // no engine, a plain combine names no machine), a snowplow
  // scrapes a road clear (ploughing a field by hand, or a
  // plain plow, earns no diesel), a gritter spreads salt
  // (gritting teeth is not a machine) and a baler thumps
  // hay into bales (baling by hand earns no plunger).
  { preset: 'pro-tractor', subject: 'tractor', subjects: ['tractor', 'tractors'], pattern: /\btractors?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|chugged|chugs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-combine-harvester', subject: 'harvester', subjects: ['harvester', 'harvesters'], pattern: /\bcombine\s+harvesters?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|cut|cuts|cutting|threshed|threshes|hummed|hums|started|starts)\b/i },
  { preset: 'pro-snowplow', subject: 'snowplow', subjects: ['snowplow', 'snowplows', 'snowplough', 'snowploughs'], pattern: /\bsnow\s?(?:plows?|ploughs?)\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|scraped|scrapes|cleared|clears|hummed|hums|started|starts)\b/i },
  { preset: 'pro-gritter', subject: 'gritter', subjects: ['gritter', 'gritters'], pattern: /\bgritters?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|spread|spreads|spreading|hummed|hums|started|starts)\b/i },
  { preset: 'pro-baler', subject: 'baler', subjects: ['baler', 'balers'], pattern: /\bbalers?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|rumbled|rumbles|rumbling|hummed|hums|started|starts)\b/i },
  // More farm machines stayed silent, and two borrowed the
  // wrong sound: a milking machine took the conveyor, a
  // grain dryer took the hair dryer. Each is now an
  // own-made recipe — a crop sprayer mists from its boom
  // (a plain sprayer may be a hand bottle, spraying roses
  // by hand earns no diesel), a manure/fertilizer spreader
  // flings from its beaters (a plain spreader names no
  // machine), a forage harvester chops silage (a plain
  // harvester earns neither harvester), a milking machine
  // pulses vacuum in a parlour (milking by hand earns no
  // pump), a grain dryer roars its burner in a barn.
  { preset: 'pro-crop-sprayer', subject: 'sprayer', subjects: ['sprayer', 'sprayers'], pattern: /\bcrop\s+sprayers?\s+(?:\w+ly\s+)?(hummed|hums|humming|rumbled|rumbles|rumbling|roared|roars|sprayed|sprays|hissed|hisses|started|starts)\b/i },
  { preset: 'pro-manure-spreader', subject: 'spreader', subjects: ['spreader', 'spreaders'], pattern: /\b(?:manure|fertilizer|fertiliser)\s+spreaders?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|thumped|thumps|rattled|rattles|spread|spreads|spreading|hummed|hums|started|starts)\b/i },
  { preset: 'pro-forage-harvester', subject: 'harvester', subjects: ['harvester', 'harvesters'], pattern: /\bforage\s+harvesters?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|cut|cuts|cutting|chopped|chops|hummed|hums|started|starts)\b/i },
  { preset: 'pro-milking-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bmilking\s+machines?\s+(?:\w+ly\s+)?(hummed|hums|humming|pulsed|pulses|pulsing|sucked|sucks|started|starts)\b/i },
  { preset: 'pro-grain-dryer', subject: 'dryer', subjects: ['dryer', 'dryers'], pattern: /\bgrain\s+dryers?\s+(?:\w+ly\s+)?(roared|roars|roaring|hummed|hums|humming|whirred|whirs|blew|blows|started|starts)\b/i },
  // The last named candidates stayed silent, and a winnowing
  // machine borrowed the conveyor: a seed drill rattles its
  // coulters across a field (a plain drill is a workshop tool,
  // and the seed modifier returns its whine), an ambulance
  // wails two tones and a police car yelps (driving either
  // with no siren named earns no siren; a plain siren keeps
  // the generic wail), a water/slurry tanker rumbles under a
  // sloshing load (a plain tanker may be a ship, so it earns
  // no road sound), a threshing/winnowing machine beats
  // sheaves in a barn (threshing by hand earns no drum).
  { preset: 'pro-seed-drill', subject: 'drill', subjects: ['drill', 'drills'], pattern: /\bseed\s+drills?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|rumbled|rumbles|rumbling|clattered|clatters|hummed|hums|started|starts)\b/i },
  { preset: 'pro-ambulance-siren', subject: 'ambulance', subjects: ['ambulance', 'ambulances'], pattern: /\bambulances?\s+(?:\w+ly\s+)?(wailed|wails|wailing|blared|blares|screamed|screams|sounded|sounds)\b|\bambulance\s+sirens?\s+(wailed|wails|blared|blares|sounded|sounds)\b/i },
  { preset: 'pro-police-siren', subject: 'police', subjects: ['police'], pattern: /\bpolice\s+cars?\s+(?:\w+ly\s+)?(wailed|wails|wailing|blared|blares|screamed|screams|sounded|sounds|yelped|yelps)\b|\bpolice\s+sirens?\s+(wailed|wails|blared|blares|sounded|sounds|yelped|yelps)\b/i },
  { preset: 'pro-water-tanker', subject: 'tanker', subjects: ['tanker', 'tankers'], pattern: /\b(?:water|slurry)\s+tankers?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|sloshed|sloshes|hummed|hums|started|starts)\b/i },
  { preset: 'pro-threshing-machine', subject: 'threshing', subjects: ['threshing', 'winnowing'], pattern: /\b(?:threshing|winnowing)\s+machines?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|rumbled|rumbles|rumbling|thumped|thumps|hummed|hums|clattered|clatters|started|starts)\b/i },
  // The last named candidates stayed silent: a windmill
  // creaks its sails round (tilting at windmills is a quest,
  // not a mill; a wind turbine keeps its hum), a waterwheel
  // dips its paddles in the stream (a plain wheel or mill
  // names no water work), an irrigation rig / centre pivot
  // sprays a field (a plain rig may be drilling oil, a plain
  // pivot is a turn), a sawmill whines through timber
  // (sawing by hand earns no blade).
  { preset: 'pro-windmill', subject: 'windmill', subjects: ['windmill', 'windmills'], pattern: /\bwindmills?\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans|turned|turns|turning|rumbled|rumbles|started|starts)\b|\bwindmill\s+sails?\s+(?:\w+ly\s+)?(turned|turns|turning|creaked|creaks)\b/i },
  { preset: 'pro-waterwheel', subject: 'waterwheel', subjects: ['waterwheel', 'waterwheels', 'watermill', 'watermills', 'wheel', 'wheels'], pattern: /\b(?:waterwheels?|watermills?|water\s+mills?|water\s+wheels?|mill\s+wheels?)\s+(?:\w+ly\s+)?(turned|turns|turning|creaked|creaks|creaking|groaned|groans|splashed|splashes|rumbled|rumbles|started|starts)\b/i },
  { preset: 'pro-irrigation-rig', subject: 'rig', subjects: ['rig', 'rigs', 'pivot', 'pivots'], pattern: /\b(?:irrigation\s+rigs?|(?:centre|center)[\s-]pivots?)\s+(?:\w+ly\s+)?(creaked|creaks|creaking|hummed|hums|humming|hissed|hisses|sprayed|sprays|turned|turns|started|starts)\b/i },
  { preset: 'pro-sawmill', subject: 'sawmill', subjects: ['sawmill', 'sawmills'], pattern: /\bsawmills?\s+(?:\w+ly\s+)?(whined|whines|whining|screamed|screams|screeching|screeched|rumbled|rumbles|roared|roars|hummed|hums|sawed|saws|started|starts)\b/i },
  // The next named candidates stayed silent: a gristmill
  // grinds grain between millstones (grinding flour by hand
  // earns no stone), a flour mill hums its rollers, a tide
  // mill creaks in its sluice (a plain mill names none of
  // them), an oil/drilling rig hums over the borehole (a
  // plain rig, or an irrigation rig, earns no derrick), a
  // steel mill clangs hot steel through its rollers.
  { preset: 'pro-gristmill', subject: 'gristmill', subjects: ['gristmill', 'gristmills'], pattern: /\bgristmills?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|ground|grinds|grinding|creaked|creaks|hummed|hums|started|starts)\b|\bmillstones?\s+(?:\w+ly\s+)?(ground|grinds|grinding|rumbled|rumbles|turned|turns)\b/i },
  { preset: 'pro-flour-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\bflour\s+mills?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|rumbled|rumbles|ground|grinds|grinding|started|starts)\b/i },
  { preset: 'pro-tide-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\btide\s+mills?\s+(?:\w+ly\s+)?(creaked|creaks|creaking|turned|turns|turning|rumbled|rumbles|groaned|groans|splashed|splashes|started|starts)\b/i },
  { preset: 'pro-drilling-rig', subject: 'rig', subjects: ['rig', 'rigs'], pattern: /\b(?:oil|drilling)\s+rigs?\s+(?:\w+ly\s+)?(hummed|hums|humming|drilled|drills|drilling|rumbled|rumbles|roared|roars|clanked|clanks|started|starts)\b/i },
  { preset: 'pro-steel-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\bsteel\s+mills?\s+(?:\w+ly\s+)?(roared|roars|roaring|clanged|clangs|clanging|rumbled|rumbles|hummed|hums|rolled|rolls|rolling|started|starts)\b/i },
  // The cloth-and-paper candidates stayed silent: a paper
  // mill hums its rollers over the wet sheet, a textile or
  // cotton mill clatters with a shed of looms, a fulling
  // mill thumps wet cloth (a plain mill names none of
  // them), a power loom clacks its shuttle (mountains
  // looming earn no shuttle), a cotton gin rattles its
  // saws (a plain gin is a drink, not a machine).
  { preset: 'pro-paper-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\bpaper\s+mills?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|rumbled|rumbles|rolled|rolls|rolling|started|starts)\b/i },
  { preset: 'pro-textile-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\b(?:textile|cotton)\s+mills?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clattered|clatters|hummed|hums|rumbled|rumbles|started|starts)\b/i },
  { preset: 'pro-fulling-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\bfulling\s+mills?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|pounded|pounds|rumbled|rumbles|creaked|creaks|started|starts)\b/i },
  { preset: 'pro-power-loom', subject: 'loom', subjects: ['loom', 'looms'], pattern: /\b(?:power\s+)?looms?\s+(?:\w+ly\s+)?(clattered|clatters|clattering|clacked|clacks|rattled|rattles|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-cotton-gin', subject: 'gin', subjects: ['gin', 'gins'], pattern: /\bcotton\s+gins?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|hummed|hums|rumbled|rumbles|clattered|clatters|started|starts)\b/i },
  // The oil-and-ore candidates stayed silent: a pumpjack
  // nods over the well (a nodding head earns no counter-
  // weight), a rock/stone/jaw crusher crunches stone (a
  // plain crusher may be crushing dreams), a stamp mill
  // pounds ore (a postage stamp earns no iron), a ball
  // mill tumbles steel balls (a plain mill names none of
  // them), an oil derrick creaks over the wellhead (a
  // plain derrick may be a crane).
  { preset: 'pro-pumpjack', subject: 'pumpjack', subjects: ['pumpjack', 'pumpjacks', 'donkey', 'donkeys'], pattern: /\b(?:pumpjacks?|nodding\s+donkeys?)\s+(?:\w+ly\s+)?(nodded|nods|nodding|creaked|creaks|groaned|groans|pumped|pumps|hummed|hums|rumbled|rumbles|started|starts)\b/i },
  { preset: 'pro-rock-crusher', subject: 'crusher', subjects: ['crusher', 'crushers'], pattern: /\b(?:rock|stone|jaw)\s+crushers?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|crunched|crunches|crushed|crushes|rumbled|rumbles|roared|roars|clattered|clatters|started|starts)\b/i },
  { preset: 'pro-stamp-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\bstamp\s+mills?\s+(?:\w+ly\s+)?(pounded|pounds|pounding|thumped|thumps|rumbled|rumbles|clanged|clangs|started|starts)\b/i },
  { preset: 'pro-ball-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\bball\s+mills?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|tumbled|tumbles|ground|grinds|hummed|hums|clanked|clanks|started|starts)\b/i },
  { preset: 'pro-oil-derrick', subject: 'derrick', subjects: ['derrick', 'derricks'], pattern: /\boil\s+derricks?\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans|rumbled|rumbles|hummed|hums|started|starts)\b/i },
  // The steam-and-print candidates stayed silent, and a steam
  // engine borrowed the generic motor-start: a printing press
  // clanks its platen (a plain press may be the media), a
  // steam engine/locomotive chuffs (a plain engine keeps its
  // motor), a foghorn booms over water (a plain horn keeps
  // its ship/car), a pipe/church organ swells (a plain organ
  // may be a body part), a spinning wheel whirrs at the
  // treadle (a plain wheel names no spinning).
  { preset: 'pro-printing-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bprinting\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|rattled|rattles|hummed|hums|rolled|rolls|thumped|thumps|ran|runs|started|starts)\b/i },
  { preset: 'pro-steam-engine', subject: 'engine', subjects: ['engine', 'engines', 'locomotive', 'locomotives'], pattern: /\bsteam\s+(?:engines?|locomotives?)\s+(?:\w+ly\s+)?(chuffed|chuffs|chuffing|hissed|hisses|puffed|puffs|steamed|steams|rumbled|rumbles|clanked|clanks|started|starts)\b|\blocomotives?\s+(?:\w+ly\s+)?(chuffed|chuffs|puffed|puffs|steamed|steams)\b/i },
  { preset: 'pro-foghorn', subject: 'foghorn', subjects: ['foghorn', 'foghorns', 'horn', 'horns'], pattern: /\b(?:foghorns?|fog\s+horns?)\s+(?:\w+ly\s+)?(sounded|sounds|sounding|blew|blows|blowing|boomed|booms|blared|blares|echoed|echoes|moaned|moans)\b/i },
  { preset: 'pro-pipe-organ', subject: 'organ', subjects: ['organ', 'organs'], pattern: /\b(?:pipe|church)\s+organs?\s+(?:\w+ly\s+)?(swelled|swells|swelling|played|plays|sounded|sounds|boomed|booms|hummed|hums|started|starts)\b/i },
  { preset: 'pro-spinning-wheel', subject: 'wheel', subjects: ['wheel', 'wheels'], pattern: /\bspinning\s+wheels?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|creaked|creaks|turned|turns|spun|spins|started|starts)\b/i },
  // The workshop-and-yard candidates stayed silent, and a
  // milling machine borrowed the conveyor: a kiln roars as
  // it fires (firing pots by hand names no kiln), a grain
  // auger rattles kernels up its tube (a plain auger may
  // bore by hand), a lathe whirrs under its tool, an arc
  // welder crackles (a plain welder may be the person), a
  // milling machine's cutter whines (plain machinery keeps
  // its conveyor).
  { preset: 'pro-kiln', subject: 'kiln', subjects: ['kiln', 'kilns'], pattern: /\b(?:brick\s+|pottery\s+|lime\s+)?kilns?\s+(?:\w+ly\s+)?(roared|roars|roaring|hummed|hums|rumbled|rumbles|crackled|crackles|fired|fires|started|starts)\b/i },
  { preset: 'pro-grain-auger', subject: 'auger', subjects: ['auger', 'augers'], pattern: /\b(?:grain|feed)\s+augers?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|hummed|hums|whirred|whirs|clanked|clanks|started|starts)\b/i },
  { preset: 'pro-lathe', subject: 'lathe', subjects: ['lathe', 'lathes'], pattern: /\b(?:wood\s+|metal\s+)?lathes?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|spun|spins|turned|turns|started|starts)\b/i },
  { preset: 'pro-arc-welder', subject: 'welder', subjects: ['welder', 'welders'], pattern: /\b(?:arc|mig|tig)\s+welders?\s+(?:\w+ly\s+)?(crackled|crackles|crackling|hummed|hums|buzzed|buzzes|sparked|sparks|started|starts)\b/i },
  { preset: 'pro-milling-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bmilling\s+machines?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|whined|whines|clanked|clanks|started|starts)\b/i },
  // The smithy-and-bench candidates stayed silent: a forge
  // roars under its blast (forging a blade by hand names the
  // work, not the fire sounding), bellows wheeze air into
  // that fire (a cow bellowing keeps its own voice), a
  // bandsaw hums its loop blade (a band saw keeps the saw
  // it already had), a planer whirrs its cutterhead (planing
  // a board by hand earns no motor), a rivet gun rattles
  // rivets home (a plain gun, a nail gun and a massage gun
  // each keep their own sound, so the rivet modifier owns it).
  { preset: 'pro-forge', subject: 'forge', subjects: ['forge', 'forges'], pattern: /\bforges?\s+(?:\w+ly\s+)?(roared|roars|roaring|crackled|crackles|hummed|hums|rumbled|rumbles|glowed|glows|started|starts)\b/i },
  { preset: 'pro-bellows', subject: 'bellows', subjects: ['bellows'], pattern: /\bbellows\s+(?:\w+ly\s+)?(wheezed|wheezes|wheezing|sighed|sighs|creaked|creaks|puffed|puffs|hissed|hisses)\b/i },
  { preset: 'pro-bandsaw', subject: 'bandsaw', subjects: ['bandsaw', 'bandsaws'], pattern: /\bbandsaws?\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|whined|whines|sang|sings|started|starts)\b/i },
  { preset: 'pro-planer', subject: 'planer', subjects: ['planer', 'planers'], pattern: /\b(?:thickness\s+|electric\s+)?planers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|whined|whines|screamed|screams|started|starts)\b/i },
  { preset: 'pro-rivet-gun', subject: 'gun', subjects: ['gun', 'guns'], pattern: /\brivet\s+guns?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|hammered|hammers|banged|bangs|chattered|chatters|started|starts)\b/i },
  // The bench-and-booth candidates stayed silent, and a
  // needle gun borrowed the sewing machine: a bench
  // grinder whirrs its wheel (a plain grinder may grind
  // coffee), an air hammer rattles its chisel (a plain
  // hammer is swung by hand), a spray gun hisses paint
  // (spraying a wall names no gun), a sandblaster hisses
  // grit, a blacksmith hammers on the anvil (hammering
  // a nail names no smith).
  { preset: 'pro-bench-grinder', subject: 'grinder', subjects: ['grinder', 'grinders'], pattern: /\bbench\s+grinders?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|whined|whines|screamed|screams|started|starts)\b/i },
  { preset: 'pro-air-hammer', subject: 'hammer', subjects: ['hammer', 'hammers'], pattern: /\bair\s+hammers?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|hammered|hammers|banged|bangs|chattered|chatters|started|starts)\b/i },
  { preset: 'pro-spray-gun', subject: 'gun', subjects: ['gun', 'guns'], pattern: /\b(?:spray|paint\s+spray)\s+guns?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|sprayed|sprays|spraying|started|starts)\b/i },
  { preset: 'pro-sandblaster', subject: 'sandblaster', subjects: ['sandblaster', 'sandblasters', 'blaster', 'blasters'], pattern: /\b(?:sandblasters?|sand\s+blasters?)\s+(?:\w+ly\s+)?(hissed|hisses|hissing|roared|roars|blasted|blasts|started|starts)\b/i },
  { preset: 'pro-blacksmith', subject: 'blacksmith', subjects: ['blacksmith', 'blacksmiths'], pattern: /\bblacksmiths?\s+(?:\w+ly\s+)?(hammered|hammers|hammering|clanged|clangs|struck|strikes)\b/i },
  // The fabrication-shop candidates stayed silent: a needle
  // gun rattles scale off steel (now its own scaler, no
  // longer borrowing or returning the sewing needle), a
  // press brake clanks sheet into a bend (a plain brake
  // keeps its road squeal), a guillotine shear clanks
  // through plate (the execution blade falling names no
  // shear), a chop saw screams through bar stock (a plain
  // saw and a circular saw keep theirs), a powder coating
  // gun hisses dry powder (a spray gun keeps wet paint).
  { preset: 'pro-needle-gun', subject: 'gun', subjects: ['gun', 'guns'], pattern: /\bneedle\s+guns?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|chattered|chatters|hammered|hammers|banged|bangs|started|starts)\b/i },
  { preset: 'pro-press-brake', subject: 'brake', subjects: ['brake', 'brakes'], pattern: /\bpress\s+brakes?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|hummed|hums|whined|whines|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-guillotine-shear', subject: 'shear', subjects: ['shear', 'shears'], pattern: /\bguillotine\s+shears?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|thumped|thumps|crashed|crashes|started|starts)\b/i },
  { preset: 'pro-chop-saw', subject: 'saw', subjects: ['saw', 'saws'], pattern: /\bchop\s+saws?\s+(?:\w+ly\s+)?(screamed|screams|screaming|whined|whines|whirred|whirs|roared|roars|started|starts)\b/i },
  { preset: 'pro-powder-coating-gun', subject: 'gun', subjects: ['gun', 'guns'], pattern: /\bpowder\s+(?:coating\s+)?guns?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|sprayed|sprays|spraying|started|starts)\b/i },
  // The forge-hammer candidates stayed silent: a power
  // hammer thumps its die, a treadle hammer thumps at the
  // smith's foot, a steam hammer thumps venting steam, a
  // drop hammer crashes by gravity, a hydraulic press
  // squeezes steel (a plain hammer is swung by hand, a
  // plain press may be printing, an air hammer and a
  // press brake keep theirs).
  { preset: 'pro-power-hammer', subject: 'hammer', subjects: ['hammer', 'hammers'], pattern: /\bpower\s+hammers?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|hammered|hammers|banged|bangs|clanged|clangs|started|starts)\b/i },
  { preset: 'pro-treadle-hammer', subject: 'hammer', subjects: ['hammer', 'hammers'], pattern: /\btreadle\s+hammers?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|hammered|hammers|banged|bangs|clanged|clangs|started|starts)\b/i },
  { preset: 'pro-steam-hammer', subject: 'hammer', subjects: ['hammer', 'hammers'], pattern: /\bsteam\s+hammers?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|hammered|hammers|banged|bangs|hissed|hisses|started|starts)\b/i },
  { preset: 'pro-drop-hammer', subject: 'hammer', subjects: ['hammer', 'hammers'], pattern: /\bdrop\s+hammers?\s+(?:\w+ly\s+)?(crashed|crashes|crashing|thumped|thumps|banged|bangs|fell|falls|started|starts)\b/i },
  { preset: 'pro-hydraulic-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bhydraulic\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|hummed|hums|whined|whines|thumped|thumps|started|starts)\b/i },
  // The press-shop candidates stayed silent: a trip hammer
  // thumps under its cam, a punch press snaps blanks from
  // sheet, a screw press winds its ram down, a fly press
  // lands under its flywheel, an arbor press ratchets its
  // rack home (punching a ticket, screwing a lid, a fly
  // buzzing and a garden arbour name none of them; a plain
  // hammer and a plain press stay silent, and the power
  // hammer, hydraulic press and printing press keep theirs).
  { preset: 'pro-trip-hammer', subject: 'hammer', subjects: ['hammer', 'hammers'], pattern: /\btrip\s+hammers?\s+(?:\w+ly\s+)?(thumped|thumps|thumping|hammered|hammers|banged|bangs|clanged|clangs|started|starts)\b/i },
  { preset: 'pro-punch-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bpunch\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|banged|bangs|thumped|thumps|stamped|stamps|started|starts)\b/i },
  { preset: 'pro-screw-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bscrew\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|squeaked|squeaks|groaned|groans|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-fly-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bfly\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|thumped|thumps|whirred|whirs|banged|bangs|started|starts)\b/i },
  { preset: 'pro-arbor-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\barbor\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|thumped|thumps|clicked|clicks|banged|bangs|started|starts)\b/i },
  // The steel-and-print finishing candidates stayed silent
  // or borrowed: a rolling mill rumbles strip through its
  // rolls, a slitting machine whirs coil into strips, a
  // coining press strikes coins, an embossing press raises
  // a design, a die cutter chops card, a laminating
  // machine seals film (the slitting and laminating
  // machines borrowed the conveyor; a plain mill, machine,
  // press or cutter names none of them, and the steel
  // mill, milling machine and printing press keep theirs).
  { preset: 'pro-rolling-mill', subject: 'mill', subjects: ['mill', 'mills'], pattern: /\brolling\s+mills?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|roared|roars|clanged|clangs|rolled|rolls|hummed|hums|started|starts)\b/i },
  { preset: 'pro-slitting-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bslitting\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|whined|whines|sliced|slices|started|starts)\b/i },
  { preset: 'pro-coining-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bcoining\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|stamped|stamps|banged|bangs|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-embossing-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bembossing\s+press(?:es)?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|thumped|thumps|hummed|hums|banged|bangs|started|starts)\b/i },
  { preset: 'pro-die-cutter', subject: 'cutter', subjects: ['cutter', 'cutters'], pattern: /\bdie[\s-]cutters?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|thumped|thumps|chopped|chops|banged|bangs|started|starts)\b/i },
  { preset: 'pro-laminating-machine', subject: 'machine', subjects: ['machine', 'machines', 'laminator', 'laminators'], pattern: /\b(?:laminating\s+machines?|laminators?)\s+(?:\w+ly\s+)?(hummed|hums|humming|whirred|whirs|rolled|rolls|started|starts)\b/i },
  // The print-finishing candidates stayed silent or
  // borrowed: a folding machine clacks sheets, a binding
  // machine thumps spines, a perforating machine clicks
  // pins, a collating machine rustles sets, a wire
  // stitcher clinches staples, a shrink wrapper hisses
  // film (folding/binding/perforating borrowed the
  // conveyor; a plain machine, stitcher or wrapper names
  // none of them, and the conveyor keeps its own).
  { preset: 'pro-folding-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bfolding\s+machines?\s+(?:\w+ly\s+)?(clacked|clacks|clacking|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-binding-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bbinding\s+machines?\s+(?:\w+ly\s+)?(thumped|thumps|clanked|clanks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-perforating-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bperforating\s+machines?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clanked|clanks|punched|punches|hummed|hums|started|starts)\b/i },
  { preset: 'pro-collating-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bcollating\s+machines?\s+(?:\w+ly\s+)?(rustled|rustles|rustling|whirred|whirs|clacked|clacks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-wire-stitcher', subject: 'stitcher', subjects: ['stitcher', 'stitchers'], pattern: /\bwire\s+stitchers?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clanked|clanks|stapled|staples|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-shrink-wrapper', subject: 'wrapper', subjects: ['wrapper', 'wrappers'], pattern: /\bshrink[\s-]wrappers?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|hummed|hums|whirred|whirs|started|starts)\b/i },
  // The next bindery/packing candidates stayed silent or
  // borrowed: a saddle stitcher clinches booklet spines, a
  // perfect binder clamps glued covers, a creasing machine
  // presses fold lines, a scoring machine wheels grooves, a
  // numbering machine stamps page numbers, a strapping
  // machine tensions bands (creasing/scoring/numbering/
  // strapping borrowed the conveyor; a plain stitcher,
  // binder or machine names none of them, and the wire
  // stitcher, binding machine and conveyor keep theirs).
  { preset: 'pro-saddle-stitcher', subject: 'stitcher', subjects: ['stitcher', 'stitchers'], pattern: /\bsaddle[\s-]stitchers?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clanked|clanks|stapled|staples|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-perfect-binder', subject: 'binder', subjects: ['binder', 'binders'], pattern: /\bperfect\s+binders?\s+(?:\w+ly\s+)?(thumped|thumps|clanked|clanks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-creasing-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bcreasing\s+machines?\s+(?:\w+ly\s+)?(clacked|clacks|clacking|thumped|thumps|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-scoring-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bscoring\s+machines?\s+(?:\w+ly\s+)?(clacked|clacks|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-numbering-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bnumbering\s+machines?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|stamped|stamps|hummed|hums|started|starts)\b/i },
  { preset: 'pro-strapping-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bstrapping\s+machines?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|whirred|whirs|hummed|hums|thumped|thumps|started|starts)\b/i },
  // The next finishing/packing candidates stayed silent or
  // borrowed: a case maker presses hard covers, a jogging
  // machine squares paper stacks, a booklet maker folds and
  // staples, an envelope machine forms blanks, a labelling
  // machine sticks labels, a banding machine bands stacks
  // (jogging/envelope/labelling/banding borrowed the
  // conveyor; a plain maker or machine names none of them,
  // and the conveyor keeps its own).
  { preset: 'pro-case-maker', subject: 'maker', subjects: ['maker', 'makers'], pattern: /\bcase[\s-]makers?\s+(?:\w+ly\s+)?(thumped|thumps|clanked|clanks|hummed|hums|pressed|presses|started|starts)\b/i },
  { preset: 'pro-jogging-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bjogging\s+machines?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clattered|clatters|hummed|hums|started|starts)\b/i },
  { preset: 'pro-booklet-maker', subject: 'maker', subjects: ['maker', 'makers'], pattern: /\bbooklet[\s-]makers?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-envelope-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\benvelope\s+machines?\s+(?:\w+ly\s+)?(clacked|clacks|clacking|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-labelling-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\blabell?ing\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|clicked|clicks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-banding-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bbanding\s+machines?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|snapped|snaps|whirred|whirs|hummed|hums|started|starts)\b/i },
  // The next finishing/packing candidates stayed silent or
  // borrowed: a corner rounder punches card corners, a
  // paper drill bores stacks (borrowing the workshop
  // drill), an envelope sealer presses flaps, a label
  // applicator tamps labels, a carton sealer tapes boxes,
  // a stretch wrapper winds pallets, a vacuum sealer
  // draws air out (borrowing the vacuum cleaner), a heat
  // sealer welds seams. A plain rounder, drill, sealer,
  // applicator or wrapper names none of them.
  { preset: 'pro-corner-rounder', subject: 'rounder', subjects: ['rounder', 'rounders'], pattern: /\bcorner[\s-]rounders?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|punched|punches|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-paper-drill', subject: 'drill', subjects: ['drill', 'drills'], pattern: /\bpaper\s+drills?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|buzzed|buzzes|started|starts)\b/i },
  { preset: 'pro-envelope-sealer', subject: 'sealer', subjects: ['sealer', 'sealers'], pattern: /\benvelope\s+sealers?\s+(?:\w+ly\s+)?(clacked|clacks|clacking|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-label-applicator', subject: 'applicator', subjects: ['applicator', 'applicators'], pattern: /\blabel\s+applicators?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|whirred|whirs|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-carton-sealer', subject: 'sealer', subjects: ['sealer', 'sealers'], pattern: /\bcarton\s+sealers?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-stretch-wrapper', subject: 'wrapper', subjects: ['wrapper', 'wrappers'], pattern: /\bstretch[\s-]wrappers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|creaked|creaks|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-vacuum-sealer', subject: 'sealer', subjects: ['sealer', 'sealers'], pattern: /\bvacuum\s+sealers?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|clicked|clicks|hissed|hisses|started|starts)\b/i },
  { preset: 'pro-heat-sealer', subject: 'sealer', subjects: ['sealer', 'sealers'], pattern: /\bheat\s+sealers?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|hissed|hisses|hummed|hums|started|starts)\b/i },
  // The next packing-line candidates stayed silent or
  // borrowed: a tape machine cuts tape (borrowing the
  // conveyor when run), a pallet wrapper circles pallets, a
  // case sealer tapes cases, a bag sealer clamps bags, a
  // palletizer stacks layers, a case packer drops products,
  // a carton erector unfolds blanks, a filling machine
  // hisses nozzles (borrowing the conveyor). A plain
  // machine, wrapper, sealer, packer or erector names none
  // of them, and the conveyor keeps its own.
  { preset: 'pro-tape-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\btape\s+machines?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-pallet-wrapper', subject: 'wrapper', subjects: ['wrapper', 'wrappers'], pattern: /\bpallet[\s-]wrappers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|creaked|creaks|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-case-sealer', subject: 'sealer', subjects: ['sealer', 'sealers'], pattern: /\bcase\s+sealers?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-bag-sealer', subject: 'sealer', subjects: ['sealer', 'sealers'], pattern: /\bbag\s+sealers?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|hissed|hisses|hummed|hums|started|starts)\b/i },
  { preset: 'pro-palletizer', subject: 'palletizer', subjects: ['palletizer', 'palletizers', 'palletiser', 'palletisers'], pattern: /\bpalleti[sz]ers?\s+(?:\w+ly\s+)?(thumped|thumps|clanked|clanks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-case-packer', subject: 'packer', subjects: ['packer', 'packers'], pattern: /\bcase\s+packers?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|rattled|rattles|hummed|hums|started|starts)\b/i },
  { preset: 'pro-carton-erector', subject: 'erector', subjects: ['erector', 'erectors'], pattern: /\bcarton\s+erectors?\s+(?:\w+ly\s+)?(clacked|clacks|clicked|clicks|popped|pops|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-filling-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bfilling\s+machines?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|whirred|whirs|hummed|hums|clicked|clicks|started|starts)\b/i },
  // The next packing-line candidates stayed silent or
  // borrowed: a box sealer tapes boxes, an impulse sealer
  // pulses a seam, a band sealer carries bags through belts,
  // a depalletizer sweeps layers off, a capping machine spins
  // caps (borrowing the conveyor when run), a bottle filler
  // hisses nozzles, a can seamer rolls lids, a shrink tunnel
  // blows hot air. A plain sealer, filler, seamer, tunnel or
  // machine names none of them; sealing, capping or filling
  // by hand is not the machine.
  { preset: 'pro-box-sealer', subject: 'sealer', subjects: ['sealer','sealers'], pattern: /\bbox\s+sealers?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-impulse-sealer', subject: 'sealer', subjects: ['sealer','sealers'], pattern: /\bimpulse\s+sealers?\s+(?:\w+ly\s+)?(clicked|clicks|clicking|clacked|clacks|hissed|hisses|hummed|hums|started|starts)\b/i },
  { preset: 'pro-band-sealer', subject: 'sealer', subjects: ['sealer','sealers'], pattern: /\bband\s+sealers?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-depalletizer', subject: 'depalletizer', subjects: ['depalletizer','depalletizers','depalletiser','depalletisers'], pattern: /\bdepalleti[sz]ers?\s+(?:\w+ly\s+)?(clanked|clanks|thumped|thumps|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-capping-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bcapping\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|clicked|clicks|clacked|clacks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-bottle-filler', subject: 'filler', subjects: ['filler','fillers'], pattern: /\bbottle\s+fillers?\s+(?:\w+ly\s+)?(hissed|hisses|hissing|whirred|whirs|hummed|hums|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-can-seamer', subject: 'seamer', subjects: ['seamer','seamers'], pattern: /\bcan\s+seamers?\s+(?:\w+ly\s+)?(clacked|clacks|clacking|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-shrink-tunnel', subject: 'tunnel', subjects: ['tunnel','tunnels'], pattern: /\bshrink\s+tunnels?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|hissed|hisses|started|starts)\b/i },
  // Packing-line inspection/finishing stayed silent or
  // borrowed: a flow wrapper seals film, a blister machine
  // presses foil, a thermoformer moulds sheet, a
  // checkweigher weighs packs, a metal detector beeps, an
  // inkjet/date coder sprays dates, a sorting machine
  // diverts parcels, a roller conveyor rumbles cases (the
  // plain conveyor keeps its own). A plain wrapper, machine,
  // detector, coder or conveyor names none of them.
  { preset: 'pro-flow-wrapper', subject: 'wrapper', subjects: ['wrapper','wrappers'], pattern: /\bflow[\s-]wrappers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|clacked|clacks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-blister-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bblister\s+machines?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-thermoformer', subject: 'thermoformer', subjects: ['thermoformer','thermoformers'], pattern: /\bthermoformers?\s+(?:\w+ly\s+)?(hummed|hums|hissed|hisses|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-checkweigher', subject: 'checkweigher', subjects: ['checkweigher','checkweighers'], pattern: /\bcheckweighers?\s+(?:\w+ly\s+)?(beeped|beeps|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-metal-detector', subject: 'detector', subjects: ['detector','detectors'], pattern: /\bmetal\s+detectors?\s+(?:\w+ly\s+)?(beeped|beeps|beeping|hummed|hums|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-inkjet-coder', subject: 'coder', subjects: ['coder','coders'], pattern: /\b(?:inkjet|date)\s+coders?\s+(?:\w+ly\s+)?(clicked|clicks|hissed|hisses|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-sorting-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bsorting\s+machines?\s+(?:\w+ly\s+)?(clacked|clacks|thumped|thumps|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-roller-conveyor', subject: 'conveyor', subjects: ['conveyor','conveyors'], pattern: /\broller\s+conveyors?\s+(?:\w+ly\s+)?(rumbled|rumbles|clanked|clanks|whirred|whirs|hummed|hums|started|starts)\b/i },
  // More packing machines stayed silent or borrowed a
  // neighbour: tray/cup/lid sealers press their own lids
  // (a plain sealer names none), a bundler straps bundles,
  // a sleeve wrapper slides sleeves (plain wrapper silent),
  // pouch/rotary fillers dose their own way (plain filler
  // silent), a cartoner tucks cartons (not the erector).
  { preset: 'pro-tray-sealer', subject: 'sealer', subjects: ['sealer','sealers'], pattern: /\btray\s+sealers?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|hissed|hisses|hummed|hums|started|starts)\b/i },
  { preset: 'pro-cup-sealer', subject: 'sealer', subjects: ['sealer','sealers'], pattern: /\bcup\s+sealers?\s+(?:\w+ly\s+)?(clicked|clicks|clacked|clacks|hissed|hisses|hummed|hums|started|starts)\b/i },
  { preset: 'pro-lid-sealer', subject: 'sealer', subjects: ['sealer','sealers'], pattern: /\blid\s+sealers?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|clicked|clicks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-bundler', subject: 'bundler', subjects: ['bundler','bundlers'], pattern: /\bbundlers?\s+(?:\w+ly\s+)?(whirred|whirs|clacked|clacks|snapped|snaps|hummed|hums|started|starts)\b/i },
  { preset: 'pro-sleeve-wrapper', subject: 'wrapper', subjects: ['wrapper','wrappers'], pattern: /\bsleeve[\s-]wrappers?\s+(?:\w+ly\s+)?(whirred|whirs|hissed|hisses|hummed|hums|started|starts)\b/i },
  { preset: 'pro-pouch-filler', subject: 'filler', subjects: ['filler','fillers'], pattern: /\bpouch\s+fillers?\s+(?:\w+ly\s+)?(rattled|rattles|clicked|clicks|hissed|hisses|hummed|hums|started|starts)\b/i },
  { preset: 'pro-cartoner', subject: 'cartoner', subjects: ['cartoner','cartoners'], pattern: /\bcartoners?\s+(?:\w+ly\s+)?(clacked|clacks|thumped|thumps|clicked|clicks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-rotary-filler', subject: 'filler', subjects: ['filler','fillers'], pattern: /\brotary\s+fillers?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|hissed|hisses|started|starts)\b/i },
  // Pharma-line machines stayed silent or borrowed a
  // neighbour: tablet press punches (not printing press),
  // capsule/auger/piston fillers dose their own way (plain
  // filler silent), granulator chops, coating pan tumbles
  // (plain pan silent), sachet/counting machines seal and
  // count (plain machine names none).
  { preset: 'pro-tablet-press', subject: 'press', subjects: ['press','presses'], pattern: /\btablet\s+press(?:es)?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-capsule-filler', subject: 'filler', subjects: ['filler','fillers'], pattern: /\bcapsule\s+fillers?\s+(?:\w+ly\s+)?(rattled|rattles|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-granulator', subject: 'granulator', subjects: ['granulator','granulators'], pattern: /\bgranulators?\s+(?:\w+ly\s+)?(buzzed|buzzes|whirred|whirs|hummed|hums|rattled|rattles|started|starts)\b/i },
  { preset: 'pro-coating-pan', subject: 'pan', subjects: ['pan','pans'], pattern: /\bcoating\s+pans?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|whirred|whirs|hissed|hisses|started|starts)\b/i },
  { preset: 'pro-sachet-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bsachet\s+machines?\s+(?:\w+ly\s+)?(snapped|snaps|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-auger-filler', subject: 'filler', subjects: ['filler','fillers'], pattern: /\bauger\s+fillers?\s+(?:\w+ly\s+)?(whirred|whirs|hummed|hums|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-piston-filler', subject: 'filler', subjects: ['filler','fillers'], pattern: /\bpiston\s+fillers?\s+(?:\w+ly\s+)?(hissed|hisses|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-counting-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bcounting\s+machines?\s+(?:\w+ly\s+)?(rattled|rattles|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  // Stick-pack/vacuum-filler, bottle/rotary cappers,
  // wrap/front-back labellers and industrial mixer/blender
  // stayed silent or borrowed sachet, vacuum sealer, capping
  // machine, labelling machine or kitchen blender. Plain
  // machine/filler/capper/labeller/mixer names none; the
  // industrial modifier owns the big mixer/blender.
  { preset: 'pro-stick-pack-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bstick[\s-]pack\s+machines?\s+(?:\w+ly\s+)?(snapped|snaps|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-vacuum-filler', subject: 'filler', subjects: ['filler','fillers'], pattern: /\bvacuum\s+fillers?\s+(?:\w+ly\s+)?(hissed|hisses|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-bottle-capper', subject: 'capper', subjects: ['capper','cappers'], pattern: /\bbottle\s+cappers?\s+(?:\w+ly\s+)?(clicked|clicks|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-rotary-capper', subject: 'capper', subjects: ['capper','cappers'], pattern: /\brotary\s+cappers?\s+(?:\w+ly\s+)?(clacked|clacks|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-wrap-labeller', subject: 'labeller', subjects: ['labeller','labellers','labeler','labelers'], pattern: /\bwrap(?:[\s-]around)?\s+labell?ers?\s+(?:\w+ly\s+)?(whirred|whirs|clicked|clicks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-front-back-labeller', subject: 'labeller', subjects: ['labeller','labellers','labeler','labelers'], pattern: /\bfront[\s-]and[\s-]back\s+labell?ers?\s+(?:\w+ly\s+)?(clicked|clicks|clacked|clacks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-industrial-mixer', subject: 'mixer', subjects: ['mixer','mixers'], pattern: /\bindustrial\s+mixers?\s+(?:\w+ly\s+)?(rumbled|rumbles|churned|churns|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-industrial-blender', subject: 'blender', subjects: ['blender','blenders'], pattern: /\bindustrial\s+blenders?\s+(?:\w+ly\s+)?(roared|roars|whirred|whirs|hummed|hums|started|starts)\b/i },
  // Process-line machines stayed silent or borrowed the
  // kitchen/industrial mixer and ball mill: ribbon/paddle
  // mixers turn their own troughs (plain mixer is kitchen),
  // homogenizer/emulsifier shear liquid, colloid/bead/hammer
  // mills grind their own way (plain mill names none), a
  // centrifuge spins its bowl up.
  { preset: 'pro-ribbon-mixer', subject: 'mixer', subjects: ['mixer','mixers'], pattern: /\bribbon\s+mixers?\s+(?:\w+ly\s+)?(churned|churns|rumbled|rumbles|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-paddle-mixer', subject: 'mixer', subjects: ['mixer','mixers'], pattern: /\bpaddle\s+mixers?\s+(?:\w+ly\s+)?(thumped|thumps|churned|churns|rumbled|rumbles|hummed|hums|started|starts)\b/i },
  { preset: 'pro-homogenizer', subject: 'homogenizer', subjects: ['homogenizer','homogenizers','homogeniser','homogenisers'], pattern: /\bhomogeni[sz]ers?\s+(?:\w+ly\s+)?(hissed|hisses|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-emulsifier', subject: 'emulsifier', subjects: ['emulsifier','emulsifiers'], pattern: /\bemulsifiers?\s+(?:\w+ly\s+)?(whirred|whirs|hummed|hums|buzzed|buzzes|started|starts)\b/i },
  { preset: 'pro-colloid-mill', subject: 'mill', subjects: ['mill','mills'], pattern: /\bcolloid\s+mills?\s+(?:\w+ly\s+)?(ground|grinds|rumbled|rumbles|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-bead-mill', subject: 'mill', subjects: ['mill','mills'], pattern: /\bbead\s+mills?\s+(?:\w+ly\s+)?(rattled|rattles|ground|grinds|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-hammer-mill', subject: 'mill', subjects: ['mill','mills'], pattern: /\bhammer\s+mills?\s+(?:\w+ly\s+)?(pounded|pounds|thumped|thumps|rumbled|rumbles|roared|roars|started|starts)\b/i },
  { preset: 'pro-centrifuge', subject: 'centrifuge', subjects: ['centrifuge','centrifuges'], pattern: /\bcentrifuges?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|spun|spins|started|starts)\b/i },
  // Thermal/process machines stayed silent or borrowed the
  // vacuum cleaner, coffee grinder, stand mixer or hair
  // dryer: vacuum tumbler rolls under suction, meat grinder
  // crushes through its plate, planetary mixer orbits its
  // beater, retort/autoclave vent steam, freeze/spray/
  // fluid-bed dryers each dry their own way. Plain tumbler,
  // grinder, mixer or dryer names none of them.
  { preset: 'pro-vacuum-tumbler', subject: 'tumbler', subjects: ['tumbler','tumblers'], pattern: /\bvacuum\s+tumblers?\s+(?:\w+ly\s+)?(tumbled|tumbles|rolled|rolls|rumbled|rumbles|hissed|hisses|started|starts)\b/i },
  { preset: 'pro-meat-grinder', subject: 'grinder', subjects: ['grinder','grinders'], pattern: /\bmeat\s+grinders?\s+(?:\w+ly\s+)?(ground|grinds|whirred|whirs|hummed|hums|roared|roars|started|starts)\b/i },
  { preset: 'pro-planetary-mixer', subject: 'mixer', subjects: ['mixer','mixers'], pattern: /\bplanetary\s+mixers?\s+(?:\w+ly\s+)?(whirred|whirs|churned|churns|hummed|hums|rumbled|rumbles|started|starts)\b/i },
  { preset: 'pro-retort', subject: 'retort', subjects: ['retort','retorts'], pattern: /\bretorts?\s+(?:\w+ly\s+)?(hissed|hisses|vented|vents|rumbled|rumbles|hummed|hums|started|starts)\b/i },
  { preset: 'pro-autoclave', subject: 'autoclave', subjects: ['autoclave','autoclaves'], pattern: /\bautoclaves?\s+(?:\w+ly\s+)?(hissed|hisses|vented|vents|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-freeze-dryer', subject: 'dryer', subjects: ['dryer','dryers'], pattern: /\bfreeze[\s-]dryers?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|hissed|hisses|started|starts)\b/i },
  { preset: 'pro-spray-dryer', subject: 'dryer', subjects: ['dryer','dryers'], pattern: /\bspray\s+dryers?\s+(?:\w+ly\s+)?(hissed|hisses|whirred|whirs|roared|roars|hummed|hums|started|starts)\b/i },
  { preset: 'pro-fluid-bed-dryer', subject: 'dryer', subjects: ['dryer','dryers'], pattern: /\bfluid[\s-]bed\s+dryers?\s+(?:\w+ly\s+)?(bubbled|bubbles|rumbled|rumbles|hummed|hums|whirred|whirs|started|starts)\b/i },
  // Bakery/food-process machines stayed silent or borrowed
  // the hair dryer or oven tick: drum/rotary dryers dry by
  // drum, a tunnel oven carries trays through heat, dough
  // divider/sheeter work dough, a bowl cutter chops under
  // its lid, a sausage stuffer fills casings and a blast
  // chiller blasts cold air. Plain dryer, oven, divider,
  // sheeter, cutter, stuffer or chiller names none of them.
  { preset: 'pro-drum-dryer', subject: 'dryer', subjects: ['dryer','dryers'], pattern: /\bdrum\s+dryers?\s+(?:\w+ly\s+)?(rumbled|rumbles|scraped|scrapes|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-rotary-dryer', subject: 'dryer', subjects: ['dryer','dryers'], pattern: /\brotary\s+dryers?\s+(?:\w+ly\s+)?(rumbled|rumbles|roared|roars|hissed|hisses|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-tunnel-oven', subject: 'oven', subjects: ['oven','ovens'], pattern: /\btunnel\s+ovens?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|roared|roars|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-dough-divider', subject: 'divider', subjects: ['divider','dividers'], pattern: /\bdough\s+dividers?\s+(?:\w+ly\s+)?(thumped|thumps|clacked|clacks|clicked|clicks|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-dough-sheeter', subject: 'sheeter', subjects: ['sheeter','sheeters'], pattern: /\bdough\s+sheeters?\s+(?:\w+ly\s+)?(squeaked|squeaks|slapped|slaps|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-bowl-cutter', subject: 'cutter', subjects: ['cutter','cutters'], pattern: /\bbowl\s+cutters?\s+(?:\w+ly\s+)?(chopped|chops|buzzed|buzzes|whirred|whirs|roared|roars|hummed|hums|started|starts)\b/i },
  { preset: 'pro-sausage-stuffer', subject: 'stuffer', subjects: ['stuffer','stuffers'], pattern: /\bsausage\s+stuffers?\s+(?:\w+ly\s+)?(hissed|hisses|squeaked|squeaks|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-blast-chiller', subject: 'chiller', subjects: ['chiller','chillers'], pattern: /\bblast\s+chillers?\s+(?:\w+ly\s+)?(roared|roars|hummed|hums|whirred|whirs|hissed|hisses|started|starts)\b/i },
  // Process/bakery machines stayed silent or borrowed the
  // stand mixer: a kneader folds stiff dough, an extruder
  // forces melt through its die, a pelletizer chops strands,
  // a crystallizer stirs crystals out, an evaporator boils
  // under vacuum, a pasteurizer heats through plates, a
  // spiral mixer turns its bowl and a proofer breathes warm
  // damp air. Plain mixer names none; hand kneading/proofing
  // is not a machine.
  { preset: 'pro-kneader', subject: 'kneader', subjects: ['kneader','kneaders'], pattern: /\bkneaders?\s+(?:\w+ly\s+)?(thumped|thumps|slapped|slaps|rumbled|rumbles|hummed|hums|started|starts)\b/i },
  { preset: 'pro-extruder', subject: 'extruder', subjects: ['extruder','extruders'], pattern: /\bextruders?\s+(?:\w+ly\s+)?(hissed|hisses|whirred|whirs|rumbled|rumbles|hummed|hums|started|starts)\b/i },
  { preset: 'pro-pelletizer', subject: 'pelletizer', subjects: ['pelletizer','pelletizers','pelletiser','pelletisers'], pattern: /\bpelleti[sz]ers?\s+(?:\w+ly\s+)?(chopped|chops|rattled|rattles|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-crystallizer', subject: 'crystallizer', subjects: ['crystallizer','crystallizers','crystalliser','crystallisers'], pattern: /\bcrystalli[sz]ers?\s+(?:\w+ly\s+)?(scraped|scrapes|rumbled|rumbles|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-evaporator', subject: 'evaporator', subjects: ['evaporator','evaporators'], pattern: /\bevaporators?\s+(?:\w+ly\s+)?(hissed|hisses|bubbled|bubbles|rumbled|rumbles|hummed|hums|started|starts)\b/i },
  { preset: 'pro-pasteurizer', subject: 'pasteurizer', subjects: ['pasteurizer','pasteurizers','pasteuriser','pasteurisers'], pattern: /\bpasteuri[sz]ers?\s+(?:\w+ly\s+)?(hummed|hums|hissed|hisses|whirred|whirs|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-spiral-mixer', subject: 'mixer', subjects: ['mixer','mixers'], pattern: /\bspiral\s+mixers?\s+(?:\w+ly\s+)?(thumped|thumps|rumbled|rumbles|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-proofer', subject: 'proofer', subjects: ['proofer','proofers'], pattern: /\b(?:proofers?|proofing\s+cabinets?)\s+(?:\w+ly\s+)?(hummed|hums|hissed|hisses|whirred|whirs|started|starts)\b/i },
  // Bakery/food-process machines stayed silent or borrowed
  // the oven tick / hair dryer: deck, rack, rotary and combi
  // ovens each bake their own way, a smokehouse draws smoke,
  // a spiral freezer climbs through cold air, a vacuum
  // packer sucks a pouch down and seals it, a belt dryer
  // carries produce under warm air. Plain oven, freezer,
  // packer or dryer names none of them.
  { preset: 'pro-deck-oven', subject: 'oven', subjects: ['oven','ovens'], pattern: /\bdeck\s+ovens?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|roared|roars|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-rack-oven', subject: 'oven', subjects: ['oven','ovens'], pattern: /\brack\s+ovens?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|roared|roars|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-rotary-oven', subject: 'oven', subjects: ['oven','ovens'], pattern: /\brotary\s+ovens?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|roared|roars|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-combi-oven', subject: 'oven', subjects: ['oven','ovens'], pattern: /\bcombi(?:nation)?\s+ovens?\s+(?:\w+ly\s+)?(hissed|hisses|rumbled|rumbles|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-smokehouse', subject: 'smokehouse', subjects: ['smokehouse','smokehouses'], pattern: /\bsmokehouses?\s+(?:\w+ly\s+)?(crackled|crackles|hummed|hums|hissed|hisses|started|starts)\b/i },
  { preset: 'pro-spiral-freezer', subject: 'freezer', subjects: ['freezer','freezers'], pattern: /\bspiral\s+freezers?\s+(?:\w+ly\s+)?(roared|roars|hummed|hums|whirred|whirs|rumbled|rumbles|started|starts)\b/i },
  { preset: 'pro-vacuum-packer', subject: 'packer', subjects: ['packer','packers'], pattern: /\bvacuum\s+packers?\s+(?:\w+ly\s+)?(hissed|hisses|sucked|sucks|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-belt-dryer', subject: 'dryer', subjects: ['dryer','dryers'], pattern: /\bbelt\s+dryers?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|whirred|whirs|roared|roars|started|starts)\b/i },
  // Chocolate/frozen line stayed silent or borrowed the
  // generic machine/conveyor: a conche drags rollers through
  // chocolate, a tempering machine pumps it through cooling
  // plates, ice-cream/soft-serve/slush machines churn and
  // scrape their mix cold, a refiner grinds between rolls, a
  // melanger turns stone wheels, an enrober pours a curtain.
  // Plain machine names none of them.
  { preset: 'pro-conche', subject: 'conche', subjects: ['conche','conches'], pattern: /\bconches?\s+(?:\w+ly\s+)?(rumbled|rumbles|sloshed|sloshes|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-tempering-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\btempering\s+machines?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-ice-cream-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bice[\s-]cream\s+machines?\s+(?:\w+ly\s+)?(churned|churns|hummed|hums|whirred|whirs|rumbled|rumbles|started|starts)\b/i },
  { preset: 'pro-soft-serve-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bsoft[\s-]serve\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|hummed|hums|churned|churns|started|starts)\b/i },
  { preset: 'pro-slush-machine', subject: 'machine', subjects: ['machine','machines'], pattern: /\bslush\s+machines?\s+(?:\w+ly\s+)?(scraped|scrapes|rattled|rattles|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-refiner', subject: 'refiner', subjects: ['refiner','refiners'], pattern: /\brefiners?\s+(?:\w+ly\s+)?(ground|grinds|rumbled|rumbles|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-melanger', subject: 'melanger', subjects: ['melanger','melangers'], pattern: /\bmelangers?\s+(?:\w+ly\s+)?(rumbled|rumbles|scraped|scrapes|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-enrober', subject: 'enrober', subjects: ['enrober','enrobers'], pattern: /\benrobers?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|rumbled|rumbles|started|starts)\b/i },
  // Cold/dairy line: retarder holds dough cold, blast
  // freezer drives arctic air, butter churn slaps cream,
  // cream separator spins milk apart, decanter scrolls
  // solids, spray chiller mists, fluid-bed cooler floats
  // granules, vacuum cooler pulls steam. Plain freezer/
  // churn/separator/cooler names none of them; churning
  // by hand stays silent.
  { preset: 'pro-retarder', subject: 'retarder', subjects: ['retarder','retarders'], pattern: /\bretarders?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-blast-freezer', subject: 'freezer', subjects: ['freezer','freezers'], pattern: /\bblast\s+freezers?\s+(?:\w+ly\s+)?(roared|roars|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-butter-churn', subject: 'churn', subjects: ['churn','churns'], pattern: /\bbutter\s+churns?\s+(?:\w+ly\s+)?(slapped|slaps|churned|churns|thumped|thumps|started|starts)\b/i },
  { preset: 'pro-cream-separator', subject: 'separator', subjects: ['separator','separators'], pattern: /\bcream\s+separators?\s+(?:\w+ly\s+)?(whirred|whirs|hummed|hums|spun|spins|started|starts)\b/i },
  { preset: 'pro-decanter', subject: 'decanter', subjects: ['decanter','decanters'], pattern: /\bdecanters?\s+(?:\w+ly\s+)?(rumbled|rumbles|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-spray-chiller', subject: 'chiller', subjects: ['chiller','chillers'], pattern: /\bspray\s+chillers?\s+(?:\w+ly\s+)?(hissed|hisses|hummed|hums|whirred|whirs|started|starts)\b/i },
  { preset: 'pro-fluid-bed-cooler', subject: 'cooler', subjects: ['cooler','coolers'], pattern: /\bfluid[\s-]bed\s+coolers?\s+(?:\w+ly\s+)?(rattled|rattles|hummed|hums|whirred|whirs|roared|roars|started|starts)\b/i },
  { preset: 'pro-vacuum-cooler', subject: 'cooler', subjects: ['cooler','coolers'], pattern: /\bvacuum\s+coolers?\s+(?:\w+ly\s+)?(hissed|hisses|sucked|sucks|hummed|hums|started|starts)\b/i },
  // Print-shop/office machines stayed silent or borrowed
  // the desktop printer: screen printer pulls a squeegee,
  // pad printer stamps, offset press rolls cylinders,
  // photocopier sweeps its light bar, fax machine feeds
  // pages (its beep keeps its own), plotter steps a pen,
  // 3D printer lays filament, shredder chews sheets. A
  // plain printer, press or machine names none of them.
  { preset: 'pro-screen-printer', subject: 'printer', subjects: ['printer', 'printers'], pattern: /\bscreen\s+printers?\s+(?:\w+ly\s+)?(clacked|clacks|clicked|clicks|squeaked|squeaks|thumped|thumps|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-pad-printer', subject: 'printer', subjects: ['printer', 'printers'], pattern: /\bpad\s+printers?\s+(?:\w+ly\s+)?(clicked|clicks|clacked|clacks|thumped|thumps|whirred|whirs|hummed|hums|started|starts)\b/i },
  { preset: 'pro-offset-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\boffset\s+press(?:es)?\s+(?:\w+ly\s+)?(rumbled|rumbles|clanked|clanks|hummed|hums|rolled|rolls|thumped|thumps|ran|runs|started|starts)\b/i },
  { preset: 'pro-photocopier', subject: 'photocopier', subjects: ['photocopier', 'photocopiers', 'copier', 'copiers'], pattern: /\b(?:photo)?copiers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|clicked|clicks|clacked|clacks|ran|runs|started|starts)\b/i },
  { preset: 'pro-fax-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bfax\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|clicked|clicks|hummed|hums|started|starts)\b/i },
  { preset: 'pro-plotter', subject: 'plotter', subjects: ['plotter', 'plotters'], pattern: /\bplotters?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|clicked|clicks|hummed|hums|buzzed|buzzes|started|starts)\b/i },
  { preset: 'pro-3d-printer', subject: 'printer', subjects: ['printer', 'printers'], pattern: /\b3d\s+printers?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|buzzed|buzzes|clicked|clicks|started|starts)\b/i },
  { preset: 'pro-shredder', subject: 'shredder', subjects: ['shredder', 'shredders'], pattern: /\b(?:paper\s+)?shredders?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|buzzed|buzzes|ground|grinds|rattled|rattles|chewed|chews|started|starts)\b/i },
  // Letterpress/risograph/flexo/gravure presses, document
  // scanner and textile machines were silent or borrowed
  // sewing/printing press. Plain press/scanner/machine and
  // hand embroidery/knitting name none of them.
  { preset: 'pro-letterpress', subject: 'letterpress', subjects: ['letterpress', 'letterpresses'], pattern: /\bletterpress(?:es)?\s+(?:\w+ly\s+)?(thumped|thumps|clanked|clanks|clacked|clacks|hummed|hums|ran|runs|started|starts)\b/i },
  { preset: 'pro-risograph', subject: 'risograph', subjects: ['risograph', 'risographs'], pattern: /\brisographs?\s+(?:\w+ly\s+)?(hummed|hums|whirred|whirs|clacked|clacks|ran|runs|started|starts)\b/i },
  { preset: 'pro-flexo-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bflexo(?:graphic)?\s+press(?:es)?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|whirred|whirs|rolled|rolls|ran|runs|started|starts)\b/i },
  { preset: 'pro-gravure-press', subject: 'press', subjects: ['press', 'presses'], pattern: /\bgravure\s+press(?:es)?\s+(?:\w+ly\s+)?(rumbled|rumbles|hummed|hums|whirred|whirs|rolled|rolls|ran|runs|started|starts)\b/i },
  { preset: 'pro-document-scanner', subject: 'scanner', subjects: ['scanner', 'scanners'], pattern: /\b(?:document|flatbed)\s+scanners?\s+(?:\w+ly\s+)?(whirred|whirs|hummed|hums|clicked|clicks|ran|runs|started|starts)\b/i },
  { preset: 'pro-embroidery-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bembroidery\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|clicked|clicks|clattered|clatters|hummed|hums|ran|runs|started|starts)\b/i },
  { preset: 'pro-knitting-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\bknitting\s+machines?\s+(?:\w+ly\s+)?(clicked|clicks|clacked|clacks|clattered|clatters|whirred|whirs|hummed|hums|ran|runs|started|starts)\b/i },
  { preset: 'pro-overlock-machine', subject: 'machine', subjects: ['machine', 'machines'], pattern: /\b(?:overlock|serger)\s+machines?\s+(?:\w+ly\s+)?(whirred|whirs|clicked|clicks|clattered|clatters|hummed|hums|ran|runs|started|starts)\b|\bsergers?\s+(?:\w+ly\s+)?(whirred|whirs|clicked|clicks|clattered|clatters|hummed|hums|ran|runs|started|starts)\b/i },
];

/**
 * Figurative subjects must not fire literal effects — the illogical
 * SFX class: "the train of thought rolled on", "the glass ceiling
 * shattered", "a wave of relief crashed over her" are metaphors,
 * not physical events, even when the hero type on stage carries
 * the subject word. Guards are constructions, not single lines:
 * subject + of + abstract noun (engine of growth, clock of
 * history, river of time), compound metaphor nouns (glass
 * ceiling, bell curve, rain check), and idiom verb phrases
 * (bell rang true, coins fell out of use). Literal controls stay
 * audible: "bell of the tower rang", "heart of the patient beat",
 * "engine of the train roared", "fire in the hearth crackled".
 */
const ABSTRACT_OF = 'habit|poverty|oppression|thought|change|growth|history|relief|panic|fear|anger|joy|sorrow|hope|time|life|death|progress|darkness|silence|memory|nostalgia|freedom|justice|opportunity|perception|ideas|the economy|the future|the past';
function figurativeSubject(rule: EventRule, text: string): boolean {
  // Compound appliances sharing a head noun: a snow blower is
  // not a leaf blower, an ice maker is not a bread maker — the
  // modifier owns the sound, in the line and in pronoun context.
  // Rice spread on the ground to dry is not rice being ground:
  // the subject scan would claim the noun "ground" as the verb.
  if (rule.preset === 'pro-gristmill' && /\bon the ground\b/i.test(text) && !/\b(?:ground|grinds|grinding)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:spices?|turmeric|rice|grain|wheat|dal|lentils?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-leaf-blower' && /\bsnow\s+blowers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-snow-blower' && /\bleaf\s+blowers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bread-maker' && /\b(?:ice|coffee)\s+makers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-ice-maker' && /\b(?:bread|coffee)\s+makers?\b/i.test(text)) return true;
  // The modifier must actually be spoken: a plain fryer is a
  // pan of oil and a plain maker names no appliance, so the
  // head noun alone (which the subject scan would claim) earns
  // none of these sounds. No mention at all (pronoun lines)
  // is not blocked here — context decides those.
  if (rule.preset === 'pro-air-fryer' && /\bfryers?\b/i.test(text) && !/\bair\s+fryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bread-maker' && /\bmakers?\b/i.test(text) && !/\bbread\s+makers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-ice-maker' && /\bmakers?\b/i.test(text) && !/\bice\s+makers?\b/i.test(text)) return true;
  // Rice and slow cookers share the head noun exactly as the
  // makers do: the modifier owns the sound, and a plain cooker
  // (a person cooking, or an unnamed appliance) earns neither.
  if (rule.preset === 'pro-rice-cooker' && /\bslow\s+cookers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-slow-cooker' && /\brice\s+cookers?\b/i.test(text)) return true;
  if ((rule.preset === 'pro-rice-cooker' || rule.preset === 'pro-slow-cooker') && /\bcookers?\b/i.test(text) && !/\b(?:rice|slow)\s+cookers?\b/i.test(text)) return true;
  // The steam whistle belongs to kettle and pressure cooker:
  // a rice/slow cooker named as whistling earns none of it,
  // unless a kettle or pressure cooker is also named.
  if (rule.preset === 'pro-kettle-whistle' && /\b(?:rice|slow)\s+cookers?\s+(?:\w+ly\s+)?(?:whistled|whistles|whistling|hissed|hisses)\b/i.test(text) && !/\b(?:kettle|pressure\s+cookers?)\b/i.test(text)) return true;
  // A beeping signal is a pedestrian crossing only with its
  // modifier spoken; a phone signal beeping is not traffic.
  if (rule.preset === 'pro-traffic-signal' && !/\b(?:traffic|pedestrian|crossing)\s+signals?\b/i.test(text)) return true;
  // A light turning green is a signal changing, not a switch
  // clicking: the toggle needs its on/off construction spoken.
  if (rule.preset === 'pro-ui-toggle' && !/\b(?:switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\b[^.]*\b(?:on|off)\b/i.test(text) && !/\blight\s+switch\s+(?:\w+ly\s+)?(?:clicked|clicks)\b/i.test(text)) return true;
  // A plain processor is a chip or a person processing paper;
  // only a food processor pulses in a kitchen. No mention at
  // all (pronoun lines) is not blocked here — context decides.
  if (rule.preset === 'pro-food-processor' && /\bprocessors?\b/i.test(text) && !/\bfood\s+processors?\b/i.test(text)) return true;
  // A plain heater may be a space heater or a person heating
  // something; only a water heater rumbles in a tank. A boiler
  // room is a place, not the boiler sounding.
  if (rule.preset === 'pro-water-heater' && /\bheaters?\b/i.test(text) && !/\bwater\s+heaters?\b/i.test(text)) return true;
  if (rule.preset === 'pro-space-heater' && /\bheaters?\b/i.test(text) && !/\bspace\s+heaters?\b/i.test(text)) return true;
  if (rule.preset === 'pro-boiler' && /\bboiler\s+room\b/i.test(text)) return true;
  if (rule.preset === 'pro-air-purifier' && /\bpurifiers?\b/i.test(text) && !/\bair\s+purifiers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-water-softener' && /\bsofteners?\b/i.test(text) && !/\bwater\s+softeners?\b/i.test(text)) return true;
  if (rule.preset === 'pro-coffee-grinder' && /\bgrinders?\b/i.test(text) && !/\bcoffee\s+grinders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-can-opener' && /\bopeners?\b/i.test(text) && !/\bcan\s+openers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-water-flosser' && /\bflossers?\b/i.test(text) && !/\bwater\s+flossers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-electric-knife' && /\b(?:knife|knives)\b/i.test(text) && !/\belectric\s+(?:knife|knives)\b/i.test(text)) return true;
  if (rule.preset === 'pro-massage-gun' && /\bguns?\b/i.test(text) && !/\bmassage\s+guns?\b/i.test(text)) return true;
  if (rule.preset === 'pro-lint-remover' && /\b(?:removers?|shavers?)\b/i.test(text) && !/\b(?:lint|fabric)\s+(?:removers?|shavers?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-heated-blanket' && /\bblankets?\b/i.test(text) && !/\b(?:heated|electric)\s+blankets?\b/i.test(text)) return true;
  if (rule.preset === 'pro-angle-grinder' && /\bgrinders?\b/i.test(text) && !/\bangle\s+grinders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-circular-saw' && /\bsaws?\b/i.test(text) && !/\b(?:circular|table|mitre|miter|band)\s+saws?\b/i.test(text)) return true;
  if (rule.preset === 'pro-air-compressor' && /\bcompressors?\b/i.test(text) && !/\bair\s+compressors?\b/i.test(text)) return true;
  if (rule.preset === 'pro-nail-gun' && /\bguns?\b/i.test(text) && !/\bnail\s+guns?\b/i.test(text)) return true;
  if (rule.preset === 'pro-rivet-gun' && /\bguns?\b/i.test(text) && !/\brivet\s+guns?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spray-gun' && /\bguns?\b/i.test(text) && !/\b(?:spray|paint\s+spray)\s+guns?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bench-grinder' && /\bgrinders?\b/i.test(text) && !/\bbench\s+grinders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-air-hammer' && /\bhammers?\b/i.test(text) && !/\bair\s+hammers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-sandblaster' && /\bblasters?\b/i.test(text) && !/\b(?:sandblasters?|sand\s+blasters?)\b/i.test(text)) return true;
  // A needle gun is a pneumatic scaler, not a sewing
  // needle: it returns the sewing machine's clatter.
  if (rule.preset === 'pro-sewing-machine' && /\bneedle\s+guns?\b/i.test(text)) return true;
  if (rule.preset === 'pro-needle-gun' && /\bguns?\b/i.test(text) && !/\bneedle\s+guns?\b/i.test(text)) return true;
  if (rule.preset === 'pro-powder-coating-gun' && /\bguns?\b/i.test(text) && !/\bpowder\s+(?:coating\s+)?guns?\b/i.test(text)) return true;
  // A press brake bends sheet; a plain brake is the road
  // squeal's, and the press brake never squeals for it.
  if (rule.preset === 'pro-press-brake' && /\bbrakes?\b/i.test(text) && !/\bpress\s+brakes?\b/i.test(text)) return true;
  if (rule.preset === 'pro-brake-squeal' && /\bpress\s+brakes?\b/i.test(text)) return true;
  if (rule.preset === 'pro-guillotine-shear' && /\bshears?\b/i.test(text) && !/\bguillotine\s+shears?\b/i.test(text)) return true;
  if (rule.preset === 'pro-chop-saw' && /\bsaws?\b/i.test(text) && !/\bchop\s+saws?\b/i.test(text)) return true;
  if (rule.preset === 'pro-power-hammer' && /\bhammers?\b/i.test(text) && !/\bpower\s+hammers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-treadle-hammer' && /\bhammers?\b/i.test(text) && !/\btreadle\s+hammers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-steam-hammer' && /\bhammers?\b/i.test(text) && !/\bsteam\s+hammers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-drop-hammer' && /\bhammers?\b/i.test(text) && !/\bdrop\s+hammers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-hydraulic-press' && /\bpress(?:es)?\b/i.test(text) && !/\bhydraulic\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-printing-press' && /\bhydraulic\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-air-hammer' && /\b(?:power|treadle|steam|drop)\s+hammers?\b/i.test(text)) return true;
  // The modifier owns each press and hammer: a plain press
  // or hammer earns none of these, and the older machines
  // never borrow the new ones' sounds, nor the reverse.
  if (rule.preset === 'pro-trip-hammer' && /\bhammers?\b/i.test(text) && !/\btrip\s+hammers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-punch-press' && /\bpress(?:es)?\b/i.test(text) && !/\bpunch\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-screw-press' && /\bpress(?:es)?\b/i.test(text) && !/\bscrew\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fly-press' && /\bpress(?:es)?\b/i.test(text) && !/\bfly\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-arbor-press' && /\bpress(?:es)?\b/i.test(text) && !/\barbor\s+press(?:es)?\b/i.test(text)) return true;
  if ((rule.preset === 'pro-power-hammer' || rule.preset === 'pro-treadle-hammer' || rule.preset === 'pro-steam-hammer' || rule.preset === 'pro-drop-hammer' || rule.preset === 'pro-air-hammer') && /\btrip\s+hammers?\b/i.test(text)) return true;
  if ((rule.preset === 'pro-hydraulic-press' || rule.preset === 'pro-printing-press') && /\b(?:punch|screw|fly|arbor|coining|embossing|offset|tablet|flexo(?:graphic)?|gravure)\s+press(?:es)?\b/i.test(text)) return true;
  // The modifier owns each finishing machine: a plain
  // mill, machine, press or cutter earns none of these,
  // and the conveyor returns the slitting and laminating
  // machines it used to borrow for.
  if (rule.preset === 'pro-rolling-mill' && /\bmills?\b/i.test(text) && !/\brolling\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-slitting-machine' && /\bmachines?\b/i.test(text) && !/\bslitting\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-coining-press' && /\bpress(?:es)?\b/i.test(text) && !/\bcoining\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-embossing-press' && /\bpress(?:es)?\b/i.test(text) && !/\bembossing\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-die-cutter' && /\bcutters?\b/i.test(text) && !/\bdie[\s-]cutters?\b/i.test(text)) return true;
  if (rule.preset === 'pro-laminating-machine' && /\bmachines?\b/i.test(text) && !/\blaminating\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-folding-machine' && /\bmachines?\b/i.test(text) && !/\bfolding\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-binding-machine' && /\bmachines?\b/i.test(text) && !/\bbinding\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-perforating-machine' && /\bmachines?\b/i.test(text) && !/\bperforating\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-collating-machine' && /\bmachines?\b/i.test(text) && !/\bcollating\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-wire-stitcher' && /\bstitchers?\b/i.test(text) && !/\bwire\s+stitchers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-shrink-wrapper' && /\bwrappers?\b/i.test(text) && !/\bshrink[\s-]wrappers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-saddle-stitcher' && /\bstitchers?\b/i.test(text) && !/\bsaddle[\s-]stitchers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-perfect-binder' && /\bbinders?\b/i.test(text) && !/\bperfect\s+binders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-creasing-machine' && /\bmachines?\b/i.test(text) && !/\bcreasing\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-scoring-machine' && /\bmachines?\b/i.test(text) && !/\bscoring\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-numbering-machine' && /\bmachines?\b/i.test(text) && !/\bnumbering\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-strapping-machine' && /\bmachines?\b/i.test(text) && !/\bstrapping\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-case-maker' && /\bmakers?\b/i.test(text) && !/\bcase[\s-]makers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-jogging-machine' && /\bmachines?\b/i.test(text) && !/\bjogging\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-booklet-maker' && /\bmakers?\b/i.test(text) && !/\bbooklet[\s-]makers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-envelope-machine' && /\bmachines?\b/i.test(text) && !/\benvelope\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-labelling-machine' && /\bmachines?\b/i.test(text) && !/\blabell?ing\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-banding-machine' && /\bmachines?\b/i.test(text) && !/\bbanding\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-corner-rounder' && /\brounders?\b/i.test(text) && !/\bcorner[\s-]rounders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-paper-drill' && /\bdrills?\b/i.test(text) && !/\bpaper\s+drills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-drill' && /\bpaper\s+drills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-envelope-sealer' && /\bsealers?\b/i.test(text) && !/\benvelope\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-label-applicator' && /\bapplicators?\b/i.test(text) && !/\blabel\s+applicators?\b/i.test(text)) return true;
  if (rule.preset === 'pro-carton-sealer' && /\bsealers?\b/i.test(text) && !/\bcarton\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-stretch-wrapper' && /\bwrappers?\b/i.test(text) && !/\bstretch[\s-]wrappers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum-sealer' && /\bsealers?\b/i.test(text) && !/\bvacuum\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum' && /\bvacuum\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-heat-sealer' && /\bsealers?\b/i.test(text) && !/\bheat\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-tape-machine' && /\bmachines?\b/i.test(text) && !/\btape\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-pallet-wrapper' && /\bwrappers?\b/i.test(text) && !/\bpallet[\s-]wrappers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-case-sealer' && /\bsealers?\b/i.test(text) && !/\bcase\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bag-sealer' && /\bsealers?\b/i.test(text) && !/\bbag\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-case-packer' && /\bpackers?\b/i.test(text) && !/\bcase\s+packers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-carton-erector' && /\berectors?\b/i.test(text) && !/\bcarton\s+erectors?\b/i.test(text)) return true;
  if (rule.preset === 'pro-filling-machine' && /\bmachines?\b/i.test(text) && !/\bfilling\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-box-sealer' && /\bsealers?\b/i.test(text) && !/\bbox\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-impulse-sealer' && /\bsealers?\b/i.test(text) && !/\bimpulse\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-band-sealer' && /\bsealers?\b/i.test(text) && !/\bband\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-capping-machine' && /\bmachines?\b/i.test(text) && !/\bcapping\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bottle-filler' && /\bfillers?\b/i.test(text) && !/\bbottle\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-can-seamer' && /\bseamers?\b/i.test(text) && !/\bcan\s+seamers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-shrink-tunnel' && /\btunnels?\b/i.test(text) && !/\bshrink\s+tunnels?\b/i.test(text)) return true;
  if (rule.preset === 'pro-flow-wrapper' && /\bwrappers?\b/i.test(text) && !/\bflow[\s-]wrappers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-blister-machine' && /\bmachines?\b/i.test(text) && !/\bblister\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-metal-detector' && /\bdetectors?\b/i.test(text) && !/\bmetal\s+detectors?\b/i.test(text)) return true;
  if (rule.preset === 'pro-inkjet-coder' && /\bcoders?\b/i.test(text) && !/\b(?:inkjet|date)\s+coders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-sorting-machine' && /\bmachines?\b/i.test(text) && !/\bsorting\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-roller-conveyor' && /\bconveyors?\b/i.test(text) && !/\broller\s+conveyors?\b/i.test(text)) return true;
  if (rule.preset === 'pro-tray-sealer' && /\bsealers?\b/i.test(text) && !/\btray\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-cup-sealer' && /\bsealers?\b/i.test(text) && !/\bcup\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-lid-sealer' && /\bsealers?\b/i.test(text) && !/\blid\s+sealers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-sleeve-wrapper' && /\bwrappers?\b/i.test(text) && !/\bsleeve[\s-]wrappers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-pouch-filler' && /\bfillers?\b/i.test(text) && !/\bpouch\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-rotary-filler' && /\bfillers?\b/i.test(text) && !/\brotary\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-tablet-press' && /\bpress(?:es)?\b/i.test(text) && !/\btablet\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-capsule-filler' && /\bfillers?\b/i.test(text) && !/\bcapsule\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-coating-pan' && /\bpans?\b/i.test(text) && !/\bcoating\s+pans?\b/i.test(text)) return true;
  if (rule.preset === 'pro-sachet-machine' && /\bmachines?\b/i.test(text) && !/\bsachet\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-auger-filler' && /\bfillers?\b/i.test(text) && !/\bauger\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-piston-filler' && /\bfillers?\b/i.test(text) && !/\bpiston\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-counting-machine' && /\bmachines?\b/i.test(text) && !/\bcounting\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-stick-pack-machine' && /\bmachines?\b/i.test(text) && !/\bstick[\s-]pack\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum-filler' && /\bfillers?\b/i.test(text) && !/\bvacuum\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum' && /\bvacuum\s+fillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-conveyor' && /\bstick[\s-]pack\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bottle-capper' && /\bcappers?\b/i.test(text) && !/\bbottle\s+cappers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-rotary-capper' && /\bcappers?\b/i.test(text) && !/\brotary\s+cappers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-wrap-labeller' && /\blabell?ers?\b/i.test(text) && !/\bwrap(?:[\s-]around)?\s+labell?ers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-front-back-labeller' && /\blabell?ers?\b/i.test(text) && !/\bfront[\s-]and[\s-]back\s+labell?ers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-industrial-mixer' && /\bmixers?\b/i.test(text) && !/\bindustrial\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-industrial-blender' && /\bblenders?\b/i.test(text) && !/\bindustrial\s+blenders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-blender' && /\bindustrial\s+blenders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-ribbon-mixer' && /\bmixers?\b/i.test(text) && !/\bribbon\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-paddle-mixer' && /\bmixers?\b/i.test(text) && !/\bpaddle\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-stand-mixer' && /\b(?:ribbon|paddle)\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-colloid-mill' && /\bmills?\b/i.test(text) && !/\bcolloid\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bead-mill' && /\bmills?\b/i.test(text) && !/\bbead\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-hammer-mill' && /\bmills?\b/i.test(text) && !/\bhammer\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-steel-strike' && /\bhammer\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum-tumbler' && /\btumblers?\b/i.test(text) && !/\bvacuum\s+tumblers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum' && /\bvacuum\s+tumblers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-meat-grinder' && /\bgrinders?\b/i.test(text) && !/\bmeat\s+grinders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-planetary-mixer' && /\bmixers?\b/i.test(text) && !/\bplanetary\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-stand-mixer' && /\bplanetary\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-freeze-dryer' && /\bdryers?\b/i.test(text) && !/\bfreeze[\s-]dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spray-dryer' && /\bdryers?\b/i.test(text) && !/\bspray\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fluid-bed-dryer' && /\bdryers?\b/i.test(text) && !/\bfluid[\s-]bed\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-drum-dryer' && /\bdryers?\b/i.test(text) && !/\bdrum\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-rotary-dryer' && /\bdryers?\b/i.test(text) && !/\brotary\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-tunnel-oven' && /\bovens?\b/i.test(text) && !/\btunnel\s+ovens?\b/i.test(text)) return true;
  if (rule.preset === 'pro-oven-tick' && /\btunnel\s+ovens?\b/i.test(text) && !/\b(?:kitchen\s+)?ovens?\s+(?:\w+ly\s+)?(?:ticked|ticks|clicked|clicks|clinked|clinks)\b/i.test(text.replace(/\btunnel\s+ovens?/gi, ''))) return true;
  if (rule.preset === 'pro-dough-divider' && /\bdividers?\b/i.test(text) && !/\bdough\s+dividers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-dough-sheeter' && /\bsheeters?\b/i.test(text) && !/\bdough\s+sheeters?\b/i.test(text)) return true;
  if (rule.preset === 'pro-bowl-cutter' && /\bcutters?\b/i.test(text) && !/\bbowl\s+cutters?\b/i.test(text)) return true;
  if (rule.preset === 'pro-sausage-stuffer' && /\bstuffers?\b/i.test(text) && !/\bsausage\s+stuffers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-blast-chiller' && /\bchillers?\b/i.test(text) && !/\bblast\s+chillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spiral-mixer' && /\bmixers?\b/i.test(text) && !/\bspiral\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-stand-mixer' && /\bspiral\s+mixers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-proofer' && /\bcabinets?\b/i.test(text) && !/\bproofing\s+cabinets?\b/i.test(text)) return true;
  if (rule.preset === 'pro-stand-mixer' && /\bby\s+hand\b/i.test(text)) return true;
  if (rule.preset === 'pro-deck-oven' && /\bovens?\b/i.test(text) && !/\bdeck\s+ovens?\b/i.test(text)) return true;
  if (rule.preset === 'pro-rack-oven' && /\bovens?\b/i.test(text) && !/\brack\s+ovens?\b/i.test(text)) return true;
  if (rule.preset === 'pro-rotary-oven' && /\bovens?\b/i.test(text) && !/\brotary\s+ovens?\b/i.test(text)) return true;
  if (rule.preset === 'pro-combi-oven' && /\bovens?\b/i.test(text) && !/\bcombi(?:nation)?\s+ovens?\b/i.test(text)) return true;
  if (rule.preset === 'pro-oven-tick' && /\b(?:deck|rack|rotary|combi(?:nation)?)\s+ovens?\b/i.test(text) && !/\b(?:kitchen\s+)?ovens?\s+(?:\w+ly\s+)?(?:ticked|ticks|clicked|clicks|clinked|clinks)\b/i.test(text.replace(/\b(?:deck|rack|rotary|combi(?:nation)?)\s+ovens?/gi, ''))) return true;
  if (rule.preset === 'pro-spiral-freezer' && /\bfreezers?\b/i.test(text) && !/\bspiral\s+freezers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum-packer' && /\bpackers?\b/i.test(text) && !/\bvacuum\s+packers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum' && /\bvacuum\s+packers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-belt-dryer' && /\bdryers?\b/i.test(text) && !/\bbelt\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-tempering-machine' && /\bmachines?\b/i.test(text) && !/\btempering\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-ice-cream-machine' && /\bmachines?\b/i.test(text) && !/\bice[\s-]cream\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-soft-serve-machine' && /\bmachines?\b/i.test(text) && !/\bsoft[\s-]serve\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-slush-machine' && /\bmachines?\b/i.test(text) && !/\bslush\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-conveyor' && /\b(?:tempering|ice[\s-]cream|soft[\s-]serve|slush)\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-blast-freezer' && /\bfreezers?\b/i.test(text) && !/\bblast\s+freezers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-butter-churn' && /\bchurns?\b/i.test(text) && !/\bbutter\s+churns?\b/i.test(text) && !/\bchurn(?:ed|s|ing)?\b[^.]*\b(?:butter|cream)\b/i.test(text)) return true;
  if (rule.preset === 'pro-cream-separator' && /\bseparators?\b/i.test(text) && !/\bcream\s+separators?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spray-chiller' && /\bchillers?\b/i.test(text) && !/\bspray\s+chillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fluid-bed-cooler' && /\bcoolers?\b/i.test(text) && !/\bfluid[\s-]bed\s+coolers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum-cooler' && /\bcoolers?\b/i.test(text) && !/\bvacuum\s+coolers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum' && /\bvacuum\s+coolers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spiral-freezer' && /\bblast\s+freezers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-blast-chiller' && /\bspray\s+chillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-hair-dryer' && /\b(?:freeze[\s-]|spray\s+|fluid[\s-]bed\s+|drum\s+|rotary\s+|belt\s+)dryers?\b/i.test(text) && !/\bhair\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-conveyor' && /\broller\s+conveyors?\b/i.test(text)) return true;
  if (rule.preset === 'pro-screen-printer' && /\bprinters?\b/i.test(text) && !/\bscreen\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-pad-printer' && /\bprinters?\b/i.test(text) && !/\bpad\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-3d-printer' && /\bprinters?\b/i.test(text) && !/\b3d\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-printer' && /\b(?:screen|pad|3d)\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-offset-press' && /\bpress(?:es)?\b/i.test(text) && !/\boffset\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fax-machine' && /\bmachines?\b/i.test(text) && !/\bfax\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-flexo-press' && /\bpress(?:es)?\b/i.test(text) && !/\bflexo(?:graphic)?\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-gravure-press' && /\bpress(?:es)?\b/i.test(text) && !/\bgravure\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-document-scanner' && /\bscanners?\b/i.test(text) && !/\b(?:document|flatbed)\s+scanners?\b/i.test(text)) return true;
  if (rule.preset === 'pro-embroidery-machine' && /\bmachines?\b/i.test(text) && !/\bembroidery\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-knitting-machine' && /\bmachines?\b/i.test(text) && !/\bknitting\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-overlock-machine' && /\bmachines?\b/i.test(text) && !/\b(?:overlock|serger)\s+machines?\b/i.test(text)) return true;
  // A jet ski is a watercraft, not an aircraft: the jet modifier
  // belongs to the ski, and a plain ski (snow) earns no engine.
  if (rule.preset === 'pro-aircraft-pass' && /\bjet\s+skis?\b/i.test(text) && !/\b(?:plane|aircraft)s?\b/i.test(text)) return true;
  if (rule.preset === 'pro-jet-ski' && /\bskis?\b/i.test(text) && !/\bjet\s+skis?\b/i.test(text)) return true;
  if (rule.preset === 'pro-exercise-bike' && /\bbikes?\b/i.test(text) && !/\b(?:exercise|stationary|spin)\s+bikes?\b/i.test(text)) return true;
  // A plain climber is a person on a mountain or a plant on a
  // wall; only a stair climber thumps pedals in a gym.
  if (rule.preset === 'pro-stair-climber' && /\bclimbers?\b/i.test(text) && !/\bstair\s+climbers?\b/i.test(text)) return true;
  // A plain/stand mixer is kitchen work; only a cement or
  // concrete mixer churns a drum on a building site.
  if (rule.preset === 'pro-cement-mixer' && /\bmixers?\b/i.test(text) && !/\b(?:cement|concrete)\s+mixers?\b/i.test(text)) return true;
  // Cement/concrete alone is material, not the machine: a
  // cement truck or a concrete wall earns no drum churn.
  if (rule.preset === 'pro-cement-mixer' && /\b(?:cement|concrete)\b/i.test(text) && !/\b(?:cement|concrete)\s+mixers?\b/i.test(text)) return true;
  // Road-building modifiers own their machines exactly as the
  // cement modifier does: a plain roller may be painting, a
  // plain driver is a person, a plain paver/grader names no
  // plant — none of them earns the diesel.
  if (rule.preset === 'pro-road-roller' && /\brollers?\b/i.test(text) && !/\b(?:road|steam)\s+rollers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-pile-driver' && /\bdrivers?\b/i.test(text) && !/\bpile\s+drivers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-asphalt-paver' && /\bpavers?\b/i.test(text) && !/\b(?:asphalt|road)\s+pavers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-motor-grader' && /\bgraders?\b/i.test(text) && !/\b(?:motor|road)\s+graders?\b/i.test(text)) return true;
  // The same modifier ownership for the last heavy plant: a
  // plain plant may be growing, boring may be a lecture, a
  // plain/trash compactor is not ground plant — none earns it.
  if (rule.preset === 'pro-asphalt-plant' && /\bplants?\b/i.test(text) && !/\basphalt\s+plants?\b/i.test(text)) return true;
  if (rule.preset === 'pro-tunnel-boring' && /\bboring\b/i.test(text) && !/\btunnel\s+boring\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-plate-compactor' && /\bcompactors?\b/i.test(text) && !/\bplate\s+compactors?\b/i.test(text)) return true;
  // The same modifier ownership for site/access plant: a
  // plain loader may be loading a truck by hand, a plain
  // lift may be an elevator or a ride, a plain picker may
  // be a person picking fruit — none earns the hydraulics.
  if (rule.preset === 'pro-wheel-loader' && /\bloaders?\b/i.test(text) && !/\bwheel\s+loaders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-scissor-lift' && /\blifts?\b/i.test(text) && !/\bscissor\s+lifts?\b/i.test(text)) return true;
  if (rule.preset === 'pro-cherry-picker' && /\bpickers?\b/i.test(text) && !/\bcherry\s+pickers?\b/i.test(text)) return true;
  // The same modifier ownership for the last plant: a plain
  // steer is an animal, a plain boom/lift names no access
  // machine, a plain sweeper may be a person with a broom.
  if (rule.preset === 'pro-skid-steer' && /\bsteers?\b/i.test(text) && !/\bskid\s+steers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-boom-lift' && /\blifts?\b/i.test(text) && !/\bboom\s+lifts?\b/i.test(text)) return true;
  if (rule.preset === 'pro-street-sweeper' && /\bsweepers?\b/i.test(text) && !/\b(?:street|road)\s+sweepers?\b/i.test(text)) return true;
  // The same modifier ownership for farm/winter machines: a
  // plain combine/harvester, a plain plow/plough naming no
  // snow blade — none earns the diesel. (Tractor, gritter
  // and baler name their machines outright.)
  if (rule.preset === 'pro-combine-harvester' && /\b(?:combines?|harvesters?)\b/i.test(text) && !/\bcombine\s+harvesters?\b/i.test(text)) return true;
  if (rule.preset === 'pro-snowplow' && /\b(?:plows?|ploughs?)\b/i.test(text) && !/\bsnow\s?(?:plows?|ploughs?)\b/i.test(text)) return true;
  // The same modifier ownership for the farm machines: a
  // plain sprayer/spreader/harvester/machine/dryer names
  // no farm machine, and the borrowed sounds are returned —
  // a milking machine is not a conveyor, a grain dryer is
  // not a hair dryer.
  if (rule.preset === 'pro-crop-sprayer' && /\bsprayers?\b/i.test(text) && !/\bcrop\s+sprayers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-manure-spreader' && /\bspreaders?\b/i.test(text) && !/\b(?:manure|fertilizer|fertiliser)\s+spreaders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-forage-harvester' && /\bharvesters?\b/i.test(text) && !/\bforage\s+harvesters?\b/i.test(text)) return true;
  if (rule.preset === 'pro-milking-machine' && /\bmachines?\b/i.test(text) && !/\bmilking\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-grain-dryer' && /\bdryers?\b/i.test(text) && !/\bgrain\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-hair-dryer' && /\bgrain\s+dryers?\b/i.test(text) && !/\bhair\s+dryers?\b/i.test(text)) return true;
  // The same modifier ownership for the last candidates: a
  // plain drill is a workshop tool (and a seed drill returns
  // its whine), a plain tanker may be a ship at sea, a plain
  // machine names no threshing drum — and the borrowed
  // conveyor sound is returned by threshing/winnowing.
  if (rule.preset === 'pro-seed-drill' && /\bdrills?\b/i.test(text) && !/\bseed\s+drills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-drill' && /\bseed\s+drills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-water-tanker' && /\btankers?\b/i.test(text) && !/\b(?:water|slurry)\s+tankers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-threshing-machine' && /\bmachines?\b/i.test(text) && !/\b(?:threshing|winnowing)\s+machines?\b/i.test(text)) return true;
  // A fire truck/engine is a vehicle, not a fire: its roar
  // is an engine passing, never flames crackling. A real
  // fire named beside it still crackles.
  // A plain wheel/mill names no water work and a plain
  // rig/pivot names no irrigation: the modifier owns these
  // sounds in the line and in pronoun context alike.
  if (rule.preset === 'pro-waterwheel' && /\b(?:wheels?|mills?)\b/i.test(text) && !/\b(?:waterwheels?|watermills?|water\s+(?:mills?|wheels?)|mill\s+wheels?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-irrigation-rig' && /\b(?:rigs?|pivots?)\b/i.test(text) && !/\b(?:irrigation\s+rigs?|(?:centre|center)[\s-]pivots?)\b/i.test(text)) return true;
  // A plain mill names no flour/tide/steel work and a plain
  // rig names no drilling: the modifier owns these sounds
  // in the line and in pronoun context alike, and each mill
  // returns the others' sound.
  if (rule.preset === 'pro-flour-mill' && /\bmills?\b/i.test(text) && !/\bflour\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-tide-mill' && /\bmills?\b/i.test(text) && !/\btide\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-steel-mill' && /\bmills?\b/i.test(text) && !/\bsteel\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-drilling-rig' && /\brigs?\b/i.test(text) && !/\b(?:oil|drilling)\s+rigs?\b/i.test(text)) return true;
  if (rule.preset === 'pro-paper-mill' && /\bmills?\b/i.test(text) && !/\bpaper\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-textile-mill' && /\bmills?\b/i.test(text) && !/\b(?:textile|cotton)\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fulling-mill' && /\bmills?\b/i.test(text) && !/\bfulling\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-cotton-gin' && /\bgins?\b/i.test(text) && !/\bcotton\s+gins?\b/i.test(text)) return true;
  if (rule.preset === 'pro-rock-crusher' && /\bcrushers?\b/i.test(text) && !/\b(?:rock|stone|jaw)\s+crushers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-stamp-mill' && /\bmills?\b/i.test(text) && !/\bstamp\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-ball-mill' && /\bmills?\b/i.test(text) && !/\bball\s+mills?\b/i.test(text)) return true;
  if (rule.preset === 'pro-oil-derrick' && /\bderricks?\b/i.test(text) && !/\boil\s+derricks?\b/i.test(text)) return true;
  if (rule.preset === 'pro-pumpjack' && /\bdonkeys?\b/i.test(text) && !/\bnodding\s+donkeys?\b/i.test(text)) return true;
  // The modifier owns these too: a plain press/engine/horn/
  // organ/wheel names none of them, and the generic motor,
  // ship horn and car horn return a steam engine and a
  // foghorn to their own sounds.
  if (rule.preset === 'pro-printing-press' && /\bpress(?:es)?\b/i.test(text) && !/\bprinting\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-steam-engine' && /\bengines?\b/i.test(text) && !/\bsteam\s+engines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-motor-start' && /\bsteam\s+(?:engines?|locomotives?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-foghorn' && /\bhorns?\b/i.test(text) && !/\bfog\s+horns?\b/i.test(text)) return true;
  if ((rule.preset === 'pro-ship-horn' || rule.preset === 'pro-car-horn') && /\b(?:foghorns?|fog\s+horns?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-pipe-organ' && /\borgans?\b/i.test(text) && !/\b(?:pipe|church)\s+organs?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spinning-wheel' && /\bwheels?\b/i.test(text) && !/\bspinning\s+wheels?\b/i.test(text)) return true;
  if (rule.preset === 'pro-grain-auger' && /\baugers?\b/i.test(text) && !/\b(?:grain|feed)\s+augers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-arc-welder' && /\bwelders?\b/i.test(text) && !/\b(?:arc|mig|tig)\s+welders?\b/i.test(text)) return true;
  if (rule.preset === 'pro-milling-machine' && /\bmachines?\b/i.test(text) && !/\bmilling\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fire-crackle' && /\bfire\s+(?:trucks?|engines?|fighters?|stations?|escapes?)\b/i.test(text) && !/\b(?:flames?|bonfire)\b/i.test(text)) return true;
  if (rule.preset === 'pro-grooming-trimmer' && /\bhedge\s+trimmers?\b/i.test(text)) return true;
  // A nose/beard trimmer is a grooming motor, not the hedge
  // trimmer's reciprocating blade: it borrows no garden sound.
  if (rule.preset === 'pro-hedge-trimmer' && /\b(?:nose|beard|hair)\s+trimmers?\b/i.test(text) && !/\bhedge\s+trimmers?\b/i.test(text)) return true;
  // A compound appliance machine is not factory machinery:
  // "she turned it on" after an espresso/washing/sewing/bread
  // machine was named is that appliance starting, not a
  // conveyor — the modifier owns the machine, as with makers.
  if (rule.preset === 'pro-conveyor' && /\b(?:espresso|washing|sewing|bread|rowing|tunnel boring|milking|threshing|winnowing|milling|slitting|laminating|folding|binding|perforating|collating|creasing|scoring|numbering|strapping|jogging|envelope|labell?ing|banding|tape|filling|fax|capping|embroidery|knitting|overlock|serger|blister|sorting|sachet|counting)\s+machines?\b/i.test(text)) return true;
  const subj = rule.subjects.join('|');
  // subject of <abstract>: train of thought, wave of relief…
  if (new RegExp(`\\b(?:${subj})\\s+of\\s+(?:the\\s+)?(?:${ABSTRACT_OF})\\b`, 'i').test(text)) return true;
  const scoped: [string, RegExp][] = [
    ['glass', /\bglass ceiling\b/i],
    ['bell', /\bbell curve\b/i],
    ['rain', /\brain checks?\b/i],
    ['heart', /\bheart of (?:the )?(?:city|town|village|forest|jungle|desert|mountain|matter|darkness|gold|stone)\b/i],
    ['wave', /\bwaves? of (?:protests?|people|panic|relief|emotion|anger|fear|joy|nostalgia|applause)\b/i],
    ['rain', /\brain of (?:bullets|arrows|fire|debris|shrapnel|blows)\b/i],
    ['thunder', /\bthunder of (?:applause|hooves|guns|war)\b/i],
    ['fire', /\bfire in (?:her|his|their|the) (?:voice|eyes|belly|heart)\b/i],
    ['spark', /\bsparks? of (?:hope|life|genius|inspiration)\b/i],
    ['bell', /\bbell (?:rang|rings) (?:true|false|hollow)\b/i],
    ['coin', /\bcoins?\b[^.]*\b(?:fell|falls) out of (?:use|favour|favor|fashion)\b/i],
    ['clock', /\bclock (?:ticked|ticks|ticking) (?:toward|towards|down)\b/i],
    ['water', /\bwater under the bridge\b/i],
    ['machine', /\bmachine of (?:war|state|government|politics)\b/i],
    ['plane', /\b(?:plane|aircraft|jet) landed (?:a|the) (?:\w+ )?(?:contract|deal|job|role|part)\b/i],
    ['ship', /\b(?:ship|ferry|boat) sailed through (?:the |her |his |their )?(?:exam|test|interview|life|school|college)\b/i],
    ...(['train', 'truck', 'car'] as const).flatMap(v => [
      [v, new RegExp(`\\b${v} left (?:her|him|them|me|us) (?:speechless|breathless|stunned|amazed|shaken)\\b`, 'i')] as [string, RegExp],
      [v, new RegExp(`\\b${v} left (?:a|an|its|his|her|their) (?:mark|impression|legacy)\\b`, 'i')] as [string, RegExp],
    ]),
    ['landslide', /\b(?:landslide|mudslide) (?:buried|swept) (?:the )?(?:opposition|competition|rivals?)\b/i],
    // Social ice is not frozen water: "the ice broke between
    // them" must not crack; "the ice broke under her boots" must.
    ['ice', /\bice (?:broke|breaks|cracked) between\b/i],
    // Barking up the wrong tree is an accusation, not a dog.
    ['dog', /\bdogs?\s+(?:\w+ly\s+)?bark(?:ed|s|ing)? up the wrong tree\b/i],
    // A phone that "rang true" is an argument landing, not a call;
    // a "night owl" who hooted is a person joking, not a bird.
    ['phone', /\b(?:phones?|telephone) (?:rang|rings) (?:true|false|hollow)\b/i],
    ['owl', /\bnight owls?\b/i],
    // A cash cow is a business, a frog in the throat is a voice,
    // a bee in the bonnet is an obsession — none of them calls.
    ['cow', /\bcash cows?\b/i],
    ['frog', /\bfrog in (?:her|his|their|the) throat\b/i],
    ['bee', /\bbee in (?:her|his|their) bonnet\b/i],
    // The black sheep of a family and a sitting duck are people
    // in trouble, not animals calling; a black sheep in a pen is.
    ['sheep', /\bblack sheep of (?:the|her|his|their) family\b/i],
    ['duck', /\bsitting ducks?\b/i],
    ['mop', /\bmop(?:ped|s|ping)? (?:her|his|their|the) (?:brow|forehead|face)\b/i],
    // A drone of voices/traffic is a murmur, not rotors overhead.
    ['drone', /\bdrones? of (?:voices|sound|traffic|bees|conversation)\b/i],
    // An elliptical orbit/galaxy is geometry, not a gym machine
    // gliding; a plain elliptical in the gym still hums.
    ['elliptical', /\bellipticals?\s+(?:orbits?|galax(?:y|ies)|paths?|curves?|shapes?)\b/i],
    // A steamroller flattening dough/opposition and a motor
    // grader grading exams are figures of speech, not plant
    // at work; flattening asphalt and grading a road still are.
    ['roller', /\b(?:steam\s*rollers?|road rollers?)\s+(?:\w+ly\s+)?(?:flattened|flattens)\s+(?:the\s+)?(?:dough|pastry|opposition|competition)\b/i],
    ['grader', /\b(?:motor|road) graders?\s+(?:\w+ly\s+)?(?:graded|grades)\s+(?:the\s+)?(?:exams?|papers?|essays?)\b/i],
    // A crane lifting its wings/head is the bird, not steel
    // under load; a crane lifting a beam still groans.
    ['crane', /\bcranes?\s+(?:\w+ly\s+)?lift(?:ed|s|ing)?\s+(?:its|her|his|their)\s+(?:wings?|head|neck)\b/i],
    // A wolf in sheep's clothing, a snake in the grass and a
    // lone wolf howling with laughter are people, not animals;
    // a real wolf on the ridge still howls.
    ['wolf', /\bwol(?:f|ves) in (?:sheep'?s|a sheep'?s) clothing\b/i],
    ['wolf', /\bwol(?:f|ves)\s+(?:\w+ly\s+)?howl(?:ed|s|ing)? with laughter\b/i],
    ['snake', /\bsnakes? in the grass\b/i],
    // A siren song/call is a temptation, beating the drum for a
    // cause is advocacy — neither is a physical sound.
    ['siren', /\bsirens? (?:song|call)\b/i],
    ['drum', /\bbeat(?:ing|s)? the drum for (?:reform|change|support|action|the cause|her cause|his cause|their cause)\b/i],
    // A housing/market bubble bursting is a crash, not a pop;
    // tooting your own horn is boasting, not traffic. A soap
    // bubble and a horn behind her still sound.
    ['bubble', /\b(?:housing|property|market|stock|credit|tech|dotcom) bubbles?\s+(?:\w+ly\s+)?(?:burst|bursts|popped|pops)\b/i],
    ['car', /\b(?:tooted|tooting|honked|honking|blew|blowing) (?:his|her|their|my|your|our) own horn\b/i],
    // Alarm bells ringing in someone's head and a false alarm are
    // warnings felt, not devices sounding; a soup simmering with
    // tension and water boiling with anger are moods, not pots.
    // A real alarm on the wall and a real pot still sound.
    ['alarm', /\balarm bells?\b/i],
    ['alarm', /\bfalse alarm\b/i],
    ['soup', /\b(?:soup|stew|water|pot) (?:simmered|simmers|boiled|boils) with (?:tension|anger|rage|resentment)\b/i],
    ['water', /\b(?:soup|stew|water|pot) (?:simmered|simmers|boiled|boils) with (?:tension|anger|rage|resentment)\b/i],
    // The baby of the family is an adult, a keyboard warrior is
    // a person arguing online, and a match flaring into violence
    // is a game turning ugly — none of them makes its sound. A
    // real baby in a cot and a real match in a hand still do.
    ['baby', /\bbab(?:y|ies) of the family\b/i],
    ['keyboard', /\bkeyboard warriors?\b/i],
    ['match', /\bmatch(?:es)? (?:flared|flares|erupted|erupts) into (?:violence|trouble|chaos|a fight|a brawl)\b/i],
    ['match', /\b(?:tennis|football|cricket|boxing|chess|title|final) match\b/i],
    // Coughing up money is paying reluctantly, not a chest
    // clearing; children of the revolution are a generation,
    // not children laughing in a yard.
    ['cough', /\bcough(?:ed|s|ing)? up\b/i],
    ['children', /\bchildren of (?:the )?(?:revolution|war|darkness|night)\s+(?:\w+ly\s+)?(?:laughed|giggled)\b/i],
    // Scissors cutting a budget is policy, humming and hawing
    // is hesitating — neither makes its sound. Scissors through
    // cloth and a woman humming a tune still do.
    ['scissors', /\b(?:scissors|shears)\s+(?:\w+ly\s+)?(?:snipped|cut|clipped)\s+(?:the\s+)?(?:budget|funding|spending|costs?|prices?|wages?)\b/i],
    ['hum', /\bhum(?:med|s|ming)? and haw(?:ed|s|ing)?\b/i],
    // Laughing something off or laughing to the bank is coping
    // or profiting, a vacuum of space/power is an absence, and
    // sweeping someone off their feet is romance — none sounds.
    // A woman laughing at a joke and a vacuum on a carpet do.
    ['laugh', /\blaugh(?:ed|s|ing)? (?:it off|all the way to the bank)\b/i],
    ['vacuum', /\bvacuum of (?:space|power)\b|\bpower vacuum\b/i],
    ['broom', /\bswept (?:her|him|them) off (?:her|his|their) feet\b/i],
    // A baby shower is a party and a shower running late is a
    // schedule; a shower of sparks is not plumbing either. A
    // shower spraying the tiles still sounds.
    ['shower', /\bbaby showers?\b/i],
    ['shower', /\bshowers? (?:ran|runs|running) (?:late|long|over)\b/i],
    ['shower', /\bshowers? of (?:sparks|arrows|bullets|debris|shrapnel|blows|petals|confetti)\b/i],
    // A fan club and a biggest fan are people, not blades; a fan
    // overhead still whirs. (A fridge magnet never reaches a hum
    // verb, and blending into a crowd names no food or blender,
    // so those need no guard here.)
    ['fan', /\bfan (?:club|mail|letter|base)\b|\bbiggest fan\b/i],
    // The toast of the town is a celebrated person, not bread
    // springing up; toast on a plate popping still sounds.
    ['toast', /\btoast of the (?:town|city|village|party)\b/i],
    // A gate buzzing with excitement is a crowd's mood, and a
    // bun in the oven is not an appliance heating — neither
    // sounds. A gate buzzer at the wall and an oven ticking as
    // it heats still do.
    ['gate', /\bgates? (?:buzzed|buzzes|buzzing) with (?:excitement|energy|activity|anticipation)\b/i],
    ['oven', /\bbun in the oven\b/i],
    // A different kettle of fish is a situation, a fire/military
    // drill is an exercise — neither clicks or whines. A kettle
    // on the counter and a drill in a hand still do.
    ['kettle', /\bkettles? of fish\b/i],
    ['drill', /\b(?:fire|military|army|evacuation) drills?\b/i],
    // An iron fist/will/curtain is resolve or politics, hair
    // conditioner is a bottle — neither hisses or hums. A steam
    // iron on a shirt and an air conditioner on a wall still do.
    ['iron', /\biron (?:fist|will|curtain|age|ore|grip|discipline)\b/i],
    ['conditioner', /\bhair conditioner\b/i],
    // An audio/sound mixer is a mixing desk and a concrete
    // mixer is building work — neither whirs through batter.
    // A stand mixer on a counter still does.
    ['mixer', /\b(?:audio|sound|concrete|cement) mixers?\b/i],
    // Pumping iron is exercise and pumping up a crowd/volume is
    // raising it — neither is a pump working. A sump pump in a
    // basement still thumps.
    ['pump', /\bpump(?:ed|s|ing)? (?:iron|up)\b/i],
    // Rice spread on the ground to dry is not rice being ground,
    // and scales tipping in someone's favour is a verdict, not
    // a balance pan swinging. Ground spices and a grocer's
    // scales tipping under grain still sound.
    ['scales', /\b(?:scales?|balance)\s+(?:tipped|tips|tilted|tilts|swung|swings)\s+(?:in|against|towards?)\b/i],
  ];
  return scoped.some(([subject, pattern]) => rule.subjects.includes(subject) && pattern.test(text));
}

const BLOCKED = /\b(?:no|not|never|without|might|could|perhaps|imagine|imagined|hypothetical|if)\b/i;
// Idioms whose "no/not" does not negate the event: "not long before
// the bell rang", "no sooner had the rain started…".
const IDIOM = /\b(?:not long before|no sooner|not only)\b/gi;
const blockedIn = (clause: string) => BLOCKED.test(clause.replace(IDIOM, ' '));

/** Crude verb stem so rolling/rolls/rolled and ringing/rings meet. */
function stem(w: string): string {
  let s = w.toLowerCase().replace(/[^a-z']/g, '');
  if (s.endsWith('ing') && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith('ed') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('es') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('s') && s.length > 3) s = s.slice(0, -1);
  if (/(.)\1$/.test(s) && !/[aeiou]/.test(s[s.length - 1])) s = s.slice(0, -1);
  return s.replace(/e$/, '');
}

/** Verb phrases a rule listens for, read from its own pattern. */
function ruleVerbs(rule: EventRule): string[][] {
  const groups = [...rule.pattern.source.matchAll(/\((?!\?:)([^()]*)\)/g)];
  return groups.flatMap(g => g[1].split('|').map(v => v.trim().split(/\s+/).map(stem)));
}

const MODAL = new Set(['will', 'would', 'could', 'might', 'may', 'shall', 'should', 'never', 'not', 'no']);
const CLAUSE_STOP = new Set(['but', 'or', 'when', 'while', 'than', 'then', 'before', 'after', 'because', 'if']);
const CESSATION = new Set(['stopped', 'ceased', 'quit']);
const TURN_FORMS = new Set(['turn', 'turned', 'turns', 'turning']);
const SWITCH_FORMS = new Set(['switch', 'switched', 'switches', 'switching']);

/**
 * Natural narration rarely puts subject and verb side by side: "the
 * bell in the old tower rang", "the train was rolling", "rain began
 * to fall", "the train, packed with workers, rolled in". The regex
 * above only hears adjacency, so scan a bounded window after the
 * subject for one of the rule's verbs (any tense form). The scan
 * stops at a clause turn, a modal/future ("the bell will ring" has
 * not rung), or another subject's verb ("rain stopped and snow
 * fell" — the falling is the snow's, not the rain's).
 */
function scanFrom(rule: EventRule, tokens: string[], i: number): number {
  const verbs = ruleVerbs(rule);
  {
    // Negation/hypothetical hugging the subject silences it.
    const before = tokens.slice(Math.max(0, i - 3), i).join(' ');
    if (blockedIn(before)) return -1;
    for (let j = i + 1; j < Math.min(tokens.length, i + 8); j++) {
      const tok = tokens[j];
      if (MODAL.has(tok) || CLAUSE_STOP.has(tok)) break;
      if (tok === 'and') {
        // "the glass fell and shattered": verb right after "and" is
        // still this subject's; anything further is a new subject.
        if (j + 1 < tokens.length && verbs.some(v => v.length === 1 && v[0] === stem(tokens[j + 1]))) return j + 1;
        break;
      }
      // "rain to fall tomorrow" is a forecast, not an event;
      // "rain began to fall" already started.
      if (tok === 'to' && !['began', 'started', 'continued'].includes(tokens[j - 1])) break;
      if (verbs.some(v => v.every((part, k) => stem(tokens[j + k] ?? '') === part))) {
        // "the cup almost clinked": the event nearly happened,
        // which is to say it did not happen.
        if (['almost', 'nearly'].includes(tokens[j - 1] ?? '')) break;
        // "the motor turned off" is a stop, not a gear turning:
        // only the motor-stop rule may claim a turn/switch-off.
        if (rule.preset !== 'pro-motor-stop' && rule.preset !== 'pro-kettle-click' && rule.preset !== 'pro-rice-cooker' && (TURN_FORMS.has(tok) || SWITCH_FORMS.has(tok)) && tokens[j + 1] === 'off') continue;
        return j;
      }
      // Cessation: "the bell stopped ringing", "water stopped
      // flowing" — the gerund event is ending, not happening, so
      // its sound must not fire. Skip the gerund and keep scanning
      // ("stopped ringing and chimed" still hears the chime). The
      // motor-stop rule claims "stopped" itself above, before here.
      if (CESSATION.has(tok) && (tokens[j + 1] ?? '').endsWith('ing')) j++;
    }
  }
  return -1;
}

function scanEvent(rule: EventRule, tokens: string[]): number {
  for (let i = 0; i < tokens.length; i++) {
    if (!rule.subjects.includes(tokens[i])) continue;
    const at = scanFrom(rule, tokens, i);
    if (at >= 0) return at;
  }
  return -1;
}

/**
 * Transitive narration: the event's subject is the verb's object,
 * not its subject — "she rang the harbour bell", "he slammed the
 * iron door", "they dropped the coins", "the wind slammed the
 * gate". Subject-first patterns hear none of these, so a whole
 * natural way of telling the story stayed silent. Verbs are
 * curated per preset (only pairings whose sound is the preset's:
 * no "struck the clock", no "turned the page" idiom), and the
 * object must follow within three intervening words with no
 * preposition in between ("dropped her bag near the coins" is
 * not a coin drop). Negated/modal/unreal/infinitive uses stay
 * silent ("did not ring", "will ring", "almost rang", "to ring
 * tomorrow"), as does the participle adjective ("the shattered
 * glass covered the floor" describes a state, not an event).
 */
const TRANSITIVE: Record<string, { verbs: string[]; objects?: string[] }> = {
  'pro-train-roll': { verbs: ['drive', 'drove', 'drives', 'driving'] },
  'pro-truck-pass': { verbs: ['drive', 'drove', 'drives', 'driving'] },
  'pro-car-pass': { verbs: ['drive', 'drove', 'drives', 'driving', 'race', 'raced', 'races', 'racing'] },
  'pro-aircraft-pass': { verbs: ['fly', 'flew', 'flies', 'flying', 'land', 'landed', 'lands', 'landing'] },
  'pro-ship-horn': { verbs: ['blow', 'blew', 'blows', 'blowing', 'sound', 'sounded', 'sounds', 'sounding'], objects: ['horn', 'horns'] },
  'pro-bike-bell': { verbs: ['strike', 'struck', 'strikes', 'striking', 'hit', 'hits', 'hitting', 'ring', 'rang', 'rung', 'rings', 'ringing', 'toll', 'tolled', 'tolls', 'tolling', 'chime', 'chimed', 'chimes', 'chiming', 'clang', 'clanged', 'clangs', 'clanging'] },
  'pro-water-flow': { verbs: ['pour', 'poured', 'pours', 'pouring', 'sail', 'sailed', 'sails', 'sailing'], objects: ['water', 'ship', 'ferry', 'boat'] },
  'pro-water-splash': { verbs: ['splash', 'splashed', 'splashes', 'splashing'], objects: ['water'] },
  'pro-leaf-rustle': { verbs: ['rustle', 'rustled', 'rustles', 'rustling'] },
  'pro-fire-crackle': { verbs: ['stoke', 'stoked', 'stokes', 'stoking'] },
  'pro-glass-shards': { verbs: ['shatter', 'shattered', 'shatters', 'shattering', 'break', 'broke', 'breaks', 'breaking', 'smash', 'smashed', 'smashes', 'smashing', 'crack', 'cracked', 'cracks', 'cracking'] },
  'pro-wood-knock': { verbs: ['hit', 'hits', 'hitting', 'strike', 'struck', 'strikes', 'striking', 'slam', 'slammed', 'slams', 'slamming', 'bang', 'banged', 'bangs', 'banging', 'knock', 'knocked', 'knocks', 'knocking'] },
  'pro-rocket-ignition': { verbs: ['launch', 'launched', 'launches', 'launching', 'ignite', 'ignited', 'ignites', 'igniting'] },
  'pro-gear-turn': { verbs: ['turn', 'turned', 'turns', 'turning', 'start', 'started', 'starts', 'starting', 'switch', 'switched', 'switches', 'switching'] },
  'pro-turbine-spin': { verbs: ['spin', 'spun', 'spins', 'spinning', 'start', 'started', 'starts', 'starting', 'switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'] },
  'pro-motor-start': { verbs: ['start', 'started', 'starts', 'starting', 'rev', 'revved', 'revs', 'revving', 'switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'] },
  // Stopping is an event too, with its own coast-down preset:
  // "she stopped the machine", "he switched off the engine",
  // "they shut down the conveyor". Switch/turn only count with
  // the particle "off" (see particleOk) — "turned the motor" is
  // a gear turning, "turned it on" is a start.
  'pro-motor-stop': { verbs: ['stop', 'stopped', 'stops', 'stopping', 'shut', 'shuts', 'shutting', 'switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'] },
  'pro-coin-drop': { verbs: ['drop', 'dropped', 'drops', 'dropping', 'jingle', 'jingled', 'jingles', 'jingling', 'clink', 'clinked', 'clinks', 'clinking', 'pour', 'poured', 'pours', 'pouring', 'toss', 'tossed', 'tosses', 'tossing', 'rattle', 'rattled', 'rattles', 'rattling'] },
  'pro-conveyor': { verbs: ['start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running', 'switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'] },
  'pro-robot-servo': { verbs: ['move', 'moved', 'moves', 'moving', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'] },
  'pro-camera-shutter': { verbs: ['click', 'clicked', 'clicks', 'clicking', 'snap', 'snapped', 'snaps', 'snapping'] },
  'pro-paper-shuffle': { verbs: ['shuffle', 'shuffled', 'shuffles', 'shuffling', 'rustle', 'rustled', 'rustles', 'rustling', 'flip', 'flipped', 'flips', 'flipping'] },
  // Human verb-object tellings of the unused-preset events:
  // "she turned the page", "he stamped the envelope", "she
  // signed the receipt", "he dropped the cardboard box", "she
  // cracked the whip", "he locked the vault", "she swiped the
  // marker". Object lists are the guards — a stamped foot is
  // footsteps, a swiped card is not a marker, drawn attention
  // is not a pen.
  'pro-paper-turn': { verbs: ['turn', 'turned', 'turns', 'turning', 'flip', 'flipped', 'flips', 'flipping'], objects: ['page', 'pages'] },
  'pro-stamp': { verbs: ['stamp', 'stamped', 'stamps', 'stamping'], objects: ['envelope', 'envelopes', 'paper', 'papers', 'document', 'documents', 'form', 'forms', 'letter', 'letters', 'passport', 'passports', 'parcel', 'parcels'] },
  'pro-pen-stroke': { verbs: ['write', 'wrote', 'writes', 'writing', 'draw', 'drew', 'draws', 'drawing', 'sign', 'signed', 'signs', 'signing', 'sketch', 'sketched', 'sketches', 'sketching', 'scribble', 'scribbled', 'scribbles', 'scribbling'], objects: ['notebook', 'notebooks', 'paper', 'papers', 'letter', 'letters', 'diary', 'diaries', 'register', 'registers', 'form', 'forms', 'receipt', 'receipts', 'line', 'lines', 'name', 'names', 'signature', 'signatures', 'page', 'pages'] },
  'pro-cardboard-hit': { verbs: ['drop', 'dropped', 'drops', 'dropping', 'thump', 'thumped', 'thumps', 'thumping', 'dump', 'dumped', 'dumps', 'dumping'], objects: ['box', 'boxes'] },
  'pro-sand-drop': { verbs: ['pour', 'poured', 'pours', 'pouring', 'dump', 'dumped', 'dumps', 'dumping'], objects: ['sand'] },
  'pro-whip-crack': { verbs: ['crack', 'cracked', 'cracks', 'cracking', 'snap', 'snapped', 'snaps', 'snapping'], objects: ['whip', 'whips'] },
  'pro-vault-lock': { verbs: ['lock', 'locked', 'locks', 'locking', 'unlock', 'unlocked', 'unlocks', 'unlocking', 'open', 'opened', 'opens', 'opening', 'close', 'closed', 'closes', 'closing', 'shut', 'shuts', 'shutting'], objects: ['vault', 'vaults'] },
  'pro-marker-swipe': { verbs: ['swipe', 'swiped', 'swipes', 'swiping', 'drag', 'dragged', 'drags', 'dragging'], objects: ['marker', 'markers'] },
  // Objects pinned to brakes: the train-screech rule shares this
  // preset, and without the pin "the news hit him like a train"
  // squealed (probe 2026-12-24). "Hit the brakes" still sounds.
  'pro-brake-squeal': { verbs: ['hit', 'hits', 'hitting', 'slam', 'slammed', 'slams', 'slamming'], objects: ['brake', 'brakes'] },
  'pro-steel-strike': { verbs: ['knock', 'knocked', 'knocks', 'knocking', 'bang', 'banged', 'bangs', 'banging', 'strike', 'struck', 'strikes', 'striking', 'hit', 'hits', 'hitting', 'pound', 'pounded', 'pounds', 'pounding'], objects: ['steel', 'iron', 'rail', 'anvil', 'metal'] },
  'pro-deep-impact': { verbs: ['detonate', 'detonated', 'detonates', 'detonating'], objects: ['bomb', 'bombs'] },
  'pro-siren-wail': { verbs: ['sound', 'sounded', 'sounds', 'sounding', 'trigger', 'triggered', 'triggers', 'triggering'], objects: ['siren', 'sirens'] },
  'pro-ceramic-clink': { verbs: ['clink', 'clinked', 'clinks', 'clinking', 'rattle', 'rattled', 'rattles', 'rattling', 'drop', 'dropped', 'drops', 'dropping'], objects: ['cup', 'cups', 'mug', 'mugs', 'plate', 'plates', 'saucer', 'saucers', 'bowl', 'bowls', 'spoon', 'spoons'] },
  'pro-glass-tap': { verbs: ['clink', 'clinked', 'clinks', 'clinking', 'tap', 'tapped', 'taps', 'tapping', 'rattle', 'rattled', 'rattles', 'rattling'] },
  'pro-metal-clatter': { verbs: ['rattle', 'rattled', 'rattles', 'rattling', 'clatter', 'clattered', 'clatters', 'clattering', 'clank', 'clanked', 'clanks', 'clanking'] },
  // "She cracked the ice" is physical; "he broke the ice" is a
  // social idiom far more often, so break is not a transitive
  // ice verb. A branch/twig has no such idiom.
  'pro-ice-crack': { verbs: ['crack', 'cracked', 'cracks', 'cracking', 'splinter', 'splintered', 'splinters', 'splintering'] },
  'pro-branch-snap': { verbs: ['snap', 'snapped', 'snaps', 'snapping', 'crack', 'cracked', 'cracks', 'cracking', 'break', 'broke', 'breaks', 'breaking', 'splinter', 'splintered', 'splinters', 'splintering'] },
  // "The driver blew the whistle": the whistle is the object.
  'pro-train-whistle': { verbs: ['blow', 'blew', 'blows', 'blowing', 'sound', 'sounded', 'sounds', 'sounding'], objects: ['whistle'] },
  // "He beat the drum", "she pounded the drums": the drum is the
  // object. "Drummed up support" is not a verb here, on purpose.
  'pro-drum-beat': { verbs: ['beat', 'beats', 'beating', 'pound', 'pounded', 'pounds', 'pounding', 'thump', 'thumped', 'thumps', 'thumping'] },
  // "She rang the doorbell", "he popped the balloon", "she
  // honked the horn": the sounding thing is the object.
  'pro-doorbell': { verbs: ['ring', 'rang', 'rung', 'rings', 'ringing'] },
  'pro-balloon-pop': { verbs: ['pop', 'popped', 'pops', 'popping', 'burst', 'bursts', 'bursting'], objects: ['balloon', 'balloons', 'bubble', 'bubbles', 'cork', 'corks'] },
  'pro-car-horn': { verbs: ['honk', 'honked', 'honks', 'honking', 'toot', 'tooted', 'toots', 'tooting', 'blare', 'blared', 'blares'], objects: ['horn', 'horns'] },
  // "She triggered the alarm", "she boiled the water", "he
  // jingled the keys": the sounding thing is the object.
  'pro-alarm-ring': { verbs: ['trigger', 'triggered', 'triggers', 'triggering', 'ring', 'rang', 'rings', 'ringing'] },
  'pro-water-boil': { verbs: ['boil', 'boiled', 'boils', 'boiling', 'simmer', 'simmered', 'simmers', 'simmering'], objects: ['water', 'soup', 'stew', 'kettle', 'rice', 'milk', 'tea', 'egg', 'eggs'] },
  'pro-keys-jingle': { verbs: ['jingle', 'jingled', 'jingles', 'jingling', 'jangle', 'jangled', 'jangles', 'rattle', 'rattled', 'rattles', 'rattling', 'turn', 'turned', 'turns', 'turning', 'lock', 'locked', 'locks', 'locking', 'unlock', 'unlocked', 'unlocks', 'unlocking'], objects: ['key', 'keys', 'lock', 'locks', 'padlock', 'padlocks'] },
  // "She turned the valve", "he opened the tap", "she rang up
  // the sale on the cash register": the sounding thing is the
  // object. A plain register (attendance) is pinned out: the
  // cash modifier must be spoken for a register to be a till.
  'pro-valve-turn': { verbs: ['turn', 'turned', 'turns', 'turning', 'open', 'opened', 'opens', 'opening', 'close', 'closed', 'closes', 'closing'], objects: ['valve', 'valves', 'tap', 'taps', 'faucet', 'faucets'] },
  'pro-cash-register': { verbs: ['open', 'opened', 'opens', 'opening', 'ring', 'rang', 'rings', 'ringing'], objects: ['register', 'registers', 'till', 'tills'] },
  // "She hammered the keys", "he struck the match": the sounding
  // thing is the object. "Struck a deal" and "lit the candle"
  // name no match, so they stay silent.
  'pro-typewriter-clack': { verbs: ['hammer', 'hammered', 'hammers', 'hammering', 'pound', 'pounded', 'pounds', 'pounding'], objects: ['keys', 'keyboard', 'keyboards', 'typewriter', 'typewriters'] },
  'pro-match-strike': { verbs: ['strike', 'struck', 'strikes', 'striking', 'scratch', 'scratched', 'scratches', 'scratching', 'light', 'lit', 'lights', 'lighting'], objects: ['match', 'matches'] },
  // "She zipped the bag", "he unzipped his jacket": the garment
  // is the object. "Zipped her lips" (kept quiet) and "zipped
  // through the exam" name no garment, so they stay silent.
  'pro-zipper': { verbs: ['zip', 'zipped', 'zips', 'zipping', 'unzip', 'unzipped', 'unzips', 'unzipping'], objects: ['zipper', 'zippers', 'bag', 'bags', 'jacket', 'jackets', 'coat', 'coats', 'dress', 'dresses', 'suitcase', 'suitcases', 'backpack', 'backpacks', 'tent', 'tents'] },
  // "She snipped the thread", "he clipped the ribbon": the
  // material is the object. Bare "cut" is not a transitive verb
  // here — cutting paper or bread may be a knife, so only
  // snip/clip (and scissors named as subject) earn the shear.
  'pro-scissors-snip': { verbs: ['snip', 'snipped', 'snips', 'snipping', 'clip', 'clipped', 'clips', 'clipping'], objects: ['scissors', 'shears', 'thread', 'cloth', 'fabric', 'paper', 'ribbon', 'string', 'yarn', 'hair', 'wire'] },
  // "She vacuumed the rug", "she sewed the hem", "she swept the
  // floor": the worked surface/material is the object. Sewing up
  // a deal and sweeping an election name no material or floor,
  // so they stay silent.
  'pro-vacuum': { verbs: ['vacuum', 'vacuumed', 'vacuums', 'vacuuming'], objects: ['rug', 'rugs', 'carpet', 'carpets', 'floor', 'floors', 'room', 'rooms', 'hall', 'stairs', 'sofa', 'curtains'] },
  'pro-sewing-machine': { verbs: ['sew', 'sewed', 'sews', 'sewing', 'stitch', 'stitched', 'stitches', 'stitching', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['sewing', 'hem', 'seam', 'seams', 'dress', 'dresses', 'shirt', 'shirts', 'cloth', 'fabric', 'curtain', 'curtains', 'sleeve', 'sleeves', 'button', 'buttons'] },
  'pro-broom-sweep': { verbs: ['sweep', 'swept', 'sweeps', 'sweeping'], objects: ['floor', 'floors', 'porch', 'tiles', 'steps', 'yard', 'path', 'room', 'rooms', 'hall', 'kitchen', 'courtyard', 'doorstep'] },
  // "She turned on the shower", "she flushed the toilet", "she
  // ran the washing machine": the sounding thing is the object.
  // Turning a shower off is not a spray starting (particleOk),
  // and flushing with anger names no toilet.
  'pro-shower-spray': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'run', 'ran', 'runs', 'running', 'start', 'started', 'starts', 'starting'], objects: ['shower', 'showers'] },
  'pro-toilet-flush': { verbs: ['flush', 'flushed', 'flushes', 'flushing'], objects: ['toilet', 'toilets'] },
  'pro-washing-machine': { verbs: ['run', 'ran', 'runs', 'running', 'start', 'started', 'starts', 'starting', 'switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'], objects: ['washing', 'washer', 'washers'] },
  // "She blended the soup", "she turned on the fan", "she ran the
  // dishwasher": the appliance or its contents are the object.
  // Blending into a crowd names no food, and turn/switch only
  // count with "on" (particleOk) — turning a fan off is a stop,
  // not a whoosh starting.
  'pro-blender': { verbs: ['blend', 'blended', 'blends', 'blending', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['blender', 'blenders', 'soup', 'sauce', 'smoothie', 'smoothies', 'vegetables', 'fruit', 'tomatoes', 'onions', 'mixture', 'batter'] },
  'pro-fan': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['fan', 'fans'] },
  'pro-fridge-hum': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['fridge', 'fridges', 'refrigerator', 'refrigerators'] },
  'pro-dishwasher': { verbs: ['run', 'ran', 'runs', 'running', 'start', 'started', 'starts', 'starting', 'switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'], objects: ['dishwasher', 'dishwashers'] },
  // "She brewed the coffee", "she printed the letter", "she
  // blow-dried her hair": the worked thing is the object. Plain
  // "dried her hair" may be a towel, so only blow-drying (the
  // hyphen folds away in tokenising) earns the dryer; brewing
  // trouble and printing in memory name no coffee or page.
  'pro-toaster-pop': { verbs: ['pop', 'popped', 'pops', 'popping'], objects: ['toast', 'toaster', 'toasters'] },
  'pro-coffee-percolator': { verbs: ['brew', 'brewed', 'brews', 'brewing', 'percolate', 'percolated', 'percolates', 'percolating'], objects: ['coffee'] },
  'pro-hair-dryer': { verbs: ['blowdried', 'blowdries', 'blowdrying', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['hair', 'dryer', 'dryers'] },
  'pro-printer': { verbs: ['print', 'printed', 'prints', 'printing'], objects: ['letter', 'letters', 'page', 'pages', 'document', 'documents', 'photo', 'photos', 'photograph', 'photographs', 'report', 'reports', 'ticket', 'tickets', 'label', 'labels', 'form', 'forms', 'copy', 'copies'] },
  // "She microwaved the soup", "he opened the garage door", "she
  // buzzed the gate": the sounding thing or its contents are the
  // object. A plain door opening names no garage, and buzzing
  // with excitement names no gate, so they stay silent.
  'pro-microwave': { verbs: ['microwave', 'microwaved', 'microwaves', 'microwaving', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['microwave', 'microwaves', 'soup', 'rice', 'leftovers', 'dinner', 'meal', 'food', 'popcorn', 'milk', 'tea', 'coffee'] },
  'pro-oven-tick': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['oven', 'ovens'] },
  'pro-garage-door': { verbs: ['open', 'opened', 'opens', 'opening', 'close', 'closed', 'closes', 'closing', 'raise', 'raised', 'raises', 'raising', 'lower', 'lowered', 'lowers', 'lowering'], objects: ['garage'] },
  'pro-gate-buzz': { verbs: ['buzz', 'buzzed', 'buzzes', 'buzzing'], objects: ['gate', 'gates', 'intercom', 'buzzer'] },
  // "She switched off the kettle" is the click itself (particle
  // "off" required, see particleOk); "she mowed the lawn", "he
  // drilled the wall", "he revved the chainsaw" name the worked
  // thing. Mowing down a crowd, drilling a team and sawing as
  // seeing name no lawn, wall or chainsaw, so they stay silent.
  'pro-kettle-click': { verbs: ['switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning', 'click', 'clicked', 'clicks', 'clicking'], objects: ['kettle', 'kettles'] },
  'pro-lawn-mower': { verbs: ['mow', 'mowed', 'mows', 'mowing', 'drive', 'drove', 'drives', 'driving', 'start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating'], objects: ['lawn', 'lawns', 'grass', 'yard', 'garden', 'meadow', 'field', 'mower', 'mowers'] },
  'pro-drill': { verbs: ['drill', 'drilled', 'drills', 'drilling'], objects: ['wall', 'walls', 'wood', 'hole', 'holes', 'board', 'boards', 'metal', 'door', 'concrete', 'brick', 'bricks'] },
  'pro-chainsaw': { verbs: ['rev', 'revved', 'revs', 'revving', 'start', 'started', 'starts', 'starting', 'chainsaw', 'chainsawed', 'chainsaws', 'chainsawing'], objects: ['chainsaw', 'chainsaws', 'log', 'logs', 'tree', 'trees', 'wood', 'branch', 'branches'] },
  // "She ironed the shirt", "she turned on the air conditioner":
  // the worked cloth or the appliance is the object. Ironing out
  // differences names no cloth, and plain shaving may be a manual
  // razor, so only switching the razor/blower on earns its sound;
  // wind blowing leaves names no blower either.
  'pro-steam-iron': { verbs: ['ironed', 'irons', 'ironing', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['shirt', 'shirts', 'dress', 'dresses', 'clothes', 'cloth', 'fabric', 'trousers', 'sleeve', 'sleeves', 'collar', 'collars', 'iron', 'irons'] },
  'pro-air-conditioner': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['conditioner', 'conditioners'] },
  'pro-electric-razor': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['razor', 'razors'] },
  'pro-leaf-blower': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['blower', 'blowers'] },
  // "She lit the stove", "he trimmed the hedge", "she
  // pressure-washed the driveway", "she switched on the kettle":
  // the appliance or the worked thing is the object. Lighting a
  // candle, trimming a budget and switching the kettle off name
  // none of these events, so they keep their own sounds or silence.
  'pro-stove-ignition': { verbs: ['lit', 'light', 'lights', 'lighting', 'ignite', 'ignited', 'ignites', 'igniting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['stove', 'stoves', 'burner', 'burners', 'hob', 'hobs'] },
  'pro-hedge-trimmer': { verbs: ['trim', 'trimmed', 'trims', 'trimming', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['hedge', 'hedges', 'bush', 'bushes', 'shrub', 'shrubs', 'trimmer', 'trimmers'] },
  'pro-pressure-washer': { verbs: ['pressurewashed', 'pressurewash', 'pressurewashes', 'pressurewashing'], objects: ['driveway', 'driveways', 'deck', 'decks', 'patio', 'patios', 'wall', 'walls', 'path', 'paths', 'concrete', 'paving', 'fence', 'fences'] },
  'pro-kettle-on': { verbs: ['switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'], objects: ['kettle', 'kettles'] },
  // "She turned on the air fryer", "he started the snow blower":
  // the appliance is the object. A plain fryer is a pan of oil
  // and blowing snow names no machine, so they stay silent; the
  // snow/leaf modifier guard above keeps the two blowers apart.
  'pro-air-fryer': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['fryer', 'fryers'] },
  'pro-bread-maker': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['maker', 'makers'] },
  'pro-ice-maker': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['maker', 'makers'] },
  'pro-snow-blower': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['blower', 'blowers'] },
  // "She turned on the rice cooker", "she ran the slow cooker",
  // "she switched on the humidifier": the appliance is the
  // object. The modifier guard keeps rice/slow apart, and a
  // plain cooker turned on earns neither sound.
  'pro-rice-cooker': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'click', 'clicked', 'clicks', 'clicking'], objects: ['cooker', 'cookers'] },
  'pro-slow-cooker': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['cooker', 'cookers'] },
  'pro-dehumidifier': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['dehumidifier', 'dehumidifiers'] },
  'pro-humidifier': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['humidifier', 'humidifiers'] },
  // "She steamed the milk", "she juiced the oranges", "she
  // processed the onions", "she mixed the batter": the worked
  // food is the object, or the appliance switched on. Steaming
  // vegetables, processing the news and mixing with a crowd
  // name none of these, so they stay silent.
  'pro-espresso-machine': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'steam', 'steamed', 'steams', 'steaming', 'brew', 'brewed', 'brews', 'brewing'], objects: ['espresso', 'milk'] },
  'pro-juicer': { verbs: ['juice', 'juiced', 'juices', 'juicing', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['juicer', 'juicers', 'oranges', 'orange', 'lemons', 'lemon', 'apples', 'apple', 'carrots', 'carrot', 'ginger', 'celery', 'kale', 'fruit'] },
  'pro-food-processor': { verbs: ['process', 'processed', 'processes', 'processing', 'pulse', 'pulsed', 'pulses', 'pulsing', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['processor', 'processors', 'onions', 'onion', 'vegetables', 'nuts', 'herbs', 'garlic', 'carrots', 'carrot', 'dough', 'crumbs', 'cheese'] },
  'pro-stand-mixer': { verbs: ['mix', 'mixed', 'mixes', 'mixing', 'knead', 'kneaded', 'kneads', 'kneading', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['mixer', 'mixers', 'batter', 'dough', 'ingredients', 'flour', 'cream', 'eggs', 'butter'] },
  // "She turned on the water heater", "she lit the furnace",
  // "he started the generator": the plant itself is the object.
  // The modifier guard keeps a plain heater silent, and lighting
  // a candle or generating power in the abstract names none.
  'pro-water-heater': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['heater', 'heaters'] },
  'pro-furnace': { verbs: ['lit', 'light', 'lights', 'lighting', 'ignite', 'ignited', 'ignites', 'igniting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['furnace', 'furnaces'] },
  'pro-boiler': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'lit', 'light', 'lights', 'lighting'], objects: ['boiler', 'boilers'] },
  'pro-generator': { verbs: ['start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'rev', 'revved', 'revs', 'revving'], objects: ['generator', 'generators'] },
  // "She bled the radiator", "he primed the pump", "she turned
  // up the thermostat": the plant or its worked water is the
  // object. Pumping iron, pumping the brakes and turning up
  // the volume name none of these, so they stay silent.
  'pro-radiator': { verbs: ['bleed', 'bled', 'bleeds', 'bleeding', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['radiator', 'radiators'] },
  'pro-pump': { verbs: ['prime', 'primed', 'primes', 'priming', 'pump', 'pumped', 'pumps', 'pumping', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['pump', 'pumps', 'water'] },
  'pro-space-heater': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['heater', 'heaters'] },
  'pro-thermostat': { verbs: ['adjust', 'adjusted', 'adjusts', 'adjusting', 'set', 'sets', 'setting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'click', 'clicked', 'clicks', 'clicking'], objects: ['thermostat', 'thermostats'] },
  // "She turned on the air purifier", "she ran the water
  // softener", "she mopped the floor": the appliance or the
  // worked floor is the object. A fabric softener bottle and
  // mopping up a spill with a cloth name none of these.
  'pro-air-purifier': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['purifier', 'purifiers'] },
  'pro-water-softener': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running', 'regenerate', 'regenerated', 'regenerates', 'regenerating'], objects: ['softener', 'softeners'] },
  'pro-mop-slosh': { verbs: ['mop', 'mopped', 'mops', 'mopping'], objects: ['floor', 'floors', 'tiles', 'kitchen', 'hall', 'bathroom', 'porch', 'steps'] },
  // "She ran the garbage disposal", "she ground the coffee
  // beans", "she switched on the toothbrush": the appliance or
  // its worked material is the object. Grinding to a halt,
  // brushing teeth and opening a can by hand name no motor.
  'pro-garbage-disposal': { verbs: ['run', 'ran', 'runs', 'running', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'grind', 'ground', 'grinds', 'grinding'], objects: ['disposal', 'disposals', 'scraps', 'peelings', 'leftovers'] },
  'pro-coffee-grinder': { verbs: ['grind', 'ground', 'grinds', 'grinding', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['grinder', 'grinders', 'coffee', 'beans', 'bean'] },
  'pro-electric-toothbrush': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['toothbrush', 'toothbrushes'] },
  'pro-can-opener': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['opener', 'openers'] },
  // "She switched on the clippers", "she ran the water
  // flosser": the appliance itself is the object. Flossing
  // teeth, carving a roast and massaging a shoulder may all
  // be done by hand, so those worked verbs earn no motor.
  'pro-hair-clippers': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['clippers'] },
  'pro-water-flosser': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['flosser', 'flossers'] },
  'pro-electric-knife': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['knife', 'knives'] },
  'pro-massage-gun': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['gun', 'guns'] },
  'pro-grooming-trimmer': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['trimmer', 'trimmers'] },
  'pro-epilator': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['epilator', 'epilators'] },
  'pro-lint-remover': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['remover', 'removers', 'shaver', 'shavers'] },
  'pro-heated-blanket': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['blanket', 'blankets'] },
  // "She started the angle grinder / circular saw / sander /
  // air compressor": the tool itself is the object. Cutting a
  // board, sanding wood and grinding a weld may all be done by
  // hand or another tool, so those worked verbs earn no motor.
  'pro-angle-grinder': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['grinder', 'grinders'] },
  'pro-circular-saw': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['saw', 'saws'] },
  'pro-orbital-sander': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['sander', 'sanders'] },
  'pro-air-compressor': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['compressor', 'compressors'] },
  // "She fired the nail gun", "she launched the drone", "she
  // started the helicopter / treadmill": the machine itself is
  // the object. Hammering a nail, flying over a valley and
  // running on the spot name no machine, so they stay silent.
  'pro-nail-gun': { verbs: ['fire', 'fired', 'fires', 'firing', 'trigger', 'triggered', 'triggers', 'triggering'], objects: ['gun', 'guns'] },
  'pro-drone-rotor': { verbs: ['launch', 'launched', 'launches', 'launching', 'fly', 'flew', 'flies', 'flying', 'land', 'landed', 'lands', 'landing', 'start', 'started', 'starts', 'starting'], objects: ['drone', 'drones'] },
  'pro-helicopter': { verbs: ['start', 'started', 'starts', 'starting', 'fly', 'flew', 'flies', 'flying', 'land', 'landed', 'lands', 'landing'], objects: ['helicopter', 'helicopters'] },
  'pro-treadmill': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['treadmill', 'treadmills'] },
  // "She rode the jet ski", "she started the rowing machine",
  // "she pedalled the exercise bike", "she reversed the
  // forklift": the machine itself is the object. Riding a snow
  // ski, rowing a boat and pedalling a road bike name no gym
  // or marine machine, so the modifier guards keep them silent.
  'pro-jet-ski': { verbs: ['ride', 'rode', 'rides', 'riding', 'start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['ski', 'skis'] },
  'pro-rowing-machine': { verbs: ['start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'run', 'ran', 'runs', 'running'], objects: ['rowing'] },
  'pro-exercise-bike': { verbs: ['pedal', 'pedalled', 'pedaled', 'pedals', 'pedalling', 'pedaling', 'start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['bike', 'bikes'] },
  'pro-forklift': { verbs: ['reverse', 'reversed', 'reverses', 'reversing', 'drive', 'drove', 'drives', 'driving', 'start', 'started', 'starts', 'starting'], objects: ['forklift', 'forklifts'] },
  // "She started the excavator", "she rode the snowmobile",
  // "she started the stair climber / elliptical": the machine
  // itself is the object. Climbing the stairs and digging by
  // hand name no machine, so they stay silent.
  'pro-excavator': { verbs: ['start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['excavator', 'excavators'] },
  'pro-snowmobile': { verbs: ['ride', 'rode', 'rides', 'riding', 'start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['snowmobile', 'snowmobiles'] },
  'pro-stair-climber': { verbs: ['start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['climber', 'climbers'] },
  'pro-elliptical': { verbs: ['start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'ride', 'rode', 'rides', 'riding'], objects: ['elliptical', 'ellipticals'] },
  // "She drove the bulldozer", "she operated the crane", "she
  // started the cement mixer", "she ran the jackhammer": the
  // plant itself is the object. Pushing earth by hand, a bird
  // lifting its wings, mixing batter and hammering a nail name
  // no plant, so the guards keep them silent.
  'pro-bulldozer': { verbs: ['start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['bulldozer', 'bulldozers', 'dozer', 'dozers'] },
  'pro-crane': { verbs: ['operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving', 'swing', 'swung', 'swings', 'swinging'], objects: ['crane', 'cranes'] },
  'pro-cement-mixer': { verbs: ['start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'run', 'ran', 'runs', 'running'], objects: ['mixer', 'mixers'] },
  'pro-jackhammer': { verbs: ['start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'run', 'ran', 'runs', 'running', 'use', 'used', 'uses', 'using'], objects: ['jackhammer', 'jackhammers'] },
  // "She drove the road roller", "she operated the pile
  // driver", "she drove the asphalt paver / motor grader":
  // the plant itself is the object. Rolling paint, driving a
  // person somewhere and grading exams name no plant, so the
  // modifier guards keep them silent.
  'pro-road-roller': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['roller', 'rollers', 'steamroller', 'steamrollers'] },
  'pro-pile-driver': { verbs: ['operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['driver', 'drivers'] },
  'pro-asphalt-paver': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['paver', 'pavers'] },
  'pro-motor-grader': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['grader', 'graders'] },
  // "She started the asphalt plant", "she operated the tunnel
  // boring machine", "she started the dredger", "she ran the
  // plate compactor": the plant itself is the object. Boring
  // a hole by hand, dredging with a net and compacting soil
  // with boots name no plant, so they stay silent.
  'pro-asphalt-plant': { verbs: ['start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'run', 'ran', 'runs', 'running', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['plant', 'plants'] },
  'pro-tunnel-boring': { verbs: ['operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running', 'drive', 'drove', 'drives', 'driving'], objects: ['boring'] },
  'pro-dredger': { verbs: ['start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'drive', 'drove', 'drives', 'driving', 'run', 'ran', 'runs', 'running'], objects: ['dredger', 'dredgers', 'dredge', 'dredges'] },
  'pro-plate-compactor': { verbs: ['run', 'ran', 'runs', 'running', 'start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['compactor', 'compactors'] },
  // "She started the backhoe", "she ran the trencher", "she
  // drove the wheel loader", "she raised the scissor lift",
  // "she operated the cherry picker": the plant itself is
  // the object. Digging with a spade, loading a truck,
  // lifting a box and picking cherries name no plant, so
  // the modifier guards keep them silent.
  'pro-backhoe': { verbs: ['start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['backhoe', 'backhoes'] },
  'pro-trencher': { verbs: ['run', 'ran', 'runs', 'running', 'start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'drive', 'drove', 'drives', 'driving'], objects: ['trencher', 'trenchers'] },
  'pro-wheel-loader': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['loader', 'loaders'] },
  'pro-scissor-lift': { verbs: ['raise', 'raised', 'raises', 'raising', 'lower', 'lowered', 'lowers', 'lowering', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving'], objects: ['lift', 'lifts'] },
  'pro-cherry-picker': { verbs: ['operate', 'operated', 'operates', 'operating', 'raise', 'raised', 'raises', 'raising', 'lower', 'lowered', 'lowers', 'lowering', 'start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving'], objects: ['picker', 'pickers'] },
  // "She drove the telehandler", "she started the skid
  // steer", "she raised the boom lift", "she drove the
  // street sweeper": the plant itself is the object.
  // Handling a dog, steering a boat, raising a sound boom
  // and sweeping a floor name no plant, so the modifier
  // guards keep them silent or with their own sound.
  'pro-telehandler': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['telehandler', 'telehandlers'] },
  'pro-skid-steer': { verbs: ['start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'run', 'ran', 'runs', 'running'], objects: ['steer', 'steers'] },
  'pro-boom-lift': { verbs: ['raise', 'raised', 'raises', 'raising', 'lower', 'lowered', 'lowers', 'lowering', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving'], objects: ['lift', 'lifts'] },
  'pro-street-sweeper': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['sweeper', 'sweepers'] },
  // "She drove the tractor / combine harvester / snowplow /
  // gritter", "she ran the baler": the machine itself is the
  // object. Combining ingredients, ploughing by hand,
  // gritting teeth and baling hay by hand name no machine,
  // so the modifier guards keep them silent.
  'pro-tractor': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['tractor', 'tractors'] },
  'pro-combine-harvester': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['harvester', 'harvesters'] },
  'pro-snowplow': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['snowplow', 'snowplows', 'snowplough', 'snowploughs', 'plow', 'plows', 'plough', 'ploughs'] },
  'pro-gritter': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['gritter', 'gritters'] },
  'pro-baler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'drive', 'drove', 'drives', 'driving'], objects: ['baler', 'balers'] },
  // "She drove the crop sprayer / manure spreader / forage
  // harvester", "she started the milking machine / grain
  // dryer": the machine itself is the object. Spraying
  // roses, spreading by hand and milking a cow name no
  // machine, so the modifier guards keep them silent.
  'pro-crop-sprayer': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['sprayer', 'sprayers'] },
  'pro-manure-spreader': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['spreader', 'spreaders'] },
  'pro-forage-harvester': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['harvester', 'harvesters'] },
  'pro-milking-machine': { verbs: ['start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['machine', 'machines'] },
  'pro-grain-dryer': { verbs: ['start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['dryer', 'dryers'] },
  // "She drove the seed drill / water tanker", "she ran the
  // threshing machine": the machine itself is the object.
  // "She sounded the ambulance / police siren": only naming
  // the siren earns it — driving either vehicle alone does
  // not switch its siren on.
  'pro-seed-drill': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['drill', 'drills'] },
  'pro-ambulance-siren': { verbs: ['sound', 'sounded', 'sounds', 'sounding', 'trigger', 'triggered', 'triggers', 'triggering'], objects: ['ambulance', 'ambulances', 'siren', 'sirens'] },
  'pro-police-siren': { verbs: ['sound', 'sounded', 'sounds', 'sounding', 'trigger', 'triggered', 'triggers', 'triggering'], objects: ['police', 'siren', 'sirens'] },
  'pro-water-tanker': { verbs: ['drive', 'drove', 'drives', 'driving', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['tanker', 'tankers'] },
  'pro-threshing-machine': { verbs: ['run', 'ran', 'runs', 'running', 'start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['threshing', 'winnowing'] },
  // "She started the windmill / waterwheel / irrigation rig",
  // "she ran the sawmill": the mill/rig itself is the object.
  // Turning a plain wheel, rigging a sail and sawing a board
  // by hand name none of them, so the guards keep them silent.
  'pro-windmill': { verbs: ['start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'run', 'ran', 'runs', 'running'], objects: ['windmill', 'windmills'] },
  'pro-waterwheel': { verbs: ['start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'run', 'ran', 'runs', 'running'], objects: ['waterwheel', 'waterwheels', 'watermill', 'watermills', 'wheel', 'wheels'] },
  'pro-irrigation-rig': { verbs: ['start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'run', 'ran', 'runs', 'running', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching'], objects: ['rig', 'rigs', 'pivot', 'pivots'] },
  'pro-sawmill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['sawmill', 'sawmills'] },
  // "She ran the gristmill / flour mill / steel mill", "she
  // started the tide mill / oil rig": the mill/rig itself is
  // the object. Grinding flour, milling grain and rigging a
  // sail by hand name none of them, so guards keep them silent.
  'pro-gristmill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['gristmill', 'gristmills'] },
  'pro-flour-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  'pro-tide-mill': { verbs: ['start', 'started', 'starts', 'starting', 'operate', 'operated', 'operates', 'operating', 'run', 'ran', 'runs', 'running'], objects: ['mill', 'mills'] },
  'pro-drilling-rig': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['rig', 'rigs'] },
  'pro-steel-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  // "She ran the paper / textile / fulling mill", "she worked
  // the loom", "she ran the cotton gin": the machine itself
  // is the object. Making paper, weaving cloth and pouring
  // gin by hand name none of them, so guards keep them silent.
  'pro-paper-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  'pro-textile-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  'pro-fulling-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  'pro-power-loom': { verbs: ['work', 'worked', 'works', 'working', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['loom', 'looms'] },
  'pro-cotton-gin': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['gin', 'gins'] },
  // "She ran the pumpjack / rock crusher / stamp mill",
  // "she started the ball mill / oil derrick": the machine
  // itself is the object. Crushing ice, stamping a letter
  // and nodding off name none of them, so guards keep
  // them silent.
  'pro-pumpjack': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['pumpjack', 'pumpjacks'] },
  'pro-rock-crusher': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'feed', 'fed', 'feeds', 'feeding'], objects: ['crusher', 'crushers'] },
  'pro-stamp-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  'pro-ball-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  'pro-oil-derrick': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['derrick', 'derricks'] },
  // "She ran the printing press", "she sounded the foghorn",
  // "she played the pipe organ", "she worked the spinning
  // wheel": the machine itself is the object. Pressing a
  // shirt, spinning a yarn and organs of the body name none
  // of them, so guards keep them silent.
  'pro-printing-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'work', 'worked', 'works', 'working'], objects: ['press', 'presses'] },
  'pro-steam-engine': { verbs: ['start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'drive', 'drove', 'drives', 'driving'], objects: ['engine', 'engines', 'locomotive', 'locomotives'] },
  'pro-foghorn': { verbs: ['sound', 'sounded', 'sounds', 'sounding', 'blow', 'blew', 'blows', 'blowing'], objects: ['foghorn', 'foghorns', 'horn', 'horns'] },
  'pro-pipe-organ': { verbs: ['play', 'played', 'plays', 'playing', 'start', 'started', 'starts', 'starting'], objects: ['organ', 'organs'] },
  'pro-spinning-wheel': { verbs: ['work', 'worked', 'works', 'working', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['wheel', 'wheels'] },
  // "She fired the kiln", "she ran the grain auger / lathe /
  // milling machine", "she used the arc welder": the machine
  // itself is the object. Boring by hand, welding a seam
  // herself and milling flour name none of them.
  'pro-kiln': { verbs: ['fire', 'fired', 'fires', 'firing', 'light', 'lit', 'lights', 'lighting', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['kiln', 'kilns'] },
  'pro-grain-auger': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['auger', 'augers'] },
  'pro-lathe': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'work', 'worked', 'works', 'working'], objects: ['lathe', 'lathes'] },
  'pro-arc-welder': { verbs: ['use', 'used', 'uses', 'using', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['welder', 'welders'] },
  'pro-milling-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['machine', 'machines'] },
  // "She lit the forge", "she pumped the bellows", "she ran
  // the bandsaw / planer", "she used the rivet gun": the
  // machine itself is the object. Forging a blade, planing
  // a board and riveting by hand name none of them.
  'pro-forge': { verbs: ['light', 'lit', 'lights', 'lighting', 'fire', 'fired', 'fires', 'firing', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['forge', 'forges'] },
  'pro-bellows': { verbs: ['pump', 'pumped', 'pumps', 'pumping', 'work', 'worked', 'works', 'working', 'squeeze', 'squeezed', 'squeezes', 'squeezing'], objects: ['bellows'] },
  'pro-bandsaw': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['bandsaw', 'bandsaws'] },
  'pro-planer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['planer', 'planers'] },
  'pro-rivet-gun': { verbs: ['use', 'used', 'uses', 'using', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['gun', 'guns'] },
  // "She ran the bench grinder / sandblaster", "she used
  // the air hammer / spray gun", "she sandblasted the
  // gate": the machine or the stripped surface is the
  // object. Grinding coffee, hammering a nail and
  // spraying a wall name none of them.
  'pro-bench-grinder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['grinder', 'grinders'] },
  'pro-air-hammer': { verbs: ['use', 'used', 'uses', 'using', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['hammer', 'hammers'] },
  'pro-spray-gun': { verbs: ['use', 'used', 'uses', 'using', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['gun', 'guns'] },
  'pro-sandblaster': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using', 'sandblast', 'sandblasted', 'sandblasts', 'sandblasting'], objects: ['sandblaster', 'sandblasters', 'blaster', 'blasters', 'gate', 'gates', 'hull', 'hulls', 'wall', 'walls', 'metal', 'steel', 'brick', 'bricks', 'surface', 'surfaces'] },
  // "She used the needle gun / powder coating gun", "she
  // ran the press brake / guillotine shear / chop saw":
  // the machine itself is the object. Pressing a car brake,
  // chopping wood and coating a wall name none of them.
  'pro-needle-gun': { verbs: ['use', 'used', 'uses', 'using', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['gun', 'guns'] },
  'pro-press-brake': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['brake', 'brakes'] },
  'pro-guillotine-shear': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['shear', 'shears'] },
  'pro-chop-saw': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['saw', 'saws'] },
  'pro-powder-coating-gun': { verbs: ['use', 'used', 'uses', 'using', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['gun', 'guns'] },
  // "She ran the power / steam / drop hammer", "she worked
  // the treadle hammer", "she ran the hydraulic press":
  // the machine itself is the object. Hammering a nail,
  // dropping a hammer and pressing a shirt name none.
  'pro-power-hammer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['hammer', 'hammers'] },
  'pro-treadle-hammer': { verbs: ['work', 'worked', 'works', 'working', 'run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['hammer', 'hammers'] },
  'pro-steam-hammer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['hammer', 'hammers'] },
  'pro-drop-hammer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['hammer', 'hammers'] },
  'pro-hydraulic-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['press', 'presses'] },
  // "She ran the trip hammer / punch press / screw press /
  // fly press / arbor press": the machine itself is the
  // object. Tripping, punching a ticket, screwing a lid
  // and pressing a shirt name none of them.
  'pro-trip-hammer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['hammer', 'hammers'] },
  'pro-punch-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['press', 'presses'] },
  'pro-screw-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using', 'work', 'worked', 'works', 'working'], objects: ['press', 'presses'] },
  'pro-fly-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using', 'work', 'worked', 'works', 'working'], objects: ['press', 'presses'] },
  'pro-arbor-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using', 'work', 'worked', 'works', 'working'], objects: ['press', 'presses'] },
  // "She ran the rolling mill / slitting machine / coining
  // press / embossing press / die cutter / laminating
  // machine": the machine itself is the object. Rolling
  // dough, slitting a throat, coining a phrase, embossing
  // by hand and cutting card name none of them.
  'pro-rolling-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting'], objects: ['mill', 'mills'] },
  'pro-slitting-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-coining-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['press', 'presses'] },
  'pro-embossing-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using', 'work', 'worked', 'works', 'working'], objects: ['press', 'presses'] },
  'pro-die-cutter': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['cutter', 'cutters'] },
  'pro-laminating-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines', 'laminator', 'laminators'] },
  // "She ran the folding / binding / perforating /
  // collating machine, the wire stitcher, the shrink
  // wrapper": the machine itself is the object. Folding
  // laundry, binding a wound, stitching cloth and
  // wrapping a parcel name none of them.
  'pro-folding-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-binding-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-perforating-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-collating-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-wire-stitcher': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['stitcher', 'stitchers'] },
  'pro-shrink-wrapper': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['wrapper', 'wrappers'] },
  // "She ran the saddle stitcher / perfect binder /
  // creasing / scoring / numbering / strapping machine":
  // the machine itself is the object. Saddling a horse,
  // binding a wound, creasing trousers, scoring a goal,
  // numbering pages by hand and strapping a parcel name
  // none of them.
  'pro-saddle-stitcher': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['stitcher', 'stitchers'] },
  'pro-perfect-binder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['binder', 'binders'] },
  'pro-creasing-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-scoring-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-numbering-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-strapping-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  // "She ran the case maker / jogging machine / booklet
  // maker / envelope / labelling / banding machine": the
  // machine itself is the object. Making a case by hand,
  // jogging in the park, sealing an envelope and sticking
  // a label by hand name none of them.
  'pro-case-maker': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['maker', 'makers'] },
  'pro-jogging-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-booklet-maker': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['maker', 'makers'] },
  'pro-envelope-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-labelling-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-banding-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  // "She ran the corner rounder / paper drill / envelope
  // sealer / label applicator / carton sealer / stretch
  // wrapper / vacuum sealer / heat sealer": the machine
  // itself is the object. Rounding a corner, drilling a
  // wall, sealing an envelope or carton, sticking a label
  // and wrapping a parcel by hand name none of them.
  'pro-corner-rounder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['rounder', 'rounders'] },
  'pro-paper-drill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['drill', 'drills'] },
  'pro-envelope-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-label-applicator': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['applicator', 'applicators'] },
  'pro-carton-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-stretch-wrapper': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['wrapper', 'wrappers'] },
  'pro-vacuum-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-heat-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  // "She ran the tape machine / pallet wrapper / case
  // sealer / bag sealer / palletizer / case packer /
  // carton erector / filling machine": the machine itself
  // is the object. Taping a parcel, wrapping a gift,
  // sealing a bag and packing a case by hand name none.
  'pro-tape-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-pallet-wrapper': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['wrapper', 'wrappers'] },
  'pro-case-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-bag-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-palletizer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['palletizer', 'palletizers', 'palletiser', 'palletisers'] },
  'pro-case-packer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['packer', 'packers'] },
  'pro-carton-erector': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['erector', 'erectors'] },
  'pro-filling-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  // "She ran the box/impulse/band sealer, depalletizer,
  // capping machine, bottle filler, can seamer or shrink
  // tunnel": the machine itself is the object.
  'pro-box-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-impulse-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-band-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-depalletizer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['depalletizer', 'depalletizers', 'depalletiser', 'depalletisers'] },
  'pro-capping-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-bottle-filler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['filler', 'fillers'] },
  'pro-can-seamer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['seamer', 'seamers'] },
  'pro-shrink-tunnel': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['tunnel', 'tunnels'] },
  'pro-flow-wrapper': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['wrapper', 'wrappers'] },
  'pro-blister-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-thermoformer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['thermoformer', 'thermoformers'] },
  'pro-checkweigher': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['checkweigher', 'checkweighers'] },
  'pro-metal-detector': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['detector', 'detectors'] },
  'pro-inkjet-coder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['coder', 'coders'] },
  'pro-sorting-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-roller-conveyor': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['conveyor', 'conveyors'] },
  'pro-tray-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-cup-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-lid-sealer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sealer', 'sealers'] },
  'pro-bundler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['bundler', 'bundlers'] },
  'pro-sleeve-wrapper': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['wrapper', 'wrappers'] },
  'pro-pouch-filler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['filler', 'fillers'] },
  'pro-cartoner': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['cartoner', 'cartoners'] },
  'pro-rotary-filler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['filler', 'fillers'] },
  'pro-tablet-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['press', 'presses'] },
  'pro-capsule-filler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['filler', 'fillers'] },
  'pro-granulator': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['granulator', 'granulators'] },
  'pro-coating-pan': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['pan', 'pans'] },
  'pro-sachet-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-auger-filler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['filler', 'fillers'] },
  'pro-piston-filler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['filler', 'fillers'] },
  'pro-counting-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-stick-pack-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-vacuum-filler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['filler', 'fillers'] },
  'pro-bottle-capper': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['capper', 'cappers'] },
  'pro-rotary-capper': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['capper', 'cappers'] },
  'pro-wrap-labeller': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['labeller', 'labellers', 'labeler', 'labelers'] },
  'pro-front-back-labeller': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['labeller', 'labellers', 'labeler', 'labelers'] },
  'pro-industrial-mixer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mixer', 'mixers'] },
  'pro-industrial-blender': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['blender', 'blenders'] },
  'pro-ribbon-mixer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mixer', 'mixers'] },
  'pro-paddle-mixer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mixer', 'mixers'] },
  'pro-homogenizer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['homogenizer', 'homogenizers', 'homogeniser', 'homogenisers'] },
  'pro-emulsifier': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['emulsifier', 'emulsifiers'] },
  'pro-colloid-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mill', 'mills'] },
  'pro-bead-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mill', 'mills'] },
  'pro-hammer-mill': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mill', 'mills'] },
  'pro-centrifuge': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['centrifuge', 'centrifuges'] },
  'pro-vacuum-tumbler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['tumbler','tumblers'] },
  'pro-meat-grinder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['grinder','grinders'] },
  'pro-planetary-mixer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mixer','mixers'] },
  'pro-retort': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['retort','retorts'] },
  'pro-autoclave': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['autoclave','autoclaves'] },
  'pro-freeze-dryer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['dryer','dryers'] },
  'pro-spray-dryer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['dryer','dryers'] },
  'pro-fluid-bed-dryer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['dryer','dryers'] },
  'pro-drum-dryer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['dryer','dryers'] },
  'pro-rotary-dryer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['dryer','dryers'] },
  'pro-tunnel-oven': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['oven','ovens'] },
  'pro-dough-divider': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['divider','dividers'] },
  'pro-dough-sheeter': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['sheeter','sheeters'] },
  'pro-bowl-cutter': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['cutter','cutters'] },
  'pro-sausage-stuffer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['stuffer','stuffers'] },
  'pro-blast-chiller': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['chiller','chillers'] },
  'pro-kneader': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['kneader','kneaders'] },
  'pro-extruder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['extruder','extruders'] },
  'pro-pelletizer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['pelletizer','pelletizers','pelletiser','pelletisers'] },
  'pro-crystallizer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['crystallizer','crystallizers','crystalliser','crystallisers'] },
  'pro-evaporator': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['evaporator','evaporators'] },
  'pro-pasteurizer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['pasteurizer','pasteurizers','pasteuriser','pasteurisers'] },
  'pro-spiral-mixer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['mixer','mixers'] },
  'pro-proofer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['proofer','proofers','cabinet','cabinets'] },
  'pro-deck-oven': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['oven','ovens'] },
  'pro-rack-oven': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['oven','ovens'] },
  'pro-rotary-oven': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['oven','ovens'] },
  'pro-combi-oven': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['oven','ovens'] },
  'pro-smokehouse': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['smokehouse','smokehouses'] },
  'pro-spiral-freezer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['freezer','freezers'] },
  'pro-vacuum-packer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['packer','packers'] },
  'pro-belt-dryer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['dryer','dryers'] },
  'pro-conche': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['conche','conches'] },
  'pro-tempering-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine','machines'] },
  'pro-ice-cream-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine','machines'] },
  'pro-soft-serve-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine','machines'] },
  'pro-slush-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine','machines'] },
  'pro-refiner': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['refiner','refiners'] },
  'pro-melanger': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['melanger','melangers'] },
  'pro-enrober': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['enrober','enrobers'] },
  'pro-retarder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['retarder','retarders'] },
  'pro-blast-freezer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['freezer','freezers'] },
  'pro-butter-churn': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['churn','churns'] },
  'pro-cream-separator': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['separator','separators'] },
  'pro-decanter': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['decanter','decanters'] },
  'pro-spray-chiller': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['chiller','chillers'] },
  'pro-fluid-bed-cooler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['cooler','coolers'] },
  'pro-vacuum-cooler': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['cooler','coolers'] },
  // She ran the screen/pad/3D printer, offset press,
  // photocopier, fax machine, plotter or shredder: the
  // machine is the object; copying/shredding by hand is not.
  'pro-screen-printer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['printer', 'printers'] },
  'pro-pad-printer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['printer', 'printers'] },
  'pro-offset-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['press', 'presses'] },
  'pro-photocopier': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['photocopier', 'photocopiers', 'copier', 'copiers'] },
  'pro-fax-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-plotter': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['plotter', 'plotters'] },
  'pro-3d-printer': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['printer', 'printers'] },
  'pro-shredder': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['shredder', 'shredders'] },
  'pro-letterpress': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['letterpress', 'letterpresses'] },
  'pro-risograph': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['risograph', 'risographs'] },
  'pro-flexo-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['press', 'presses'] },
  'pro-gravure-press': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['press', 'presses'] },
  // "She scanned the document" is the scanner working, told
  // by its object (probe 2026-12-24: silent). Object list is
  // the guard: scanning a room or a face is looking, not a
  // document scanner, and earns none of it.
  'pro-document-scanner': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using', 'scan', 'scanned', 'scans', 'scanning'], objects: ['scanner', 'scanners', 'document', 'documents', 'photo', 'photos', 'photograph', 'photographs', 'receipt', 'receipts', 'page', 'pages', 'passport', 'passports', 'certificate', 'certificates'] },
  'pro-embroidery-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-knitting-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines'] },
  'pro-overlock-machine': { verbs: ['run', 'ran', 'runs', 'running', 'operate', 'operated', 'operates', 'operating', 'start', 'started', 'starts', 'starting', 'use', 'used', 'uses', 'using'], objects: ['machine', 'machines', 'serger', 'sergers'] },
};
const OBJECT_STOP = new Set(['into', 'on', 'onto', 'against', 'by', 'for', 'with', 'from', 'at', 'about', 'near', 'over', 'under', 'through', 'across', 'behind', 'beside', 'before', 'after', 'and', 'but', 'or', 'than', 'then', 'when', 'while', 'to', 'past', 'along', 'toward', 'towards', 'around', 'inside', 'outside', 'above', 'below', 'between', 'among']);
const DETERMINER = new Set(['the', 'a', 'an', 'this', 'that', 'these', 'those', 'its', 'his', 'her', 'their', 'my', 'your', 'our']);
const UNREAL_BEFORE = new Set(['almost', 'nearly', 'will', 'would', 'could', 'might', 'may', 'shall', 'should', 'nobody', 'none', 'nothing', 'neither', 'nor', 'hardly', 'scarcely']);
// Object as modifier of a place/person compound is not the patient:
// "drove past the train station", "started the engine room tour".
const COMPOUND_HEAD = new Set(['station', 'tower', 'room', 'house', 'shed', 'keeper', 'driver', 'operator', 'maker', 'shop', 'factory', 'purse', 'tour', 'museum', 'cooker', 'processor']);

/**
 * Phrasal switch/turn: the particle decides the event. "turned
 * off the motor" / "turned the motor off" is a stop; "switched
 * on the machine" is a start; bare "turned the gear/robot" is
 * rotation. Without this, turning something off fired the
 * gear-turn sound — the exact opposite event.
 */
function particleOk(preset: string, verb: string, particle: string | undefined): boolean {
  // A rice cooker's lever clicks going down and coming up: both
  // particles are its click, unlike a kettle's on/off gestures.
  if (preset === 'pro-rice-cooker' && (SWITCH_FORMS.has(verb) || TURN_FORMS.has(verb))) return particle === 'on' || particle === 'off';
  // A thermostat is turned up or down, not only on: both
  // directions click its relay, turning it off is a stop.
  if (preset === 'pro-thermostat' && TURN_FORMS.has(verb)) return particle === 'up' || particle === 'down' || particle === 'on';
  if (SWITCH_FORMS.has(verb)) return preset === 'pro-motor-stop' || preset === 'pro-kettle-click' ? particle === 'off' : particle === 'on';
  if (TURN_FORMS.has(verb)) {
    if (preset === 'pro-motor-stop' || preset === 'pro-kettle-click') return particle === 'off';
    if (preset === 'pro-gear-turn' || preset === 'pro-robot-servo' || preset === 'pro-valve-turn' || preset === 'pro-keys-jingle' || preset === 'pro-paper-turn') return particle !== 'off';
    return particle === 'on';
  }
  return true;
}

/** Verb index of a transitive event for this rule, or -1. */
function transitiveEvent(rule: EventRule, tokens: string[]): number {
  const spec = TRANSITIVE[rule.preset];
  if (!spec) return -1;
  const objects = new Set(spec.objects ?? rule.subjects.flatMap(s => [s, s === 'glass' ? 'glasses' : `${s.replace(/s$/, '')}s`]));
  for (let v = 0; v < tokens.length; v++) {
    if (!spec.verbs.includes(tokens[v])) continue;
    // Participle adjective: "the shattered glass", "the dropped coins".
    if (v > 0 && DETERMINER.has(tokens[v - 1]) && /(?:ed|en)$/.test(tokens[v])) continue;
    // Infinitive intention, unless it already began: "to ring
    // tomorrow" is silent, "began to ring" has started.
    if (tokens[v - 1] === 'to' && !['began', 'started', 'continued'].includes(tokens[v - 2] ?? '')) continue;
    const before = tokens.slice(Math.max(0, v - 4), v);
    if (blockedIn(before.join(' ')) || before.some(t => UNREAL_BEFORE.has(t))) continue;
    // "she stopped ringing the bell": cessation, not a ringing.
    if (CESSATION.has(tokens[v - 1] ?? '') || (CESSATION.has(tokens[v - 2] ?? '') && (tokens[v - 1] ?? '').endsWith('ly'))) continue;
    for (let j = v + 1; j < Math.min(tokens.length, v + 5); j++) {
      // Instrument as object: "knocked the hammer against the
      // steel", "banged the mallet on the anvil" — the strike is
      // real only when the tool lands on a hard surface; "knocked
      // the hammer off the table" is not a steel strike.
      if (rule.preset === 'pro-steel-strike' && ['hammer', 'mallet'].includes(tokens[j])) {
        const prep = tokens[j + 1];
        const surface = tokens.slice(j + 2, j + 5);
        if (['against', 'on', 'onto'].includes(prep) && surface.some(t => ['steel', 'iron', 'rail', 'anvil', 'metal', 'gate', 'door', 'stone', 'nail'].includes(t))) return v;
        break;
      }
      if (objects.has(tokens[j])) {
        // Pour takes water, sail takes a vessel: "poured the ship"
        // and "sailed the water" are not events.
        if (rule.preset === 'pro-water-flow' && /^sail/.test(tokens[v]) !== ['ship', 'ferry', 'boat'].includes(tokens[j])) break;
        // Rev/start take the chainsaw itself, chainsawing takes
        // the timber: "started the log" is not a chainsaw event.
        if (rule.preset === 'pro-chainsaw' && /^(?:rev|start)/.test(tokens[v]) !== ['chainsaw', 'chainsaws'].includes(tokens[j])) break;
        // Switch/turn/start take the appliance itself, the
        // worked-food verb takes the food: "started the
        // oranges" and "juiced the juicer" are not events, and
        // steaming takes milk while brewing takes espresso.
        if (rule.preset === 'pro-sewing-machine' && /^(?:turn|switch|start)/.test(tokens[v]) !== (tokens[j] === 'sewing')) break;
        // Running takes the sandblaster itself, sandblasting
        // takes the surface: "ran the gate" and "sandblasted
        // the sandblaster" are not events.
        if (rule.preset === 'pro-sandblaster' && /^sandblast/.test(tokens[v]) === ['sandblaster', 'sandblasters', 'blaster', 'blasters'].includes(tokens[j])) break;
        if (rule.preset === 'pro-juicer' && /^(?:turn|switch|start)/.test(tokens[v]) !== ['juicer', 'juicers'].includes(tokens[j])) break;
        if (rule.preset === 'pro-food-processor' && /^(?:turn|switch|start)/.test(tokens[v]) !== ['processor', 'processors'].includes(tokens[j])) break;
        if (rule.preset === 'pro-stand-mixer' && /^(?:turn|switch|start)/.test(tokens[v]) !== ['mixer', 'mixers'].includes(tokens[j])) break;
        if (rule.preset === 'pro-espresso-machine' && ((/^(?:turn|switch|start|brew)/.test(tokens[v]) && tokens[j] !== 'espresso') || (/^steam/.test(tokens[v]) && tokens[j] !== 'milk'))) break;
        // Switch/turn/start/prime take the pump itself, pumping
        // takes the water: "turned on the water heater" is the
        // heater's event, not a pump starting.
        if (rule.preset === 'pro-pump' && /^(?:turn|switch|start|prime)/.test(tokens[v]) !== ['pump', 'pumps'].includes(tokens[j])) break;
        // Driving/starting takes the mower itself (a hay mower
        // included), mowing takes the ground: "drove the lawn"
        // and "mowed the mower" are not events.
        if (rule.preset === 'pro-lawn-mower' && /^(?:drive|drove|start|operate)/.test(tokens[v]) !== ['mower', 'mowers'].includes(tokens[j])) continue; // modifier before the mower noun: keep scanning
        // A named siren belongs to its vehicle: sounding the
        // ambulance siren is not the police yelp, and a plain
        // siren keeps the generic wail.
        if (rule.preset === 'pro-ambulance-siren' && ['siren', 'sirens'].includes(tokens[j]) && !['ambulance', 'ambulances'].includes(tokens[j - 1] ?? '')) continue;
        if (rule.preset === 'pro-police-siren' && ['siren', 'sirens'].includes(tokens[j]) && tokens[j - 1] !== 'police') continue;
        if (rule.preset === 'pro-siren-wail' && ['ambulance', 'ambulances', 'police'].includes(tokens[j - 1] ?? '')) continue;
        // Opening a register is a till only with its cash
        // modifier: an attendance register opening is paper.
        if (rule.preset === 'pro-cash-register' && ['register', 'registers'].includes(tokens[j]) && tokens[j - 1] !== 'cash') continue;
        // Scanning takes the document, running takes the
        // scanner: "ran the document" and "scanned the
        // scanner" are not a document scanner working.
        if (rule.preset === 'pro-document-scanner' && /^scan/.test(tokens[v]) === ['scanner', 'scanners'].includes(tokens[j])) continue;
        // Dropping a box is cardboard only with its modifier:
        // a plain box may be wood or metal and earns no thump.
        if (rule.preset === 'pro-cardboard-hit' && ['box', 'boxes'].includes(tokens[j]) && tokens[j - 1] !== 'cardboard') continue;
        // "Turned the page on a difficult year" is the idiom of
        // moving on, not a leaf turning: page + on + abstract
        // object earns no paper sound.
        if (rule.preset === 'pro-paper-turn' && tokens[j + 1] === 'on') continue;
        // Switch/run/start take the disposal or grinder itself,
        // grinding takes the scraps or beans: "ran the scraps"
        // and "ground the grinder" are not events.
        if (rule.preset === 'pro-garbage-disposal' && /^(?:turn|switch|start|run|ran)/.test(tokens[v]) !== ['disposal', 'disposals'].includes(tokens[j])) break;
        if (rule.preset === 'pro-coffee-grinder' && /^(?:turn|switch|start)/.test(tokens[v]) !== ['grinder', 'grinders'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        // Same binding for the older food-object appliances:
        // switching on takes the appliance itself, the worked
        // verb takes the food/cloth/hair — "turned on the coffee
        // grinder" is the grinder starting, not a microwave.
        if (rule.preset === 'pro-microwave' && /^(?:turn|switch)/.test(tokens[v]) !== ['microwave', 'microwaves'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        if (rule.preset === 'pro-blender' && /^(?:turn|switch)/.test(tokens[v]) !== ['blender', 'blenders'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        if (rule.preset === 'pro-steam-iron' && /^(?:turn|switch)/.test(tokens[v]) !== ['iron', 'irons'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        if (rule.preset === 'pro-hair-dryer' && /^(?:turn|switch)/.test(tokens[v]) !== ['dryer', 'dryers'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        if (COMPOUND_HEAD.has(tokens[j + 1] ?? '')) break;
        const particle = ['off', 'on', 'up', 'down'].includes(tokens[v + 1]) ? tokens[v + 1]
          : ['off', 'on', 'up', 'down'].includes(tokens[j + 1] ?? '') ? tokens[j + 1] : undefined;
        if (!particleOk(rule.preset, tokens[v], particle)) break;
        return v;
      }
      // The phrasal particle itself ("turned on the motor") is
      // not a preposition barrier; "started on the engine"
      // (began work on it) still is, for non-phrasal verbs.
      if (OBJECT_STOP.has(tokens[j]) && !(j === v + 1 && (tokens[j] === 'on' || tokens[j] === 'off') && (TURN_FORMS.has(tokens[v]) || SWITCH_FORMS.has(tokens[v])))) break;
    }
  }
  return -1;
}

/**
 * Inverted narration: the verb arrives before its subject, after a
 * place/direction phrase — "Down fell the rain", "Across the
 * valley rolled the night train", "Against the wall crashed the
 * waves", "Through the tunnel roared the train". Subject-first
 * scan and transitive object search both miss this telling (the
 * subject is neither before the verb nor its object), so a whole
 * literary way of narrating stayed silent. The clause must open
 * with a direction/place word, the verb must be one of the rule's
 * own verbs (any finite tense), and the subject must follow within three words
 * (determiner/adjectives only, no clause punctuation between).
 * Unreal clauses stay silent: "Down would fall the rain", "Never
 * fell the rain", "If down fell the rain…" — and a determiner
 * right before the verb means participle adjective ("lay the
 * shattered glass"), not an event.
 */
const INVERSION_OPENER = new Set(['down', 'out', 'up', 'across', 'through', 'over', 'into', 'from', 'along', 'against', 'in', 'on', 'at', 'then', 'there', 'here', 'away', 'back', 'suddenly', 'quietly', 'slowly', 'loudly', 'above', 'below', 'behind', 'beyond', 'around', 'toward', 'towards', 'past', 'under', 'overhead', 'upstairs', 'downstairs', 'outside', 'inside', 'nearby', 'by', 'near', 'beside']);
function invertedEvent(rule: EventRule, tokens: string[], words: string[]): number {
  // Stem match, so "rolled" meets the rule's "rolls"; -ing forms
  // are excluded below (participle, not a finite inverted verb).
  const verbStems = ruleVerbs(rule);
  const forms = new Set(rule.subjects.flatMap(x => [x, x === 'glass' ? 'glasses' : `${x.replace(/s$/, '')}s`]));
  for (let v = 0; v < tokens.length; v++) {
    if (tokens[v].endsWith('ing')) continue;
    const verbLen = verbStems.some(verb => verb.length === 1 && verb[0] === stem(tokens[v])) ? 1
      : verbStems.some(verb => verb.length === 2 && verb[0] === stem(tokens[v]) && verb[1] === stem(tokens[v + 1] ?? '')) ? 2 : 0;
    if (!verbLen) continue;
    // Determiner right before the verb is a participle adjective
    // ("lay the shattered glass") — unless the possessive is a
    // pronoun object of the opener phrase ("behind her honked
    // the car horn"), where the verb is finite and inverted.
    if (DETERMINER.has(tokens[v - 1] ?? '')
      && !(['her', 'his'].includes(tokens[v - 1]) && INVERSION_OPENER.has(tokens[v - 2] ?? ''))) continue;
    // Clause start: last sentence/clause punctuation before the verb.
    let clause = 0;
    for (let i = v - 1; i >= 0; i--) if (/[,;—]$/.test(words[i])) { clause = i + 1; break; }
    if (!INVERSION_OPENER.has(tokens[clause])) continue;
    const before = tokens.slice(clause, v);
    if (blockedIn(before.join(' ')) || before.some(t => UNREAL_BEFORE.has(t))) continue;
    // Subject already named before the verb: normal order, the
    // subject-first scan owns it.
    if (before.some(t => forms.has(t))) continue;
    for (let j = v + verbLen; j < Math.min(tokens.length, v + verbLen + 4); j++) {
      if (/[,;—]$/.test(words[j - 1])) break;
      if (forms.has(tokens[j])) {
        if (COMPOUND_HEAD.has(tokens[j + 1] ?? '')) break;
        return v;
      }
      if (OBJECT_STOP.has(tokens[j]) || MODAL.has(tokens[j])) break;
    }
  }
  return -1;
}

const SINGULAR_PRONOUN = new Set(['it', 'this', 'that', 'its']);
const PLURAL_PRONOUN = new Set(['they', 'these', 'those', 'their']);
const pluralOf = (s: string) => s.endsWith('s') ? s : `${s}s`;

/**
 * Pronoun continuity: narration names the subject once, then says
 * "it was rolling through the valley" / "they crashed against the
 * rocks". The event is real, but the subject lives in the previous
 * line (or earlier in this one), so adjacency hears nothing. A
 * pronoun event earns its effect only when a matching subject was
 * actually named — same number (it=train, they=waves), not negated
 * ("no train came. It rolled…" is a contradiction, not an event),
 * not figurative ("the train of thought… it rolled on" stays
 * silent) — and when several named subjects share the verb
 * ("rolled": train/thunder), the most recently named one owns it.
 */
interface ContextSegment { text: string; tokens: string[] }
const contextSegments = (context: string[]): ContextSegment[] =>
  context.map(c => ({ text: c, tokens: c.toLowerCase().split(/\s+/).map(w => w.replace(/[^a-z']/g, '')).filter(Boolean) }));

/** Recency score of a named mention of this rule's subject, or -1:
 *  same caption before the pronoun beats context, later context
 *  beats earlier, later in a caption beats earlier in it. Negated
 *  and figurative mentions do not count. */
function mentionScore(rule: EventRule, plural: boolean, tokens: string[], before: number, segments: ContextSegment[]): number {
  // "glass" is singular despite its final s; its plural is glasses.
  // Sheep/deer keep one form for both numbers, wolf/goose/mouse
  // change inside the word — "Sheep filled the pen. They bleated"
  // must find its mention exactly as "frogs… they croaked" does.
  const IRREGULAR: Record<string, [string, string]> = { sheep: ['sheep', 'sheep'], deer: ['deer', 'deer'], wolf: ['wolf', 'wolves'], wolves: ['wolf', 'wolves'], goose: ['goose', 'geese'], mouse: ['mouse', 'mice'], crowd: ['crowd', 'crowd'], audience: ['audience', 'audience'], child: ['child', 'children'], children: ['child', 'children'], man: ['man', 'men'], men: ['man', 'men'], woman: ['woman', 'women'], women: ['woman', 'women'], bellows: ['bellows', 'bellows'] };
  // A subject ending in -ss keeps it in the singular (press,
  // not pres; presses singularizes to press), as glass does.
  const forms = rule.subjects.map(s => IRREGULAR[s] ? IRREGULAR[s][plural ? 1 : 0] : s === 'glass' ? (plural ? 'glasses' : 'glass') : plural ? pluralOf(s) : s.endsWith('sses') ? s.slice(0, -2) : s.endsWith('ss') ? s : s.replace(/s$/, ''));
  const search = (list: string[], upto: number, base: number) => {
    for (let i = Math.min(upto, list.length) - 1; i >= 0; i--) {
      // "Bread machine" is the bread maker's other name: it
      // counts as a mention only with its modifier spoken, so a
      // plain machine in context never lends the kneading thump.
      const breadMachine = rule.preset === 'pro-bread-maker' && !plural && list[i] === 'machine' && list[i - 1] === 'bread';
      if (!forms.includes(list[i]) && !breadMachine) continue;
      // A plain heater in context is not a water heater: the
      // mention counts only with its modifier spoken, exactly
      // as a plain machine never lends the kneading thump.
      if (rule.preset === 'pro-water-heater' && list[i - 1] !== 'water') continue;
      if (rule.preset === 'pro-space-heater' && list[i - 1] !== 'space') continue;
      if (rule.preset === 'pro-coffee-grinder' && list[i - 1] !== 'coffee') continue;
      if (rule.preset === 'pro-can-opener' && list[i - 1] !== 'can') continue;
      if (rule.preset === 'pro-angle-grinder' && list[i - 1] !== 'angle') continue;
      if (rule.preset === 'pro-circular-saw' && !['circular', 'table', 'mitre', 'miter', 'band'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-air-compressor' && list[i - 1] !== 'air') continue;
      if (rule.preset === 'pro-nail-gun' && list[i - 1] !== 'nail') continue;
      if (rule.preset === 'pro-rivet-gun' && list[i - 1] !== 'rivet') continue;
      if (rule.preset === 'pro-spray-gun' && list[i - 1] !== 'spray') continue;
      if (rule.preset === 'pro-bench-grinder' && list[i - 1] !== 'bench') continue;
      if (rule.preset === 'pro-air-hammer' && list[i - 1] !== 'air') continue;
      if (rule.preset === 'pro-sandblaster' && (list[i] === 'blaster' || list[i] === 'blasters') && list[i - 1] !== 'sand') continue;
      if (rule.preset === 'pro-sewing-machine' && (list[i] === 'needle' || list[i] === 'needles') && (list[i + 1] === 'gun' || list[i + 1] === 'guns')) continue;
      if (rule.preset === 'pro-needle-gun' && list[i - 1] !== 'needle') continue;
      if (rule.preset === 'pro-powder-coating-gun' && list[i - 1] !== 'powder' && !(list[i - 1] === 'coating' && list[i - 2] === 'powder')) continue;
      if (rule.preset === 'pro-press-brake' && list[i - 1] !== 'press') continue;
      if (rule.preset === 'pro-brake-squeal' && list[i - 1] === 'press') continue;
      if (rule.preset === 'pro-guillotine-shear' && list[i - 1] !== 'guillotine') continue;
      if (rule.preset === 'pro-chop-saw' && list[i - 1] !== 'chop') continue;
      if (rule.preset === 'pro-power-hammer' && list[i - 1] !== 'power') continue;
      if (rule.preset === 'pro-treadle-hammer' && list[i - 1] !== 'treadle') continue;
      if (rule.preset === 'pro-steam-hammer' && list[i - 1] !== 'steam') continue;
      if (rule.preset === 'pro-drop-hammer' && list[i - 1] !== 'drop') continue;
      if (rule.preset === 'pro-hydraulic-press' && list[i - 1] !== 'hydraulic') continue;
      if (rule.preset === 'pro-printing-press' && list[i - 1] === 'hydraulic') continue;
      if (rule.preset === 'pro-air-hammer' && ['power', 'treadle', 'steam', 'drop'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-massage-gun' && list[i - 1] !== 'massage') continue;
      if (rule.preset === 'pro-jet-ski' && list[i - 1] !== 'jet') continue;
      if (rule.preset === 'pro-rowing-machine' && list[i + 1] !== 'machine' && list[i + 1] !== 'machines') continue;
      if (rule.preset === 'pro-cement-mixer' && list[i + 1] !== 'mixer' && list[i + 1] !== 'mixers') continue;
      if (rule.preset === 'pro-exercise-bike' && !['exercise', 'stationary', 'spin'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-stair-climber' && list[i - 1] !== 'stair') continue;
      if (rule.preset === 'pro-road-roller' && (list[i] === 'roller' || list[i] === 'rollers') && !['road', 'steam'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-pile-driver' && list[i - 1] !== 'pile') continue;
      if (rule.preset === 'pro-asphalt-paver' && !['asphalt', 'road'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-motor-grader' && !['motor', 'road'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-asphalt-plant' && list[i - 1] !== 'asphalt') continue;
      if (rule.preset === 'pro-tunnel-boring' && (list[i - 1] !== 'tunnel' || (list[i + 1] !== 'machine' && list[i + 1] !== 'machines'))) continue;
      if (rule.preset === 'pro-plate-compactor' && list[i - 1] !== 'plate') continue;
      if (rule.preset === 'pro-seed-drill' && list[i - 1] !== 'seed') continue;
      if (rule.preset === 'pro-water-tanker' && !['water', 'slurry'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-threshing-machine' && (list[i + 1] !== 'machine' && list[i + 1] !== 'machines')) continue;
      if (rule.preset === 'pro-waterwheel' && (list[i] === 'wheel' || list[i] === 'wheels') && !['water', 'mill'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-irrigation-rig' && (list[i] === 'rig' || list[i] === 'rigs') && list[i - 1] !== 'irrigation') continue;
      if (rule.preset === 'pro-irrigation-rig' && (list[i] === 'pivot' || list[i] === 'pivots') && !['centre', 'center'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-flour-mill' && list[i - 1] !== 'flour') continue;
      if (rule.preset === 'pro-tide-mill' && list[i - 1] !== 'tide') continue;
      if (rule.preset === 'pro-steel-mill' && list[i - 1] !== 'steel') continue;
      if (rule.preset === 'pro-drilling-rig' && !['oil', 'drilling'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-paper-mill' && list[i - 1] !== 'paper') continue;
      if (rule.preset === 'pro-textile-mill' && !['textile', 'cotton'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-fulling-mill' && list[i - 1] !== 'fulling') continue;
      if (rule.preset === 'pro-cotton-gin' && list[i - 1] !== 'cotton') continue;
      if (rule.preset === 'pro-rock-crusher' && !['rock', 'stone', 'jaw'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-stamp-mill' && list[i - 1] !== 'stamp') continue;
      if (rule.preset === 'pro-ball-mill' && list[i - 1] !== 'ball') continue;
      if (rule.preset === 'pro-oil-derrick' && list[i - 1] !== 'oil') continue;
      if (rule.preset === 'pro-pumpjack' && (list[i] === 'donkey' || list[i] === 'donkeys') && list[i - 1] !== 'nodding') continue;
      if (rule.preset === 'pro-printing-press' && list[i - 1] !== 'printing') continue;
      if (rule.preset === 'pro-steam-engine' && (list[i] === 'engine' || list[i] === 'engines') && list[i - 1] !== 'steam') continue;
      if (rule.preset === 'pro-motor-start' && list[i - 1] === 'steam') continue;
      if (rule.preset === 'pro-foghorn' && (list[i] === 'horn' || list[i] === 'horns') && list[i - 1] !== 'fog') continue;
      if ((rule.preset === 'pro-ship-horn' || rule.preset === 'pro-car-horn') && (list[i] === 'horn' || list[i] === 'horns') && list[i - 1] === 'fog') continue;
      if (rule.preset === 'pro-pipe-organ' && !['pipe', 'church'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-spinning-wheel' && list[i - 1] !== 'spinning') continue;
      if (rule.preset === 'pro-grain-auger' && !['grain', 'feed'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-arc-welder' && !['arc', 'mig', 'tig'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-milling-machine' && list[i - 1] !== 'milling') continue;
      if (rule.preset === 'pro-case-maker' && list[i - 1] !== 'case') continue;
      if (rule.preset === 'pro-booklet-maker' && list[i - 1] !== 'booklet') continue;
      if (rule.preset === 'pro-jogging-machine' && list[i - 1] !== 'jogging') continue;
      if (rule.preset === 'pro-envelope-machine' && list[i - 1] !== 'envelope') continue;
      if (rule.preset === 'pro-labelling-machine' && !['labelling', 'labeling'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-banding-machine' && list[i - 1] !== 'banding') continue;
      if (rule.preset === 'pro-corner-rounder' && list[i - 1] !== 'corner') continue;
      if (rule.preset === 'pro-paper-drill' && list[i - 1] !== 'paper') continue;
      if (rule.preset === 'pro-drill' && list[i - 1] === 'paper') continue;
      if (rule.preset === 'pro-envelope-sealer' && list[i - 1] !== 'envelope') continue;
      if (rule.preset === 'pro-label-applicator' && list[i - 1] !== 'label') continue;
      if (rule.preset === 'pro-carton-sealer' && list[i - 1] !== 'carton') continue;
      if (rule.preset === 'pro-stretch-wrapper' && list[i - 1] !== 'stretch') continue;
      if (rule.preset === 'pro-vacuum-sealer' && list[i - 1] !== 'vacuum') continue;
      if (rule.preset === 'pro-heat-sealer' && list[i - 1] !== 'heat') continue;
      if (rule.preset === 'pro-tape-machine' && list[i - 1] !== 'tape') continue;
      if (rule.preset === 'pro-pallet-wrapper' && list[i - 1] !== 'pallet') continue;
      if (rule.preset === 'pro-case-sealer' && list[i - 1] !== 'case') continue;
      if (rule.preset === 'pro-bag-sealer' && list[i - 1] !== 'bag') continue;
      if (rule.preset === 'pro-case-packer' && list[i - 1] !== 'case') continue;
      if (rule.preset === 'pro-carton-erector' && list[i - 1] !== 'carton') continue;
      if (rule.preset === 'pro-filling-machine' && list[i - 1] !== 'filling') continue;
      if (rule.preset === 'pro-box-sealer' && list[i - 1] !== 'box') continue;
      if (rule.preset === 'pro-impulse-sealer' && list[i - 1] !== 'impulse') continue;
      if (rule.preset === 'pro-band-sealer' && list[i - 1] !== 'band') continue;
      if (rule.preset === 'pro-capping-machine' && list[i - 1] !== 'capping') continue;
      if (rule.preset === 'pro-bottle-filler' && list[i - 1] !== 'bottle') continue;
      if (rule.preset === 'pro-can-seamer' && list[i - 1] !== 'can') continue;
      if (rule.preset === 'pro-shrink-tunnel' && list[i - 1] !== 'shrink') continue;
      if (rule.preset === 'pro-flow-wrapper' && list[i - 1] !== 'flow') continue;
      if (rule.preset === 'pro-blister-machine' && list[i - 1] !== 'blister') continue;
      if (rule.preset === 'pro-metal-detector' && list[i - 1] !== 'metal') continue;
      if (rule.preset === 'pro-inkjet-coder' && !['inkjet','date'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-sorting-machine' && list[i - 1] !== 'sorting') continue;
      if (rule.preset === 'pro-roller-conveyor' && list[i - 1] !== 'roller') continue;
      if (rule.preset === 'pro-tray-sealer' && list[i - 1] !== 'tray') continue;
      if (rule.preset === 'pro-cup-sealer' && list[i - 1] !== 'cup') continue;
      if (rule.preset === 'pro-lid-sealer' && list[i - 1] !== 'lid') continue;
      if (rule.preset === 'pro-sleeve-wrapper' && list[i - 1] !== 'sleeve') continue;
      if (rule.preset === 'pro-pouch-filler' && list[i - 1] !== 'pouch') continue;
      if (rule.preset === 'pro-rotary-filler' && list[i - 1] !== 'rotary') continue;
      if (rule.preset === 'pro-tablet-press' && list[i - 1] !== 'tablet') continue;
      if (rule.preset === 'pro-capsule-filler' && list[i - 1] !== 'capsule') continue;
      if (rule.preset === 'pro-coating-pan' && list[i - 1] !== 'coating') continue;
      if (rule.preset === 'pro-sachet-machine' && list[i - 1] !== 'sachet') continue;
      if (rule.preset === 'pro-auger-filler' && list[i - 1] !== 'auger') continue;
      if (rule.preset === 'pro-piston-filler' && list[i - 1] !== 'piston') continue;
      if (rule.preset === 'pro-counting-machine' && list[i - 1] !== 'counting') continue;
      if (rule.preset === 'pro-stick-pack-machine' && !['pack','stick-pack','stick','stickpack'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-vacuum-filler' && list[i - 1] !== 'vacuum') continue;
      if (rule.preset === 'pro-bottle-capper' && list[i - 1] !== 'bottle') continue;
      if (rule.preset === 'pro-rotary-capper' && list[i - 1] !== 'rotary') continue;
      if (rule.preset === 'pro-wrap-labeller' && !['wrap','around','wraparound'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-front-back-labeller' && !['back','frontandback'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-industrial-mixer' && list[i - 1] !== 'industrial') continue;
      if (rule.preset === 'pro-industrial-blender' && list[i - 1] !== 'industrial') continue;
      if (rule.preset === 'pro-blender' && list[i - 1] === 'industrial') continue;
      if (rule.preset === 'pro-ribbon-mixer' && list[i - 1] !== 'ribbon') continue;
      if (rule.preset === 'pro-paddle-mixer' && list[i - 1] !== 'paddle') continue;
      if (rule.preset === 'pro-stand-mixer' && ['ribbon', 'paddle'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-colloid-mill' && list[i - 1] !== 'colloid') continue;
      if (rule.preset === 'pro-bead-mill' && list[i - 1] !== 'bead') continue;
      if (rule.preset === 'pro-hammer-mill' && list[i - 1] !== 'hammer') continue;
      if (rule.preset === 'pro-steel-strike' && list[i] === 'hammer' && ['mill','mills'].includes(list[i + 1] ?? '')) continue;
      if (rule.preset === 'pro-vacuum-tumbler' && list[i - 1] !== 'vacuum') continue;
      if (rule.preset === 'pro-meat-grinder' && list[i - 1] !== 'meat') continue;
      if (rule.preset === 'pro-planetary-mixer' && list[i - 1] !== 'planetary') continue;
      if (rule.preset === 'pro-stand-mixer' && list[i - 1] === 'planetary') continue;
      if (rule.preset === 'pro-freeze-dryer' && !['freeze','freeze-dryer'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-spray-dryer' && list[i - 1] !== 'spray') continue;
      if (rule.preset === 'pro-fluid-bed-dryer' && !['bed','fluid-bed','fluidbed'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-drum-dryer' && list[i - 1] !== 'drum') continue;
      if (rule.preset === 'pro-rotary-dryer' && list[i - 1] !== 'rotary') continue;
      if (rule.preset === 'pro-tunnel-oven' && list[i - 1] !== 'tunnel') continue;
      if (rule.preset === 'pro-oven-tick' && list[i - 1] === 'tunnel') continue;
      if (rule.preset === 'pro-dough-divider' && list[i - 1] !== 'dough') continue;
      if (rule.preset === 'pro-dough-sheeter' && list[i - 1] !== 'dough') continue;
      if (rule.preset === 'pro-bowl-cutter' && list[i - 1] !== 'bowl') continue;
      if (rule.preset === 'pro-sausage-stuffer' && list[i - 1] !== 'sausage') continue;
      if (rule.preset === 'pro-blast-chiller' && list[i - 1] !== 'blast') continue;
      if (rule.preset === 'pro-deck-oven' && list[i - 1] !== 'deck') continue;
      if (rule.preset === 'pro-rack-oven' && list[i - 1] !== 'rack') continue;
      if (rule.preset === 'pro-rotary-oven' && list[i - 1] !== 'rotary') continue;
      if (rule.preset === 'pro-combi-oven' && !['combi','combination'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-oven-tick' && ['tunnel','deck','rack','rotary','combi','combination'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-spiral-freezer' && list[i - 1] !== 'spiral') continue;
      if (rule.preset === 'pro-vacuum-packer' && list[i - 1] !== 'vacuum') continue;
      if (rule.preset === 'pro-belt-dryer' && list[i - 1] !== 'belt') continue;
      if (rule.preset === 'pro-tempering-machine' && list[i - 1] !== 'tempering') continue;
      if (rule.preset === 'pro-ice-cream-machine' && !(list[i - 1] === 'cream' && list[i - 2] === 'ice')) continue;
      if (rule.preset === 'pro-soft-serve-machine' && !(list[i - 1] === 'serve' && list[i - 2] === 'soft')) continue;
      if (rule.preset === 'pro-slush-machine' && list[i - 1] !== 'slush') continue;
      if (rule.preset === 'pro-blast-freezer' && list[i - 1] !== 'blast') continue;
      if (rule.preset === 'pro-butter-churn' && list[i - 1] !== 'butter') continue;
      if (rule.preset === 'pro-cream-separator' && list[i - 1] !== 'cream') continue;
      if (rule.preset === 'pro-spray-chiller' && list[i - 1] !== 'spray') continue;
      if (rule.preset === 'pro-fluid-bed-cooler' && !(list[i - 1] === 'bed' && list[i - 2] === 'fluid')) continue;
      if (rule.preset === 'pro-vacuum-cooler' && list[i - 1] !== 'vacuum') continue;
      if (rule.preset === 'pro-spiral-mixer' && list[i - 1] !== 'spiral') continue;
      if (rule.preset === 'pro-hair-dryer' && ['freeze','spray','bed','drum','rotary','belt'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-conveyor' && list[i - 1] === 'roller') continue;
      if (rule.preset === 'pro-screen-printer' && list[i - 1] !== 'screen') continue;
      if (rule.preset === 'pro-pad-printer' && list[i - 1] !== 'pad') continue;
      if (rule.preset === 'pro-3d-printer' && list[i - 1] !== '3d') continue;
      if (rule.preset === 'pro-printer' && ['screen', 'pad', '3d'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-offset-press' && list[i - 1] !== 'offset') continue;
      if (rule.preset === 'pro-fax-machine' && list[i - 1] !== 'fax') continue;
      if (rule.preset === 'pro-flexo-press' && !['flexo','flexographic'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-gravure-press' && list[i - 1] !== 'gravure') continue;
      if (rule.preset === 'pro-document-scanner' && !['document','flatbed'].includes(list[i - 1] ?? '')) continue;
      if (rule.preset === 'pro-embroidery-machine' && list[i - 1] !== 'embroidery') continue;
      if (rule.preset === 'pro-knitting-machine' && list[i - 1] !== 'knitting') continue;
      if (rule.preset === 'pro-overlock-machine' && !['overlock','serger'].includes(list[i - 1] ?? '') && !['serger','sergers'].includes(list[i] ?? '')) continue;
      if (rule.preset === 'pro-conveyor' && (list[i] === 'machine' || list[i] === 'machines') && ['milling', 'slitting', 'laminating', 'folding', 'binding', 'perforating', 'collating', 'creasing', 'scoring', 'numbering', 'strapping', 'jogging', 'envelope', 'labelling', 'labeling', 'banding', 'tape', 'filling', 'fax', 'capping', 'embroidery', 'knitting', 'overlock', 'serger', 'blister', 'sorting', 'sachet', 'counting', 'pack', 'stick-pack', 'stickpack'].includes(list[i - 1] ?? '')) continue;
      if (blockedIn(list.slice(Math.max(0, i - 3), i).join(' '))) continue;
      return base + i;
    }
    return -1;
  };
  const same = search(tokens, before, 100000);
  if (same >= 0) return same;
  for (let seg = segments.length - 1; seg >= 0; seg--) {
    // A figurative mention ("train of thought") in one caption
    // does not poison a literal mention in another.
    if (figurativeSubject(rule, segments[seg].text)) continue;
    const at = search(segments[seg].tokens, segments[seg].tokens.length, (seg + 1) * 1000);
    if (at >= 0) return at;
  }
  return -1;
}

function pronounEvents(text: string, tokens: string[], words: string[], context: string[], explicit: Set<string>): SfxEvent[] {
  // Narration often spends a line between naming and event ("The
  // night train waited. The driver checked the lamps. It was
  // rolling…"), and possessives carry events too ("its horn
  // sounded", "its wheels rolled"). Context is the last two
  // captions, oldest first; the most recent mention owns the verb.
  const segments = contextSegments(context);
  const mention = (rule: EventRule, plural: boolean, before: number) => mentionScore(rule, plural, tokens, before, segments);
  const best = new Map<number, { event: SfxEvent; score: number }>();
  tokens.forEach((tok, p) => {
    const plural = PLURAL_PRONOUN.has(tok);
    if (!plural && !SINGULAR_PRONOUN.has(tok)) return;
    for (const rule of RULES) {
      if (explicit.has(rule.preset)) continue;
      if (figurativeSubject(rule, text)) continue;
      const at = scanFrom(rule, tokens, p);
      if (at < 0) continue;
      const score = mention(rule, plural, p);
      if (score < 0) continue;
      const held = best.get(at);
      if (!held || score > held.score)
        best.set(at, { event: { preset: rule.preset, subject: rule.subject, subjects: rule.preset === 'pro-ship-horn' ? [...rule.subjects, 'horn'] : rule.subjects, wordIndex: at, cueWord: words[at] }, score });
    }
  });
  return [...best.values()].map(v => v.event);
}

const OBJECT_PRONOUN = new Map([['it', false], ['this', false], ['that', false], ['them', true], ['these', true], ['those', true]]);

/**
 * Pronoun-object narration: the subject was named, then acted on
 * by pronoun — "The harbour bell hung in the tower. She rang it
 * twice." Transitive detection needs the object named, so this
 * telling stayed silent. A curated transitive verb directly
 * followed by an object pronoun earns its effect only when a
 * matching subject was actually named (same number, not negated,
 * not figurative); when several rules share the verb ("started
 * it": engine/machine/turbine, "drove it": train/truck/car,
 * "poured it": water/coins) the most recently named subject owns
 * it. Unreal uses stay silent exactly as in transitiveEvent.
 */
function pronounObjectEvents(text: string, tokens: string[], words: string[], context: string[], explicit: Set<string>): SfxEvent[] {
  const segments = contextSegments(context);
  const best = new Map<number, { event: SfxEvent; score: number }>();
  tokens.forEach((tok, v) => {
    const plural = OBJECT_PRONOUN.get(tokens[v + 1] ?? '');
    if (plural === undefined) return;
    if (v > 0 && DETERMINER.has(tokens[v - 1]) && /(?:ed|en)$/.test(tok)) return;
    if (tokens[v - 1] === 'to' && !['began', 'started', 'continued'].includes(tokens[v - 2] ?? '')) return;
    const before = tokens.slice(Math.max(0, v - 4), v);
    if (blockedIn(before.join(' ')) || before.some(t => UNREAL_BEFORE.has(t))) return;
    if (CESSATION.has(tokens[v - 1] ?? '')) return;
    for (const rule of RULES) {
      if (explicit.has(rule.preset)) continue;
      // "She blew it" is an idiom (messed up) far more often than a
      // horn blast; the horn must be named to sound.
      if (rule.preset === 'pro-ship-horn') continue;
      if (!TRANSITIVE[rule.preset]?.verbs.includes(tok)) continue;
      // "she turned it off" stops it; "turned it on" starts it;
      // bare "turned it" only rotates a gear/robot.
      if (!particleOk(rule.preset, tok, ['off', 'on', 'up', 'down'].includes(tokens[v + 2] ?? '') ? tokens[v + 2] : undefined)) continue;
      if (rule.preset === 'pro-bike-bell' && ['true', 'false', 'hollow'].includes(tokens[v + 2] ?? '')) continue;
      if (figurativeSubject(rule, text)) continue;
      const score = mentionScore(rule, plural, tokens, v, segments);
      if (score < 0) continue;
      const held = best.get(v);
      if (!held || score > held.score)
        best.set(v, { event: { preset: rule.preset, subject: rule.subject, subjects: rule.preset === 'pro-ship-horn' ? [...rule.subjects, 'horn'] : rule.subjects, wordIndex: v, cueWord: words[v] }, score });
    }
  });
  return [...best.values()].map(v => v.event);
}

/** Real narrated events in a caption, in spoken order, max 2. */
export function detectSfxEvents(caption: string, previousCaption: string | string[] = ''): SfxEvent[] {
  const context = (Array.isArray(previousCaption) ? previousCaption : [previousCaption]).filter(Boolean).slice(-2);
  const text = caption.trim();
  if (!text || text.endsWith('?')) return [];
  const words = text.split(/\s+/);
  const tokens = words.map(w => w.toLowerCase().replace(/[^a-z']/g, ''));
  const events: SfxEvent[] = [];
  for (const rule of RULES) {
    if (figurativeSubject(rule, text)) continue;
    let at = -1;
    const m = rule.pattern.exec(text);
    if (m) {
      // Negation/hypothetical before the event in its clause silences it;
      // a later clause's "no" does not mute an event already narrated.
      const clauseStart = Math.max(text.lastIndexOf(',', m.index), text.lastIndexOf(';', m.index), text.lastIndexOf('—', m.index)) + 1;
      if (!blockedIn(text.slice(clauseStart, m.index + m[0].length))) {
        // Alternation patterns capture the verb in a later group
        // ("it exploded", "she knocked on the door").
        const verb = m.slice(1).find(Boolean) ?? '';
        const verbAt = m.index + m[0].toLowerCase().lastIndexOf(verb.toLowerCase());
        at = text.slice(0, verbAt).split(/\s+/).filter(Boolean).length;
      }
    }
    if (at < 0) at = scanEvent(rule, tokens);
    // Transitive telling ("she rang the bell") may be the same
    // event earlier in the line; the cue belongs on the first
    // spoken telling, whichever construction carries it.
    const transitiveAt = transitiveEvent(rule, tokens);
    if (transitiveAt >= 0 && (at < 0 || transitiveAt < at)) at = transitiveAt;
    const invertedAt = invertedEvent(rule, tokens, words);
    if (invertedAt >= 0 && (at < 0 || invertedAt < at)) at = invertedAt;
    // Adjacency pattern claiming "turbine turned" in "the turbine
    // turned off": that is the motor-stop rule's event, not this one.
    if (at >= 0 && rule.preset !== 'pro-motor-stop' && rule.preset !== 'pro-kettle-click' && rule.preset !== 'pro-rice-cooker' && (TURN_FORMS.has(tokens[at]) || SWITCH_FORMS.has(tokens[at])) && tokens[at + 1] === 'off') at = -1;
    if (at >= 0) {
      const subjects = rule.preset === 'pro-ship-horn' ? [...rule.subjects, 'horn'] : rule.subjects;
      events.push({ preset: rule.preset, subject: rule.subject, subjects, wordIndex: at, cueWord: words[at] });
    }
  }
  // A context-named subject owns its pronoun verb over a generic
  // pronoun pattern: "The children filled the yard. They laughed"
  // is the children's giggle, not an adult laugh, even though
  // "they laughed" alone matches the adult rule.
  const contextual = [
    ...pronounEvents(text, tokens, words, context, new Set(events.map(e => e.preset))),
    ...pronounObjectEvents(text, tokens, words, context, new Set(events.map(e => e.preset))),
  ];
  const contextualSet = new Set(contextual);
  events.push(...contextual);
  // Same verb claimed by two subjects ("engine of the train
  // roared"): the head subject — earliest in the line — owns it.
  const subjectAt = (e: SfxEvent) => {
    // Every name the host may carry counts, not only the canonical
    // subject: "she ran the washing machine" is the washer's event
    // (washing named before machine), not the conveyor's, even
    // though "conveyor" itself never appears in the line.
    const names = new Set((e.subjects ?? [e.subject]).flatMap(n => [n, `${n.replace(/s$/, '')}s`]));
    const at = tokens.findIndex(t => names.has(t));
    return at < 0 ? e.wordIndex : at;
  };
  return events
    .sort((a, b) => a.wordIndex - b.wordIndex || Number(contextualSet.has(b)) - Number(contextualSet.has(a)) || subjectAt(a) - subjectAt(b))
    .filter((e, i, all) => all.findIndex(x => x.preset === e.preset || x.wordIndex === e.wordIndex) === i)
    // A line can name three physical events (bell, dog, rain);
    // capping detection at two silently dropped the third telling
    // before the audio director's density budget ever saw it.
    // The budget/spacing decision lives in directPulseAudio.
    .slice(0, 3);
}

/**
 * Scene-local time the event verb is spoken: caption window (or the
 * whole scene) shared across words, landing mid-word. This is an
 * estimate from caption timing, not word-level ASR alignment.
 */
export function spokenWordTime(scene: Pick<Scene, 'caption' | 'duration' | 'captionWindow'>, wordIndex: number): number {
  const words = scene.caption.trim().split(/\s+/).filter(Boolean);
  const start = scene.captionWindow?.startSec ?? 0;
  const end = scene.captionWindow?.endSec ?? scene.duration;
  if (!words.length || !(end > start)) return 0;
  const at = start + ((Math.min(wordIndex, words.length - 1) + 0.5) / words.length) * (end - start);
  return Number(Math.max(0, Math.min(scene.duration - 0.05, at)).toFixed(3));
}

/**
 * Movement/transition sound (Alisha, 2026-12-24): where animation
 * comes, where movement happens, at transitions — sound at that
 * exact moment, matched to the movement. Soft transitions
 * (dissolve/fade/dip/cut) match with silence; only movement with a
 * physical character (slide, wipe, zoom, bounce, type, spin) sounds.
 */
export function transitionSfx(transition: string): string | undefined {
  switch (transition) {
    case 'wipe': return 'pro-swipe-double';
    case 'slide': case 'slide-up': return 'pro-soft-slide';
    case 'zoom': return 'pro-light-riser';
    // Alisha 2026-12-24: at layer in/out and transitions she could
    // not find "a single drop of sound effect". Auto transitions
    // are now mostly clean cuts, so cut= silence meant the whole
    // video was silent at every boundary. A cut gets one soft air
    // tick at the boundary moment (density budget in
    // directPulseAudio keeps it few, and a scene that already has
    // a cue gets no second one). Dissolve/blur/dip stay silent —
    // she called those transitions themselves bad in this kind of
    // video; no sound should dress them up.
    case 'cut': return 'pro-fast-air';
    default: return undefined; // dissolve/fade/blur-dissolve/dip-black: silence matches
  }
}
export function movementSfx(animation: string | undefined): string | undefined {
  switch (animation) {
    case 'slide-up': case 'slide-down': case 'slide-left': case 'slide-right': return 'pro-soft-slide';
    case 'zoom-in': return 'pro-light-riser';
    case 'rotate-in': return 'pro-spin-air';
    case 'bounce-in': return 'pro-rubber-slap';
    case 'typewriter': return 'pro-type-key';
    // Layer-in sound (Alisha 2026-12-24): most PulseCut layers
    // enter by fade/pop, so fade/pop = silence left layer entrances
    // soundless. Pop is a physical arrival -> soft pop; fade and
    // blur-in are reveals -> soft reveal air. One per scene max,
    // density-budgeted in directPulseAudio.
    case 'pop': return 'glass-pop';
    case 'fade': case 'blur-in': return 'pro-soft-reveal';
    default: return undefined; // none: nothing moves, nothing sounds
  }
}
/**
 * Layer-out sound (Alisha, 2026-12-24: layers coming AND going,
 * in AND out, and transitions — she found no sound at any of
 * them). Directed scenes only ever sounded the entrance; the
 * exit window was silent. Matched to how the layer leaves:
 * sliding out slides, zooming out pulls air back, fading out
 * is a soft reveal in reverse. No exit animation, no sound.
 */
export function exitSfx(exitAnimation: string | undefined): string | undefined {
  switch (exitAnimation) {
    case 'slide-down-out': case 'slide-right-out':
    case 'slide-up-out': case 'slide-left-out': return 'pro-soft-slide';
    case 'rotate-out': return 'pro-spin-air';
    case 'zoom-out': return 'pro-fast-air';
    case 'fade-out': return 'pro-soft-reveal';
    default: return undefined; // none: layer does not leave, nothing sounds
  }
}
